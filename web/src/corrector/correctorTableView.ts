/**
 * Pure HTML template renderers for the corrector KPI summary strip, results
 * table headers, submission rows, and expandable detail inspection panels.
 *
 * All dynamic student and archive content is escaped via {@link escapeHtml}.
 */
import {
  allWarnings,
  formatDuration,
  type BatchSummary,
  type GradedSubmission,
} from "../domain/batchGrader";
import type { CompetencyFramework } from "../domain/competencies/types";
import type { SupportedLang } from "../domain/types";
import {
  formatCorrectorWarningMessage,
  formatCorrectorWarningShort,
  formatSubmissionError,
  tc,
} from "../i18n/correctorTranslations";
import { t, type TranslationKey } from "../i18n/translations";
import { escapeHtml } from "../ui/html";
import {
  getCompetencyColumnCount,
  renderCompetencyDetailCard,
  renderCompetencyHeaderCells,
  renderCompetencyRowCells,
  renderMilestoneCriteriaBadges,
} from "./competencyView";

/** Maps a 0–10 score to its semantic pill modifier class (`>= 8.5` high, `>= 5` mid, else low). */
function scoreClass(score: number): string {
  if (score >= 8.5) return "score-pill--high";
  if (score >= 5) return "score-pill--mid";
  return "score-pill--low";
}

/** Renders the four top-level KPI summary cards (loaded files, mean score, 100% completions, alerts/errors). */
export function renderSummaryCards(summary: BatchSummary, lang: SupportedLang): string {
  const avgText = summary.avgScoreAll !== null ? summary.avgScoreAll.toFixed(2) : "—";
  const avgBreakdownParts: string[] = [];
  if (summary.avgScoreEasy !== null) {
    avgBreakdownParts.push(tc(lang, "kpi_avg_easy", { avg: summary.avgScoreEasy.toFixed(2) }));
  }
  if (summary.avgScoreHard !== null) {
    avgBreakdownParts.push(tc(lang, "kpi_avg_hard", { avg: summary.avgScoreHard.toFixed(2) }));
  }
  const avgSub = avgBreakdownParts.length > 0 ? avgBreakdownParts.join(" · ") : tc(lang, "kpi_avg_none");
  const errorPart =
    summary.errorCount > 0 ? tc(lang, "kpi_loaded_error_part", { errors: summary.errorCount }) : "";

  return `
    <div class="kpi-card">
      <span class="kpi-label">${escapeHtml(tc(lang, "kpi_loaded"))}</span>
      <span class="kpi-value">${summary.total}</span>
      <span class="kpi-sub">${escapeHtml(tc(lang, "kpi_loaded_sub", { easy: summary.easyCount, hard: summary.hardCount, errorPart }))}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">${escapeHtml(tc(lang, "kpi_avg_score"))}</span>
      <span class="kpi-value ${summary.avgScoreAll !== null && summary.avgScoreAll >= 5 ? "kpi-value--good" : ""}">${avgText}</span>
      <span class="kpi-sub">${escapeHtml(avgSub)}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">${escapeHtml(tc(lang, "kpi_completed100"))}</span>
      <span class="kpi-value kpi-value--good">${summary.completed100Count}</span>
      <span class="kpi-sub">${escapeHtml(tc(lang, "kpi_completed100_sub", { valid: summary.validCount }))}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">${escapeHtml(tc(lang, "kpi_alerts_errors"))}</span>
      <span class="kpi-value ${summary.warningCount + summary.errorCount > 0 ? "kpi-value--warn" : ""}">${summary.warningCount + summary.errorCount}</span>
      <span class="kpi-sub">${escapeHtml(tc(lang, "kpi_alerts_errors_sub", { warnings: summary.warningCount, errors: summary.errorCount }))}</span>
    </div>
  `;
}

/**
 * Renders the `<th>` cells for the results table header, inserting dynamic
 * competency/criterion columns between the overall score and activity columns.
 */
export function renderTableHeaderRow(framework: CompetencyFramework | null, lang: SupportedLang): string {
  return `
    <th class="col-label">${escapeHtml(tc(lang, "col_label"))}</th>
    <th class="col-mode">${escapeHtml(tc(lang, "col_mode"))}</th>
    <th class="col-progress">${escapeHtml(tc(lang, "col_progress"))}</th>
    <th class="col-score">${escapeHtml(tc(lang, "col_score"))}</th>
    ${renderCompetencyHeaderCells(framework, lang)}
    <th class="col-activity">${escapeHtml(tc(lang, "col_activity"))}</th>
    <th class="col-alerts">${escapeHtml(tc(lang, "col_alerts"))}</th>
    <th class="col-actions">${escapeHtml(tc(lang, "col_actions"))}</th>
  `;
}

/** Renders a full-width placeholder row when active filters or search match zero submissions. */
export function renderEmptyFilteredRow(totalCols: number, lang: SupportedLang): string {
  return `<tr><td colspan="${totalCols}" class="corrector-empty">${escapeHtml(tc(lang, "empty_filtered"))}</td></tr>`;
}

/**
 * Renders the expanded inspection panel for a submission:
 * - Error rows display the localized failure reason and a teacher notes textarea.
 * - Valid rows display the milestone checklist (with criterion badges), competency
 *   breakdown card, warnings, dungeon signatures, teacher notes, numbered command
 *   history, and optional embedded report.
 */
function renderDetailPanel(
  sub: GradedSubmission,
  framework: CompetencyFramework | null,
  lang: SupportedLang,
): string {
  if (sub.status === "error") {
    return `
      <div class="detail-section">
        <div class="detail-heading">${escapeHtml(tc(lang, "detail_error_heading"))}</div>
        <div class="detail-warning-item is-error">${escapeHtml(formatSubmissionError(sub, lang))}</div>
        <label class="detail-heading" for="notes-${escapeHtml(sub.id)}">${escapeHtml(tc(lang, "detail_notes_label"))}</label>
        <textarea id="notes-${escapeHtml(sub.id)}" class="detail-notes-input" data-notes-id="${escapeHtml(sub.id)}" placeholder="${escapeHtml(tc(lang, "detail_notes_error_placeholder"))}">${escapeHtml(sub.teacherNotes)}</textarea>
      </div>
    `;
  }

  const warnings = allWarnings(sub);
  const checklistHtml = sub.checklist
    .map((item) => {
      const label = t(lang, `milestone_${item.id}` as TranslationKey);
      const critBadges = renderMilestoneCriteriaBadges(framework, sub.difficulty, item.id);
      return `
        <li class="detail-check-item ${item.done ? "is-done" : "is-pending"}">
          <span class="check-mark" aria-hidden="true">${item.done ? "✔" : "✘"}</span>
          <span>${escapeHtml(label)}</span>
          ${critBadges}
        </li>
      `;
    })
    .join("");

  const warningsHtml =
    warnings.length > 0
      ? `<ul class="detail-warning-list">${warnings
          .map(
            (w) =>
              `<li class="detail-warning-item ${w.severity === "error" ? "is-error" : ""}">⚠ ${escapeHtml(formatCorrectorWarningMessage(w, lang))}</li>`,
          )
          .join("")}</ul>`
      : `<p class="kpi-sub">${escapeHtml(tc(lang, "detail_alerts_none"))}</p>`;

  const sigsHtml =
    sub.signatures.length > 0
      ? sub.signatures
          .map(
            (sig) =>
              `<div class="detail-pre"><strong>${escapeHtml(sig.path)}</strong>\n${escapeHtml(sig.content.trim() || tc(lang, "detail_signature_empty"))}</div>`,
          )
          .join("")
      : `<p class="kpi-sub">${escapeHtml(tc(lang, "detail_signatures_none"))}</p>`;

  const historyText =
    sub.historyCommands.length > 0
      ? sub.historyCommands.map((cmd, idx) => `${String(idx + 1).padStart(3, " ")}  ${cmd}`).join("\n")
      : tc(lang, "detail_history_empty");

  const embeddedReportBlock = sub.embeddedReportText
    ? `<details class="detail-collapsible">
         <summary>${escapeHtml(tc(lang, "detail_embedded_report_summary"))}</summary>
         <pre class="detail-pre">${escapeHtml(sub.embeddedReportText)}</pre>
       </details>`
    : "";

  const competencyBreakdownHtml = renderCompetencyDetailCard(sub, framework, lang);

  return `
    <div class="detail-grid">
      <div class="detail-section">
        <div class="detail-heading">${escapeHtml(tc(lang, "detail_milestones_heading", { done: sub.doneCount, total: sub.totalCount }))}</div>
        <ul class="detail-checklist">${checklistHtml}</ul>
      </div>
      <div class="detail-section">
        ${competencyBreakdownHtml}
        <div class="detail-heading">${escapeHtml(tc(lang, "detail_alerts_heading"))}</div>
        ${warningsHtml}
        <div class="detail-heading">${escapeHtml(tc(lang, "detail_signatures_heading", { count: sub.signatures.length }))}</div>
        ${sigsHtml}
        <label class="detail-heading" for="notes-${escapeHtml(sub.id)}">${escapeHtml(tc(lang, "detail_notes_label"))}</label>
        <textarea id="notes-${escapeHtml(sub.id)}" class="detail-notes-input" data-notes-id="${escapeHtml(sub.id)}" placeholder="${escapeHtml(tc(lang, "detail_notes_placeholder"))}">${escapeHtml(sub.teacherNotes)}</textarea>
        <details class="detail-collapsible">
          <summary>${escapeHtml(tc(lang, "detail_history_summary", { count: sub.historyCommands.length }))}</summary>
          <pre class="detail-pre">${escapeHtml(historyText)}</pre>
        </details>
        ${embeddedReportBlock}
      </div>
    </div>
  `;
}

/** Options controlling how a submission table row is rendered. */
export interface RenderRowOptions {
  readonly framework: CompetencyFramework | null;
  readonly lang: SupportedLang;
  readonly isExpanded: boolean;
}

/**
 * Renders the primary `<tr>` for a graded submission, plus its full-width
 * companion detail `<tr>` when `opts.isExpanded` is `true`.
 */
export function renderSubmissionRow(sub: GradedSubmission, opts: RenderRowOptions): string {
  const { framework, lang, isExpanded } = opts;
  const warnings = allWarnings(sub);
  const totalCols = 7 + getCompetencyColumnCount(framework);

  const metaText =
    sub.status === "ok"
      ? `<span>${escapeHtml(tc(lang, "row_zip_prefix"))} ${escapeHtml(sub.fileName)}</span><span>${escapeHtml(tc(lang, "row_student_zip_prefix"))} ${escapeHtml(sub.student.firstName)} ${escapeHtml(sub.student.lastName)} (${escapeHtml(sub.student.group || tc(lang, "row_no_group"))})</span>`
      : `<span>${escapeHtml(tc(lang, "row_zip_prefix"))} ${escapeHtml(sub.fileName)}</span><span>${escapeHtml(tc(lang, "row_format_error"))}</span>`;

  const modeHtml =
    sub.status === "ok"
      ? `<div class="mode-cell">
           <span class="mode-badge ${sub.difficulty === "easy" ? "mode-badge--easy" : "mode-badge--hard"}">
             ${escapeHtml(sub.difficulty === "easy" ? tc(lang, "row_mode_easy_badge") : tc(lang, "row_mode_hard_badge"))}
           </span>
           <span class="lang-tag">${sub.lang.toUpperCase()}</span>
         </div>`
      : `<div class="mode-cell"><span class="mode-badge mode-badge--error">${escapeHtml(tc(lang, "row_mode_error_badge"))}</span></div>`;

  const progressHtml =
    sub.status === "ok"
      ? `<div class="mini-progress">
           <div class="mini-progress-bar"><div class="mini-progress-fill" style="width:${sub.percent}%"></div></div>
           <span class="mini-progress-text">${sub.doneCount}/${sub.totalCount} (${sub.percent}%)</span>
         </div>`
      : `<span class="kpi-sub">—</span>`;

  const scoreHtml =
    sub.status === "ok"
      ? `<span class="score-pill ${scoreClass(sub.scoreOutOf10)}">${sub.scoreOutOf10.toFixed(2)}</span>`
      : `<span class="score-pill score-pill--low">0.00</span>`;

  const compCellsHtml = renderCompetencyRowCells(sub, framework, lang);

  const activityHtml =
    sub.status === "ok"
      ? `<div class="activity-cell">${sub.historyCommands.length} ${escapeHtml(tc(lang, "row_cmd_unit"))} · ${escapeHtml(formatDuration(sub.durationSeconds))}</div>`
      : `<div class="activity-cell">—</div>`;

  const alertsHtml =
    sub.status === "error"
      ? `<div class="alerts-cell"><span class="alert-badge alert-badge--error" title="${escapeHtml(formatSubmissionError(sub, lang))}">${escapeHtml(tc(lang, "row_status_invalid"))}</span></div>`
      : warnings.length === 0
        ? `<div class="alerts-cell"><span class="alert-badge alert-badge--ok">${escapeHtml(tc(lang, "row_status_ok"))}</span></div>`
        : `<div class="alerts-cell">${warnings
            .map(
              (w) =>
                `<span class="alert-badge ${w.severity === "error" ? "alert-badge--error" : "alert-badge--warn"}" title="${escapeHtml(formatCorrectorWarningMessage(w, lang))}">⚠ ${escapeHtml(formatCorrectorWarningShort(w, lang))}</span>`,
            )
            .join("")}</div>`;

  const mainRow = `
    <tr class="submission-row ${sub.status === "error" ? "is-error-row" : ""}" data-row-id="${escapeHtml(sub.id)}">
      <td>
        <div class="teacher-label-cell">
          <input
            type="text"
            class="teacher-label-input"
            data-label-id="${escapeHtml(sub.id)}"
            value="${escapeHtml(sub.teacherLabel)}"
            aria-label="${escapeHtml(tc(lang, "row_label_aria", { file: sub.fileName }))}"
            placeholder="${escapeHtml(tc(lang, "row_label_placeholder"))}"
          />
          <div class="submission-meta">${metaText}</div>
        </div>
      </td>
      <td>${modeHtml}</td>
      <td>${progressHtml}</td>
      <td>${scoreHtml}</td>
      ${compCellsHtml}
      <td>${activityHtml}</td>
      <td>${alertsHtml}</td>
      <td>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-toggle-detail="${escapeHtml(sub.id)}" aria-expanded="${isExpanded}">
            ${escapeHtml(isExpanded ? tc(lang, "row_btn_hide") : tc(lang, "row_btn_details"))}
          </button>
          <button type="button" class="btn btn-danger btn-sm" data-remove-id="${escapeHtml(sub.id)}" title="${escapeHtml(tc(lang, "row_btn_remove_title"))}" aria-label="${escapeHtml(tc(lang, "row_btn_remove_aria", { file: sub.fileName }))}">✕</button>
        </div>
      </td>
    </tr>
  `;

  const detailRow = isExpanded
    ? `<tr class="detail-row" data-detail-for="${escapeHtml(sub.id)}"><td colspan="${totalCols}">${renderDetailPanel(sub, framework, lang)}</td></tr>`
    : "";

  return mainRow + detailRow;
}
