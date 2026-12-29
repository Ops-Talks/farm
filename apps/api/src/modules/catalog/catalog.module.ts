import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { CatalogController } from "./catalog.controller.ts";
import { CatalogService } from "./catalog.service.ts";
import { Component } from "./entities/component.entity.ts";
import {
  CatalogDiscoveryProcessor,
  CATALOG_DISCOVERY_QUEUE,
} from "./processors/catalog-discovery.processor.ts";
import {
  ContainerImageSyncProcessor,
  CONTAINER_IMAGE_SYNC_QUEUE,
} from "./processors/container-image-sync.processor.ts";
import { ContainerImageSyncScheduler } from "./processors/container-image-sync.scheduler.ts";
import { RegistryModule } from "../registry/registry.module.ts";
import { FinOpsModule } from "../finops/finops.module.ts";
import { PipelinesModule } from "../pipelines/pipelines.module.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";

const isTest = process.env.NODE_ENV === "test";

/**
 * Module for the software component catalog.
 * Manages all trackable software assets in the organization.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Component]),
    ...(isTest
      ? []
      : [
          BullModule.registerQueue({ name: CATALOG_DISCOVERY_QUEUE }),
          BullModule.registerQueue({ name: CONTAINER_IMAGE_SYNC_QUEUE }),
          RegistryModule,
        ]),
    FinOpsModule,
    PipelinesModule,
  ],
  controllers: [CatalogController],
  providers: [
    CatalogService,
    ...backgroundJobProviders([
      CatalogDiscoveryProcessor,
      ContainerImageSyncProcessor,
      ContainerImageSyncScheduler,
    ]),
  ],
  exports: [CatalogService],
})
export class CatalogModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-catalog",
    version: "1.0.0",
    description: "Software catalog management",
  };
}
