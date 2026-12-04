import type { SupportedLang } from "../i18n/placeholderNames";
import type { GameDifficulty } from "./types";

export interface DungeonRoomDef {
  readonly id: string;
  readonly name: string;
  readonly hidden: boolean;
  readonly children: readonly DungeonRoomDef[];
}

export interface VisibleMapNode {
  readonly id: string;
  readonly name: string;
  readonly pathFromEntrada: string;
  readonly isCurrent: boolean;
  readonly isVisited: boolean;
  readonly wasHidden: boolean;
  readonly children: readonly VisibleMapNode[];
}

const SEGMENT_TO_CANONICAL: Readonly<Record<string, string>> = {
  // Modo fácil EN/FR -> canónico
  corridor: "pasillo",
  couloir: "pasillo",
  empty_room: "sala_vacia",
  salle_vide: "sala_vacia",
  gallery: "galeria",
  galerie: "galeria",
  secret: "secreto",
  // Modo difícil EN/FR -> canónico
  cellar: "sotano",
  cave: "sotano",
  armoury: "armeria",
  armurerie: "armeria",
  chamber: "camara",
  chambre: "camara",
  chapel: "capilla",
  chapelle: "capilla",
  courtyard: "patio",
  cour: "patio",
  aviary: "aviario",
  voliere: "aviario",
  hall: "salon",
  library: "biblioteca",
  bibliotheque: "biblioteca",
  vault: "boveda",
  voute: "boveda",
  stronghold: "fortaleza",
  forteresse: "fortaleza",
  nursery: "vivero",
  serre: "vivero",
  lab: "laboratorio",
  laboratoire: "laboratorio",
  rift: "grieta",
  faille: "grieta",
  arene: "arena",
  pit: "foso",
  fosse: "foso",
  spire: "aguja",
  fleche: "aguja",
  mezzanine: "entresuelo",
  lift: "ascensor",
  ascenseur: "ascensor",
  satellite: "satelite",
};

const LOCALIZED_NAMES: Readonly<Record<SupportedLang, Readonly<Record<string, string>>>> = {
  es: {
    "": "entrada",
    pasillo: "pasillo",
    "pasillo/sala_vacia": "sala_vacia",
    galeria: "galeria",
    secreto: ".secreto / secreto",
    sotano: "sotano",
    "sotano/armeria": "armeria",
    "sotano/armeria/camara": "camara",
    capilla: "capilla",
    "capilla/patio": "patio",
    "capilla/patio/aviario": "aviario",
    "capilla/patio/aviario/salon": "salon",
    "capilla/patio/aviario/salon/biblioteca": "biblioteca",
    boveda: "boveda",
    "boveda/fortaleza": "fortaleza",
    "boveda/fortaleza/vivero": "vivero",
    "boveda/fortaleza/vivero/laboratorio": "laboratorio",
    grieta: ".grieta",
    "grieta/arena": "arena",
    "grieta/arena/foso": "foso",
    "grieta/aguja": "aguja",
    "grieta/aguja/entresuelo": "entresuelo",
    "grieta/aguja/entresuelo/ascensor": ".ascensor",
    "grieta/aguja/entresuelo/ascensor/satelite": ".satelite",
  },
  en: {
    "": "entrance",
    pasillo: "corridor",
    "pasillo/sala_vacia": "empty_room",
    galeria: "gallery",
    secreto: ".secret / secret",
    sotano: "cellar",
    "sotano/armeria": "armoury",
    "sotano/armeria/camara": "chamber",
    capilla: "chapel",
    "capilla/patio": "courtyard",
    "capilla/patio/aviario": "aviary",
    "capilla/patio/aviario/salon": "hall",
    "capilla/patio/aviario/salon/biblioteca": "library",
    boveda: "vault",
    "boveda/fortaleza": "stronghold",
    "boveda/fortaleza/vivero": "nursery",
    "boveda/fortaleza/vivero/laboratorio": "lab",
    grieta: ".rift",
    "grieta/arena": "arena",
    "grieta/arena/foso": "pit",
    "grieta/aguja": "spire",
    "grieta/aguja/entresuelo": "mezzanine",
    "grieta/aguja/entresuelo/ascensor": ".lift",
    "grieta/aguja/entresuelo/ascensor/satelite": ".satellite",
  },
  fr: {
    "": "entree",
    pasillo: "couloir",
    "pasillo/sala_vacia": "salle_vide",
    galeria: "galerie",
    secreto: ".secret / secret",
    sotano: "cave",
    "sotano/armeria": "armurerie",
    "sotano/armeria/camara": "chambre",
    capilla: "chapelle",
    "capilla/patio": "cour",
    "capilla/patio/aviario": "voliere",
    "capilla/patio/aviario/salon": "salon",
    "capilla/patio/aviario/salon/biblioteca": "bibliotheque",
    boveda: "voute",
    "boveda/fortaleza": "forteresse",
    "boveda/fortaleza/vivero": "serre",
    "boveda/fortaleza/vivero/laboratorio": "laboratoire",
    grieta: ".faille",
    "grieta/arena": "arene",
    "grieta/arena/foso": "fosse",
    "grieta/aguja": "fleche",
    "grieta/aguja/entresuelo": "mezzanine",
    "grieta/aguja/entresuelo/ascensor": ".ascenseur",
    "grieta/aguja/entresuelo/ascensor/satelite": ".satellite",
  },
};

const EASY_MAP_ROOT: DungeonRoomDef = {
  id: "",
  name: "entrada",
  hidden: false,
  children: [
    {
      id: "pasillo",
      name: "pasillo",
      hidden: false,
      children: [
        {
          id: "pasillo/sala_vacia",
          name: "sala_vacia",
          hidden: false,
          children: [],
        },
      ],
    },
    {
      id: "galeria",
      name: "galeria",
      hidden: false,
      children: [],
    },
    {
      id: "secreto",
      name: ".secreto / secreto",
      hidden: true,
      children: [],
    },
  ],
};

const HARD_MAP_ROOT: DungeonRoomDef = {
  id: "",
  name: "entrada",
  hidden: false,
  children: [
    {
      id: "sotano",
      name: "sotano",
      hidden: false,
      children: [
        {
          id: "sotano/armeria",
          name: "armeria",
          hidden: false,
          children: [
            {
              id: "sotano/armeria/camara",
              name: "camara",
              hidden: false,
              children: [],
            },
          ],
        },
      ],
    },
    {
      id: "capilla",
      name: "capilla",
      hidden: true,
      children: [
        {
          id: "capilla/patio",
          name: "patio",
          hidden: false,
          children: [
            {
              id: "capilla/patio/aviario",
              name: "aviario",
              hidden: false,
              children: [
                {
                  id: "capilla/patio/aviario/salon",
                  name: "salon",
                  hidden: false,
                  children: [
                    {
                      id: "capilla/patio/aviario/salon/biblioteca",
                      name: "biblioteca",
                      hidden: false,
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
      name: "boveda",
      hidden: true,
      children: [
        {
          id: "boveda/fortaleza",
          name: "fortaleza",
          hidden: false,
          children: [
            {
              id: "boveda/fortaleza/vivero",
              name: "vivero",
              hidden: false,
              children: [
                {
                  id: "boveda/fortaleza/vivero/laboratorio",
                  name: "laboratorio",
                  hidden: false,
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
      name: ".grieta",
      hidden: true,
      children: [
        {
          id: "grieta/arena",
          name: "arena",
          hidden: false,
          children: [
            {
              id: "grieta/arena/foso",
              name: "foso",
              hidden: false,
              children: [],
            },
          ],
        },
        {
          id: "grieta/aguja",
          name: "aguja",
          hidden: false,
          children: [
            {
              id: "grieta/aguja/entresuelo",
              name: "entresuelo",
              hidden: false,
              children: [
                {
                  id: "grieta/aguja/entresuelo/ascensor",
                  name: ".ascensor",
                  hidden: true,
                  children: [
                    {
                      id: "grieta/aguja/entresuelo/ascensor/satelite",
                      name: ".satelite",
                      hidden: true,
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
};

/**
 * Normaliza una ruta relativa a `entrada/` (en ES, EN o FR) a su ID canónico,
 * quitando barras sobrantes y puntos líderes.
 */
export function normalizeRoomPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed || trimmed === ".") return "";
  return trimmed
    .split("/")
    .filter((seg) => seg.length > 0 && seg !== ".")
    .map((seg) => {
      const bare = seg.startsWith(".") ? seg.slice(1) : seg;
      return SEGMENT_TO_CANONICAL[bare] ?? bare;
    })
    .join("/");
}

function collectAncestors(normalizedId: string, target: Set<string>): void {
  target.add("");
  if (!normalizedId) return;
  const parts = normalizedId.split("/");
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    target.add(acc);
  }
}

/**
 * Construye el árbol visible del mapa de la mazmorra localizado al idioma del juego.
 * Las habitaciones ocultas (`hidden: true`) NO se muestran hasta que el alumno
 * haya entrado en ellas (o en alguna subhabitación suya).
 */
export function buildVisibleMapTree(
  difficulty: GameDifficulty,
  currentRoomRaw: string = "",
  visitedRoomsRaw: readonly string[] = [""],
  lang: SupportedLang = "es",
): VisibleMapNode {
  const rootDef = difficulty === "easy" ? EASY_MAP_ROOT : HARD_MAP_ROOT;
  const namesDict = LOCALIZED_NAMES[lang] ?? LOCALIZED_NAMES.es;
  const currentId = normalizeRoomPath(currentRoomRaw);
  const visitedSet = new Set<string>([""]);
  const discoveredBranches = new Set<string>([""]);

  for (const raw of visitedRoomsRaw) {
    const norm = normalizeRoomPath(raw);
    visitedSet.add(norm);
    collectAncestors(norm, discoveredBranches);
  }
  visitedSet.add(currentId);
  collectAncestors(currentId, discoveredBranches);

  const buildNode = (def: DungeonRoomDef, parentPath: string): VisibleMapNode | null => {
    if (def.hidden && !discoveredBranches.has(def.id)) {
      return null;
    }
    const localizedName = namesDict[def.id] ?? def.name;
    const segName = localizedName.includes(" / ") ? localizedName.split(" / ")[1]! : localizedName;
    const pathFromEntrada = def.id === "" ? localizedName : parentPath ? `${parentPath}/${segName}` : segName;
    const children = def.children
      .map((child) => buildNode(child, def.id === "" ? "" : pathFromEntrada))
      .filter((child): child is VisibleMapNode => child !== null);

    return {
      id: def.id,
      name: localizedName,
      pathFromEntrada,
      isCurrent: def.id === currentId,
      isVisited: visitedSet.has(def.id),
      wasHidden: def.hidden,
      children,
    };
  };

  return buildNode(rootDef, "")!;
}
