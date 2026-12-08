/**
 * @file E2E specification covering the full Easy Mode playthrough, victory modal,
 * `.zip` save download, and automatic mode/language detection on resume.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { assert, runStandaloneSpec, type E2eSpec } from "./helpers";

/** Plays Easy Mode to 10/10 completion, exports the save ZIP, and resumes it from an EN page. */
export const easyModeVictoryAndResumeSpec: E2eSpec = {
  name: "easy-mode-victory-and-resume",
  async run(env) {
    const easyZipPath = join(env.tempDownloadDir, "Terminales_Y_Mazmorras_Helen_Chufe.zip");

    // Phase 1: Boot Easy Mode in Spanish, complete all 10 milestones, verify victory modal, and download ZIP.
    await env.withTrackedPage(async (page) => {
      await page.goto(env.baseUrl, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
        undefined,
        { timeout: 15000 },
      );
      await page.fill("#studentFirstName", "Helen");
      await page.fill("#studentLastName", "Chufe");
      await page.fill("#studentGroup", "4º ESO A");
      await page.click("#startNewBtn");
      await page.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
        undefined,
        { timeout: 25000 },
      );

      assert(
        (await page.locator("#progressPanel .progress-item").count()) === 10,
        "En Modo fácil #progressPanel debe mostrar exactamente 10 hitos",
      );

      await page.locator(".xterm-helper-textarea").focus();
      await page.keyboard.type(
        'rm trampa.txt && mkdir refugio && cd pasillo && rmdir sala_vacia && printf "s\\n" | ./cofre && cd ../galeria && cp cuadro.txt .. && mv llave.txt .. && cd .. && mv .secreto secreto && cd secreto && echo DRAGON > clave.txt && echo "Helen Chufe" > firma.txt && printf "s\\n" | ./guardian\n',
        { delay: 8 },
      );
      await page.waitForFunction(
        () => document.querySelectorAll("#progressPanel .progress-item.is-done").length === 10,
        undefined,
        { timeout: 20000 },
      );

      await page.waitForSelector("#victoryModal:not(.is-hidden)", { timeout: 5000 });
      const victoryTitle = (await page.locator("#victoryModalTitle").textContent()) ?? "";
      const victoryMsg = (await page.locator("#victoryMessage").textContent()) ?? "";
      assert(victoryTitle.includes("Helen Chufe"), `El título de victoria debe incluir el nombre: ${victoryTitle}`);
      assert(
        victoryMsg.includes("Terminales y Mazmorras") && victoryMsg.includes("Modo fácil"),
        `El mensaje de victoria debe incluir juego y modo: ${victoryMsg}`,
      );
      assert(
        (await page.locator("#victoryModal .victory-knight").count()) === 1,
        "Falta la ilustración del caballero medieval (.victory-knight) en #victoryModal",
      );
      assert(
        (await page.locator("#victoryReplayBtn").count()) === 0 &&
          (await page.locator("#victoryCloseBtn").count()) === 0,
        "El modal de victoria no debe tener botón de repetir fanfarria ni de cierre",
      );

      const [downloadEasy] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        page.click("#victorySaveBtn"),
      ]);
      assert(
        (await page.locator("#victoryModal:not(.is-hidden)").count()) === 1,
        "El modal de victoria debe permanecer fijo tras pulsar Guardar partida (.zip)",
      );
      assert(
        downloadEasy.suggestedFilename() === "Terminales_Y_Mazmorras_Helen_Chufe.zip",
        `Nombre de descarga Modo Fácil inesperado: ${downloadEasy.suggestedFilename()}`,
      );
      await downloadEasy.saveAs(easyZipPath);
      const easyEntries = unzipSync(new Uint8Array(readFileSync(easyZipPath)));
      const easyTxt = new TextDecoder("utf-8").decode(easyEntries["Terminales_Y_Mazmorras_Helen_Chufe.txt"]!);
      assert(easyTxt.includes("Dificultad:         Modo fácil (10 hitos)"), "Falta dificultad Modo fácil en informe .txt");
      assert(easyTxt.includes("[OK] 10. Completar el reto final ejecutando ./guardian"), "Falta OK del hito 10 en .txt");
    });

    // Phase 2: Open the simulator in English, load the Spanish Easy Mode ZIP, and verify auto-detection + restore.
    await env.withTrackedPage(async (page) => {
      await page.goto(`${env.baseUrl}?lang=en`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("Environment ready"),
        undefined,
        { timeout: 15000 },
      );
      await page.click('[data-tab="resume"]');
      await page.setInputFiles("#resumeZipInput", easyZipPath);
      await page.waitForSelector("#resumePreview:not(.is-hidden)", { timeout: 5000 });
      await page.waitForFunction(() => document.documentElement.lang === "es", undefined, { timeout: 3000 });
      const easyPreviewText = (await page.locator("#resumePreview").textContent()) ?? "";
      assert(
        easyPreviewText.includes("Modo fácil") && easyPreviewText.includes("español"),
        `El modal de reanudación no autodetectó Modo fácil e idioma español: ${JSON.stringify(easyPreviewText)}`,
      );
      await page.click("#startResumeBtn");
      await page.waitForFunction(
        () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
        undefined,
        { timeout: 65000 },
      );
      await page.waitForFunction(
        () => document.querySelectorAll("#progressPanel .progress-item.is-done").length === 10,
        undefined,
        { timeout: 10000 },
      );
      console.log("[E2E] easy-mode-victory-and-resume (10/10 hitos, victoria, descarga y autodetección) verificado.");
    });
  },
};

if (import.meta.main) {
  runStandaloneSpec(easyModeVictoryAndResumeSpec).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
