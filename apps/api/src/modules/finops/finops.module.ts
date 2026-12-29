import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { CostEstimate } from "./entities/cost-estimate.entity.ts";
import { ActualCost } from "./entities/actual-cost.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Deployment } from "../environments/entities/deployment.entity.ts";
import { Team } from "../teams/entities/team.entity.ts";
import { FinOpsService } from "./finops.service.ts";
import { OpenCostService } from "./open-cost.service.ts";
import { CostController } from "./cost.controller.ts";
import { ActualCostSyncProcessor } from "./actual-cost-sync.processor.ts";
import { FinOpsScheduler } from "./finops-scheduler.service.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";

const isTest = process.env.NODE_ENV === "test";

/**
 * FinOps feature module.
 *
 * Provides:
 * - CostEstimate management (infracost pipeline integration)
 * - ActualCost sync from OpenCost
 * - Cost API endpoints (component actuals, team summary, platform summary)
 * - Scheduled BullMQ cost-sync job (non-test environments only)
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CostEstimate,
      ActualCost,
      Component,
      Deployment,
      Team,
    ]),
    ...(isTest
      ? []
      : [BullModule.registerQueue({ name: QUEUE_NAMES.COST_SYNC })]),
  ],
  providers: [
    FinOpsService,
    OpenCostService,
    ...backgroundJobProviders([ActualCostSyncProcessor, FinOpsScheduler]),
  ],
  controllers: [CostController],
  exports: [FinOpsService, OpenCostService],
})
export class FinOpsModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-finops",
    version: "1.0.0",
    description:
      "FinOps: Infracost pipeline integration and OpenCost component cost visibility",
  };
}
