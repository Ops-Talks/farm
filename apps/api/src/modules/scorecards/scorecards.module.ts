import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ScorecardResult } from "./entities/scorecard-result.entity.ts";
import { ScorecardsService } from "./scorecards.service.ts";
import { ScorecardEvaluatorService } from "./scorecard-evaluator.service.ts";
import { ScorecardsController } from "./scorecards.controller.ts";
import { ScorecardSchedulerService } from "./scorecard-scheduler.service.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Team } from "../teams/entities/team.entity.ts";
import { Documentation } from "../documentation/entities/documentation.entity.ts";
import { ApiSpec } from "../api-specs/entities/api-spec.entity.ts";
import { ApiHealthCheck } from "../gateway/entities/api-health-check.entity.ts";
import { Slo } from "../slo/entities/slo.entity.ts";
import { Deployment } from "../environments/entities/deployment.entity.ts";
import { ContainerVulnerability } from "../registry/entities/container-vulnerability.entity.ts";
import { ResourceViolation } from "../tag-policy/entities/resource-violation.entity.ts";
import { OpaResult } from "../opa/entities/opa-result.entity.ts";
import { IacModule } from "../iac/entities/iac-module.entity.ts";
import { IacStack } from "../iac/entities/iac-stack.entity.ts";
import { FluxBinding } from "../kubernetes/entities/flux-binding.entity.ts";
import { ActualCost } from "../finops/entities/actual-cost.entity.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";

/**
 * Feature module for component scorecards.
 *
 * Registers all entity repositories required by ScorecardEvaluatorService
 * and exposes ScorecardsService and ScorecardEvaluatorService so that other
 * modules (e.g. CatalogModule, AnalyticsModule) can inject them.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ScorecardResult,
      Component,
      Team,
      Documentation,
      ApiSpec,
      ApiHealthCheck,
      Slo,
      Deployment,
      ContainerVulnerability,
      ResourceViolation,
      OpaResult,
      IacModule,
      IacStack,
      FluxBinding,
      ActualCost,
    ]),
  ],
  controllers: [ScorecardsController],
  providers: [
    ScorecardsService,
    ScorecardEvaluatorService,
    ...backgroundJobProviders([ScorecardSchedulerService]),
  ],
  exports: [ScorecardsService, ScorecardEvaluatorService],
})
export class ScorecardsModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-scorecards",
    version: "1.0.0",
    description:
      "Component scorecard evaluation, maturity levels, and criterion tracking",
  };
}
