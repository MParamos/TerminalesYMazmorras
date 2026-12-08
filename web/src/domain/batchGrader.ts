import { parseBashHistoryCommands } from "./bashHistory";
import {
  allWarnings,
  formatDuration,
  type BatchSummary,
  type FilterCounts,
  type GradedSubmission,
  type GradedSubmissionError,
  type GradedSubmissionOk,
  type SubmissionWarning,
} from "./batchTypes";
import { buildChecklist } from "./progressChecklist";
import { evaluateProgressFromExtractedFiles } from "./progressEvaluator";
import type { GameDifficulty, StudentProfile, SupportedLang } from "./types";
import { inspectSaveZipForGrading, SaveZipError } from "./zipArchiveCodec";

export { buildBatchCsv, buildBatchTsv, sanitizeSpreadsheetCell } from "./batchExporter";
export {
  allWarnings,
  formatDuration,
  type BatchExportLabels,
  type BatchSummary,
  type FilterCounts,
  type GradedSubmission,
  type GradedSubmissionBase,
  type GradedSubmissionError,
  type GradedSubmissionOk,
  type SubmissionErrorCode,
  type SubmissionWarning,
  type SubmissionWarningCode,
  type TeacherLabelEntry,
  type TeacherLabelMap,
} from "./batchTypes";
export {
  exportTeacherLabelsJson,
  MAX_LABELS_JSON_BYTES,
  parseTeacherLabelsJson,
  TeacherLabelsError,
  type TeacherLabelsErrorCode,
} from "./teacherLabelsCodec";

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

function defaultLabelFromStudent(student: StudentProfile, fileName: string): string {
  const last = student.lastName.trim();
  const first = student.firstName.trim();
  if (last && first) return `${last}, ${first}`;
  return first || last || defaultLabelFromFilename(fileName);
}

function computeDurationSeconds(startedIso: string, savedIso: string): number | null {
  const startMs = Date.parse(startedIso);
  const endMs = Date.parse(savedIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 1000);
}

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
    errorCode: "zip_err_too_large_preflight",
    errorVars: { maxMb, actualMb },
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
      teacherLabel: defaultLabelFromStudent(inspected.state.student, fileName),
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
    const errorCode = err instanceof SaveZipError ? err.code : undefined;
    const errorVars = err instanceof SaveZipError ? err.vars : undefined;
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
      ...(errorCode ? { errorCode } : {}),
      ...(errorVars ? { errorVars } : {}),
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
