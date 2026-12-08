/**
 * Unit tests for `web/src/domain/progressChecklist.ts`.
 *
 * Verifies checklist ordering and milestone evaluation for both hard mode (25 items:
 * `mv` loot, `cp` mural, bombs, per-room signatures, inventory, and robot outcomes)
 * and easy mode (10 items).
 */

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
    },
  };
}

describe("progressChecklist", () => {
  test("devuelve los 25 hitos pendientes al inicio de partida", () => {
    const list = buildChecklist(makeEmptySnapshot());
    expect(list.map((i) => i.id)).toEqual([...CHECKLIST_ORDER]);
    expect(list.length).toBe(25);
    expect(list.every((i) => !i.done)).toBe(true);
  });

  test("evalúa botines (mv), mural (cp), bombas, firmas por sala e hitos de inventario", () => {
    const snap = makeEmptySnapshot();
    const list = buildChecklist({
      ...snap,
      loot: {
        ...snap.loot,
        loot_1: { inEntrada: true, inOrigin: false }, // valid mv
        loot_2: { inEntrada: true, inOrigin: true }, // cp instead of mv -> still pending
      },
      mural: { inEntrada: true, inOrigin: true }, // valid cp
      bombsRemaining: [],
      signatures: [{ path: "capilla/patio/aviario/salon/biblioteca/Armando Bronca estuvo aquí", content: "Hola" }],
      milestones: {
        ...snap.milestones,
        capillaVisible: true,
        orbe2Creado: true,
        orbe3Creado: false, // incomplete
        magoOscuro: true,
        fosoFin: true,
        firmaBiblioteca: true,
        firmaLaboratorio: false,
        firmaFoso: true,
        haraposRecogidos: true,
        pinguinoAlimentado: true,
        vidrioBendecido: true,
      },
    });

    const byId = Object.fromEntries(list.map((i) => [i.id, i.done]));
    expect(byId.loot_armeria).toBe(true);
    expect(byId.loot_aviario).toBe(false);
    expect(byId.mural).toBe(true);
    expect(byId.bombas).toBe(true);
    expect(byId.firma_biblioteca).toBe(true);
    expect(byId.firma_laboratorio).toBe(false);
    expect(byId.firma_foso).toBe(true);
    expect(byId.harapos).toBe(true);
    expect(byId.pinguino).toBe(true);
    expect(byId.vidrio).toBe(true);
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

  test("en Modo Fácil devuelve exactamente 10 hitos y evalúa cada uno correctamente", () => {
    const base = makeEmptySnapshot();
    const list = buildChecklist({
      ...base,
      difficulty: "easy",
      easyMilestones: {
        trampaEliminada: true,
        refugioCreado: true,
        salaVaciaEliminada: false,
        cofreAbierto: true,
        cuadroCopiado: true,
        llaveMovida: false,
        secretoVisible: true,
        claveCreada: true,
        firmaCreada: false,
        guardianCompletado: true,
      },
      signatures: [{ path: "secreto/firma.txt", content: "Helen Chufe" }],
    });

    expect(list.length).toBe(10);
    const byId = Object.fromEntries(list.map((i) => [i.id, i.done]));
    expect(byId.easy_trampa).toBe(true);
    expect(byId.easy_refugio).toBe(true);
    expect(byId.easy_sala_vacia).toBe(false);
    expect(byId.easy_cofre).toBe(true);
    expect(byId.easy_cuadro).toBe(true);
    expect(byId.easy_llave).toBe(false);
    expect(byId.easy_secreto).toBe(true);
    expect(byId.easy_clave).toBe(true);
    expect(byId.easy_firma).toBe(true);
    expect(byId.easy_guardian).toBe(true);
  });
});
