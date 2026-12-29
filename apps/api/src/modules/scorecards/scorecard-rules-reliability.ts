import { Logger } from "@nestjs/common";
import { Repository } from "typeorm";
import { Component } from "../catalog/entities/component.entity.ts";
import { Slo } from "../slo/entities/slo.entity.ts";
import {
  Deployment,
  DeploymentStatus,
} from "../environments/entities/deployment.entity.ts";
import { ApiSpec } from "../api-specs/entities/api-spec.entity.ts";
import { ApiHealthCheck } from "../gateway/entities/api-health-check.entity.ts";
import { ScorecardCriterionResult } from "./entities/scorecard-result.entity.ts";
import { API_SPEC_KINDS } from "./scorecard-constants.ts";

/**
 * reliability criteria: SLO, deployment success rate, health check.
 */
export class ReliabilityEvaluator {
  private readonly logger = new Logger("ScorecardEvaluatorService");

  constructor(
    private readonly sloRepository: Repository<Slo>,
    private readonly deploymentRepository: Repository<Deployment>,
    private readonly apiSpecRepository: Repository<ApiSpec>,
    private readonly apiHealthCheckRepository: Repository<ApiHealthCheck>,
  ) {}

  // ---------------------------------------------------------------------------
  // Category: reliability
  // ---------------------------------------------------------------------------

  /** Rule 6 — at least one enabled SLO exists for the component. */
  async evaluateHasSlo(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    let passed = false;

    try {
      const count = await this.sloRepository.count({
        where: { componentId: component.id, enabled: true },
      });
      passed = count > 0;
    } catch (err) {
      this.logger.warn(
        `has-slo query failed for component ${component.id}: ${String(err)}`,
      );
      return {
        id: "has-slo",
        name: "Has SLO",
        category: "reliability",
        passed: false,
        weight: 1.0,
        description: "Component must have at least one enabled SLO.",
        notApplicable: true,
      };
    }

    return {
      id: "has-slo",
      name: "Has SLO",
      category: "reliability",
      passed,
      weight: 1.0,
      description: "Component must have at least one enabled SLO.",
    };
  }

  /**
   * Rule 7 — deployment success rate over the last 10 deployments is >= 80%.
   * notApplicable when no deployments exist.
   */
  async evaluateDeploymentSuccessRate(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "deployment-success-rate",
      name: "Deployment Success Rate",
      category: "reliability",
      weight: 1.0,
      description:
        "At least 80% of the last 10 deployments must have succeeded.",
    };

    try {
      const deployments = await this.deploymentRepository.find({
        where: { componentId: component.id },
        order: { createdAt: "DESC" },
        take: 10,
      });

      if (deployments.length === 0) {
        return { ...base, passed: false, notApplicable: true };
      }

      const succeeded = deployments.filter(
        (d) => d.status === DeploymentStatus.SUCCEEDED,
      ).length;

      return { ...base, passed: succeeded / deployments.length >= 0.8 };
    } catch (err) {
      this.logger.warn(
        `deployment-success-rate query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }

  /**
   * Rule 8 — at least one ApiSpec for this component has an associated
   * ApiHealthCheck record. Only applicable for SERVICE, API, and WEBSITE kinds.
   */
  async evaluateHasHealthCheck(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "has-health-check",
      name: "Has Health Check",
      category: "reliability",
      weight: 0.8,
      description:
        "At least one API spec for the component must have a health check. Applicable only for SERVICE, API, and WEBSITE kinds.",
    };

    if (!API_SPEC_KINDS.includes(component.kind)) {
      return { ...base, passed: false, notApplicable: true };
    }

    try {
      const apiSpecs = await this.apiSpecRepository.find({
        where: { componentId: component.id },
        select: { id: true },
      });

      if (apiSpecs.length === 0) {
        return { ...base, passed: false };
      }

      const apiSpecIds = apiSpecs.map((s) => s.id);

      const healthCheckCount = await this.apiHealthCheckRepository
        .createQueryBuilder("hc")
        .where("hc.apiSpecId IN (:...ids)", { ids: apiSpecIds })
        .getCount();

      return { ...base, passed: healthCheckCount > 0 };
    } catch (err) {
      this.logger.warn(
        `has-health-check query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }
}
