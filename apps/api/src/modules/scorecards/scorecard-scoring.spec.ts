import { ScorecardCriterionResult } from "./entities/scorecard-result.entity.ts";
import { computeCategoryScores } from "./scorecard-scoring.ts";

describe("computeCategoryScores", () => {
  it("returns zero for categories with no applicable criteria", () => {
    const scores = computeCategoryScores([]);
    expect(scores.ownershipDocs).toBe(0);
    expect(scores.reliability).toBe(0);
  });

  it("returns zero when applicable criteria have zero total weight", () => {
    const criteria = [
      {
        category: "security",
        passed: true,
        weight: 0,
        notApplicable: false,
      },
    ] as ScorecardCriterionResult[];

    expect(computeCategoryScores(criteria).security).toBe(0);
  });
});
