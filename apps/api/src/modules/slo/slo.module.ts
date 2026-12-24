import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SloService } from "./slo.service.ts";
import { SloCalculatorService } from "./slo-calculator.service.ts";
import { SloController } from "./slo.controller.ts";
import { Slo } from "./entities/slo.entity.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Module for managing Service Level Objectives and error budget calculations.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Slo])],
  controllers: [SloController],
  providers: [SloService, SloCalculatorService],
  exports: [SloService],
})
export class SloModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-slo",
    version: "1.0.0",
    description:
      "SLO management, error budget calculation, and burn rate monitoring",
  };
}
