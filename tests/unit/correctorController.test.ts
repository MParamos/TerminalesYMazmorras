/**
 * Unit tests for `web/src/corrector/correctorController.ts`.
 *
 * Exercises headless batch-grader orchestration: mixed easy/hard ZIP ingestion,
 * pre-read file-size guards, filtering and search, teacher label/note persistence
 * across clear/re-import cycles, competency framework activation, and localized CSV export.
 */

import { describe, expect, test } from "bun:test";
import { gzipSync } from "fflate";
import { CorrectorController, type IncomingZipFile } from "../../web/src/corrector/correctorController";
import { buildPosixTar, type TarEntry } from "../../web/src/domain/posixTar";
import type { AuditReport, GameDifficulty, MilestoneStatus, SupportedLang } from "../../web/src/domain/types";
import { buildSaveZip, MAX_SAVE_ZIP_BYTES } from "../../web/src/domain/zipArchiveCodec";

const enc = new TextEncoder();

const EMPTY_HARD_MILESTONES: MilestoneStatus = {
  capillaVisible: false, bovedaVisible: false, notaVisible: false, estatuaDestruida: false,
  monstruoDerrotado: false, orbe2Creado: false, orbe3Creado: false, pocionCopiada: false,
  tamborEliminado: false, magoOscuro: false, fosoFin: false, armaduraCreada: false,
  portalCamara: false, portalGrieta: false, firmaBiblioteca: false, firmaLaboratorio: false,
  firmaFoso: false, haraposRecogidos: false, pinguinoAlimentado: false, vidrioBendecido: false,
  robotEnsamblado: false, robotDerrotado: false, robotMataAlumno: false,
};

async function makeZipFile(
  fileName: string,
  opts: {
    firstName: string;
    lastName: string;
    group: string;
    difficulty: GameDifficulty;
    lang: SupportedLang;
    extraDirs?: readonly string[];
  },
): Promise<IncomingZipFile> {
  const root = opts.lang === "en" ? "dungeons and terminals" : "terminales y mazmorras";
  const entrada = opts.lang === "en" ? `${root}/entrance` : `${root}/entrada`;
  const tarEntries: TarEntry[] = [
    { name: root, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    { name: entrada, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    ...(opts.extraDirs ?? []).map((dir) => ({
      name: `${entrada}/${dir}`,
      type: "dir" as const,
      mode: 0o755,
      content: new Uint8Array(0),
    })),
    { name: ".bash_history", type: "file", mode: 0o600, content: enc.encode("ls\nmkdir refugio\n") },
    { name: ".bashcrawl_session.env", type: "file", mode: 0o644, content: enc.encode("I=\nHP=15\n") },
  ];
  const audit: AuditReport = {
    difficulty: opts.difficulty,
    lang: opts.lang,
    loot: {
      loot_1: { inEntrada: false, inOrigin: false },
      loot_2: { inEntrada: false, inOrigin: false },
      loot_3: { inEntrada: false, inOrigin: false },
      loot_4: { inEntrada: false, inOrigin: false },
    },
    mural: { inEntrada: false, inOrigin: false },
    bombsRemaining: [],
    signatures: [],
    milestones: EMPTY_HARD_MILESTONES,
    treeText: ".\n",
    historyCommands: ["ls", "mkdir refugio"],
    rawHistoryText: "ls\nmkdir refugio\n",
    sessionEnvText: "I=\nHP=15\n",
    checkpointTarGzBytes: gzipSync(buildPosixTar(tarEntries)),
  };
  const built = await buildSaveZip({
    student: { firstName: opts.firstName, lastName: opts.lastName, group: opts.group },
    difficulty: opts.difficulty,
    lang: opts.lang,
    audit,
    sessionStartedAtIso: "2026-12-08T09:00:00.000Z",
    savedAtIso: "2026-12-08T09:15:00.000Z",
    priorTranscript: "",
    currentRawTranscript: "ls\n",
  });
  return {
    name: fileName,
    size: built.zipBytes.byteLength,
    arrayBuffer: async () => built.zipBytes.buffer.slice(
      built.zipBytes.byteOffset,
      built.zipBytes.byteOffset + built.zipBytes.byteLength,
    ) as ArrayBuffer,
  };
}

describe("CorrectorController (orquestación del corrector sin navegador)", () => {
  test("gestiona ingesta mixta, límite previo de tamaño, filtros, ordenación, etiquetas persistidas y exportación localizada", async () => {
    const ctrl = new CorrectorController();

    const easyZip = await makeZipFile("ana_facil.zip", {
      firstName: "Ana",
      lastName: "Crónica",
      group: "4ESO-A",
      difficulty: "easy",
      lang: "es",
      extraDirs: ["refugio", "secreto"],
    });
    const hardZip = await makeZipFile("justin_hard.zip", {
      firstName: "Justin",
      lastName: "Case",
      group: "4ESO-B",
      difficulty: "hard",
      lang: "en",
      extraDirs: ["chapel"],
    });
    let oversizedReadCalled = false;
    const oversizedFake: IncomingZipFile = {
      name: "enorme.zip",
      size: MAX_SAVE_ZIP_BYTES + 1024 * 1024,
      arrayBuffer: async () => {
        oversizedReadCalled = true;
        return new ArrayBuffer(0);
      },
    };

    const res = await ctrl.ingestFiles([easyZip, hardZip, oversizedFake], "es");
    expect(oversizedReadCalled).toBe(false);
    expect(res).toEqual({ added: 3, total: 3, validCount: 2 });
    expect(ctrl.getFilterCounts()).toEqual({ all: 2, easy: 1, hard: 1, warnings: 0, errors: 1 });

    // Filtering and search
    ctrl.setFilter("hard");
    expect(ctrl.getVisibleSubmissions("es").length).toBe(1);
    ctrl.setFilter("all");
    ctrl.setSearchQuery("crónica");
    expect(ctrl.getVisibleSubmissions("es").length).toBe(1);
    ctrl.setSearchQuery("");

    // Label/notes editing and JSON export/import
    const firstId = ctrl.getSubmissions()[0]!.id;
    ctrl.updateTeacherLabel(firstId, "Crónica, Ana (Lista Real)");
    ctrl.updateTeacherNotes(firstId, "Excelente trabajo");
    ctrl.toggleDetail(firstId);
    expect(ctrl.isExpanded(firstId)).toBe(true);

    const exportedLabels = ctrl.exportLabelsJson();
    ctrl.setFrameworkById("dig-4eso-andalucia");
    expect(ctrl.getActiveFramework()?.id).toBe("dig-4eso-andalucia");

    const csvEn = ctrl.buildCsv("en");
    expect(csvEn).toContain("Assigned name;ZIP file;");
    expect(csvEn).toContain(";CE1;1.2;1.3;CE2;2.2;2.3;");
    expect(csvEn).toContain("Crónica, Ana (Lista Real)");

    // Clearing, re-importing labels, and re-uploading the ZIP reapplies the saved name automatically
    ctrl.clear();
    expect(ctrl.hasSubmissions()).toBe(false);
    const imp = ctrl.importLabels(exportedLabels);
    expect(imp.totalInFile).toBe(2);
    expect(imp.applied).toBe(0);

    await ctrl.ingestFiles([easyZip], "es");
    expect(ctrl.getSubmissions()[0]!.teacherLabel).toBe("Crónica, Ana (Lista Real)");
    expect(ctrl.getSubmissions()[0]!.teacherNotes).toBe("Excelente trabajo");
  });
});
