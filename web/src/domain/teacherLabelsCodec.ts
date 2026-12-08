import type { GradedSubmission, TeacherLabelMap } from "./batchTypes";

export const MAX_LABELS_JSON_BYTES = 2 * 1024 * 1024;

export function exportTeacherLabelsJson(submissions: readonly GradedSubmission[]): string {
  const labels: TeacherLabelMap = {};
  for (const sub of submissions) {
    labels[sub.zipSha256] = {
      teacherLabel: sub.teacherLabel,
      teacherNotes: sub.teacherNotes,
    };
  }
  return JSON.stringify(
    {
      formatVersion: 1,
      app: "Terminales y Mazmorras — Corrector",
      exportedAtIso: new Date().toISOString(),
      labels,
    },
    null,
    2,
  );
}

export function parseTeacherLabelsJson(rawJson: string): TeacherLabelMap {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("El archivo de etiquetas no es un JSON válido.");
  }
  if (!parsed || typeof parsed !== "object" || !("labels" in parsed)) {
    throw new Error("El archivo JSON no contiene el campo 'labels'.");
  }
  const rawLabels = (parsed as { labels: unknown }).labels;
  if (!rawLabels || typeof rawLabels !== "object") {
    throw new Error("El formato de 'labels' es inválido.");
  }
  const out: TeacherLabelMap = {};
  for (const [sha, value] of Object.entries(rawLabels as Record<string, unknown>)) {
    if (!/^[0-9a-f]{64}$/i.test(sha) || !value || typeof value !== "object") continue;
    const entry = value as Record<string, unknown>;
    out[sha.toLowerCase()] = {
      teacherLabel: typeof entry.teacherLabel === "string" ? entry.teacherLabel : "",
      teacherNotes: typeof entry.teacherNotes === "string" ? entry.teacherNotes : "",
    };
  }
  return out;
}
