import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Logger,
  HttpCode,
  HttpStatus,
  Optional,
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
import { CloudResourceService } from "./cloud-resource.service.ts";
import { CloudCostService } from "./cloud-cost.service.ts";
import { CloudSecretsService } from "./cloud-secrets.service.ts";
import { DiscoverResourcesDto } from "./dto/discover-resources.dto.ts";
import { CloudCostDto } from "./dto/cloud-cost.dto.ts";
import { ResolveSecretDto } from "./dto/resolve-secret.dto.ts";
import { CloudResource } from "./interfaces/cloud-resource.interface.ts";
import { OrgRequired } from "../../common/decorators/org-required.decorator.ts";
import { RequiresPermission } from "../../common/decorators/requires-permission.decorator.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { PermissionGuard } from "../../common/guards/permission.guard.ts";
import { Permission } from "../../common/rbac/permissions.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

/**
 * Controller that exposes cloud resource discovery, cost, and secret
 * resolution endpoints. All routes are protected with JWT authentication and
 * scoped to the organization provided in X-Organization-Id.
 */
@ApiTags("Cloud")
@ApiBearerAuth()
@ApiHeader({
  name: "X-Organization-Id",
  required: true,
  description:
    "Organization context — all resources are scoped to this organization.",
})
@OrgRequired()
@UseGuards(OrgRequiredGuard, PermissionGuard)
@Controller("cloud")
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: "Unauthorized — missing or invalid JWT.",
})
@ApiResponse({
  status: HttpStatus.FORBIDDEN,
  description:
    "Forbidden — missing organization context or insufficient permissions.",
})
export class CloudResourceController {
  private readonly logger = new Logger(CloudResourceController.name);

  constructor(
    @Optional() private readonly cloudResourceService?: CloudResourceService,
    @Optional() private readonly cloudCostService?: CloudCostService,
    @Optional() private readonly cloudSecretsService?: CloudSecretsService,
  ) {}

  /**
   * Discovers cloud resources for the resolved organization across all or a
   * specific cloud provider.
   */
  @Get("resources")
  @RequiresPermission(Permission.CLOUD_READ)
  @ApiOperation({
    summary: "Discover cloud resources",
    description:
      "Returns cloud resources tagged with farm:component or farm.io/component. " +
      "Specify provider to limit to a single cloud.",
  })
  @ApiQuery({
    name: "provider",
    required: false,
    enum: ["aws", "gcp", "azure"],
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "List of discovered cloud resources",
  })
  async discoverResources(
    @Query() query: DiscoverResourcesDto,
    @Req() req: RequestWithOrg,
  ): Promise<CloudResource[]> {
    const organizationId = req.organizationId!;
    if (!this.cloudResourceService) {
      this.logger.warn("CloudResourceService not available");
      return [];
    }

    if (query.provider) {
      return this.cloudResourceService.discoverByProvider(
        organizationId,
        query.provider,
      );
    }
    return this.cloudResourceService.discoverAll(organizationId);
  }

  /**
   * Returns aggregated cost data for the resolved organization from all
   * configured cloud providers.
   */
  @Get("cost")
  @RequiresPermission(Permission.CLOUD_READ)
  @ApiOperation({
    summary: "Get cloud cost data",
    description:
      "Returns cost data for the organization from all configured cloud providers.",
  })
  @ApiQuery({ name: "days", required: false, type: Number, example: 30 })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Aggregated cost entries per provider",
  })
  async getCost(
    @Query() query: CloudCostDto,
    @Req() req: RequestWithOrg,
  ): Promise<unknown[]> {
    if (!this.cloudCostService) {
      this.logger.warn("CloudCostService not available");
      return [];
    }
    const days = query.days ?? 30;
    return this.cloudCostService.getAggregatedCost(req.organizationId!, days);
  }

  /**
   * Resolves a cloud secret reference to its plain-text value.
   */
  @Post("secrets/resolve")
  @RequiresPermission(Permission.CLOUD_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Resolve a cloud secret reference",
    description:
      "Resolves AWS Secrets Manager, GCP Secret Manager, or Azure Key Vault references.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Resolved secret value",
    schema: { type: "object", properties: { value: { type: "string" } } },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Unsupported secret ref format",
  })
  async resolveSecret(
    @Body() dto: ResolveSecretDto,
    @Req() req: RequestWithOrg,
  ): Promise<{ value: string }> {
    if (!this.cloudSecretsService) {
      throw new Error("CloudSecretsService not available");
    }
    const value = await this.cloudSecretsService.resolve(
      dto.ref,
      req.organizationId!,
    );
    return { value };
  }

  /**
   * Lists which cloud providers are connected for the resolved organization.
   */
  @Get("providers")
  @RequiresPermission(Permission.CLOUD_READ)
  @ApiOperation({
    summary: "List connected cloud providers",
    description:
      "Returns the list of cloud providers that have credentials configured for the organization.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "List of connected provider identifiers",
    schema: {
      type: "object",
      properties: {
        providers: { type: "array", items: { type: "string" } },
      },
    },
  })
  async listConnectedProviders(
    @Req() req: RequestWithOrg,
  ): Promise<{ providers: string[] }> {
    if (!this.cloudResourceService) {
      return { providers: [] };
    }
    const providers = await this.cloudResourceService.listConnectedProviders(
      req.organizationId!,
    );
    return { providers };
  }
}
