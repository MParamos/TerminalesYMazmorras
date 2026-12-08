import type { ChecklistItem, ChecklistItemId } from "../progressChecklist";
import type { GameDifficulty } from "../types";
import type {
  CompetencyEvaluationResult,
  CompetencyFramework,
  CompetencyGrade,
  CriterionGrade,
} from "./types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Devuelve los códigos de criterio asociados a un hito concreto en un marco y dificultad dados.
 */
export function getCriteriaForMilestone(
  framework: CompetencyFramework,
  difficulty: GameDifficulty,
  milestoneId: ChecklistItemId,
): readonly string[] {
  return framework.milestoneCriteriaMap[difficulty][milestoneId] ?? [];
}

/**
 * Calcula las calificaciones (0–10) de cada criterio de evaluación y cada competencia específica
 * a partir del checklist completado por el alumno en su modo de juego (`easy` o `hard`).
 *
 * - Cada criterio se califica proporcionalmente a los hitos que le corresponden en ese modo.
 * - Cada competencia específica se calcula como la media aritmética de sus criterios evaluables.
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

export interface CompetencyColumnSpec {
  readonly kind: "competency" | "criterion";
  readonly code: string;
  readonly competencyCode: string;
  readonly tooltip: string;
}

/**
 * Orden canónico de columnas para tabla y exportación CSV/TSV:
 * cada competencia específica seguida inmediatamente de sus criterios asociados
 * (p. ej. CE1, 1.2, 1.3, CE2, 2.2, 2.3).
 */
export function buildCompetencyColumnSpecs(framework: CompetencyFramework): readonly CompetencyColumnSpec[] {
  const cols: CompetencyColumnSpec[] = [];
  for (const comp of framework.competencies) {
    cols.push({
      kind: "competency",
      code: comp.code,
      competencyCode: comp.code,
      tooltip: `${comp.title}: ${comp.description}`,
    });
    for (const crit of framework.criteria) {
      if (crit.competencyCode !== comp.code) continue;
      cols.push({
        kind: "criterion",
        code: crit.code,
        competencyCode: comp.code,
        tooltip: crit.description,
      });
    }
  }
  return cols;
}
