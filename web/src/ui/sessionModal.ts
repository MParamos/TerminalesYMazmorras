/**
 * Initial session entry modal overlay covering the simulator stage before gameplay begins.
 *
 * Provides two flows: starting a new adventure (student profile + Easy/Hard difficulty)
 * or resuming an existing `.zip` save (validating size and SHA-256 integrity and auto-detecting
 * the saved difficulty and language).
 */

import type { GameDifficulty, ParsedSaveZip, StudentProfile, SupportedLang } from "../domain/types";
import { MAX_SAVE_ZIP_BYTES, parseSaveZip, SaveZipError } from "../domain/zipArchiveCodec";
import { renderFlagSelectorHtml, type I18nStore } from "../i18n/i18nStore";
import { pickRandomPlaceholderName, type PlaceholderIdentity } from "../i18n/placeholderNames";

/** Discriminated union describing the user's chosen session launch mode. */
export type SessionStartResult =
  | { readonly mode: "new"; readonly student: StudentProfile; readonly difficulty: GameDifficulty }
  | { readonly mode: "resume"; readonly saved: ParsedSaveZip };

/**
 * Mounts the startup modal inside `root`, making the underlying `.stage-layout` inert
 * until a session starts. Supports starting a new game (Easy or Hard mode) or resuming
 * from a verified `.zip` archive with automatic difficulty and language detection.
 */
export function mountSessionModal(
  root: HTMLElement,
  i18n: I18nStore,
  onStart: (result: SessionStartResult) => Promise<void>,
  onDifficultyChange?: (difficulty: GameDifficulty) => void,
): { open: () => void; close: () => void; setError: (msg: string) => void } {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay modal-overlay--stage";
  overlay.id = "sessionModal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-labelledby", "sessionModalTitle");
  const terminalCard = root.querySelector<HTMLElement>(".stage-layout");
  const setStageBlocked = (blocked: boolean): void => {
    if (!terminalCard) return;
    terminalCard.inert = blocked;
    if (blocked) {
      terminalCard.setAttribute("aria-hidden", "true");
    } else {
      terminalCard.removeAttribute("aria-hidden");
    }
  };
  setStageBlocked(true);

  overlay.innerHTML = `
    <div class="modal-card modal-card--session">
      <div class="modal-header">
        <div class="modal-header-row">
          <h2 id="sessionModalTitle" class="modal-title" data-i18n="modal_session_title">${i18n.t("modal_session_title")}</h2>
          ${renderFlagSelectorHtml(i18n.t("lang_selector_aria"))}
        </div>
        <div class="mparamos-line"></div>
      </div>

      <div class="session-modal-grid">
        <aside class="session-info-pane" aria-labelledby="sessionInfoTitle">
          <h3 id="sessionInfoTitle" class="session-info-title" data-i18n="session_info_title">${i18n.t("session_info_title")}</h3>
          <div class="session-info-card">
            <h4 class="session-info-heading" data-i18n="session_info_what_title">${i18n.t("session_info_what_title")}</h4>
            <p class="session-info-text" data-i18n="session_info_what_body">${i18n.t("session_info_what_body")}</p>
          </div>
          <div class="session-info-card">
            <h4 class="session-info-heading" data-i18n="session_info_goals_title">${i18n.t("session_info_goals_title")}</h4>
            <p class="session-info-text" data-i18n="session_info_goals_body">${i18n.t("session_info_goals_body")}</p>
          </div>
          <div class="session-info-card">
            <h4 class="session-info-heading" data-i18n="session_info_how_title">${i18n.t("session_info_how_title")}</h4>
            <p class="session-info-text" data-i18n="session_info_how_body">${i18n.t("session_info_how_body")}</p>
          </div>
          <div class="session-info-card session-info-card--privacy">
            <h4 class="session-info-heading" data-i18n="session_info_privacy_title">${i18n.t("session_info_privacy_title")}</h4>
            <p class="session-info-text" data-i18n="session_info_privacy_body">${i18n.t("session_info_privacy_body")}</p>
          </div>
        </aside>

        <div class="session-form-pane">
          <div class="tab-bar" role="tablist">
            <button type="button" class="tab-btn is-active" data-tab="new" role="tab" aria-selected="true" data-i18n="tab_new_game">
              ${i18n.t("tab_new_game")}
            </button>
            <button type="button" class="tab-btn" data-tab="resume" role="tab" aria-selected="false" data-i18n="tab_resume_game">
              ${i18n.t("tab_resume_game")}
            </button>
          </div>

          <form id="newSessionForm" class="modal-form" autocomplete="off">
            <div class="field-group">
              <label for="studentFirstName"><span data-i18n="label_first_name">${i18n.t("label_first_name")}</span> <span class="req">*</span></label>
              <input id="studentFirstName" name="firstName" type="text" required maxlength="60" />
            </div>
            <div class="field-group">
              <label for="studentLastName"><span data-i18n="label_last_name">${i18n.t("label_last_name")}</span> <span class="req">*</span></label>
              <input id="studentLastName" name="lastName" type="text" required maxlength="80" />
            </div>
            <div class="field-group">
              <label for="studentGroup"><span data-i18n="label_group">${i18n.t("label_group")}</span> <span class="opt" data-i18n="label_optional">${i18n.t("label_optional")}</span></label>
              <input id="studentGroup" name="group" type="text" maxlength="40" />
            </div>
            <div class="field-group">
              <span class="field-label" data-i18n="label_difficulty">${i18n.t("label_difficulty")}</span>
              <div class="difficulty-grid" role="radiogroup" data-i18n-aria-label="label_difficulty" aria-label="${i18n.t("label_difficulty")}">
                <button type="button" class="difficulty-card is-selected" data-difficulty="easy" role="radio" aria-checked="true">
                  <span class="difficulty-card-title" data-i18n="difficulty_easy_title">${i18n.t("difficulty_easy_title")}</span>
                  <span class="difficulty-card-desc" data-i18n="difficulty_easy_desc">${i18n.t("difficulty_easy_desc")}</span>
                </button>
                <button type="button" class="difficulty-card" data-difficulty="hard" role="radio" aria-checked="false">
                  <span class="difficulty-card-title" data-i18n="difficulty_hard_title">${i18n.t("difficulty_hard_title")}</span>
                  <span class="difficulty-card-desc" data-i18n="difficulty_hard_desc">${i18n.t("difficulty_hard_desc")}</span>
                </button>
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-block" id="startNewBtn">
              ${i18n.t("btn_enter_dungeon")}
            </button>
          </form>

          <div id="resumeSessionPane" class="modal-form is-hidden">
            <div class="field-group">
              <label for="resumeZipInput" data-i18n-html="label_select_zip">${i18n.t("label_select_zip")}</label>
              <input id="resumeZipInput" type="file" accept=".zip,application/zip" class="file-input" />
            </div>
            <div id="resumePreview" class="resume-preview is-hidden"></div>
            <button type="button" class="btn btn-primary btn-block" id="startResumeBtn" disabled>
              ${i18n.t("btn_resume_game")}
            </button>
          </div>

          <p id="sessionModalError" class="form-error is-hidden" role="alert"></p>
        </div>
      </div>
    </div>
  `;

  root.appendChild(overlay);
  i18n.bindFlagButtons(overlay);

  const tabBtns = overlay.querySelectorAll<HTMLButtonElement>(".tab-btn");
  const difficultyBtns = overlay.querySelectorAll<HTMLButtonElement>(".difficulty-card");
  const newForm = overlay.querySelector<HTMLFormElement>("#newSessionForm")!;
  const resumePane = overlay.querySelector<HTMLDivElement>("#resumeSessionPane")!;
  const firstNameInput = overlay.querySelector<HTMLInputElement>("#studentFirstName")!;
  const lastNameInput = overlay.querySelector<HTMLInputElement>("#studentLastName")!;
  const groupInput = overlay.querySelector<HTMLInputElement>("#studentGroup")!;
  const startNewBtn = overlay.querySelector<HTMLButtonElement>("#startNewBtn")!;
  const zipInput = overlay.querySelector<HTMLInputElement>("#resumeZipInput")!;
  const resumePreview = overlay.querySelector<HTMLDivElement>("#resumePreview")!;
  const startResumeBtn = overlay.querySelector<HTMLButtonElement>("#startResumeBtn")!;
  const errorEl = overlay.querySelector<HTMLParagraphElement>("#sessionModalError")!;

  let parsedResume: ParsedSaveZip | null = null;
  let selectedDifficulty: GameDifficulty = "easy";
  let busy = false;
  let currentPlaceholder: PlaceholderIdentity | undefined;

  const setSelectedDifficulty = (diff: GameDifficulty) => {
    selectedDifficulty = diff;
    difficultyBtns.forEach((btn) => {
      const active = btn.dataset.difficulty === diff;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-checked", String(active));
    });
    onDifficultyChange?.(diff);
  };

  difficultyBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (busy) return;
      const diff: GameDifficulty = btn.dataset.difficulty === "hard" ? "hard" : "easy";
      setSelectedDifficulty(diff);
    });
  });

  const refreshPlaceholders = () => {
    const picked = pickRandomPlaceholderName(i18n.getLang(), Math.random, currentPlaceholder);
    currentPlaceholder = picked;
    firstNameInput.placeholder = i18n.t("placeholder_example", { value: picked.firstName });
    lastNameInput.placeholder = i18n.t("placeholder_example", { value: picked.lastName });
    groupInput.placeholder = i18n.t("placeholder_group");
  };

  const renderResumePreview = () => {
    if (!parsedResume) return;
    const { student, savedAtIso, lang } = parsedResume.state;
    const detectedDiff: GameDifficulty = parsedResume.state.difficulty === "easy" ? "easy" : "hard";
    const detectedLang: SupportedLang = lang === "en" || lang === "fr" ? lang : "es";
    const diffLabel = i18n.t(detectedDiff === "easy" ? "difficulty_easy_title" : "difficulty_hard_title");
    const langLabel = i18n.t(
      detectedLang === "en" ? "lang_name_en" : detectedLang === "fr" ? "lang_name_fr" : "lang_name_es",
    );
    const groupText = student.group ? ` (${student.group})` : "";
    resumePreview.innerHTML = `
      <div><strong>${i18n.t("resume_verified")}</strong></div>
      <div>${i18n.t("resume_student")} <span></span></div>
      <div>${i18n.t("resume_difficulty")} <strong>${diffLabel}</strong></div>
      <div>${i18n.t("resume_lang")} <strong>${langLabel}</strong></div>
      <div>${i18n.t("resume_saved_at")} <code>${new Date(savedAtIso).toLocaleString(i18n.t("locale_code"))}</code></div>
    `;
    resumePreview.querySelector("span")!.textContent = `${student.firstName} ${student.lastName}${groupText}`;
  };

  const renderActionLabels = () => {
    startNewBtn.textContent = busy ? i18n.t("btn_preparing_dungeon") : i18n.t("btn_enter_dungeon");
    startResumeBtn.textContent = busy ? i18n.t("btn_restoring_game") : i18n.t("btn_resume_game");
  };

  refreshPlaceholders();

  i18n.subscribe(() => {
    refreshPlaceholders();
    renderActionLabels();
    renderResumePreview();
  });

  const setError = (msg: string) => {
    if (!msg) {
      errorEl.textContent = "";
      errorEl.classList.add("is-hidden");
    } else {
      errorEl.textContent = msg;
      errorEl.classList.remove("is-hidden");
    }
  };

  const setBusy = (isBusy: boolean) => {
    busy = isBusy;
    startNewBtn.disabled = isBusy;
    startResumeBtn.disabled = isBusy || !parsedResume;
    renderActionLabels();
  };

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (busy) return;
      const target = btn.dataset.tab;
      tabBtns.forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      });
      newForm.classList.toggle("is-hidden", target !== "new");
      resumePane.classList.toggle("is-hidden", target !== "resume");
      setError("");
    });
  });

  newForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    const firstName = firstNameInput.value.trim();
    const lastName = lastNameInput.value.trim();
    const group = groupInput.value.trim();
    if (!firstName || !lastName) {
      setError(i18n.t("err_missing_name"));
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onStart({ mode: "new", student: { firstName, lastName, group }, difficulty: selectedDifficulty });
      overlay.classList.add("is-hidden");
      setStageBlocked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  });

  zipInput.addEventListener("change", async () => {
    setError("");
    parsedResume = null;
    startResumeBtn.disabled = true;
    resumePreview.classList.add("is-hidden");
    resumePreview.textContent = "";

    const file = zipInput.files?.[0];
    if (!file) return;
    if (file.size > MAX_SAVE_ZIP_BYTES) {
      setError(i18n.t("zip_err_too_large", { maxMb: Math.round(MAX_SAVE_ZIP_BYTES / (1024 * 1024)) }));
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = await parseSaveZip(bytes);
      parsedResume = parsed;
      const detectedDiff: GameDifficulty = parsed.state.difficulty === "easy" ? "easy" : "hard";
      const detectedLang: SupportedLang =
        parsed.state.lang === "en" || parsed.state.lang === "fr" ? parsed.state.lang : "es";
      onDifficultyChange?.(detectedDiff);
      if (i18n.getLang() !== detectedLang) {
        i18n.setLang(detectedLang, true);
      }
      renderResumePreview();
      resumePreview.classList.remove("is-hidden");
      startResumeBtn.disabled = false;
    } catch (err) {
      const msg =
        err instanceof SaveZipError
          ? i18n.t(err.code, err.vars)
          : err instanceof Error
            ? err.message
            : i18n.t("err_read_zip");
      setError(msg);
    }
  });

  startResumeBtn.addEventListener("click", async () => {
    if (busy || !parsedResume) return;
    setError("");
    setBusy(true);
    try {
      await onStart({ mode: "resume", saved: parsedResume });
      overlay.classList.add("is-hidden");
      setStageBlocked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  });

  return {
    open: () => {
      refreshPlaceholders();
      overlay.classList.remove("is-hidden");
      setStageBlocked(true);
      firstNameInput.focus();
    },
    close: () => {
      overlay.classList.add("is-hidden");
      setStageBlocked(false);
    },
    setError,
  };
}
