import { describe, expect, test } from "bun:test";
import { buildBatchCsv, buildBatchTsv, gradeSubmissionZip } from "../../web/src/domain/batchGrader";
import { buildCompetencyColumnSpecs, evaluateCompetencies } from "../../web/src/domain/competencies/evaluator";
import { DIG_4ESO_ANDALUCIA_FRAMEWORK } from "../../web/src/domain/competencies/frameworks/dig4EsoAndalucia";
import { COMPETENCY_FRAMEWORKS, getCompetencyFrameworkById } from "../../web/src/domain/competencies/registry";
import type { CompetencyFramework } from "../../web/src/domain/competencies/types";
import { CHECKLIST_ORDER, EASY_CHECKLIST_ORDER, type ChecklistItem } from "../../web/src/domain/progressChecklist";
import { buildPosixTar, type TarEntry } from "../../web/src/domain/posixTar";
import { buildSaveZip } from "../../web/src/domain/zipArchiveCodec";
import { gzipSync } from "fflate";
import type { AuditReport, MilestoneStatus } from "../../web/src/domain/types";

function makeChecklist(ids: readonly ChecklistItem["id"][], doneIds: ReadonlySet<string>): ChecklistItem[] {
  return ids.map((id) => ({ id, done: doneIds.has(id) }));
}

describe("Motor de evaluación competencial y marco 4º ESO Digitalización Andalucía", () => {
  test("todos los hitos de Fácil (10) y Difícil (25) están mapeados a criterios válidos sin huérfanos", () => {
    const validCriteria = new Set(DIG_4ESO_ANDALUCIA_FRAMEWORK.criteria.map((c) => c.code));
    const validComps = new Set(DIG_4ESO_ANDALUCIA_FRAMEWORK.competencies.map((c) => c.code));

    for (const crit of DIG_4ESO_ANDALUCIA_FRAMEWORK.criteria) {
      expect(validComps.has(crit.competencyCode)).toBe(true);
    }

    for (const easyId of EASY_CHECKLIST_ORDER) {
      const mapped = DIG_4ESO_ANDALUCIA_FRAMEWORK.milestoneCriteriaMap.easy[easyId] ?? [];
      expect(mapped.length, `Hito fácil sin criterio: ${easyId}`).toBeGreaterThanOrEqual(1);
      for (const code of mapped) {
        expect(validCriteria.has(code), `Criterio desconocido ${code} en ${easyId}`).toBe(true);
      }
    }

    for (const hardId of CHECKLIST_ORDER) {
      const mapped = DIG_4ESO_ANDALUCIA_FRAMEWORK.milestoneCriteriaMap.hard[hardId] ?? [];
      expect(mapped.length, `Hito difícil sin criterio: ${hardId}`).toBeGreaterThanOrEqual(1);
      for (const code of mapped) {
        expect(validCriteria.has(code), `Criterio desconocido ${code} en ${hardId}`).toBe(true);
      }
    }
  });

  test("calcula 0.00 en vacío, 10.00 al 100 % y notas parciales coherentes por criterio y CE en Fácil y Difícil", () => {
    // 0 % Fácil
    const easyZero = evaluateCompetencies(
      DIG_4ESO_ANDALUCIA_FRAMEWORK,
      "easy",
      makeChecklist(EASY_CHECKLIST_ORDER, new Set()),
    );
    expect(easyZero.byCompetencyCode.CE1!.scoreOutOf10).toBe(0);
    expect(easyZero.byCompetencyCode.CE2!.scoreOutOf10).toBe(0);
    expect(easyZero.byCriterionCode["1.2"]!.scoreOutOf10).toBe(0);
    expect(easyZero.byCriterionCode["2.3"]!.scoreOutOf10).toBe(0);

    // 100 % Fácil
    const easyFull = evaluateCompetencies(
      DIG_4ESO_ANDALUCIA_FRAMEWORK,
      "easy",
      makeChecklist(EASY_CHECKLIST_ORDER, new Set(EASY_CHECKLIST_ORDER)),
    );
    expect(easyFull.byCompetencyCode.CE1!.scoreOutOf10).toBe(10);
    expect(easyFull.byCompetencyCode.CE2!.scoreOutOf10).toBe(10);
    for (const c of easyFull.criteriaGrades) {
      expect(c.scoreOutOf10).toBe(10);
      expect(c.doneCount).toBe(c.totalCount);
    }

    // Parcial Fácil: alumno solo hace los hitos de creación de archivos (easy_clave y easy_firma -> 2.3 = 10.00, 2.2 = 1/5 = 2.00, CE2 = 6.00, CE1 = 0.00)
    const easyPartial = evaluateCompetencies(
      DIG_4ESO_ANDALUCIA_FRAMEWORK,
      "easy",
      makeChecklist(EASY_CHECKLIST_ORDER, new Set(["easy_clave", "easy_firma"])),
    );
    expect(easyPartial.byCriterionCode["1.2"]!.scoreOutOf10).toBe(0);
    expect(easyPartial.byCriterionCode["1.3"]!.scoreOutOf10).toBe(0);
    expect(easyPartial.byCompetencyCode.CE1!.scoreOutOf10).toBe(0);
    expect(easyPartial.byCriterionCode["2.2"]!.scoreOutOf10).toBe(2);
    expect(easyPartial.byCriterionCode["2.3"]!.scoreOutOf10).toBe(10);
    expect(easyPartial.byCompetencyCode.CE2!.scoreOutOf10).toBe(6);

    // 100 % Difícil
    const hardFull = evaluateCompetencies(
      DIG_4ESO_ANDALUCIA_FRAMEWORK,
      "hard",
      makeChecklist(CHECKLIST_ORDER, new Set(CHECKLIST_ORDER)),
    );
    expect(hardFull.byCompetencyCode.CE1!.scoreOutOf10).toBe(10);
    expect(hardFull.byCompetencyCode.CE2!.scoreOutOf10).toBe(10);
  });

  test("el motor es agnóstico de curso y soporta un marco personalizado futuro sin cambios en evaluator", () => {
    const customFramework: CompetencyFramework = {
      id: "curso-prueba",
      label: "Curso de prueba",
      subtitle: "Marco sintético",
      competencies: [
        { code: "CE9", title: "CE 9", description: "Desc 9", descriptors: ["CD1"] },
      ],
      criteria: [
        { code: "9.1", competencyCode: "CE9", description: "Crit 9.1", basicKnowledge: [] },
      ],
      milestoneCriteriaMap: {
        easy: { easy_trampa: ["9.1"], easy_refugio: ["9.1"] },
        hard: { loot_armeria: ["9.1"] },
      },
    };

    const res = evaluateCompetencies(
      customFramework,
      "easy",
      makeChecklist(EASY_CHECKLIST_ORDER, new Set(["easy_trampa"])),
    );
    expect(res.byCriterionCode["9.1"]!.doneCount).toBe(1);
    expect(res.byCriterionCode["9.1"]!.totalCount).toBe(2);
    expect(res.byCriterionCode["9.1"]!.scoreOutOf10).toBe(5);
    expect(res.byCompetencyCode.CE9!.scoreOutOf10).toBe(5);

    expect(COMPETENCY_FRAMEWORKS.length).toBeGreaterThanOrEqual(1);
    expect(getCompetencyFrameworkById("dig-4eso-andalucia")).toBe(DIG_4ESO_ANDALUCIA_FRAMEWORK);
    expect(getCompetencyFrameworkById("")).toBeNull();
    expect(getCompetencyFrameworkById("inexistente")).toBeNull();
    expect(buildCompetencyColumnSpecs(DIG_4ESO_ANDALUCIA_FRAMEWORK).map((c) => c.code)).toEqual([
      "CE1",
      "1.2",
      "1.3",
      "CE2",
      "2.2",
      "2.3",
    ]);
  });

  test("buildBatchCsv y buildBatchTsv añaden dinámicamente las columnas CE y criterios solo cuando hay marco activo", async () => {
    const enc = new TextEncoder();
    const tarEntries: TarEntry[] = [
      { name: "terminales y mazmorras", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada/secreto", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada/secreto/clave.txt", type: "file", mode: 0o644, content: enc.encode("dragon\n") },
      { name: "terminales y mazmorras/entrada/secreto/firma.txt", type: "file", mode: 0o644, content: enc.encode("Susana Torio\n") },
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
      lang: "es",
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
      student: { firstName: "Susana", lastName: "Torio", group: "4ESO-A" },
      difficulty: "easy",
      lang: "es",
      audit,
      sessionStartedAtIso: "2026-12-08T10:00:00.000Z",
      savedAtIso: "2026-12-08T10:10:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "",
    });
    const graded = await gradeSubmissionZip("susana.zip", built.zipBytes, 1);

    const csvNone = buildBatchCsv([graded], null);
    expect(csvNone).not.toContain(";CE1;");

    const csvDig = buildBatchCsv([graded], DIG_4ESO_ANDALUCIA_FRAMEWORK);
    expect(csvDig).toContain(";Nota /10;CE1;1.2;1.3;CE2;2.2;2.3;Comandos;");

    const tsvDig = buildBatchTsv([graded], DIG_4ESO_ANDALUCIA_FRAMEWORK);
    expect(tsvDig).toContain("\tNota /10\tCE1\t1.2\t1.3\tCE2\t2.2\t2.3\tComandos\t");
  });
});
