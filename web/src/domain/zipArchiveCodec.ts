/**
 * Save/restore `.zip` archive codec, anti-zip-bomb extractor, and integrity verifier.
 *
 * Encodes Alpine VM `.tar.gz` checkpoints into human-browsable student `.zip`
 * submissions (`<Prefix>_<First>_<Last>.zip`) with a plain-text report and a
 * SHA-256-signed POSIX manifest (`partida/estado.json`), and decodes/validates
 * them back into POSIX `.tar.gz` archives for VM restoration or offline grading.
 */

import {
  gunzipSync,
  gzipSync,
  Unzip,
  UnzipInflate,
  UnzipPassThrough,
  zipSync,
  type Zippable,
} from "fflate";
import { getAllEntradaPrefixes, getGamePathsForLang } from "../../../shared/gameManifest";
import { buildPosixTar, parsePosixTar, type TarEntry } from "./posixTar";
import {
  buildDeliveryBaseName,
  formatDeliveryReport,
  mergeTranscripts,
} from "./reportFormatter";
import { buildPosixUsername } from "./studentIdentity";
import type {
  AuditReport,
  GameDifficulty,
  ParsedSaveZip,
  PosixManifestEntry,
  SavedGameStateJson,
  StudentProfile,
  SupportedLang,
} from "./types";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8");

/** Maximum accepted compressed `.zip` file size (16 MiB). */
export const MAX_SAVE_ZIP_BYTES = 16 * 1024 * 1024;
/** Maximum cumulative uncompressed byte budget across all extracted entries (64 MiB). */
export const MAX_ZIP_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
/** Maximum uncompressed size allowed for a single `partida/*` entry (32 MiB). */
export const MAX_ZIP_ENTRY_BYTES = 32 * 1024 * 1024;
/** Maximum total number of entries scanned in a `.zip` archive before aborting. */
export const MAX_ZIP_ENTRIES = 1000;

/** Machine-readable i18n error keys emitted by `SaveZipError`. */
export type SaveZipErrorCode =
  | "zip_err_invalid_zip"
  | "zip_err_missing_state"
  | "zip_err_corrupt_state"
  | "zip_err_incompatible_format"
  | "zip_err_invalid_manifest_path"
  | "zip_err_missing_entry"
  | "zip_err_sha_mismatch"
  | "zip_err_too_large";

/** Domain error raised when reading, validating, or verifying a student save `.zip` fails. */
export class SaveZipError extends Error {
  constructor(
    public readonly code: SaveZipErrorCode,
    defaultMessage: string,
    public readonly vars?: Record<string, string | number>,
  ) {
    super(defaultMessage);
    this.name = "SaveZipError";
  }
}

const ENTRADA_TAR_PREFIXES: readonly string[] = getAllEntradaPrefixes().map((entry) => entry.entradaPrefix);
const ZIP_ENTRADA_PREFIX = "partida/entrada";
const ZIP_VISITED_PATH = "partida/visitadas";

function gameDirForLang(lang?: SupportedLang): { gameDir: string; entradaPrefix: string } {
  const { gameDir, entradaPrefix } = getGamePathsForLang(lang);
  return { gameDir, entradaPrefix };
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function concatChunks(chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function sha256Hex(chunks: readonly Uint8Array[]): Promise<string> {
  const merged = concatChunks(chunks);
  const digest = await crypto.subtle.digest("SHA-256", merged);
  return toHex(new Uint8Array(digest));
}

/**
 * Computes the deterministic SHA-256 tamper-detection digest stored in `estado.json`,
 * covering canonicalized metadata, `.bash_history`, session env, optional visited rooms,
 * and every game file sorted lexicographically by relative path.
 */
async function computeSaveIntegrityHash(params: {
  student: StudentProfile;
  posixUsername?: string;
  difficulty?: GameDifficulty;
  lang?: SupportedLang;
  sessionStartedAtIso: string;
  savedAtIso: string;
  priorTranscript: string;
  posixManifest: readonly PosixManifestEntry[];
  historyBytes: Uint8Array;
  sessionEnvBytes: Uint8Array;
  visitedBytes?: Uint8Array;
  fileContentsByRelPath: ReadonlyMap<string, Uint8Array>;
}): Promise<string> {
  const metadata: Record<string, unknown> = {
    v: 1,
    student: params.student,
    sessionStartedAtIso: params.sessionStartedAtIso,
    savedAtIso: params.savedAtIso,
    priorTranscript: params.priorTranscript,
    posixManifest: params.posixManifest,
  };
  if (params.posixUsername !== undefined) {
    metadata.posixUsername = params.posixUsername;
  }
  if (params.difficulty !== undefined) {
    metadata.difficulty = params.difficulty;
  }
  if (params.lang !== undefined) {
    metadata.lang = params.lang;
  }

  const parts: Uint8Array[] = [
    encoder.encode(JSON.stringify(metadata)),
    encoder.encode("\n--HIST--\n"),
    params.historyBytes,
    encoder.encode("\n--ENV--\n"),
    params.sessionEnvBytes,
  ];
  if (params.visitedBytes !== undefined) {
    parts.push(encoder.encode("\n--VISITED--\n"));
    parts.push(params.visitedBytes);
  }

  const sortedPaths = [...params.fileContentsByRelPath.keys()].sort();
  for (const relPath of sortedPaths) {
    parts.push(encoder.encode(`\n--FILE:${relPath}--\n`));
    parts.push(params.fileContentsByRelPath.get(relPath)!);
  }

  return sha256Hex(parts);
}

/** Strips any recognized canonical or legacy `<gameDir>/<entradaDir>` prefix from a tar entry path. */
function extractEntradaRelPath(tarEntryName: string): { isRoot: boolean; relPath: string | null } {
  for (const prefix of ENTRADA_TAR_PREFIXES) {
    if (tarEntryName === prefix) {
      return { isRoot: true, relPath: "" };
    }
    if (tarEntryName.startsWith(`${prefix}/`)) {
      return { isRoot: false, relPath: tarEntryName.slice(prefix.length + 1) };
    }
  }
  return { isRoot: false, relPath: null };
}

/** Input payload required to package a session snapshot into a downloadable `.zip` archive. */
export interface BuildSaveZipParams {
  readonly student: StudentProfile;
  readonly posixUsername?: string;
  readonly difficulty?: GameDifficulty;
  readonly lang?: SupportedLang;
  readonly filePrefix?: string;
  readonly audit: AuditReport;
  readonly sessionStartedAtIso: string;
  readonly savedAtIso: string;
  readonly priorTranscript: string;
  readonly currentRawTranscript: string;
}

/** Resulting filenames, plain-text report body, and compressed `.zip` bytes produced by `buildSaveZip`. */
export interface BuiltSaveZip {
  readonly filename: string;
  readonly reportFilename: string;
  readonly reportText: string;
  readonly zipBytes: Uint8Array;
}

/**
 * Builds `<LocalePrefix>_First_Last.zip` (e.g., `Terminales_Y_Mazmorras_Nombre_Apellidos.zip`) in memory:
 * - `<LocalePrefix>_First_Last.txt` at archive root (audit report + final tree + command history + transcript)
 * - `partida/entrada/...` browsable directly on Windows/macOS/Linux
 * - `partida/bash_history`, `partida/sesion.env`, `partida/visitadas`, and `partida/estado.json` (POSIX manifest + SHA-256)
 */
export async function buildSaveZip(params: BuildSaveZipParams): Promise<BuiltSaveZip> {
  const baseName = buildDeliveryBaseName(params.student, params.filePrefix);
  const reportFilename = `${baseName}.txt`;
  const filename = `${baseName}.zip`;
  const posixUsername = params.posixUsername || buildPosixUsername(params.student);
  const difficulty: GameDifficulty = params.difficulty ?? params.audit.difficulty ?? "hard";
  const lang: SupportedLang | undefined = params.lang ?? params.audit.lang;

  const mergedTranscript = mergeTranscripts(params.priorTranscript, params.currentRawTranscript, lang ?? "es");
  const reportText = formatDeliveryReport({
    student: params.student,
    posixUsername,
    difficulty,
    lang,
    audit: params.audit,
    sessionStartedAtIso: params.sessionStartedAtIso,
    savedAtIso: params.savedAtIso,
    mergedTranscript,
  });

  const rawTarBytes =
    params.audit.checkpointTarGzBytes.byteLength > 0
      ? gunzipSync(params.audit.checkpointTarGzBytes)
      : new Uint8Array(0);
  const tarEntries = parsePosixTar(rawTarBytes);
  const posixManifest: PosixManifestEntry[] = [];
  const fileContentsByRelPath = new Map<string, Uint8Array>();
  const zipEntries: Zippable = {};

  let historyBytes: Uint8Array = encoder.encode(params.audit.rawHistoryText);
  let sessionEnvBytes: Uint8Array = encoder.encode(params.audit.sessionEnvText);
  let visitedBytes: Uint8Array | undefined;

  for (const entry of tarEntries) {
    if (entry.name === ".bash_history" && entry.type === "file") {
      historyBytes = entry.content;
      continue;
    }
    if (entry.name === ".bashcrawl_session.env" && entry.type === "file") {
      sessionEnvBytes = entry.content;
      continue;
    }
    if (entry.name === ".bashcrawl_visited" && entry.type === "file") {
      visitedBytes = entry.content;
      continue;
    }

    const { isRoot, relPath } = extractEntradaRelPath(entry.name);
    if (isRoot) {
      posixManifest.push({ path: "", type: "dir", mode: entry.mode || 0o755 });
      continue;
    }
    if (!relPath || relPath.includes("..")) {
      continue;
    }

    if (entry.type === "dir") {
      posixManifest.push({ path: relPath, type: "dir", mode: entry.mode || 0o755 });
      zipEntries[`${ZIP_ENTRADA_PREFIX}/${relPath}/`] = new Uint8Array(0);
    } else if (entry.type === "symlink") {
      const safeTarget = normalizeSymlinkTargetForSave(relPath, entry.linkTarget ?? "");
      if (safeTarget !== null) {
        posixManifest.push({
          path: relPath,
          type: "symlink",
          mode: entry.mode || 0o777,
          linkTarget: safeTarget,
        });
      }
    } else if (entry.type === "file") {
      posixManifest.push({ path: relPath, type: "file", mode: entry.mode || 0o644 });
      fileContentsByRelPath.set(relPath, entry.content);
      zipEntries[`${ZIP_ENTRADA_PREFIX}/${relPath}`] = entry.content;
    }
  }

  if (visitedBytes === undefined) {
    const rooms = params.audit.visitedRooms?.length ? params.audit.visitedRooms : [""];
    visitedBytes = encoder.encode(`${rooms.map((r) => r || ".").join("\n")}\n`);
  }

  posixManifest.sort((a, b) => a.path.localeCompare(b.path));

  const integritySha256 = await computeSaveIntegrityHash({
    student: params.student,
    posixUsername,
    difficulty,
    lang,
    sessionStartedAtIso: params.sessionStartedAtIso,
    savedAtIso: params.savedAtIso,
    priorTranscript: mergedTranscript,
    posixManifest,
    historyBytes,
    sessionEnvBytes,
    visitedBytes,
    fileContentsByRelPath,
  });

  const stateJson: SavedGameStateJson = {
    formatVersion: 1,
    app: "Terminales y Mazmorras",
    difficulty,
    ...(lang ? { lang } : {}),
    student: params.student,
    posixUsername,
    sessionStartedAtIso: params.sessionStartedAtIso,
    savedAtIso: params.savedAtIso,
    priorTranscript: mergedTranscript,
    posixManifest,
    integritySha256,
  };

  zipEntries[reportFilename] = encoder.encode(reportText);
  zipEntries["partida/bash_history"] = historyBytes;
  zipEntries["partida/sesion.env"] = sessionEnvBytes;
  zipEntries[ZIP_VISITED_PATH] = visitedBytes;
  zipEntries["partida/estado.json"] = encoder.encode(`${JSON.stringify(stateJson, null, 2)}\n`);

  const zipBytes = zipSync(zipEntries, { level: 6 });
  return { filename, reportFilename, reportText, zipBytes };
}

/**
 * Validates that a manifest path is relative, contains no leading slash, backslashes,
 * NUL bytes, empty segments, `.` or `..` traversal components. Allows `""` for the root entry.
 */
export function isSafeManifestRelPath(relPath: string): boolean {
  if (relPath === "") return true;
  if (relPath.startsWith("/") || relPath.includes("\\") || relPath.includes("\0")) {
    return false;
  }
  const segments = relPath.split("/");
  return segments.every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

/**
 * Verifies that `linkTarget` is a non-empty relative POSIX path without backslashes
 * or NUL bytes whose traversal depth from `linkRelPath`'s parent never escapes above `entrada/`.
 */
export function isSafeSymlinkTarget(linkRelPath: string, linkTarget: string): boolean {
  if (!linkTarget || linkTarget.startsWith("/") || linkTarget.includes("\\") || linkTarget.includes("\0")) {
    return false;
  }
  const parentSegments = linkRelPath.split("/").slice(0, -1);
  let depth = parentSegments.length;
  for (const seg of linkTarget.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      depth--;
      if (depth < 0) return false;
    } else {
      depth++;
    }
  }
  return true;
}

/**
 * Normalizes a symlink target when saving or inspecting a session:
 * - Relative targets that stay within `entrada/` are preserved verbatim.
 * - Absolute targets pointing inside `/home/<user>/<gameDir>/<entradaDir>/...` are
 *   rewritten as safe relative paths anchored at `linkRelPath`'s parent directory.
 * - Targets pointing outside `entrada/` (e.g., `/etc/passwd` or `../../../../etc`) return `null`.
 */
export function normalizeSymlinkTargetForSave(linkRelPath: string, rawTarget: string): string | null {
  if (!rawTarget || rawTarget.includes("\\") || rawTarget.includes("\0")) {
    return null;
  }
  if (!rawTarget.startsWith("/")) {
    return isSafeSymlinkTarget(linkRelPath, rawTarget) ? rawTarget : null;
  }

  const absSegments: string[] = [];
  for (const seg of rawTarget.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      absSegments.pop();
    } else {
      absSegments.push(seg);
    }
  }
  if (absSegments.length < 3 || absSegments[0] !== "home") {
    return null;
  }

  const afterHome = absSegments.slice(2).join("/");
  let targetRelSegments: string[] | null = null;
  for (const prefix of ENTRADA_TAR_PREFIXES) {
    if (afterHome === prefix) {
      targetRelSegments = [];
      break;
    }
    if (afterHome.startsWith(`${prefix}/`)) {
      const tail = afterHome.slice(prefix.length + 1);
      targetRelSegments = tail ? tail.split("/") : [];
      break;
    }
  }
  if (targetRelSegments === null) {
    return null;
  }

  const parentSegments = linkRelPath.split("/").slice(0, -1).filter((s) => s.length > 0);
  let common = 0;
  while (
    common < parentSegments.length &&
    common < targetRelSegments.length &&
    parentSegments[common] === targetRelSegments[common]
  ) {
    common += 1;
  }

  const upParts = Array<string>(parentSegments.length - common).fill("..");
  const downParts = targetRelSegments.slice(common);
  const relParts = [...upParts, ...downParts];
  const relativeTarget = relParts.length > 0 ? relParts.join("/") : ".";
  return isSafeSymlinkTarget(linkRelPath, relativeTarget) ? relativeTarget : null;
}

/** Rejects manifest entries nested beneath a symlink path to block symlink-ancestor write attacks during tar extraction. */
function hasSymlinkAncestor(relPath: string, symlinkPaths: ReadonlySet<string>): boolean {
  const parts = relPath.split("/");
  let acc = "";
  for (let i = 0; i < parts.length - 1; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i]!;
    if (symlinkPaths.has(acc)) return true;
  }
  return false;
}

function hasPkZipSignature(zipBytes: Uint8Array): boolean {
  return (
    zipBytes.byteLength >= 22 &&
    zipBytes[0] === 0x50 &&
    zipBytes[1] === 0x4b &&
    ((zipBytes[2] === 0x03 && zipBytes[3] === 0x04) ||
      (zipBytes[2] === 0x05 && zipBytes[3] === 0x06) ||
      (zipBytes[2] === 0x07 && zipBytes[3] === 0x08))
  );
}

/** Maximum uncompressed size allowed for the optional root `.txt` delivery report (4 MiB). */
export const MAX_ROOT_REPORT_BYTES = 4 * 1024 * 1024;

/** Options controlling which entries `safeUnzipSaveEntries` extracts from a save archive. */
export interface SafeUnzipOptions {
  /** When `true`, also extracts at most one root-level `.txt` entry (the student's delivery report). */
  readonly includeRootReport?: boolean;
}

function isRootReportFilename(name: string): boolean {
  return (
    name.length > 4 &&
    name.endsWith(".txt") &&
    !name.includes("/") &&
    !name.includes("\\") &&
    !name.includes("\0")
  );
}

/**
 * Streams and decompresses `partida/*` entries (and optionally the root `.txt` report)
 * from `zipBytes` while enforcing strict anti-zip-bomb caps on compressed size, entry
 * count, per-entry uncompressed size, and cumulative uncompressed bytes.
 *
 * Uses a null-prototype output map to prevent prototype-pollution via crafted entry names.
 *
 * @throws {SaveZipError} With `zip_err_too_large` or `zip_err_invalid_zip` on limit or format violations.
 */
export function safeUnzipSaveEntries(
  zipBytes: Uint8Array,
  options: SafeUnzipOptions = {},
): Record<string, Uint8Array> {
  if (zipBytes.byteLength > MAX_SAVE_ZIP_BYTES) {
    throw new SaveZipError(
      "zip_err_too_large",
      `El archivo .zip supera el tamaño máximo seguro permitido (${Math.round(MAX_SAVE_ZIP_BYTES / (1024 * 1024))} MiB).`,
      { maxMb: Math.round(MAX_SAVE_ZIP_BYTES / (1024 * 1024)) },
    );
  }
  if (!hasPkZipSignature(zipBytes)) {
    throw new SaveZipError("zip_err_invalid_zip", "El archivo seleccionado no es un archivo .zip válido.");
  }

  const extracted: Record<string, Uint8Array> = Object.create(null) as Record<string, Uint8Array>;
  let entryCount = 0;
  let totalUncompressedBytes = 0;
  let rootReportExtracted = false;
  let abortedError: SaveZipError | null = null;

  const unzipper = new Unzip();
  unzipper.register(UnzipPassThrough);
  unzipper.register(UnzipInflate);

  unzipper.onfile = (file) => {
    if (abortedError) return;
    entryCount++;
    if (entryCount > MAX_ZIP_ENTRIES) {
      abortedError = new SaveZipError(
        "zip_err_too_large",
        `El archivo .zip supera el tamaño máximo seguro permitido (${Math.round(MAX_ZIP_UNCOMPRESSED_BYTES / (1024 * 1024))} MiB).`,
        { maxMb: Math.round(MAX_ZIP_UNCOMPRESSED_BYTES / (1024 * 1024)) },
      );
      return;
    }

    const isPartidaEntry = file.name.startsWith("partida/") && !file.name.endsWith("/");
    const isRootReport =
      Boolean(options.includeRootReport) && !rootReportExtracted && isRootReportFilename(file.name);

    if (!isPartidaEntry && !isRootReport) {
      return;
    }

    if (isRootReport) {
      rootReportExtracted = true;
    }

    const entryByteLimit = isRootReport ? MAX_ROOT_REPORT_BYTES : MAX_ZIP_ENTRY_BYTES;
    if (file.originalSize !== undefined && file.originalSize > entryByteLimit) {
      abortedError = new SaveZipError(
        "zip_err_too_large",
        `El archivo .zip supera el tamaño máximo seguro permitido (${Math.round(entryByteLimit / (1024 * 1024))} MiB).`,
        { maxMb: Math.round(entryByteLimit / (1024 * 1024)) },
      );
      return;
    }

    if (file.compression !== 0 && file.compression !== 8) {
      abortedError = new SaveZipError(
        "zip_err_invalid_zip",
        "El archivo seleccionado no es un archivo .zip válido.",
      );
      return;
    }

    const chunks: Uint8Array[] = [];
    let entryBytes = 0;
    file.ondata = (err, chunk, final) => {
      if (abortedError) return;
      if (err) {
        abortedError = new SaveZipError(
          "zip_err_invalid_zip",
          "El archivo seleccionado no es un archivo .zip válido.",
        );
        return;
      }
      if (chunk && chunk.byteLength > 0) {
        entryBytes += chunk.byteLength;
        totalUncompressedBytes += chunk.byteLength;
        if (entryBytes > entryByteLimit || totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
          file.terminate();
          const maxMb = Math.round(
            (entryBytes > entryByteLimit ? entryByteLimit : MAX_ZIP_UNCOMPRESSED_BYTES) / (1024 * 1024),
          );
          abortedError = new SaveZipError(
            "zip_err_too_large",
            `El archivo .zip supera el tamaño máximo seguro permitido (${maxMb} MiB).`,
            { maxMb },
          );
          return;
        }
        chunks.push(chunk);
      }
      if (final) {
        extracted[file.name] = concatChunks(chunks);
      }
    };
    file.start();
  };

  const STREAM_STEP = 65_536;
  try {
    for (let offset = 0; offset < zipBytes.byteLength; offset += STREAM_STEP) {
      if (abortedError) break;
      const end = Math.min(offset + STREAM_STEP, zipBytes.byteLength);
      unzipper.push(zipBytes.subarray(offset, end), end === zipBytes.byteLength);
    }
  } catch {
    if (!abortedError) {
      throw new SaveZipError("zip_err_invalid_zip", "El archivo seleccionado no es un archivo .zip válido.");
    }
  }

  if (abortedError) {
    throw abortedError;
  }

  return extracted;
}

/** Decoded save archive summary returned by `inspectSaveZipForGrading` for the browser-based teacher grader. */
export interface InspectedSaveZip {
  readonly state: SavedGameStateJson;
  /** Sanitized POSIX manifest after normalizing internal absolute symlinks and omitting unsafe external ones. */
  readonly effectivePosixManifest: readonly PosixManifestEntry[];
  /** Human-readable descriptions (`"<path> -> <target>"`) of unsafe symlinks dropped during lenient inspection. */
  readonly skippedUnsafeSymlinks: readonly string[];
  /** Whether the recomputed SHA-256 digest matches `state.integritySha256`. */
  readonly integrityValid: boolean;
  /** SHA-256 hex digest of the raw uploaded `.zip` file bytes (used for duplicate-submission detection). */
  readonly zipSha256: string;
  readonly filesByRelPath: ReadonlyMap<string, Uint8Array>;
  readonly rawHistoryText: string;
  readonly sessionEnvText: string;
  readonly visitedRooms: readonly string[];
  /** UTF-8 text of the root `.txt` report bundled in the `.zip`, or `null` if absent. */
  readonly embeddedReportText: string | null;
}

interface ExtractedSaveCore {
  readonly state: SavedGameStateJson;
  readonly effectivePosixManifest: readonly PosixManifestEntry[];
  readonly skippedUnsafeSymlinks: readonly string[];
  readonly integrityValid: boolean;
  readonly historyBytes: Uint8Array;
  readonly sessionEnvBytes: Uint8Array;
  readonly visitedBytes: Uint8Array | undefined;
  readonly fileContentsByRelPath: Map<string, Uint8Array>;
  readonly tarEntries: TarEntry[];
  readonly embeddedReportText: string | null;
}

interface ExtractCoreOptions extends SafeUnzipOptions {
  /**
   * When `true` (used only by `/corrector` inspection), normalizes internal absolute
   * symlinks and skips external symlinks into `skippedUnsafeSymlinks` instead of aborting.
   */
  readonly allowUnsafeSymlinks?: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidPosixManifestEntry(value: unknown): value is PosixManifestEntry {
  if (!isPlainRecord(value)) return false;
  if (typeof value.path !== "string") return false;
  if (value.type !== "file" && value.type !== "dir" && value.type !== "symlink") return false;
  if (typeof value.mode !== "number" || !Number.isInteger(value.mode) || value.mode < 0 || value.mode > 0o7777) {
    return false;
  }
  if (value.linkTarget !== undefined && typeof value.linkTarget !== "string") return false;
  return true;
}

/**
 * Runtime type guard validating the complete schema of `partida/estado.json` so
 * tampered or malformed JSON payloads are rejected cleanly without unhandled `TypeError`s.
 */
export function isValidSavedGameStateJson(raw: unknown): raw is SavedGameStateJson {
  if (!isPlainRecord(raw)) return false;
  if (raw.formatVersion !== 1 || raw.app !== "Terminales y Mazmorras") return false;
  if (raw.difficulty !== undefined && raw.difficulty !== "easy" && raw.difficulty !== "hard") return false;
  if (raw.lang !== undefined && raw.lang !== "es" && raw.lang !== "en" && raw.lang !== "fr") return false;
  if (raw.posixUsername !== undefined && typeof raw.posixUsername !== "string") return false;

  if (!isPlainRecord(raw.student)) return false;
  if (typeof raw.student.firstName !== "string" || raw.student.firstName.trim().length === 0) return false;
  if (typeof raw.student.lastName !== "string" || raw.student.lastName.trim().length === 0) return false;
  if (typeof raw.student.group !== "string") return false;

  if (typeof raw.sessionStartedAtIso !== "string") return false;
  if (typeof raw.savedAtIso !== "string") return false;
  if (typeof raw.priorTranscript !== "string") return false;
  if (typeof raw.integritySha256 !== "string" || raw.integritySha256.length === 0) return false;
  if (!Array.isArray(raw.posixManifest) || !raw.posixManifest.every(isValidPosixManifestEntry)) {
    return false;
  }

  return true;
}

/** Shared extraction, manifest validation, symlink hardening, and SHA-256 verification core. */
async function extractAndValidateSaveCore(
  zipBytes: Uint8Array,
  options: ExtractCoreOptions = {},
): Promise<ExtractedSaveCore> {
  const extracted = safeUnzipSaveEntries(zipBytes, options);

  const stateBytes = extracted["partida/estado.json"];
  if (!stateBytes) {
    throw new SaveZipError(
      "zip_err_missing_state",
      "Este archivo .zip no contiene una partida válida de Terminales y Mazmorras (falta partida/estado.json).",
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(decoder.decode(stateBytes));
  } catch {
    throw new SaveZipError("zip_err_corrupt_state", "El archivo partida/estado.json está dañado o mal formado.");
  }

  if (!isValidSavedGameStateJson(parsedRaw)) {
    throw new SaveZipError("zip_err_incompatible_format", "El formato de la partida guardada no es compatible.");
  }
  const parsedState = parsedRaw;

  const historyBytes = extracted["partida/bash_history"] ?? new Uint8Array(0);
  const sessionEnvBytes = extracted["partida/sesion.env"] ?? new Uint8Array(0);
  const visitedBytes = extracted[ZIP_VISITED_PATH];
  const { gameDir, entradaPrefix } = gameDirForLang(parsedState.lang);

  const symlinkPaths = new Set<string>();
  for (const item of parsedState.posixManifest) {
    if (!isSafeManifestRelPath(item.path)) {
      throw new SaveZipError(
        "zip_err_invalid_manifest_path",
        `Ruta inválida en el manifiesto de partida: ${item.path}`,
        { path: item.path },
      );
    }
    if (item.path !== "" && item.type === "symlink") {
      symlinkPaths.add(item.path);
    }
  }

  const fileContentsByRelPath = new Map<string, Uint8Array>();
  const effectivePosixManifest: PosixManifestEntry[] = [];
  const skippedUnsafeSymlinks: string[] = [];
  const tarEntries: TarEntry[] = [
    { name: gameDir, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    { name: entradaPrefix, type: "dir", mode: 0o755, content: new Uint8Array(0) },
  ];

  for (const item of parsedState.posixManifest) {
    if (item.path === "") {
      effectivePosixManifest.push(item);
      continue;
    }
    if (hasSymlinkAncestor(item.path, symlinkPaths)) {
      throw new SaveZipError(
        "zip_err_invalid_manifest_path",
        `Ruta inválida en el manifiesto de partida: ${item.path}`,
        { path: item.path },
      );
    }

    const tarName = `${entradaPrefix}/${item.path}`;
    if (item.type === "dir") {
      effectivePosixManifest.push(item);
      tarEntries.push({
        name: tarName,
        type: "dir",
        mode: item.mode || 0o755,
        content: new Uint8Array(0),
      });
    } else if (item.type === "symlink") {
      const linkTarget = item.linkTarget ?? "";
      let resolvedTarget: string | null = isSafeSymlinkTarget(item.path, linkTarget) ? linkTarget : null;
      if (resolvedTarget === null && options.allowUnsafeSymlinks) {
        resolvedTarget = normalizeSymlinkTargetForSave(item.path, linkTarget);
        if (resolvedTarget === null) {
          skippedUnsafeSymlinks.push(`${item.path} -> ${linkTarget}`);
          continue;
        }
      }
      if (resolvedTarget === null) {
        throw new SaveZipError(
          "zip_err_invalid_manifest_path",
          `Ruta inválida en el manifiesto de partida: ${item.path}`,
          { path: `${item.path} -> ${linkTarget}` },
        );
      }
      effectivePosixManifest.push({ ...item, linkTarget: resolvedTarget });
      tarEntries.push({
        name: tarName,
        type: "symlink",
        mode: item.mode || 0o777,
        content: new Uint8Array(0),
        linkTarget: resolvedTarget,
      });
    } else if (item.type === "file") {
      const zipPath = `${ZIP_ENTRADA_PREFIX}/${item.path}`;
      const content = extracted[zipPath];
      if (!content) {
        throw new SaveZipError(
          "zip_err_missing_entry",
          `Falta el archivo ${zipPath} dentro del .zip de la partida.`,
          { path: zipPath },
        );
      }
      effectivePosixManifest.push(item);
      fileContentsByRelPath.set(item.path, content);
      tarEntries.push({
        name: tarName,
        type: "file",
        mode: item.mode || 0o644,
        content,
      });
    }
  }

  const expectedSha = await computeSaveIntegrityHash({
    student: parsedState.student,
    posixUsername: parsedState.posixUsername,
    difficulty: parsedState.difficulty,
    lang: parsedState.lang,
    sessionStartedAtIso: parsedState.sessionStartedAtIso,
    savedAtIso: parsedState.savedAtIso,
    priorTranscript: parsedState.priorTranscript,
    posixManifest: parsedState.posixManifest,
    historyBytes,
    sessionEnvBytes,
    ...(visitedBytes !== undefined ? { visitedBytes } : {}),
    fileContentsByRelPath,
  });

  const rootTxtName = Object.keys(extracted).find((name) => !name.includes("/") && name.endsWith(".txt"));
  const embeddedReportText = rootTxtName ? decoder.decode(extracted[rootTxtName]!) : null;

  return {
    state: parsedState,
    effectivePosixManifest,
    skippedUnsafeSymlinks,
    integrityValid: expectedSha === parsedState.integritySha256,
    historyBytes,
    sessionEnvBytes,
    visitedBytes,
    fileContentsByRelPath,
    tarEntries,
    embeddedReportText,
  };
}

/**
 * Extracts and inspects a student save `.zip` for offline teacher grading (`/corrector`).
 *
 * Unlike `parseSaveZip`, this does not throw on SHA-256 mismatch or unsafe symlinks:
 * it reports `integrityValid` and `skippedUnsafeSymlinks`, hashes the raw archive for
 * duplicate detection, and extracts the optional root `.txt` report.
 */
export async function inspectSaveZipForGrading(zipBytes: Uint8Array): Promise<InspectedSaveZip> {
  const [core, zipSha256] = await Promise.all([
    extractAndValidateSaveCore(zipBytes, { includeRootReport: true, allowUnsafeSymlinks: true }),
    sha256Hex([zipBytes]),
  ]);
  const visitedRaw = core.visitedBytes ? decoder.decode(core.visitedBytes) : "";
  const visitedRooms = visitedRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => (line === "." ? "" : line));

  return {
    state: core.state,
    effectivePosixManifest: core.effectivePosixManifest,
    skippedUnsafeSymlinks: core.skippedUnsafeSymlinks,
    integrityValid: core.integrityValid,
    zipSha256,
    filesByRelPath: core.fileContentsByRelPath,
    rawHistoryText: decoder.decode(core.historyBytes),
    sessionEnvText: decoder.decode(core.sessionEnvBytes),
    visitedRooms: visitedRooms.length > 0 ? visitedRooms : [""],
    embeddedReportText: core.embeddedReportText,
  };
}

/**
 * Strictly validates a previously saved `.zip`, verifies its SHA-256 integrity hash,
 * and reconstructs an exact POSIX `.tar.gz` archive in memory (restoring `+x` modes,
 * symlinks, `.bash_history`, `.bashcrawl_session.env`, and `.bashcrawl_visited`) for VM resume.
 *
 * @throws {SaveZipError} On malformed archives, unsafe paths/symlinks, missing files, or SHA-256 mismatch.
 */
export async function parseSaveZip(zipBytes: Uint8Array): Promise<ParsedSaveZip> {
  const core = await extractAndValidateSaveCore(zipBytes);
  if (!core.integrityValid) {
    throw new SaveZipError(
      "zip_err_sha_mismatch",
      "La verificación de integridad SHA-256 ha fallado: el archivo .zip fue modificado o está corrupto.",
    );
  }

  core.tarEntries.push({
    name: ".bash_history",
    type: "file",
    mode: 0o600,
    content: core.historyBytes,
  });
  core.tarEntries.push({
    name: ".bashcrawl_session.env",
    type: "file",
    mode: 0o644,
    content: core.sessionEnvBytes,
  });
  if (core.visitedBytes !== undefined) {
    core.tarEntries.push({
      name: ".bashcrawl_visited",
      type: "file",
      mode: 0o644,
      content: core.visitedBytes,
    });
  }

  const tarBytes = buildPosixTar(core.tarEntries);
  const restoredTarGzBytes = gzipSync(tarBytes, { level: 6 });

  return {
    state: core.state,
    restoredTarGzBytes,
  };
}
