import { describe, expect, test } from "bun:test";
import { APP_CONFIG } from "../../web/src/config";
import { I18nStore } from "../../web/src/i18n/i18nStore";
import { buildCorrectorFooterHtml, buildGameFooterHtml } from "../../web/src/ui/footer";

describe("Pie de página compartido (juego y corrector)", () => {
  test("buildGameFooterHtml incluye autoría, licencias, selector de idiomas y contacto", () => {
    const i18n = new I18nStore("?lang=es");
    const html = buildGameFooterHtml(i18n, "./ALPINE_PACKAGES.txt");

    expect(html).toContain('class="footer-inner"');
    expect(html).toContain('class="footer-top"');
    expect(html).toContain('class="footer-bottom"');
    expect(html).toContain(APP_CONFIG.authorName);
    expect(html).toContain(APP_CONFIG.logoUrl);
    expect(html).toContain(APP_CONFIG.licenseUrl);
    expect(html).toContain(APP_CONFIG.repoUrl);
    expect(html).toContain("Bashcrawl");
    expect(html).toContain("v86");
    expect(html).toContain("xterm.js");
    expect(html).toContain("fflate");
    expect(html).toContain("Alpine Linux");
    expect(html).toContain("./ALPINE_PACKAGES.txt");
    expect(html).toContain('class="lang-selector"');
    expect(html).toContain(`mailto:${APP_CONFIG.contactEmail}`);
  });

  test("buildCorrectorFooterHtml mantiene la misma estructura, logo, licencias y contacto que el juego", () => {
    const html = buildCorrectorFooterHtml();

    expect(html).toContain('class="footer-inner"');
    expect(html).toContain('class="footer-top"');
    expect(html).toContain('class="footer-bottom"');
    expect(html).toContain(`href="${APP_CONFIG.authorUrl}"`);
    expect(html).toContain(`src="${APP_CONFIG.logoUrl}"`);
    expect(html).toContain(APP_CONFIG.authorName);
    expect(html).toContain(`href="${APP_CONFIG.licenseUrl}"`);
    expect(html).toContain(APP_CONFIG.licenseName);
    expect(html).toContain(`href="${APP_CONFIG.repoUrl}"`);
    expect(html).toContain("Código fuente (Git)");
    expect(html).toContain("Bashcrawl");
    expect(html).toContain("fflate");
    expect(html).toContain("Umami");
    expect(html).toContain(`mailto:${APP_CONFIG.contactEmail}`);
    expect(html).not.toContain('class="lang-selector"');
  });
});
