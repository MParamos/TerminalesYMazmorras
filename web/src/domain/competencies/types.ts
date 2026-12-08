/**
 * Declarative domain types for curriculum-aligned competency grading frameworks
 * and their evaluation outputs.
 */
import type { ChecklistItemId } from "../progressChecklist";
import type { GameDifficulty, SupportedLang } from "../types";

/** Either a single-language string or a localized dictionary keyed by supported language. */
export type LocalizedText = string | Readonly<Record<SupportedLang, string>>;

/**
 * Resolves a {@link LocalizedText} entry for the requested language, falling back
 * to Spanish (`"es"`) when a dictionary entry is unavailable.
 */
export function resolveLocalizedText(value: LocalizedText, lang: SupportedLang = "es"): string {
  if (typeof value === "string") return value;
  return value[lang] ?? value.es;
}

/** Definition of a single curriculum evaluation criterion within a competency framework. */
export interface EvaluationCriterionDef {
  /** Short code displayed in table headers and exports (e.g., `"1.2"`). */
  readonly code: string;
  /** Parent specific competency code (e.g., `"CE1"`). */
  readonly competencyCode: string;
  /** Official full text of the evaluation criterion (single string or ES/EN/FR map). */
  readonly description: LocalizedText;
  /** Associated basic curriculum knowledge identifiers (e.g., `["DIG.4.A.2."]`). */
  readonly basicKnowledge: readonly string[];
}

/** Definition of a curriculum specific competency grouping one or more evaluation criteria. */
export interface SpecificCompetencyDef {
  /** Short code (e.g., `"CE1"`). */
  readonly code: string;
  /** Short title or official heading (e.g., `"Specific Competency 1"`). */
  readonly title: LocalizedText;
  /** Official full description of the specific competency. */
  readonly description: LocalizedText;
  /** Exit-profile operational descriptors (e.g., `["STEM1", "CD4"]`). */
  readonly descriptors: readonly string[];
}

/** Declarative specification of a curriculum competency framework and its milestone mapping. */
export interface CompetencyFramework {
  /** Stable unique identifier used by the UI selector and future framework extensions. */
  readonly id: string;
  /** Human-readable name displayed in the "Competency grading" selector. */
  readonly label: LocalizedText;
  /** Optional subtitle or regulatory curriculum reference shown in the legend. */
  readonly subtitle: LocalizedText;
  /** Specific competencies addressed by this activity, in display order. */
  readonly competencies: readonly SpecificCompetencyDef[];
  /** Evaluation criteria addressed by this activity, in display order. */
  readonly criteria: readonly EvaluationCriterionDef[];
  /**
   * Declarative mapping from each activity milestone to one or more evaluation
   * criterion codes, separated by difficulty (Easy 10 / Hard 25).
   */
  readonly milestoneCriteriaMap: Readonly<
    Record<GameDifficulty, Readonly<Partial<Record<ChecklistItemId, readonly string[]>>>>
  >;
}

/** Computed evaluation score and milestone progress for a single evaluation criterion. */
export interface CriterionGrade {
  readonly code: string;
  readonly competencyCode: string;
  readonly doneCount: number;
  readonly totalCount: number;
  /** Proportional 0–10 score rounded to 2 decimals, or `null` if no milestones map to this criterion. */
  readonly scoreOutOf10: number | null;
}

/** Computed evaluation score for a specific competency aggregated from its criteria. */
export interface CompetencyGrade {
  readonly code: string;
  /** Arithmetic mean of evaluable child criteria (0–10, rounded to 2 decimals), or `null` if none apply. */
  readonly scoreOutOf10: number | null;
  readonly criteriaCodes: readonly string[];
}

/** Complete competency evaluation result providing both ordered arrays and O(1) lookup maps. */
export interface CompetencyEvaluationResult {
  readonly frameworkId: string;
  readonly criteriaGrades: readonly CriterionGrade[];
  readonly competencyGrades: readonly CompetencyGrade[];
  readonly byCriterionCode: Readonly<Record<string, CriterionGrade>>;
  readonly byCompetencyCode: Readonly<Record<string, CompetencyGrade>>;
}
