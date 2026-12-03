import type { ParsedSaveZip, StudentProfile } from "../domain/types";
import { parseSaveZip } from "../domain/zipArchiveCodec";
import { renderFlagSelectorHtml, type I18nStore } from "../i18n/i18nStore";
import { pickRandomPlaceholderName, type PlaceholderIdentity } from "../i18n/placeholderNames";

export type SessionStartResult =
  | { readonly mode: "new"; readonly student: StudentProfile }
  | { readonly mode: "resume"; readonly saved: ParsedSaveZip };

/**
 * Modal de inicio: permite comenzar una nueva partida o continuar desde un `.zip`
 * guardado otro día, validándolo 100 % en memoria local del navegador.
 * Incluye selector de idioma ES/EN/FR y placeholders humorísticos aleatorios (30 por idioma).
 */
export function mountSessionModal(
  root: HTMLElement,
  i18n: I18nStore,
  onStart: (result: SessionStartResult) => Promise<void>,
): { open: () => void; close: () => void; setError: (msg: string) => void } {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay modal-overlay--stage";
  overlay.id = "sessionModal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-labelledby", "sessionModalTitle");
  const terminalCard = root.querySelector<HTMLElement>(".terminal-card");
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

      <div class="privacy-box" data-i18n-html="privacy_box_html">
        ${i18n.t("privacy_box_html")}
      </div>
    </div>
  `;

  root.appendChild(overlay);
  i18n.bindFlagButtons(overlay);

  const tabBtns = overlay.querySelectorAll<HTMLButtonElement>(".tab-btn");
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
  let busy = false;
  let currentPlaceholder: PlaceholderIdentity | undefined;

  const refreshPlaceholders = () => {
    const picked = pickRandomPlaceholderName(i18n.getLang(), Math.random, currentPlaceholder);
    currentPlaceholder = picked;
    firstNameInput.placeholder = i18n.t("placeholder_example", { value: picked.firstName });
    lastNameInput.placeholder = i18n.t("placeholder_example", { value: picked.lastName });
    groupInput.placeholder = i18n.t("placeholder_group");
  };

  const renderResumePreview = () => {
    if (!parsedResume) return;
    const { student, savedAtIso } = parsedResume.state;
    const groupText = student.group ? ` (${student.group})` : "";
    resumePreview.innerHTML = `
      <div><strong>${i18n.t("resume_verified")}</strong></div>
      <div>${i18n.t("resume_student")} <span></span></div>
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
      await onStart({ mode: "new", student: { firstName, lastName, group } });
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

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = await parseSaveZip(bytes);
      parsedResume = parsed;
      renderResumePreview();
      resumePreview.classList.remove("is-hidden");
      startResumeBtn.disabled = false;
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t("err_read_zip"));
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
