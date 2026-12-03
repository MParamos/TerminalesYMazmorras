import type { ProgressSnapshot } from "./types";

export type ChecklistItemId =
  | "loot_armeria"
  | "loot_aviario"
  | "loot_fortaleza"
  | "loot_aguja"
  | "mural"
  | "bombas"
  | "firma"
  | "capilla"
  | "boveda"
  | "nota"
  | "estatua"
  | "monstruo"
  | "orbes"
  | "pocion"
  | "tambor"
  | "foso"
  | "armadura"
  | "robot";

export interface ChecklistItem {
  readonly id: ChecklistItemId;
  readonly done: boolean;
}

/** Orden narrativo de los hitos tal como se muestran al alumno. */
export const CHECKLIST_ORDER: readonly ChecklistItemId[] = [
  "loot_armeria",
  "mural",
  "bombas",
  "firma",
  "capilla",
  "estatua",
  "monstruo",
  "loot_aviario",
  "boveda",
  "orbes",
  "pocion",
  "loot_fortaleza",
  "nota",
  "armadura",
  "tambor",
  "foso",
  "loot_aguja",
  "robot",
];

/** Un botín cuenta como hecho solo si está en entrada/ y ya no queda en su origen (mv, no cp). */
function lootMoved(status: { readonly inEntrada: boolean; readonly inOrigin: boolean }): boolean {
  return status.inEntrada && !status.inOrigin;
}

/**
 * Traduce el estado de la mazmorra a la lista de hitos. El robot se considera
 * superado si se ensambló, si se le derrotó o si abatió al alumno
 * (el combate desmonta el robot, por lo que `robotEnsamblado` no basta).
 */
export function buildChecklist(progress: ProgressSnapshot): ChecklistItem[] {
  const m = progress.milestones;
  const doneById: Record<ChecklistItemId, boolean> = {
    loot_armeria: lootMoved(progress.loot.loot_1),
    loot_aviario: lootMoved(progress.loot.loot_2),
    loot_fortaleza: lootMoved(progress.loot.loot_3),
    loot_aguja: lootMoved(progress.loot.loot_4),
    mural: progress.mural.inEntrada && progress.mural.inOrigin,
    bombas: progress.bombsRemaining.length === 0,
    firma: progress.signatures.length > 0,
    capilla: m.capillaVisible,
    boveda: m.bovedaVisible,
    nota: m.notaVisible,
    estatua: m.estatuaDestruida,
    monstruo: m.monstruoDerrotado,
    orbes: m.orbe2Creado && m.orbe3Creado,
    pocion: m.pocionCopiada,
    tambor: m.tamborEliminado,
    foso: m.magoOscuro && m.fosoFin,
    armadura: m.armaduraCreada,
    robot: m.robotEnsamblado || m.robotDerrotado || m.robotMataAlumno,
  };
  return CHECKLIST_ORDER.map((id) => ({ id, done: doneById[id] }));
}
