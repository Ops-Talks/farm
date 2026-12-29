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
import { AlertingService } from "./alerting.service.ts";
import { CreateAlertingRuleDto } from "./dto/create-alerting-rule.dto.ts";
import { UpdateAlertingRuleDto } from "./dto/update-alerting-rule.dto.ts";
import { ListAlertingRulesQueryDto } from "./dto/list-alerting-rules-query.dto.ts";
import { AlertingRule } from "./entities/alerting-rule.entity.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";
import { PaginatedResponseDto } from "../../common/dto/index.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

/**
 * Controller for managing PromQL-based alerting rules scoped to an organization.
 */
@ApiTags("Alerting Rules")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("alerting-rules")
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
    "Forbidden - User does not have sufficient permissions or organization context is missing.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  description: "Internal Server Error.",
  type: ErrorResponseDto,
})
export class AlertingController {
  constructor(private readonly alertingService: AlertingService) {}

  /**
   * Creates a new alerting rule in the resolved organization.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequiresPermission(Permission.ALERTING_WRITE)
  @ApiOperation({ summary: "Create a new alerting rule" })
  @ApiCreatedResponse({
    description: "The alerting rule has been successfully created.",
    type: AlertingRule,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "An alerting rule with this name already exists.",
    type: ErrorResponseDto,
  })
  async create(
    @Body() createAlertingRuleDto: CreateAlertingRuleDto,
    @Req() req: RequestWithOrg,
  ): Promise<AlertingRule> {
    return await this.alertingService.create(
      createAlertingRuleDto,
      req.organizationId!,
    );
  }

  /**
   * Retrieves alerting rules for the resolved organization with optional filters.
   */
  @Get()
  @RequiresPermission(Permission.ALERTING_READ)
  @ApiOperation({ summary: "List all alerting rules" })
  @ApiOkResponse({
    description: "Successfully retrieved alerting rules list.",
    type: PaginatedResponseDto,
  })
  async findAll(
    @Query() query: ListAlertingRulesQueryDto,
    @Req() req: RequestWithOrg,
  ): Promise<PaginatedResponseDto<AlertingRule>> {
    const [data, total] = await this.alertingService.findAll(
      query,
      req.organizationId!,
    );
    return new PaginatedResponseDto(
      data,
      total,
      query.skip ?? 0,
      query.take ?? 20,
    );
  }

  /**
   * Retrieves a single alerting rule by ID within the resolved organization.
   */
  @Get(":id")
  @RequiresPermission(Permission.ALERTING_READ)
  @ApiOperation({ summary: "Get alerting rule by ID" })
  @ApiParam({ name: "id", description: "The UUID of the alerting rule" })
  @ApiOkResponse({
    description: "The alerting rule was found.",
    type: AlertingRule,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async findOne(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<AlertingRule> {
    return await this.alertingService.findOne(id, req.organizationId!);
  }

  /**
   * Updates an existing alerting rule in the resolved organization.
   */
  @Patch(":id")
  @RequiresPermission(Permission.ALERTING_WRITE)
  @ApiOperation({ summary: "Update an alerting rule" })
  @ApiParam({
    name: "id",
    description: "The UUID of the alerting rule to update",
  })
  @ApiOkResponse({
    description: "The alerting rule has been successfully updated.",
    type: AlertingRule,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "An alerting rule with this name already exists.",
    type: ErrorResponseDto,
  })
  async update(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() updateAlertingRuleDto: UpdateAlertingRuleDto,
    @Req() req: RequestWithOrg,
  ): Promise<AlertingRule> {
    return await this.alertingService.update(
      id,
      req.organizationId!,
      updateAlertingRuleDto,
    );
  }

  /**
   * Removes an alerting rule in the resolved organization.
   */
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequiresPermission(Permission.ALERTING_WRITE)
  @ApiOperation({ summary: "Delete an alerting rule" })
  @ApiParam({
    name: "id",
    description: "The UUID of the alerting rule to remove",
  })
  @ApiNoContentResponse({ description: "Alerting rule successfully removed." })
  @ApiResponse({ status: 204, description: "Alerting rule deleted" })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Not Found.",
    type: ErrorResponseDto,
  })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithOrg,
  ): Promise<void> {
    await this.alertingService.remove(id, req.organizationId!);
  }
}
