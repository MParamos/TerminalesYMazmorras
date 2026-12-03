import type { EasyMilestoneStatus, GameDifficulty, ProgressSnapshot } from "./types";

export type HardChecklistItemId =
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
  | "portal_camara"
  | "portal_grieta"
  | "robot";

export type EasyChecklistItemId =
  | "easy_trampa"
  | "easy_refugio"
  | "easy_sala_vacia"
  | "easy_cofre"
  | "easy_cuadro"
  | "easy_llave"
  | "easy_secreto"
  | "easy_clave"
  | "easy_firma"
  | "easy_guardian";

export type ChecklistItemId = HardChecklistItemId | EasyChecklistItemId;

export interface ChecklistItem {
  readonly id: ChecklistItemId;
  readonly done: boolean;
}

/** Orden narrativo de los 20 hitos del Modo Difícil. */
export const CHECKLIST_ORDER: readonly HardChecklistItemId[] = [
  "loot_armeria",
  "mural",
  "bombas",
  "firma",
  "capilla",
  "estatua",
  "portal_camara",
  "monstruo",
  "loot_aviario",
  "boveda",
  "orbes",
  "pocion",
  "loot_fortaleza",
  "nota",
  "portal_grieta",
  "armadura",
  "tambor",
  "foso",
  "loot_aguja",
  "robot",
];

/** Orden narrativo de los 10 hitos del Modo Fácil. */
export const EASY_CHECKLIST_ORDER: readonly EasyChecklistItemId[] = [
  "easy_trampa",
  "easy_refugio",
  "easy_sala_vacia",
  "easy_cofre",
  "easy_cuadro",
  "easy_llave",
  "easy_secreto",
  "easy_clave",
  "easy_firma",
  "easy_guardian",
];

const EMPTY_EASY_MILESTONES: EasyMilestoneStatus = {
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

/** Un botín cuenta como hecho solo si está en entrada/ y ya no queda en su origen (mv, no cp). */
function lootMoved(status: { readonly inEntrada: boolean; readonly inOrigin: boolean }): boolean {
  return status.inEntrada && !status.inOrigin;
}

export function buildEmptyChecklist(difficulty: GameDifficulty = "hard"): ChecklistItem[] {
  if (difficulty === "easy") {
    return EASY_CHECKLIST_ORDER.map((id) => ({ id, done: false }));
  }
  return CHECKLIST_ORDER.map((id) => ({ id, done: false }));
}

/**
 * Traduce el estado de la mazmorra a la lista de hitos según el modo activo:
 * - Modo fácil: 10 hitos básicos (rm, mkdir, rmdir, ./, cp, mv, ls -a, cat + crear ficheros).
 * - Modo difícil: 20 hitos completos de Bashcrawl-ES (el robot cuenta si se ensambló, se derrotó o abatió al alumno).
 */
export function buildChecklist(progress: ProgressSnapshot): ChecklistItem[] {
  if (progress.difficulty === "easy") {
    const e = progress.easyMilestones ?? EMPTY_EASY_MILESTONES;
    const doneById: Record<EasyChecklistItemId, boolean> = {
      easy_trampa: e.trampaEliminada,
      easy_refugio: e.refugioCreado,
      easy_sala_vacia: e.salaVaciaEliminada,
      easy_cofre: e.cofreAbierto,
      easy_cuadro: e.cuadroCopiado,
      easy_llave: e.llaveMovida,
      easy_secreto: e.secretoVisible,
      easy_clave: e.claveCreada,
      easy_firma: e.firmaCreada || progress.signatures.length > 0,
      easy_guardian: e.guardianCompletado,
    };
    return EASY_CHECKLIST_ORDER.map((id) => ({ id, done: doneById[id] }));
  }

  const m = progress.milestones;
  const doneById: Record<HardChecklistItemId, boolean> = {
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
    portal_camara: m.portalCamara,
    portal_grieta: m.portalGrieta,
    robot: m.robotEnsamblado || m.robotDerrotado || m.robotMataAlumno,
  };
  return CHECKLIST_ORDER.map((id) => ({ id, done: doneById[id] }));
}
