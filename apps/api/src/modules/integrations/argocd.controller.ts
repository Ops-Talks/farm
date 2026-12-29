import {
  Controller,
  Get,
  Post,
  Param,
  HttpStatus,
  UseGuards,
  Req,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiHeader,
} from "@nestjs/swagger";
import { ArgoCDService, ArgoCDApplication } from "./argocd.service.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";

/**
 * Controller exposing organization-scoped ArgoCD application endpoints.
 */
@ApiTags("ArgoCD")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("argocd")
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized - Authentication token is missing or invalid.",
  type: ErrorResponseDto,
})
@ApiResponse({
  status: HttpStatus.FORBIDDEN,
  description: "Forbidden — insufficient permissions or organization context.",
  type: ErrorResponseDto,
})
export class ArgoCDController {
  constructor(private readonly argoCDService: ArgoCDService) {}

  /**
   * Lists all ArgoCD applications for the resolved organization.
   */
  @Get("applications")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "List ArgoCD applications" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns ArgoCD applications.",
  })
  async listApplications(
    @Req() req: RequestWithOrg,
  ): Promise<ArgoCDApplication[]> {
    return this.argoCDService.listApplications(req.organizationId!);
  }

  /**
   * Returns a single ArgoCD application by name for the resolved organization.
   */
  @Get("applications/:name")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "Get a single ArgoCD application" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns the ArgoCD application.",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "ArgoCD credential not configured or application not found.",
    type: ErrorResponseDto,
  })
  async getApplication(
    @Param("name") name: string,
    @Req() req: RequestWithOrg,
  ): Promise<ArgoCDApplication> {
    return this.argoCDService.getApplication(req.organizationId!, name);
  }

  /**
   * Triggers an ArgoCD sync for the specified application.
   */
  @Post("applications/:name/sync")
  @RequiresPermission(Permission.INTEGRATION_WRITE)
  @ApiOperation({ summary: "Trigger an ArgoCD application sync" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Sync triggered successfully.",
  })
  async syncApplication(
    @Param("name") name: string,
    @Req() req: RequestWithOrg,
  ): Promise<Record<string, unknown>> {
    return this.argoCDService.syncApplication(req.organizationId!, name);
  }
}
