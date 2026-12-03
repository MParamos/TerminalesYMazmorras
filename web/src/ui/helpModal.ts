/**
 * Modales auxiliares: Ayuda rápida sin spoilers y Confirmación de reinicio.
 * Diseñados con cabecera y acciones fijas + cuerpo desplazable para pantallas móviles.
 */
export function mountAuxModals(root: HTMLElement): {
  openHelp: () => void;
  confirmReset: () => Promise<boolean>;
} {
  const helpOverlay = document.createElement("div");
  helpOverlay.className = "modal-overlay is-hidden";
  helpOverlay.id = "helpModal";
  helpOverlay.setAttribute("role", "dialog");
  helpOverlay.setAttribute("aria-modal", "true");
  helpOverlay.setAttribute("aria-labelledby", "helpModalTitle");
  helpOverlay.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <div class="modal-header-row">
          <h2 class="modal-title" id="helpModalTitle">Ayuda rápida de terminal</h2>
          <button type="button" class="modal-close-btn" data-close-help aria-label="Cerrar ayuda">✕</button>
        </div>
        <div class="mparamos-line"></div>
      </div>
      <div class="modal-body">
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
      </div>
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
      <div class="modal-body">
        <p class="modal-intro">
          Se perderá todo el progreso actual en memoria (archivos modificados, inventario e historial) y volverás al principio de <code>entrada/</code>.
          Si quieres conservar tu avance, pulsa antes <strong>Guardar partida (.zip)</strong>.
        </p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-reset-cancel>Cancelar</button>
        <button type="button" class="btn btn-danger" data-reset-confirm>Sí, reiniciar desde cero</button>
      </div>
    </div>
  `;

  root.append(helpOverlay, resetOverlay);

  const closeHelp = () => helpOverlay.classList.add("is-hidden");

  helpOverlay.querySelectorAll("[data-close-help]").forEach((btn) => {
    btn.addEventListener("click", closeHelp);
  });
  helpOverlay.addEventListener("click", (e) => {
    if (e.target === helpOverlay) closeHelp();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !helpOverlay.classList.contains("is-hidden")) {
      closeHelp();
    }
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
        window.removeEventListener("keydown", onKeydown);
        resolveConfirm(result);
      };

      const onCancel = () => cleanup(false);
      const onOk = () => cleanup(true);
      const onBackdrop = (e: MouseEvent) => {
        if (e.target === resetOverlay) cleanup(false);
      };
      const onKeydown = (e: KeyboardEvent) => {
        if (e.key === "Escape") cleanup(false);
      };

      cancelBtn.addEventListener("click", onCancel);
      okBtn.addEventListener("click", onOk);
      resetOverlay.addEventListener("click", onBackdrop);
      window.addEventListener("keydown", onKeydown);
    });

  return {
    openHelp: () => {
      helpOverlay.classList.remove("is-hidden");
      helpOverlay.querySelector<HTMLElement>(".modal-body")?.scrollTo({ top: 0 });
    },
    confirmReset,
  };
}
