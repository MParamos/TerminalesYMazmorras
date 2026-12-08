/**
 * Pure HTML template renderers for competency-based grading UI elements:
 * dynamic table headers/cells, milestone criterion tags, per-submission
 * competency detail cards, and the expandable curriculum legend with
 * Easy/Hard milestone weight accordions.
 */
import {
  buildCompetencyColumnSpecs,
  computeMilestoneWeights,
  evaluateCompetencies,
  getCriteriaForMilestone,
} from "../domain/competencies/evaluator";
import { resolveLocalizedText, type CompetencyFramework } from "../domain/competencies/types";
import type { GradedSubmission, GradedSubmissionOk } from "../domain/batchGrader";
import type { ChecklistItemId } from "../domain/progressChecklist";
import type { GameDifficulty, SupportedLang } from "../domain/types";
import { tc } from "../i18n/correctorTranslations";
import { t, type TranslationKey } from "../i18n/translations";
import { escapeHtml } from "../ui/html";

/** Formats a percentage to 2 decimals using locale-appropriate decimal separator (`.` for EN, `,` for ES/FR). */
function formatPct(value: number, lang: SupportedLang): string {
  const fixed = value.toFixed(2);
  return lang === "en" ? `${fixed}%` : `${fixed.replace(".", ",")}%`;
}

/** Maps a nullable 0–10 competency or criterion grade to its semantic CSS tone class. */
function gradeToneClass(score: number | null): string {
  if (score === null) return "comp-grade--empty";
  if (score >= 8.5) return "comp-grade--high";
  if (score >= 5) return "comp-grade--mid";
  return "comp-grade--low";
}

/** Counts how many milestones in the specified difficulty map to `criterionCode`. */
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

/** Returns the number of dynamic competency + criterion columns (`0` when no framework is active). */
export function getCompetencyColumnCount(framework: CompetencyFramework | null): number {
  return framework ? buildCompetencyColumnSpecs(framework).length : 0;
}

/** Renders the dynamic competency and criterion `<th>` cells with localized description tooltips. */
export function renderCompetencyHeaderCells(
  framework: CompetencyFramework | null,
  lang: SupportedLang = "es",
): string {
  if (!framework) return "";
  return buildCompetencyColumnSpecs(framework, lang)
    .map(
      (col) =>
        `<th class="col-comp ${col.kind === "competency" ? "col-comp--ce" : "col-comp--crit"}" title="${escapeHtml(col.tooltip)}">${escapeHtml(col.code)}</th>`,
    )
    .join("");
}

/**
 * Renders the dynamic competency and criterion grade `<td>` cells for one
 * submission row, emitting em-dash placeholders when the submission errored.
 */
export function renderCompetencyRowCells(
  sub: GradedSubmission,
  framework: CompetencyFramework | null,
  lang: SupportedLang = "es",
): string {
  if (!framework) return "";
  const cols = buildCompetencyColumnSpecs(framework, lang);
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
        const tip = tc(lang, "comp_ce_tip", {
          code: col.code,
          criteria: grade?.criteriaCodes.join(", ") ?? "—",
        });
        return `<td class="comp-cell comp-cell--ce" data-comp-code="${escapeHtml(col.code)}"><span class="comp-grade comp-grade--ce ${gradeToneClass(score)}" title="${escapeHtml(tip)}">${text}</span></td>`;
      }
      const grade = evaluation.byCriterionCode[col.code];
      const score = grade?.scoreOutOf10 ?? null;
      const text = score !== null ? score.toFixed(2) : "—";
      const tip = grade
        ? tc(lang, "comp_crit_tip", {
            code: col.code,
            done: grade.doneCount,
            total: grade.totalCount,
          })
        : col.code;
      return `<td class="comp-cell comp-cell--crit" data-crit-code="${escapeHtml(col.code)}"><span class="comp-grade ${gradeToneClass(score)}" title="${escapeHtml(tip)}">${text}</span></td>`;
    })
    .join("");
}

/** Renders inline evaluation criterion code badges beside a checklist milestone item. */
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

/**
 * Renders the grouped specific-competency and child-criterion breakdown card
 * inside a valid submission's expandable detail panel.
 */
export function renderCompetencyDetailCard(
  sub: GradedSubmissionOk,
  framework: CompetencyFramework | null,
  lang: SupportedLang = "es",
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
              <span class="detail-crit-count">${cg ? escapeHtml(tc(lang, "comp_detail_milestones_count", { done: cg.doneCount, total: cg.totalCount })) : "—"}</span>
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
    <div class="detail-heading">${escapeHtml(tc(lang, "comp_detail_heading", { label: resolveLocalizedText(framework.label, lang) }))}</div>
    <div class="detail-comp-grid">${itemsHtml}</div>
  `;
}

/**
 * Renders a collapsible `<details>` table showing each milestone's exact percentage
 * contribution to its mapped criteria, specific competencies, and overall mode score.
 */
function renderMappingAccordion(
  framework: CompetencyFramework,
  difficulty: GameDifficulty,
  title: string,
  lang: SupportedLang,
): string {
  const rows = computeMilestoneWeights(framework, difficulty);
  const bodyHtml = rows
    .map((row, idx) => {
      const milestoneLabel = t(lang, `milestone_${row.milestoneId}` as TranslationKey);
      const criteriaHtml =
        row.criteriaContributions.length > 0
          ? row.criteriaContributions
              .map(
                (c) =>
                  `<span class="mapping-pill mapping-pill--crit" title="${escapeHtml(tc(lang, "comp_pill_crit_title", { code: c.criterionCode }))}">${escapeHtml(c.criterionCode)} (${formatPct(c.percentOfCriterion, lang)})</span>`,
              )
              .join(" ")
          : `<span class="kpi-sub">—</span>`;

      const ceHtml =
        row.competencyContributions.length > 0
          ? row.competencyContributions
              .map(
                (ce) =>
                  `<span class="mapping-pill mapping-pill--ce" title="${escapeHtml(tc(lang, "comp_pill_ce_title", { code: ce.competencyCode }))}">${escapeHtml(ce.competencyCode)}: +${formatPct(ce.percentOfCompetency, lang)}</span>`,
              )
              .join(" ")
          : `<span class="kpi-sub">—</span>`;

      return `
        <tr>
          <td class="mapping-num">${idx + 1}</td>
          <td class="mapping-milestone">${escapeHtml(milestoneLabel)}</td>
          <td class="mapping-pills">${criteriaHtml}</td>
          <td class="mapping-pills">${ceHtml}</td>
          <td class="mapping-general">+${formatPct(row.percentOfGeneral, lang)}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <details class="legend-mapping-accordion" data-mapping-difficulty="${difficulty}">
      <summary class="legend-mapping-summary">
        <span class="legend-mapping-chevron" aria-hidden="true">▸</span>
        <span>${escapeHtml(title)}</span>
        <span class="legend-mapping-count">${escapeHtml(tc(lang, "comp_accordion_count", { count: rows.length }))}</span>
      </summary>
      <div class="legend-mapping-table-wrap">
        <table class="legend-mapping-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${escapeHtml(tc(lang, "comp_col_milestone"))}</th>
              <th>${escapeHtml(tc(lang, "comp_col_criteria"))}</th>
              <th>${escapeHtml(tc(lang, "comp_col_ce"))}</th>
              <th>${escapeHtml(tc(lang, "comp_col_general"))}</th>
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
    </details>
  `;
}

/**
 * Renders the collapsible curriculum legend card describing each specific
 * competency, its exit-profile descriptors, child criteria, basic knowledge,
 * evidence counts per difficulty, and Easy/Hard milestone weight tables.
 */
export function renderCompetencyLegend(
  framework: CompetencyFramework | null,
  lang: SupportedLang = "es",
): string {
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
              ? `<span class="legend-knowledge">${escapeHtml(tc(lang, "comp_legend_knowledge", { items: crit.basicKnowledge.join(" ") }))}</span>`
              : "";
          return `
            <li class="legend-criterion">
              <div class="legend-criterion-head">
                <span class="legend-code legend-code--crit">${escapeHtml(crit.code)}</span>
                <span class="legend-evidence">${escapeHtml(tc(lang, "comp_legend_evidence", { easy: easyCount, hard: hardCount }))}</span>
                ${knowledge}
              </div>
              <p class="legend-text">${escapeHtml(resolveLocalizedText(crit.description, lang))}</p>
            </li>
          `;
        })
        .join("");

      return `
        <article class="legend-competency">
          <div class="legend-competency-head">
            <span class="legend-code legend-code--ce">${escapeHtml(comp.code)}</span>
            <h3 class="legend-competency-title">${escapeHtml(resolveLocalizedText(comp.title, lang))}</h3>
            <span class="legend-descriptors">${escapeHtml(comp.descriptors.join(", "))}</span>
          </div>
          <p class="legend-text">${escapeHtml(resolveLocalizedText(comp.description, lang))}</p>
          <ul class="legend-criteria-list">${criteriaHtml}</ul>
        </article>
      `;
    })
    .join("");

  const easyAccordion = renderMappingAccordion(
    framework,
    "easy",
    tc(lang, "comp_accordion_easy"),
    lang,
  );
  const hardAccordion = renderMappingAccordion(
    framework,
    "hard",
    tc(lang, "comp_accordion_hard"),
    lang,
  );

  return `
    <details class="competency-legend-card" open>
      <summary class="competency-legend-summary">
        <span class="legend-summary-title">${escapeHtml(tc(lang, "comp_legend_title", { label: resolveLocalizedText(framework.label, lang) }))}</span>
        <span class="legend-summary-hint">${escapeHtml(tc(lang, "comp_legend_hint"))}</span>
      </summary>
      <div class="competency-legend-body">
        <p class="legend-subtitle">${escapeHtml(resolveLocalizedText(framework.subtitle, lang))}</p>
        <div class="legend-grid">${blocks}</div>
        <div class="legend-accordions">
          ${easyAccordion}
          ${hardAccordion}
        </div>
      </div>
    </details>
  `;
}
