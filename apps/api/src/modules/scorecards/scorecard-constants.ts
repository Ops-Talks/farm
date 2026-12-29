import { ScorecardCategoryScores } from "./entities/scorecard-result.entity.ts";
import { ComponentKind } from "../catalog/entities/component.entity.ts";

/** Weighted contribution of each category to the overall scorecard score. */
export const CATEGORY_WEIGHTS: Record<keyof ScorecardCategoryScores, number> = {
  ownershipDocs: 0.25,
  reliability: 0.25,
  security: 0.25,
  infrastructure: 0.15,
  cost: 0.1,
};

/** Component kinds for which API-spec-related criteria apply. */
export const API_SPEC_KINDS: ComponentKind[] = [
  ComponentKind.SERVICE,
  ComponentKind.API,
  ComponentKind.WEBSITE,
];
