import { APP_CONFIG } from "../config";
import type { StudentProfile } from "../domain/types";

export interface TopBarCallbacks {
  readonly onSaveZip: () => Promise<void>;
  readonly onReset: () => Promise<void>;
  readonly onOpenHelp: () => void;
}

export interface TopBarController {
  setStudent(student: StudentProfile | null): void;
  setStatus(text: string, state: "loading" | "ready" | "busy" | "error"): void;
  setControlsEnabled(enabled: boolean): void;
}

/**
 * Cabecera inspirada en www.miguelparamos.com con barra discreta de controles
 * y un único botón principal `Guardar partida (.zip)`.
 */
export function mountTopBar(headerEl: HTMLElement, callbacks: TopBarCallbacks): TopBarController {
  headerEl.className = "site-header";
  headerEl.innerHTML = `
    <div class="header-inner">
      <div class="brand-row">
        <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="brand-logo-link" title="${APP_CONFIG.authorName}">
          <img src="${APP_CONFIG.logoUrl}" alt="Logo ${APP_CONFIG.authorName}" class="brand-logo" onerror="this.style.display='none'" />
        </a>
        <div class="brand-titles">
          <h1 class="site-title">
            ${APP_CONFIG.title} — <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link">${APP_CONFIG.authorName}</a>
          </h1>
          <div class="mparamos-line"></div>
          <p class="site-subtitle">${APP_CONFIG.subtitle}</p>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-meta">
          <span id="studentBadge" class="badge badge-student is-hidden"></span>
          <span id="vmStatusBadge" class="badge badge-status status-loading">Esperando inicio...</span>
        </div>
        <div class="toolbar-actions">
          <button type="button" id="helpBtn" class="btn btn-secondary">Ayuda rápida</button>
          <button type="button" id="resetBtn" class="btn btn-danger-outline" disabled>Reiniciar mazmorra</button>
          <button type="button" id="saveZipBtn" class="btn btn-primary" disabled>Guardar partida (.zip)</button>
        </div>
      </div>
    </div>
  `;

  const studentBadge = headerEl.querySelector<HTMLSpanElement>("#studentBadge")!;
  const statusBadge = headerEl.querySelector<HTMLSpanElement>("#vmStatusBadge")!;
  const helpBtn = headerEl.querySelector<HTMLButtonElement>("#helpBtn")!;
  const resetBtn = headerEl.querySelector<HTMLButtonElement>("#resetBtn")!;
  const saveZipBtn = headerEl.querySelector<HTMLButtonElement>("#saveZipBtn")!;

  helpBtn.addEventListener("click", callbacks.onOpenHelp);
  resetBtn.addEventListener("click", () => {
    void callbacks.onReset();
  });
  saveZipBtn.addEventListener("click", () => {
    void callbacks.onSaveZip();
  });

  return {
    setStudent(student) {
      if (!student) {
        studentBadge.classList.add("is-hidden");
        studentBadge.textContent = "";
        return;
      }
      const groupPart = student.group ? ` · ${student.group}` : "";
      studentBadge.textContent = `${student.firstName} ${student.lastName}${groupPart}`;
      studentBadge.classList.remove("is-hidden");
    },
    setStatus(text, state) {
      statusBadge.textContent = text;
      statusBadge.className = `badge badge-status status-${state}`;
    },
    setControlsEnabled(enabled) {
      resetBtn.disabled = !enabled;
      saveZipBtn.disabled = !enabled;
    },
  };
}
