import { APP_CONFIG } from "../config";
import { cleanAnsiTranscript } from "./ansiCleaner";
import { buildPosixUsername } from "./studentIdentity";
import type { AuditReport, StudentProfile } from "./types";

export function sanitizeFileSlug(text: string): string {
  const cleaned = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "Aventurero";
}

export const DEFAULT_DELIVERY_PREFIX = "Terminales_Y_Mazmorras";

export function buildDeliveryBaseName(student: StudentProfile, filePrefix = DEFAULT_DELIVERY_PREFIX): string {
  const cleanPrefix = filePrefix.trim() ? sanitizeFileSlug(filePrefix) : DEFAULT_DELIVERY_PREFIX;
  const first = sanitizeFileSlug(student.firstName);
  const last = sanitizeFileSlug(student.lastName);
  return `${cleanPrefix}_${first}_${last}`;
}

export function parseBashHistoryCommands(rawHistory: string): string[] {
  const commands: string[] = [];
  for (const line of rawHistory.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Ignorar líneas de timestamp de HISTTIMEFORMAT (#1795470934)
    if (/^#\d{9,}$/.test(trimmed)) continue;
    commands.push(trimmed);
  }
  return commands;
}

export function mergeTranscripts(priorTranscript: string, currentRawTranscript: string): string {
  const currentClean = cleanAnsiTranscript(currentRawTranscript);
  const priorClean = priorTranscript.trim();
  if (!priorClean) return currentClean;
  if (!currentClean) return priorClean;
  return `${priorClean}\n\n--- SESIÓN REANUDADA ---\n\n${currentClean}`;
}

function fmtBool(ok: boolean): string {
  return ok ? "[OK]" : "[PENDIENTE]";
}

export interface FormatDeliveryReportParams {
  readonly student: StudentProfile;
  readonly posixUsername?: string;
  readonly difficulty?: AuditReport["difficulty"];
  readonly audit: AuditReport;
  readonly sessionStartedAtIso: string;
  readonly savedAtIso: string;
  readonly mergedTranscript: string;
}

export function formatDeliveryReport(params: FormatDeliveryReportParams): string {
  const { student, audit, sessionStartedAtIso, savedAtIso, mergedTranscript } = params;
  const fullName = `${student.firstName.trim()} ${student.lastName.trim()}`.trim();
  const posixUser = params.posixUsername || buildPosixUsername(student);
  const difficulty = params.difficulty ?? audit.difficulty ?? "hard";
  const difficultyLabel = difficulty === "easy" ? "Modo fácil (10 hitos)" : "Modo difícil (25 hitos)";
  const groupLine = student.group.trim() ? `Grupo / Curso:      ${student.group.trim()}\n` : "";

  const historyLines =
    audit.historyCommands.length === 0
      ? "  (Sin comandos registrados en .bash_history)"
      : audit.historyCommands.map((cmd, idx) => `  ${String(idx + 1).padStart(3, " ")}. ${cmd}`).join("\n");

  let auditSectionLines: string[];

  if (difficulty === "easy") {
    const e = audit.easyMilestones;
    const sigSection =
      audit.signatures.length === 0
        ? "  [PENDIENTE] No se ha encontrado firma.txt con contenido."
        : audit.signatures
            .map(
              (sig) =>
                `  [OK] Archivo: entrada/${sig.path}\n       Contenido: ${sig.content.trim() || "(vacío)"}`,
            )
            .join("\n");

    auditSectionLines = [
      "Hitos del Modo Fácil (10 objetivos):",
      `  ${fmtBool(Boolean(e?.trampaEliminada))} 1. Eliminar trampa.txt en entrada/ (rm)`,
      `  ${fmtBool(Boolean(e?.refugioCreado))} 2. Crear la carpeta refugio/ en entrada/ (mkdir)`,
      `  ${fmtBool(Boolean(e?.salaVaciaEliminada))} 3. Eliminar la carpeta vacía pasillo/sala_vacia/ (rmdir)`,
      `  ${fmtBool(Boolean(e?.cofreAbierto))} 4. Abrir el cofre ejecutando ./cofre en pasillo/`,
      `  ${fmtBool(Boolean(e?.cuadroCopiado))} 5. Copiar galeria/cuadro.txt a entrada/ conservando el original (cp)`,
      `  ${fmtBool(Boolean(e?.llaveMovida))} 6. Mover galeria/llave.txt a entrada/ (mv)`,
      `  ${fmtBool(Boolean(e?.secretoVisible))} 7. Descubrir .secreto/ y renombrarla a secreto/ (ls -a y mv)`,
      `  ${fmtBool(Boolean(e?.claveCreada))} 8. Leer pista.txt (cat) y crear clave.txt con la palabra secreta`,
      `  ${fmtBool(Boolean(e?.firmaCreada) || audit.signatures.length > 0)} 9. Crear archivo de firma (firma.txt)`,
      `  ${fmtBool(Boolean(e?.guardianCompletado))} 10. Completar el reto final ejecutando ./guardian`,
      "",
      "Firma del alumno/a (firma.txt):",
      sigSection,
    ];
  } else {
    const lootEntries = [
      ["loot_1.txt (Armería)", audit.loot.loot_1],
      ["loot_2.txt (Aviario)", audit.loot.loot_2],
      ["loot_3.txt (Fortaleza)", audit.loot.loot_3],
      ["loot_4.txt (Aguja)", audit.loot.loot_4],
    ] as const;

    const lootLines = lootEntries.map(([label, st]) => {
      const movedCleanly = st.inEntrada && !st.inOrigin;
      const detail = movedCleanly
        ? "Movido correctamente a entrada/"
        : st.inEntrada && st.inOrigin
          ? "Copiado en entrada/, pero sigue existiendo en su origen (debía moverse con mv)"
          : "Todavía no movido a entrada/";
      return `  ${fmtBool(movedCleanly)} ${label}: ${detail}`;
    });

    const muralOk = audit.mural.inEntrada && audit.mural.inOrigin;
    const muralDetail = muralOk
      ? "Copiado a entrada/ manteniendo el original en camara/"
      : audit.mural.inEntrada && !audit.mural.inOrigin
        ? "En entrada/, pero falta el original en camara/ (debía copiarse con cp)"
        : "No copiado aún a entrada/";

    const bombsOk = audit.bombsRemaining.length === 0;
    const bombsSection = bombsOk
      ? "  [OK] Todas las bombas (bomba.txt) han sido desactivadas."
      : [
          `  [PENDIENTE] Quedan ${audit.bombsRemaining.length} bomba(s) sin desactivar:`,
          ...audit.bombsRemaining.map((b) => `    - entrada/${b}`),
        ].join("\n");

    const sigSection =
      audit.signatures.length === 0
        ? "  [PENDIENTE] No se ha encontrado ningún archivo de firma (*estuvo aquí*)."
        : audit.signatures
            .map(
              (sig) =>
                `  [OK] Archivo: entrada/${sig.path}\n       Contenido: ${sig.content.trim() || "(vacío)"}`,
            )
            .join("\n");

    const m = audit.milestones;
    const milestoneLines = [
      `  ${fmtBool(m.capillaVisible)} .capilla revelada (renombrada a capilla)`,
      `  ${fmtBool(m.bovedaVisible)} .boveda revelada (renombrada a boveda)`,
      `  ${fmtBool(m.notaVisible)} .nota revelada (renombrada a nota)`,
      `  ${fmtBool(m.estatuaDestruida)} Estatua destruida (pedazos en camara/)`,
      `  ${fmtBool(m.haraposRecogidos)} Harapos y pescado añadidos al inventario ($I)`,
      `  ${fmtBool(m.pinguinoAlimentado)} Pingüino alimentado y pescado borrado de $I`,
      `  ${fmtBool(m.monstruoDerrotado)} Monstruo derrotado (despojos en salon/)`,
      `  ${fmtBool(m.vidrioBendecido)} Cristal de hielo colocado en vidrio y borrado de $I`,
      `  ${fmtBool(m.orbe2Creado && m.orbe3Creado)} Orbes duplicados en fortaleza/ (orbe2=${m.orbe2Creado ? "sí" : "no"}, orbe3=${m.orbe3Creado ? "sí" : "no"})`,
      `  ${fmtBool(m.pocionCopiada)} Poción copiada (desde sotano/armeria) al vivero/`,
      `  ${fmtBool(m.firmaBiblioteca)} Firma dejada en la biblioteca/`,
      `  ${fmtBool(m.firmaLaboratorio)} Firma dejada en el laboratorio/`,
      `  ${fmtBool(m.firmaFoso)} Firma dejada en el foso/`,
      `  ${fmtBool(m.tamborEliminado)} Tambor eliminado en foso/`,
      `  ${fmtBool(m.magoOscuro && m.fosoFin)} Enfrentamiento final en foso/ (mago-oscuro=${m.magoOscuro ? "sí" : "no"}, fin=${m.fosoFin ? "sí" : "no"})`,
      `  ${fmtBool(m.armaduraCreada)} Armadura obtenida en .grieta/ y guardada en $I`,
      `  ${fmtBool(m.portalCamara)} Portal creado en la cámara (ln -s hacia el salón)`,
      `  ${fmtBool(m.portalGrieta)} Portal creado en el salón hacia la grieta (ln -s)`,
      `  ${fmtBool(m.robotEnsamblado || m.robotDerrotado || m.robotMataAlumno)} Robot ensamblado en .satelite/ (${m.robotMataAlumno ? "el robot abatió al alumno" : m.robotDerrotado ? "robot derrotado" : m.robotEnsamblado ? "ejecutable listo" : "sin enfrentamiento"})`,
    ];

    auditSectionLines = [
      "Botines (mv hacia entrada/):",
      ...lootLines,
      "",
      "Mensaje mural (cp hacia entrada/):",
      `  ${fmtBool(muralOk)} mensaje_pared.txt: ${muralDetail}`,
      "",
      "Bombas (rm bomba.txt):",
      bombsSection,
      "",
      'Firma en la mazmorra (cat > "Nombre Apellidos estuvo aquí"):',
      sigSection,
      "",
      "Hitos de exploración y juego:",
      ...milestoneLines,
    ];
  }

  return [
    "======================================================================",
    `  ${APP_CONFIG.title.toUpperCase()} — INFORME DE PROGRESO / ENTREGA`,
    "======================================================================",
    `Alumno/a:           ${fullName}`,
    `${groupLine}Usuario terminal:   ${posixUser}`,
    `Dificultad:         ${difficultyLabel}`,
    `Inicio de sesión:   ${sessionStartedAtIso}`,
    `Fecha de guardado:  ${savedAtIso}`,
    "Privacidad:         Generado 100% en local (navegador del alumno).",
    "",
    "----------------------------------------------------------------------",
    "1. RESUMEN DE AUDITORÍA AUTOMÁTICA",
    "----------------------------------------------------------------------",
    ...auditSectionLines,
    "",
    "----------------------------------------------------------------------",
    "2. ÁRBOL FINAL DE DIRECTORIOS (entrada/)",
    "----------------------------------------------------------------------",
    audit.treeText.trim() || "(Árbol no disponible)",
    "",
    "----------------------------------------------------------------------",
    "3. HISTORIAL DE COMANDOS (.bash_history)",
    "----------------------------------------------------------------------",
    historyLines,
    "",
    "----------------------------------------------------------------------",
    "4. TRANSCRIPCIÓN COMPLETA DE LA CONSOLA",
    "----------------------------------------------------------------------",
    mergedTranscript || "(Sin salida registrada)",
    "",
  ].join("\n");
}
