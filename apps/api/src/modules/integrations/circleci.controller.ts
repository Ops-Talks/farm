import {
  Controller,
  Get,
  Post,
  Param,
  Query,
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
import { CircleCIService, CircleCIPipeline } from "./circleci.service.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";

/**
 * Controller exposing organization-scoped CircleCI pipeline endpoints.
 */
@ApiTags("CircleCI")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("circleci")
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
export class CircleCIController {
  constructor(private readonly circleCIService: CircleCIService) {}

  /**
   * Lists CircleCI pipelines for the resolved organization.
   */
  @Get("pipelines")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "List CircleCI pipelines" })
  @ApiQuery({
    name: "vcsUrl",
    required: false,
    description: "Filter pipelines by VCS repository URL",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns CircleCI pipelines.",
  })
  async listPipelines(
    @Query("vcsUrl") vcsUrl: string | undefined,
    @Req() req: RequestWithOrg,
  ): Promise<CircleCIPipeline[]> {
    return this.circleCIService.listPipelines(req.organizationId!, vcsUrl);
  }

  /**
   * Triggers a CircleCI pipeline run for the given project slug.
   */
  @Post("pipelines/:slug/trigger")
  @RequiresPermission(Permission.INTEGRATION_WRITE)
  @ApiOperation({ summary: "Trigger a CircleCI pipeline" })
  @ApiQuery({
    name: "branch",
    required: false,
    description: "Branch to trigger the pipeline on",
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Pipeline triggered successfully.",
  })
  async triggerPipeline(
    @Param("slug") slug: string,
    @Query("branch") branch: string | undefined,
    @Req() req: RequestWithOrg,
  ): Promise<CircleCIPipeline> {
    return this.circleCIService.triggerPipeline(
      req.organizationId!,
      decodeURIComponent(slug),
      branch,
    );
  }
}
