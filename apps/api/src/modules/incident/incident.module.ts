import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Incident } from "./entities/incident.entity.ts";
import { IncidentUpdate } from "./entities/incident-update.entity.ts";
import { PostMortem } from "./entities/post-mortem.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Environment } from "../environments/entities/environment.entity.ts";
import { IncidentService } from "./incident.service.ts";
import { IncidentUpdateService } from "./incident-update.service.ts";
import { PostMortemService } from "./post-mortem.service.ts";
import { IncidentController } from "./incident.controller.ts";
import { PostMortemController } from "./post-mortem.controller.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Module for incident management, timeline tracking, and post-mortem analysis.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Incident,
      IncidentUpdate,
      PostMortem,
      Component,
      Environment,
    ]),
  ],
  controllers: [IncidentController, PostMortemController],
  providers: [IncidentService, IncidentUpdateService, PostMortemService],
  exports: [IncidentService],
})
export class IncidentModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-incidents",
    version: "1.0.0",
    description: "Incident lifecycle management with timeline and post-mortems",
  };
}
