import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { DocumentationController } from "./documentation.controller.ts";
import { DocumentationService } from "./documentation.service.ts";
import { DocumentationBuildService } from "./documentation-build.service.ts";
import { Documentation } from "./entities/documentation.entity.ts";
import { DocumentationBuild } from "./entities/documentation-build.entity.ts";
import { DocsWebhookController } from "./docs-webhook.controller.ts";
import { DocsBuildProcessor } from "./docs-build.processor.ts";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";

const isTest = process.env.NODE_ENV === "test";

/**
 * Module for managing technical documentation associated with catalog components.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Documentation, DocumentationBuild]),
    ...(isTest
      ? []
      : [BullModule.registerQueue({ name: QUEUE_NAMES.DOCS_BUILD })]),
  ],
  controllers: [
    DocumentationController,
    ...(isTest ? [] : [DocsWebhookController]),
  ],
  providers: [
    DocumentationService,
    DocumentationBuildService,
    ...backgroundJobProviders([DocsBuildProcessor]),
  ],
  exports: [DocumentationService, DocumentationBuildService],
})
export class DocumentationModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-documentation",
    version: "1.0.0",
    description: "Technical documentation management",
  };
}
