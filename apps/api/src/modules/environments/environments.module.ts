import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Environment } from "./entities/environment.entity.ts";
import { Deployment } from "./entities/deployment.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { EnvironmentsService } from "./environments.service.ts";
import { DeploymentsService } from "./deployments.service.ts";
import { EnvironmentsController } from "./environments.controller.ts";
import { DeploymentsController } from "./deployments.controller.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Module for managing deployment environments and deployment tracking.
 * Provides CRUD for environments and deployment lifecycle management.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Environment, Deployment, Component])],
  controllers: [EnvironmentsController, DeploymentsController],
  providers: [EnvironmentsService, DeploymentsService],
  exports: [EnvironmentsService, DeploymentsService],
})
export class EnvironmentsModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-environments",
    version: "1.0.0",
    description: "Environment and deployment management",
  };
}
