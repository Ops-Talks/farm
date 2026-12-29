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
import { TravisCIService, TravisCIBuild } from "./travisci.service.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { ErrorResponseDto } from "../../common/dto/error-response.dto.ts";

/**
 * Controller exposing organization-scoped Travis CI build endpoints.
 */
@ApiTags("Travis CI")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("travisci")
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
export class TravisCIController {
  constructor(private readonly travisCIService: TravisCIService) {}

  /**
   * Lists Travis CI builds for the resolved organization.
   */
  @Get("builds")
  @RequiresPermission(Permission.INTEGRATION_READ)
  @ApiOperation({ summary: "List Travis CI builds" })
  @ApiQuery({
    name: "repoSlug",
    required: false,
    description: "Filter builds by repository slug (e.g. owner/repo)",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Returns Travis CI builds.",
  })
  async listBuilds(
    @Query("repoSlug") repoSlug: string | undefined,
    @Req() req: RequestWithOrg,
  ): Promise<TravisCIBuild[]> {
    return this.travisCIService.listBuilds(req.organizationId!, repoSlug);
  }

  /**
   * Restarts a Travis CI build by id.
   */
  @Post("builds/:id/restart")
  @RequiresPermission(Permission.INTEGRATION_WRITE)
  @ApiOperation({ summary: "Restart a Travis CI build" })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Build restart triggered successfully.",
  })
  async restartBuild(
    @Param("id") id: string,
    @Req() req: RequestWithOrg,
  ): Promise<Record<string, unknown>> {
    return this.travisCIService.restartBuild(req.organizationId!, id);
  }
}
