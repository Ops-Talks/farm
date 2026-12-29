import {
  ScorecardCategoryScores,
  ScorecardCriterionResult,
  ScorecardLevel,
} from "./entities/scorecard-result.entity.ts";
import { CATEGORY_WEIGHTS } from "./scorecard-constants.ts";

// ---------------------------------------------------------------------------
// Score computation helpers
// ---------------------------------------------------------------------------

/**
 * Computes per-category scores (0-100) from the list of criterion results.
 * notApplicable criteria are excluded from both numerator and denominator.
 * Returns 0 for a category whose every criterion is notApplicable.
 */
export function computeCategoryScores(
  criteria: ScorecardCriterionResult[],
): ScorecardCategoryScores {
  const categories: Array<keyof ScorecardCategoryScores> = [
    "ownershipDocs",
    "reliability",
    "security",
    "infrastructure",
    "cost",
  ];

  const scores = {} as ScorecardCategoryScores;

  for (const category of categories) {
    const applicable = criteria.filter(
      (c) => c.category === category && !c.notApplicable,
    );

    if (applicable.length === 0) {
      scores[category] = 0;
      continue;
    }

    const totalWeight = applicable.reduce((sum, c) => sum + c.weight, 0);
    const passedWeight = applicable
      .filter((c) => c.passed)
      .reduce((sum, c) => sum + c.weight, 0);

    scores[category] = totalWeight > 0 ? (passedWeight / totalWeight) * 100 : 0;
  }

  return scores;
}

/**
 * Computes the weighted overall score from per-category scores.
 * Result is rounded to two decimal places.
 */
export function computeOverallScore(
  categoryScores: ScorecardCategoryScores,
): number {
  const raw = (
    Object.keys(CATEGORY_WEIGHTS) as Array<keyof ScorecardCategoryScores>
  ).reduce(
    (sum, category) =>
      sum + categoryScores[category] * CATEGORY_WEIGHTS[category],
    0,
  );

  return Math.round(raw * 100) / 100;
}

/** Maps a numeric overall score to the corresponding ScorecardLevel. */
export function deriveLevel(score: number): ScorecardLevel {
  if (score >= 90) return ScorecardLevel.PLATINUM;
  if (score >= 75) return ScorecardLevel.GOLD;
  if (score >= 60) return ScorecardLevel.SILVER;
  if (score >= 40) return ScorecardLevel.BRONZE;
  return ScorecardLevel.NONE;
}
