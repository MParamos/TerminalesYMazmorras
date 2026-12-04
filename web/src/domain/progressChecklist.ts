import type { EasyMilestoneStatus, GameDifficulty, ProgressSnapshot } from "./types";

export type HardChecklistItemId =
  | "loot_armeria"
  | "loot_aviario"
  | "loot_fortaleza"
  | "loot_aguja"
  | "mural"
  | "bombas"
  | "firma_biblioteca"
  | "firma_laboratorio"
  | "firma_foso"
  | "capilla"
  | "boveda"
  | "nota"
  | "estatua"
  | "harapos"
  | "pinguino"
  | "monstruo"
  | "vidrio"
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

/** Orden narrativo de los 25 hitos del Modo Difícil. */
export const CHECKLIST_ORDER: readonly HardChecklistItemId[] = [
  "loot_armeria",
  "mural",
  "bombas",
  "capilla",
  "estatua",
  "portal_camara",
  "harapos",
  "pinguino",
  "monstruo",
  "loot_aviario",
  "firma_biblioteca",
  "boveda",
  "vidrio",
  "orbes",
  "pocion",
  "loot_fortaleza",
  "firma_laboratorio",
  "nota",
  "portal_grieta",
  "armadura",
  "tambor",
  "foso",
  "firma_foso",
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
 * - Modo difícil: 25 hitos completos de Bashcrawl-ES (con firmas separadas por sala, inventario en vivo y robot).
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
    firma_biblioteca: m.firmaBiblioteca,
    firma_laboratorio: m.firmaLaboratorio,
    firma_foso: m.firmaFoso,
    capilla: m.capillaVisible,
    boveda: m.bovedaVisible,
    nota: m.notaVisible,
    estatua: m.estatuaDestruida,
    harapos: m.haraposRecogidos,
    pinguino: m.pinguinoAlimentado,
    monstruo: m.monstruoDerrotado,
    vidrio: m.vidrioBendecido,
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

export function isChecklistComplete(items: readonly ChecklistItem[]): boolean {
  return items.length > 0 && items.every((item) => item.done);
}
