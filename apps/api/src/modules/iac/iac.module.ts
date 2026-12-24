import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { IacService } from "./iac.service.ts";
import { IacController } from "./iac.controller.ts";
import { IacResourceService } from "./iac-resource.service.ts";
import { IacModuleService } from "./iac-module.service.ts";
import { IacModuleSyncService } from "./iac-module-sync.service.ts";
import { IacModuleController } from "./iac-module.controller.ts";
import { IacStack } from "./entities/iac-stack.entity.ts";
import { IacRun } from "./entities/iac-run.entity.ts";
import { IacModuleDrift } from "./entities/iac-module-drift.entity.ts";
import { IacModule as IacModuleEntity } from "./entities/iac-module.entity.ts";
import { IacModuleVersion } from "./entities/iac-module-version.entity.ts";
import { IacResource } from "./entities/iac-resource.entity.ts";
import { IacResourceDependency } from "./entities/iac-resource-dependency.entity.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module for IaC visibility:
 * - Stack management, run ingestion, and module drift tracking (FARM-E70)
 * - IaC Module Catalog with metadata sync (FARM-E68)
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      IacStack,
      IacRun,
      IacModuleDrift,
      IacModuleEntity,
      IacModuleVersion,
      IacResource,
      IacResourceDependency,
    ]),
  ],
  controllers: [IacController, IacModuleController],
  providers: [
    IacService,
    IacResourceService,
    IacModuleService,
    IacModuleSyncService,
  ],
  exports: [IacService, IacResourceService, IacModuleService],
})
export class IacModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-iac",
    version: "1.0.0",
    description:
      "IaC stack management, run ingestion (Cultivator), and module drift tracking (Agronomist)",
  };
}
