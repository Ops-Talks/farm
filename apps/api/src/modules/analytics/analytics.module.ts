import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AnalyticsController } from "./analytics.controller.ts";
import { AnalyticsService } from "./analytics.service.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Deployment } from "../environments/entities/deployment.entity.ts";
import { AuditLog } from "../audit-log/entities/audit-log.entity.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Module for platform analytics including catalog health, DORA metrics,
 * and usage reports.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Component, Deployment, AuditLog])],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-analytics",
    version: "1.0.0",
    description: "Catalog analytics, DORA metrics, and usage reports",
  };
}
