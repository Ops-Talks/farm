import { Logger } from "@nestjs/common";
import { Repository } from "typeorm";
import {
  Component,
  ComponentLifecycle,
} from "../catalog/entities/component.entity.ts";
import { IacModule } from "../iac/entities/iac-module.entity.ts";
import { IacStack } from "../iac/entities/iac-stack.entity.ts";
import { FluxBinding } from "../kubernetes/entities/flux-binding.entity.ts";
import { ScorecardCriterionResult } from "./entities/scorecard-result.entity.ts";

/**
 * infrastructure criteria: IaC, GitOps, production lifecycle.
 */
export class InfrastructureEvaluator {
  private readonly logger = new Logger("ScorecardEvaluatorService");

  constructor(
    private readonly iacModuleRepository: Repository<IacModule>,
    private readonly iacStackRepository: Repository<IacStack>,
    private readonly fluxBindingRepository: Repository<FluxBinding>,
  ) {}

  // ---------------------------------------------------------------------------
  // Category: infrastructure
  // ---------------------------------------------------------------------------

  /** Rule 12 — at least one IacModule or IacStack is linked to the component. */
  async evaluateHasIac(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "has-iac",
      name: "Has IaC",
      category: "infrastructure",
      weight: 0.8,
      description:
        "Component must have at least one linked IaC module or IaC stack.",
    };

    try {
      const [moduleCount, stackCount] = await Promise.all([
        this.iacModuleRepository.count({
          where: { componentId: component.id },
        }),
        this.iacStackRepository.count({
          where: { componentId: component.id },
        }),
      ]);

      return { ...base, passed: moduleCount + stackCount > 0 };
    } catch (err) {
      this.logger.warn(
        `has-iac query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }

  /**
   * Rule 13 — component is managed via GitOps (Flux binding or ArgoCD app).
   *
   * Passes when at least one FluxBinding row exists for the component, or when
   * the component has a non-null `argocdApp` linkage. Both are first-class
   * GitOps paths modelled in FARM.
   */
  async evaluateHasGitops(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "has-gitops",
      name: "Has GitOps",
      category: "infrastructure",
      weight: 0.7,
      description:
        "Component must have at least one Flux GitOps binding or an ArgoCD application linkage.",
    };

    try {
      // Short-circuit on ArgoCD linkage — no DB query needed.
      if (component.argocdApp) {
        return { ...base, passed: true };
      }

      const count = await this.fluxBindingRepository.count({
        where: { componentId: component.id },
      });

      return { ...base, passed: count > 0 };
    } catch (err) {
      this.logger.warn(
        `has-gitops query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }

  /** Rule 14 — component lifecycle is PRODUCTION. */
  evaluateProductionLifecycle(component: Component): ScorecardCriterionResult {
    return {
      id: "production-lifecycle",
      name: "Production Lifecycle",
      category: "infrastructure",
      passed: component.lifecycle === ComponentLifecycle.PRODUCTION,
      weight: 0.5,
      description: "Component lifecycle must be set to PRODUCTION.",
    };
  }
}
