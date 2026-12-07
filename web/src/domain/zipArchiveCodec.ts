import { gunzipSync, gzipSync, unzipSync, zipSync, type Zippable } from "fflate";
import type { SupportedLang } from "../i18n/placeholderNames";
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
} from "./types";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8");

export type SaveZipErrorCode =
  | "zip_err_invalid_zip"
  | "zip_err_missing_state"
  | "zip_err_corrupt_state"
  | "zip_err_incompatible_format"
  | "zip_err_invalid_manifest_path"
  | "zip_err_missing_entry"
  | "zip_err_sha_mismatch";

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

const ENTRADA_TAR_PREFIXES = [
  "terminales y mazmorras/entrada",
  "dungeons and terminals/entrance",
  "terminals and dungeons/entrance",
  "donjons et terminaux/entree",
  "terminaux et donjons/entree",
  "bashcrawl/entrada",
] as const;
const ZIP_ENTRADA_PREFIX = "partida/entrada";
const ZIP_VISITED_PATH = "partida/visitadas";

function gameDirForLang(lang?: SupportedLang): { gameDir: string; entradaPrefix: string } {
  switch (lang) {
    case "en":
      return { gameDir: "dungeons and terminals", entradaPrefix: "dungeons and terminals/entrance" };
    case "fr":
      return { gameDir: "donjons et terminaux", entradaPrefix: "donjons et terminaux/entree" };
    default:
      return { gameDir: "terminales y mazmorras", entradaPrefix: "terminales y mazmorras/entrada" };
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(chunks: readonly Uint8Array[]): Promise<string> {
  const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const digest = await crypto.subtle.digest("SHA-256", merged);
  return toHex(new Uint8Array(digest));
}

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

export interface BuiltSaveZip {
  readonly filename: string;
  readonly reportFilename: string;
  readonly reportText: string;
  readonly zipBytes: Uint8Array;
}

/**
 * Construye `<PrefijoIdioma>_Nombre_Apellidos.zip` (p. ej. `Terminales_Y_Mazmorras_Nombre_Apellidos.zip`) en RAM:
 * - `<PrefijoIdioma>_Nombre_Apellidos.txt` en la raíz (informe + árbol final + historial + transcripción)
 * - `partida/entrada/...` navegable en Windows
 * - `partida/bash_history`, `partida/sesion.env` y `partida/estado.json` (manifiesto POSIX + SHA-256)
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
      posixManifest.push({
        path: relPath,
        type: "symlink",
        mode: entry.mode || 0o777,
        linkTarget: entry.linkTarget ?? "",
      });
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
 * Valida un `.zip` guardado previamente, comprueba su integridad SHA-256 y reconstruye
 * en RAM un `.tar.gz` POSIX exacto (restaurando permisos `+x` y symlinks desde `estado.json`).
 */
export function isSafeManifestRelPath(relPath: string): boolean {
  if (relPath === "") return true;
  if (relPath.startsWith("/") || relPath.includes("\\") || relPath.includes("\0")) {
    return false;
  }
  const segments = relPath.split("/");
  return segments.every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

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

function hasSymlinkAncestor(relPath: string, symlinkPaths: ReadonlySet<string>): boolean {
  const parts = relPath.split("/");
  let acc = "";
  for (let i = 0; i < parts.length - 1; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i]!;
    if (symlinkPaths.has(acc)) return true;
  }
  return false;
}

export async function parseSaveZip(zipBytes: Uint8Array): Promise<ParsedSaveZip> {
  let extracted: Record<string, Uint8Array>;
  try {
    extracted = unzipSync(zipBytes);
  } catch {
    throw new SaveZipError("zip_err_invalid_zip", "El archivo seleccionado no es un archivo .zip válido.");
  }

  const stateBytes = extracted["partida/estado.json"];
  if (!stateBytes) {
    throw new SaveZipError(
      "zip_err_missing_state",
      "Este archivo .zip no contiene una partida válida de Terminales y Mazmorras (falta partida/estado.json).",
    );
  }

  let parsedState: SavedGameStateJson;
  try {
    parsedState = JSON.parse(decoder.decode(stateBytes)) as SavedGameStateJson;
  } catch {
    throw new SaveZipError("zip_err_corrupt_state", "El archivo partida/estado.json está dañado o mal formado.");
  }

  if (
    parsedState.formatVersion !== 1 ||
    parsedState.app !== "Terminales y Mazmorras" ||
    !parsedState.student?.firstName ||
    !parsedState.student?.lastName ||
    !Array.isArray(parsedState.posixManifest) ||
    typeof parsedState.integritySha256 !== "string"
  ) {
    throw new SaveZipError("zip_err_incompatible_format", "El formato de la partida guardada no es compatible.");
  }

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
  const tarEntries: TarEntry[] = [
    { name: gameDir, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    { name: entradaPrefix, type: "dir", mode: 0o755, content: new Uint8Array(0) },
  ];

  for (const item of parsedState.posixManifest) {
    if (item.path === "") continue;
    if (hasSymlinkAncestor(item.path, symlinkPaths)) {
      throw new SaveZipError(
        "zip_err_invalid_manifest_path",
        `Ruta inválida en el manifiesto de partida: ${item.path}`,
        { path: item.path },
      );
    }

    const tarName = `${entradaPrefix}/${item.path}`;
    if (item.type === "dir") {
      tarEntries.push({
        name: tarName,
        type: "dir",
        mode: item.mode || 0o755,
        content: new Uint8Array(0),
      });
    } else if (item.type === "symlink") {
      const linkTarget = item.linkTarget ?? "";
      if (!isSafeSymlinkTarget(item.path, linkTarget)) {
        throw new SaveZipError(
          "zip_err_invalid_manifest_path",
          `Ruta inválida en el manifiesto de partida: ${item.path}`,
          { path: `${item.path} -> ${linkTarget}` },
        );
      }
      tarEntries.push({
        name: tarName,
        type: "symlink",
        mode: item.mode || 0o777,
        content: new Uint8Array(0),
        linkTarget,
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

  if (expectedSha !== parsedState.integritySha256) {
    throw new SaveZipError(
      "zip_err_sha_mismatch",
      "La verificación de integridad SHA-256 ha fallado: el archivo .zip fue modificado o está corrupto.",
    );
  }

  tarEntries.push({
    name: ".bash_history",
    type: "file",
    mode: 0o600,
    content: historyBytes,
  });
  tarEntries.push({
    name: ".bashcrawl_session.env",
    type: "file",
    mode: 0o644,
    content: sessionEnvBytes,
  });
  if (visitedBytes !== undefined) {
    tarEntries.push({
      name: ".bashcrawl_visited",
      type: "file",
      mode: 0o644,
      content: visitedBytes,
    });
  }

  const tarBytes = buildPosixTar(tarEntries);
  const restoredTarGzBytes = gzipSync(tarBytes, { level: 6 });

  return {
    state: parsedState,
    restoredTarGzBytes,
  };
}
