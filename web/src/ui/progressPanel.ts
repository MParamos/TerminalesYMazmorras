import { buildChecklist, type ChecklistItem } from "../domain/progressChecklist";
import type { ProgressSnapshot } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";
import type { TranslationKey } from "../i18n/translations";

export interface ProgressPanelController {
  /** Actualiza los tics con el estado real de la mazmorra. */
  update(snapshot: ProgressSnapshot): void;
  /** Vuelve al estado inicial (todo pendiente, sin sesión). */
  reset(): void;
}

/**
 * Panel lateral de hitos: aspa roja si está pendiente, tic verde si está hecho.
 * Es 100 % local; solo pinta el estado que le entrega la auditoría ligera (STATUS).
 */
export function mountProgressPanel(container: HTMLElement, i18n: I18nStore): ProgressPanelController {
  let items: readonly ChecklistItem[] | null = null;

  function render(): void {
    const list = items ?? buildEmptyChecklist();
    const doneCount = list.filter((item) => item.done).length;
    const pct = Math.round((doneCount / list.length) * 100);

    const rows = list
      .map((item) => {
        const label = i18n.t(`milestone_${item.id}` as TranslationKey);
        const statusLabel = i18n.t(item.done ? "progress_status_done" : "progress_status_pending");
        return `<li class="progress-item ${item.done ? "is-done" : "is-pending"}" data-milestone="${item.id}">
          <span class="progress-mark" role="img" aria-label="${statusLabel}">${item.done ? "✔" : "✘"}</span>
          <span class="progress-label">${label}</span>
        </li>`;
      })
      .join("");

    container.innerHTML = `
      <h2 class="progress-title">${i18n.t("progress_title")}</h2>
      <p class="progress-counter">${i18n.t("progress_counter", { done: doneCount, total: list.length })}</p>
      <div class="progress-bar" role="presentation"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
      ${items ? "" : `<p class="progress-waiting">${i18n.t("progress_waiting")}</p>`}
      <ul class="progress-list">${rows}</ul>
    `;
  }

  container.setAttribute("aria-label", i18n.t("progress_aria_label"));
  i18n.subscribe(() => {
    container.setAttribute("aria-label", i18n.t("progress_aria_label"));
    render();
  });
  render();

  return {
    update(snapshot: ProgressSnapshot): void {
      items = buildChecklist(snapshot);
      render();
    },
    reset(): void {
      items = null;
      render();
    },
  };
}

function buildEmptyChecklist(): ChecklistItem[] {
  return buildChecklist({
    loot: {
      loot_1: { inEntrada: false, inOrigin: true },
      loot_2: { inEntrada: false, inOrigin: true },
      loot_3: { inEntrada: false, inOrigin: true },
      loot_4: { inEntrada: false, inOrigin: true },
    },
    mural: { inEntrada: false, inOrigin: true },
    bombsRemaining: ["pendiente"],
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
  });
}
