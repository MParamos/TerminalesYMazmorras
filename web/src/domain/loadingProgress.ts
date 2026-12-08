/**
 * Pure progress-bar state model for VM startup, save restoration, and session reset flows.
 *
 * Defines milestone percentage allocations per flow, sub-step interpolation for
 * chunked transfers, and asymptotic trickle bounds so the loading indicator stays
 * responsive during long-running steps without prematurely crossing the next milestone.
 */

/** Semantic modal title identifiers for each loading lifecycle flow. */
export type LoadingTitleKey =
  | "loading_title_new"
  | "loading_title_resume"
  | "loading_title_reset";

/** Semantic step-description identifiers emitted by the loading progress state machine. */
export type LoadingDetailKey =
  | "loading_step_init"
  | "loading_step_downloading"
  | "loading_step_decompressing"
  | "loading_step_booting"
  | "loading_step_connecting"
  | "loading_step_user_new"
  | "loading_step_user_resume"
  | "loading_step_user_reset"
  | "loading_step_transferring"
  | "loading_step_starting_restored"
  | "loading_step_ready_new"
  | "loading_step_ready_resume"
  | "loading_step_ready_reset";

/** Lifecycle flow driving the loading overlay (`new` session, `resume` from `.zip`, or `reset`). */
export type LoadingFlowMode = "new" | "resume" | "reset";

/** Ordered step identifiers used across the VM boot and restoration flows. */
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

/** Single milestone target percentage and semantic status label key. */
export interface LoadingMilestoneSpec {
  readonly id: LoadingMilestoneId;
  readonly percent: number;
  readonly detailKey: LoadingDetailKey;
}

/** Flow-level loading configuration containing the modal title key and ordered milestones. */
export interface LoadingFlowSpec {
  readonly titleKey: LoadingTitleKey;
  readonly milestones: readonly LoadingMilestoneSpec[];
}

/** Milestone percentage schedules for each VM initialization mode (strictly ascending to 100%). */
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

/** Clamps and rounds `value` to an integer in `[0, 100]`, returning `0` for non-finite inputs. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Returns the interior percentage positions (excluding `0` and `100`) where visual
 * milestone divider ticks should be rendered along the progress bar.
 */
export function getMilestoneMarkers(mode: LoadingFlowMode): number[] {
  return LOADING_FLOWS[mode].milestones
    .map((m) => m.percent)
    .filter((pct) => pct > 0 && pct < 100);
}

/**
 * Resolves the target percentage (`0`–`100`) and semantic detail key for a flow milestone.
 * When `subProgressPct` is provided (e.g., during chunked `.zip` upload to the VM),
 * linearly interpolates between the previous milestone's percentage and this milestone's target.
 */
export function resolveLoadingStep(
  mode: LoadingFlowMode,
  milestoneId: LoadingMilestoneId,
  subProgressPct?: number,
): { percent: number; detailKey: LoadingDetailKey } {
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
 * Returns the maximum percentage that simulated trickle progress may approach
 * without crossing the next milestone's divider (`nextPercent - 1`).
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
 * Advances `currentPct` asymptotically toward `ceilingPct` to provide continuous
 * visual feedback during slow steps, never exceeding `ceilingPct`.
 */
export function computeTricklePercent(currentPct: number, ceilingPct: number): number {
  if (!Number.isFinite(currentPct) || !Number.isFinite(ceilingPct)) return 0;
  if (currentPct >= ceilingPct) return currentPct;
  const step = Math.max(0.18, (ceilingPct - currentPct) * 0.08);
  return Math.min(ceilingPct, currentPct + step);
}
