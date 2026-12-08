/**
 * @file E2E specification for the Hard Mode simulator lifecycle:
 * snapshot boot time, personalized Linux user creation, UTF-8 signature files,
 * accordion dungeon map state persistence, partial `.zip` save verification,
 * dungeon reset modal, live mid-game language switching (ES/EN/FR), and zero PII leaks.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { assert, runStandaloneSpec, type E2eSpec } from "./helpers";

/** End-to-end verification of a Hard Mode session from boot through reset and live i18n. */
export const hardModeLifecycleSpec: E2eSpec = {
  name: "hard-mode-lifecycle",
  async run(env) {
    await env.withTrackedPage(
      async (page, tracker) => {
        await page.goto(env.baseUrl, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(
          () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
          undefined,
          { timeout: 15000 },
        );

        await page.click('.difficulty-card[data-difficulty="hard"]');
        await page.fill("#studentFirstName", "Aitor");
        await page.fill("#studentLastName", "Tilla");
        await page.fill("#studentGroup", "4º ESO B");

        const tStart = Date.now();
        await page.click("#startNewBtn");
        try {
          await page.waitForFunction(
            () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
            undefined,
            { timeout: 20000 },
          );
        } catch (err) {
          const badge = await page.locator("#vmStatusBadge").textContent();
          const modalErr = await page.locator("#sessionModalError").textContent();
          const rows = (await page.locator(".xterm-rows").textContent()) ?? "";
          throw new Error(
            `Fallo arrancando hard-mode tras ${Date.now() - tStart}ms. badge="${badge}" modalErr="${modalErr}" consoleErrors=${JSON.stringify(tracker.consoleErrors)} rowsTail=${JSON.stringify(rows.slice(-400))} original=${err}`,
          );
        }
        const bootMs = Date.now() - tStart;
        console.log(`[E2E] Arranque desde snapshot + usuario personalizado en Chromium real: ${bootMs} ms`);
        assert(bootMs < 18000, `El arranque superó el umbral permitido: ${bootMs} ms`);

        await page.locator(".xterm-helper-textarea").focus();
        await page.keyboard.type('echo "DIA1:$(whoami)|$(command -v nano)" && cd sotano/armeria\n', { delay: 12 });
        await page.waitForFunction(
          () => (document.querySelector(".xterm-rows")?.textContent ?? "").includes("/entrada/sotano/armeria$"),
          undefined,
          { timeout: 15000 },
        );
        await page.keyboard.type("cd .. && ./tesoro && rm bomba.txt && export I=espada HP=18\n", { delay: 12 });
        await page.waitForFunction(
          () => (document.querySelector(".xterm-rows")?.textContent ?? "").includes("/entrada/sotano$"),
          undefined,
          { timeout: 15000 },
        );
        await page.keyboard.type('cat > "Aitor Tilla estuvo aquí"\n', { delay: 12 });
        await page.waitForTimeout(300);
        await page.keyboard.type("Saludos desde España con pingüino\n", { delay: 12 });
        await page.waitForTimeout(200);
        await page.keyboard.press("Control+d");
        await page.waitForTimeout(800);

        const progressItemCount = await page.locator("#progressPanel .progress-item").count();
        assert(progressItemCount === 25, `Se esperaban 25 hitos en #progressPanel, encontrados: ${progressItemCount}`);
        await page.waitForSelector('#progressPanel .progress-item[data-milestone="capilla"].is-done', {
          timeout: 15000,
        });
        const capillaMark = (
          await page.locator('#progressPanel .progress-item[data-milestone="capilla"] .progress-mark').textContent()
        )?.trim();
        assert(capillaMark === "✔", `Se esperaba tic verde ✔ en capilla, encontrado: ${JSON.stringify(capillaMark)}`);

        // Capture the DOM node for the capilla milestone to verify that opening #mapBtn
        // (an unchanged STATUS poll) does not tear down or rebuild #progressPanel.
        await page.evaluate(() => {
          (window as unknown as Record<string, unknown>).__capillaNodeBefore = document.querySelector(
            '#progressPanel .progress-item[data-milestone="capilla"]',
          );
        });

        // Verify the accordion dungeon map modal.
        await page.click("#mapBtn");
        await page.waitForSelector("#mapModal:not(.is-hidden)", { timeout: 3000 });
        await page.waitForSelector('#mapModal .map-item[data-room-id="sotano"] > details > summary.map-node--current', {
          timeout: 5000,
        });
        const sameProgressNode = await page.evaluate(
          () =>
            document.querySelector('#progressPanel .progress-item[data-milestone="capilla"]') ===
            (window as unknown as Record<string, unknown>).__capillaNodeBefore,
        );
        assert(sameProgressNode, "#progressPanel reconstruyó el DOM pese a no haber cambios en STATUS");
        await page.waitForSelector(
          '#mapModal .map-item[data-room-id="sotano/armeria"] > details > summary.map-node--visited',
          { timeout: 5000 },
        );
        await page.click("#mapCollapseAllBtn");
        assert(
          (await page.locator('#mapModal details.map-accordion[data-accordion-id="sotano"][open]').count()) === 0,
          "Contraer todo debería plegar el acordeón de sotano",
        );
        await page.click("#mapExpandAllBtn");
        assert(
          (await page.locator('#mapModal details.map-accordion[data-accordion-id="sotano"][open]').count()) === 1,
          "Expandir todo debería desplegar el acordeón de sotano",
        );
        // Verify capture-phase toggle event delegation preserves collapsed branches across modal re-opens.
        await page.click('#mapModal details.map-accordion[data-accordion-id="sotano"] > summary');
        assert(
          (await page.locator('#mapModal details.map-accordion[data-accordion-id="sotano"][open]').count()) === 0,
          "El clic en summary de sotano debería plegar la rama",
        );
        await page.click("#mapModal [data-close-map]");
        await page.waitForSelector("#mapModal", { state: "hidden", timeout: 3000 });
        await page.click("#mapBtn");
        await page.waitForSelector("#mapModal:not(.is-hidden)", { timeout: 3000 });
        assert(
          (await page.locator('#mapModal details.map-accordion[data-accordion-id="sotano"][open]').count()) === 0,
          "La rama plegada debe mantenerse plegada tras reabrir el mapa",
        );
        await page.click("#mapExpandAllBtn");
        assert(
          (await page.locator('#mapModal .map-item[data-room-id="grieta"]').count()) === 0,
          "El mapa NO debería mostrar .grieta mientras el usuario no haya entrado en ella",
        );
        await page.click("#mapModal [data-close-map]");
        await page.waitForSelector("#mapModal", { state: "hidden", timeout: 3000 });

        // Save the session (.zip) and validate the grading report plus internal checkpoint files.
        const [download1] = await Promise.all([
          page.waitForEvent("download", { timeout: 20000 }),
          page.click("#saveZipBtn"),
        ]);
        assert(
          download1.suggestedFilename() === "Terminales_Y_Mazmorras_Aitor_Tilla.zip",
          `Nombre de descarga inesperado: ${download1.suggestedFilename()}`,
        );

        const zip1Path = join(env.tempDownloadDir, "Terminales_Y_Mazmorras_Aitor_Tilla.zip");
        await download1.saveAs(zip1Path);
        const zip1Entries = unzipSync(new Uint8Array(readFileSync(zip1Path)));

        assert(
          zip1Entries["Terminales_Y_Mazmorras_Aitor_Tilla.txt"],
          "Falta Terminales_Y_Mazmorras_Aitor_Tilla.txt en el ZIP",
        );
        assert(zip1Entries["partida/estado.json"], "Falta partida/estado.json en el ZIP");
        assert(zip1Entries["partida/visitadas"], "Falta partida/visitadas en el ZIP");
        const visited1Text = new TextDecoder("utf-8").decode(zip1Entries["partida/visitadas"]!);
        assert(
          visited1Text.includes("sotano/armeria"),
          `Falta sotano/armeria en partida/visitadas: ${JSON.stringify(visited1Text)}`,
        );
        assert(
          zip1Entries["partida/entrada/sotano/Aitor Tilla estuvo aquí"],
          "Falta la firma UTF-8 dentro de partida/entrada/sotano/",
        );

        const txt1 = new TextDecoder("utf-8").decode(zip1Entries["Terminales_Y_Mazmorras_Aitor_Tilla.txt"]!);
        assert(txt1.includes("TERMINALES Y MAZMORRAS"), "Falta título Terminales y Mazmorras en .txt");
        assert(
          txt1.includes("Usuario terminal:   aitor_tilla_4esob"),
          "Falta usuario Linux personalizado en cabecera .txt",
        );
        assert(
          txt1.includes("DIA1:aitor_tilla_4esob|/usr/bin/nano"),
          "No se verificó whoami personalizado o nano en día 1",
        );
        assert(txt1.includes("2. ÁRBOL FINAL DE DIRECTORIOS (entrada/)"), "Falta árbol final en .txt");
        assert(txt1.includes("Aitor Tilla estuvo aquí"), "Falta la firma UTF-8 en .txt");
        assert(txt1.includes("Saludos desde España con pingüino"), "Falta contenido de firma en .txt");

        // Test dungeon reset via custom confirmation modal and live mid-game language switching.
        await page.click("#resetBtn");
        await page.click("[data-reset-confirm]");
        await page.waitForFunction(
          () => document.getElementById("vmStatusBadge")?.textContent?.includes("Listo en entrada/"),
          undefined,
          { timeout: 25000 },
        );
        await page.waitForFunction(
          () => (document.querySelector(".xterm-rows")?.textContent ?? "").includes("aitor_tilla_4esob@simulador:"),
          undefined,
          { timeout: 5000 },
        );

        for (const [lang, expectedHost, expectedCookies] of [
          ["en", "simulator", "Umami"],
          ["fr", "simulateur", "Umami"],
        ] as const) {
          await page.click(`#appFooter .flag-btn[data-lang="${lang}"]`);
          await page.waitForFunction((target) => document.documentElement.lang === target, lang, { timeout: 3000 });
          const bannerVisible = (await page.locator("#langMismatchBanner:not(.is-hidden)").count()) === 1;
          assert(
            bannerVisible,
            `El banner rojo de idioma debería aparecer al cambiar a ${lang} en mitad de partida`,
          );
          const localizedBottom = (await page.locator("#appFooter .footer-bottom").textContent()) ?? "";
          assert(
            localizedBottom.includes(expectedCookies),
            `El aviso de cookies del footer no se tradujo a ${lang}: ${JSON.stringify(localizedBottom)}`,
          );
          await page.locator(".xterm-helper-textarea").focus();
          const deadline = Date.now() + 15000;
          let matched = false;
          while (Date.now() < deadline) {
            await page.waitForTimeout(450);
            await page.keyboard.press("Enter");
            await page.waitForTimeout(350);
            const rowsText = (await page.locator(".xterm-rows").textContent()) ?? "";
            if (rowsText.includes(`aitor_tilla_4esob@${expectedHost}:`)) {
              matched = true;
              break;
            }
          }
          if (!matched) {
            const currentLang = await page.evaluate(() => document.documentElement.lang);
            const badge = await page.locator("#vmStatusBadge").textContent();
            const rows = (await page.locator(".xterm-rows").textContent()) ?? "";
            throw new Error(
              `No apareció @${expectedHost} tras cambiar a ${lang}. lang="${currentLang}" badge="${badge}" rowsTail=${JSON.stringify(rows.slice(-400))}`,
            );
          }
        }
        console.log("[E2E] hard-mode-lifecycle (UTF-8, mapa, ZIP parcial, reset y prompt multilingüe) verificado.");
      },
      { assertNoPii: /aitor|tilla/i },
    );
  },
};

if (import.meta.main) {
  runStandaloneSpec(hardModeLifecycleSpec).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
