import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  Query,
  UseGuards,
  Req,
  ParseUUIDPipe,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiBearerAuth,
  ApiHeader,
} from "@nestjs/swagger";
import { TeamsService } from "./teams.service.ts";
import { CreateTeamDto } from "./dto/create-team.dto.ts";
import { UpdateTeamDto } from "./dto/update-team.dto.ts";
import { ListTeamsQueryDto } from "./dto/list-teams-query.dto.ts";
import { Team } from "./entities/team.entity.ts";
import { User } from "../auth/entities/user.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";
import { PaginatedResponseDto } from "../../common/dto/index.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

/**
 * Controller for managing organizational teams and their membership.
 */
@ApiTags("Teams")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("teams")
@ApiResponse({
  status: HttpStatus.BAD_REQUEST,
  description: "Bad Request - Validation failed.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized - Authentication token is missing or invalid.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.FORBIDDEN,
  description:
    "Forbidden - User does not have sufficient permissions or X-Organization-Id header is missing.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  description: "Internal Server Error.",
  type: ErrorResponseDto,
})
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  /**
   * Creates a new team. Requires TEAM_MANAGE permission (admin+).
   * @param createTeamDto - The data for the new team
   * @param req - Incoming request used to extract the organization context
   * @returns The created team
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequiresPermission(Permission.TEAM_MANAGE)
  @ApiOperation({ summary: "Create a new team" })
  @ApiCreatedResponse({
    description: "The team has been successfully created.",
    type: Team,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "A team with this name already exists.",
    type: ErrorResponseDto,
  })
  async create(
    @Body() createTeamDto: CreateTeamDto,
    @Req() req: RequestWithOrg,
  ): Promise<Team> {
    return await this.teamsService.create(createTeamDto, req.organizationId);
  }

  /**
   * Retrieves all teams scoped to the current organization.
   * @param query - Query params including optional organizationId filter
   * @param req - Incoming request used to extract the organization context
   * @returns A paginated list of teams
   */
  @Get()
  @ApiOperation({ summary: "List all teams" })
  @ApiOkResponse({
    description: "Successfully retrieved team list.",
    type: PaginatedResponseDto,
  })
  async findAll(
    @Query() query: ListTeamsQueryDto,
    @Req() req: RequestWithOrg,
  ): Promise<PaginatedResponseDto<Team>> {
    const [data, total] = await this.teamsService.findAll(
      query.skip,
      query.take,
      req.organizationId,
    );
    return new PaginatedResponseDto(
      data,
      total,
      query.skip ?? 0,
      query.take ?? 20,
    );
  }

  /**
   * Retrieves a single team by ID.
   * @param id - The UUID of the team
   * @returns The team with the specified ID
   */
  @Get(":id")
  @ApiOperation({ summary: "Get team by ID" })
  @ApiParam({ name: "id", description: "The UUID of the team" })
  @ApiOkResponse({
    description: "The team was found.",
    type: Team,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async findOne(@Param("id", new ParseUUIDPipe()) id: string): Promise<Team> {
    return await this.teamsService.findOne(id);
  }

  /**
   * Updates an existing team. Requires TEAM_MANAGE permission (admin+).
   * @param id - The UUID of the team to update
   * @param updateTeamDto - Fields to update
   * @returns The updated team
   */
  @Patch(":id")
  @RequiresPermission(Permission.TEAM_MANAGE)
  @ApiOperation({ summary: "Update a team" })
  @ApiParam({ name: "id", description: "The UUID of the team to update" })
  @ApiOkResponse({
    description: "The team has been successfully updated.",
    type: Team,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "A team with this name already exists.",
    type: ErrorResponseDto,
  })
  async update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() updateTeamDto: UpdateTeamDto,
  ): Promise<Team> {
    return await this.teamsService.update(id, updateTeamDto);
  }

  /**
   * Removes a team. Requires TEAM_MANAGE permission (admin+).
   * @param id - The UUID of the team to remove
   */
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequiresPermission(Permission.TEAM_MANAGE)
  @ApiOperation({ summary: "Delete a team" })
  @ApiParam({ name: "id", description: "The UUID of the team to remove" })
  @ApiNoContentResponse({ description: "Team successfully removed." })
  @ApiResponse({ status: 204, description: "Team deleted" })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async remove(@Param("id", new ParseUUIDPipe()) id: string): Promise<void> {
    await this.teamsService.remove(id);
  }

  /**
   * Retrieves all members of a team.
   * @param id - The UUID of the team
   * @returns An array of users in the team
   */
  @Get(":id/members")
  @ApiOperation({ summary: "List team members" })
  @ApiParam({ name: "id", description: "The UUID of the team" })
  @ApiOkResponse({
    description: "Successfully retrieved team members.",
    type: [User],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async getMembers(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<User[]> {
    return await this.teamsService.getMembers(id);
  }

  /**
   * Adds a user to a team. Requires TEAM_MANAGE permission (admin+).
   * @param id - The UUID of the team
   * @param userId - The UUID of the user to add
   * @returns The updated team with members
   */
  @Post(":id/members/:userId")
  @HttpCode(HttpStatus.OK)
  @RequiresPermission(Permission.TEAM_MANAGE)
  @ApiOperation({ summary: "Add a member to a team" })
  @ApiParam({ name: "id", description: "The UUID of the team" })
  @ApiParam({ name: "userId", description: "The UUID of the user to add" })
  @ApiOkResponse({
    description: "Member added successfully.",
    type: Team,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Team or user not found.",
    type: ErrorResponseDto,
  })
  async addMember(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("userId", new ParseUUIDPipe()) userId: string,
  ): Promise<Team> {
    return await this.teamsService.addMember(id, userId);
  }

  /**
   * Removes a user from a team. Requires TEAM_MANAGE permission (admin+).
   * @param id - The UUID of the team
   * @param userId - The UUID of the user to remove
   * @returns The updated team with members
   */
  @Delete(":id/members/:userId")
  @RequiresPermission(Permission.TEAM_MANAGE)
  @ApiOperation({ summary: "Remove a member from a team" })
  @ApiParam({ name: "id", description: "The UUID of the team" })
  @ApiParam({
    name: "userId",
    description: "The UUID of the user to remove",
  })
  @ApiOkResponse({
    description: "Member removed successfully.",
    type: Team,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Team not found.",
    type: ErrorResponseDto,
  })
  async removeMember(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("userId", new ParseUUIDPipe()) userId: string,
  ): Promise<Team> {
    return await this.teamsService.removeMember(id, userId);
  }

  /**
   * Retrieves all components owned by a team.
   * @param id - The UUID of the team
   * @returns An array of components owned by the team
   */
  @Get(":id/components")
  @ApiOperation({ summary: "List components owned by a team" })
  @ApiParam({ name: "id", description: "The UUID of the team" })
  @ApiOkResponse({
    description: "Successfully retrieved team components.",
    type: [Component],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async getComponents(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<Component[]> {
    return await this.teamsService.getComponents(id);
  }
}
