import { buildChecklist, buildEmptyChecklist, type ChecklistItem } from "../domain/progressChecklist";
import type { GameDifficulty, ProgressSnapshot } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";
import type { TranslationKey } from "../i18n/translations";

export interface ProgressPanelController {
  /** Ajusta la dificultad mostrada antes de recibir el primer STATUS. */
  setDifficulty(difficulty: GameDifficulty): void;
  /** Actualiza los tics con el estado real de la mazmorra. */
  update(snapshot: ProgressSnapshot): void;
  /** Vuelve al estado inicial (todo pendiente, conservando la dificultad indicada). */
  reset(difficulty?: GameDifficulty): void;
}

/**
 * Panel lateral de hitos: aspa roja si está pendiente, tic verde si está hecho.
 * Soporta Modo Fácil (10 hitos) y Modo Difícil (25 hitos), 100 % en local.
 */
export function mountProgressPanel(container: HTMLElement, i18n: I18nStore): ProgressPanelController {
  let currentDifficulty: GameDifficulty = "easy";
  let items: readonly ChecklistItem[] | null = null;
  let lastRenderKey = "";

  function render(): void {
    const stateSig = items ? items.map((item) => (item.done ? "1" : "0")).join("") : "init";
    const renderKey = `${i18n.getLang()}|${currentDifficulty}|${stateSig}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    const list = items ?? buildEmptyChecklist(currentDifficulty);
    const doneCount = list.filter((item) => item.done).length;
    const pct = Math.round((doneCount / list.length) * 100);
    const badgeKey: TranslationKey =
      currentDifficulty === "easy" ? "difficulty_badge_easy" : "difficulty_badge_hard";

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

    container.dataset.difficulty = currentDifficulty;
    container.innerHTML = `
      <div class="progress-header-row">
        <h2 class="progress-title">${i18n.t("progress_title")}</h2>
        <span class="difficulty-pill difficulty-pill--${currentDifficulty}">${i18n.t(badgeKey)}</span>
      </div>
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
    setDifficulty(difficulty: GameDifficulty): void {
      currentDifficulty = difficulty;
      if (!items) render();
    },
    update(snapshot: ProgressSnapshot): void {
      if (snapshot.difficulty) {
        currentDifficulty = snapshot.difficulty;
      }
      items = buildChecklist({ ...snapshot, difficulty: currentDifficulty });
      render();
    },
    reset(difficulty?: GameDifficulty): void {
      if (difficulty) {
        currentDifficulty = difficulty;
      }
      items = null;
      render();
    },
  };
}
