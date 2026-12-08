/**
 * @file E2E specification for the local batch submission grader (`/corrector` and `/corrector/`):
 * verifies mixed Easy/Hard/corrupt ZIP ingestion, duplicate detection, custom teacher labels,
 * Andalusia 4º ESO Digitalization competency grading, CSV export, footer parity, reactive
 * ES/EN/FR translation with preserved accordion state, and zero browser storage or PII leaks.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "fflate";
import { getGamePathsForLang } from "../../shared/gameManifest";
import { buildPosixTar, type TarEntry } from "../../web/src/domain/posixTar";
import type { AuditReport, GameDifficulty, MilestoneStatus, StudentProfile, SupportedLang } from "../../web/src/domain/types";
import { buildSaveZip } from "../../web/src/domain/zipArchiveCodec";
import { assert, runStandaloneSpec, type E2eSpec } from "./helpers";

const enc = new TextEncoder();

/** Returns a zeroed-out Hard Mode milestone object for synthetic save fixtures. */
function emptyMilestones(): MilestoneStatus {
  return {
    capillaVisible: false,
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
  };
}

/** Synthesizes a valid student submission `.zip` on disk using `buildSaveZip`. */
async function createSampleZipFile(params: {
  outPath: string;
  student: StudentProfile;
  difficulty: GameDifficulty;
  lang: SupportedLang;
  dirs: string[];
  files: Record<string, string>;
  historyLines: string[];
}): Promise<void> {
  const { gameDir, entradaPrefix } = getGamePathsForLang(params.lang);
  const tarEntries: TarEntry[] = [
    { name: gameDir, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    { name: entradaPrefix, type: "dir", mode: 0o755, content: new Uint8Array(0) },
  ];
  for (const dir of params.dirs) {
    tarEntries.push({ name: `${entradaPrefix}/${dir}`, type: "dir", mode: 0o755, content: new Uint8Array(0) });
  }
  for (const [rel, content] of Object.entries(params.files)) {
    tarEntries.push({ name: `${entradaPrefix}/${rel}`, type: "file", mode: 0o644, content: enc.encode(content) });
  }
  const rawHistory = params.historyLines.map((line, i) => `#${1795470900 + i * 15}\n${line}`).join("\n") + "\n";
  const sessionEnv = `SAVED_PWD='/home/student/${entradaPrefix}'\nI=\nHP=15\n`;
  tarEntries.push({ name: ".bash_history", type: "file", mode: 0o600, content: enc.encode(rawHistory) });
  tarEntries.push({ name: ".bashcrawl_session.env", type: "file", mode: 0o644, content: enc.encode(sessionEnv) });
  tarEntries.push({ name: ".bashcrawl_visited", type: "file", mode: 0o644, content: enc.encode(".\n") });

  const audit: AuditReport = {
    difficulty: params.difficulty,
    lang: params.lang,
    currentRoom: "",
    visitedRooms: [""],
    loot: {
      loot_1: { inEntrada: false, inOrigin: false },
      loot_2: { inEntrada: false, inOrigin: false },
      loot_3: { inEntrada: false, inOrigin: false },
      loot_4: { inEntrada: false, inOrigin: false },
    },
    mural: { inEntrada: false, inOrigin: false },
    bombsRemaining: [],
    signatures: [],
    milestones: emptyMilestones(),
    treeText: ".\n",
    historyCommands: params.historyLines,
    rawHistoryText: rawHistory,
    sessionEnvText: sessionEnv,
    checkpointTarGzBytes: gzipSync(buildPosixTar(tarEntries)),
  };

  const built = await buildSaveZip({
    student: params.student,
    difficulty: params.difficulty,
    lang: params.lang,
    audit,
    sessionStartedAtIso: "2026-12-08T10:00:00.000Z",
    savedAtIso: "2026-12-08T10:12:00.000Z",
    priorTranscript: "",
    currentRawTranscript: "ok",
  });
  writeFileSync(params.outPath, built.zipBytes);
}

/** End-to-end suite exercising the batch grader UI, competency evaluation, exports, and i18n. */
export const correctorSpec: E2eSpec = {
  name: "corrector",
  async run(env) {
    const easyZipPath = join(env.tempDownloadDir, "esther_facil.zip");
    const hardZipPath = join(env.tempDownloadDir, "hugo_dificil.zip");
    const corruptZipPath = join(env.tempDownloadDir, "archivo_corrupto.zip");

    await createSampleZipFile({
      outPath: easyZipPath,
      student: { firstName: "Esther", lastName: "Colero", group: "4ESO-A" },
      difficulty: "easy",
      lang: "es",
      dirs: ["refugio", "pasillo", "galeria", "secreto"],
      files: {
        "pasillo/tesoro_cofre.txt": "oro\n",
        "cuadro.txt": "obra\n",
        "galeria/cuadro.txt": "obra\n",
        "llave.txt": "llave\n",
        "secreto/clave.txt": "dragon\n",
        "secreto/firma.txt": "Esther Colero\n",
        "secreto/victoria.txt": "ok\n",
      },
      historyLines: [
        "rm trampa.txt",
        "mkdir refugio",
        "cd pasillo",
        "rmdir sala_vacia",
        "./cofre",
        "cp cuadro.txt ..",
        "mv llave.txt ..",
        "mv .secreto secreto",
        "echo dragon > clave.txt",
        "./guardian",
      ],
    });

    await createSampleZipFile({
      outPath: hardZipPath,
      student: { firstName: "Hugo", lastName: "First", group: "4ESO-B" },
      difficulty: "hard",
      lang: "en",
      dirs: ["cellar", "cellar/armoury", "cellar/armoury/chamber", "chapel"],
      files: {
        "loot_1.txt": "gold\n",
        "wall_message.txt": "msg\n",
        "cellar/armoury/chamber/wall_message.txt": "msg\n",
        "cellar/armoury/chamber/pieces": "broken\n",
      },
      historyLines: Array.from({ length: 28 }, (_, i) => `cmd_${i}`),
    });

    writeFileSync(corruptZipPath, "not-a-valid-zip", "utf8");

    const baseNoSlash = env.baseUrl.replace(/\/+$/, "");

    await env.withTrackedPage(
      async (page) => {
        // Verify access at both `/corrector` and `/corrector/`.
        for (const correctorUrl of [`${baseNoSlash}/corrector`, `${baseNoSlash}/corrector/`]) {
          const res = await page.goto(correctorUrl, { waitUntil: "domcontentloaded" });
          assert(res && res.status() === 200, `Estado HTTP inesperado en ${correctorUrl}: ${res?.status()}`);
          const headers = await res.allHeaders();
          assert(headers["x-content-type-options"] === "nosniff", `Falta nosniff en ${correctorUrl}`);
          const title = await page.title();
          assert(title.includes("Corrector Masivo"), `Título inesperado en ${correctorUrl}: ${title}`);
        }

        const getFilterTexts = async () =>
          (await page.locator(".filter-chip[data-filter]").allTextContents()).map((txt) => txt.trim());

        assert(
          (await getFilterTexts()).join(" | ") ===
            "Todos (0) | Modo Fácil (0) | Modo Difícil (0) | Con alertas (0) | Con error (0)",
          `Contadores iniciales inesperados: ${JSON.stringify(await getFilterTexts())}`,
        );

        // Upload a mixed batch (Easy + Hard + corrupt ZIP) in a single operation.
        await page.setInputFiles("#zipFilesInput", [easyZipPath, hardZipPath, corruptZipPath]);
        await page.waitForSelector("#tableWrapper:not(.is-hidden)", { timeout: 5000 });

        assert((await page.locator("#resultsBody tr.submission-row").count()) === 3, "Se esperaban 3 filas en el lote");
        assert(
          (await getFilterTexts()).join(" | ") ===
            "Todos (2) | Modo Fácil (1) | Modo Difícil (1) | Con alertas (0) | Con error (1)",
          `Contadores tras primera tanda inesperados: ${JSON.stringify(await getFilterTexts())}`,
        );

        // Append a second batch and verify filter counters update live (including duplicate ZIP detection).
        await page.setInputFiles("#zipFilesInput", [easyZipPath]);
        await page.waitForFunction(() => document.querySelectorAll("#resultsBody tr.submission-row").length === 4, undefined, {
          timeout: 5000,
        });
        assert((await page.locator("#resultsBody tr.submission-row").count()) === 4, "Se esperaban 4 filas tras segunda tanda");
        assert(
          (await getFilterTexts()).join(" | ") ===
            "Todos (3) | Modo Fácil (2) | Modo Difícil (1) | Con alertas (2) | Con error (1)",
          `Contadores tras segunda tanda inesperados: ${JSON.stringify(await getFilterTexts())}`,
        );

        // Remove the duplicate row to continue with the clean 3-submission batch.
        await page.locator("#resultsBody tr.submission-row").last().locator("[data-remove-id]").click();
        assert(
          (await getFilterTexts()).join(" | ") ===
            "Todos (2) | Modo Fácil (1) | Modo Difícil (1) | Con alertas (0) | Con error (1)",
          `Contadores tras eliminar fila inesperados: ${JSON.stringify(await getFilterTexts())}`,
        );

        const summaryText = (await page.locator("#summaryStrip").textContent()) ?? "";
        assert(
          summaryText.includes("1 Fácil") && summaryText.includes("1 Difícil") && summaryText.includes("1 error"),
          `Resumen mixto inesperado: ${summaryText}`,
        );

        // Assign a custom local teacher label to the first student row.
        const firstLabelInput = page.locator("#resultsBody tr.submission-row").first().locator(".teacher-label-input");
        await firstLabelInput.fill("Colero, Esther (Real 4A)");
        await firstLabelInput.blur();

        // Default "None" mode: no competency legend and no CE columns.
        assert((await page.locator("#competencyLegend:not(.is-hidden)").count()) === 0, "Con Nada la leyenda debe estar oculta");
        assert((await page.locator("#resultsHeadRow th.col-comp").count()) === 0, "Con Nada no debe haber columnas competenciales");

        // Select "4º ESO Digitalización Andalucía": reveals full legend, CE/criteria columns, and detail breakdown.
        await page.selectOption("#competencySelect", "dig-4eso-andalucia");
        await page.waitForSelector("#competencyLegend:not(.is-hidden)", { timeout: 3000 });
        const legendText = (await page.locator("#competencyLegend").textContent()) ?? "";
        assert(
          legendText.includes("Instalar y mantener sistemas operativos") &&
            legendText.includes("Identificar y resolver problemas técnicos sencillos") &&
            legendText.includes("Buscar, seleccionar y archivar información") &&
            legendText.includes("Crear, programar, integrar y reelaborar contenidos digitales"),
          `Falta texto completo de criterios en #competencyLegend: ${legendText.slice(0, 300)}`,
        );

        // Both milestone-to-CE mapping accordions must exist and start collapsed.
        const easyAccordion = page.locator('#competencyLegend details.legend-mapping-accordion[data-mapping-difficulty="easy"]');
        const hardAccordion = page.locator('#competencyLegend details.legend-mapping-accordion[data-mapping-difficulty="hard"]');
        assert((await easyAccordion.count()) === 1 && (await hardAccordion.count()) === 1, "Faltan los accordions de correspondencia fácil/difícil");
        assert((await easyAccordion.getAttribute("open")) === null, "El accordion de modo fácil debe empezar cerrado");
        assert((await hardAccordion.getAttribute("open")) === null, "El accordion de modo difícil debe empezar cerrado");

        await easyAccordion.locator("summary").click();
        assert((await easyAccordion.locator("tbody tr").count()) === 10, "El accordion de modo fácil debe listar 10 hitos");
        const easyAccText = (await easyAccordion.textContent()) ?? "";
        assert(easyAccText.includes("CE1: +25,00%"), `Falta porcentaje de aporte CE1 en modo fácil: ${easyAccText.slice(0, 250)}`);

        await hardAccordion.locator("summary").click();
        assert((await hardAccordion.locator("tbody tr").count()) === 25, "El accordion de modo difícil debe listar 25 hitos");

        const compHeaders = await page.locator("#resultsHeadRow th.col-comp").allTextContents();
        assert(
          compHeaders.join(",") === "CE1,1.2,1.3,CE2,2.2,2.3",
          `Cabeceras competenciales inesperadas: ${JSON.stringify(compHeaders)}`,
        );

        // A 10/10 Easy Mode submission must score 10.00 on both CE1 and CE2.
        const firstRowCe1 = (
          await page.locator('#resultsBody tr.submission-row').first().locator('td[data-comp-code="CE1"]').textContent()
        )?.trim();
        const firstRowCe2 = (
          await page.locator('#resultsBody tr.submission-row').first().locator('td[data-comp-code="CE2"]').textContent()
        )?.trim();
        assert(firstRowCe1 === "10.00" && firstRowCe2 === "10.00", `CE esperados 10.00 en Fácil 10/10: CE1=${firstRowCe1} CE2=${firstRowCe2}`);

        // Expand the first student's detail row: verify 10-milestone checklist, CE breakdown, and embedded .txt report.
        await page.locator("#resultsBody tr.submission-row").first().locator("[data-toggle-detail]").click();
        assert(
          (await page.locator("#resultsBody tr.detail-row .detail-check-item.is-done").count()) === 10,
          "El panel de detalles de Modo Fácil debería mostrar 10 hitos marcados en verde",
        );
        assert(
          (await page.locator("#resultsBody tr.detail-row .detail-comp-block").count()) === 2,
          "El panel de detalles debe mostrar los bloques de CE1 y CE2",
        );
        const embeddedReportDetails = page.locator("#resultsBody tr.detail-row details.detail-collapsible", {
          hasText: "Ver informe .txt incluido en el .zip",
        });
        assert((await embeddedReportDetails.count()) === 1, "Debe mostrarse el desplegable del informe .txt incluido en el .zip");
        await embeddedReportDetails.locator("summary").click();
        const embeddedReportPre = (await embeddedReportDetails.locator("pre.detail-pre").textContent()) ?? "";
        assert(
          embeddedReportPre.includes("Esther Colero"),
          `El informe .txt incrustado no muestra el contenido esperado: ${embeddedReportPre.slice(0, 200)}`,
        );

        // Filter by Hard Mode and return to All.
        await page.click('.filter-chip[data-filter="hard"]');
        assert(
          (await page.locator("#resultsBody tr.submission-row").count()) === 1,
          "El filtro Modo Difícil debe mostrar solo 1 fila",
        );
        await page.click('.filter-chip[data-filter="all"]');
        assert((await page.locator("#resultsBody tr.submission-row").count()) === 3, "El filtro Todos debe mostrar 3 filas");

        // Export CSV with competency rubric enabled and verify CE1..2.3 columns.
        const [csvDownload] = await Promise.all([
          page.waitForEvent("download", { timeout: 10000 }),
          page.click("#exportCsvBtn"),
        ]);
        assert(csvDownload.suggestedFilename().endsWith(".csv"), `CSV inesperado: ${csvDownload.suggestedFilename()}`);
        const csvPath = join(env.tempDownloadDir, csvDownload.suggestedFilename());
        await csvDownload.saveAs(csvPath);
        const csvText = await Bun.file(csvPath).text();
        assert(csvText.includes("Colero, Esther (Real 4A)"), "Falta el nombre asignado por el profesor en el CSV");
        assert(csvText.includes("Fácil (10)") && csvText.includes("Difícil (25)"), "Faltan ambos modos en el CSV");
        assert(csvText.includes(";Nota /10;CE1;1.2;1.3;CE2;2.2;2.3;"), "Faltan columnas competenciales en el CSV");
        assert(csvText.includes("10.00"), "Falta nota 10.00 en el CSV");

        // Switching back to "None" hides the legend and competency columns.
        await page.selectOption("#competencySelect", "");
        assert((await page.locator("#competencyLegend:not(.is-hidden)").count()) === 0, "Al volver a Nada debe ocultarse la leyenda");
        assert((await page.locator("#resultsHeadRow th.col-comp").count()) === 0, "Al volver a Nada deben ocultarse las columnas CE");

        // Verify footer shares brand identity, logo, license links, and contact with the simulator.
        const footerText = (await page.locator("#correctorFooter").textContent()) ?? "";
        assert(footerText.includes("Miguel Páramos"), "Falta autoría Miguel Páramos en el pie del corrector");
        assert(footerText.includes("Bashcrawl") && footerText.includes("fflate"), "Faltan atribuciones en el pie del corrector");
        assert(footerText.includes("Umami") && footerText.includes("hola@miguelparamos.com"), "Falta aviso de privacidad o contacto en el pie del corrector");
        const footerLogo = await page.locator("#correctorFooter a.footer-logo-link").evaluate((el) => ({
          href: el.getAttribute("href"),
          src: el.querySelector("img.footer-logo")?.getAttribute("src") ?? null,
        }));
        assert(
          footerLogo.href === "https://www.miguelparamos.com" && footerLogo.src === "/img/mparamos%20logo%20vectorial.svg",
          `Logo del pie inesperado en /corrector: ${JSON.stringify(footerLogo)}`,
        );

        // Test reactive ES -> EN -> FR -> ES translation via flag buttons, preserving open accordions and `?lang=`.
        await page.selectOption("#competencySelect", "dig-4eso-andalucia");
        // Open the Easy Mode accordion before switching to English to assert it stays open across re-renders.
        await page.locator('#competencyLegend details[data-mapping-difficulty="easy"] summary').click();
        assert(
          (await page.locator('#competencyLegend details[data-mapping-difficulty="easy"]').getAttribute("open")) !== null,
          "El accordion fácil debería estar abierto antes del cambio de idioma",
        );

        await page.locator("#correctorHeaderLang .flag-btn[data-lang='en']").click();
        assert(page.url().includes("lang=en"), `URL esperada con lang=en: ${page.url()}`);
        assert(
          (await page.locator('#competencyLegend details[data-mapping-difficulty="easy"]').getAttribute("open")) !== null,
          "El accordion fácil debe mantenerse abierto al cambiar a inglés",
        );
        assert(
          ((await page.locator(".corrector-title").textContent()) ?? "").includes("Batch submission grader"),
          "El título del corrector no se tradujo a inglés",
        );
        assert(
          ((await page.locator('.filter-chip[data-filter="easy"]').textContent()) ?? "").trim() === "Easy Mode (1)",
          "El chip Easy Mode no se tradujo a inglés",
        );
        assert(
          ((await page.locator("#competencyLegend").textContent()) ?? "").includes("Install and maintain operating systems"),
          "El texto de los criterios de 4º ESO no se tradujo a inglés",
        );
        assert(
          ((await page.locator('#competencyLegend details[data-mapping-difficulty="easy"] summary').textContent()) ?? "").includes(
            "Milestone – CE mapping (Easy mode)",
          ),
          "El accordion fácil no se tradujo a inglés",
        );
        assert(
          ((await page.locator("#correctorFooter").textContent()) ?? "").includes("Local teacher grader"),
          "El pie del corrector no se tradujo a inglés",
        );
        const enBackHref = (await page.locator('a[data-sim-link="true"]').last().getAttribute("href")) ?? "";
        assert(enBackHref.endsWith("?lang=en"), `El enlace de vuelta al simulador debe propagar ?lang=en: ${enBackHref}`);
        const enErrTitle =
          (await page.locator("#resultsBody tr.is-error-row .alert-badge--error").getAttribute("title")) ?? "";
        assert(
          enErrTitle.includes("not a valid .zip"),
          `El mensaje de error del ZIP corrupto debe traducirse a inglés: ${enErrTitle}`,
        );

        await page.locator("#correctorFooter .flag-btn[data-lang='fr']").click();
        assert(page.url().includes("lang=fr"), `URL esperada con lang=fr: ${page.url()}`);
        assert(
          (await page.locator('#competencyLegend details[data-mapping-difficulty="easy"]').getAttribute("open")) !== null,
          "El accordion fácil debe mantenerse abierto al cambiar a francés",
        );
        assert(
          ((await page.locator(".corrector-title").textContent()) ?? "").includes("Correcteur par lots"),
          "El título del corrector no se tradujo a francés",
        );
        assert(
          ((await page.locator('.filter-chip[data-filter="hard"]').textContent()) ?? "").trim() === "Mode Difficile (1)",
          "El chip Mode Difficile no se tradujo a francés",
        );
        assert(
          ((await page.locator("#competencyLegend").textContent()) ?? "").includes(
            "Installer et maintenir des systèmes d'exploitation",
          ),
          "El texto de los criterios de 4º ESO no se tradujo a francés",
        );
        assert(
          ((await page.locator('#competencyLegend details[data-mapping-difficulty="hard"] summary').textContent()) ?? "").includes(
            "Correspondance jalons – CE (mode difficile)",
          ),
          "El accordion difícil no se tradujo a francés",
        );
        assert(
          ((await page.locator("#correctorFooter").textContent()) ?? "").includes("Correcteur enseignant local"),
          "El pie del corrector no se tradujo a francés",
        );
        const frErrTitle =
          (await page.locator("#resultsBody tr.is-error-row .alert-badge--error").getAttribute("title")) ?? "";
        assert(
          frErrTitle.includes("n'est pas une archive .zip valide"),
          `El mensaje de error del ZIP corrupto debe traducirse a francés: ${frErrTitle}`,
        );

        await page.locator("#correctorHeaderLang .flag-btn[data-lang='es']").click();
        assert(
          ((await page.locator(".corrector-title").textContent()) ?? "").includes("Corrector masivo"),
          "El corrector no volvió correctamente a español",
        );

        // Assert zero persistent browser storage usage.
        const storage = await page.evaluate(() => ({
          local: window.localStorage.length,
          session: window.sessionStorage.length,
        }));
        assert(storage.local === 0 && storage.session === 0, "El corrector no debe escribir en localStorage/sessionStorage");

        console.log("[E2E] corrector (/corrector, lote mixto, competencias 4º ESO, leyenda, pie, i18n ES/EN/FR y CSV) verificado.");
      },
      { assertNoPii: /colero|esther|first/i },
    );
  },
};

if (import.meta.main) {
  runStandaloneSpec(correctorSpec).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
