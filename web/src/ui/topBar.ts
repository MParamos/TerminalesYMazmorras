/**
 * Top header and session toolbar component for the main simulator page.
 *
 * Displays branding, active student/difficulty/VM-status badges, action buttons
 * (Map, Quick Help, Reset, Save `.zip`), and a live warning banner when the UI language
 * differs from the language of the currently mounted dungeon filesystem.
 */

import { APP_CONFIG, resolveRelativeAsset } from "../config";
import type { GameDifficulty, StudentProfile, SupportedLang } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";
import type { TranslationKey } from "../i18n/translations";

/** Visual severity state for the VM status pill in the top toolbar. */
export type TopBarStatusState = "loading" | "ready" | "busy" | "error";

/** Action handlers wired from the top bar buttons into `GameSessionController`. */
export interface TopBarCallbacks {
  readonly onSaveZip: () => Promise<void>;
  readonly onReset: () => Promise<void>;
  readonly onOpenHelp: () => void;
  readonly onOpenMap: () => void;
}

/** Imperative controller returned by `mountTopBar` to update badges, controls, and language notices. */
export interface TopBarController {
  /** Shows or clears the active student identity and optional difficulty badge. */
  setStudent(student: StudentProfile | null, difficulty?: GameDifficulty): void;
  /** Updates the VM status pill with a localized message key and visual state. */
  setStatus(key: TranslationKey, state: TopBarStatusState, vars?: Record<string, string | number>): void;
  /** Enables or disables session-dependent toolbar actions (`Map`, `Reset`, `Save .zip`). */
  setControlsEnabled(enabled: boolean): void;
  /** Records the active dungeon filesystem language to drive the mid-session mismatch banner. */
  setGameLang(lang: SupportedLang | null): void;
}

/**
 * Mounts the simulator header styled after www.miguelparamos.com with session controls,
 * a primary `Save game (.zip)` button, and a persistent alert banner whenever the user
 * switches UI language mid-session.
 */
export function mountTopBar(
  headerEl: HTMLElement,
  i18n: I18nStore,
  callbacks: TopBarCallbacks,
): TopBarController {
  const headerLogoUrl = resolveRelativeAsset(APP_CONFIG.assets.headerLogo);
  headerEl.className = "site-header";
  headerEl.innerHTML = `
    <div class="header-inner">
      <div class="brand-row">
        <a href="./" class="brand-logo-link" title="${APP_CONFIG.title}">
          <img src="${headerLogoUrl}" alt="Logo MPáramos - ${APP_CONFIG.title}" class="brand-logo" />
        </a>
        <div class="brand-titles">
          <h1 class="site-title">
            <span data-i18n="app_title">${i18n.t("app_title")}</span> — <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link">${APP_CONFIG.authorName}</a>
          </h1>
          <div class="mparamos-line"></div>
          <p class="site-subtitle" data-i18n="app_subtitle">${i18n.t("app_subtitle")}</p>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-meta">
          <span id="studentBadge" class="badge badge-student is-hidden"></span>
          <span id="difficultyBadge" class="badge difficulty-pill is-hidden"></span>
          <span id="vmStatusBadge" class="badge badge-status status-loading">${i18n.t("status_waiting_start")}</span>
        </div>
        <div class="toolbar-actions">
          <button type="button" id="mapBtn" class="btn btn-secondary" data-i18n="btn_map" disabled>${i18n.t("btn_map")}</button>
          <button type="button" id="helpBtn" class="btn btn-secondary" data-i18n="btn_help">${i18n.t("btn_help")}</button>
          <button type="button" id="resetBtn" class="btn btn-danger-outline" data-i18n="btn_reset" disabled>${i18n.t("btn_reset")}</button>
          <button type="button" id="saveZipBtn" class="btn btn-primary" data-i18n="btn_save_zip" disabled>${i18n.t("btn_save_zip")}</button>
        </div>
      </div>
    </div>
    <div id="langMismatchBanner" class="lang-mismatch-banner is-hidden" role="alert"></div>
  `;

  const studentBadge = headerEl.querySelector<HTMLSpanElement>("#studentBadge")!;
  const difficultyBadge = headerEl.querySelector<HTMLSpanElement>("#difficultyBadge")!;
  const statusBadge = headerEl.querySelector<HTMLSpanElement>("#vmStatusBadge")!;
  const mapBtn = headerEl.querySelector<HTMLButtonElement>("#mapBtn")!;
  const helpBtn = headerEl.querySelector<HTMLButtonElement>("#helpBtn")!;
  const resetBtn = headerEl.querySelector<HTMLButtonElement>("#resetBtn")!;
  const saveZipBtn = headerEl.querySelector<HTMLButtonElement>("#saveZipBtn")!;
  const langMismatchBanner = headerEl.querySelector<HTMLDivElement>("#langMismatchBanner")!;

  let currentDifficulty: GameDifficulty | null = null;
  let currentGameLang: SupportedLang | null = null;
  let currentStatusKey: TranslationKey = "status_waiting_start";
  let currentStatusState: TopBarStatusState = "loading";
  let currentStatusVars: Record<string, string | number> | undefined;

  const langNameKey = (lang: SupportedLang): TranslationKey =>
    lang === "en" ? "lang_name_en" : lang === "fr" ? "lang_name_fr" : "lang_name_es";

  const renderLangMismatch = () => {
    const uiLang = i18n.getLang();
    if (!currentGameLang || currentGameLang === uiLang) {
      langMismatchBanner.textContent = "";
      langMismatchBanner.classList.add("is-hidden");
      return;
    }
    langMismatchBanner.textContent = i18n.t("lang_mismatch_warning", {
      gameLang: i18n.t(langNameKey(currentGameLang)),
      uiLang: i18n.t(langNameKey(uiLang)),
    });
    langMismatchBanner.classList.remove("is-hidden");
  };

  const renderDifficulty = () => {
    if (!currentDifficulty) {
      difficultyBadge.classList.add("is-hidden");
      difficultyBadge.textContent = "";
      return;
    }
    const key: TranslationKey = currentDifficulty === "easy" ? "difficulty_badge_easy" : "difficulty_badge_hard";
    difficultyBadge.textContent = i18n.t(key);
    difficultyBadge.className = `badge difficulty-pill difficulty-pill--${currentDifficulty}`;
  };

  const renderStatus = () => {
    statusBadge.textContent = i18n.t(currentStatusKey, currentStatusVars);
    statusBadge.className = `badge badge-status status-${currentStatusState}`;
  };

  i18n.subscribe(() => {
    renderDifficulty();
    renderStatus();
    renderLangMismatch();
  });

  mapBtn.addEventListener("click", callbacks.onOpenMap);
  helpBtn.addEventListener("click", callbacks.onOpenHelp);
  resetBtn.addEventListener("click", () => {
    void callbacks.onReset();
  });
  saveZipBtn.addEventListener("click", () => {
    void callbacks.onSaveZip();
  });

  return {
    setStudent(student, difficulty) {
      if (!student) {
        studentBadge.classList.add("is-hidden");
        studentBadge.textContent = "";
        currentDifficulty = null;
        renderDifficulty();
        return;
      }
      const groupPart = student.group ? ` · ${student.group}` : "";
      studentBadge.textContent = `${student.firstName} ${student.lastName}${groupPart}`;
      studentBadge.classList.remove("is-hidden");
      currentDifficulty = difficulty ?? null;
      renderDifficulty();
    },
    setStatus(key, state, vars) {
      currentStatusKey = key;
      currentStatusState = state;
      currentStatusVars = vars;
      renderStatus();
    },
    setControlsEnabled(enabled) {
      mapBtn.disabled = !enabled;
      resetBtn.disabled = !enabled;
      saveZipBtn.disabled = !enabled;
    },
    setGameLang(lang) {
      currentGameLang = lang;
      renderLangMismatch();
    },
  };
}
