import { parseSaveZip } from "../domain/zipArchiveCodec";
import type { ParsedSaveZip, StudentProfile } from "../domain/types";

export type SessionStartResult =
  | { readonly mode: "new"; readonly student: StudentProfile }
  | { readonly mode: "resume"; readonly saved: ParsedSaveZip };

/**
 * Modal de inicio: permite comenzar una nueva partida o continuar desde un `.zip`
 * guardado otro día, validándolo 100 % en memoria local del navegador.
 */
export function mountSessionModal(
  root: HTMLElement,
  onStart: (result: SessionStartResult) => Promise<void>,
): { open: () => void; close: () => void; setError: (msg: string) => void } {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "sessionModal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "sessionModalTitle");

  overlay.innerHTML = `
    <div class="modal-card modal-card--wide">
      <div class="modal-header">
        <h2 id="sessionModalTitle" class="modal-title">Identificación del aventurero</h2>
        <div class="mparamos-line"></div>
      </div>

      <div class="tab-bar" role="tablist">
        <button type="button" class="tab-btn is-active" data-tab="new" role="tab" aria-selected="true">
          Nueva partida
        </button>
        <button type="button" class="tab-btn" data-tab="resume" role="tab" aria-selected="false">
          Continuar partida guardada (.zip)
        </button>
      </div>

      <form id="newSessionForm" class="modal-form" autocomplete="off">
        <div class="field-group">
          <label for="studentFirstName">Nombre <span class="req">*</span></label>
          <input id="studentFirstName" name="firstName" type="text" required maxlength="60" placeholder="Ej.: Esther" />
        </div>
        <div class="field-group">
          <label for="studentLastName">Apellidos <span class="req">*</span></label>
          <input id="studentLastName" name="lastName" type="text" required maxlength="80" placeholder="Ej.: Colero" />
        </div>
        <div class="field-group">
          <label for="studentGroup">Grupo / Curso <span class="opt">(opcional)</span></label>
          <input id="studentGroup" name="group" type="text" maxlength="40" placeholder="Ej.: 4º ESO B" />
        </div>
        <button type="submit" class="btn btn-primary btn-block" id="startNewBtn">
          Entrar en la mazmorra
        </button>
      </form>

      <div id="resumeSessionPane" class="modal-form is-hidden">
        <div class="field-group">
          <label for="resumeZipInput">Selecciona tu archivo <code>Entrega_*.zip</code> guardado anteriormente:</label>
          <input id="resumeZipInput" type="file" accept=".zip,application/zip" class="file-input" />
        </div>
        <div id="resumePreview" class="resume-preview is-hidden"></div>
        <button type="button" class="btn btn-primary btn-block" id="startResumeBtn" disabled>
          Cargar y continuar partida
        </button>
      </div>

      <p id="sessionModalError" class="form-error is-hidden" role="alert"></p>

      <div class="privacy-box">
        <strong>Privacidad 100 % local:</strong> tus datos permanecen únicamente en la memoria RAM de esta pestaña.
        No se envía ni se guarda nada en ningún servidor ni en este navegador.
      </div>
    </div>
  `;

  root.appendChild(overlay);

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
    startNewBtn.textContent = isBusy ? "Preparando mazmorra..." : "Entrar en la mazmorra";
    startResumeBtn.textContent = isBusy ? "Restaurando partida..." : "Cargar y continuar partida";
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
      setError("Por favor, introduce tu Nombre y Apellidos.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onStart({ mode: "new", student: { firstName, lastName, group } });
      overlay.classList.add("is-hidden");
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
      const { student, savedAtIso } = parsed.state;
      const groupText = student.group ? ` (${student.group})` : "";
      resumePreview.innerHTML = `
        <div><strong>Partida verificada (SHA-256 correcto)</strong></div>
        <div>Alumno/a: <span></span></div>
        <div>Guardada el: <code>${new Date(savedAtIso).toLocaleString("es-ES")}</code></div>
      `;
      resumePreview.querySelector("span")!.textContent = `${student.firstName} ${student.lastName}${groupText}`;
      resumePreview.classList.remove("is-hidden");
      startResumeBtn.disabled = false;
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo leer el archivo .zip.");
    }
  });

  startResumeBtn.addEventListener("click", async () => {
    if (busy || !parsedResume) return;
    setError("");
    setBusy(true);
    try {
      await onStart({ mode: "resume", saved: parsedResume });
      overlay.classList.add("is-hidden");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  });

  return {
    open: () => {
      overlay.classList.remove("is-hidden");
      firstNameInput.focus();
    },
    close: () => overlay.classList.add("is-hidden"),
    setError,
  };
}
