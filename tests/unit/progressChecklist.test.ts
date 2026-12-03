import { describe, expect, test } from "bun:test";
import { buildChecklist, CHECKLIST_ORDER } from "../../web/src/domain/progressChecklist";
import type { ProgressSnapshot } from "../../web/src/domain/types";

function makeEmptySnapshot(): ProgressSnapshot {
  return {
    loot: {
      loot_1: { inEntrada: false, inOrigin: true },
      loot_2: { inEntrada: false, inOrigin: true },
      loot_3: { inEntrada: false, inOrigin: true },
      loot_4: { inEntrada: false, inOrigin: true },
    },
    mural: { inEntrada: false, inOrigin: true },
    bombsRemaining: ["sotano/bomba.txt"],
    signatures: [],
    milestones: {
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
      robotEnsamblado: false,
      robotDerrotado: false,
      robotMataAlumno: false,
    },
  };
}

describe("progressChecklist", () => {
  test("devuelve los 18 hitos pendientes al inicio de partida", () => {
    const list = buildChecklist(makeEmptySnapshot());
    expect(list.map((i) => i.id)).toEqual([...CHECKLIST_ORDER]);
    expect(list.length).toBe(18);
    expect(list.every((i) => !i.done)).toBe(true);
  });

  test("evalúa botines (mv), mural (cp), bombas, firma y hitos compuestos", () => {
    const snap = makeEmptySnapshot();
    const list = buildChecklist({
      ...snap,
      loot: {
        ...snap.loot,
        loot_1: { inEntrada: true, inOrigin: false }, // mv correcto
        loot_2: { inEntrada: true, inOrigin: true }, // cp en vez de mv -> pendiente
      },
      mural: { inEntrada: true, inOrigin: true }, // cp correcto
      bombsRemaining: [],
      signatures: [{ path: "sotano/Armando Bronca estuvo aquí", content: "Hola" }],
      milestones: {
        ...snap.milestones,
        capillaVisible: true,
        orbe2Creado: true,
        orbe3Creado: false, // incompleto
        magoOscuro: true,
        fosoFin: true,
      },
    });

    const byId = Object.fromEntries(list.map((i) => [i.id, i.done]));
    expect(byId.loot_armeria).toBe(true);
    expect(byId.loot_aviario).toBe(false);
    expect(byId.mural).toBe(true);
    expect(byId.bombas).toBe(true);
    expect(byId.firma).toBe(true);
    expect(byId.capilla).toBe(true);
    expect(byId.orbes).toBe(false);
    expect(byId.foso).toBe(true);
  });

  test("marca el hito del robot como hecho si se ensambló, si se le derrotó o si abatió al alumno", () => {
    const base = makeEmptySnapshot();

    const byAssembled = buildChecklist({
      ...base,
      milestones: { ...base.milestones, robotEnsamblado: true },
    });
    expect(byAssembled.find((i) => i.id === "robot")?.done).toBe(true);

    const byDefeated = buildChecklist({
      ...base,
      milestones: { ...base.milestones, robotEnsamblado: false, robotDerrotado: true },
    });
    expect(byDefeated.find((i) => i.id === "robot")?.done).toBe(true);

    const byStudentKilled = buildChecklist({
      ...base,
      milestones: { ...base.milestones, robotEnsamblado: false, robotMataAlumno: true },
    });
    expect(byStudentKilled.find((i) => i.id === "robot")?.done).toBe(true);
  });
});
