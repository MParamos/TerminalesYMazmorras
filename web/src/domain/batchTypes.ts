/**
 * Core domain types and lightweight formatting helpers shared across batch
 * grading, forensic analysis, spreadsheet export, and teacher-label storage.
 */
import type { ChecklistItem } from "./progressChecklist";
import type { GameDifficulty, ProgressSnapshot, SignatureEntry, StudentProfile, SupportedLang } from "./types";
import type { SaveZipErrorCode } from "./zipArchiveCodec";

/** Machine-readable error codes for invalid or preflight-rejected submission archives. */
export type SubmissionErrorCode = SaveZipErrorCode | "zip_err_too_large_preflight";

/** Machine-readable warning codes produced by per-submission checks and cross-batch forensics. */
export type SubmissionWarningCode =
  | "integrity_mismatch"
  | "fast_completion"
  | "zero_history_with_progress"
  | "signature_name_mismatch"
  | "unsafe_symlink"
  | "duplicate_zip"
  | "duplicate_history";

/** Structured anomaly alert attached to a graded submission. */
export interface SubmissionWarning {
  readonly code: SubmissionWarningCode;
  readonly severity: "error" | "warn";
  /** Fallback human-readable message used when no localized formatter is supplied. */
  readonly message: string;
  /** Optional interpolation parameters for localized UI/export formatting. */
  readonly params?: Readonly<Record<string, string | number>>;
}

/** Fields shared by both successfully graded and errored submission entries. */
export interface GradedSubmissionBase {
  /** Unique per-row identifier within the batch (distinguishes duplicate uploads even with identical filenames). */
  readonly id: string;
  readonly fileName: string;
  readonly fileSizeBytes: number;
  /** Lowercase hex SHA-256 of the raw ZIP (or a synthetic token for preflight-rejected oversized files). */
  readonly zipSha256: string;
  readonly teacherLabel: string;
  readonly teacherNotes: string;
  /** Monotonic ingestion sequence number used for stable default ordering and tie-breaking. */
  readonly loadedAtOrder: number;
}

/** Fully inspected and scored submission archive. */
export interface GradedSubmissionOk extends GradedSubmissionBase {
  readonly status: "ok";
  readonly student: StudentProfile;
  readonly posixUsername: string;
  readonly difficulty: GameDifficulty;
  readonly lang: SupportedLang;
  readonly integrityValid: boolean;
  readonly sessionStartedAtIso: string;
  readonly savedAtIso: string;
  /** Elapsed session duration in seconds, or `null` when timestamps are missing or inverted. */
  readonly durationSeconds: number | null;
  readonly historyCommands: readonly string[];
  readonly signatures: readonly SignatureEntry[];
  readonly snapshot: ProgressSnapshot;
  readonly checklist: readonly ChecklistItem[];
  readonly doneCount: number;
  readonly totalCount: number;
  readonly percent: number;
  readonly scoreOutOf10: number;
  readonly embeddedReportText: string | null;
  /** SHA-256 of normalized `.bash_history` commands (requires at least 4 commands), or `null`. */
  readonly historyHash: string | null;
  /** Anomalies detected solely from this archive's contents. */
  readonly localWarnings: readonly SubmissionWarning[];
  /** Cross-submission anomalies populated by batch forensics (duplicates). */
  readonly batchWarnings: readonly SubmissionWarning[];
}

/** Failed submission entry created on preflight size rejection or archive parsing errors. */
export interface GradedSubmissionError extends GradedSubmissionBase {
  readonly status: "error";
  readonly errorMessage: string;
  readonly errorCode?: SubmissionErrorCode;
  readonly errorVars?: Readonly<Record<string, string | number>>;
  readonly localWarnings: readonly SubmissionWarning[];
  readonly batchWarnings: readonly SubmissionWarning[];
}

/** Discriminated union representing either a valid graded submission or an ingestion error. */
export type GradedSubmission = GradedSubmissionOk | GradedSubmissionError;

/** Aggregate KPI metrics computed across an entire batch of submissions. */
export interface BatchSummary {
  readonly total: number;
  readonly validCount: number;
  readonly errorCount: number;
  readonly easyCount: number;
  readonly hardCount: number;
  readonly completed100Count: number;
  readonly warningCount: number;
  /** Mean 0–10 score across all valid submissions, or `null` when none are valid. */
  readonly avgScoreAll: number | null;
  /** Mean 0–10 score across Easy submissions, or `null` when none exist. */
  readonly avgScoreEasy: number | null;
  /** Mean 0–10 score across Hard submissions, or `null` when none exist. */
  readonly avgScoreHard: number | null;
}

/** Dynamic item counts displayed on the corrector filter chips. */
export interface FilterCounts {
  readonly all: number;
  readonly easy: number;
  readonly hard: number;
  readonly warnings: number;
  readonly errors: number;
}

/** Teacher-authored label and freeform notes persisted for a specific submission digest. */
export interface TeacherLabelEntry {
  readonly teacherLabel: string;
  readonly teacherNotes: string;
}

/** Map of lowercase submission SHA-256 hashes to their saved teacher annotations. */
export type TeacherLabelMap = Record<string, TeacherLabelEntry>;

/** Localized headers, status tokens, and optional formatters injected into CSV/TSV export. */
export interface BatchExportLabels {
  readonly colLabel: string;
  readonly colZip: string;
  readonly colStudent: string;
  readonly colGroup: string;
  readonly colMode: string;
  readonly colLang: string;
  readonly colMilestones: string;
  readonly colTotal: string;
  readonly colPercent: string;
  readonly colScore: string;
  readonly colCommands: string;
  readonly colDuration: string;
  readonly colIntegrity: string;
  readonly colAlerts: string;
  readonly colNotes: string;
  readonly modeEasy: string;
  readonly modeHard: string;
  readonly integrityOk: string;
  readonly integrityAltered: string;
  readonly errorValue: string;
  readonly formatWarning?: (warning: SubmissionWarning) => string;
  readonly formatError?: (submission: GradedSubmissionError) => string;
}

/**
 * Formats a non-negative duration in seconds into a compact human-readable label
 * (`s`, `m s`, or `h m`), returning `"—"` for `null`, negative, or non-finite values.
 */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${seconds} s`;
  const mins = Math.floor(seconds / 60);
  const remSec = seconds % 60;
  if (mins < 60) return `${mins} m ${remSec} s`;
  const hours = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hours} h ${remMin} m`;
}

/**
 * Returns all warnings attached to a submission, combining local archive checks
 * followed by cross-batch forensic alerts.
 */
export function allWarnings(submission: GradedSubmission): readonly SubmissionWarning[] {
  return [...submission.localWarnings, ...submission.batchWarnings];
}
