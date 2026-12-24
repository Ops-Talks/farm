import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { OpaResult } from "./entities/opa-result.entity.ts";
import { OpaService } from "./opa.service.ts";
import { OpaController } from "./opa.controller.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module for Open Policy Agent (OPA) integration.
 *
 * Provides:
 * - OpaService: HTTP facade for a standalone OPA server and result persistence.
 * - OpaController: REST endpoints under /api/v1/opa.
 */
@Module({
  imports: [TypeOrmModule.forFeature([OpaResult])],
  controllers: [OpaController],
  providers: [OpaService],
  exports: [OpaService],
})
export class OpaModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-opa",
    version: "1.0.0",
    description:
      "Open Policy Agent (OPA) integration for on-demand policy evaluation",
  };
}
