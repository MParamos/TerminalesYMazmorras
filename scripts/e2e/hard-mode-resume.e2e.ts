/**
 * @file E2E specification for resuming a Hard Mode `.zip` checkpoint:
 * verifies the loading modal progress markers, automatic milestone ticks,
 * preserved dungeon map visited rooms, restored POSIX user/`PWD`/`$I`/`$HP`,
 * localized French re-export filename, and accumulated multi-session transcript.
 */

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { buildSaveZip } from "../../web/src/domain/zipArchiveCodec";
import type { AuditReport } from "../../web/src/domain/types";
import { assert, PROJECT_ROOT, runStandaloneSpec, type E2eSpec } from "./helpers";

/** Builds a realistic Day-1 Hard Mode save `.zip` fixture from `game-src/entrada`. */
async function buildHardResumeFixtureZip(destZipPath: string): Promise<void> {
  const workDir = mkdtempSync(join(tmpdir(), "bashcrawl-e2e-fixture-"));
  try {
    const homeDir = join(workDir, "home");
    const entradaDir = join(homeDir, "terminales y mazmorras/entrada");
    mkdirSync(join(homeDir, "terminales y mazmorras"), { recursive: true });
    cpSync(join(PROJECT_ROOT, "game-src/entrada"), entradaDir, { recursive: true });

    const hiddenCapilla = join(entradaDir, ".capilla");
    const visibleCapilla = join(entradaDir, "capilla");
    if (existsSync(hiddenCapilla) && !existsSync(visibleCapilla)) {
      renameSync(hiddenCapilla, visibleCapilla);
    } else if (!existsSync(visibleCapilla)) {
      mkdirSync(visibleCapilla, { recursive: true });
    }

    writeFileSync(join(entradaDir, "sotano/Aitor Tilla estuvo aquí"), "Saludos desde España con pingüino\n", "utf8");
    writeFileSync(join(homeDir, ".bash_history"), "#1795470900\ncd sotano\n#1795470910\n./tesoro\n", "utf8");
    writeFileSync(
      join(homeDir, ".bashcrawl_session.env"),
      "SAVED_PWD='/home/aitor_tilla_4esob/terminales y mazmorras/entrada/sotano'\nI='espada'\nHP='18'\n",
      "utf8",
    );
    writeFileSync(join(homeDir, ".bashcrawl_inv"), "espada,\n", "utf8");
    writeFileSync(
      join(homeDir, ".bashcrawl_pwd"),
      "/home/aitor_tilla_4esob/terminales y mazmorras/entrada/sotano\n",
      "utf8",
    );
    writeFileSync(join(homeDir, ".bashcrawl_visited"), ".\nsotano\nsotano/armeria\n", "utf8");

    const tarRes = spawnSync(
      "tar",
      [
        "-czf",
        "-",
        "-C",
        homeDir,
        "terminales y mazmorras/entrada",
        ".bash_history",
        ".bashcrawl_session.env",
        ".bashcrawl_inv",
        ".bashcrawl_pwd",
        ".bashcrawl_visited",
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    assert(tarRes.status === 0, `No se pudo empaquetar tar.gz de fixture: ${tarRes.stderr?.toString()}`);

    const audit: AuditReport = {
      difficulty: "hard",
      lang: "es",
      currentRoom: "sotano",
      visitedRooms: ["", "sotano", "sotano/armeria"],
      loot: {
        loot_1: { inEntrada: false, inOrigin: true },
        loot_2: { inEntrada: false, inOrigin: true },
        loot_3: { inEntrada: false, inOrigin: true },
        loot_4: { inEntrada: false, inOrigin: true },
      },
      mural: { inEntrada: false, inOrigin: true },
      bombsRemaining: [],
      signatures: [{ path: "sotano/Aitor Tilla estuvo aquí", content: "Saludos desde España con pingüino\n" }],
      milestones: {
        capillaVisible: true,
        bovedaVisible: false,
        notaVisible: false,
        estatuaDestruida: false,
        monstruoDerrotado: false,
        orbe2Creado: false,
        orbe3Creado: false,
        pocionCopiada: false,
        tamborEliminado: false,
        magoOscuro: false,
        fosoFin: false,
        armaduraCreada: false,
        portalCamara: false,
        portalGrieta: false,
        firmaBiblioteca: false,
        firmaLaboratorio: false,
        firmaFoso: false,
        haraposRecogidos: false,
        pinguinoAlimentado: false,
        vidrioBendecido: false,
        robotEnsamblado: false,
        robotDerrotado: false,
        robotMataAlumno: false,
      },
      treeText: ".\n",
      historyCommands: ["cd sotano", "./tesoro"],
      rawHistoryText: "#1795470900\ncd sotano\n#1795470910\n./tesoro\n",
      sessionEnvText: "SAVED_PWD='/home/aitor_tilla_4esob/terminales y mazmorras/entrada/sotano'\nI='espada'\nHP='18'\n",
      checkpointTarGzBytes: new Uint8Array(tarRes.stdout),
    };

    const built = await buildSaveZip({
      student: { firstName: "Aitor", lastName: "Tilla", group: "4º ESO B" },
      posixUsername: "aitor_tilla_4esob",
      difficulty: "hard",
      lang: "es",
      audit,
      sessionStartedAtIso: "2026-12-01T10:00:00.000Z",
      savedAtIso: "2026-12-01T10:15:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "DIA1:aitor_tilla_4esob|/usr/bin/nano",
    });
    writeFileSync(destZipPath, built.zipBytes);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export const hardModeResumeSpec: E2eSpec = {
  name: "hard-mode-resume",
  async run(env) {
    const zip1Path = join(env.tempDownloadDir, "Terminales_Y_Mazmorras_Aitor_Tilla.zip");
    await buildHardResumeFixtureZip(zip1Path);
    const zip1Entries = unzipSync(new Uint8Array(readFileSync(zip1Path)));

    await env.withTrackedPage(
      async (page, tracker) => {
        await page.goto(env.baseUrl, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(
          () => document.getElementById("vmStatusBadge")?.textContent?.includes("Entorno listo"),
          undefined,
          { timeout: 15000 },
        );
        await page.click('[data-tab="resume"]');
        await page.setInputFiles("#resumeZipInput", zip1Path);
        await page.waitForSelector("#resumePreview:not(.is-hidden)", { timeout: 5000 });

        const tResumeStart = Date.now();
        await page.click("#startResumeBtn");
        await page.waitForSelector("#loadingModal:not(.is-hidden)", { timeout: 5000 });
        const markerCount = await page.locator("#loadingModalMarkers .loading-marker").count();
        assert(markerCount >= 4, `Se esperaban separadores de hitos en #loadingModal, encontrados: ${markerCount}`);

        try {
          await page.waitForFunction(
            () => document.getElementById("vmStatusBadge")?.textContent?.includes("En línea"),
            undefined,
            { timeout: 65000 },
          );
          await page.waitForSelector("#loadingModal", { state: "hidden", timeout: 5000 });
          await page.waitForSelector('#progressPanel .progress-item[data-milestone="capilla"].is-done', {
            timeout: 5000,
          });
          console.log(
            `[E2E] Reanudación con modal de carga y ticks automáticos completada en ${Date.now() - tResumeStart} ms`,
          );
        } catch (err) {
          const badge = await page.locator("#vmStatusBadge").textContent();
          const modalErr = await page.locator("#sessionModalError").textContent();
          throw new Error(
            `Fallo reanudando en hard-mode-resume tras ${Date.now() - tResumeStart}ms. badge="${badge}" modalErr="${modalErr}" consoleErrors=${JSON.stringify(tracker.consoleErrors)} original=${err}`,
          );
        }

        // Verify the dungeon map retains previously visited rooms after resuming.
        await page.click("#mapBtn");
        await page.waitForSelector("#mapModal:not(.is-hidden)", { timeout: 3000 });
        await page.waitForSelector('#mapModal .map-item[data-room-id="sotano"] > details > summary.map-node--current', {
          timeout: 5000,
        });
        await page.waitForSelector(
          '#mapModal .map-item[data-room-id="sotano/armeria"] > details > summary.map-node--visited',
          { timeout: 5000 },
        );
        await page.click("#mapModal [data-close-map]");
        await page.waitForSelector("#mapModal", { state: "hidden", timeout: 3000 });

        const expectedResumeLine =
          "CONTINUADO_DIA_2:aitor_tilla_4esob|/home/aitor_tilla_4esob/terminales y mazmorras/entrada/sotano|espada|18";
        await page.locator(".xterm-helper-textarea").focus();
        await page.keyboard.type('echo "CONTINUADO_DIA_2:$(whoami)|$PWD|$I|$HP"\n', { delay: 12 });
        await page
          .waitForFunction(
            (expected) => (document.querySelector(".xterm-rows")?.textContent ?? "").includes(expected),
            expectedResumeLine,
            { timeout: 10000 },
          )
          .catch(() => {});
        await page.waitForTimeout(300);

        await page.click('#appFooter .flag-btn[data-lang="fr"]');
        await page.waitForFunction(() => document.documentElement.lang === "fr", undefined, { timeout: 3000 });

        const [download2] = await Promise.all([
          page.waitForEvent("download", { timeout: 20000 }),
          page.click("#saveZipBtn"),
        ]);
        assert(
          download2.suggestedFilename() === "Donjons_Et_Terminaux_Aitor_Tilla.zip",
          `Nombre de descarga traducido FR inesperado: ${download2.suggestedFilename()}`,
        );

        const zip2Path = join(env.tempDownloadDir, "Donjons_Et_Terminaux_Aitor_Tilla.zip");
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
        console.log("[E2E] hard-mode-resume (restauración, mapa, variables y descarga FR) verificado.");
      },
      { assertNoPii: /aitor|tilla/i },
    );
  },
};

if (import.meta.main) {
  runStandaloneSpec(hardModeResumeSpec).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
