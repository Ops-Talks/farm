import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiHeader,
} from "@nestjs/swagger";
import { JenkinsService, JenkinsJob, JenkinsBuild } from "./jenkins.service.ts";
import { JenkinsBuildHistoryQueryDto } from "./dto/jenkins-query.dto.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";

/**
 * Controller exposing organization-scoped Jenkins job and build endpoints.
 */
@ApiTags("Jenkins")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("jenkins")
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
export class JenkinsController {
  constructor(private readonly jenkinsService: JenkinsService) {}

  /**
   * Lists all Jenkins jobs for the resolved organization.
   */
  @Get("jobs")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "List Jenkins jobs" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns Jenkins jobs.",
  })
  async listJobs(@Req() req: RequestWithOrg): Promise<JenkinsJob[]> {
    return this.jenkinsService.listJobs(req.organizationId!);
  }

  /**
   * Returns the build history for a specific Jenkins job.
   */
  @Get("jobs/:name/builds")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "Get Jenkins job build history" })
  @ApiQuery({
    name: "limit",
    required: false,
    description: "Maximum number of builds to return",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns Jenkins builds.",
  })
  async getBuildHistory(
    @Param("name") name: string,
    @Query() query: JenkinsBuildHistoryQueryDto = {},
    @Req() req: RequestWithOrg,
  ): Promise<JenkinsBuild[]> {
    return this.jenkinsService.getBuildHistory(
      req.organizationId!,
      name,
      query.limit ?? 10,
    );
  }

  /**
   * Triggers a new build for the specified Jenkins job.
   */
  @Post("jobs/:name/build")
  @RequiresPermission(Permission.INTEGRATION_WRITE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Trigger a Jenkins build" })
  @ApiResponse({ status: 200, description: "Jenkins job triggered" })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: "Build triggered successfully.",
  })
  async triggerBuild(
    @Param("name") name: string,
    @Req() req: RequestWithOrg,
  ): Promise<void> {
    return this.jenkinsService.triggerBuild(req.organizationId!, name);
  }
}
