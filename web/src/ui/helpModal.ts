/**
 * Auxiliary simulator dialogs: spoiler-free POSIX command quick help and dungeon reset confirmation.
 *
 * Both dialogs use fixed headers/footers with scrollable bodies for mobile screens and support
 * backdrop click and Escape-key dismissal.
 */

import type { I18nStore } from "../i18n/i18nStore";

/**
 * Mounts the quick-help modal and the Promise-based reset confirmation dialog into `root`.
 * Returns imperative `openHelp` and `confirmReset` handles for `GameSessionController` and `topBar`.
 */
export function mountAuxModals(
  root: HTMLElement,
  i18n: I18nStore,
): {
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
          <h2 class="modal-title" id="helpModalTitle" data-i18n="help_title">${i18n.t("help_title")}</h2>
          <button type="button" class="modal-close-btn" data-close-help data-i18n-aria-label="help_close_aria" aria-label="${i18n.t("help_close_aria")}">✕</button>
        </div>
        <div class="mparamos-line"></div>
      </div>
      <div class="modal-body">
        <p class="modal-intro" data-i18n="help_intro">${i18n.t("help_intro")}</p>
        <dl class="help-list">
          <dt><code>pwd</code></dt>
          <dd data-i18n="help_pwd_desc">${i18n.t("help_pwd_desc")}</dd>
          <dt><code>ls</code> / <code>ls -F</code> / <code>ls -la</code></dt>
          <dd data-i18n-html="help_ls_desc_html">${i18n.t("help_ls_desc_html")}</dd>
          <dt data-i18n-html="help_cd_dt_html">${i18n.t("help_cd_dt_html")}</dt>
          <dd data-i18n="help_cd_desc">${i18n.t("help_cd_desc")}</dd>
          <dt data-i18n-html="help_cat_dt_html">${i18n.t("help_cat_dt_html")}</dt>
          <dd data-i18n="help_cat_desc">${i18n.t("help_cat_desc")}</dd>
          <dt data-i18n-html="help_nano_dt_html">${i18n.t("help_nano_dt_html")}</dt>
          <dd data-i18n-html="help_nano_desc_html">${i18n.t("help_nano_desc_html")}</dd>
          <dt data-i18n-html="help_exec_dt_html">${i18n.t("help_exec_dt_html")}</dt>
          <dd data-i18n-html="help_exec_desc_html">${i18n.t("help_exec_desc_html")}</dd>
          <dt><code>Ctrl + D</code> / <code>Ctrl + C</code></dt>
          <dd data-i18n-html="help_ctrl_desc_html">${i18n.t("help_ctrl_desc_html")}</dd>
          <dt data-i18n-html="help_cat_write_dt_html">${i18n.t("help_cat_write_dt_html")}</dt>
          <dd data-i18n-html="help_cat_write_desc_html">${i18n.t("help_cat_write_desc_html")}</dd>
          <dt data-i18n-html="help_cp_dt_html">${i18n.t("help_cp_dt_html")}</dt>
          <dd data-i18n-html="help_cp_desc_html">${i18n.t("help_cp_desc_html")}</dd>
          <dt data-i18n-html="help_mv_dt_html">${i18n.t("help_mv_dt_html")}</dt>
          <dd data-i18n-html="help_mv_desc_html">${i18n.t("help_mv_desc_html")}</dd>
          <dt data-i18n-html="help_rm_dt_html">${i18n.t("help_rm_dt_html")}</dt>
          <dd data-i18n-html="help_rm_desc_html">${i18n.t("help_rm_desc_html")}</dd>
          <dt data-i18n-html="help_mkdir_dt_html">${i18n.t("help_mkdir_dt_html")}</dt>
          <dd data-i18n-html="help_mkdir_desc_html">${i18n.t("help_mkdir_desc_html")}</dd>
          <dt data-i18n-html="help_ln_dt_html">${i18n.t("help_ln_dt_html")}</dt>
          <dd data-i18n-html="help_ln_desc_html">${i18n.t("help_ln_desc_html")}</dd>
          <dt data-i18n-html="help_env_dt_html">${i18n.t("help_env_dt_html")}</dt>
          <dd data-i18n-html="help_env_desc_html">${i18n.t("help_env_desc_html")}</dd>
          <dt data-i18n-html="help_find_dt_html">${i18n.t("help_find_dt_html")}</dt>
          <dd data-i18n-html="help_find_desc_html">${i18n.t("help_find_desc_html")}</dd>
          <dt><code>alias ls='ls -F'</code></dt>
          <dd data-i18n-html="help_alias_desc_html">${i18n.t("help_alias_desc_html")}</dd>
          <dt data-i18n-html="help_join_dt_html">${i18n.t("help_join_dt_html")}</dt>
          <dd data-i18n-html="help_join_desc_html">${i18n.t("help_join_desc_html")}</dd>
          <dt><code>base64 -d</code></dt>
          <dd data-i18n-html="help_base64_desc_html">${i18n.t("help_base64_desc_html")}</dd>
          <dt data-i18n-html="help_sha_dt_html">${i18n.t("help_sha_dt_html")}</dt>
          <dd data-i18n-html="help_sha_desc_html">${i18n.t("help_sha_desc_html")}</dd>
          <dt data-i18n-html="help_chmod_dt_html">${i18n.t("help_chmod_dt_html")}</dt>
          <dd data-i18n-html="help_chmod_desc_html">${i18n.t("help_chmod_desc_html")}</dd>
        </dl>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" data-close-help data-i18n="btn_understood">${i18n.t("btn_understood")}</button>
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
        <h2 class="modal-title" data-i18n="reset_title">${i18n.t("reset_title")}</h2>
        <div class="mparamos-line"></div>
      </div>
      <div class="modal-body">
        <p class="modal-intro" data-i18n-html="reset_body_html">${i18n.t("reset_body_html")}</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-reset-cancel data-i18n="btn_cancel">${i18n.t("btn_cancel")}</button>
        <button type="button" class="btn btn-danger" data-reset-confirm data-i18n="btn_confirm_reset">${i18n.t("btn_confirm_reset")}</button>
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
