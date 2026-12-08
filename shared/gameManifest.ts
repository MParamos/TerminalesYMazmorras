/**
 * Canonical game manifest shared across the frontend, offline save evaluator,
 * and Alpine Linux VM build/daemon scripts.
 *
 * Serves as the single source of truth for supported locales, localized game
 * directories, legacy archive prefixes, dungeon room trees, quest filenames,
 * and inventory item tokens across Easy and Hard modes.
 */

/** Supported UI and dungeon content locales in deterministic priority order. */
export const SUPPORTED_LANGS = ["es", "en", "fr"] as const;
/** ISO-like locale code supported by the dungeon and UI. */
export type SupportedLang = (typeof SUPPORTED_LANGS)[number];
/** Available game modes: 10-milestone guided Easy mode or 25-milestone Hard mode. */
export type GameDifficulty = "easy" | "hard";

/** Historical `<gameDir>/<entradaDir>` folder pair kept for backward-compatible save loading. */
export interface LegacyPrefixSpec {
  readonly gameDir: string;
  readonly entradaDir: string;
}

/** Per-language filesystem paths for the game root, entry directory, legacy aliases, and build sources. */
export interface LangPathsSpec {
  readonly gameDir: string;
  readonly entradaDir: string;
  readonly legacyPrefixes: readonly LegacyPrefixSpec[];
  readonly sourceDirs: {
    readonly easy: string;
    readonly hard: string;
  };
}

/** Recursive definition of a dungeon room node keyed by its canonical Spanish-based room ID. */
export interface RoomSpec {
  /** Canonical slash-delimited room ID relative to the entrance (`""` for the root entrance). */
  readonly id: string;
  /** Whether the room stays hidden from the player map until visited (or a descendant is visited). */
  readonly hidden: boolean;
  /** True when the directory starts with `.` in `game-src*` and the player reveals it by renaming away the leading dot (e.g., `.capilla` -> `capilla`). */
  readonly initialDotDir?: boolean;
  /** Actual on-disk directory name per locale (includes a leading `.` for permanently hidden rooms such as `.grieta`). */
  readonly diskName: Readonly<Record<SupportedLang, string>>;
  /** Optional map label when it differs from `diskName` (e.g., `".secreto / secreto"`). */
  readonly displayName?: Readonly<Record<SupportedLang, string>>;
  readonly children: readonly RoomSpec[];
}

/** Localized filenames and glob patterns audited in Easy mode. */
export interface EasyLocaleFilesSpec {
  readonly trampa: string;
  readonly refugio: string;
  readonly cofreExec: string;
  readonly cofreOut: string;
  readonly cuadro: string;
  readonly llave: string;
  readonly pista: string;
  readonly clave: string;
  readonly firmaName: string;
  readonly guardianExec: string;
  readonly victoria: string;
  readonly sigPattern: string;
}

/** Localized filenames, marker dotfiles, and glob patterns audited in Hard mode. */
export interface HardLocaleFilesSpec {
  readonly loot1: string;
  readonly loot2: string;
  readonly loot3: string;
  readonly loot4: string;
  readonly mural: string;
  readonly bomba: string;
  readonly nota: string;
  readonly pedazos: string;
  readonly despojos: string;
  readonly orbe2: string;
  readonly orbe3: string;
  readonly pocion: string;
  readonly tambor: string;
  readonly mago: string;
  readonly fin: string;
  readonly armadura: string;
  readonly robotWin: string;
  readonly robotDead: string;
  readonly pinguinoFed: string;
  readonly sigPattern: string;
}

/** Localized `$I` inventory token names checked during Hard-mode evaluation. */
export interface HardInventorySpec {
  readonly harapos: string;
  readonly pescado: string;
  readonly cristal: string;
  readonly armadura: string;
}

/** Complete multi-language, multi-difficulty specification of the dungeon filesystem. */
export interface GameManifest {
  readonly langs: Readonly<Record<SupportedLang, LangPathsSpec>>;
  readonly rooms: Readonly<Record<GameDifficulty, RoomSpec>>;
  readonly easyFiles: Readonly<Record<SupportedLang, EasyLocaleFilesSpec>>;
  readonly hardFiles: Readonly<Record<SupportedLang, HardLocaleFilesSpec>>;
  readonly hardInventory: Readonly<Record<SupportedLang, HardInventorySpec>>;
}

/** Static game manifest instance consumed by both TypeScript domain logic and VM scripts. */
export const GAME_MANIFEST: GameManifest = {
  langs: {
    es: {
      gameDir: "terminales y mazmorras",
      entradaDir: "entrada",
      legacyPrefixes: [{ gameDir: "bashcrawl", entradaDir: "entrada" }],
      sourceDirs: {
        easy: "game-src-facil/entrada",
        hard: "game-src/entrada",
      },
    },
    en: {
      gameDir: "dungeons and terminals",
      entradaDir: "entrance",
      legacyPrefixes: [{ gameDir: "terminals and dungeons", entradaDir: "entrance" }],
      sourceDirs: {
        easy: "game-src-facil-en/entrance",
        hard: "game-src-en/entrance",
      },
    },
    fr: {
      gameDir: "donjons et terminaux",
      entradaDir: "entree",
      legacyPrefixes: [{ gameDir: "terminaux et donjons", entradaDir: "entree" }],
      sourceDirs: {
        easy: "game-src-facil-fr/entree",
        hard: "game-src-fr/entree",
      },
    },
  },

  rooms: {
    easy: {
      id: "",
      hidden: false,
      diskName: { es: "entrada", en: "entrance", fr: "entree" },
      children: [
        {
          id: "pasillo",
          hidden: false,
          diskName: { es: "pasillo", en: "corridor", fr: "couloir" },
          children: [
            {
              id: "pasillo/sala_vacia",
              hidden: false,
              diskName: { es: "sala_vacia", en: "empty_room", fr: "salle_vide" },
              children: [],
            },
          ],
        },
        {
          id: "galeria",
          hidden: false,
          diskName: { es: "galeria", en: "gallery", fr: "galerie" },
          children: [],
        },
        {
          id: "secreto",
          hidden: true,
          initialDotDir: true,
          diskName: { es: "secreto", en: "secret", fr: "secret" },
          displayName: {
            es: ".secreto / secreto",
            en: ".secret / secret",
            fr: ".secret / secret",
          },
          children: [],
        },
      ],
    },

    hard: {
      id: "",
      hidden: false,
      diskName: { es: "entrada", en: "entrance", fr: "entree" },
      children: [
        {
          id: "sotano",
          hidden: false,
          diskName: { es: "sotano", en: "cellar", fr: "cave" },
          children: [
            {
              id: "sotano/armeria",
              hidden: false,
              diskName: { es: "armeria", en: "armoury", fr: "armurerie" },
              children: [
                {
                  id: "sotano/armeria/camara",
                  hidden: false,
                  diskName: { es: "camara", en: "chamber", fr: "chambre" },
                  children: [],
                },
              ],
            },
          ],
        },
        {
          id: "capilla",
          hidden: true,
          initialDotDir: true,
          diskName: { es: "capilla", en: "chapel", fr: "chapelle" },
          children: [
            {
              id: "capilla/patio",
              hidden: false,
              diskName: { es: "patio", en: "courtyard", fr: "cour" },
              children: [
                {
                  id: "capilla/patio/aviario",
                  hidden: false,
                  diskName: { es: "aviario", en: "aviary", fr: "voliere" },
                  children: [
                    {
                      id: "capilla/patio/aviario/salon",
                      hidden: false,
                      diskName: { es: "salon", en: "hall", fr: "salon" },
                      children: [
                        {
                          id: "capilla/patio/aviario/salon/biblioteca",
                          hidden: false,
                          diskName: { es: "biblioteca", en: "library", fr: "bibliotheque" },
                          children: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "boveda",
          hidden: true,
          initialDotDir: true,
          diskName: { es: "boveda", en: "vault", fr: "voute" },
          children: [
            {
              id: "boveda/fortaleza",
              hidden: false,
              diskName: { es: "fortaleza", en: "stronghold", fr: "forteresse" },
              children: [
                {
                  id: "boveda/fortaleza/vivero",
                  hidden: false,
                  diskName: { es: "vivero", en: "nursery", fr: "serre" },
                  children: [
                    {
                      id: "boveda/fortaleza/vivero/laboratorio",
                      hidden: false,
                      diskName: { es: "laboratorio", en: "lab", fr: "laboratoire" },
                      children: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "grieta",
          hidden: true,
          diskName: { es: ".grieta", en: ".rift", fr: ".faille" },
          children: [
            {
              id: "grieta/arena",
              hidden: false,
              diskName: { es: "arena", en: "arena", fr: "arene" },
              children: [
                {
                  id: "grieta/arena/foso",
                  hidden: false,
                  diskName: { es: "foso", en: "pit", fr: "fosse" },
                  children: [],
                },
              ],
            },
            {
              id: "grieta/aguja",
              hidden: false,
              diskName: { es: "aguja", en: "spire", fr: "fleche" },
              children: [
                {
                  id: "grieta/aguja/entresuelo",
                  hidden: false,
                  diskName: { es: "entresuelo", en: "mezzanine", fr: "mezzanine" },
                  children: [
                    {
                      id: "grieta/aguja/entresuelo/ascensor",
                      hidden: true,
                      diskName: { es: ".ascensor", en: ".lift", fr: ".ascenseur" },
                      children: [
                        {
                          id: "grieta/aguja/entresuelo/ascensor/satelite",
                          hidden: true,
                          diskName: { es: ".satelite", en: ".satellite", fr: ".satellite" },
                          children: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  easyFiles: {
    es: {
      trampa: "trampa.txt",
      refugio: "refugio",
      cofreExec: "cofre",
      cofreOut: "tesoro_cofre.txt",
      cuadro: "cuadro.txt",
      llave: "llave.txt",
      pista: "pista.txt",
      clave: "clave.txt",
      firmaName: "firma.txt",
      guardianExec: "guardian",
      victoria: "victoria.txt",
      sigPattern: "*estuvo*aqu*",
    },
    en: {
      trampa: "trap.txt",
      refugio: "shelter",
      cofreExec: "chest",
      cofreOut: "chest_treasure.txt",
      cuadro: "painting.txt",
      llave: "key.txt",
      pista: "clue.txt",
      clave: "password.txt",
      firmaName: "signature.txt",
      guardianExec: "guardian",
      victoria: "victory.txt",
      sigPattern: "*was*here*",
    },
    fr: {
      trampa: "piege.txt",
      refugio: "refuge",
      cofreExec: "coffre",
      cofreOut: "tresor_coffre.txt",
      cuadro: "tableau.txt",
      llave: "cle.txt",
      pista: "indice.txt",
      clave: "mot_de_passe.txt",
      firmaName: "signature.txt",
      guardianExec: "gardien",
      victoria: "victoire.txt",
      sigPattern: "*tait*ici*",
    },
  },

  hardFiles: {
    es: {
      loot1: "loot_1.txt",
      loot2: "loot_2.txt",
      loot3: "loot_3.txt",
      loot4: "loot_4.txt",
      mural: "mensaje_pared.txt",
      bomba: "bomba.txt",
      nota: "nota",
      pedazos: "pedazos",
      despojos: "despojos",
      orbe2: "orbe2",
      orbe3: "orbe3",
      pocion: "pocion",
      tambor: "tambor",
      mago: "mago-oscuro",
      fin: "fin",
      armadura: "armadura",
      robotWin: "hechizo",
      robotDead: "cadaver",
      pinguinoFed: ".pinguino_alimentado",
      sigPattern: "*estuvo*aqu*",
    },
    en: {
      loot1: "loot_1.txt",
      loot2: "loot_2.txt",
      loot3: "loot_3.txt",
      loot4: "loot_4.txt",
      mural: "wall_message.txt",
      bomba: "bomb.txt",
      nota: "note",
      pedazos: "pieces",
      despojos: "carcass",
      orbe2: "orb2",
      orbe3: "orb3",
      pocion: "potion",
      tambor: "drum",
      mago: "dark-mage",
      fin: "end",
      armadura: "armour",
      robotWin: "spell",
      robotDead: "corpse",
      pinguinoFed: ".penguin_fed",
      sigPattern: "*was*here*",
    },
    fr: {
      loot1: "butin_1.txt",
      loot2: "butin_2.txt",
      loot3: "butin_3.txt",
      loot4: "butin_4.txt",
      mural: "message_mur.txt",
      bomba: "bombe.txt",
      nota: "note",
      pedazos: "morceaux",
      despojos: "depouilles",
      orbe2: "orbe2",
      orbe3: "orbe3",
      pocion: "potion",
      tambor: "tambour",
      mago: "mage-noir",
      fin: "fin",
      armadura: "armure",
      robotWin: "sort",
      robotDead: "cadavre",
      pinguinoFed: ".pingouin_nourri",
      sigPattern: "*tait*ici*",
    },
  },

  hardInventory: {
    es: { harapos: "harapos", pescado: "pescado", cristal: "cristal", armadura: "armadura" },
    en: { harapos: "rags", pescado: "fish", cristal: "crystal", armadura: "armour" },
    fr: { harapos: "haillons", pescado: "poisson", cristal: "cristal", armadura: "armure" },
  },
};

/** Resolved `<gameDir>/<entradaDir>` prefix metadata for a canonical or legacy layout. */
export interface EntradaPrefixEntry {
  readonly lang: SupportedLang;
  readonly gameDir: string;
  readonly entradaDir: string;
  readonly entradaPrefix: string;
}

/**
 * Returns the canonical game root, entrance directory, and combined `gameDir/entradaDir`
 * prefix for `lang` (defaulting to `"es"` when omitted or unrecognized).
 */
export function getGamePathsForLang(lang?: SupportedLang): {
  readonly gameDir: string;
  readonly entradaDir: string;
  readonly entradaPrefix: string;
} {
  const spec = GAME_MANIFEST.langs[lang ?? "es"] ?? GAME_MANIFEST.langs.es;
  return {
    gameDir: spec.gameDir,
    entradaDir: spec.entradaDir,
    entradaPrefix: `${spec.gameDir}/${spec.entradaDir}`,
  };
}

/**
 * Returns every recognized `gameDir/entradaDir` prefix (canonical and legacy)
 * in deterministic `SUPPORTED_LANGS` order for locale detection and tar/zip extraction.
 */
export function getAllEntradaPrefixes(): readonly EntradaPrefixEntry[] {
  const entries: EntradaPrefixEntry[] = [];
  for (const lang of SUPPORTED_LANGS) {
    const spec = GAME_MANIFEST.langs[lang];
    entries.push({
      lang,
      gameDir: spec.gameDir,
      entradaDir: spec.entradaDir,
      entradaPrefix: `${spec.gameDir}/${spec.entradaDir}`,
    });
    for (const legacy of spec.legacyPrefixes) {
      entries.push({
        lang,
        gameDir: legacy.gameDir,
        entradaDir: legacy.entradaDir,
        entradaPrefix: `${legacy.gameDir}/${legacy.entradaDir}`,
      });
    }
  }
  return entries;
}

/**
 * Returns the deduplicated list of game root directory names to clean up when
 * resetting or restoring a session. Excludes the legacy `"bashcrawl"` directory name.
 */
export function getAllGameDirNames(): readonly string[] {
  const seen = new Set<string>();
  const dirs: string[] = [];
  for (const lang of SUPPORTED_LANGS) {
    const spec = GAME_MANIFEST.langs[lang];
    if (!seen.has(spec.gameDir)) {
      seen.add(spec.gameDir);
      dirs.push(spec.gameDir);
    }
    for (const legacy of spec.legacyPrefixes) {
      if (legacy.gameDir !== "bashcrawl" && !seen.has(legacy.gameDir)) {
        seen.add(legacy.gameDir);
        dirs.push(legacy.gameDir);
      }
    }
  }
  return dirs;
}

/** Flattens a recursive `RoomSpec` tree into a pre-order list starting with `root`. */
export function flattenRoomSpecs(root: RoomSpec): readonly RoomSpec[] {
  const list: RoomSpec[] = [root];
  for (const child of root.children) {
    list.push(...flattenRoomSpecs(child));
  }
  return list;
}

/**
 * Looks up a room specification by canonical `roomId` within `difficulty`.
 *
 * @throws {Error} If no room matches `roomId` in `GAME_MANIFEST`.
 */
export function findRoomSpec(difficulty: GameDifficulty, roomId: string): RoomSpec {
  const match = flattenRoomSpecs(GAME_MANIFEST.rooms[difficulty]).find((room) => room.id === roomId);
  if (!match) {
    throw new Error(`Sala no encontrada en GAME_MANIFEST (${difficulty}): "${roomId}"`);
  }
  return match;
}

/** Returns the localized on-disk directory name for `roomId` in `difficulty`. */
export function getRoomDiskName(difficulty: GameDifficulty, roomId: string, lang: SupportedLang): string {
  return findRoomSpec(difficulty, roomId).diskName[lang];
}

/**
 * Computes the initial relative path of a room inside `game-src*` for the given locale,
 * prepending a leading dot to directories marked with `initialDotDir: true` (e.g. `.capilla`, `.secreto`).
 *
 * @throws {Error} If `roomId` does not exist in `GAME_MANIFEST` for `difficulty`.
 */
export function getRoomInitialRelPath(difficulty: GameDifficulty, roomId: string, lang: SupportedLang): string {
  if (!roomId) return "";
  const root = GAME_MANIFEST.rooms[difficulty];
  const segments: string[] = [];

  function walk(node: RoomSpec, acc: string[]): boolean {
    if (node.id === roomId) {
      segments.push(...acc);
      return true;
    }
    for (const child of node.children) {
      const rawName = child.diskName[lang];
      const diskSeg = child.initialDotDir && !rawName.startsWith(".") ? `.${rawName}` : rawName;
      if (walk(child, [...acc, diskSeg])) {
        return true;
      }
    }
    return false;
  }

  if (!walk(root, [])) {
    throw new Error(`Sala no encontrada en GAME_MANIFEST (${difficulty}): "${roomId}"`);
  }
  return segments.join("/");
}

/**
 * Builds a lookup table mapping localized room path segments (with any leading dot
 * stripped) to their canonical Spanish-based segment IDs for path normalization in `dungeonMap.ts`.
 */
export function buildSegmentToCanonicalMap(): Readonly<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const difficulty of ["easy", "hard"] as const) {
    for (const room of flattenRoomSpecs(GAME_MANIFEST.rooms[difficulty])) {
      if (!room.id) continue;
      const canonicalSeg = room.id.split("/").at(-1)!;
      for (const lang of SUPPORTED_LANGS) {
        const bare = room.diskName[lang].replace(/^\./, "");
        if (bare !== canonicalSeg) {
          map[bare] = canonicalSeg;
        }
      }
    }
  }
  return map;
}

/**
 * Builds a per-locale map from canonical room ID to the label displayed on the dungeon map,
 * preferring `displayName` over `diskName` when defined.
 */
export function buildLocalizedRoomNamesMap(): Readonly<Record<SupportedLang, Readonly<Record<string, string>>>> {
  const result: Record<SupportedLang, Record<string, string>> = { es: {}, en: {}, fr: {} };
  for (const difficulty of ["easy", "hard"] as const) {
    for (const room of flattenRoomSpecs(GAME_MANIFEST.rooms[difficulty])) {
      for (const lang of SUPPORTED_LANGS) {
        result[lang][room.id] = room.displayName?.[lang] ?? room.diskName[lang];
      }
    }
  }
  return result;
}
