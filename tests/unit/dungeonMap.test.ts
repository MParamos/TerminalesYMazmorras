/**
 * Unit tests for `web/src/domain/dungeonMap.ts`.
 *
 * Covers room path normalization across hidden dot-directories and localized ES/EN/FR
 * directory names, plus progressive visibility of secret branches in easy and hard modes.
 */

import { describe, expect, test } from "bun:test";
import { buildVisibleMapTree, normalizeRoomPath, type VisibleMapNode } from "../../web/src/domain/dungeonMap";

function collectIds(node: VisibleMapNode): string[] {
  return [node.id, ...node.children.flatMap(collectIds)];
}

describe("dungeonMap: mapa de habitaciones con descubrimiento progresivo", () => {
  test("normalizeRoomPath elimina barras sobrantes y puntos iniciales de carpetas ocultas", () => {
    expect(normalizeRoomPath("")).toBe("");
    expect(normalizeRoomPath(".")).toBe("");
    expect(normalizeRoomPath("/sotano/armeria/")).toBe("sotano/armeria");
    expect(normalizeRoomPath(".capilla/patio/aviario")).toBe("capilla/patio/aviario");
    expect(normalizeRoomPath(".grieta/aguja/entresuelo/.ascensor/.satelite")).toBe(
      "grieta/aguja/entresuelo/ascensor/satelite",
    );
  });

  test("en Modo Difícil oculta capilla, boveda y .grieta mientras no se haya entrado en ellas", () => {
    const tree = buildVisibleMapTree("hard", "sotano", ["", "sotano"]);
    const ids = collectIds(tree);
    expect(ids).toEqual(["", "sotano", "sotano/armeria", "sotano/armeria/camara"]);
    expect(ids).not.toContain("capilla");
    expect(ids).not.toContain("boveda");
    expect(ids).not.toContain("grieta");

    const sotano = tree.children.find((c) => c.id === "sotano");
    expect(sotano?.isCurrent).toBe(true);
    expect(sotano?.isVisited).toBe(true);
  });

  test("en Modo Difícil muestra una rama oculta solo cuando el usuario ha entrado en ella", () => {
    const tree = buildVisibleMapTree("hard", ".grieta/aguja/entresuelo", [
      "",
      "sotano",
      ".capilla/patio/aviario/salon",
      ".grieta/aguja/entresuelo",
    ]);
    const ids = collectIds(tree);
    expect(ids).toContain("capilla");
    expect(ids).toContain("capilla/patio/aviario/salon/biblioteca");
    expect(ids).toContain("grieta");
    expect(ids).toContain("grieta/aguja/entresuelo");
    // .boveda and .ascensor/.satelite remain hidden because they have never been entered
    expect(ids).not.toContain("boveda");
    expect(ids).not.toContain("grieta/aguja/entresuelo/ascensor");
    expect(ids).not.toContain("grieta/aguja/entresuelo/ascensor/satelite");
  });

  test("en Modo Fácil oculta .secreto hasta que el usuario entra en él", () => {
    const initial = buildVisibleMapTree("easy", "", [""]);
    expect(collectIds(initial)).not.toContain("secreto");

    const discovered = buildVisibleMapTree("easy", "secreto", ["", "secreto"]);
    expect(collectIds(discovered)).toContain("secreto");
    const secretNode = discovered.children.find((c) => c.id === "secreto");
    expect(secretNode?.isCurrent).toBe(true);
    expect(secretNode?.wasHidden).toBe(true);
  });

  test("localiza nombres de carpetas en inglés (en) y francés (fr) y normaliza rutas localizadas", () => {
    expect(normalizeRoomPath("cellar/armoury/chamber")).toBe("sotano/armeria/camara");
    expect(normalizeRoomPath(".faille/fleche/mezzanine/.ascenseur/.satellite")).toBe(
      "grieta/aguja/entresuelo/ascensor/satelite",
    );

    const enTree = buildVisibleMapTree("hard", "cellar", ["", "cellar"], "en");
    expect(enTree.name).toBe("entrance");
    expect(enTree.children[0]?.name).toBe("cellar");
    expect(enTree.children[0]?.isCurrent).toBe(true);
    expect(collectIds(enTree)).not.toContain("grieta");

    const frEasy = buildVisibleMapTree("easy", "couloir", ["", "couloir"], "fr");
    expect(frEasy.name).toBe("entree");
    expect(frEasy.children[0]?.name).toBe("couloir");
    expect(frEasy.children[0]?.isCurrent).toBe(true);
  });
});
