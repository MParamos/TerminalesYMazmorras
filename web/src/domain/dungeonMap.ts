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
 * Normaliza una ruta relativa a `entrada/` quitando barras sobrantes y puntos líderes
 * (`.capilla/patio` -> `capilla/patio`, `.grieta/arena` -> `grieta/arena`, `.` -> `""`).
 */
export function normalizeRoomPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed || trimmed === ".") return "";
  return trimmed
    .split("/")
    .filter((seg) => seg.length > 0 && seg !== ".")
    .map((seg) => (seg.startsWith(".") ? seg.slice(1) : seg))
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
 * Construye el árbol visible del mapa de la mazmorra.
 * Las habitaciones ocultas (`hidden: true`) NO se muestran hasta que el alumno
 * haya entrado en ellas (o en alguna subhabitación suya).
 */
export function buildVisibleMapTree(
  difficulty: GameDifficulty,
  currentRoomRaw: string = "",
  visitedRoomsRaw: readonly string[] = [""],
): VisibleMapNode {
  const rootDef = difficulty === "easy" ? EASY_MAP_ROOT : HARD_MAP_ROOT;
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
    const segName = def.name.includes(" / ") ? def.name.split(" / ")[1]! : def.name;
    const pathFromEntrada = def.id === "" ? "entrada" : parentPath ? `${parentPath}/${segName}` : segName;
    const children = def.children
      .map((child) => buildNode(child, def.id === "" ? "" : pathFromEntrada))
      .filter((child): child is VisibleMapNode => child !== null);

    return {
      id: def.id,
      name: def.name,
      pathFromEntrada,
      isCurrent: def.id === currentId,
      isVisited: visitedSet.has(def.id),
      wasHidden: def.hidden,
      children,
    };
  };

  return buildNode(rootDef, "")!;
}
