/**
 * @file E2E specification for UI chrome, security headers, footer attributions,
 * reactive ES/EN/FR internationalization, humorous placeholder names, zero
 * browser storage usage, and responsive mobile modal layouts (360x640 / 360x480).
 */

import { PLACEHOLDER_NAMES } from "../../web/src/i18n/placeholderNames";
import { assert, runStandaloneSpec, type E2eSpec } from "./helpers";

/** Validates HTTP security headers, footer license links, stage modal isolation, i18n, and mobile help modal scrolling. */
export const uiI18nFooterSpec: E2eSpec = {
  name: "ui-i18n-footer",
  async run(env) {
    await env.withTrackedPage(async (page, tracker) => {
      await page.goto(env.baseUrl, { waitUntil: "domcontentloaded" });

      // Security headers must be present on the main HTML document.
      const mainDocRes = tracker.responses.find((r) => r.url().split("?")[0] === env.baseUrl);
      assert(mainDocRes, "No se registró la respuesta del documento principal");
      const docHeaders = await mainDocRes.allHeaders();
      assert(
        docHeaders["x-content-type-options"] === "nosniff",
        `Falta X-Content-Type-Options=nosniff: ${JSON.stringify(docHeaders)}`,
      );
      assert(
        docHeaders["referrer-policy"] === "no-referrer",
        `Falta Referrer-Policy=no-referrer: ${JSON.stringify(docHeaders)}`,
      );
      assert(
        Boolean(docHeaders["content-security-policy"]?.includes("wasm-unsafe-eval")),
        `Falta Content-Security-Policy con wasm-unsafe-eval: ${JSON.stringify(docHeaders)}`,
      );

      // Verify footer attributions, direct license links, and absence of legacy licenses modal.
      const footerText = await page.locator("#appFooter").textContent();
      assert(footerText?.includes("Miguel Páramos"), "Falta autoría Miguel Páramos en footer");
      assert(footerText?.includes("Bashcrawl"), "Falta atribución a Bashcrawl en footer");
      assert(footerText?.includes("v86"), "Falta atribución a v86 en footer");
      assert(footerText?.includes("xterm.js"), "Falta atribución a xterm.js en footer");
      assert(footerText?.includes("Alpine Linux"), "Falta atribución a Alpine Linux en footer");
      assert(footerText?.includes("Código fuente"), "Falta enlace al repositorio en footer");

      const footerLinks = await page.locator("#appFooter a.footer-link").evaluateAll((els) =>
        els.map((el) => ({
          text: (el.textContent ?? "").trim(),
          href: el.getAttribute("href") ?? "",
        })),
      );
      assert(
        footerLinks.some((l) => l.text === "GNU GPLv3" && l.href === "https://www.gnu.org/licenses/gpl-3.0.html"),
        "Falta enlace GNU GPLv3 en footer",
      );
      assert(
        footerLinks.some((l) => l.text === "GPLv3" && l.href === "https://www.gnu.org/licenses/gpl-3.0.html"),
        "Falta enlace GPLv3 de Bashcrawl en footer",
      );
      assert(
        footerLinks.some((l) => l.text === "BSD 2-Clause" && l.href === "https://opensource.org/license/bsd-2-clause"),
        "Falta enlace BSD 2-Clause de v86 en footer",
      );
      assert(
        footerLinks.filter((l) => l.text === "MIT" && l.href === "https://opensource.org/license/mit").length >= 3,
        "Faltan enlaces MIT (xterm.js, fflate y Alpine Linux) en footer",
      );
      assert(
        footerLinks.some((l) => l.text === "GPLv2" && l.href === "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html"),
        "Falta enlace GPLv2 de Alpine Linux en footer",
      );
      assert(
        footerLinks.some((l) => l.text === "paquetes" && l.href.endsWith("/ALPINE_PACKAGES.txt")),
        "Falta enlace a ALPINE_PACKAGES.txt en footer",
      );
      assert((await page.locator("#licensesModal").count()) === 0, "El modal de licencias no debería existir");
      assert((await page.locator("#footerLicensesBtn").count()) === 0, "El botón de modal de licencias no debería existir");

      // Verify #sessionModal covers only .stage-layout, keeping header and footer visible and clickable.
      const stageModalMetrics = await page.evaluate(() => {
        const header = document.getElementById("appHeader")!.getBoundingClientRect();
        const footer = document.getElementById("appFooter")!.getBoundingClientRect();
        const modal = document.getElementById("sessionModal")!.getBoundingClientRect();
        const stageLayout = document.querySelector<HTMLElement>(".stage-layout")!;
        return {
          headerBottom: header.bottom,
          modalTop: modal.top,
          modalBottom: modal.bottom,
          footerTop: footer.top,
          stageInert: stageLayout.inert,
          stageAriaHidden: stageLayout.getAttribute("aria-hidden"),
        };
      });
      assert(
        stageModalMetrics.modalTop >= stageModalMetrics.headerBottom - 1 &&
          stageModalMetrics.modalBottom <= stageModalMetrics.footerTop + 1 &&
          stageModalMetrics.stageInert &&
          stageModalMetrics.stageAriaHidden === "true",
        `#sessionModal no respeta cabecera/pie o no bloquea .stage-layout: ${JSON.stringify(stageModalMetrics)}`,
      );
      await page.click("#helpBtn");
      await page.waitForSelector("#helpModal:not(.is-hidden)", { timeout: 3000 });
      await page.click("#helpModal [data-close-help]");
      await page.waitForSelector("#helpModal", { state: "hidden", timeout: 3000 });

      // Switch language ES -> EN (via the visible footer) -> FR -> ES and verify humorous placeholders.
      await page.click('#appFooter .flag-btn[data-lang="en"]');
      const enTitle = (await page.locator("#sessionModalTitle").textContent())?.trim();
      const enFirstPh = (await page.locator("#studentFirstName").getAttribute("placeholder")) ?? "";
      const enLastPh = (await page.locator("#studentLastName").getAttribute("placeholder")) ?? "";
      assert(enTitle === "Adventurer identification", `Título EN inesperado: ${enTitle}`);
      assert(
        enFirstPh.startsWith("e.g. ") && enLastPh.startsWith("e.g. "),
        `Placeholders EN inesperados: ${enFirstPh} / ${enLastPh}`,
      );
      assert(
        PLACEHOLDER_NAMES.en.some((n) => enFirstPh === `e.g. ${n.firstName}` && enLastPh === `e.g. ${n.lastName}`),
        `El placeholder EN no pertenece a la lista de 30 nombres en inglés: ${enFirstPh} / ${enLastPh}`,
      );

      await page.click('#sessionModal .flag-btn[data-lang="fr"]');
      const frTitle = (await page.locator("#sessionModalTitle").textContent())?.trim();
      const frFirstPh = (await page.locator("#studentFirstName").getAttribute("placeholder")) ?? "";
      const frLastPh = (await page.locator("#studentLastName").getAttribute("placeholder")) ?? "";
      assert(frTitle === "Identification de l'aventurier", `Título FR inesperado: ${frTitle}`);
      assert(
        PLACEHOLDER_NAMES.fr.some((n) => frFirstPh === `Ex. : ${n.firstName}` && frLastPh === `Ex. : ${n.lastName}`),
        `El placeholder FR no pertenece a la lista de 30 nombres en francés: ${frFirstPh} / ${frLastPh}`,
      );

      await page.click('#sessionModal .flag-btn[data-lang="es"]');
      const esFirstPh = (await page.locator("#studentFirstName").getAttribute("placeholder")) ?? "";
      const esLastPh = (await page.locator("#studentLastName").getAttribute("placeholder")) ?? "";
      assert(
        PLACEHOLDER_NAMES.es.some((n) => esFirstPh === `Ej.: ${n.firstName}` && esLastPh === `Ej.: ${n.lastName}`),
        `El placeholder ES no pertenece a la lista de 30 nombres en español: ${esFirstPh} / ${esLastPh}`,
      );

      // Wait for VM asset preloading and assert zero localStorage/sessionStorage usage.
      await page.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
        undefined,
        { timeout: 15000 },
      );
      const storageCounts = await page.evaluate(() => ({
        local: window.localStorage.length,
        session: window.sessionStorage.length,
      }));
      assert(storageCounts.local === 0, `localStorage no está vacío: ${storageCounts.local}`);
      assert(storageCounts.session === 0, `sessionStorage no está vacío: ${storageCounts.session}`);

      // Verify Easy Mode description, 4 info cards, and live 10 <-> 25 milestone list switching.
      const easyDescText =
        (await page.locator('.difficulty-card[data-difficulty="easy"] .difficulty-card-desc').textContent()) ?? "";
      assert(
        easyDescText.includes("aventura sencilla") && !easyDescText.includes("sin límite de tiempo"),
        `Descripción de Modo fácil inesperada: ${easyDescText}`,
      );
      assert(
        (await page.locator("#sessionModal .session-info-pane .session-info-card").count()) === 4,
        "Faltan las 4 tarjetas informativas en #sessionModal .session-info-pane",
      );
      assert(
        (await page.locator("#progressPanel .progress-item").count()) === 10,
        "Por defecto #progressPanel debería mostrar 10 hitos del Modo fácil",
      );
      await page.click('.difficulty-card[data-difficulty="hard"]');
      assert(
        (await page.locator("#progressPanel .progress-item").count()) === 25,
        "Al elegir Modo difícil #progressPanel debería mostrar 25 hitos",
      );

      // Verify header/footer logos, unified link styling, and layout-stable hover gradient animation.
      const headerLogoInfo = await page.locator("#appHeader img.brand-logo").evaluate((img: HTMLImageElement) => ({
        src: img.getAttribute("src") ?? "",
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      }));
      assert(
        /\/assets\/logo-terminales-mazmorras\.[a-f0-9]{10}\.svg$/.test(headerLogoInfo.src) &&
          headerLogoInfo.complete &&
          headerLogoInfo.naturalWidth > 0 &&
          headerLogoInfo.naturalHeight > 0,
        `Logo vectorial de cabecera no cargó correctamente o sin hash: ${JSON.stringify(headerLogoInfo)}`,
      );
      const footerLogoInfo = await page.locator("#appFooter a.footer-logo-link").evaluate((el) => {
        const img = el.querySelector("img.footer-logo");
        return { href: el.getAttribute("href") ?? "", src: img?.getAttribute("src") ?? "" };
      });
      assert(
        footerLogoInfo.href === "https://www.miguelparamos.com" &&
          footerLogoInfo.src === "/img/mparamos%20logo%20vectorial.svg",
        `Logo facial del footer inesperado: ${JSON.stringify(footerLogoInfo)}`,
      );
      const footerBottomText = (await page.locator("#appFooter .footer-bottom").textContent()) ?? "";
      assert(
        footerBottomText.includes("Umami") && footerBottomText.includes("hola@miguelparamos.com"),
        `Falta aviso de cookies o contacto en .footer-bottom: ${JSON.stringify(footerBottomText)}`,
      );
      const contactHref = await page.locator("#appFooter a.footer-contact-link").getAttribute("href");
      assert(contactHref === "mailto:hola@miguelparamos.com", `Href de contacto inesperado: ${contactHref}`);

      const footerLinkBaseStyles = await page.locator("#appFooter a.mparamos-link").evaluateAll((els) =>
        els.map((el) => {
          const s = window.getComputedStyle(el);
          return { text: (el.textContent ?? "").trim(), color: s.color, borderTopWidth: s.borderTopWidth };
        }),
      );
      assert(
        footerLinkBaseStyles.length >= 11 &&
          footerLinkBaseStyles.every((s) => s.color === "rgb(16, 185, 129)" && s.borderTopWidth === "0px"),
        `Estilo base inesperado en enlaces del pie: ${JSON.stringify(footerLinkBaseStyles)}`,
      );
      const rightFooter = page.locator("#appFooter .footer-right");
      await rightFooter.scrollIntoViewIfNeeded();
      const rightRectBefore = await rightFooter.boundingBox();
      const rightLicenseLink = rightFooter.locator("a.footer-link").first();
      await rightLicenseLink.hover();
      const rightRectAfter = await rightFooter.boundingBox();
      assert(
        rightRectBefore &&
          rightRectAfter &&
          Math.abs(rightRectBefore.y - rightRectAfter.y) < 0.5 &&
          Math.abs(rightRectBefore.width - rightRectAfter.width) < 0.5,
        `El texto derecho del footer saltó al hacer hover: before=${JSON.stringify(rightRectBefore)} after=${JSON.stringify(rightRectAfter)}`,
      );
      const hoverStyle = await rightLicenseLink.evaluate((el) => {
        const s = window.getComputedStyle(el);
        return {
          animationName: s.animationName,
          backgroundClip: s.backgroundClip,
          borderTopWidth: s.borderTopWidth,
          backgroundImage: s.backgroundImage,
        };
      });
      assert(
        hoverStyle.animationName === "rotarColores" &&
          hoverStyle.backgroundClip === "text" &&
          hoverStyle.borderTopWidth === "0px" &&
          hoverStyle.backgroundImage.includes("linear-gradient"),
        `Estilo hover inesperado en enlaces del pie: ${JSON.stringify(hoverStyle)}`,
      );

      // Mobile viewport check (360x640 and 360x480) for the Quick Help modal.
      await page.setViewportSize({ width: 360, height: 640 });
      await page.click("#helpBtn");
      await page.waitForSelector("#helpModal:not(.is-hidden)", { timeout: 5000 });

      const mobileMetrics = await page.evaluate(() => {
        const card = document.querySelector<HTMLElement>("#helpModal .modal-card")!;
        const body = document.querySelector<HTMLElement>("#helpModal .modal-body")!;
        const closeBtn = document.querySelector<HTMLElement>("#helpModal .modal-actions [data-close-help]")!;
        const cardRect = card.getBoundingClientRect();
        const closeRect = closeBtn.getBoundingClientRect();
        return {
          vw: window.innerWidth,
          vh: window.innerHeight,
          cardTop: cardRect.top,
          cardBottom: cardRect.bottom,
          cardLeft: cardRect.left,
          cardRight: cardRect.right,
          closeTop: closeRect.top,
          closeBottom: closeRect.bottom,
          overflowY: window.getComputedStyle(body).overflowY,
        };
      });
      assert(
        mobileMetrics.cardTop >= 0 && mobileMetrics.cardBottom <= mobileMetrics.vh + 1,
        `El modal de ayuda desborda verticalmente en móvil: ${JSON.stringify(mobileMetrics)}`,
      );
      assert(
        mobileMetrics.cardLeft >= 0 && mobileMetrics.cardRight <= mobileMetrics.vw + 1,
        `El modal de ayuda desborda horizontalmente en móvil: ${JSON.stringify(mobileMetrics)}`,
      );
      assert(
        mobileMetrics.closeTop >= 0 && mobileMetrics.closeBottom <= mobileMetrics.vh + 1,
        `El botón 'Entendido' queda fuera de pantalla en móvil: ${JSON.stringify(mobileMetrics)}`,
      );
      assert(
        mobileMetrics.overflowY === "auto" || mobileMetrics.overflowY === "scroll",
        `El cuerpo del modal de ayuda no tiene scroll en móvil: overflowY=${mobileMetrics.overflowY}`,
      );

      await page.setViewportSize({ width: 360, height: 480 });
      const shortMetrics = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>("#helpModal .modal-body")!;
        const closeRect = document
          .querySelector<HTMLElement>("#helpModal .modal-actions [data-close-help]")!
          .getBoundingClientRect();
        body.scrollTop = 100;
        return {
          vh: window.innerHeight,
          scrollHeight: body.scrollHeight,
          clientHeight: body.clientHeight,
          scrollTop: body.scrollTop,
          closeBottom: closeRect.bottom,
        };
      });
      assert(
        shortMetrics.scrollHeight > shortMetrics.clientHeight && shortMetrics.scrollTop > 0,
        `El modal de ayuda no desplazó internamente en viewport bajo (360x480): ${JSON.stringify(shortMetrics)}`,
      );
      assert(
        shortMetrics.closeBottom <= shortMetrics.vh + 1,
        `El botón 'Entendido' quedó fuera en viewport 360x480: ${JSON.stringify(shortMetrics)}`,
      );
      await page.click("#helpModal .modal-actions [data-close-help]");
      await page.waitForSelector("#helpModal", { state: "hidden", timeout: 5000 });

      console.log(`[E2E] ui-i18n-footer verificado (${esFirstPh} ${esLastPh}, móvil 360x640/360x480 y headers HTTP).`);
    });
  },
};

if (import.meta.main) {
  runStandaloneSpec(uiI18nFooterSpec).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
