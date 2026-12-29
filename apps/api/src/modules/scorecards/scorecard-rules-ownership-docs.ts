import { Logger } from "@nestjs/common";
import { Repository } from "typeorm";
import { Component } from "../catalog/entities/component.entity.ts";
import { Documentation } from "../documentation/entities/documentation.entity.ts";
import { ApiSpec } from "../api-specs/entities/api-spec.entity.ts";
import { ScorecardCriterionResult } from "./entities/scorecard-result.entity.ts";
import { API_SPEC_KINDS } from "./scorecard-constants.ts";

/**
 * ownershipDocs criteria: owner, description, documentation, API spec, links.
 */
export class OwnershipDocsEvaluator {
  private readonly logger = new Logger("ScorecardEvaluatorService");

  constructor(
    private readonly documentationRepository: Repository<Documentation>,
    private readonly apiSpecRepository: Repository<ApiSpec>,
  ) {}

  // ---------------------------------------------------------------------------
  // Category: ownershipDocs
  // ---------------------------------------------------------------------------

  /** Rule 1 — component has a non-empty owner string or a linked team. */
  evaluateHasOwner(component: Component): ScorecardCriterionResult {
    const passed =
      (typeof component.owner === "string" &&
        component.owner.trim().length > 0) ||
      component.teamId != null;

    return {
      id: "has-owner",
      name: "Has Owner",
      category: "ownershipDocs",
      passed,
      weight: 1.0,
      description:
        "Component must have a non-empty owner string or a linked team.",
    };
  }

  /** Rule 2 — component has a non-empty description. */
  evaluateHasDescription(component: Component): ScorecardCriterionResult {
    const passed =
      component.description != null && component.description.trim().length > 0;

    return {
      id: "has-description",
      name: "Has Description",
      category: "ownershipDocs",
      passed,
      weight: 0.5,
      description: "Component must have a non-empty description.",
    };
  }

  /** Rule 3 — at least one Documentation record exists for the component. */
  async evaluateHasDocumentation(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    let passed = false;

    try {
      const count = await this.documentationRepository.count({
        where: { componentId: component.id },
      });
      passed = count > 0;
    } catch (err) {
      this.logger.warn(
        `has-documentation query failed for component ${component.id}: ${String(err)}`,
      );
      return {
        id: "has-documentation",
        name: "Has Documentation",
        category: "ownershipDocs",
        passed: false,
        weight: 0.8,
        description: "Component must have at least one documentation record.",
        notApplicable: true,
      };
    }

    return {
      id: "has-documentation",
      name: "Has Documentation",
      category: "ownershipDocs",
      passed,
      weight: 0.8,
      description: "Component must have at least one documentation record.",
    };
  }

  /**
   * Rule 4 — at least one ApiSpec record exists for the component.
   * Only applicable for SERVICE, API, and WEBSITE kinds.
   */
  async evaluateHasApiSpec(
    component: Component,
  ): Promise<ScorecardCriterionResult> {
    if (!API_SPEC_KINDS.includes(component.kind)) {
      return {
        id: "has-api-spec",
        name: "Has API Spec",
        category: "ownershipDocs",
        passed: false,
        weight: 0.8,
        description:
          "Component must have at least one API specification. Applicable only for SERVICE, API, and WEBSITE kinds.",
        notApplicable: true,
      };
    }

    let passed = false;

    try {
      const count = await this.apiSpecRepository.count({
        where: { componentId: component.id },
      });
      passed = count > 0;
    } catch (err) {
      this.logger.warn(
        `has-api-spec query failed for component ${component.id}: ${String(err)}`,
      );
      return {
        id: "has-api-spec",
        name: "Has API Spec",
        category: "ownershipDocs",
        passed: false,
        weight: 0.8,
        description:
          "Component must have at least one API specification. Applicable only for SERVICE, API, and WEBSITE kinds.",
        notApplicable: true,
      };
    }

    return {
      id: "has-api-spec",
      name: "Has API Spec",
      category: "ownershipDocs",
      passed,
      weight: 0.8,
      description:
        "Component must have at least one API specification. Applicable only for SERVICE, API, and WEBSITE kinds.",
    };
  }

  /** Rule 5 — component has a non-empty links array. */
  evaluateHasLinks(component: Component): ScorecardCriterionResult {
    const passed = Array.isArray(component.links) && component.links.length > 0;

    return {
      id: "has-links",
      name: "Has Links",
      category: "ownershipDocs",
      passed,
      weight: 0.5,
      description: "Component must have at least one external link.",
    };
  }
}
