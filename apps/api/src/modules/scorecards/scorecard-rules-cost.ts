import { Logger } from "@nestjs/common";
import { Repository } from "typeorm";
import { Component } from "../catalog/entities/component.entity.ts";
import { ActualCost } from "../finops/entities/actual-cost.entity.ts";
import { ScorecardCriterionResult } from "./entities/scorecard-result.entity.ts";

/**
 * cost criteria: budget configured and latest actual cost within budget.
 */
export class CostEvaluator {
  private readonly logger = new Logger("ScorecardEvaluatorService");

  constructor(private readonly actualCostRepository: Repository<ActualCost>) {}

  // ---------------------------------------------------------------------------
  // Category: cost
  // ---------------------------------------------------------------------------

  /** Rule 15 — component has a non-null cost budget threshold. */
  evaluateHasCostBudget(component: Component): ScorecardCriterionResult {
    return {
      id: "has-cost-budget",
      name: "Has Cost Budget",
      category: "cost",
      passed: component.costBudgetUsd != null,
      weight: 0.5,
      description:
        "Component must have a monthly cost budget (costBudgetUsd) configured.",
    };
  }

  /**
   * Rule 16 — the latest actual cost is within the configured budget.
   * notApplicable when costBudgetUsd is not set.
   */
  async evaluateWithinCostBudget(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "within-cost-budget",
      name: "Within Cost Budget",
      category: "cost",
      weight: 1.0,
      description:
        "The latest actual cost must not exceed the configured monthly budget.",
    };

    if (component.costBudgetUsd == null) {
      return { ...base, passed: false, notApplicable: true };
    }

    try {
      const latestCost = await this.actualCostRepository.findOne({
        where: { componentId: component.id },
        order: { createdAt: "DESC" },
      });

      if (!latestCost) {
        return { ...base, passed: false, notApplicable: true };
      }

      return {
        ...base,
        passed: latestCost.totalCost <= component.costBudgetUsd,
      };
    } catch (err) {
      this.logger.warn(
        `within-cost-budget query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }
}
