import { describe, expect, test } from "bun:test";
import {
  buildDeliveryBaseName,
  formatDeliveryReport,
  mergeTranscripts,
  parseBashHistoryCommands,
} from "../../web/src/domain/reportFormatter";
import type { AuditReport } from "../../web/src/domain/types";

describe("reportFormatter", () => {
  test("normaliza nombres con tildes y eñes y aplica prefijos traducidos seguros", () => {
    const student = { firstName: "Zacaría", lastName: "Flores Peña", group: "4º ESO" };
    expect(buildDeliveryBaseName(student)).toBe("Terminales_Y_Mazmorras_Zacaria_Flores_Pena");
    expect(buildDeliveryBaseName(student, "Terminals_And_Dungeons")).toBe(
      "Terminals_And_Dungeons_Zacaria_Flores_Pena",
    );
    expect(buildDeliveryBaseName(student, "Terminaux_Et_Donjons")).toBe(
      "Terminaux_Et_Donjons_Zacaria_Flores_Pena",
    );
    expect(buildDeliveryBaseName(student, "   ")).toBe("Terminales_Y_Mazmorras_Zacaria_Flores_Pena");
  });

  test("filtra marcas de tiempo de HISTTIMEFORMAT al leer .bash_history", () => {
    const cmds = parseBashHistoryCommands("#1795470900\ncat pergamino\n#1795470910\nls -F\n");
    expect(cmds).toEqual(["cat pergamino", "ls -F"]);
  });

  test("genera informe completo con cabecera Terminales y Mazmorras, árbol final y transcripción acumulada", () => {
    const audit: AuditReport = {
      loot: {
        loot_1: { inEntrada: true, inOrigin: false },
        loot_2: { inEntrada: true, inOrigin: true },
        loot_3: { inEntrada: false, inOrigin: true },
        loot_4: { inEntrada: false, inOrigin: true },
      },
      mural: { inEntrada: true, inOrigin: true },
      bombsRemaining: [],
      signatures: [{ path: "biblioteca/Aitor Tilla estuvo aquí", content: "Misión cumplida" }],
      milestones: {
        capillaVisible: true,
        bovedaVisible: true,
        notaVisible: true,
        estatuaDestruida: true,
        monstruoDerrotado: true,
        orbe2Creado: true,
        orbe3Creado: true,
        pocionCopiada: true,
        tamborEliminado: true,
        magoOscuro: true,
        fosoFin: true,
        armaduraCreada: true,
        portalCamara: true,
        portalGrieta: true,
        firmaBiblioteca: true,
        firmaLaboratorio: true,
        firmaFoso: true,
        haraposRecogidos: true,
        pinguinoAlimentado: true,
        vidrioBendecido: true,
        robotEnsamblado: true,
        robotDerrotado: false,
        robotMataAlumno: false,
      },
      treeText: "/home/aventurero/bashcrawl/entrada/\n`-- biblioteca/\n    `-- Aitor Tilla estuvo aquí\n",
      rawHistoryText: "#1700000001\nls -la\n",
      historyCommands: ["ls -la"],
      sessionEnvText: "",
      checkpointTarGzBytes: new Uint8Array(0),
    };

    const merged = mergeTranscripts("Sesión día 1", "\x1b[32mSesión día 2\x1b[0m");
    const report = formatDeliveryReport({
      student: { firstName: "Aitor", lastName: "Tilla", group: "4º ESO B" },
      audit,
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-25T10:00:00.000Z",
      mergedTranscript: merged,
    });

    expect(report).toContain("TERMINALES Y MAZMORRAS");
    expect(report).toContain("Aitor Tilla");
    expect(report).toContain("4º ESO B");
    expect(report).toContain("Todas las bombas (bomba.txt) han sido desactivadas.");
    expect(report).toContain("2. ÁRBOL FINAL DE DIRECTORIOS (entrada/)");
    expect(report).toContain("Aitor Tilla estuvo aquí");
    expect(report).toContain("--- SESIÓN REANUDADA ---");
    expect(report).toContain("Sesión día 2");

    const deadByRobotReport = formatDeliveryReport({
      student: { firstName: "Aitor", lastName: "Tilla", group: "4º ESO B" },
      audit: {
        ...audit,
        milestones: {
          ...audit.milestones,
          robotEnsamblado: false,
          robotDerrotado: false,
          robotMataAlumno: true,
        },
      },
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-25T10:00:00.000Z",
      mergedTranscript: "",
    });
    expect(deadByRobotReport).toContain("[OK] Robot ensamblado en .satelite/ (el robot abatió al alumno)");

    const easyReport = formatDeliveryReport({
      student: { firstName: "Helen", lastName: "Chufe", group: "4º ESO A" },
      difficulty: "easy",
      audit: {
        ...audit,
        difficulty: "easy",
        signatures: [{ path: "secreto/firma.txt", content: "Helen Chufe estuvo aquí" }],
        easyMilestones: {
          trampaEliminada: true,
          refugioCreado: true,
          salaVaciaEliminada: true,
          cofreAbierto: true,
          cuadroCopiado: true,
          llaveMovida: true,
          secretoVisible: true,
          claveCreada: true,
          firmaCreada: true,
          guardianCompletado: false,
        },
      },
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-25T10:00:00.000Z",
      mergedTranscript: "",
    });
    expect(easyReport).toContain("Dificultad:         Modo fácil (10 hitos)");
    expect(easyReport).toContain("[OK] 1. Eliminar trampa.txt en entrada/ (rm)");
    expect(easyReport).toContain("[PENDIENTE] 10. Completar el reto final ejecutando ./guardian");
    expect(easyReport).toContain("Helen Chufe estuvo aquí");
  });
});
