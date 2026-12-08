/**
 * Celebratory completion modal displayed when a student finishes 100% of milestones
 * in either Easy or Hard mode.
 *
 * Designed to stay pinned on screen until page reload (or explicit session reset) so a
 * teacher can quickly verify completion in the classroom, while still allowing the student
 * to download their final `.zip` archive without dismissing the dialog.
 */

import type { GameDifficulty, StudentProfile } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";
import { playVictoryFanfare } from "./victoryFanfare";

/** Session completion payload displayed inside the victory modal. */
export interface VictoryDetails {
  readonly student: StudentProfile;
  readonly difficulty: GameDifficulty;
  readonly completedCount: number;
}

/** Imperative controller returned by `mountVictoryModal`. */
export interface VictoryModalController {
  /** Populates localized completion text, reveals the victory overlay, and plays the fanfare. */
  open: (details: VictoryDetails) => void;
  /** Hides the victory overlay (used when starting or resetting a session). */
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
 * Mounts the heroic victory modal triggered upon reaching 100% milestone completion.
 * Includes an inline medieval knight SVG illustration, CSS confetti layer, one-shot
 * Web Audio fanfare, and a persistent `Save game (.zip)` button.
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
        <svg class="victory-knight" viewBox="0 0 96 96" width="92" height="92" aria-hidden="true">
          <defs>
            <linearGradient id="bladeSteel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f8fafc" />
              <stop offset="55%" stop-color="#cbd5e1" />
              <stop offset="100%" stop-color="#64748b" />
            </linearGradient>
            <linearGradient id="knightGold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#fef08a" />
              <stop offset="50%" stop-color="#f59e0b" />
              <stop offset="100%" stop-color="#b45309" />
            </linearGradient>
            <linearGradient id="armorSteel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#e2e8f0" />
              <stop offset="60%" stop-color="#94a3b8" />
              <stop offset="100%" stop-color="#475569" />
            </linearGradient>
          </defs>
          <!-- Sparkle at the sword tip -->
          <path d="M72 6l1.8 4.4 4.4 1.8-4.4 1.8L72 18.4 70.2 14l-4.4-1.8 4.4-1.8z" fill="#fef08a" />
          <!-- Raised sword -->
          <polygon points="72,11 75,39 69,39" fill="url(#bladeSteel)" stroke="#f8fafc" stroke-width="0.9" />
          <rect x="64" y="38" width="16" height="3.6" rx="1.6" fill="url(#knightGold)" />
          <rect x="70.2" y="41.5" width="3.6" height="8" rx="1" fill="#78350f" />
          <circle cx="72" cy="50.5" r="2.6" fill="url(#knightGold)" />
          <!-- Flowing emerald cloak -->
          <path d="M36 47 C22 52, 16 66, 18 82 L40 78 Z" fill="#059669" stroke="#34d399" stroke-width="1.2" />
          <!-- Right arm raising the sword -->
          <path d="M56 51 L71 45" stroke="url(#armorSteel)" stroke-width="7.5" stroke-linecap="round" />
          <circle cx="72" cy="45" r="4" fill="#cbd5e1" stroke="#475569" stroke-width="1.2" />
          <!-- Torso / cuirass -->
          <path d="M36 46 L58 46 L61 72 L33 72 Z" rx="4" fill="url(#armorSteel)" stroke="#e2e8f0" stroke-width="1.2" />
          <path d="M47 48 L47 71" stroke="#334155" stroke-width="1.4" />
          <rect x="34" y="64" width="26" height="4.5" rx="1.5" fill="#78350f" />
          <rect x="44" y="63.5" width="6" height="5.5" rx="1" fill="url(#knightGold)" />
          <!-- Legs -->
          <rect x="36" y="72" width="9" height="16" rx="3" fill="#64748b" stroke="#cbd5e1" stroke-width="1" />
          <rect x="49" y="72" width="9" height="16" rx="3" fill="#64748b" stroke="#cbd5e1" stroke-width="1" />
          <!-- Helmet plume -->
          <path d="M47 21 C41 13, 30 15, 28 24 C34 22, 40 23, 44 26 Z" fill="#10b981" stroke="#6ee7b7" stroke-width="1" />
          <!-- Medieval helmet -->
          <path d="M37 31 C37 23, 57 23, 57 31 L56 44 L38 44 Z" fill="url(#armorSteel)" stroke="#f8fafc" stroke-width="1.3" />
          <rect x="40" y="33" width="14" height="3.2" rx="1.2" fill="#0f172a" />
          <path d="M47 25 L47 43" stroke="#cbd5e1" stroke-width="1.3" />
          <!-- Medieval shield on left arm -->
          <path d="M26 52 L42 52 L42 66 C42 73, 34 78, 34 78 C34 78, 26 73, 26 66 Z" fill="#1e3a8a" stroke="url(#knightGold)" stroke-width="2.2" />
          <path d="M34 55 L34 74 M28 63 L40 63" stroke="#fbbf24" stroke-width="2.2" stroke-linecap="round" />
        </svg>
      </div>
      <div class="victory-content">
        <span class="victory-ribbon" id="victoryDifficultyBadge"></span>
        <h2 class="victory-title" id="victoryModalTitle"></h2>
        <p class="victory-message" id="victoryMessage"></p>
        <p class="victory-submessage" id="victorySubmessage" data-i18n="victory_save_hint">${i18n.t("victory_save_hint")}</p>
      </div>
      <div class="modal-actions victory-actions">
        <button type="button" class="btn btn-primary" id="victorySaveBtn" data-i18n="btn_save_zip">${i18n.t("btn_save_zip")}</button>
      </div>
    </div>
  `;

  root.appendChild(overlay);

  const badgeEl = overlay.querySelector<HTMLSpanElement>("#victoryDifficultyBadge")!;
  const titleEl = overlay.querySelector<HTMLHeadingElement>("#victoryModalTitle")!;
  const messageEl = overlay.querySelector<HTMLParagraphElement>("#victoryMessage")!;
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

  // The modal remains pinned until page reload; Save downloads the .zip without closing it.
  saveBtn.addEventListener("click", () => {
    void onSaveZip();
  });

  i18n.subscribe(() => {
    renderText();
  });

  return { open, close };
}
