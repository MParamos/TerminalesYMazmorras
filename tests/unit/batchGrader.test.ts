/**
 * Unit tests for `web/src/domain/batchGrader.ts`.
 *
 * Covers mixed easy/hard/corrupt batch grading and summary statistics, cross-submission
 * forensic warnings (duplicate ZIPs, duplicate command histories, unusually fast runs,
 * mismatched signature names, SHA-256 tampering, legacy unsafe symlinks), oversized file
 * error rows, CSV/TSV export with spreadsheet formula sanitization, and teacher labels JSON.
 */

import { describe, expect, test } from "bun:test";
import { gzipSync, unzipSync, zipSync } from "fflate";
import {
  allWarnings,
  analyzeBatchForensics,
  buildBatchCsv,
  buildBatchTsv,
  exportTeacherLabelsJson,
  formatDuration,
  getFilterCounts,
  gradeSubmissionZip,
  parseTeacherLabelsJson,
  summarizeBatch,
  type GradedSubmissionOk,
} from "../../web/src/domain/batchGrader";
import { buildPosixTar, type TarEntry } from "../../web/src/domain/posixTar";
import type { AuditReport, GameDifficulty, MilestoneStatus, StudentProfile, SupportedLang } from "../../web/src/domain/types";
import { buildSaveZip } from "../../web/src/domain/zipArchiveCodec";
import { getGamePathsForLang } from "../../shared/gameManifest";

const enc = new TextEncoder();

function emptyHardMilestones(): MilestoneStatus {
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

async function makeSyntheticSaveZip(params: {
  student: StudentProfile;
  difficulty: GameDifficulty;
  lang: SupportedLang;
  files: Record<string, string>;
  dirs?: string[];
  historyLines: string[];
  sessionEnv?: string;
  startedAtIso?: string;
  savedAtIso?: string;
}): Promise<Uint8Array> {
  const { gameDir, entradaPrefix } = getGamePathsForLang(params.lang);
  const tarEntries: TarEntry[] = [
    { name: gameDir, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    { name: entradaPrefix, type: "dir", mode: 0o755, content: new Uint8Array(0) },
  ];
  for (const dir of params.dirs ?? []) {
    tarEntries.push({ name: `${entradaPrefix}/${dir}`, type: "dir", mode: 0o755, content: new Uint8Array(0) });
  }
  for (const [rel, content] of Object.entries(params.files)) {
    tarEntries.push({ name: `${entradaPrefix}/${rel}`, type: "file", mode: 0o644, content: enc.encode(content) });
  }
  const rawHistory = params.historyLines.map((line, i) => `#${1795470900 + i * 10}\n${line}`).join("\n") + "\n";
  const sessionEnv = params.sessionEnv ?? `SAVED_PWD='/home/test/${entradaPrefix}'\nI=\nHP=15\n`;
  tarEntries.push({ name: ".bash_history", type: "file", mode: 0o600, content: enc.encode(rawHistory) });
  tarEntries.push({ name: ".bashcrawl_session.env", type: "file", mode: 0o644, content: enc.encode(sessionEnv) });
  tarEntries.push({ name: ".bashcrawl_visited", type: "file", mode: 0o644, content: enc.encode(".\n") });

  const tarGz = gzipSync(buildPosixTar(tarEntries));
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
    milestones: emptyHardMilestones(),
    treeText: ".\n",
    historyCommands: params.historyLines,
    rawHistoryText: rawHistory,
    sessionEnvText: sessionEnv,
    checkpointTarGzBytes: tarGz,
  };

  const built = await buildSaveZip({
    student: params.student,
    difficulty: params.difficulty,
    lang: params.lang,
    audit,
    sessionStartedAtIso: params.startedAtIso ?? "2026-12-08T10:00:00.000Z",
    savedAtIso: params.savedAtIso ?? "2026-12-08T10:15:00.000Z",
    priorTranscript: "",
    currentRawTranscript: "ok",
  });
  return built.zipBytes;
}

describe("batchGrader (corrector masivo mixto Fácil + Difícil)", () => {
  test("corrige en un mismo lote entregas de Modo Fácil (10), Modo Difícil (25) y un archivo corrupto", async () => {
    const easyZip = await makeSyntheticSaveZip({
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

    const hardZip = await makeSyntheticSaveZip({
      student: { firstName: "Alain", lastName: "Proviste", group: "4ESO-B" },
      difficulty: "hard",
      lang: "fr",
      dirs: ["cave", "cave/armurerie", "cave/armurerie/chambre", "chapelle"],
      files: {
        "butin_1.txt": "butin\n",
        "message_mur.txt": "mur\n",
        "cave/armurerie/chambre/message_mur.txt": "mur\n",
        "cave/armurerie/chambre/morceaux": "statue\n",
        "note": "note\n",
      },
      historyLines: Array.from({ length: 30 }, (_, i) => `cmd_${i}`),
    });

    const corruptBytes = enc.encode("esto no es un archivo zip valido");

    const rawBatch = [
      await gradeSubmissionZip("esther_facil.zip", easyZip, 1),
      await gradeSubmissionZip("alain_dificil.zip", hardZip, 2),
      await gradeSubmissionZip("roto.zip", corruptBytes, 3),
    ];
    const batch = analyzeBatchForensics(rawBatch);

    const easySub = batch[0] as GradedSubmissionOk;
    const hardSub = batch[1] as GradedSubmissionOk;
    const errSub = batch[2]!;

    expect(easySub.status).toBe("ok");
    expect(easySub.difficulty).toBe("easy");
    expect(easySub.doneCount).toBe(10);
    expect(easySub.totalCount).toBe(10);
    expect(easySub.scoreOutOf10).toBe(10);
    expect(easySub.teacherLabel).toBe("Colero, Esther");
    expect(easySub.embeddedReportText).not.toBeNull();
    expect(easySub.embeddedReportText).toContain("Esther Colero");
    expect(allWarnings(easySub)).toEqual([]);

    expect(hardSub.status).toBe("ok");
    expect(hardSub.difficulty).toBe("hard");
    expect(hardSub.lang).toBe("fr");
    expect(hardSub.totalCount).toBe(25);
    expect(hardSub.doneCount).toBeGreaterThanOrEqual(5);
    expect(hardSub.scoreOutOf10).toBe(Math.round((hardSub.doneCount / 25) * 1000) / 100);

    expect(errSub.status).toBe("error");
    expect(errSub.teacherLabel).toBe("roto");

    const summary = summarizeBatch(batch);
    expect(summary.total).toBe(3);
    expect(summary.validCount).toBe(2);
    expect(summary.errorCount).toBe(1);
    expect(summary.easyCount).toBe(1);
    expect(summary.hardCount).toBe(1);
    expect(summary.completed100Count).toBe(1);
    expect(summary.avgScoreEasy).toBe(10);
    expect(summary.avgScoreHard).toBe(hardSub.scoreOutOf10);

    expect(getFilterCounts(batch)).toEqual({
      all: 2,
      easy: 1,
      hard: 1,
      warnings: 0,
      errors: 1,
    });

    // Second batch appended after the first: sums Easy + Hard and reflects cross-submission warnings
    const batch2 = analyzeBatchForensics([
      ...batch,
      await gradeSubmissionZip("esther_facil_copia.zip", easyZip, 4),
    ]);
    expect(getFilterCounts(batch2)).toEqual({
      all: 3,
      easy: 2,
      hard: 1,
      warnings: 2,
      errors: 1,
    });
  });

  test("detecta alertas forenses: historial duplicado, ZIP duplicado, ritmo inusual, firma ajena y SHA-256 alterado", async () => {
    const sharedCommands = [
      "rm trampa.txt",
      "mkdir refugio",
      "cd pasillo",
      "rmdir sala_vacia",
      "./cofre",
      "cp cuadro.txt ..",
      "mv llave.txt ..",
      "mv .secreto secreto",
    ];
    const commonFiles = {
      "pasillo/tesoro_cofre.txt": "oro\n",
      "cuadro.txt": "obra\n",
      "galeria/cuadro.txt": "obra\n",
      "llave.txt": "llave\n",
      "secreto/clave.txt": "dragon\n",
      "secreto/firma.txt": "Zacaría Flores\n",
      "secreto/victoria.txt": "ok\n",
    };

    // Student 1: completed in 10 seconds (unusual pace) with Zacaría Flores's signature
    const zip1 = await makeSyntheticSaveZip({
      student: { firstName: "Lola", lastName: "Mento", group: "4ESO-A" },
      difficulty: "easy",
      lang: "es",
      dirs: ["refugio", "pasillo", "galeria", "secreto"],
      files: commonFiles,
      historyLines: sharedCommands,
      startedAtIso: "2026-12-08T10:00:00.000Z",
      savedAtIso: "2026-12-08T10:00:10.000Z",
    });

    // Student 2: different name and timestamp, but identical command history
    const zip2 = await makeSyntheticSaveZip({
      student: { firstName: "Aitor", lastName: "Tilla", group: "4ESO-A" },
      difficulty: "easy",
      lang: "es",
      dirs: ["refugio", "pasillo", "galeria", "secreto"],
      files: { ...commonFiles, "secreto/firma.txt": "Aitor Tilla\n" },
      historyLines: sharedCommands,
      startedAtIso: "2026-12-08T11:00:00.000Z",
      savedAtIso: "2026-12-08T11:20:00.000Z",
    });

    // Student 3: ZIP tampered with after saving (breaks integritySha256)
    const tamperedEntries = unzipSync(zip2);
    tamperedEntries["partida/entrada/secreto/firma.txt"] = enc.encode("Armando Bronca\n");
    const tamperedZip = zipSync(tamperedEntries);

    const batch = analyzeBatchForensics([
      await gradeSubmissionZip("lola.zip", zip1, 1),
      await gradeSubmissionZip("lola_copia.zip", zip1, 2),
      await gradeSubmissionZip("aitor.zip", zip2, 3),
      await gradeSubmissionZip("manipulado.zip", tamperedZip, 4),
    ]);

    const codes = (i: number) => allWarnings(batch[i]!).map((w) => w.code);
    expect(codes(0)).toContain("fast_completion");
    expect(codes(0)).toContain("signature_name_mismatch");
    expect(codes(0)).toContain("duplicate_zip");
    expect(codes(0)).toContain("duplicate_history");

    expect(codes(1)).toContain("duplicate_zip");
    expect(codes(2)).toContain("duplicate_history");

    expect(batch[3]!.status).toBe("ok");
    expect((batch[3] as GradedSubmissionOk).integrityValid).toBe(false);
    expect(codes(3)).toContain("integrity_mismatch");
  });

  test("exporta CSV/TSV con nombres personalizados y protección anti-inyección de fórmulas, y guarda/carga etiquetas JSON", async () => {
    const zip = await makeSyntheticSaveZip({
      student: { firstName: "Helen", lastName: "Chufe", group: "4ESO-A" },
      difficulty: "easy",
      lang: "es",
      dirs: ["refugio"],
      files: {},
      historyLines: ["rm trampa.txt", "mkdir refugio"],
    });

    const graded = await gradeSubmissionZip("entrega_1.zip", zip, 1);
    const customized = {
      ...graded,
      teacherLabel: "=HYPERLINK(\"evil\")",
      teacherNotes: "Entregó tarde; revisar",
    };

    const csv = buildBatchCsv([customized]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""evil"")";entrega_1.zip`);
    expect(csv).toContain(`"Entregó tarde; revisar"`);

    const tsv = buildBatchTsv([customized]);
    expect(tsv).toContain("'=HYPERLINK(\"evil\")\tentrega_1.zip");

    const exportedJson = exportTeacherLabelsJson([
      { ...graded, teacherLabel: "Chufe, Helen (Lista 4A)", teacherNotes: "Muy bien" },
    ]);
    const restored = parseTeacherLabelsJson(exportedJson);
    expect(restored[graded.zipSha256]).toEqual({
      teacherLabel: "Chufe, Helen (Lista 4A)",
      teacherNotes: "Muy bien",
    });

    expect(() => parseTeacherLabelsJson("{no-json")).toThrow();
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(45)).toBe("45 s");
    expect(formatDuration(125)).toBe("2 m 5 s");
    expect(formatDuration(3720)).toBe("1 h 2 m");
  });

  test("createOversizedSubmissionError genera fila de error sin cargar bytes y gradeSubmissionZip tolera symlinks externos legados con alerta", async () => {
    const { createOversizedSubmissionError, MAX_LABELS_JSON_BYTES } = await import(
      "../../web/src/domain/batchGrader"
    );
    const { MAX_SAVE_ZIP_BYTES } = await import("../../web/src/domain/zipArchiveCodec");

    expect(MAX_LABELS_JSON_BYTES).toBe(2 * 1024 * 1024);
    const oversized = createOversizedSubmissionError("video_gigante.zip", 50 * 1024 * 1024, MAX_SAVE_ZIP_BYTES, 9);
    expect(oversized.status).toBe("error");
    expect(oversized.teacherLabel).toBe("video gigante");
    expect(oversized.errorMessage).toContain("16 MiB");
    expect(oversized.errorMessage).toContain("50.0 MiB");

    // Legacy ZIP with an external symlink -> /corrector still grades it and emits an unsafe_symlink warning
    const baseZip = await makeSyntheticSaveZip({
      student: { firstName: "Elba", lastName: "Lazo", group: "4ESO-A" },
      difficulty: "easy",
      lang: "es",
      dirs: ["refugio"],
      files: {},
      historyLines: ["rm trampa.txt", "mkdir refugio"],
    });
    const entries = unzipSync(baseZip);
    const state = JSON.parse(new TextDecoder().decode(entries["partida/estado.json"]!));
    state.posixManifest.push({ path: "malo", type: "symlink", mode: 0o777, linkTarget: "/etc/passwd" });
    entries["partida/estado.json"] = enc.encode(JSON.stringify(state));
    const legacyZip = zipSync(entries);

    const graded = await gradeSubmissionZip("elba_symlink.zip", legacyZip, 1);
    expect(graded.status).toBe("ok");
    const ok = graded as GradedSubmissionOk;
    expect(ok.doneCount).toBeGreaterThanOrEqual(2);
    expect(allWarnings(ok).some((w) => w.code === "unsafe_symlink")).toBe(true);
  });

  test("sanitizeSpreadsheetCell neutraliza retornos de carro sueltos (\\r) y caracteres de control iniciales", async () => {
    const { sanitizeSpreadsheetCell } = await import("../../web/src/domain/batchGrader");

    expect(sanitizeSpreadsheetCell("\r=HYPERLINK(\"http://evil\")")).toBe("'=HYPERLINK(\"http://evil\")");
    expect(sanitizeSpreadsheetCell("linea1\rlinea2")).toBe("linea1 linea2");
    expect(sanitizeSpreadsheetCell("\x00=SUM(A1:A2)")).toBe("'\x00=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell("\t+2+3")).toBe("'+2+3");
    expect(sanitizeSpreadsheetCell("  -10")).toBe("'-10");
    expect(sanitizeSpreadsheetCell("@SUM(1,2)")).toBe("'@SUM(1,2)");
    expect(sanitizeSpreadsheetCell("  Esther Colero  ")).toBe("Esther Colero");
  });
});
