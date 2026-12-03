import { APP_CONFIG, resolveRelativeAsset } from "../config";
import { renderFlagSelectorHtml, type I18nStore } from "../i18n/i18nStore";

/**
 * Pie de página fiel a www.miguelparamos.com con autoría exclusiva de Miguel Páramos,
 * selector de idioma ES/EN/FR, enlace al repositorio y enlaces directos al texto
 * de cada licencia utilizada (incluyendo Bashcrawl, v86, xterm.js, fflate y Alpine Linux).
 */
export function mountFooter(footerEl: HTMLElement, i18n: I18nStore): void {
  const { licenses } = APP_CONFIG;
  const alpinePackagesUrl = resolveRelativeAsset(APP_CONFIG.assets.alpinePackagesTxt);

  footerEl.className = "site-footer";
  footerEl.innerHTML = `
    <div class="footer-inner">
      <div class="footer-top">
        <div class="footer-left">
          <div class="footer-left-row">
            <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="brand-logo-link footer-logo-link" title="miguelparamos.com">
              <img src="${APP_CONFIG.logoUrl}" alt="Logo ${APP_CONFIG.authorName}" class="footer-logo" />
            </a>
            <span>
              <span data-i18n="footer_by">${i18n.t("footer_by")}</span>
              <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link">${APP_CONFIG.authorName}</a>
              © ${APP_CONFIG.copyrightYear} ·
              <a href="${APP_CONFIG.licenseUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">${APP_CONFIG.licenseName}</a> ·
              <a href="${APP_CONFIG.repoUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link" data-i18n="footer_source_code">${i18n.t("footer_source_code")}</a>
            </span>
            ${renderFlagSelectorHtml(i18n.t("lang_selector_aria"))}
          </div>
        </div>
        <div class="footer-right">
          <p>
            <span data-i18n="footer_based_on">${i18n.t("footer_based_on")}</span> <strong>Bashcrawl</strong> (<a href="${licenses.gplv3}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">GPLv3</a>) ·
            <span data-i18n="footer_engine">${i18n.t("footer_engine")}</span> <strong>v86</strong> (<a href="${licenses.bsd2Clause}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">BSD 2-Clause</a>) ·
            <strong>xterm.js</strong> (<a href="${licenses.mit}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">MIT</a>) ·
            <strong>fflate</strong> (<a href="${licenses.mit}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">MIT</a>) ·
            <strong>Alpine Linux</strong> (<a href="${licenses.gplv2}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">GPLv2</a> / <a href="${licenses.mit}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link">MIT</a> · <a href="${alpinePackagesUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link footer-link" data-i18n="footer_packages">${i18n.t("footer_packages")}</a>)
          </p>
        </div>
      </div>
      <div class="footer-bottom">
        <span data-i18n="footer_cookies_notice">${i18n.t("footer_cookies_notice")}</span>
        <span class="footer-sep">·</span>
        <span data-i18n="footer_contact_prompt">${i18n.t("footer_contact_prompt")}</span>
        <a href="mailto:${APP_CONFIG.contactEmail}" class="mparamos-link footer-contact-link">${APP_CONFIG.contactEmail}</a>
      </div>
    </div>
  `;

  i18n.bindFlagButtons(footerEl);
}
