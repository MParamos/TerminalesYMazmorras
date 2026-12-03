import type { TranslationKey } from "../i18n/translations";

export type LoadingFlowMode = "new" | "resume" | "reset";

export type LoadingMilestoneId =
  | "init"
  | "downloading"
  | "decompressing"
  | "booting"
  | "connecting"
  | "user"
  | "transferring"
  | "starting_restored"
  | "ready";

export interface LoadingMilestoneSpec {
  readonly id: LoadingMilestoneId;
  readonly percent: number;
  readonly detailKey: TranslationKey;
}

export interface LoadingFlowSpec {
  readonly titleKey: TranslationKey;
  readonly milestones: readonly LoadingMilestoneSpec[];
}

export const LOADING_FLOWS: Readonly<Record<LoadingFlowMode, LoadingFlowSpec>> = {
  new: {
    titleKey: "loading_title_new",
    milestones: [
      { id: "downloading", percent: 15, detailKey: "loading_step_downloading" },
      { id: "decompressing", percent: 35, detailKey: "loading_step_decompressing" },
      { id: "booting", percent: 55, detailKey: "loading_step_booting" },
      { id: "connecting", percent: 72, detailKey: "loading_step_connecting" },
      { id: "user", percent: 88, detailKey: "loading_step_user_new" },
      { id: "ready", percent: 100, detailKey: "loading_step_ready_new" },
    ],
  },
  resume: {
    titleKey: "loading_title_resume",
    milestones: [
      { id: "downloading", percent: 10, detailKey: "loading_step_downloading" },
      { id: "decompressing", percent: 22, detailKey: "loading_step_decompressing" },
      { id: "booting", percent: 34, detailKey: "loading_step_booting" },
      { id: "connecting", percent: 42, detailKey: "loading_step_connecting" },
      { id: "user", percent: 50, detailKey: "loading_step_user_resume" },
      { id: "transferring", percent: 85, detailKey: "loading_step_transferring" },
      { id: "starting_restored", percent: 94, detailKey: "loading_step_starting_restored" },
      { id: "ready", percent: 100, detailKey: "loading_step_ready_resume" },
    ],
  },
  reset: {
    titleKey: "loading_title_reset",
    milestones: [
      { id: "decompressing", percent: 25, detailKey: "loading_step_decompressing" },
      { id: "booting", percent: 50, detailKey: "loading_step_booting" },
      { id: "connecting", percent: 70, detailKey: "loading_step_connecting" },
      { id: "user", percent: 88, detailKey: "loading_step_user_reset" },
      { id: "ready", percent: 100, detailKey: "loading_step_ready_reset" },
    ],
  },
};

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Devuelve las posiciones porcentuales (excluyendo 0 y 100) donde se dibujan
 * los separadores visuales de hitos sobre la barra de progreso.
 */
export function getMilestoneMarkers(mode: LoadingFlowMode): number[] {
  return LOADING_FLOWS[mode].milestones
    .map((m) => m.percent)
    .filter((pct) => pct > 0 && pct < 100);
}

/**
 * Calcula el porcentaje (0-100) y la clave de texto correspondiente a un hito.
 * Si el hito admite subprogreso (por ejemplo, transferencia por chunks de `.zip`),
 * interpola linealmente entre el hito anterior y el actual.
 */
export function resolveLoadingStep(
  mode: LoadingFlowMode,
  milestoneId: LoadingMilestoneId,
  subProgressPct?: number,
): { percent: number; detailKey: TranslationKey } {
  if (milestoneId === "init") {
    return { percent: 0, detailKey: "loading_step_init" };
  }

  const list = LOADING_FLOWS[mode].milestones;
  const idx = list.findIndex((m) => m.id === milestoneId);
  if (idx === -1) {
    return { percent: 0, detailKey: "loading_step_init" };
  }

  const target = list[idx]!;
  if (subProgressPct === undefined) {
    return { percent: target.percent, detailKey: target.detailKey };
  }

  const prevPercent = idx > 0 ? list[idx - 1]!.percent : 0;
  const clampedSub = clampPercent(subProgressPct);
  const interpolated = prevPercent + ((target.percent - prevPercent) * clampedSub) / 100;
  return {
    percent: clampPercent(interpolated),
    detailKey: target.detailKey,
  };
}

/**
 * Devuelve el porcentaje máximo al que puede acercarse el avance simulado
 * sin cruzar el divisor del siguiente hito (`nextPercent - 1`).
 */
export function getSegmentCeiling(mode: LoadingFlowMode, milestoneId: LoadingMilestoneId): number {
  const list = LOADING_FLOWS[mode].milestones;
  if (milestoneId === "init") {
    return Math.max(0, (list[0]?.percent ?? 1) - 1);
  }
  const idx = list.findIndex((m) => m.id === milestoneId);
  if (idx === -1 || idx >= list.length - 1) {
    return 100;
  }
  const current = list[idx]!.percent;
  const next = list[idx + 1]!.percent;
  return Math.max(current, next - 1);
}

/**
 * Avanza asintóticamente `currentPct` hacia `ceilingPct` para dar sensación
 * de progreso continuo mientras se completa un hito largo, sin cruzarlo nunca.
 */
export function computeTricklePercent(currentPct: number, ceilingPct: number): number {
  if (!Number.isFinite(currentPct) || !Number.isFinite(ceilingPct)) return 0;
  if (currentPct >= ceilingPct) return currentPct;
  const step = Math.max(0.18, (ceilingPct - currentPct) * 0.08);
  return Math.min(ceilingPct, currentPct + step);
}
