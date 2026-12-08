/**
 * Unit tests for `web/src/i18n/correctorTranslations.ts` and localized batch-grader output.
 *
 * Verifies full ES/EN/FR translation key parity, variable interpolation, forensic warning
 * formatting, localized CSV/TSV export headers, ZIP and labels-JSON error formatting,
 * and localized competency framework metadata.
 */

import { describe, expect, test } from "bun:test";
import { gzipSync } from "fflate";
import { buildBatchCsv, buildBatchTsv, gradeSubmissionZip, type SubmissionWarning } from "../../web/src/domain/batchGrader";
import { DIG_4ESO_ANDALUCIA_FRAMEWORK } from "../../web/src/domain/competencies/frameworks/dig4EsoAndalucia";
import { buildPosixTar, type TarEntry } from "../../web/src/domain/posixTar";
import type { AuditReport, MilestoneStatus, SupportedLang } from "../../web/src/domain/types";
import { buildSaveZip } from "../../web/src/domain/zipArchiveCodec";
import {
  CORRECTOR_TRANSLATIONS,
  formatCorrectorWarningMessage,
  formatCorrectorWarningShort,
  getBatchExportLabels,
  tc,
  type CorrectorTranslationKey,
} from "../../web/src/i18n/correctorTranslations";

describe("i18n del corrector masivo (ES / EN / FR)", () => {
  test("todas las claves de correctorTranslations existen y no están vacías en es, en y fr", () => {
    const esKeys = Object.keys(CORRECTOR_TRANSLATIONS.es) as CorrectorTranslationKey[];
    expect(esKeys.length).toBeGreaterThan(50);

    for (const lang of ["es", "en", "fr"] as const satisfies readonly SupportedLang[]) {
      const dict = CORRECTOR_TRANSLATIONS[lang];
      expect(Object.keys(dict).length).toBe(esKeys.length);
      for (const key of esKeys) {
        const val = dict[key];
        expect(typeof val, `Clave ${key} ausente en ${lang}`).toBe("string");
        expect(val.trim().length, `Clave ${key} vacía en ${lang}`).toBeGreaterThan(0);
      }
    }
  });

  test("tc() interpola variables y formatea alertas en ES, EN y FR", () => {
    expect(tc("es", "toast_ingested", { added: 2, total: 5, ok: 4 })).toContain("2");
    expect(tc("en", "toast_ingested", { added: 2, total: 5, ok: 4 })).toBe(
      "Added 2 submission(s). Batch total: 5 (4 valid).",
    );
    expect(tc("fr", "toast_ingested", { added: 2, total: 5, ok: 4 })).toBe(
      "2 rendu(s) ajouté(s). Total du lot : 5 (4 valides).",
    );

    const fastWarn: SubmissionWarning = {
      code: "fast_completion",
      severity: "warn",
      message: "fallback",
      params: { done: 9, total: 10, duration: "20 s", commands: 4 },
    };
    expect(formatCorrectorWarningShort(fastWarn, "es")).toBe("Ritmo inusual");
    expect(formatCorrectorWarningShort(fastWarn, "en")).toBe("Unusual pace");
    expect(formatCorrectorWarningShort(fastWarn, "fr")).toBe("Rythme inhabituel");

    expect(formatCorrectorWarningMessage(fastWarn, "en")).toBe(
      "Unusual pace: 9/10 milestones in 20 s with 4 commands.",
    );
    expect(formatCorrectorWarningMessage(fastWarn, "fr")).toBe(
      "Rythme inhabituel : 9/10 jalons en 20 s avec 4 commandes.",
    );
  });

  test("buildBatchCsv y buildBatchTsv localizan cabeceras y valores al inyectar getBatchExportLabels", async () => {
    const enc = new TextEncoder();
    const tarEntries: TarEntry[] = [
      { name: "dungeons and terminals", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "dungeons and terminals/entrance", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: ".bash_history", type: "file", mode: 0o600, content: enc.encode("ls\n") },
      { name: ".bashcrawl_session.env", type: "file", mode: 0o644, content: enc.encode("SAVED_PWD='/home/x'\nI=\nHP=15\n") },
    ];
    const emptyHard: MilestoneStatus = {
      capillaVisible: false, bovedaVisible: false, notaVisible: false, estatuaDestruida: false,
      monstruoDerrotado: false, orbe2Creado: false, orbe3Creado: false, pocionCopiada: false,
      tamborEliminado: false, magoOscuro: false, fosoFin: false, armaduraCreada: false,
      portalCamara: false, portalGrieta: false, firmaBiblioteca: false, firmaLaboratorio: false,
      firmaFoso: false, haraposRecogidos: false, pinguinoAlimentado: false, vidrioBendecido: false,
      robotEnsamblado: false, robotDerrotado: false, robotMataAlumno: false,
    };
    const audit: AuditReport = {
      difficulty: "easy",
      lang: "en",
      loot: {
        loot_1: { inEntrada: false, inOrigin: false },
        loot_2: { inEntrada: false, inOrigin: false },
        loot_3: { inEntrada: false, inOrigin: false },
        loot_4: { inEntrada: false, inOrigin: false },
      },
      mural: { inEntrada: false, inOrigin: false },
      bombsRemaining: [],
      signatures: [],
      milestones: emptyHard,
      treeText: ".\n",
      historyCommands: ["ls"],
      rawHistoryText: "ls\n",
      sessionEnvText: "SAVED_PWD='/home/x'\nI=\nHP=15\n",
      checkpointTarGzBytes: gzipSync(buildPosixTar(tarEntries)),
    };
    const built = await buildSaveZip({
      student: { firstName: "Paige", lastName: "Turner", group: "4ESO-EN" },
      difficulty: "easy",
      lang: "en",
      audit,
      sessionStartedAtIso: "2026-12-08T10:00:00.000Z",
      savedAtIso: "2026-12-08T10:05:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "",
    });
    const graded = await gradeSubmissionZip("paige.zip", built.zipBytes, 1);

    const csvEn = buildBatchCsv([graded], DIG_4ESO_ANDALUCIA_FRAMEWORK, getBatchExportLabels("en"));
    expect(csvEn).toContain("Assigned name;ZIP file;Student (ZIP);Group;Mode;Language;Milestones;Total;Completed (%);Grade /10;CE1;1.2;1.3;CE2;2.2;2.3;Commands;");
    expect(csvEn).toContain(";Easy (10);");

    const tsvFr = buildBatchTsv([graded], DIG_4ESO_ANDALUCIA_FRAMEWORK, getBatchExportLabels("fr"));
    expect(tsvFr).toContain("Nom attribué\tFichier ZIP\tÉlève (ZIP)\tGroupe\tMode\tLangue\tJalons\tTotal\tComplété (%)\tNote /10\tCE1\t1.2\t1.3\tCE2\t2.2\t2.3\tCommandes\t");
    expect(tsvFr).toContain("\tFacile (10)\t");
  });

  test("localiza errores de ZIP, errores de etiquetas JSON y textos del marco 4º ESO en ES/EN/FR", async () => {
    const {
      formatSubmissionError,
      formatTeacherLabelsError,
    } = await import("../../web/src/i18n/correctorTranslations");
    const { parseTeacherLabelsJson } = await import("../../web/src/domain/batchGrader");
    const { resolveLocalizedText } = await import("../../web/src/domain/competencies/types");

    const invalidZipSub = await gradeSubmissionZip("corrupto.zip", new TextEncoder().encode("not a zip"), 1);
    expect(invalidZipSub.status).toBe("error");
    if (invalidZipSub.status === "error") {
      expect(formatSubmissionError(invalidZipSub, "es")).toContain("no es un archivo .zip válido");
      expect(formatSubmissionError(invalidZipSub, "en")).toContain("not a valid .zip");
      expect(formatSubmissionError(invalidZipSub, "fr")).toContain("n'est pas une archive .zip valide");
    }

    let labelErr: unknown;
    try {
      parseTeacherLabelsJson("{mal");
    } catch (e) {
      labelErr = e;
    }
    expect(formatTeacherLabelsError(labelErr, "es")).toBe("El archivo de etiquetas no es un JSON válido.");
    expect(formatTeacherLabelsError(labelErr, "en")).toBe("The labels file is not valid JSON.");
    expect(formatTeacherLabelsError(labelErr, "fr")).toBe("Le fichier d'étiquettes n'est pas un JSON valide.");

    expect(resolveLocalizedText(DIG_4ESO_ANDALUCIA_FRAMEWORK.label, "es")).toBe("4º ESO Digitalización Andalucía");
    expect(resolveLocalizedText(DIG_4ESO_ANDALUCIA_FRAMEWORK.label, "en")).toContain("Digitalisation");
    expect(resolveLocalizedText(DIG_4ESO_ANDALUCIA_FRAMEWORK.label, "fr")).toContain("Numérique");
    expect(resolveLocalizedText(DIG_4ESO_ANDALUCIA_FRAMEWORK.criteria[0]!.description, "en")).toContain(
      "Install and maintain operating systems",
    );
    expect(resolveLocalizedText(DIG_4ESO_ANDALUCIA_FRAMEWORK.criteria[0]!.description, "fr")).toContain(
      "Installer et maintenir des systèmes d'exploitation",
    );
  });
});
