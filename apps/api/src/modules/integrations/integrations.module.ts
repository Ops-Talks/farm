import { forwardRef, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { WebhookService } from "./webhook.service.ts";
import { IntegrationsListenerService } from "./integrations-listener.service.ts";
import { IntegrationCredential } from "./entities/integration-credential.entity.ts";
import { IntegrationCredentialService } from "./integration-credential.service.ts";
import { IntegrationCredentialController } from "./integration-credential.controller.ts";
import { ArgoCDService } from "./argocd.service.ts";
import { ArgoCDController } from "./argocd.controller.ts";
import { CircleCIService } from "./circleci.service.ts";
import { CircleCIController } from "./circleci.controller.ts";
import { JenkinsService } from "./jenkins.service.ts";
import { JenkinsController } from "./jenkins.controller.ts";
import { TravisCIService } from "./travisci.service.ts";
import { TravisCIController } from "./travisci.controller.ts";
import { WebhookReceiverController } from "./webhook-receiver.controller.ts";
import { GitHubActionsService } from "./github-actions.service.ts";
import { GitHubActionsController } from "./github-actions.controller.ts";
import { AzureDevOpsService } from "./azure-devops.service.ts";
import { AzureDevOpsController } from "./azure-devops.controller.ts";
import { PipelinesModule } from "../pipelines/pipelines.module.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { CredentialCryptoModule } from "../../common/crypto/credential-crypto.module.ts";

/**
 * Module that registers webhook notification services, domain event listeners,
 * integration credential management, and CI/CD integration services for
 * ArgoCD, CircleCI, Jenkins, Travis CI, GitHub Actions, and Azure DevOps.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([IntegrationCredential]),
    CredentialCryptoModule,
    forwardRef(() => PipelinesModule),
  ],
  controllers: [
    IntegrationCredentialController,
    ArgoCDController,
    CircleCIController,
    JenkinsController,
    TravisCIController,
    WebhookReceiverController,
    GitHubActionsController,
    AzureDevOpsController,
  ],
  providers: [
    WebhookService,
    IntegrationsListenerService,
    IntegrationCredentialService,
    ArgoCDService,
    CircleCIService,
    JenkinsService,
    TravisCIService,
    GitHubActionsService,
    AzureDevOpsService,
  ],
  exports: [
    WebhookService,
    IntegrationCredentialService,
    ArgoCDService,
    CircleCIService,
    JenkinsService,
    TravisCIService,
    GitHubActionsService,
    AzureDevOpsService,
  ],
})
export class IntegrationsModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-integrations",
    version: "1.0.0",
    description: "Slack and Teams webhook integrations",
  };
}
