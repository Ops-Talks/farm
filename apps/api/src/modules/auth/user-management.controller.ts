import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  Optional,
  Inject,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Request as ExpressRequest } from "express";
import { OrgRole } from "@farm/types";
import {
  ManagedUserView,
  UserListResult,
  UserManagementService,
} from "./user-management.service.ts";
import { UpdateUserRoleDto } from "./dto/update-user-role.dto.ts";
import { SuspendUserDto } from "./dto/suspend-user.dto.ts";
import { AdminCreateUserDto } from "./dto/admin-create-user.dto.ts";
import { AuditLogService } from "../audit-log/audit-log.service.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";
import { ListUsersQueryDto } from "./dto/list-users-query.dto.ts";

interface AuthenticatedRequest extends ExpressRequest {
  user: { userId: string; username: string; roles: string[] };
}

/**
 * REST endpoints for Phase 37 user management dashboard.
 */
@ApiTags("User Management")
@ApiBearerAuth()
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized — missing or invalid JWT.",
  type: ErrorResponseDto,
})
@Controller("users")
export class UserManagementController {
  constructor(
    private readonly userMgmt: UserManagementService,
    @Optional()
    @Inject(AuditLogService)
    private readonly auditLog?: AuditLogService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List users (platform-wide or org-scoped)" })
  @ApiQuery({
    name: "orgId",
    required: false,
    description: "Filter users by organization UUID",
  })
  @ApiQuery({
    name: "search",
    required: false,
    description: "Search by username, email, or display name",
  })
  @ApiQuery({
    name: "role",
    required: false,
    enum: OrgRole,
    description: "Filter by organization role",
  })
  @ApiQuery({
    name: "page",
    required: false,
    type: Number,
    description: "Page number (default: 1)",
  })
  @ApiQuery({
    name: "pageSize",
    required: false,
    type: Number,
    description: "Page size (default: 25, max: 100)",
  })
  @ApiOkResponse({ description: "Paginated user list." })
  async list(
    @Request() req: AuthenticatedRequest,
    @Query() query: ListUsersQueryDto = {},
  ): Promise<UserListResult> {
    return this.userMgmt.listUsers(req.user, {
      orgId: query.orgId,
      search: query.search,
      role: query.role,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a new user (admin)" })
  @ApiBody({ type: AdminCreateUserDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "User created successfully.",
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: "Username or email already taken.",
    type: ErrorResponseDto,
  })
  async create(
    @Body() dto: AdminCreateUserDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<ManagedUserView & { tempPassword?: string }> {
    return this.userMgmt.createUser(req.user, dto);
  }

  @Get(":id")
  @ApiParam({ name: "id", type: String, description: "User UUID" })
  @ApiOperation({ summary: "Get a single managed user" })
  @ApiOkResponse({ description: "Managed user details." })
  async getOne(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<ManagedUserView> {
    return this.userMgmt.getUser(req.user, id);
  }

  @Patch(":id/role")
  @ApiParam({ name: "id", type: String, description: "User UUID" })
  @ApiOperation({ summary: "Change a user's org role" })
  @ApiOkResponse({ description: "Role updated." })
  async updateRole(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserRoleDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<{ userId: string; orgId: string; role: OrgRole }> {
    const updated = await this.userMgmt.updateRole(
      req.user,
      id,
      dto.orgId,
      dto.role,
    );
    return {
      userId: updated.userId,
      orgId: updated.organizationId,
      role: updated.role,
    };
  }

  @Patch(":id/suspend")
  @ApiParam({ name: "id", type: String, description: "User UUID" })
  @ApiOperation({ summary: "Suspend or unsuspend a user (platform admin)" })
  @ApiOkResponse({ description: "User suspension status updated." })
  async suspend(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: SuspendUserDto,
    @Request() req: AuthenticatedRequest,
  ): Promise<{ id: string; suspended: boolean }> {
    const user = await this.userMgmt.setSuspended(req.user, id, dto.suspended);
    return { id: user.id, suspended: user.suspended };
  }

  @Post(":id/reset-password")
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: "id", type: String, description: "User UUID" })
  @ApiOperation({
    summary: "Reset a user's password and email a temporary password",
  })
  @ApiOkResponse({
    description: "Password reset, temporary password returned.",
  })
  async resetPassword(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<{
    tempPasswordExpiresAt: Date;
    tempPassword?: string;
    fallback?: boolean;
  }> {
    return this.userMgmt.resetPassword(req.user, id);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: "id", type: String, description: "User UUID" })
  @ApiOperation({ summary: "Remove user from org or delete globally" })
  @ApiNoContentResponse({ description: "User removed." })
  @ApiResponse({ status: 204, description: "User deleted" })
  async remove(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
    @Query("orgId", new ParseUUIDPipe({ optional: true })) orgId?: string,
  ): Promise<void> {
    await this.userMgmt.deleteUser(req.user, id, orgId);
  }

  @Get(":id/audit-trail")
  @ApiParam({ name: "id", type: String, description: "User UUID" })
  @ApiOperation({ summary: "Audit trail for a managed user" })
  @ApiOkResponse({ description: "Audit trail entries." })
  async auditTrail(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<unknown[]> {
    // Re-use the same authorization check as getUser
    await this.userMgmt.getUser(req.user, id);
    if (!this.auditLog) return [];
    const entries = await this.auditLog.findAll({
      resourceType: "User",
      resourceId: id,
      limit: 200,
    });
    return entries;
  }
}
