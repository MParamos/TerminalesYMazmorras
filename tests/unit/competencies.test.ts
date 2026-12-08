/**
 * Unit tests for `web/src/domain/competencies/` (`evaluator.ts`, `registry.ts`, and
 * `frameworks/dig4EsoAndalucia.ts`) and its integration with CSV/TSV batch exports.
 *
 * Verifies orphan-free milestone-to-criterion mappings for easy (10) and hard (25) modes,
 * exact empty/partial/full criterion and competency scoring, framework-agnostic evaluation,
 * dynamic CSV/TSV column emission, and 100% weight conservation in `computeMilestoneWeights`.
 */

import { describe, expect, test } from "bun:test";
import { buildBatchCsv, buildBatchTsv, gradeSubmissionZip } from "../../web/src/domain/batchGrader";
import {
  buildCompetencyColumnSpecs,
  computeMilestoneWeights,
  evaluateCompetencies,
} from "../../web/src/domain/competencies/evaluator";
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
    // 0% Easy
    const easyZero = evaluateCompetencies(
      DIG_4ESO_ANDALUCIA_FRAMEWORK,
      "easy",
      makeChecklist(EASY_CHECKLIST_ORDER, new Set()),
    );
    expect(easyZero.byCompetencyCode.CE1!.scoreOutOf10).toBe(0);
    expect(easyZero.byCompetencyCode.CE2!.scoreOutOf10).toBe(0);
    expect(easyZero.byCriterionCode["1.2"]!.scoreOutOf10).toBe(0);
    expect(easyZero.byCriterionCode["2.3"]!.scoreOutOf10).toBe(0);

    // 100% Easy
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

    // Partial Easy: student only completes the file-creation milestones (easy_clave and easy_firma -> 2.3 = 10.00, 2.2 = 1/5 = 2.00, CE2 = 6.00, CE1 = 0.00)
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

    // 100% Hard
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

  test("computeMilestoneWeights reparte exactamente el 100 % por criterio, por CE y de la nota general en Fácil y Difícil", () => {
    for (const difficulty of ["easy", "hard"] as const) {
      const rows = computeMilestoneWeights(DIG_4ESO_ANDALUCIA_FRAMEWORK, difficulty);
      expect(rows.length).toBe(difficulty === "easy" ? 10 : 25);

      const generalSum = rows.reduce((acc, r) => acc + r.percentOfGeneral, 0);
      expect(generalSum).toBeCloseTo(100, 6);

      const critSums = new Map<string, number>();
      const compSums = new Map<string, number>();
      for (const row of rows) {
        for (const c of row.criteriaContributions) {
          critSums.set(c.criterionCode, (critSums.get(c.criterionCode) ?? 0) + c.percentOfCriterion);
        }
        for (const ce of row.competencyContributions) {
          compSums.set(ce.competencyCode, (compSums.get(ce.competencyCode) ?? 0) + ce.percentOfCompetency);
        }
      }

      for (const crit of DIG_4ESO_ANDALUCIA_FRAMEWORK.criteria) {
        expect(critSums.get(crit.code) ?? 0, `Suma criterio ${crit.code} (${difficulty})`).toBeCloseTo(100, 6);
      }
      for (const comp of DIG_4ESO_ANDALUCIA_FRAMEWORK.competencies) {
        expect(compSums.get(comp.code) ?? 0, `Suma CE ${comp.code} (${difficulty})`).toBeCloseTo(100, 6);
      }
    }

    // Spot-check exact Easy values and consistency with evaluateCompetencies
    const easyRows = computeMilestoneWeights(DIG_4ESO_ANDALUCIA_FRAMEWORK, "easy");
    const trampa = easyRows.find((r) => r.milestoneId === "easy_trampa")!;
    const clave = easyRows.find((r) => r.milestoneId === "easy_clave")!;
    const firma = easyRows.find((r) => r.milestoneId === "easy_firma")!;

    expect(trampa.percentOfGeneral).toBeCloseTo(10, 6);
    expect(trampa.competencyContributions).toEqual([{ competencyCode: "CE1", percentOfCompetency: 25 }]);
    expect(clave.competencyContributions).toEqual([{ competencyCode: "CE2", percentOfCompetency: 35 }]);
    expect(firma.competencyContributions).toEqual([{ competencyCode: "CE2", percentOfCompetency: 25 }]);

    // The sum of contributions for a milestone subset divided by 10 matches the CE score from evaluateCompetencies
    const subset = new Set(["easy_clave", "easy_firma"]);
    const sumCe2Pct = easyRows
      .filter((r) => subset.has(r.milestoneId))
      .flatMap((r) => r.competencyContributions)
      .filter((c) => c.competencyCode === "CE2")
      .reduce((acc, c) => acc + c.percentOfCompetency, 0);
    const evalRes = evaluateCompetencies(
      DIG_4ESO_ANDALUCIA_FRAMEWORK,
      "easy",
      makeChecklist(EASY_CHECKLIST_ORDER, subset),
    );
    expect(sumCe2Pct / 10).toBeCloseTo(evalRes.byCompetencyCode.CE2!.scoreOutOf10!, 6);
  });
});

