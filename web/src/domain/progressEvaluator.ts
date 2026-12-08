/**
 * Pure TypeScript offline progress evaluator for saved student `.zip` archives.
 *
 * Mirrors the audit rules implemented by the Alpine VM Bash daemon against the
 * shared `GAME_MANIFEST`, enabling instant teacher grading in the browser without
 * booting the emulator.
 */

import { GAME_MANIFEST, getRoomDiskName } from "../../../shared/gameManifest";
import type {
  EasyMilestoneStatus,
  GameDifficulty,
  MilestoneStatus,
  PosixManifestEntry,
  ProgressSnapshot,
  SignatureEntry,
  SupportedLang,
} from "./types";

/** Input bundle extracted from a saved `.zip` archive for offline milestone evaluation. */
export interface ExtractedGameFiles {
  readonly difficulty: GameDifficulty;
  readonly lang: SupportedLang;
  readonly currentRoom?: string;
  readonly visitedRooms?: readonly string[];
  /** Raw UTF-8 or binary contents of files under `entrada/` keyed by entrance-relative path (no leading slash). */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** POSIX manifest entries preserving directories, executable bits, and symlinks. */
  readonly posixManifest: readonly PosixManifestEntry[];
  /** Raw `.bashcrawl_session.env` text used to parse `$I` when `inventoryRaw` is omitted. */
  readonly sessionEnvText?: string;
  /** Optional pre-parsed `$I` inventory string overriding `sessionEnvText`. */
  readonly inventoryRaw?: string;
}

const decoder = new TextDecoder("utf-8");

function wildcardToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i");
}

const UTF8_ENCODER = new TextEncoder();

/** Decodes the body of a Bash ANSI-C quoted string (`$'...'`), accumulating raw bytes so multi-byte UTF-8 hex/octal escapes stay intact. */
function decodeAnsiCQuoted(inner: string): string {
  const bytes: number[] = [];
  const pushUtf8 = (str: string) => {
    for (const b of UTF8_ENCODER.encode(str)) {
      bytes.push(b);
    }
  };

  for (let i = 0; i < inner.length; ) {
    const ch = inner[i]!;
    if (ch !== "\\" || i + 1 >= inner.length) {
      pushUtf8(ch);
      i += 1;
      continue;
    }

    const next = inner[i + 1]!;
    switch (next) {
      case "a": bytes.push(0x07); i += 2; break;
      case "b": bytes.push(0x08); i += 2; break;
      case "e":
      case "E": bytes.push(0x1b); i += 2; break;
      case "f": bytes.push(0x0c); i += 2; break;
      case "n": bytes.push(0x0a); i += 2; break;
      case "r": bytes.push(0x0d); i += 2; break;
      case "t": bytes.push(0x09); i += 2; break;
      case "v": bytes.push(0x0b); i += 2; break;
      case "\\":
      case "'":
      case '"':
      case "?":
        pushUtf8(next);
        i += 2;
        break;
      case "x": {
        const hex = inner.slice(i + 2, i + 4).match(/^[0-9a-fA-F]{1,2}/)?.[0];
        if (hex) {
          bytes.push(Number.parseInt(hex, 16));
          i += 2 + hex.length;
        } else {
          pushUtf8("\\x");
          i += 2;
        }
        break;
      }
      case "u":
      case "U": {
        const maxLen = next === "u" ? 4 : 8;
        const hex = inner.slice(i + 2, i + 2 + maxLen).match(new RegExp(`^[0-9a-fA-F]{1,${maxLen}}`))?.[0];
        if (hex) {
          const cp = Number.parseInt(hex, 16);
          if (cp >= 0 && cp <= 0x10ffff) {
            pushUtf8(String.fromCodePoint(cp));
          }
          i += 2 + hex.length;
        } else {
          pushUtf8(`\\${next}`);
          i += 2;
        }
        break;
      }
      default: {
        const oct = inner.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0];
        if (oct) {
          bytes.push(Number.parseInt(oct, 8) & 0xff);
          i += 1 + oct.length;
        } else {
          pushUtf8(next);
          i += 2;
        }
        break;
      }
    }
  }

  return decoder.decode(new Uint8Array(bytes));
}

/**
 * Unescapes a value serialized by Bash (`printf '%q'`, single quotes, double quotes,
 * or ANSI-C `$'...'` syntax), maintaining parity with `__bashcrawl_unquote_env_val` in `.bashrc`.
 */
export function unquoteBashEnvValue(raw: string): string {
  if (raw.startsWith("$'") && raw.endsWith("'") && raw.length >= 3) {
    return decodeAnsiCQuoted(raw.slice(2, -1));
  }
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replaceAll("'\\''", "'");
  }
  if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
    return raw.slice(1, -1).replace(/\\([\\"$`])/g, "$1");
  }

  let out = "";
  for (let i = 0; i < raw.length; ) {
    const ch = raw[i]!;
    if (ch === "\\" && i + 1 < raw.length) {
      out += raw[i + 1]!;
      i += 2;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** Extracts and unquotes the `$I` inventory variable from raw `.bashcrawl_session.env` content (or `""` if absent). */
export function parseInventoryFromSessionEnv(sessionEnvText: string): string {
  for (const line of sessionEnvText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("I=")) continue;
    return unquoteBashEnvValue(trimmed.slice(2));
  }
  return "";
}

/** Checks whether comma-delimited inventory `invRaw` contains exact token `needle` (ignoring whitespace). */
function invHas(invRaw: string, needle: string): boolean {
  const clean = invRaw.replace(/\s+/g, "");
  return `,${clean},`.includes(`,${needle},`);
}

function normalizeRelPath(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}

/**
 * Resolves a relative symlink target against `linkPath`'s parent directory.
 * Returns `null` if `linkTarget` is empty, absolute, or escapes above the entrance root.
 */
function resolveSymlinkTarget(linkPath: string, linkTarget: string): string | null {
  if (!linkTarget || linkTarget.startsWith("/")) return null;
  const baseParts = linkPath.includes("/") ? linkPath.split("/").slice(0, -1) : [];
  const out = [...baseParts];
  for (const seg of linkTarget.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else {
      out.push(seg);
    }
  }
  return out.join("/");
}

/**
 * Evaluates full dungeon progress (`ProgressSnapshot`) purely in TypeScript from
 * files extracted out of a saved `.zip`, using the same canonical `GAME_MANIFEST`
 * consumed by the Alpine VM Bash daemon.
 *
 * Handles both Easy (10 milestones) and Hard (25 milestones) modes, checking
 * both hidden (`.dir`) and revealed (`dir`) paths for rooms with `initialDotDir`,
 * verifying symlink portals via relative resolution, and evaluating `$I` inventory items.
 */
export function evaluateProgressFromExtractedFiles(input: ExtractedGameFiles): ProgressSnapshot {
  const { difficulty, lang } = input;
  const manifestByPath = new Map<string, PosixManifestEntry>();
  const dirSet = new Set<string>([""]);
  const fileSet = new Set<string>();

  for (const entry of input.posixManifest) {
    const norm = normalizeRelPath(entry.path);
    manifestByPath.set(norm, { ...entry, path: norm });
    if (entry.type === "dir") {
      dirSet.add(norm);
    } else if (entry.type === "file") {
      fileSet.add(norm);
    }
    const parts = norm.split("/");
    for (let i = 1; i < parts.length; i++) {
      dirSet.add(parts.slice(0, i).join("/"));
    }
  }

  const normalizedFiles = new Map<string, Uint8Array>();
  for (const [rawPath, bytes] of input.files.entries()) {
    const norm = normalizeRelPath(rawPath);
    normalizedFiles.set(norm, bytes);
    fileSet.add(norm);
    const parts = norm.split("/");
    for (let i = 1; i < parts.length; i++) {
      dirSet.add(parts.slice(0, i).join("/"));
    }
  }

  const hasFile = (rel: string): boolean => fileSet.has(rel);
  const hasDir = (rel: string): boolean => dirSet.has(rel);
  const hasEntry = (rel: string): boolean => fileSet.has(rel) || dirSet.has(rel) || manifestByPath.has(rel);
  const isExecutableFile = (rel: string): boolean => {
    const entry = manifestByPath.get(rel);
    return Boolean(entry && entry.type === "file" && (entry.mode & 0o111) !== 0);
  };
  const readUtf8 = (rel: string): string => {
    const bytes = normalizedFiles.get(rel);
    return bytes ? decoder.decode(bytes) : "";
  };

  const emptyLoot = {
    loot_1: { inEntrada: false, inOrigin: false },
    loot_2: { inEntrada: false, inOrigin: false },
    loot_3: { inEntrada: false, inOrigin: false },
    loot_4: { inEntrada: false, inOrigin: false },
  };
  const emptyMural = { inEntrada: false, inOrigin: false };
  const emptyHardMilestones: MilestoneStatus = {
    capillaVisible: false,
    bovedaVisible: false,
    notaVisible: false,
    estatuaDestruida: false,
    monstruoDerrotado: false,
    orbe2Creado: false,
    orbe3Creado: false,
    pocionCopiada: false,
    tamborEliminado: false,
    magoOscuro: false,
    fosoFin: false,
    armaduraCreada: false,
    portalCamara: false,
    portalGrieta: false,
    firmaBiblioteca: false,
    firmaLaboratorio: false,
    firmaFoso: false,
    haraposRecogidos: false,
    pinguinoAlimentado: false,
    vidrioBendecido: false,
    robotEnsamblado: false,
    robotDerrotado: false,
    robotMataAlumno: false,
  };
  const emptyEasyMilestones: EasyMilestoneStatus = {
    trampaEliminada: false,
    refugioCreado: false,
    salaVaciaEliminada: false,
    cofreAbierto: false,
    cuadroCopiado: false,
    llaveMovida: false,
    secretoVisible: false,
    claveCreada: false,
    firmaCreada: false,
    guardianCompletado: false,
  };

  if (difficulty === "easy") {
    const ef = GAME_MANIFEST.easyFiles[lang];
    const pasillo = getRoomDiskName("easy", "pasillo", lang);
    const salaVacia = getRoomDiskName("easy", "pasillo/sala_vacia", lang);
    const galeria = getRoomDiskName("easy", "galeria", lang);
    const secreto = getRoomDiskName("easy", "secreto", lang);
    const sigRe = wildcardToRegExp(ef.sigPattern);

    const signatures: SignatureEntry[] = [];
    for (const rel of [...fileSet].sort()) {
      const base = rel.split("/").at(-1) ?? "";
      const bytes = normalizedFiles.get(rel);
      if ((base === ef.firmaName || sigRe.test(base)) && bytes && bytes.byteLength > 0) {
        signatures.push({ path: rel, content: decoder.decode(bytes) });
      }
    }

    const claveCandidates = [`${secreto}/${ef.clave}`, `.${secreto}/${ef.clave}`, ef.clave];
    const claveCreada = claveCandidates.some((c) => hasFile(c) && /dragon/i.test(readUtf8(c)));

    const easyMilestones: EasyMilestoneStatus = {
      trampaEliminada: !hasEntry(ef.trampa),
      refugioCreado: hasDir(ef.refugio),
      salaVaciaEliminada: !hasEntry(`${pasillo}/${salaVacia}`),
      cofreAbierto: hasFile(`${pasillo}/${ef.cofreOut}`),
      cuadroCopiado: hasFile(ef.cuadro) && hasFile(`${galeria}/${ef.cuadro}`),
      llaveMovida: hasFile(ef.llave) && !hasEntry(`${galeria}/${ef.llave}`),
      secretoVisible: hasDir(secreto),
      claveCreada,
      firmaCreada: signatures.length > 0,
      guardianCompletado: hasFile(`${secreto}/${ef.victoria}`) || hasFile(`.${secreto}/${ef.victoria}`),
    };

    return {
      difficulty,
      lang,
      currentRoom: input.currentRoom ?? "",
      visitedRooms: input.visitedRooms ?? [""],
      loot: emptyLoot,
      mural: emptyMural,
      bombsRemaining: [],
      signatures,
      milestones: emptyHardMilestones,
      easyMilestones,
    };
  }

  const hf = GAME_MANIFEST.hardFiles[lang];
  const hi = GAME_MANIFEST.hardInventory[lang];
  const r = (id: string) => getRoomDiskName("hard", id, lang);

  const dSot = r("sotano");
  const dArm = r("sotano/armeria");
  const dCam = r("sotano/armeria/camara");
  const dCap = r("capilla");
  const dPat = r("capilla/patio");
  const dAvi = r("capilla/patio/aviario");
  const dSal = r("capilla/patio/aviario/salon");
  const dBib = r("capilla/patio/aviario/salon/biblioteca");
  const dBov = r("boveda");
  const dFor = r("boveda/fortaleza");
  const dViv = r("boveda/fortaleza/vivero");
  const dLab = r("boveda/fortaleza/vivero/laboratorio");
  const dGri = r("grieta");
  const dAre = r("grieta/arena");
  const dFos = r("grieta/arena/foso");
  const dAgu = r("grieta/aguja");
  const dEnt = r("grieta/aguja/entresuelo");
  const dAsc = r("grieta/aguja/entresuelo/ascensor");
  const dSat = r("grieta/aguja/entresuelo/ascensor/satelite");

  const sigRe = wildcardToRegExp(hf.sigPattern);
  const invRaw = input.inventoryRaw ?? parseInventoryFromSessionEnv(input.sessionEnvText ?? "");

  const bombsRemaining: string[] = [];
  const signatures: SignatureEntry[] = [];
  for (const rel of [...fileSet].sort()) {
    const base = rel.split("/").at(-1) ?? "";
    if (base === hf.bomba) {
      bombsRemaining.push(rel);
    }
    if (sigRe.test(base)) {
      signatures.push({ path: rel, content: readUtf8(rel) });
    }
  }

  const hasSigInDirs = (dirs: readonly string[]): boolean => {
    for (const dir of dirs) {
      const prefix = `${dir}/`;
      for (const rel of fileSet) {
        if (!rel.startsWith(prefix)) continue;
        const remainder = rel.slice(prefix.length);
        if (!remainder.includes("/") && sigRe.test(remainder)) {
          return true;
        }
      }
    }
    return false;
  };

  const hasPortalToSubdir = (linkRel: string, expectedSubdir: string): boolean => {
    const entry = manifestByPath.get(linkRel);
    if (!entry || entry.type !== "symlink" || !entry.linkTarget) return false;
    const resolved = resolveSymlinkTarget(linkRel, entry.linkTarget);
    if (resolved === null) return false;
    const checkDir = resolved ? `${resolved}/${expectedSubdir}` : expectedSubdir;
    return hasDir(checkDir);
  };

  const pinguinoFed =
    hasFile(`.${dCap}/${dPat}/${dAvi}/${hf.pinguinoFed}`) || hasFile(`${dCap}/${dPat}/${dAvi}/${hf.pinguinoFed}`);
  const haraposRecogidos = invHas(invRaw, hi.harapos) && (invHas(invRaw, hi.pescado) || pinguinoFed);
  const pinguinoAlimentado = pinguinoFed && !invHas(invRaw, hi.pescado);
  const vidrioBless = hasFile(`.${dBov}/.bless`) || hasFile(`${dBov}/.bless`);
  const vidrioBendecido = vidrioBless && !invHas(invRaw, hi.cristal);
  const armaduraCreada = hasEntry(`${dGri}/${hf.armadura}`) && invHas(invRaw, hi.armadura);

  const satDir = `${dGri}/${dAgu}/${dEnt}/${dAsc}/${dSat}`;
  const milestones: MilestoneStatus = {
    capillaVisible: hasDir(dCap),
    bovedaVisible: hasDir(dBov),
    notaVisible: hasFile(hf.nota),
    estatuaDestruida: hasFile(`${dSot}/${dArm}/${dCam}/${hf.pedazos}`),
    monstruoDerrotado:
      hasFile(`.${dCap}/${dPat}/${dAvi}/${dSal}/${hf.despojos}`) ||
      hasFile(`${dCap}/${dPat}/${dAvi}/${dSal}/${hf.despojos}`),
    orbe2Creado: hasEntry(`.${dBov}/${dFor}/${hf.orbe2}`) || hasEntry(`${dBov}/${dFor}/${hf.orbe2}`),
    orbe3Creado: hasEntry(`.${dBov}/${dFor}/${hf.orbe3}`) || hasEntry(`${dBov}/${dFor}/${hf.orbe3}`),
    pocionCopiada:
      hasFile(`.${dBov}/${dFor}/${dViv}/${hf.pocion}`) || hasFile(`${dBov}/${dFor}/${dViv}/${hf.pocion}`),
    tamborEliminado: !hasEntry(`${dGri}/${dAre}/${dFos}/${hf.tambor}`),
    magoOscuro: hasEntry(`${dGri}/${dAre}/${dFos}/${hf.mago}`),
    fosoFin: hasEntry(`${dGri}/${dAre}/${dFos}/${hf.fin}`),
    armaduraCreada,
    portalCamara: hasPortalToSubdir(`${dSot}/${dArm}/${dCam}/portal`, dBib),
    portalGrieta:
      hasPortalToSubdir(`.${dCap}/${dPat}/${dAvi}/${dSal}/portal`, dAgu) ||
      hasPortalToSubdir(`${dCap}/${dPat}/${dAvi}/${dSal}/portal`, dAgu),
    firmaBiblioteca: hasSigInDirs([`${dCap}/${dPat}/${dAvi}/${dSal}/${dBib}`, `.${dCap}/${dPat}/${dAvi}/${dSal}/${dBib}`]),
    firmaLaboratorio: hasSigInDirs([`${dBov}/${dFor}/${dViv}/${dLab}`, `.${dBov}/${dFor}/${dViv}/${dLab}`]),
    firmaFoso: hasSigInDirs([`${dGri}/${dAre}/${dFos}`]),
    haraposRecogidos,
    pinguinoAlimentado,
    vidrioBendecido,
    robotEnsamblado: isExecutableFile(`${satDir}/robot`),
    robotDerrotado: hasFile(`${satDir}/${hf.robotWin}`),
    robotMataAlumno: hasFile(`${satDir}/${hf.robotDead}`),
  };

  return {
    difficulty,
    lang,
    currentRoom: input.currentRoom ?? "",
    visitedRooms: input.visitedRooms ?? [""],
    loot: {
      loot_1: { inEntrada: hasFile(hf.loot1), inOrigin: hasFile(`${dSot}/${dArm}/${hf.loot1}`) },
      loot_2: {
        inEntrada: hasFile(hf.loot2),
        inOrigin:
          hasFile(`.${dCap}/${dPat}/${dAvi}/${hf.loot2}`) || hasFile(`${dCap}/${dPat}/${dAvi}/${hf.loot2}`),
      },
      loot_3: {
        inEntrada: hasFile(hf.loot3),
        inOrigin: hasFile(`.${dBov}/${dFor}/${hf.loot3}`) || hasFile(`${dBov}/${dFor}/${hf.loot3}`),
      },
      loot_4: { inEntrada: hasFile(hf.loot4), inOrigin: hasFile(`${dGri}/${dAgu}/${hf.loot4}`) },
    },
    mural: {
      inEntrada: hasFile(hf.mural),
      inOrigin: hasFile(`${dSot}/${dArm}/${dCam}/${hf.mural}`),
    },
    bombsRemaining,
    signatures,
    milestones,
    easyMilestones: emptyEasyMilestones,
  };
}
