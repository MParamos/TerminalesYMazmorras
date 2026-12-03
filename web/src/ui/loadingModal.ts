import {
  clampPercent,
  getMilestoneMarkers,
  LOADING_FLOWS,
  resolveLoadingStep,
  type LoadingFlowMode,
  type LoadingMilestoneId,
} from "../domain/loadingProgress";
import type { I18nStore } from "../i18n/i18nStore";
import type { TranslationKey } from "../i18n/translations";

export interface LoadingModalController {
  open(mode: LoadingFlowMode): void;
  setMilestone(
    milestoneId: LoadingMilestoneId,
    options?: { readonly subProgressPct?: number; readonly vars?: Record<string, string | number> },
  ): void;
  close(): void;
}

/**
 * Modal de progreso en primer plano para arranque, restauración de partida (.zip)
 * y reinicio de instancia. Muestra una barra 0-100 % separada en hitos y un
 * texto descriptivo debajo con la operación en curso.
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
  let currentDetailKey: TranslationKey = "loading_step_init";
  let currentVars: Record<string, string | number> | undefined;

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
    pctEl.textContent = `${currentPercent}%`;
    trackEl.setAttribute("aria-valuenow", String(currentPercent));
    fillEl.style.width = `${currentPercent}%`;
    detailEl.textContent = i18n.t(currentDetailKey, currentVars);

    const markerNodes = markersEl.querySelectorAll<HTMLSpanElement>(".loading-marker");
    const markers = getMilestoneMarkers(currentMode);
    markerNodes.forEach((node, index) => {
      const pos = markers[index];
      if (pos !== undefined) {
        node.classList.toggle("is-reached", currentPercent >= pos);
      }
    });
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
      currentDetailKey = "loading_step_init";
      currentVars = undefined;
      renderMarkers();
      renderState();
      overlay.classList.remove("is-hidden");
    },
    setMilestone(milestoneId, options): void {
      const step = resolveLoadingStep(currentMode, milestoneId, options?.subProgressPct);
      currentPercent = clampPercent(Math.max(currentPercent, step.percent));
      currentDetailKey = step.detailKey;
      currentVars = options?.vars;
      renderState();
    },
    close(): void {
      overlay.classList.add("is-hidden");
    },
  };
}
