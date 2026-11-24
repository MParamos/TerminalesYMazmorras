import { APP_CONFIG } from "../config";

/**
 * Pie de página fiel a www.miguelparamos.com con autoría exclusiva de Miguel Páramos,
 * licencia GNU GPLv3, enlace al repositorio y atribución a Bashcrawl y librerías usadas.
 */
export function mountFooter(footerEl: HTMLElement, onOpenLicenses: () => void): void {
  footerEl.className = "site-footer";
  footerEl.innerHTML = `
    <div class="footer-inner">
      <div class="footer-left">
        <p>
          Por <a href="${APP_CONFIG.authorUrl}" target="_blank" rel="noopener noreferrer" class="mparamos-link">${APP_CONFIG.authorName}</a>
          © ${APP_CONFIG.copyrightYear} ·
          <a href="${APP_CONFIG.licenseUrl}" target="_blank" rel="noopener noreferrer" class="footer-link">${APP_CONFIG.licenseName}</a> ·
          <a href="${APP_CONFIG.repoUrl}" target="_blank" rel="noopener noreferrer" class="footer-link">Código fuente (Git)</a> ·
          100 % local en RAM (sin envío de datos al servidor).
        </p>
      </div>
      <div class="footer-right">
        <p>
          Basado en <strong>Bashcrawl</strong> (GPLv3) · Motor <strong>v86</strong> (BSD 2-Clause) ·
          <strong>xterm.js</strong> (MIT) · <strong>fflate</strong> (MIT) · <strong>Alpine Linux</strong> ·
          <button type="button" id="footerLicensesBtn" class="footer-btn-link">Licencias y paquetes</button>
        </p>
      </div>
    </div>
  `;

  footerEl.querySelector<HTMLButtonElement>("#footerLicensesBtn")!.addEventListener("click", onOpenLicenses);
}
