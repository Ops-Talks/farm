import { forwardRef, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { PipelinesService } from "./pipelines.service.ts";
import { PipelinesController } from "./pipelines.controller.ts";
import { PipelineProcessor } from "./pipeline.processor.ts";
import { Pipeline } from "./entities/pipeline.entity.ts";
import { PipelineRun } from "./entities/pipeline-run.entity.ts";
import { HelmDeployExecutor } from "../helm/helm-deploy.executor.ts";
import { BuildStageExecutor } from "./build-stage.executor.ts";
import { InfracostStageExecutor } from "./infracost-stage.executor.ts";
import { CloudModule } from "../cloud/cloud.module.ts";
import { IntegrationCredential } from "../integrations/entities/integration-credential.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Deployment } from "../environments/entities/deployment.entity.ts";
import { Environment } from "../environments/entities/environment.entity.ts";
import { IntegrationsModule } from "../integrations/integrations.module.ts";
import { EnvironmentsModule } from "../environments/environments.module.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";
import { CredentialCryptoModule } from "../../common/crypto/credential-crypto.module.ts";

const isTest = process.env.NODE_ENV === "test";

/**
 * Feature module for pipeline definition management and BullMQ-based execution.
 * BullMQ queue registration is skipped in test environments to avoid requiring
 * a live Redis connection during e2e tests.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Pipeline,
      PipelineRun,
      IntegrationCredential,
      Component,
      Deployment,
      Environment,
    ]),
    ...(isTest
      ? []
      : [BullModule.registerQueue({ name: QUEUE_NAMES.PIPELINE_EXECUTION })]),
    CloudModule,
    CredentialCryptoModule,
    forwardRef(() => IntegrationsModule),
    EnvironmentsModule,
  ],
  controllers: [PipelinesController],
  providers: [
    PipelinesService,
    HelmDeployExecutor,
    BuildStageExecutor,
    InfracostStageExecutor,
    ...backgroundJobProviders([PipelineProcessor]),
  ],
  exports: [PipelinesService],
})
export class PipelinesModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-pipelines",
    version: "1.0.0",
    description: "Pipeline definition and execution",
  };
}
