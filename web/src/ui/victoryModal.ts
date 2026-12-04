import type { GameDifficulty, StudentProfile } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";
import { playVictoryFanfare } from "./victoryFanfare";

export interface VictoryDetails {
  readonly student: StudentProfile;
  readonly difficulty: GameDifficulty;
  readonly completedCount: number;
}

export interface VictoryModalController {
  open: (details: VictoryDetails) => void;
  close: () => void;
}

function renderConfettiHtml(): string {
  const pieces = 18;
  const items: string[] = [];
  for (let i = 0; i < pieces; i++) {
    const leftPct = Math.round(((i + 0.5) / pieces) * 100);
    const delaySec = ((i * 0.17) % 1.6).toFixed(2);
    const durSec = (2.4 + (i % 4) * 0.45).toFixed(2);
    const colorClass = `victory-confetti--${i % 4}`;
    items.push(
      `<span class="victory-confetti ${colorClass}" style="left:${leftPct}%;animation-delay:${delaySec}s;animation-duration:${durSec}s"></span>`,
    );
  }
  return items.join("");
}

/**
 * Modal heroico de felicitación al completar el 100 % de los hitos de cualquier modo.
 * Incluye emblema animado, confeti CSS y fanfarria sintetizada 100 % en local.
 */
export function mountVictoryModal(
  root: HTMLElement,
  i18n: I18nStore,
  onSaveZip: () => Promise<void>,
): VictoryModalController {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay victory-modal-overlay is-hidden";
  overlay.id = "victoryModal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "victoryModalTitle");
  overlay.innerHTML = `
    <div class="modal-card modal-card--victory">
      <div class="victory-confetti-layer" aria-hidden="true">
        ${renderConfettiHtml()}
      </div>
      <div class="victory-hero">
        <div class="victory-halo" aria-hidden="true"></div>
        <svg class="victory-trophy" viewBox="0 0 64 64" width="76" height="76" aria-hidden="true">
          <defs>
            <linearGradient id="trophyGold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#fef08a" />
              <stop offset="50%" stop-color="#f59e0b" />
              <stop offset="100%" stop-color="#b45309" />
            </linearGradient>
          </defs>
          <path d="M18 10h28v14c0 9-6 16-14 17-8-1-14-8-14-17V10z" fill="url(#trophyGold)" stroke="#fde68a" stroke-width="2" />
          <path d="M18 14h-7c0 9 3 14 9 15" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round" />
          <path d="M46 14h7c0 9-3 14-9 15" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round" />
          <rect x="28" y="40" width="8" height="9" fill="#d97706" />
          <rect x="20" y="49" width="24" height="6" rx="2" fill="url(#trophyGold)" stroke="#fde68a" stroke-width="1.5" />
          <path d="M32 16l2.2 4.6 5.1.7-3.7 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.7-3.5 5.1-.7z" fill="#fffbeb" />
        </svg>
      </div>
      <div class="victory-content">
        <span class="victory-ribbon" id="victoryDifficultyBadge"></span>
        <h2 class="victory-title" id="victoryModalTitle"></h2>
        <p class="victory-message" id="victoryMessage"></p>
        <p class="victory-submessage" id="victorySubmessage" data-i18n="victory_save_hint">${i18n.t("victory_save_hint")}</p>
      </div>
      <div class="modal-actions victory-actions">
        <button type="button" class="btn btn-secondary" id="victoryReplayBtn" data-i18n="victory_btn_replay">${i18n.t("victory_btn_replay")}</button>
        <button type="button" class="btn btn-secondary" id="victoryCloseBtn" data-close-victory data-i18n="victory_btn_close">${i18n.t("victory_btn_close")}</button>
        <button type="button" class="btn btn-primary" id="victorySaveBtn" data-i18n="btn_save_zip">${i18n.t("btn_save_zip")}</button>
      </div>
    </div>
  `;

  root.appendChild(overlay);

  const badgeEl = overlay.querySelector<HTMLSpanElement>("#victoryDifficultyBadge")!;
  const titleEl = overlay.querySelector<HTMLHeadingElement>("#victoryModalTitle")!;
  const messageEl = overlay.querySelector<HTMLParagraphElement>("#victoryMessage")!;
  const replayBtn = overlay.querySelector<HTMLButtonElement>("#victoryReplayBtn")!;
  const saveBtn = overlay.querySelector<HTMLButtonElement>("#victorySaveBtn")!;

  let lastDetails: VictoryDetails | null = null;

  const renderText = () => {
    if (!lastDetails) return;
    const fullName = `${lastDetails.student.firstName.trim()} ${lastDetails.student.lastName.trim()}`.trim();
    const diffLabel = i18n.t(
      lastDetails.difficulty === "easy" ? "difficulty_easy_title" : "difficulty_hard_title",
    );
    badgeEl.textContent = `${diffLabel} · ${lastDetails.completedCount}/${lastDetails.completedCount}`;
    badgeEl.className = `victory-ribbon victory-ribbon--${lastDetails.difficulty}`;
    titleEl.textContent = i18n.t("victory_title", { name: fullName });
    messageEl.textContent = i18n.t("victory_message", {
      name: fullName,
      title: i18n.t("app_title"),
      difficulty: diffLabel,
    });
  };

  const close = () => {
    overlay.classList.add("is-hidden");
  };

  const open = (details: VictoryDetails) => {
    lastDetails = details;
    renderText();
    overlay.classList.remove("is-hidden");
    playVictoryFanfare();
  };

  overlay.querySelectorAll("[data-close-victory]").forEach((btn) => {
    btn.addEventListener("click", close);
  });
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !overlay.classList.contains("is-hidden")) {
      close();
    }
  });

  replayBtn.addEventListener("click", () => {
    playVictoryFanfare();
  });

  saveBtn.addEventListener("click", () => {
    close();
    void onSaveZip();
  });

  i18n.subscribe(() => {
    renderText();
  });

  return { open, close };
}
