import { APP_CONFIG, resolveRelativeAsset } from "../config";

/**
 * Pie de página fiel a www.miguelparamos.com con autoría exclusiva de Miguel Páramos,
 * enlace al repositorio y enlaces directos al texto de cada licencia utilizada
 * (incluyendo Bashcrawl, v86, xterm.js, fflate y Alpine Linux).
 */
export function mountFooter(footerEl: HTMLElement): void {
  const { licenses } = APP_CONFIG;
  const alpinePackagesUrl = resolveRelativeAsset(APP_CONFIG.assets.alpinePackagesTxt);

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
          Basado en <strong>Bashcrawl</strong> (<a href="${licenses.gplv3}" target="_blank" rel="noopener noreferrer" class="footer-link">GPLv3</a>) ·
          Motor <strong>v86</strong> (<a href="${licenses.bsd2Clause}" target="_blank" rel="noopener noreferrer" class="footer-link">BSD 2-Clause</a>) ·
          <strong>xterm.js</strong> (<a href="${licenses.mit}" target="_blank" rel="noopener noreferrer" class="footer-link">MIT</a>) ·
          <strong>fflate</strong> (<a href="${licenses.mit}" target="_blank" rel="noopener noreferrer" class="footer-link">MIT</a>) ·
          <strong>Alpine Linux</strong> (<a href="${licenses.gplv2}" target="_blank" rel="noopener noreferrer" class="footer-link">GPLv2</a> / <a href="${licenses.mit}" target="_blank" rel="noopener noreferrer" class="footer-link">MIT</a> · <a href="${alpinePackagesUrl}" target="_blank" rel="noopener noreferrer" class="footer-link">paquetes</a>)
        </p>
      </div>
    </div>
  `;
}
