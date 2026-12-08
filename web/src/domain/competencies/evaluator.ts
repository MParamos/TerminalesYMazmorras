/**
 * Pure competency evaluation engine, canonical column-order builder, and
 * milestone weight breakdown calculator.
 *
 * Decouples curriculum scoring math from UI rendering and CSV/TSV export so
 * table columns, exported grades, and legend weight tables stay mathematically identical.
 */
import {
  CHECKLIST_ORDER,
  EASY_CHECKLIST_ORDER,
  type ChecklistItem,
  type ChecklistItemId,
} from "../progressChecklist";
import type { GameDifficulty, SupportedLang } from "../types";
import {
  resolveLocalizedText,
  type CompetencyEvaluationResult,
  type CompetencyFramework,
  type CompetencyGrade,
  type CriterionGrade,
} from "./types";

/** Rounds a number to two decimal places. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Returns the evaluation criterion codes associated with a specific milestone
 * under the given framework and game difficulty.
 */
export function getCriteriaForMilestone(
  framework: CompetencyFramework,
  difficulty: GameDifficulty,
  milestoneId: ChecklistItemId,
): readonly string[] {
  return framework.milestoneCriteriaMap[difficulty][milestoneId] ?? [];
}

/**
 * Computes 0–10 grades for every evaluation criterion and specific competency
 * from a student's completed checklist in their played difficulty (`easy` or `hard`).
 *
 * - Each criterion is graded proportionally to the milestones mapped to it in that mode.
 * - Each specific competency is the arithmetic mean of its evaluable (non-null) criteria.
 */
export function evaluateCompetencies(
  framework: CompetencyFramework,
  difficulty: GameDifficulty,
  checklist: readonly ChecklistItem[],
): CompetencyEvaluationResult {
  const counts = new Map<string, { done: number; total: number }>();
  for (const criterion of framework.criteria) {
    counts.set(criterion.code, { done: 0, total: 0 });
  }

  const modeMap = framework.milestoneCriteriaMap[difficulty];
  for (const item of checklist) {
    const criterionCodes = modeMap[item.id] ?? [];
    for (const code of criterionCodes) {
      const bucket = counts.get(code);
      if (!bucket) continue;
      bucket.total += 1;
      if (item.done) bucket.done += 1;
    }
  }

  const criteriaGrades: CriterionGrade[] = [];
  const byCriterionCode: Record<string, CriterionGrade> = {};
  for (const criterion of framework.criteria) {
    const bucket = counts.get(criterion.code) ?? { done: 0, total: 0 };
    const scoreOutOf10 = bucket.total > 0 ? round2((bucket.done / bucket.total) * 10) : null;
    const grade: CriterionGrade = {
      code: criterion.code,
      competencyCode: criterion.competencyCode,
      doneCount: bucket.done,
      totalCount: bucket.total,
      scoreOutOf10,
    };
    criteriaGrades.push(grade);
    byCriterionCode[criterion.code] = grade;
  }

  const competencyGrades: CompetencyGrade[] = [];
  const byCompetencyCode: Record<string, CompetencyGrade> = {};
  for (const comp of framework.competencies) {
    const related = criteriaGrades.filter((c) => c.competencyCode === comp.code);
    const evaluated = related.filter((c): c is CriterionGrade & { scoreOutOf10: number } => c.scoreOutOf10 !== null);
    const scoreOutOf10 =
      evaluated.length > 0
        ? round2(evaluated.reduce((sum, c) => sum + c.scoreOutOf10, 0) / evaluated.length)
        : null;
    const grade: CompetencyGrade = {
      code: comp.code,
      scoreOutOf10,
      criteriaCodes: related.map((c) => c.code),
    };
    competencyGrades.push(grade);
    byCompetencyCode[comp.code] = grade;
  }

  return {
    frameworkId: framework.id,
    criteriaGrades,
    competencyGrades,
    byCriterionCode,
    byCompetencyCode,
  };
}

/** Descriptor for a single dynamic competency or criterion column in tables and exports. */
export interface CompetencyColumnSpec {
  readonly kind: "competency" | "criterion";
  readonly code: string;
  readonly competencyCode: string;
  readonly tooltip: string;
}

/**
 * Builds the canonical column sequence shared by HTML tables and CSV/TSV exports:
 * each specific competency followed immediately by its child criteria
 * (e.g., `CE1`, `1.2`, `1.3`, `CE2`, `2.2`, `2.3`).
 */
export function buildCompetencyColumnSpecs(
  framework: CompetencyFramework,
  lang: SupportedLang = "es",
): readonly CompetencyColumnSpec[] {
  const cols: CompetencyColumnSpec[] = [];
  for (const comp of framework.competencies) {
    cols.push({
      kind: "competency",
      code: comp.code,
      competencyCode: comp.code,
      tooltip: `${resolveLocalizedText(comp.title, lang)}: ${resolveLocalizedText(comp.description, lang)}`,
    });
    for (const crit of framework.criteria) {
      if (crit.competencyCode !== comp.code) continue;
      cols.push({
        kind: "criterion",
        code: crit.code,
        competencyCode: comp.code,
        tooltip: resolveLocalizedText(crit.description, lang),
      });
    }
  }
  return cols;
}

/** Percentage weight that a single milestone contributes to one evaluation criterion and its parent competency. */
export interface CriterionContribution {
  readonly criterionCode: string;
  readonly competencyCode: string;
  readonly percentOfCriterion: number;
  readonly percentOfCompetency: number;
}

/** Aggregated percentage weight that a single milestone contributes to a specific competency. */
export interface CompetencyContribution {
  readonly competencyCode: string;
  readonly percentOfCompetency: number;
}

/** Full weight breakdown row for one milestone in a given difficulty mode. */
export interface MilestoneWeightRow {
  readonly milestoneId: ChecklistItemId;
  readonly percentOfGeneral: number;
  readonly criteriaContributions: readonly CriterionContribution[];
  readonly competencyContributions: readonly CompetencyContribution[];
}

/**
 * Computes the exact percentage weight that each milestone contributes toward:
 * - each mapped evaluation criterion (`percentOfCriterion`),
 * - each parent specific competency (`percentOfCompetency`, consistent with {@link evaluateCompetencies}),
 * - and the overall 0–10 score for the difficulty mode (`percentOfGeneral`).
 */
export function computeMilestoneWeights(
  framework: CompetencyFramework,
  difficulty: GameDifficulty,
): readonly MilestoneWeightRow[] {
  const order = difficulty === "easy" ? EASY_CHECKLIST_ORDER : CHECKLIST_ORDER;
  const modeMap = framework.milestoneCriteriaMap[difficulty];
  const criterionByCode = new Map(framework.criteria.map((c) => [c.code, c]));

  const criterionTotals = new Map<string, number>();
  for (const criterion of framework.criteria) {
    criterionTotals.set(criterion.code, 0);
  }
  for (const milestoneId of order) {
    const codes = modeMap[milestoneId] ?? [];
    for (const code of codes) {
      if (criterionTotals.has(code)) {
        criterionTotals.set(code, (criterionTotals.get(code) ?? 0) + 1);
      }
    }
  }

  const evaluatedCriteriaPerComp = new Map<string, number>();
  for (const comp of framework.competencies) {
    let count = 0;
    for (const crit of framework.criteria) {
      if (crit.competencyCode === comp.code && (criterionTotals.get(crit.code) ?? 0) > 0) {
        count += 1;
      }
    }
    evaluatedCriteriaPerComp.set(comp.code, count);
  }

  const percentOfGeneral = order.length > 0 ? 100 / order.length : 0;

  return order.map((milestoneId) => {
    const codes = modeMap[milestoneId] ?? [];
    const criteriaContributions: CriterionContribution[] = [];
    const compSums = new Map<string, number>();

    for (const code of codes) {
      const criterion = criterionByCode.get(code);
      if (!criterion) continue;
      const totalForCriterion = criterionTotals.get(code) ?? 0;
      if (totalForCriterion <= 0) continue;

      const percentOfCriterion = 100 / totalForCriterion;
      const evaluatedInComp = evaluatedCriteriaPerComp.get(criterion.competencyCode) ?? 0;
      const percentOfCompetency = evaluatedInComp > 0 ? percentOfCriterion / evaluatedInComp : 0;

      criteriaContributions.push({
        criterionCode: code,
        competencyCode: criterion.competencyCode,
        percentOfCriterion,
        percentOfCompetency,
      });

      compSums.set(
        criterion.competencyCode,
        (compSums.get(criterion.competencyCode) ?? 0) + percentOfCompetency,
      );
    }

    const competencyContributions: CompetencyContribution[] = [];
    for (const comp of framework.competencies) {
      const total = compSums.get(comp.code);
      if (total !== undefined && total > 0) {
        competencyContributions.push({
          competencyCode: comp.code,
          percentOfCompetency: total,
        });
      }
    }

    return {
      milestoneId,
      percentOfGeneral,
      criteriaContributions,
      competencyContributions,
    };
  });
}

