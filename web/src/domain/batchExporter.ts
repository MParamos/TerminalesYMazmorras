import { buildCompetencyColumnSpecs, evaluateCompetencies } from "./competencies/evaluator";
import type { CompetencyFramework } from "./competencies/types";
import {
  allWarnings,
  formatDuration,
  type BatchExportLabels,
  type GradedSubmission,
  type SubmissionWarning,
} from "./batchTypes";

const DEFAULT_BATCH_EXPORT_LABELS: BatchExportLabels = {
  colLabel: "Nombre asignado",
  colZip: "Archivo ZIP",
  colStudent: "Alumno (ZIP)",
  colGroup: "Grupo",
  colMode: "Modo",
  colLang: "Idioma",
  colMilestones: "Hitos",
  colTotal: "Total",
  colPercent: "Completado (%)",
  colScore: "Nota /10",
  colCommands: "Comandos",
  colDuration: "Duración",
  colIntegrity: "Integridad",
  colAlerts: "Alertas",
  colNotes: "Observaciones",
  modeEasy: "Fácil (10)",
  modeHard: "Difícil (25)",
  integrityOk: "OK",
  integrityAltered: "ALTERADO",
  errorValue: "ERROR",
};

export function sanitizeSpreadsheetCell(raw: string): string {
  const cleaned = raw.replace(/[\r\n]+/g, " ").trim();
  if (/^[\u0000-\u001F\s]*[=+\-@]/.test(cleaned) || /^[\u0000-\u001F]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function escapeCsvCell(raw: string): string {
  const safe = sanitizeSpreadsheetCell(raw);
  if (safe.includes(";") || safe.includes('"') || safe.includes("\n") || safe.includes("\r")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildExportRows(
  submissions: readonly GradedSubmission[],
  framework?: CompetencyFramework | null,
  labels: BatchExportLabels = DEFAULT_BATCH_EXPORT_LABELS,
): string[][] {
  const compCols = framework ? buildCompetencyColumnSpecs(framework) : [];
  const formatWarn = labels.formatWarning ?? ((w: SubmissionWarning) => w.message);
  const formatErr = labels.formatError ?? ((sub) => sub.errorMessage);
  const header = [
    labels.colLabel,
    labels.colZip,
    labels.colStudent,
    labels.colGroup,
    labels.colMode,
    labels.colLang,
    labels.colMilestones,
    labels.colTotal,
    labels.colPercent,
    labels.colScore,
    ...compCols.map((c) => c.code),
    labels.colCommands,
    labels.colDuration,
    labels.colIntegrity,
    labels.colAlerts,
    labels.colNotes,
  ];

  const rows = submissions.map((sub) => {
    if (sub.status === "error") {
      return [
        sub.teacherLabel,
        sub.fileName,
        "",
        "",
        labels.errorValue,
        "",
        "0",
        "0",
        "0",
        "0.00",
        ...compCols.map(() => ""),
        "0",
        "",
        labels.errorValue,
        formatErr(sub),
        sub.teacherNotes,
      ];
    }

    const compValues = framework
      ? (() => {
          const ev = evaluateCompetencies(framework, sub.difficulty, sub.checklist);
          return compCols.map((col) => {
            const score =
              col.kind === "competency"
                ? ev.byCompetencyCode[col.code]?.scoreOutOf10
                : ev.byCriterionCode[col.code]?.scoreOutOf10;
            return score !== null && score !== undefined ? score.toFixed(2) : "";
          });
        })()
      : [];

    const warnings = allWarnings(sub).map(formatWarn).join(" | ");
    return [
      sub.teacherLabel,
      sub.fileName,
      `${sub.student.firstName} ${sub.student.lastName}`,
      sub.student.group,
      sub.difficulty === "easy" ? labels.modeEasy : labels.modeHard,
      sub.lang.toUpperCase(),
      String(sub.doneCount),
      String(sub.totalCount),
      String(sub.percent),
      sub.scoreOutOf10.toFixed(2),
      ...compValues,
      String(sub.historyCommands.length),
      formatDuration(sub.durationSeconds),
      sub.integrityValid ? labels.integrityOk : labels.integrityAltered,
      warnings,
      sub.teacherNotes,
    ];
  });

  return [header, ...rows];
}

export function buildBatchCsv(
  submissions: readonly GradedSubmission[],
  framework?: CompetencyFramework | null,
  labels?: BatchExportLabels,
): string {
  const lines = buildExportRows(submissions, framework, labels).map((row) => row.map(escapeCsvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function buildBatchTsv(
  submissions: readonly GradedSubmission[],
  framework?: CompetencyFramework | null,
  labels?: BatchExportLabels,
): string {
  return buildExportRows(submissions, framework, labels)
    .map((row) => row.map((cell) => sanitizeSpreadsheetCell(cell).replace(/\t/g, " ")).join("\t"))
    .join("\n");
}
