import { Logger } from "@nestjs/common";
import { IsNull, Repository } from "typeorm";
import { Component } from "../catalog/entities/component.entity.ts";
import { ContainerVulnerability } from "../registry/entities/container-vulnerability.entity.ts";
import { VulnerabilitySeverity } from "../registry/enums/vulnerability-severity.enum.ts";
import { ResourceViolation } from "../tag-policy/entities/resource-violation.entity.ts";
import { OpaResult } from "../opa/entities/opa-result.entity.ts";
import { ScorecardCriterionResult } from "./entities/scorecard-result.entity.ts";

/**
 * security criteria: critical/high vulnerabilities and policy violations.
 */
export class SecurityEvaluator {
  private readonly logger = new Logger("ScorecardEvaluatorService");

  constructor(
    private readonly containerVulnerabilityRepository: Repository<ContainerVulnerability>,
    private readonly resourceViolationRepository: Repository<ResourceViolation>,
    private readonly opaResultRepository: Repository<OpaResult>,
  ) {}

  // ---------------------------------------------------------------------------
  // Category: security
  // ---------------------------------------------------------------------------

  /**
   * Returns the most recently scanned image tag for the component, or null
   * when no vulnerability records exist. Used by both vulnerability criteria
   * so they evaluate only the current image and not stale historical scans.
   */
  async latestVulnerabilityTag(componentId: string): Promise<string | null> {
    const latest = await this.containerVulnerabilityRepository.findOne({
      where: { componentId },
      order: { scannedAt: "DESC" },
      select: { tag: true },
    });
    return latest?.tag ?? null;
  }

  /**
   * Rule 9 — zero critical-severity container vulnerabilities.
   * Counts only findings for the most recently scanned image tag so that
   * stale CVEs from a superseded tag do not keep this criterion failing.
   * notApplicable when no vulnerability records exist at all for the component.
   */
  async evaluateNoCriticalVulnerabilities(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "no-critical-vulnerabilities",
      name: "No Critical Vulnerabilities",
      category: "security",
      weight: 1.0,
      description:
        "Component must have zero critical-severity container vulnerabilities.",
    };

    try {
      const latestTag = await this.latestVulnerabilityTag(component.id);

      if (latestTag === null) {
        return { ...base, passed: false, notApplicable: true };
      }

      const criticalCount = await this.containerVulnerabilityRepository.count({
        where: {
          componentId: component.id,
          tag: latestTag,
          severity: VulnerabilitySeverity.CRITICAL,
        },
      });

      return { ...base, passed: criticalCount === 0 };
    } catch (err) {
      this.logger.warn(
        `no-critical-vulnerabilities query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }

  /**
   * Rule 10 — zero high-severity container vulnerabilities.
   * Counts only findings for the most recently scanned image tag so that
   * stale CVEs from a superseded tag do not keep this criterion failing.
   * notApplicable when no vulnerability records exist at all for the component.
   */
  async evaluateNoHighVulnerabilities(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "no-high-vulnerabilities",
      name: "No High Vulnerabilities",
      category: "security",
      weight: 0.8,
      description:
        "Component must have zero high-severity container vulnerabilities.",
    };

    try {
      const latestTag = await this.latestVulnerabilityTag(component.id);

      if (latestTag === null) {
        return { ...base, passed: false, notApplicable: true };
      }

      const highCount = await this.containerVulnerabilityRepository.count({
        where: {
          componentId: component.id,
          tag: latestTag,
          severity: VulnerabilitySeverity.HIGH,
        },
      });

      return { ...base, passed: highCount === 0 };
    } catch (err) {
      this.logger.warn(
        `no-high-vulnerabilities query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }

  /**
   * Rule 11 — zero resource violations and zero failing OPA policy results.
   *
   * Only active (unresolved) resource tag violations are counted — rows with
   * a non-null `resolvedAt` are excluded. For OPA, only the most recent
   * evaluation per `policyPath` is considered so that a stale denied result
   * does not keep the criterion failing after the component becomes compliant.
   *
   * notApplicable when neither data source has any records for this component.
   */
  async evaluateNoPolicyViolations(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    const base: Omit<ScorecardCriterionResult, "passed" | "notApplicable"> = {
      id: "no-policy-violations",
      name: "No Policy Violations",
      category: "security",
      weight: 0.8,
      description:
        "Component must have zero resource tag violations and zero failing OPA policy evaluations.",
    };

    try {
      // Count only active (unresolved) tag-policy violations.
      const activeViolationCount = await this.resourceViolationRepository.count(
        {
          where: {
            linkedComponentId: component.id,
            resolvedAt: IsNull(),
          },
        },
      );

      // Fetch all OPA results for the component ordered newest-first, then
      // keep only the latest result per policyPath (in memory — avoids a
      // correlated subquery that differs between SQLite and PostgreSQL).
      type OpaResultRecord = Pick<
        Awaited<ReturnType<typeof this.opaResultRepository.find>>[number],
        "id" | "policyPath" | "allowed" | "evaluatedAt"
      >;
      const allOpaResults: OpaResultRecord[] =
        await this.opaResultRepository.find({
          where: { componentId: component.id },
          order: { evaluatedAt: "DESC" },
          select: {
            id: true,
            policyPath: true,
            allowed: true,
            evaluatedAt: true,
          },
        });

      const latestOpaByPath = new Map<string, OpaResultRecord>();
      for (const result of allOpaResults) {
        if (!latestOpaByPath.has(result.policyPath)) {
          latestOpaByPath.set(result.policyPath, result);
        }
      }

      const opaCount = latestOpaByPath.size;
      const opaFailingCount = Array.from(latestOpaByPath.values()).filter(
        (r) => !r.allowed,
      ).length;

      if (activeViolationCount === 0 && opaCount === 0) {
        return { ...base, passed: false, notApplicable: true };
      }

      return {
        ...base,
        passed: activeViolationCount === 0 && opaFailingCount === 0,
      };
    } catch (err) {
      this.logger.warn(
        `no-policy-violations query failed for component ${component.id}: ${String(err)}`,
      );
      return { ...base, passed: false, notApplicable: true };
    }
  }
}
