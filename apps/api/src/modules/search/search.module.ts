import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Component } from "../catalog/entities/component.entity.ts";
import { Team } from "../teams/entities/team.entity.ts";
import { Documentation } from "../documentation/entities/documentation.entity.ts";
import { Environment } from "../environments/entities/environment.entity.ts";
import { Pipeline } from "../pipelines/entities/pipeline.entity.ts";
import { ElasticsearchModule } from "../elasticsearch/elasticsearch.module.ts";
import { SearchConfig } from "./entities/search-config.entity.ts";
import { SearchService } from "./search.service.ts";
import { SearchController } from "./search.controller.ts";
import { SearchConfigController } from "./search-config.controller.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module providing quick search and advanced faceted search
 * functionality across catalog entities.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Component,
      Team,
      Documentation,
      Environment,
      Pipeline,
      SearchConfig,
    ]),
    ElasticsearchModule,
  ],
  controllers: [SearchController, SearchConfigController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-search",
    version: "1.0.0",
    description:
      "Quick search across catalog, teams, documentation, environments, and pipelines",
  };
}
