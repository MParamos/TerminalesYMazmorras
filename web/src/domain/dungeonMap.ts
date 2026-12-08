import {
  GAME_MANIFEST,
  buildLocalizedRoomNamesMap,
  buildSegmentToCanonicalMap,
  type RoomSpec,
} from "../../../shared/gameManifest";
import type { GameDifficulty, SupportedLang } from "./types";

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

const SEGMENT_TO_CANONICAL: Readonly<Record<string, string>> = buildSegmentToCanonicalMap();
const LOCALIZED_NAMES: Readonly<Record<SupportedLang, Readonly<Record<string, string>>>> =
  buildLocalizedRoomNamesMap();

function toRoomDef(spec: RoomSpec): DungeonRoomDef {
  return {
    id: spec.id,
    name: spec.displayName?.es ?? spec.diskName.es,
    hidden: spec.hidden,
    children: spec.children.map(toRoomDef),
  };
}

const EASY_MAP_ROOT: DungeonRoomDef = toRoomDef(GAME_MANIFEST.rooms.easy);
const HARD_MAP_ROOT: DungeonRoomDef = toRoomDef(GAME_MANIFEST.rooms.hard);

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
