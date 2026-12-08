/**
 * Unit tests for `web/src/ui/footer.ts`.
 *
 * Verifies that both the main game footer and the local teacher-grader footer render
 * required authorship, license, third-party credits, language selector, contact links,
 * and ES/EN/FR localized copy.
 */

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

  test("buildCorrectorFooterHtml mantiene estructura, selector de idioma y traducciones ES/EN/FR", () => {
    const htmlEs = buildCorrectorFooterHtml(new I18nStore("?lang=es"));
    expect(htmlEs).toContain('class="footer-inner"');
    expect(htmlEs).toContain('class="footer-top"');
    expect(htmlEs).toContain('class="footer-bottom"');
    expect(htmlEs).toContain(`href="${APP_CONFIG.authorUrl}"`);
    expect(htmlEs).toContain(`src="${APP_CONFIG.logoUrl}"`);
    expect(htmlEs).toContain(APP_CONFIG.authorName);
    expect(htmlEs).toContain(`href="${APP_CONFIG.licenseUrl}"`);
    expect(htmlEs).toContain("Código fuente (Git)");
    expect(htmlEs).toContain("Corrector docente local");
    expect(htmlEs).toContain("Umami");
    expect(htmlEs).toContain(`mailto:${APP_CONFIG.contactEmail}`);
    expect(htmlEs).toContain('class="lang-selector"');

    const htmlEn = buildCorrectorFooterHtml(new I18nStore("?lang=en"));
    expect(htmlEn).toContain("Source code (Git)");
    expect(htmlEn).toContain("Local teacher grader");
    expect(htmlEn).toContain("Found a bug or have questions?");

    const htmlFr = buildCorrectorFooterHtml(new I18nStore("?lang=fr"));
    expect(htmlFr).toContain("Code source (Git)");
    expect(htmlFr).toContain("Correcteur enseignant local");
    expect(htmlFr).toContain("Tu as trouvé un bug ou tu as des questions ?");
  });
});
