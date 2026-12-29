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
  Request,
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
  ApiQuery,
} from "@nestjs/swagger";
import { Request as ExpressRequest } from "express";
import { OrganizationService } from "./organization.service.ts";
import { CreateOrganizationDto } from "./dto/create-organization.dto.ts";
import { UpdateOrganizationDto } from "./dto/update-organization.dto.ts";
import { AddMemberDto } from "./dto/add-member.dto.ts";
import { UpdateMemberRoleDto } from "./dto/update-member-role.dto.ts";
import { MemberResponseDto } from "./dto/member-response.dto.ts";
import { InviteMemberDto } from "./dto/invite-member.dto.ts";
import { InvitationResponseDto } from "./dto/invitation-response.dto.ts";
import { Organization } from "./entities/organization.entity.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from "../../common/dto/index.ts";
import { OrgRolesGuard } from "../../common/guards/org-roles.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { OrgRoles } from "../../common/decorators/org-roles.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

interface AuthenticatedRequest extends ExpressRequest {
  user: {
    userId: string;
    username: string;
    roles: string[];
  };
}

type AuthOrgRequest = AuthenticatedRequest & RequestWithOrg;

/**
 * Controller for managing organizations and multi-tenant isolation.
 */
@ApiTags("Organizations")
@ApiBearerAuth()
@Controller("organizations")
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
  description: "Forbidden - User does not have sufficient permissions.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  description: "Internal Server Error.",
  type: ErrorResponseDto,
})
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  /**
   * Creates a new organization. The authenticated user becomes the owner.
   * @param createOrganizationDto - The data for the new organization
   * @param req - The authenticated request
   * @returns The created organization
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a new organization" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiCreatedResponse({
    description: "The organization has been successfully created.",
    type: Organization,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "An organization with this name already exists.",
    type: ErrorResponseDto,
  })
  async create(
    @Body() createOrganizationDto: CreateOrganizationDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<Organization> {
    return this.organizationService.create(
      createOrganizationDto,
      req.user.userId,
    );
  }

  /**
   * Retrieves all organizations with pagination.
   * @param pagination - Pagination query parameters
   * @returns A paginated list of organizations
   */
  @Get()
  @ApiOperation({ summary: "List organizations the current user belongs to" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "Successfully retrieved organization list.",
    type: PaginatedResponseDto,
  })
  async findAll(
    @Query() pagination: PaginationQueryDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<PaginatedResponseDto<Organization>> {
    const [data, total] = await this.organizationService.findForUser(
      req.user.userId,
      pagination.skip,
      pagination.take,
    );
    return new PaginatedResponseDto(
      data,
      total,
      pagination.skip ?? 0,
      pagination.take ?? 20,
    );
  }

  /**
   * Retrieves a single organization by ID.
   * @param id - The UUID of the organization
   * @returns The organization with the specified ID
   */
  @Get(":id")
  @ApiOperation({ summary: "Get organization by ID" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "The organization was found.",
    type: Organization,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async findOne(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<Organization> {
    return this.organizationService.findOne(id);
  }

  /**
   * Updates an existing organization. Requires ORG_MANAGE permission (owner only).
   * @param id - The UUID of the organization to update
   * @param updateOrganizationDto - Fields to update
   * @param req - The authenticated request
   * @returns The updated organization
   */
  @Patch(":id")
  @UseGuards(OrgRolesGuard, PermissionGuard)
  @OrgRoles("member")
  @RequiresPermission(Permission.ORG_MANAGE)
  @ApiOperation({ summary: "Update an organization" })
  @ApiParam({
    name: "id",
    description: "The UUID of the organization to update",
  })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "The organization has been successfully updated.",
    type: Organization,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "An organization with this name already exists.",
    type: ErrorResponseDto,
  })
  async update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() updateOrganizationDto: UpdateOrganizationDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<Organization> {
    return this.organizationService.update(
      id,
      updateOrganizationDto,
      req.user.userId,
    );
  }

  /**
   * Removes an organization. Requires ORG_MANAGE permission (owner only).
   * @param id - The UUID of the organization to remove
   * @param req - The authenticated request
   */
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(OrgRolesGuard, PermissionGuard)
  @OrgRoles("member")
  @RequiresPermission(Permission.ORG_MANAGE)
  @ApiOperation({ summary: "Delete an organization" })
  @ApiParam({
    name: "id",
    description: "The UUID of the organization to remove",
  })
  @ApiNoContentResponse({ description: "Organization successfully removed." })
  @ApiResponse({ status: 204, description: "Organization deleted" })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<void> {
    await this.organizationService.remove(id, req.user.userId);
  }

  // ---------------------------------------------------------------------------
  // Member management endpoints
  // ---------------------------------------------------------------------------

  /**
   * Returns the current user's own membership record for the given organization.
   * Useful for the frontend to display the caller's role without fetching all members.
   * @param id - The UUID of the organization
   * @param req - The authenticated request
   * @returns The caller's MemberResponseDto
   */
  @Get(":id/members/me")
  @UseGuards(OrgRolesGuard)
  @OrgRoles("viewer")
  @ApiOperation({
    summary: "Get the current user's membership in an organization",
  })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "Successfully retrieved current user's membership.",
    type: MemberResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not a member of this organization.",
    type: ErrorResponseDto,
  })
  async findMyMembership(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: AuthOrgRequest,
  ): Promise<MemberResponseDto> {
    return this.organizationService.findCurrentMembership(id, req.user.userId);
  }

  /**
   * Lists all members of the organization with pagination.
   * Requires at least MEMBER role in the organization.
   * @param id - The UUID of the organization
   * @param pagination - Pagination query parameters
   * @returns A paginated list of organization members
   */
  @Get(":id/members")
  @UseGuards(OrgRolesGuard)
  @OrgRoles("member")
  @ApiOperation({ summary: "List members of an organization" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiQuery({
    name: "skip",
    required: false,
    description: "Number of records to skip",
  })
  @ApiQuery({
    name: "take",
    required: false,
    description: "Number of records to return",
  })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "Successfully retrieved member list.",
    type: PaginatedResponseDto,
  })
  async findMembers(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() pagination: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<MemberResponseDto>> {
    const [data, total] = await this.organizationService.findMembers(
      id,
      pagination.skip,
      pagination.take,
    );
    return new PaginatedResponseDto(
      data,
      total,
      pagination.skip ?? 0,
      pagination.take ?? 20,
    );
  }

  /**
   * Adds a user to the organization by username.
   * Requires at least ADMIN role. The OWNER role cannot be assigned.
   * @param id - The UUID of the organization
   * @param addMemberDto - Data containing the username and optional role
   * @param req - The authenticated request
   * @returns The newly added member
   */
  @Post(":id/members")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(OrgRolesGuard)
  @OrgRoles("admin")
  @ApiOperation({ summary: "Add a member to an organization" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiCreatedResponse({
    description: "The member has been successfully added.",
    type: MemberResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "User not found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "User is already a member of this organization.",
    type: ErrorResponseDto,
  })
  async addMember(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() addMemberDto: AddMemberDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<MemberResponseDto> {
    return this.organizationService.addMember(
      id,
      req.user.userId,
      addMemberDto,
    );
  }

  /**
   * Updates the role of an existing organization member.
   * Requires at least ADMIN role. The OWNER role cannot be assigned.
   * A requester cannot modify a member with an equal or higher role.
   * @param id - The UUID of the organization
   * @param userId - The UUID of the member whose role should be updated
   * @param updateMemberRoleDto - Data containing the new role
   * @param req - The authenticated request
   * @returns The updated member
   */
  @Patch(":id/members/:userId/role")
  @UseGuards(OrgRolesGuard)
  @OrgRoles("admin")
  @ApiOperation({ summary: "Update the role of an organization member" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiParam({
    name: "userId",
    description: "The UUID of the member to update",
  })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "The member role has been successfully updated.",
    type: MemberResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Member not found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Cannot set the owner role, or cannot change your own role.",
    type: ErrorResponseDto,
  })
  async updateMemberRole(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body() updateMemberRoleDto: UpdateMemberRoleDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<MemberResponseDto> {
    return this.organizationService.updateMemberRole(
      id,
      req.user.userId,
      userId,
      updateMemberRoleDto,
    );
  }

  /**
   * Removes a member from the organization.
   * Requires at least ADMIN role. The owner cannot be removed.
   * A requester cannot remove a member with an equal or higher role.
   * @param id - The UUID of the organization
   * @param userId - The UUID of the member to remove
   * @param req - The authenticated request
   */
  @Delete(":id/members/:userId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(OrgRolesGuard)
  @OrgRoles("admin")
  @ApiOperation({ summary: "Remove a member from an organization" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiParam({
    name: "userId",
    description: "The UUID of the member to remove",
  })
  @ApiNoContentResponse({ description: "Member successfully removed." })
  @ApiResponse({ status: 204, description: "Member removed from organization" })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Member not found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Cannot remove the owner, or cannot remove yourself.",
    type: ErrorResponseDto,
  })
  async removeMember(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<void> {
    await this.organizationService.removeMember(id, req.user.userId, userId);
  }

  // ---------------------------------------------------------------------------
  // Invitation management endpoints
  // ---------------------------------------------------------------------------

  /**
   * Creates a new organization invitation and sends an email to the invitee.
   * Requires at least ADMIN role.
   * @param id - The UUID of the organization
   * @param inviteMemberDto - Invitation data (email and optional role)
   * @param req - The authenticated request
   * @returns The created invitation response
   */
  @Post(":id/invitations")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(OrgRolesGuard)
  @OrgRoles("admin")
  @ApiOperation({ summary: "Create an organization invitation" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiCreatedResponse({
    description: "The invitation has been successfully created.",
    type: InvitationResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "A pending invitation for this email already exists.",
    type: ErrorResponseDto,
  })
  async createInvitation(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() inviteMemberDto: InviteMemberDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<InvitationResponseDto> {
    return this.organizationService.createInvitation(
      id,
      inviteMemberDto,
      req.user.userId,
    );
  }

  /**
   * Lists all pending invitations for an organization.
   * Requires at least ADMIN role.
   * @param id - The UUID of the organization
   * @returns Array of pending invitation response DTOs
   */
  @Get(":id/invitations")
  @UseGuards(OrgRolesGuard)
  @OrgRoles("admin")
  @ApiOperation({ summary: "List pending invitations for an organization" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiResponse({ status: 401, description: "Authentication required" })
  @ApiOkResponse({
    description: "Successfully retrieved invitation list.",
    type: [InvitationResponseDto],
  })
  async listInvitations(
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<InvitationResponseDto[]> {
    return this.organizationService.listInvitations(id);
  }

  /**
   * Cancels a pending organization invitation.
   * Requires at least ADMIN role.
   * @param id - The UUID of the organization
   * @param invitationId - The UUID of the invitation to cancel
   */
  @Delete(":id/invitations/:invitationId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(OrgRolesGuard)
  @OrgRoles("admin")
  @ApiOperation({ summary: "Cancel a pending organization invitation" })
  @ApiParam({ name: "id", description: "The UUID of the organization" })
  @ApiParam({ name: "invitationId", description: "The UUID of the invitation" })
  @ApiNoContentResponse({ description: "Invitation successfully cancelled." })
  @ApiResponse({ status: 204, description: "Invitation cancelled" })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invitation not found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invitation is no longer pending.",
    type: ErrorResponseDto,
  })
  async cancelInvitation(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("invitationId", new ParseUUIDPipe()) invitationId: string,
  ): Promise<void> {
    await this.organizationService.cancelInvitation(id, invitationId);
  }
}
