import { APP_CONFIG, resolveRelativeAsset } from "../config";

/**
 * Modales auxiliares: Ayuda rápida sin spoilers, Confirmación de reinicio y Licencias/Atribuciones.
 */
export function mountAuxModals(root: HTMLElement): {
  openHelp: () => void;
  openLicenses: () => void;
  confirmReset: () => Promise<boolean>;
} {
  const helpOverlay = document.createElement("div");
  helpOverlay.className = "modal-overlay is-hidden";
  helpOverlay.id = "helpModal";
  helpOverlay.setAttribute("role", "dialog");
  helpOverlay.setAttribute("aria-modal", "true");
  helpOverlay.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h2 class="modal-title">Ayuda rápida de terminal</h2>
        <div class="mparamos-line"></div>
      </div>
      <p class="modal-intro">Comandos básicos para orientarte dentro de la mazmorra (sin spoilers):</p>
      <dl class="help-list">
        <dt><code>pwd</code></dt>
        <dd>Muestra en qué habitación (directorio) estás actualmente.</dd>
        <dt><code>ls</code> / <code>ls -F</code> / <code>ls -la</code></dt>
        <dd>Lista lo que hay en la habitación. Con <code>-F</code> ves <code>/</code> (carpetas) y <code>*</code> (ejecutables); con <code>-a</code> ves elementos ocultos.</dd>
        <dt><code>cd nombre</code> / <code>cd ..</code></dt>
        <dd>Entra en una habitación o retrocede al nivel anterior.</dd>
        <dt><code>cat pergamino</code></dt>
        <dd>Lee el contenido de un archivo de texto.</dd>
        <dt><code>nano archivo</code></dt>
        <dd>Abre el editor de texto <code>nano</code> (guardar con <code>Ctrl+O</code>, salir con <code>Ctrl+X</code>).</dd>
        <dt><code>./programa</code></dt>
        <dd>Ejecuta un archivo con permiso de ejecución (marcado con <code>*</code>).</dd>
        <dt><code>Ctrl + D</code> / <code>Ctrl + C</code></dt>
        <dd>Finaliza la escritura en <code>cat &gt; archivo</code> (<code>Ctrl+D</code>) o cancela el comando actual (<code>Ctrl+C</code>).</dd>
      </dl>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" data-close-help>Entendido</button>
      </div>
    </div>
  `;

  const resetOverlay = document.createElement("div");
  resetOverlay.className = "modal-overlay is-hidden";
  resetOverlay.id = "resetConfirmModal";
  resetOverlay.setAttribute("role", "dialog");
  resetOverlay.setAttribute("aria-modal", "true");
  resetOverlay.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h2 class="modal-title">¿Reiniciar la mazmorra?</h2>
        <div class="mparamos-line"></div>
      </div>
      <p class="modal-intro">
        Se perderá todo el progreso actual en memoria (archivos modificados, inventario e historial) y volverás al principio de <code>entrada/</code>.
        Si quieres conservar tu avance, pulsa antes <strong>Guardar partida (.zip)</strong>.
      </p>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-reset-cancel>Cancelar</button>
        <button type="button" class="btn btn-danger" data-reset-confirm>Sí, reiniciar desde cero</button>
      </div>
    </div>
  `;

  const licensesOverlay = document.createElement("div");
  licensesOverlay.className = "modal-overlay is-hidden";
  licensesOverlay.id = "licensesModal";
  licensesOverlay.setAttribute("role", "dialog");
  licensesOverlay.setAttribute("aria-modal", "true");
  licensesOverlay.innerHTML = `
    <div class="modal-card modal-card--wide">
      <div class="modal-header">
        <h2 class="modal-title">Licencias y atribuciones</h2>
        <div class="mparamos-line"></div>
      </div>
      <p class="modal-intro">
        <strong>${APP_CONFIG.title}</strong> es software libre publicado bajo
        <a href="${APP_CONFIG.licenseUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link">${APP_CONFIG.licenseName}</a>
        por <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link">${APP_CONFIG.authorName}</a>.
      </p>
      <ul class="license-list">
        <li><strong>Bashcrawl</strong> (obra original) — GNU GPLv3.</li>
        <li><strong>v86</strong> (emulador x86 WebAssembly) — BSD 2-Clause License.</li>
        <li><strong>xterm.js</strong> y <code>@xterm/addon-fit</code> — MIT License.</li>
        <li><strong>fflate</strong> (empaquetado ZIP/GZIP en navegador) — MIT License.</li>
        <li><strong>Alpine Linux i386</strong> (sistema operativo invitado) — Licencias libres mixtas (Linux/BusyBox GPLv2-only, musl MIT, GNU bash/coreutils GPLv3).</li>
      </ul>
      <div class="license-links">
        <a href="${APP_CONFIG.repoUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">Repositorio fuente</a>
        <a href="${resolveRelativeAsset(APP_CONFIG.assets.thirdPartyLicenses)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">THIRD_PARTY_LICENSES.md</a>
        <a href="${resolveRelativeAsset(APP_CONFIG.assets.alpinePackagesTxt)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">ALPINE_PACKAGES.txt</a>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" data-close-licenses>Cerrar</button>
      </div>
    </div>
  `;

  root.append(helpOverlay, resetOverlay, licensesOverlay);

  helpOverlay.querySelector("[data-close-help]")!.addEventListener("click", () => {
    helpOverlay.classList.add("is-hidden");
  });
  helpOverlay.addEventListener("click", (e) => {
    if (e.target === helpOverlay) helpOverlay.classList.add("is-hidden");
  });

  licensesOverlay.querySelector("[data-close-licenses]")!.addEventListener("click", () => {
    licensesOverlay.classList.add("is-hidden");
  });
  licensesOverlay.addEventListener("click", (e) => {
    if (e.target === licensesOverlay) licensesOverlay.classList.add("is-hidden");
  });

  const confirmReset = (): Promise<boolean> =>
    new Promise((resolveConfirm) => {
      resetOverlay.classList.remove("is-hidden");
      const cancelBtn = resetOverlay.querySelector<HTMLButtonElement>("[data-reset-cancel]")!;
      const okBtn = resetOverlay.querySelector<HTMLButtonElement>("[data-reset-confirm]")!;

      const cleanup = (result: boolean) => {
        resetOverlay.classList.add("is-hidden");
        cancelBtn.removeEventListener("click", onCancel);
        okBtn.removeEventListener("click", onOk);
        resetOverlay.removeEventListener("click", onBackdrop);
        resolveConfirm(result);
      };

      const onCancel = () => cleanup(false);
      const onOk = () => cleanup(true);
      const onBackdrop = (e: MouseEvent) => {
        if (e.target === resetOverlay) cleanup(false);
      };

      cancelBtn.addEventListener("click", onCancel);
      okBtn.addEventListener("click", onOk);
      resetOverlay.addEventListener("click", onBackdrop);
    });

  return {
    openHelp: () => helpOverlay.classList.remove("is-hidden"),
    openLicenses: () => licensesOverlay.classList.remove("is-hidden"),
    confirmReset,
  };
}
