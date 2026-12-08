import {
  buildCompetencyColumnSpecs,
  evaluateCompetencies,
  getCriteriaForMilestone,
} from "../domain/competencies/evaluator";
import type { CompetencyFramework } from "../domain/competencies/types";
import type { GradedSubmission, GradedSubmissionOk } from "../domain/batchGrader";
import type { ChecklistItemId } from "../domain/progressChecklist";
import type { GameDifficulty } from "../domain/types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function gradeToneClass(score: number | null): string {
  if (score === null) return "comp-grade--empty";
  if (score >= 8.5) return "comp-grade--high";
  if (score >= 5) return "comp-grade--mid";
  return "comp-grade--low";
}

function countMappedMilestones(
  framework: CompetencyFramework,
  difficulty: GameDifficulty,
  criterionCode: string,
): number {
  const modeMap = framework.milestoneCriteriaMap[difficulty];
  let count = 0;
  for (const codes of Object.values(modeMap)) {
    if (codes && codes.includes(criterionCode)) {
      count += 1;
    }
  }
  return count;
}

export function getCompetencyColumnCount(framework: CompetencyFramework | null): number {
  return framework ? buildCompetencyColumnSpecs(framework).length : 0;
}

export function renderCompetencyHeaderCells(framework: CompetencyFramework | null): string {
  if (!framework) return "";
  return buildCompetencyColumnSpecs(framework)
    .map(
      (col) =>
        `<th class="col-comp ${col.kind === "competency" ? "col-comp--ce" : "col-comp--crit"}" title="${escapeHtml(col.tooltip)}">${escapeHtml(col.code)}</th>`,
    )
    .join("");
}

export function renderCompetencyRowCells(
  sub: GradedSubmission,
  framework: CompetencyFramework | null,
): string {
  if (!framework) return "";
  const cols = buildCompetencyColumnSpecs(framework);
  if (sub.status === "error") {
    return cols
      .map(
        (col) =>
          `<td class="comp-cell ${col.kind === "competency" ? "comp-cell--ce" : "comp-cell--crit"}"><span class="comp-grade comp-grade--empty">—</span></td>`,
      )
      .join("");
  }

  const evaluation = evaluateCompetencies(framework, sub.difficulty, sub.checklist);
  return cols
    .map((col) => {
      if (col.kind === "competency") {
        const grade = evaluation.byCompetencyCode[col.code];
        const score = grade?.scoreOutOf10 ?? null;
        const text = score !== null ? score.toFixed(2) : "—";
        const tip = `${col.code} (media de ${grade?.criteriaCodes.join(", ") ?? "—"})`;
        return `<td class="comp-cell comp-cell--ce" data-comp-code="${escapeHtml(col.code)}"><span class="comp-grade comp-grade--ce ${gradeToneClass(score)}" title="${escapeHtml(tip)}">${text}</span></td>`;
      }
      const grade = evaluation.byCriterionCode[col.code];
      const score = grade?.scoreOutOf10 ?? null;
      const text = score !== null ? score.toFixed(2) : "—";
      const tip = grade
        ? `Criterio ${col.code}: ${grade.doneCount}/${grade.totalCount} hitos completados`
        : col.code;
      return `<td class="comp-cell comp-cell--crit" data-crit-code="${escapeHtml(col.code)}"><span class="comp-grade ${gradeToneClass(score)}" title="${escapeHtml(tip)}">${text}</span></td>`;
    })
    .join("");
}

export function renderMilestoneCriteriaBadges(
  framework: CompetencyFramework | null,
  difficulty: GameDifficulty,
  milestoneId: ChecklistItemId,
): string {
  if (!framework) return "";
  const codes = getCriteriaForMilestone(framework, difficulty, milestoneId);
  if (codes.length === 0) return "";
  return `<span class="milestone-crit-tags">${codes
    .map((code) => `<span class="milestone-crit-tag">${escapeHtml(code)}</span>`)
    .join("")}</span>`;
}

export function renderCompetencyDetailCard(
  sub: GradedSubmissionOk,
  framework: CompetencyFramework | null,
): string {
  if (!framework) return "";
  const evaluation = evaluateCompetencies(framework, sub.difficulty, sub.checklist);

  const itemsHtml = framework.competencies
    .map((comp) => {
      const compGrade = evaluation.byCompetencyCode[comp.code];
      const compScore = compGrade?.scoreOutOf10 ?? null;
      const critRows = framework.criteria
        .filter((c) => c.competencyCode === comp.code)
        .map((c) => {
          const cg = evaluation.byCriterionCode[c.code];
          const cScore = cg?.scoreOutOf10 ?? null;
          return `
            <div class="detail-crit-row">
              <span class="detail-crit-code">${escapeHtml(c.code)}</span>
              <span class="detail-crit-count">${cg ? `${cg.doneCount}/${cg.totalCount} hitos` : "—"}</span>
              <span class="comp-grade ${gradeToneClass(cScore)}">${cScore !== null ? cScore.toFixed(2) : "—"}</span>
            </div>
          `;
        })
        .join("");

      return `
        <div class="detail-comp-block">
          <div class="detail-comp-header">
            <span class="detail-comp-code">${escapeHtml(comp.code)}</span>
            <span class="comp-grade comp-grade--ce ${gradeToneClass(compScore)}">${compScore !== null ? compScore.toFixed(2) : "—"}</span>
          </div>
          <div class="detail-crit-list">${critRows}</div>
        </div>
      `;
    })
    .join("");

  return `
    <div class="detail-heading">Desglose competencial (${escapeHtml(framework.label)})</div>
    <div class="detail-comp-grid">${itemsHtml}</div>
  `;
}

export function renderCompetencyLegend(framework: CompetencyFramework | null): string {
  if (!framework) return "";

  const blocks = framework.competencies
    .map((comp) => {
      const criteriaHtml = framework.criteria
        .filter((crit) => crit.competencyCode === comp.code)
        .map((crit) => {
          const easyCount = countMappedMilestones(framework, "easy", crit.code);
          const hardCount = countMappedMilestones(framework, "hard", crit.code);
          const knowledge =
            crit.basicKnowledge.length > 0
              ? `<span class="legend-knowledge">Saberes: ${escapeHtml(crit.basicKnowledge.join(" "))}</span>`
              : "";
          return `
            <li class="legend-criterion">
              <div class="legend-criterion-head">
                <span class="legend-code legend-code--crit">${escapeHtml(crit.code)}</span>
                <span class="legend-evidence">Fácil: ${easyCount} hitos · Difícil: ${hardCount} hitos</span>
                ${knowledge}
              </div>
              <p class="legend-text">${escapeHtml(crit.description)}</p>
            </li>
          `;
        })
        .join("");

      return `
        <article class="legend-competency">
          <div class="legend-competency-head">
            <span class="legend-code legend-code--ce">${escapeHtml(comp.code)}</span>
            <h3 class="legend-competency-title">${escapeHtml(comp.title)}</h3>
            <span class="legend-descriptors">${escapeHtml(comp.descriptors.join(", "))}</span>
          </div>
          <p class="legend-text">${escapeHtml(comp.description)}</p>
          <ul class="legend-criteria-list">${criteriaHtml}</ul>
        </article>
      `;
    })
    .join("");

  return `
    <details class="competency-legend-card" open>
      <summary class="competency-legend-summary">
        <span class="legend-summary-title">📚 Leyenda competencial — ${escapeHtml(framework.label)}</span>
        <span class="legend-summary-hint">Cada criterio se califica (0–10) según los hitos asociados en el modo jugado; cada CE es la media de sus criterios</span>
      </summary>
      <div class="competency-legend-body">
        <p class="legend-subtitle">${escapeHtml(framework.subtitle)}</p>
        <div class="legend-grid">${blocks}</div>
      </div>
    </details>
  `;
}
