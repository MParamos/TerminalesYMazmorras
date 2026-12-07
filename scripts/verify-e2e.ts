import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { PLACEHOLDER_NAMES } from "../web/src/i18n/placeholderNames";

const PROJECT_ROOT = resolve(import.meta.dir, "..");
const DIST_DIR = join(PROJECT_ROOT, "dist");
const MPARAMOS_MAIN_DIR = resolve(PROJECT_ROOT, "../Main");
const SUBPATH = "/docencia/4eso/digitalizacion/sistemas-operativos/terminales-y-mazmorras";

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  "/home/mparamos/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
].filter((p): p is string => Boolean(p));

const MIME_MAP: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
  ".gz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
};

const CSP_HEADER =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://stats.miguelparamos.es; worker-src 'self' blob:; media-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://stats.miguelparamos.es; object-src 'none'; frame-ancestors 'self'; base-uri 'self'";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`E2E ASSERTION FAILED: ${message}`);
  }
}

async function main(): Promise<void> {
  const executablePath = CHROMIUM_CANDIDATES.find((p) => existsSync(p));
  assert(executablePath, "No se encontró un binario de Chromium para ejecutar las pruebas E2E.");

  const externalTargetUrl = process.env.E2E_TARGET_URL?.trim();
  const server = externalTargetUrl
    ? null
    : Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        fetch(req) {
          const url = new URL(req.url);
          if (url.pathname === SUBPATH) {
            return new Response(null, {
              status: 301,
              headers: { Location: `${SUBPATH}/` },
            });
          }

          if (url.pathname.startsWith(`${SUBPATH}/`)) {
            let rel = url.pathname.slice(`${SUBPATH}/`.length);
            if (!rel || rel.endsWith("/")) rel += "index.html";
            const filePath = resolve(DIST_DIR, rel);
            if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath)) {
              return new Response("Not Found", { status: 404 });
            }
            const mime = MIME_MAP[extname(filePath)] || "application/octet-stream";
            return new Response(Bun.file(filePath), {
              headers: {
                "Content-Type": mime,
                "Content-Security-Policy": CSP_HEADER,
              },
            });
          }

          // Simular recursos del mismo origen www.miguelparamos.com (/video/... y /img/...)
          if (url.pathname.startsWith("/video/") || url.pathname.startsWith("/img/")) {
            const decoded = decodeURIComponent(url.pathname.slice(1));
            const filePath = resolve(MPARAMOS_MAIN_DIR, decoded);
            if (filePath.startsWith(MPARAMOS_MAIN_DIR) && existsSync(filePath)) {
              const mime = MIME_MAP[extname(filePath)] || "application/octet-stream";
              return new Response(Bun.file(filePath), { headers: { "Content-Type": mime } });
            }
            return new Response(null, { status: 204 });
          }

          return new Response("Not Found", { status: 404 });
        },
      });

  const baseUrl = externalTargetUrl || `http://127.0.0.1:${server!.port}${SUBPATH}/`;
  const tempDownloadDir = mkdtempSync(join(tmpdir(), "terminales-e2e-"));
  const launchArgs: string[] = [];
  if (process.env.E2E_HOST_RESOLVER_RULES) {
    launchArgs.push(`--host-resolver-rules=${process.env.E2E_HOST_RESOLVER_RULES}`);
  }
  const browser = await chromium.launch({ executablePath, headless: true, args: launchArgs });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const piiLeakRequests: string[] = [];
  const failedRequests: string[] = [];

  try {
    // --- SESIÓN 1: Nueva partida, UTF-8, descarga parcial (.zip) y verificación de privacidad ---
    const ctx1 = await browser.newContext({ acceptDownloads: true });
    const page1 = await ctx1.newPage();

    page1.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page1.on("pageerror", (err) => pageErrors.push(err.message));
    page1.on("request", (req) => {
      // Umami (propio, anónimo) se inyecta en el proxy; se excluye de la comprobación de fuga de PII
      if (req.url().startsWith("https://stats.miguelparamos.es/")) return;
      const payload = `${req.url()} ${req.postData() ?? ""}`;
      if (/aitor|tilla/i.test(payload) || req.method() !== "GET") {
        piiLeakRequests.push(`${req.method()} ${req.url()}`);
      }
    });
    page1.on("response", (res) => {
      if (res.status() >= 400) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    await page1.goto(baseUrl, { waitUntil: "domcontentloaded" });

    // Comprobar estética y pie con enlaces directos a todas las licencias (incluyendo Alpine Linux) y sin modal de licencias
    const footerText = await page1.locator("#appFooter").textContent();
    assert(footerText?.includes("Miguel Páramos"), "Falta autoría Miguel Páramos en footer");
    assert(footerText?.includes("Bashcrawl"), "Falta atribución a Bashcrawl en footer");
    assert(footerText?.includes("v86"), "Falta atribución a v86 en footer");
    assert(footerText?.includes("xterm.js"), "Falta atribución a xterm.js en footer");
    assert(footerText?.includes("Alpine Linux"), "Falta atribución a Alpine Linux en footer");
    assert(footerText?.includes("Código fuente"), "Falta enlace al repositorio en footer");

    const footerLinks = await page1.locator("#appFooter a.footer-link").evaluateAll((els) =>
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
    assert((await page1.locator("#licensesModal").count()) === 0, "El modal de licencias no debería existir");
    assert((await page1.locator("#footerLicensesBtn").count()) === 0, "El botón de modal de licencias no debería existir");

    // Verificar que #sessionModal bloquea solo el área principal dejando cabecera y pie visibles y accesibles
    const stageModalMetrics = await page1.evaluate(() => {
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
    // Cabecera clicable mientras #sessionModal está abierto (abrir y cerrar Ayuda rápida)
    await page1.click("#helpBtn");
    await page1.waitForSelector("#helpModal:not(.is-hidden)", { timeout: 3000 });
    await page1.click("#helpModal [data-close-help]");
    await page1.waitForSelector("#helpModal", { state: "hidden", timeout: 3000 });

    // Verificar selector de idioma ES -> EN (desde el pie visible!) -> FR -> ES y placeholders humorísticos aleatorios
    await page1.click('#appFooter .flag-btn[data-lang="en"]');
    const enTitle = (await page1.locator("#sessionModalTitle").textContent())?.trim();
    const enFirstPh = (await page1.locator("#studentFirstName").getAttribute("placeholder")) ?? "";
    const enLastPh = (await page1.locator("#studentLastName").getAttribute("placeholder")) ?? "";
    assert(enTitle === "Adventurer identification", `Título EN inesperado: ${enTitle}`);
    assert(enFirstPh.startsWith("e.g. ") && enLastPh.startsWith("e.g. "), `Placeholders EN inesperados: ${enFirstPh} / ${enLastPh}`);
    assert(
      PLACEHOLDER_NAMES.en.some(
        (n) => enFirstPh === `e.g. ${n.firstName}` && enLastPh === `e.g. ${n.lastName}`,
      ),
      `El placeholder EN no pertenece a la lista de 30 nombres en inglés: ${enFirstPh} / ${enLastPh}`,
    );

    await page1.click('#sessionModal .flag-btn[data-lang="fr"]');
    const frTitle = (await page1.locator("#sessionModalTitle").textContent())?.trim();
    const frFirstPh = (await page1.locator("#studentFirstName").getAttribute("placeholder")) ?? "";
    const frLastPh = (await page1.locator("#studentLastName").getAttribute("placeholder")) ?? "";
    assert(frTitle === "Identification de l'aventurier", `Título FR inesperado: ${frTitle}`);
    assert(
      PLACEHOLDER_NAMES.fr.some(
        (n) => frFirstPh === `Ex. : ${n.firstName}` && frLastPh === `Ex. : ${n.lastName}`,
      ),
      `El placeholder FR no pertenece a la lista de 30 nombres en francés: ${frFirstPh} / ${frLastPh}`,
    );

    await page1.click('#sessionModal .flag-btn[data-lang="es"]');
    const esFirstPh = (await page1.locator("#studentFirstName").getAttribute("placeholder")) ?? "";
    const esLastPh = (await page1.locator("#studentLastName").getAttribute("placeholder")) ?? "";
    assert(
      PLACEHOLDER_NAMES.es.some(
        (n) => esFirstPh === `Ej.: ${n.firstName}` && esLastPh === `Ej.: ${n.lastName}`,
      ),
      `El placeholder ES no pertenece a la lista de 30 nombres en español: ${esFirstPh} / ${esLastPh}`,
    );
    console.log(`[E2E] i18n ES/EN/FR y placeholders humorísticos verificados (${esFirstPh} ${esLastPh}).`);

    // Esperar a que los assets estén precargados para medir el arranque real desde snapshot
    await page1.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
      undefined,
      { timeout: 15000 },
    );

    // Verificar panel descriptivo en #sessionModal y etiqueta 'aventura sencilla' en Modo fácil
    const easyDescText = (await page1.locator('.difficulty-card[data-difficulty="easy"] .difficulty-card-desc').textContent()) ?? "";
    assert(
      easyDescText.includes("aventura sencilla") && !easyDescText.includes("sin límite de tiempo"),
      `Descripción de Modo fácil inesperada: ${easyDescText}`,
    );
    assert(
      (await page1.locator("#sessionModal .session-info-pane .session-info-card").count()) === 4,
      "Faltan las 4 tarjetas informativas en #sessionModal .session-info-pane",
    );

    // Por defecto viene seleccionado Modo fácil (10 hitos); cambiar a Modo difícil (25 hitos) para la sesión 1
    assert(
      (await page1.locator("#progressPanel .progress-item").count()) === 10,
      "Por defecto #progressPanel debería mostrar 10 hitos del Modo fácil",
    );
    await page1.click('.difficulty-card[data-difficulty="hard"]');
    assert(
      (await page1.locator("#progressPanel .progress-item").count()) === 25,
      "Al elegir Modo difícil #progressPanel debería mostrar 25 hitos",
    );

    await page1.fill("#studentFirstName", "Aitor");
    await page1.fill("#studentLastName", "Tilla");
    await page1.fill("#studentGroup", "4º ESO B");

    const tStart = Date.now();
    await page1.click("#startNewBtn");
    try {
      await page1.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
        undefined,
        { timeout: 20000 },
      );
    } catch (err) {
      const badge = await page1.locator("#vmStatusBadge").textContent();
      const modalErr = await page1.locator("#sessionModalError").textContent();
      const rows = (await page1.locator(".xterm-rows").textContent()) ?? "";
      throw new Error(
        `Fallo arrancando page1 tras ${Date.now() - tStart}ms. badge="${badge}" modalErr="${modalErr}" consoleErrors=${JSON.stringify(consoleErrors)} rowsTail=${JSON.stringify(rows.slice(-400))} original=${err}`,
      );
    }
    const bootMs = Date.now() - tStart;
    console.log(`[E2E] Arranque desde snapshot + usuario personalizado en Chromium real: ${bootMs} ms`);
    assert(bootMs < 18000, `El arranque superó el umbral permitido: ${bootMs} ms`);

    // Verificar cero almacenamiento persistente en el navegador
    const storageCounts = await page1.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length,
    }));
    assert(storageCounts.local === 0, `localStorage no está vacío: ${storageCounts.local}`);
    assert(storageCounts.session === 0, `sessionStorage no está vacío: ${storageCounts.session}`);

    // Verificar nuevo logo vectorial de cabecera (MPáramos - Terminales y Mazmorras)
    const headerLogoInfo = await page1.locator("#appHeader img.brand-logo").evaluate((img: HTMLImageElement) => ({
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

    // Verificar logo facial enlazado a miguelparamos.com, aviso de cookies y contacto en el pie
    const footerLogoInfo = await page1.locator("#appFooter a.footer-logo-link").evaluate((el) => {
      const img = el.querySelector("img.footer-logo");
      return {
        href: el.getAttribute("href") ?? "",
        src: img?.getAttribute("src") ?? "",
      };
    });
    assert(
      footerLogoInfo.href === "https://www.miguelparamos.com" &&
        footerLogoInfo.src === "/img/mparamos%20logo%20vectorial.svg",
      `Logo facial del footer inesperado: ${JSON.stringify(footerLogoInfo)}`,
    );
    const footerBottomText = (await page1.locator("#appFooter .footer-bottom").textContent()) ?? "";
    assert(
      footerBottomText.includes("Umami") && footerBottomText.includes("hola@miguelparamos.com"),
      `Falta aviso de cookies o contacto en .footer-bottom: ${JSON.stringify(footerBottomText)}`,
    );
    const contactHref = await page1.locator("#appFooter a.footer-contact-link").getAttribute("href");
    assert(contactHref === "mailto:hola@miguelparamos.com", `Href de contacto inesperado: ${contactHref}`);

    // Verificar estilo unificado de enlaces de texto del pie (verde #10b981 y hover degradado animado sin recuadro)
    const footerLinkBaseStyles = await page1.locator("#appFooter a.mparamos-link").evaluateAll((els) =>
      els.map((el) => {
        const s = window.getComputedStyle(el);
        return {
          text: (el.textContent ?? "").trim(),
          color: s.color,
          borderTopWidth: s.borderTopWidth,
        };
      }),
    );
    assert(
      footerLinkBaseStyles.length >= 11 &&
        footerLinkBaseStyles.every((s) => s.color === "rgb(16, 185, 129)" && s.borderTopWidth === "0px"),
      `Estilo base inesperado en enlaces del pie: ${JSON.stringify(footerLinkBaseStyles)}`,
    );
    const rightFooter = page1.locator("#appFooter .footer-right");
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

    // Escribir comandos con ñ, tildes y comprobar usuario personalizado + nano en xterm.js
    await page1.locator(".xterm-helper-textarea").focus();
    await page1.keyboard.type(
      'echo "DIA1:$(whoami)|$(command -v nano)" && cd sotano/armeria\n',
      {
        delay: 12,
      },
    );
    await page1.waitForFunction(
      () => (document.querySelector(".xterm-rows")?.textContent ?? "").includes("/entrada/sotano/armeria$"),
      undefined,
      { timeout: 15000 },
    );
    await page1.keyboard.type(
      'cd .. && ./tesoro && rm bomba.txt && export I=espada HP=18\n',
      {
        delay: 12,
      },
    );
    await page1.waitForFunction(
      () => (document.querySelector(".xterm-rows")?.textContent ?? "").includes("/entrada/sotano$"),
      undefined,
      { timeout: 15000 },
    );
    await page1.keyboard.type('cat > "Aitor Tilla estuvo aquí"\n', { delay: 12 });
    await page1.waitForTimeout(300);
    await page1.keyboard.type("Saludos desde España con pingüino\n", { delay: 12 });
    await page1.waitForTimeout(200);
    await page1.keyboard.press("Control+d");
    await page1.waitForTimeout(800);

    // Verificar panel lateral de hitos: 25 hitos y capilla se marca automáticamente en verde
    const progressItemCount = await page1.locator("#progressPanel .progress-item").count();
    assert(progressItemCount === 25, `Se esperaban 25 hitos en #progressPanel, encontrados: ${progressItemCount}`);
    await page1.waitForSelector('#progressPanel .progress-item[data-milestone="capilla"].is-done', { timeout: 15000 });
    const capillaMark = (await page1.locator('#progressPanel .progress-item[data-milestone="capilla"] .progress-mark').textContent())?.trim();
    assert(capillaMark === "✔", `Se esperaba tic verde ✔ en capilla, encontrado: ${JSON.stringify(capillaMark)}`);

    // Verificar modal del Mapa acordeón: sotano marcado como actual, armeria visitada, acordeón plegable/desplegable y .grieta oculta
    await page1.click("#mapBtn");
    await page1.waitForSelector("#mapModal:not(.is-hidden)", { timeout: 3000 });
    await page1.waitForSelector('#mapModal .map-item[data-room-id="sotano"] > details > summary.map-node--current', {
      timeout: 5000,
    });
    await page1.waitForSelector('#mapModal .map-item[data-room-id="sotano/armeria"] > details > summary.map-node--visited', {
      timeout: 5000,
    });
    await page1.click("#mapCollapseAllBtn");
    assert(
      (await page1.locator('#mapModal details.map-accordion[data-accordion-id="sotano"][open]').count()) === 0,
      "Contraer todo debería plegar el acordeón de sotano",
    );
    await page1.click("#mapExpandAllBtn");
    assert(
      (await page1.locator('#mapModal details.map-accordion[data-accordion-id="sotano"][open]').count()) === 1,
      "Expandir todo debería desplegar el acordeón de sotano",
    );
    assert(
      (await page1.locator('#mapModal .map-item[data-room-id="grieta"]').count()) === 0,
      "El mapa NO debería mostrar .grieta mientras el usuario no haya entrado en ella",
    );
    await page1.click("#mapModal [data-close-map]");
    await page1.waitForSelector("#mapModal", { state: "hidden", timeout: 3000 });

    // Pulsar botón único Guardar partida (.zip)
    const [download1] = await Promise.all([
      page1.waitForEvent("download", { timeout: 20000 }),
      page1.click("#saveZipBtn"),
    ]);
    assert(
      download1.suggestedFilename() === "Terminales_Y_Mazmorras_Aitor_Tilla.zip",
      `Nombre de descarga inesperado: ${download1.suggestedFilename()}`,
    );

    const zip1Path = join(tempDownloadDir, "Terminales_Y_Mazmorras_Aitor_Tilla.zip");
    await download1.saveAs(zip1Path);
    const zip1Bytes = new Uint8Array(readFileSync(zip1Path));
    const zip1Entries = unzipSync(zip1Bytes);

    assert(
      zip1Entries["Terminales_Y_Mazmorras_Aitor_Tilla.txt"],
      "Falta Terminales_Y_Mazmorras_Aitor_Tilla.txt en el ZIP",
    );
    assert(zip1Entries["partida/estado.json"], "Falta partida/estado.json en el ZIP");
    assert(zip1Entries["partida/visitadas"], "Falta partida/visitadas en el ZIP");
    const visited1Text = new TextDecoder("utf-8").decode(zip1Entries["partida/visitadas"]!);
    assert(visited1Text.includes("sotano/armeria"), `Falta sotano/armeria en partida/visitadas: ${JSON.stringify(visited1Text)}`);
    assert(
      zip1Entries["partida/entrada/sotano/Aitor Tilla estuvo aquí"],
      "Falta la firma UTF-8 dentro de partida/entrada/sotano/",
    );

    const txt1 = new TextDecoder("utf-8").decode(zip1Entries["Terminales_Y_Mazmorras_Aitor_Tilla.txt"]!);
    assert(txt1.includes("TERMINALES Y MAZMORRAS"), "Falta título Terminales y Mazmorras en .txt");
    assert(txt1.includes("Usuario terminal:   aitor_tilla_4esob"), "Falta usuario Linux personalizado en cabecera .txt");
    assert(txt1.includes("DIA1:aitor_tilla_4esob|/usr/bin/nano"), "No se verificó whoami personalizado o nano en día 1");
    assert(txt1.includes("2. ÁRBOL FINAL DE DIRECTORIOS (entrada/)"), "Falta árbol final en .txt");
    assert(txt1.includes("Aitor Tilla estuvo aquí"), "Falta la firma UTF-8 en .txt");
    assert(txt1.includes("Saludos desde España con pingüino"), "Falta contenido de firma en .txt");
    console.log("[E2E] Descarga parcial Terminales_Y_Mazmorras_Aitor_Tilla.zip verificada.");

    // Probar Reiniciar mazmorra con modal de confirmación propio (debe conservar el usuario personalizado)
    await page1.click("#resetBtn");
    await page1.click("[data-reset-confirm]");
    await page1.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("Listo en entrada/"),
      undefined,
      { timeout: 25000 },
    );
    await page1.waitForFunction(
      () => (document.querySelector(".xterm-rows")?.textContent ?? "").includes("aitor_tilla_4esob@simulador:"),
      undefined,
      { timeout: 5000 },
    );

    // Cambiar idioma a inglés y francés en vivo y comprobar prompt (@simulator/@simulateur) y pie de cookies traducido
    for (const [lang, expectedHost, expectedCookies] of [
      ["en", "simulator", "Umami"],
      ["fr", "simulateur", "Umami"],
    ] as const) {
      await page1.click(`#appFooter .flag-btn[data-lang="${lang}"]`);
      await page1.waitForFunction((target) => document.documentElement.lang === target, lang, { timeout: 3000 });
      const bannerVisible = (await page1.locator("#langMismatchBanner:not(.is-hidden)").count()) === 1;
      if (lang === "es") {
        assert(!bannerVisible, "El banner rojo de idioma debería desaparecer al volver a es");
      } else {
        assert(bannerVisible, `El banner rojo de idioma debería aparecer al cambiar a ${lang} en mitad de partida`);
      }
      const localizedBottom = (await page1.locator("#appFooter .footer-bottom").textContent()) ?? "";
      assert(
        localizedBottom.includes(expectedCookies),
        `El aviso de cookies del footer no se tradujo a ${lang}: ${JSON.stringify(localizedBottom)}`,
      );
      await page1.locator(".xterm-helper-textarea").focus();
      const deadline = Date.now() + 8000;
      let matched = false;
      while (Date.now() < deadline) {
        await page1.waitForTimeout(450);
        await page1.keyboard.press("Enter");
        await page1.waitForTimeout(350);
        const rowsText = (await page1.locator(".xterm-rows").textContent()) ?? "";
        if (rowsText.includes(`aitor_tilla_4esob@${expectedHost}:`)) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        const currentLang = await page1.evaluate(() => document.documentElement.lang);
        const badge = await page1.locator("#vmStatusBadge").textContent();
        const rows = (await page1.locator(".xterm-rows").textContent()) ?? "";
        throw new Error(
          `No apareció @${expectedHost} tras cambiar a ${lang}. lang="${currentLang}" badge="${badge}" rowsTail=${JSON.stringify(rows.slice(-400))}`,
        );
      }
    }
    console.log("[E2E] Reinicio de mazmorra y prompt user@simulador/@simulator/@simulateur verificados.");
    await ctx1.close();

    // --- SESIÓN 2: Pestaña limpia, cargar el .zip parcial y continuar otro día ---
    const ctx2 = await browser.newContext({ acceptDownloads: true });
    const page2 = await ctx2.newPage();
    page2.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page2.on("pageerror", (err) => pageErrors.push(err.message));

    await page2.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page2.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
      undefined,
      { timeout: 15000 },
    );
    await page2.click('[data-tab="resume"]');
    await page2.setInputFiles("#resumeZipInput", zip1Path);
    await page2.waitForSelector("#resumePreview:not(.is-hidden)", { timeout: 5000 });

    const tResumeStart = Date.now();
    await page2.click("#startResumeBtn");
    await page2.waitForSelector("#loadingModal:not(.is-hidden)", { timeout: 5000 });
    const markerCount = await page2.locator("#loadingModalMarkers .loading-marker").count();
    assert(markerCount >= 4, `Se esperaban separadores de hitos en #loadingModal, encontrados: ${markerCount}`);

    try {
      await page2.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
        undefined,
        { timeout: 65000 },
      );
      await page2.waitForSelector("#loadingModal", { state: "hidden", timeout: 5000 });
      // Al cargar partida, los hitos ya logrados deben ponerse automáticamente en verde sin escribir nada
      await page2.waitForSelector('#progressPanel .progress-item[data-milestone="capilla"].is-done', { timeout: 5000 });
      console.log(`[E2E] Reanudación con modal de carga y ticks automáticos completada en ${Date.now() - tResumeStart} ms`);
    } catch (err) {
      const badge = await page2.locator("#vmStatusBadge").textContent();
      const modalErr = await page2.locator("#sessionModalError").textContent();
      throw new Error(
        `Fallo reanudando en page2 tras ${Date.now() - tResumeStart}ms. badge="${badge}" modalErr="${modalErr}" consoleErrors=${JSON.stringify(consoleErrors)} original=${err}`,
      );
    }

    // Verificar que el mapa tras reanudar conserva el historial completo de salas visitadas (p. ej. sotano/armeria)
    await page2.click("#mapBtn");
    await page2.waitForSelector("#mapModal:not(.is-hidden)", { timeout: 3000 });
    await page2.waitForSelector('#mapModal .map-item[data-room-id="sotano"] > details > summary.map-node--current', {
      timeout: 5000,
    });
    await page2.waitForSelector('#mapModal .map-item[data-room-id="sotano/armeria"] > details > summary.map-node--visited', {
      timeout: 5000,
    });
    await page2.click("#mapModal [data-close-map]");
    await page2.waitForSelector("#mapModal", { state: "hidden", timeout: 3000 });

    const expectedResumeLine =
      "CONTINUADO_DIA_2:aitor_tilla_4esob|/home/aitor_tilla_4esob/terminales y mazmorras/entrada/sotano|espada|18";
    await page2.locator(".xterm-helper-textarea").focus();
    await page2.keyboard.type('echo "CONTINUADO_DIA_2:$(whoami)|$PWD|$I|$HP"\n', { delay: 12 });
    await page2
      .waitForFunction(
        (expected) => {
          const rows = document.querySelector(".xterm-rows")?.textContent ?? "";
          return rows.includes(expected);
        },
        expectedResumeLine,
        { timeout: 10000 },
      )
      .catch(() => {});
    await page2.waitForTimeout(300);

    // Cambiar a francés antes de guardar para comprobar la traducción del nombre del .zip
    await page2.click('#appFooter .flag-btn[data-lang="fr"]');
    await page2.waitForFunction(() => document.documentElement.lang === "fr", undefined, { timeout: 3000 });

    const [download2] = await Promise.all([
      page2.waitForEvent("download", { timeout: 20000 }),
      page2.click("#saveZipBtn"),
    ]);
    assert(
      download2.suggestedFilename() === "Donjons_Et_Terminaux_Aitor_Tilla.zip",
      `Nombre de descarga traducido FR inesperado: ${download2.suggestedFilename()}`,
    );
    const zip2Path = join(tempDownloadDir, "Donjons_Et_Terminaux_Aitor_Tilla.zip");
    await download2.saveAs(zip2Path);
    const zip2Entries = unzipSync(new Uint8Array(readFileSync(zip2Path)));
    assert(
      zip2Entries["Donjons_Et_Terminaux_Aitor_Tilla.txt"],
      "Falta Donjons_Et_Terminaux_Aitor_Tilla.txt en el ZIP traducido",
    );
    const txt2 = new TextDecoder("utf-8").decode(zip2Entries["Donjons_Et_Terminaux_Aitor_Tilla.txt"]!);
    const sesionEnv1 = new TextDecoder("utf-8").decode(zip1Entries["partida/sesion.env"] ?? new Uint8Array());
    const sesionEnv2 = new TextDecoder("utf-8").decode(zip2Entries["partida/sesion.env"] ?? new Uint8Array());

    assert(txt2.includes("--- SESIÓN REANUDADA ---"), "Falta separador de sesión reanudada en .txt final");
    assert(
      txt2.includes(expectedResumeLine),
      `No se restauró correctamente usuario, PWD, $I y $HP tras cargar el .zip.\nsesion.env(zip1)=${JSON.stringify(sesionEnv1)}\nsesion.env(zip2)=${JSON.stringify(sesionEnv2)}\ntxt2(tail)=${JSON.stringify(txt2.slice(-1200))}`,
    );
    assert(txt2.includes("Aitor Tilla estuvo aquí"), "Se perdió la firma del día 1 tras reanudar");
    console.log("[E2E] Reanudación desde .zip (usuario + carpeta + variables) y descarga final FR verificadas.");

    // --- VERIFICACIÓN MÓVIL (360x640 y 360x480) sobre sesión activa ---
    await page2.setViewportSize({ width: 360, height: 640 });
    await page2.click("#helpBtn");
    await page2.waitForSelector("#helpModal:not(.is-hidden)", { timeout: 5000 });

    const mobileMetrics = await page2.evaluate(() => {
      const card = document.querySelector<HTMLElement>("#helpModal .modal-card")!;
      const body = document.querySelector<HTMLElement>("#helpModal .modal-body")!;
      const closeBtn = document.querySelector<HTMLElement>("#helpModal .modal-actions [data-close-help]")!;
      const cardRect = card.getBoundingClientRect();
      const closeRect = closeBtn.getBoundingClientRect();
      const bodyStyle = window.getComputedStyle(body);
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        cardTop: cardRect.top,
        cardBottom: cardRect.bottom,
        cardLeft: cardRect.left,
        cardRight: cardRect.right,
        closeTop: closeRect.top,
        closeBottom: closeRect.bottom,
        overflowY: bodyStyle.overflowY,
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

    // Probar también pantalla muy baja (360x480) comprobando scroll interno real
    await page2.setViewportSize({ width: 360, height: 480 });
    const shortMetrics = await page2.evaluate(() => {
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

    await page2.click("#helpModal .modal-actions [data-close-help]");
    await page2.waitForSelector("#helpModal", { state: "hidden", timeout: 5000 });
    console.log("[E2E] Modal de Ayuda rápida en móvil (360x640 y 360x480) verificado (encaja, scrollea y cierra).");

    await ctx2.close();

    // --- SESIÓN 3: Modo Fácil completo (10/10 hitos) + Guardar .zip + Autodetección al reanudar ---
    const ctx3 = await browser.newContext({ acceptDownloads: true });
    const page3 = await ctx3.newPage();
    page3.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page3.on("pageerror", (err) => pageErrors.push(err.message));

    await page3.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page3.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
      undefined,
      { timeout: 15000 },
    );
    await page3.fill("#studentFirstName", "Helen");
    await page3.fill("#studentLastName", "Chufe");
    await page3.fill("#studentGroup", "4º ESO A");
    // Se deja seleccionado Modo fácil por defecto
    await page3.click("#startNewBtn");
    await page3.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
      undefined,
      { timeout: 25000 },
    );

    assert(
      (await page3.locator("#progressPanel .progress-item").count()) === 10,
      "En Modo fácil #progressPanel debe mostrar exactamente 10 hitos",
    );

    // Completar los 10 hitos del Modo Fácil en la terminal real
    await page3.locator(".xterm-helper-textarea").focus();
    await page3.keyboard.type(
      'rm trampa.txt && mkdir refugio && cd pasillo && rmdir sala_vacia && printf "s\\n" | ./cofre && cd ../galeria && cp cuadro.txt .. && mv llave.txt .. && cd .. && mv .secreto secreto && cd secreto && echo DRAGON > clave.txt && echo "Helen Chufe" > firma.txt && printf "s\\n" | ./guardian\n',
      { delay: 8 },
    );
    await page3.waitForFunction(
      () => document.querySelectorAll("#progressPanel .progress-item.is-done").length === 10,
      undefined,
      { timeout: 20000 },
    );

    // Verificar modal heroico de felicitación al completar todos los retos (caballero medieval, fijo hasta recargar)
    await page3.waitForSelector("#victoryModal:not(.is-hidden)", { timeout: 5000 });
    const victoryTitle = (await page3.locator("#victoryModalTitle").textContent()) ?? "";
    const victoryMsg = (await page3.locator("#victoryMessage").textContent()) ?? "";
    assert(victoryTitle.includes("Helen Chufe"), `El título de victoria debe incluir el nombre: ${victoryTitle}`);
    assert(
      victoryMsg.includes("Terminales y Mazmorras") && victoryMsg.includes("Modo fácil"),
      `El mensaje de victoria debe incluir juego y modo: ${victoryMsg}`,
    );
    assert(
      (await page3.locator("#victoryModal .victory-knight").count()) === 1,
      "Falta la ilustración del caballero medieval (.victory-knight) en #victoryModal",
    );
    assert(
      (await page3.locator("#victoryReplayBtn").count()) === 0 && (await page3.locator("#victoryCloseBtn").count()) === 0,
      "El modal de victoria no debe tener botón de repetir fanfarria ni de cierre",
    );

    const [downloadEasy] = await Promise.all([
      page3.waitForEvent("download", { timeout: 20000 }),
      page3.click("#victorySaveBtn"),
    ]);
    // El modal debe permanecer visible tras guardar para corrección rápida en clase
    assert(
      (await page3.locator("#victoryModal:not(.is-hidden)").count()) === 1,
      "El modal de victoria debe permanecer fijo tras pulsar Guardar partida (.zip)",
    );
    assert(
      downloadEasy.suggestedFilename() === "Terminales_Y_Mazmorras_Helen_Chufe.zip",
      `Nombre de descarga Modo Fácil inesperado: ${downloadEasy.suggestedFilename()}`,
    );
    const easyZipPath = join(tempDownloadDir, "Terminales_Y_Mazmorras_Helen_Chufe.zip");
    await downloadEasy.saveAs(easyZipPath);
    const easyEntries = unzipSync(new Uint8Array(readFileSync(easyZipPath)));
    const easyTxt = new TextDecoder("utf-8").decode(easyEntries["Terminales_Y_Mazmorras_Helen_Chufe.txt"]!);
    assert(easyTxt.includes("Dificultad:         Modo fácil (10 hitos)"), "Falta dificultad Modo fácil en informe .txt");
    assert(easyTxt.includes("[OK] 10. Completar el reto final ejecutando ./guardian"), "Falta OK del hito 10 en .txt");
    await ctx3.close();

    // --- SESIÓN 4: Cargar .zip de Modo Fácil (ES) en pestaña limpia en EN y comprobar autodetección de idioma + dificultad + 10/10 en verde ---
    const ctx4 = await browser.newContext({ acceptDownloads: true });
    const page4 = await ctx4.newPage();
    page4.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page4.on("pageerror", (err) => pageErrors.push(err.message));

    await page4.goto(`${baseUrl}?lang=en`, { waitUntil: "domcontentloaded" });
    await page4.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("Environment ready"),
      undefined,
      { timeout: 15000 },
    );
    await page4.click('[data-tab="resume"]');
    await page4.setInputFiles("#resumeZipInput", easyZipPath);
    await page4.waitForSelector("#resumePreview:not(.is-hidden)", { timeout: 5000 });
    await page4.waitForFunction(() => document.documentElement.lang === "es", undefined, { timeout: 3000 });
    const easyPreviewText = (await page4.locator("#resumePreview").textContent()) ?? "";
    assert(
      easyPreviewText.includes("Modo fácil") && easyPreviewText.includes("español"),
      `El modal de reanudación no autodetectó Modo fácil e idioma español: ${JSON.stringify(easyPreviewText)}`,
    );
    await page4.click("#startResumeBtn");
    await page4.waitForFunction(
      () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
      undefined,
      { timeout: 65000 },
    );
    await page4.waitForFunction(
      () => document.querySelectorAll("#progressPanel .progress-item.is-done").length === 10,
      undefined,
      { timeout: 10000 },
    );
    console.log("[E2E] Modo Fácil (10/10 hitos en vivo, descarga .zip y autodetección al reanudar) verificado.");
    await ctx4.close();

    assert(piiLeakRequests.length === 0, `Fuga de PII o método no-GET detectado: ${piiLeakRequests.join(", ")}`);
    assert(failedRequests.length === 0, `Peticiones HTTP fallidas: ${failedRequests.join(", ")}`);
    assert(consoleErrors.length === 0, `Errores en consola del navegador: ${consoleErrors.join(" | ")}`);
    assert(pageErrors.length === 0, `Excepciones no capturadas en página: ${pageErrors.join(" | ")}`);

    console.log("[E2E] TODAS LAS ASERCIONES SUPERADAS (0 errores, 0 fugas de privacidad).");
  } finally {
    await browser.close();
    server?.stop(true);
    rmSync(tempDownloadDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
