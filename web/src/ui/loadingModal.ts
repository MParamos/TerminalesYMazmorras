/**
 * Foreground blocking progress modal shown during VM boot, `.zip` save restoration,
 * and dungeon resets.
 *
 * Combines discrete milestone jumps (`domain/loadingProgress.ts`) with smooth trickle
 * interpolation between milestones so long WASM/decompression stages remain responsive.
 */

import {
  computeTricklePercent,
  getMilestoneMarkers,
  getSegmentCeiling,
  LOADING_FLOWS,
  resolveLoadingStep,
  type LoadingFlowMode,
  type LoadingMilestoneId,
} from "../domain/loadingProgress";
import type { I18nStore } from "../i18n/i18nStore";
import type { TranslationKey } from "../i18n/translations";

/** Imperative controller returned by `mountLoadingModal`. */
export interface LoadingModalController {
  /** Opens the modal for the given lifecycle flow (`new`, `resume`, or `reset`) and starts trickle animation. */
  open(mode: LoadingFlowMode): void;
  /** Advances the progress bar monotonically to `milestoneId`, with optional sub-progress and message vars. */
  setMilestone(
    milestoneId: LoadingMilestoneId,
    options?: { readonly subProgressPct?: number; readonly vars?: Record<string, string | number> },
  ): void;
  /** Stops the trickle timer and hides the loading modal. */
  close(): void;
}

const TRICKLE_INTERVAL_MS = 120;

/**
 * Mounts the foreground loading modal for startup, `.zip` save restoration, and VM reset.
 * Displays a 0–100% progress bar segmented by milestone markers, smoothly trickling
 * toward the next milestone ceiling alongside localized step descriptions.
 */
export function mountLoadingModal(root: HTMLElement, i18n: I18nStore): LoadingModalController {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay loading-modal-overlay is-hidden";
  overlay.id = "loadingModal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-busy", "true");
  overlay.setAttribute("aria-labelledby", "loadingModalTitle");

  overlay.innerHTML = `
    <div class="modal-card modal-card--loading">
      <div class="modal-header">
        <div class="loading-header-row">
          <h2 class="modal-title" id="loadingModalTitle"></h2>
          <span class="loading-pct" id="loadingModalPct">0%</span>
        </div>
        <div class="mparamos-line"></div>
      </div>
      <div class="loading-body">
        <div
          class="loading-track"
          id="loadingModalTrack"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="0"
        >
          <div class="loading-fill" id="loadingModalFill" style="width: 0%"></div>
          <div class="loading-markers" id="loadingModalMarkers" aria-hidden="true"></div>
        </div>
        <p class="loading-detail" id="loadingModalDetail"></p>
      </div>
    </div>
  `;

  root.appendChild(overlay);

  const titleEl = overlay.querySelector<HTMLHeadingElement>("#loadingModalTitle")!;
  const pctEl = overlay.querySelector<HTMLSpanElement>("#loadingModalPct")!;
  const trackEl = overlay.querySelector<HTMLDivElement>("#loadingModalTrack")!;
  const fillEl = overlay.querySelector<HTMLDivElement>("#loadingModalFill")!;
  const markersEl = overlay.querySelector<HTMLDivElement>("#loadingModalMarkers")!;
  const detailEl = overlay.querySelector<HTMLParagraphElement>("#loadingModalDetail")!;

  let currentMode: LoadingFlowMode = "new";
  let currentPercent = 0;
  let currentCeiling = 0;
  let currentDetailKey: TranslationKey = "loading_step_init";
  let currentVars: Record<string, string | number> | undefined;
  let trickleTimer: ReturnType<typeof setInterval> | null = null;

  function stopTrickle(): void {
    if (trickleTimer) {
      clearInterval(trickleTimer);
      trickleTimer = null;
    }
  }

  function startTrickle(): void {
    stopTrickle();
    trickleTimer = setInterval(() => {
      if (currentPercent >= currentCeiling) return;
      currentPercent = computeTricklePercent(currentPercent, currentCeiling);
      renderProgressOnly();
    }, TRICKLE_INTERVAL_MS);
  }

  function displayPercent(): number {
    return currentPercent >= 100 ? 100 : Math.floor(currentPercent);
  }

  function renderProgressOnly(): void {
    const shown = displayPercent();
    pctEl.textContent = `${shown}%`;
    trackEl.setAttribute("aria-valuenow", String(shown));
    fillEl.style.width = `${currentPercent.toFixed(2)}%`;

    const markerNodes = markersEl.querySelectorAll<HTMLSpanElement>(".loading-marker");
    const markers = getMilestoneMarkers(currentMode);
    markerNodes.forEach((node, index) => {
      const pos = markers[index];
      if (pos !== undefined) {
        node.classList.toggle("is-reached", currentPercent >= pos);
      }
    });
  }

  function renderMarkers(): void {
    const markers = getMilestoneMarkers(currentMode);
    markersEl.innerHTML = markers
      .map(
        (pos) =>
          `<span class="loading-marker ${currentPercent >= pos ? "is-reached" : ""}" style="left: ${pos}%"></span>`,
      )
      .join("");
  }

  function renderState(): void {
    titleEl.textContent = i18n.t(LOADING_FLOWS[currentMode].titleKey);
    detailEl.textContent = i18n.t(currentDetailKey, currentVars);
    renderProgressOnly();
  }

  i18n.subscribe(() => {
    if (!overlay.classList.contains("is-hidden")) {
      renderState();
    }
  });

  return {
    open(mode: LoadingFlowMode): void {
      currentMode = mode;
      currentPercent = 0;
      currentCeiling = getSegmentCeiling(mode, "init");
      currentDetailKey = "loading_step_init";
      currentVars = undefined;
      renderMarkers();
      renderState();
      overlay.classList.remove("is-hidden");
      startTrickle();
    },
    setMilestone(milestoneId, options): void {
      const step = resolveLoadingStep(currentMode, milestoneId, options?.subProgressPct);
      currentPercent = Math.max(currentPercent, step.percent);
      currentCeiling = getSegmentCeiling(currentMode, milestoneId);
      currentDetailKey = step.detailKey;
      currentVars = options?.vars;
      if (milestoneId === "ready" || currentPercent >= 100) {
        currentPercent = 100;
        stopTrickle();
      }
      renderState();
    },
    close(): void {
      stopTrickle();
      overlay.classList.add("is-hidden");
    },
  };
}
