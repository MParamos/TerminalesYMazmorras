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
    // .boveda y .ascensor/.satelite siguen ocultos porque nunca se ha entrado en ellos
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
});
