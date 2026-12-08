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

export interface ExtractedGameFiles {
  readonly difficulty: GameDifficulty;
  readonly lang: SupportedLang;
  readonly currentRoom?: string;
  readonly visitedRooms?: readonly string[];
  /** Contenido UTF-8 o bytes de los archivos bajo `entrada/` (clave = ruta relativa sin barra inicial). */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** Entradas POSIX (incluye directorios, permisos ejecutables y enlaces simbólicos). */
  readonly posixManifest: readonly PosixManifestEntry[];
  /** Contenido de `.bashcrawl_session.env` o valor crudo de `$I` para evaluar inventario. */
  readonly sessionEnvText?: string;
  readonly inventoryRaw?: string;
}

const decoder = new TextDecoder("utf-8");

function wildcardToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i");
}

function parseInventoryFromSessionEnv(sessionEnvText: string): string {
  for (const line of sessionEnvText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("I=")) continue;
    let raw = trimmed.slice(2);
    if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
      raw = raw.slice(1, -1);
    }
    return raw;
  }
  return "";
}

function invHas(invRaw: string, needle: string): boolean {
  const clean = invRaw.replace(/\s+/g, "");
  return `,${clean},`.includes(`,${needle},`);
}

function normalizeRelPath(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}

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
 * Evalúa el progreso completo de una partida (`ProgressSnapshot`) directamente en TypeScript
 * a partir de los archivos extraídos de un `.zip` guardado, usando el mismo manifiesto único
 * (`GAME_MANIFEST`) que consume el daemon Bash dentro de Alpine.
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
