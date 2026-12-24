import { Module } from "@nestjs/common";
import { AwsService } from "./aws/aws.service.ts";
import { GcpService } from "./gcp/gcp.service.ts";
import { AzureService } from "./azure/azure.service.ts";
import { CloudResourceService } from "./cloud-resource.service.ts";
import { CloudCostService } from "./cloud-cost.service.ts";
import { CloudSecretsService } from "./cloud-secrets.service.ts";
import { CloudResourceController } from "./cloud-resource.controller.ts";
import { AwsEcsExecutor } from "./executors/aws-ecs.executor.ts";
import { AwsLambdaExecutor } from "./executors/aws-lambda.executor.ts";
import { GcpCloudRunExecutor } from "./executors/gcp-cloud-run.executor.ts";
import { AzureContainerAppsExecutor } from "./executors/azure-container-apps.executor.ts";
import { IntegrationsModule } from "../integrations/integrations.module.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module for cloud provider integrations.
 * Provides resource discovery, cost reporting, secret resolution, and
 * pipeline executors for AWS, GCP, and Azure.
 *
 * All provider services gracefully degrade when credentials are not
 * configured for an organization.
 */
@Module({
  imports: [IntegrationsModule],
  controllers: [CloudResourceController],
  providers: [
    AwsService,
    GcpService,
    AzureService,
    CloudResourceService,
    CloudCostService,
    CloudSecretsService,
    AwsEcsExecutor,
    AwsLambdaExecutor,
    GcpCloudRunExecutor,
    AzureContainerAppsExecutor,
  ],
  exports: [
    AwsService,
    GcpService,
    AzureService,
    CloudResourceService,
    CloudCostService,
    CloudSecretsService,
    AwsEcsExecutor,
    AwsLambdaExecutor,
    GcpCloudRunExecutor,
    AzureContainerAppsExecutor,
  ],
})
export class CloudModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-cloud",
    version: "1.0.0",
    description: "Cloud provider integrations (AWS, GCP, Azure)",
  };
}
