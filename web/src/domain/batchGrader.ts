import { parseBashHistoryCommands } from "./bashHistory";
import { buildCompetencyColumnSpecs, evaluateCompetencies } from "./competencies/evaluator";
import type { CompetencyFramework } from "./competencies/types";
import { buildChecklist, type ChecklistItem } from "./progressChecklist";
import { evaluateProgressFromExtractedFiles } from "./progressEvaluator";
import type { GameDifficulty, ProgressSnapshot, SignatureEntry, StudentProfile, SupportedLang } from "./types";
import { inspectSaveZipForGrading } from "./zipArchiveCodec";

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

export interface TeacherLabelEntry {
  readonly teacherLabel: string;
  readonly teacherNotes: string;
}

export type TeacherLabelMap = Record<string, TeacherLabelEntry>;

const encoder = new TextEncoder();

async function sha256HexString(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function normalizeForTokenMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function extractNameTokens(student: StudentProfile): string[] {
  return normalizeForTokenMatch(`${student.firstName} ${student.lastName}`)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
}

function defaultLabelFromFilename(fileName: string): string {
  return fileName.replace(/\.zip$/i, "").replace(/[_-]+/g, " ").trim() || fileName;
}

function defaultLabelFromStudent(student: StudentProfile): string {
  const last = student.lastName.trim();
  const first = student.firstName.trim();
  if (last && first) return `${last}, ${first}`;
  return first || last || "Sin nombre";
}

function computeDurationSeconds(startedIso: string, savedIso: string): number | null {
  const startMs = Date.parse(startedIso);
  const endMs = Date.parse(savedIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 1000);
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

export const MAX_LABELS_JSON_BYTES = 2 * 1024 * 1024;

export function createOversizedSubmissionError(
  fileName: string,
  fileSizeBytes: number,
  maxBytes: number,
  loadedAtOrder = 0,
  customMessage?: string,
): GradedSubmissionError {
  const id = `${loadedAtOrder}-${Math.random().toString(36).slice(2, 10)}`;
  const maxMb = Math.round(maxBytes / (1024 * 1024));
  const actualMb = (fileSizeBytes / (1024 * 1024)).toFixed(1);
  return {
    status: "error",
    id,
    fileName,
    fileSizeBytes,
    zipSha256: `oversized-${loadedAtOrder}-${fileSizeBytes}`,
    teacherLabel: defaultLabelFromFilename(fileName),
    teacherNotes: "",
    loadedAtOrder,
    errorMessage:
      customMessage ??
      `El archivo supera el límite seguro de ${maxMb} MiB (${actualMb} MiB) y no se cargó en memoria.`,
    localWarnings: [],
    batchWarnings: [],
  };
}

export async function gradeSubmissionZip(
  fileName: string,
  zipBytes: Uint8Array,
  loadedAtOrder = 0,
): Promise<GradedSubmission> {
  const id = `${loadedAtOrder}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const inspected = await inspectSaveZipForGrading(zipBytes);
    const difficulty: GameDifficulty = inspected.state.difficulty === "easy" ? "easy" : "hard";
    const lang: SupportedLang =
      inspected.state.lang === "en" || inspected.state.lang === "fr" ? inspected.state.lang : "es";

    const snapshot = evaluateProgressFromExtractedFiles({
      difficulty,
      lang,
      visitedRooms: inspected.visitedRooms,
      files: inspected.filesByRelPath,
      posixManifest: inspected.effectivePosixManifest,
      sessionEnvText: inspected.sessionEnvText,
    });
    const checklist = buildChecklist(snapshot);
    const doneCount = checklist.filter((item) => item.done).length;
    const totalCount = checklist.length;
    const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
    const scoreOutOf10 = totalCount > 0 ? Math.round((doneCount / totalCount) * 1000) / 100 : 0;

    const historyCommands = parseBashHistoryCommands(inspected.rawHistoryText);
    const durationSeconds = computeDurationSeconds(
      inspected.state.sessionStartedAtIso,
      inspected.state.savedAtIso,
    );

    const historyHash =
      historyCommands.length >= 4
        ? await sha256HexString(historyCommands.map((c) => c.trim().toLowerCase()).join("\n"))
        : null;

    const localWarnings: SubmissionWarning[] = [];

    if (!inspected.integrityValid) {
      localWarnings.push({
        code: "integrity_mismatch",
        severity: "error",
        message: "El hash SHA-256 interno no coincide: algún archivo del .zip fue alterado tras el guardado.",
      });
    }

    if (inspected.skippedUnsafeSymlinks.length > 0) {
      const paths = inspected.skippedUnsafeSymlinks.join(", ");
      localWarnings.push({
        code: "unsafe_symlink",
        severity: "warn",
        message: `Se omitió algún enlace simbólico fuera de entrada/ (${inspected.skippedUnsafeSymlinks.length}): ${paths}.`,
        params: { count: inspected.skippedUnsafeSymlinks.length, paths },
      });
    }

    if (doneCount >= 3 && historyCommands.length === 0) {
      localWarnings.push({
        code: "zero_history_with_progress",
        severity: "warn",
        message: `Hay ${doneCount} hitos completados pero .bash_history está vacío.`,
        params: { done: doneCount },
      });
    } else if (
      (difficulty === "easy" &&
        doneCount >= 8 &&
        ((durationSeconds !== null && durationSeconds < 45) || historyCommands.length < 8)) ||
      (difficulty === "hard" &&
        doneCount >= 18 &&
        ((durationSeconds !== null && durationSeconds < 300) || historyCommands.length < 25))
    ) {
      localWarnings.push({
        code: "fast_completion",
        severity: "warn",
        message: `Ritmo inusual: ${doneCount}/${totalCount} hitos en ${formatDuration(durationSeconds)} con ${historyCommands.length} comandos.`,
        params: {
          done: doneCount,
          total: totalCount,
          duration: formatDuration(durationSeconds),
          commands: historyCommands.length,
        },
      });
    }

    if (snapshot.signatures.length > 0) {
      const tokens = extractNameTokens(inspected.state.student);
      if (tokens.length > 0) {
        const combinedSigText = normalizeForTokenMatch(
          snapshot.signatures.map((s) => `${s.path} ${s.content}`).join(" "),
        );
        const matchesAnyToken = tokens.some((token) => combinedSigText.includes(token));
        if (!matchesAnyToken) {
          localWarnings.push({
            code: "signature_name_mismatch",
            severity: "warn",
            message: "La firma encontrada en la mazmorra no coincide con el nombre/apellidos registrados en la partida.",
          });
        }
      }
    }

    return {
      status: "ok",
      id,
      fileName,
      fileSizeBytes: zipBytes.byteLength,
      zipSha256: inspected.zipSha256,
      teacherLabel: defaultLabelFromStudent(inspected.state.student),
      teacherNotes: "",
      loadedAtOrder,
      student: inspected.state.student,
      posixUsername: inspected.state.posixUsername ?? "",
      difficulty,
      lang,
      integrityValid: inspected.integrityValid,
      sessionStartedAtIso: inspected.state.sessionStartedAtIso,
      savedAtIso: inspected.state.savedAtIso,
      durationSeconds,
      historyCommands,
      signatures: snapshot.signatures,
      snapshot,
      checklist,
      doneCount,
      totalCount,
      percent,
      scoreOutOf10,
      embeddedReportText: inspected.embeddedReportText,
      historyHash,
      localWarnings,
      batchWarnings: [],
    };
  } catch (err) {
    const zipSha256 = await sha256HexBytes(zipBytes);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return {
      status: "error",
      id,
      fileName,
      fileSizeBytes: zipBytes.byteLength,
      zipSha256,
      teacherLabel: defaultLabelFromFilename(fileName),
      teacherNotes: "",
      loadedAtOrder,
      errorMessage,
      localWarnings: [],
      batchWarnings: [],
    };
  }
}

/**
 * Cruza todas las entregas del lote para detectar posibles copias entre alumnos:
 * - ZIP idéntico bit a bit (aunque renombrado)
 * - Secuencia exacta de comandos en `.bash_history` idéntica (independiente de timestamps/nombre)
 */
export function analyzeBatchForensics(submissions: readonly GradedSubmission[]): GradedSubmission[] {
  const byZipHash = new Map<string, GradedSubmission[]>();
  const byHistoryKey = new Map<string, GradedSubmissionOk[]>();

  for (const sub of submissions) {
    const zipGroup = byZipHash.get(sub.zipSha256) ?? [];
    zipGroup.push(sub);
    byZipHash.set(sub.zipSha256, zipGroup);

    if (sub.status === "ok" && sub.historyHash) {
      const key = `${sub.difficulty}:${sub.historyHash}`;
      const histGroup = byHistoryKey.get(key) ?? [];
      histGroup.push(sub);
      byHistoryKey.set(key, histGroup);
    }
  }

  return submissions.map((sub) => {
    const batchWarnings: SubmissionWarning[] = [];

    const zipPeers = (byZipHash.get(sub.zipSha256) ?? []).filter((other) => other.id !== sub.id);
    if (zipPeers.length > 0) {
      const peerNames = zipPeers.map((p) => p.teacherLabel || p.fileName).join(", ");
      batchWarnings.push({
        code: "duplicate_zip",
        severity: "warn",
        message: `Archivo .zip idéntico (SHA-256) a: ${peerNames}.`,
        params: { peers: peerNames },
      });
    }

    if (sub.status === "ok" && sub.historyHash) {
      const key = `${sub.difficulty}:${sub.historyHash}`;
      const histPeers = (byHistoryKey.get(key) ?? []).filter(
        (other) => other.id !== sub.id && other.zipSha256 !== sub.zipSha256,
      );
      if (histPeers.length > 0) {
        const peerNames = histPeers.map((p) => p.teacherLabel || p.fileName).join(", ");
        batchWarnings.push({
          code: "duplicate_history",
          severity: "warn",
          message: `Secuencia de comandos (.bash_history) idéntica a: ${peerNames}.`,
          params: { peers: peerNames },
        });
      }
    }

    return { ...sub, batchWarnings };
  });
}

export function summarizeBatch(submissions: readonly GradedSubmission[]): BatchSummary {
  const valid = submissions.filter((s): s is GradedSubmissionOk => s.status === "ok");
  const easy = valid.filter((s) => s.difficulty === "easy");
  const hard = valid.filter((s) => s.difficulty === "hard");

  const avg = (list: readonly GradedSubmissionOk[]): number | null => {
    if (list.length === 0) return null;
    const sum = list.reduce((acc, s) => acc + s.scoreOutOf10, 0);
    return Math.round((sum / list.length) * 100) / 100;
  };

  return {
    total: submissions.length,
    validCount: valid.length,
    errorCount: submissions.length - valid.length,
    easyCount: easy.length,
    hardCount: hard.length,
    completed100Count: valid.filter((s) => s.doneCount === s.totalCount && s.totalCount > 0).length,
    warningCount: submissions.filter((s) => allWarnings(s).length > 0).length,
    avgScoreAll: avg(valid),
    avgScoreEasy: avg(easy),
    avgScoreHard: avg(hard),
  };
}

export interface FilterCounts {
  readonly all: number;
  readonly easy: number;
  readonly hard: number;
  readonly warnings: number;
  readonly errors: number;
}

/**
 * Calcula los contadores dinámicos de los filtros de la barra del corrector:
 * `all` es siempre la suma de entregas de Modo Fácil y Modo Difícil.
 */
export function getFilterCounts(submissions: readonly GradedSubmission[]): FilterCounts {
  const summary = summarizeBatch(submissions);
  return {
    all: summary.easyCount + summary.hardCount,
    easy: summary.easyCount,
    hard: summary.hardCount,
    warnings: summary.warningCount,
    errors: summary.errorCount,
  };
}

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
}

const DEFAULT_BATCH_EXPORT_LABELS: BatchExportLabels = {
  colLabel: "Nombre asignado",
  colZip: "Archivo ZIP",
  colStudent: "Alumno (ZIP)",
  colGroup: "Grupo",
  colMode: "Modo",
  colLang: "Idioma",
  colMilestones: "Hitos",
  colTotal: "Total",
  colPercent: "Completado (%)",
  colScore: "Nota /10",
  colCommands: "Comandos",
  colDuration: "Duración",
  colIntegrity: "Integridad",
  colAlerts: "Alertas",
  colNotes: "Observaciones",
  modeEasy: "Fácil (10)",
  modeHard: "Difícil (25)",
  integrityOk: "OK",
  integrityAltered: "ALTERADO",
  errorValue: "ERROR",
};

export function sanitizeSpreadsheetCell(raw: string): string {
  const cleaned = raw.replace(/[\r\n]+/g, " ").trim();
  if (/^[\u0000-\u001F\s]*[=+\-@]/.test(cleaned) || /^[\u0000-\u001F]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function escapeCsvCell(raw: string): string {
  const safe = sanitizeSpreadsheetCell(raw);
  if (safe.includes(";") || safe.includes('"') || safe.includes("\n") || safe.includes("\r")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildExportRows(
  submissions: readonly GradedSubmission[],
  framework?: CompetencyFramework | null,
  labels: BatchExportLabels = DEFAULT_BATCH_EXPORT_LABELS,
): string[][] {
  const compCols = framework ? buildCompetencyColumnSpecs(framework) : [];
  const formatWarn = labels.formatWarning ?? ((w: SubmissionWarning) => w.message);
  const header = [
    labels.colLabel,
    labels.colZip,
    labels.colStudent,
    labels.colGroup,
    labels.colMode,
    labels.colLang,
    labels.colMilestones,
    labels.colTotal,
    labels.colPercent,
    labels.colScore,
    ...compCols.map((c) => c.code),
    labels.colCommands,
    labels.colDuration,
    labels.colIntegrity,
    labels.colAlerts,
    labels.colNotes,
  ];

  const rows = submissions.map((sub) => {
    if (sub.status === "error") {
      return [
        sub.teacherLabel,
        sub.fileName,
        "",
        "",
        labels.errorValue,
        "",
        "0",
        "0",
        "0",
        "0.00",
        ...compCols.map(() => ""),
        "0",
        "",
        labels.errorValue,
        sub.errorMessage,
        sub.teacherNotes,
      ];
    }

    const compValues = framework
      ? (() => {
          const ev = evaluateCompetencies(framework, sub.difficulty, sub.checklist);
          return compCols.map((col) => {
            const score =
              col.kind === "competency"
                ? ev.byCompetencyCode[col.code]?.scoreOutOf10
                : ev.byCriterionCode[col.code]?.scoreOutOf10;
            return score !== null && score !== undefined ? score.toFixed(2) : "";
          });
        })()
      : [];

    const warnings = allWarnings(sub).map(formatWarn).join(" | ");
    return [
      sub.teacherLabel,
      sub.fileName,
      `${sub.student.firstName} ${sub.student.lastName}`,
      sub.student.group,
      sub.difficulty === "easy" ? labels.modeEasy : labels.modeHard,
      sub.lang.toUpperCase(),
      String(sub.doneCount),
      String(sub.totalCount),
      String(sub.percent),
      sub.scoreOutOf10.toFixed(2),
      ...compValues,
      String(sub.historyCommands.length),
      formatDuration(sub.durationSeconds),
      sub.integrityValid ? labels.integrityOk : labels.integrityAltered,
      warnings,
      sub.teacherNotes,
    ];
  });

  return [header, ...rows];
}

export function buildBatchCsv(
  submissions: readonly GradedSubmission[],
  framework?: CompetencyFramework | null,
  labels?: BatchExportLabels,
): string {
  const lines = buildExportRows(submissions, framework, labels).map((row) => row.map(escapeCsvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function buildBatchTsv(
  submissions: readonly GradedSubmission[],
  framework?: CompetencyFramework | null,
  labels?: BatchExportLabels,
): string {
  return buildExportRows(submissions, framework, labels)
    .map((row) => row.map((cell) => sanitizeSpreadsheetCell(cell).replace(/\t/g, " ")).join("\t"))
    .join("\n");
}

export function exportTeacherLabelsJson(submissions: readonly GradedSubmission[]): string {
  const labels: TeacherLabelMap = {};
  for (const sub of submissions) {
    labels[sub.zipSha256] = {
      teacherLabel: sub.teacherLabel,
      teacherNotes: sub.teacherNotes,
    };
  }
  return JSON.stringify(
    {
      formatVersion: 1,
      app: "Terminales y Mazmorras — Corrector",
      exportedAtIso: new Date().toISOString(),
      labels,
    },
    null,
    2,
  );
}

export function parseTeacherLabelsJson(rawJson: string): TeacherLabelMap {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("El archivo de etiquetas no es un JSON válido.");
  }
  if (!parsed || typeof parsed !== "object" || !("labels" in parsed)) {
    throw new Error("El archivo JSON no contiene el campo 'labels'.");
  }
  const rawLabels = (parsed as { labels: unknown }).labels;
  if (!rawLabels || typeof rawLabels !== "object") {
    throw new Error("El formato de 'labels' es inválido.");
  }
  const out: TeacherLabelMap = {};
  for (const [sha, value] of Object.entries(rawLabels as Record<string, unknown>)) {
    if (!/^[0-9a-f]{64}$/i.test(sha) || !value || typeof value !== "object") continue;
    const entry = value as Record<string, unknown>;
    out[sha.toLowerCase()] = {
      teacherLabel: typeof entry.teacherLabel === "string" ? entry.teacherLabel : "",
      teacherNotes: typeof entry.teacherNotes === "string" ? entry.teacherNotes : "",
    };
  }
  return out;
}
