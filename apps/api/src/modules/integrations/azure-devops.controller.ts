import { Controller, Get, HttpStatus, Req, UseGuards } from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiHeader,
} from "@nestjs/swagger";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { AzureDevOpsService } from "./azure-devops.service.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";

/**
 * Controller exposing organization-scoped Azure DevOps pipeline endpoints.
 */
@ApiTags("Integrations")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("integrations/azure-devops")
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized — missing or invalid JWT.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.FORBIDDEN,
  description: "Forbidden — insufficient permissions or organization context.",
  type: ErrorResponseDto,
})
export class AzureDevOpsController {
  constructor(private readonly service: AzureDevOpsService) {}

  @Get("pipelines")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "List Azure DevOps pipelines" })
  async listPipelines(@Req() req: RequestWithOrg) {
    return this.service.listPipelines(req.organizationId!);
  }
}
