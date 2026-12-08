/**
 * Ordered milestone checklist projection from a raw `ProgressSnapshot`.
 *
 * Maps low-level audit flags into the canonical narrative sequence displayed
 * in the live progress HUD and the teacher grading panel (10 items in Easy mode,
 * 25 items in Hard mode).
 */

import type { EasyMilestoneStatus, GameDifficulty, ProgressSnapshot } from "./types";

/** Identifier for each of the 25 Hard-mode milestones. */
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

/** Identifier for each of the 10 Easy-mode milestones. */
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

/** Union of all Easy- and Hard-mode checklist item identifiers. */
export type ChecklistItemId = HardChecklistItemId | EasyChecklistItemId;

/** Single evaluated milestone entry for UI rendering and completion checks. */
export interface ChecklistItem {
  readonly id: ChecklistItemId;
  readonly done: boolean;
}

/** Narrative ordering of the 25 Hard-mode milestones. */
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

/** Narrative ordering of the 10 Easy-mode milestones. */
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

/** A loot item counts as completed only if it was moved (`mv`, not `cp`): present in `entrada/` and absent from origin. */
function lootMoved(status: { readonly inEntrada: boolean; readonly inOrigin: boolean }): boolean {
  return status.inEntrada && !status.inOrigin;
}

/** Creates an initial all-pending checklist for `difficulty` before the first VM status snapshot arrives. */
export function buildEmptyChecklist(difficulty: GameDifficulty = "hard"): ChecklistItem[] {
  if (difficulty === "easy") {
    return EASY_CHECKLIST_ORDER.map((id) => ({ id, done: false }));
  }
  return CHECKLIST_ORDER.map((id) => ({ id, done: false }));
}

/**
 * Projects a dungeon `ProgressSnapshot` into the ordered milestone checklist for the active mode:
 * - Easy mode: 10 introductory milestones (`rm`, `mkdir`, `rmdir`, `./`, `cp`, `mv`, `ls -a`, `cat` + file creation).
 * - Hard mode: 25 full Bashcrawl milestones (per-room signatures, live `$I` inventory checks, portals, and robot encounter).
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

/** Returns `true` when `items` is non-empty and every milestone has `done === true`. */
export function isChecklistComplete(items: readonly ChecklistItem[]): boolean {
  return items.length > 0 && items.every((item) => item.done);
}
