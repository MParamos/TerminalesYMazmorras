import type { ChecklistItemId } from "../progressChecklist";
import type { GameDifficulty, SupportedLang } from "../types";

export type LocalizedText = string | Readonly<Record<SupportedLang, string>>;

export function resolveLocalizedText(value: LocalizedText, lang: SupportedLang = "es"): string {
  if (typeof value === "string") return value;
  return value[lang] ?? value.es;
}

export interface EvaluationCriterionDef {
  /** Código corto mostrado en columnas de tabla y exportación (p. ej. "1.2"). */
  readonly code: string;
  /** Código de la competencia específica a la que pertenece (p. ej. "CE1"). */
  readonly competencyCode: string;
  /** Texto oficial completo del criterio de evaluación (en 1 idioma o ES/EN/FR). */
  readonly description: LocalizedText;
  /** Saberes básicos asociados (p. ej. ["DIG.4.A.2."]). */
  readonly basicKnowledge: readonly string[];
}

export interface SpecificCompetencyDef {
  /** Código corto (p. ej. "CE1"). */
  readonly code: string;
  /** Título breve o número oficial (p. ej. "Competencia específica 1"). */
  readonly title: LocalizedText;
  /** Texto oficial completo de la competencia específica. */
  readonly description: LocalizedText;
  /** Descriptores operativos del perfil de salida (p. ej. ["STEM1", "CD4"]). */
  readonly descriptors: readonly string[];
}

export interface CompetencyFramework {
  /** Identificador único estable para el selector y futuras ampliaciones. */
  readonly id: string;
  /** Nombre legible en el selector "Corrección competencial". */
  readonly label: LocalizedText;
  /** Subtítulo / referencia normativa opcional mostrada en la leyenda. */
  readonly subtitle: LocalizedText;
  /** Competencias específicas trabajadas por la actividad. */
  readonly competencies: readonly SpecificCompetencyDef[];
  /** Criterios de evaluación trabajados por la actividad (orden de presentación). */
  readonly criteria: readonly EvaluationCriterionDef[];
  /**
   * Asociación declarativa de cada hito de la actividad con uno o varios códigos
   * de criterio de evaluación, separada por dificultad (Fácil 10 / Difícil 25).
   */
  readonly milestoneCriteriaMap: Readonly<
    Record<GameDifficulty, Readonly<Partial<Record<ChecklistItemId, readonly string[]>>>>
  >;
}

export interface CriterionGrade {
  readonly code: string;
  readonly competencyCode: string;
  readonly doneCount: number;
  readonly totalCount: number;
  readonly scoreOutOf10: number | null;
}

export interface CompetencyGrade {
  readonly code: string;
  readonly scoreOutOf10: number | null;
  readonly criteriaCodes: readonly string[];
}

export interface CompetencyEvaluationResult {
  readonly frameworkId: string;
  readonly criteriaGrades: readonly CriterionGrade[];
  readonly competencyGrades: readonly CompetencyGrade[];
  readonly byCriterionCode: Readonly<Record<string, CriterionGrade>>;
  readonly byCompetencyCode: Readonly<Record<string, CompetencyGrade>>;
}
