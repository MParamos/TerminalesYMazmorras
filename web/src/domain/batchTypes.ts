import type { ChecklistItem } from "./progressChecklist";
import type { GameDifficulty, ProgressSnapshot, SignatureEntry, StudentProfile, SupportedLang } from "./types";
import type { SaveZipErrorCode } from "./zipArchiveCodec";

export type SubmissionErrorCode = SaveZipErrorCode | "zip_err_too_large_preflight";

export type SubmissionWarningCode =
  | "integrity_mismatch"
  | "fast_completion"
  | "zero_history_with_progress"
  | "signature_name_mismatch"
  | "unsafe_symlink"
  | "duplicate_zip"
  | "duplicate_history";

export interface SubmissionWarning {
  readonly code: SubmissionWarningCode;
  readonly severity: "error" | "warn";
  readonly message: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export interface GradedSubmissionBase {
  /** Identificador único por fila en el lote (permite distinguir copias aunque compartan nombre de archivo). */
  readonly id: string;
  readonly fileName: string;
  readonly fileSizeBytes: number;
  readonly zipSha256: string;
  readonly teacherLabel: string;
  readonly teacherNotes: string;
  readonly loadedAtOrder: number;
}

export interface GradedSubmissionOk extends GradedSubmissionBase {
  readonly status: "ok";
  readonly student: StudentProfile;
  readonly posixUsername: string;
  readonly difficulty: GameDifficulty;
  readonly lang: SupportedLang;
  readonly integrityValid: boolean;
  readonly sessionStartedAtIso: string;
  readonly savedAtIso: string;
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
  readonly historyHash: string | null;
  readonly localWarnings: readonly SubmissionWarning[];
  readonly batchWarnings: readonly SubmissionWarning[];
}

export interface GradedSubmissionError extends GradedSubmissionBase {
  readonly status: "error";
  readonly errorMessage: string;
  readonly errorCode?: SubmissionErrorCode;
  readonly errorVars?: Readonly<Record<string, string | number>>;
  readonly localWarnings: readonly SubmissionWarning[];
  readonly batchWarnings: readonly SubmissionWarning[];
}

export type GradedSubmission = GradedSubmissionOk | GradedSubmissionError;

export interface BatchSummary {
  readonly total: number;
  readonly validCount: number;
  readonly errorCount: number;
  readonly easyCount: number;
  readonly hardCount: number;
  readonly completed100Count: number;
  readonly warningCount: number;
  readonly avgScoreAll: number | null;
  readonly avgScoreEasy: number | null;
  readonly avgScoreHard: number | null;
}

export interface FilterCounts {
  readonly all: number;
  readonly easy: number;
  readonly hard: number;
  readonly warnings: number;
  readonly errors: number;
}

export interface TeacherLabelEntry {
  readonly teacherLabel: string;
  readonly teacherNotes: string;
}

export type TeacherLabelMap = Record<string, TeacherLabelEntry>;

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

export function allWarnings(submission: GradedSubmission): readonly SubmissionWarning[] {
  return [...submission.localWarnings, ...submission.batchWarnings];
}
