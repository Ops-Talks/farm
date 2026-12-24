import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Component } from "../catalog/entities/component.entity.ts";
import { Team } from "../teams/entities/team.entity.ts";
import { Documentation } from "../documentation/entities/documentation.entity.ts";
import { Environment } from "../environments/entities/environment.entity.ts";
import { Pipeline } from "../pipelines/entities/pipeline.entity.ts";
import { ElasticsearchService } from "./elasticsearch.service.ts";
import { SearchIndexService } from "./search-index.service.ts";
import { SearchSubscriber } from "./search.subscriber.ts";
import { SearchReindexController } from "./search-reindex.controller.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module that provides Elasticsearch indexing and advanced search
 * capabilities for the Farm platform.
 *
 * Responsibilities:
 * - Manages the @elastic/elasticsearch Client lifecycle via ElasticsearchService.
 * - Maps domain entities to SearchDocument objects via SearchIndexService.
 * - Keeps the index up to date via SearchSubscriber (TypeORM entity subscriber).
 * - Exposes an admin-only POST /search/reindex endpoint via SearchReindexController.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Component,
      Team,
      Documentation,
      Environment,
      Pipeline,
    ]),
  ],
  controllers: [SearchReindexController],
  providers: [ElasticsearchService, SearchIndexService, SearchSubscriber],
  exports: [ElasticsearchService, SearchIndexService],
})
export class ElasticsearchModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-elasticsearch",
    version: "1.0.0",
    description: "Elasticsearch search indexing and advanced search backend",
  };
}
