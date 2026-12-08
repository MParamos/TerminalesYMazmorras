import {
  allWarnings,
  analyzeBatchForensics,
  buildBatchCsv,
  buildBatchTsv,
  createOversizedSubmissionError,
  exportTeacherLabelsJson,
  formatDuration,
  getFilterCounts,
  gradeSubmissionZip,
  MAX_LABELS_JSON_BYTES,
  parseTeacherLabelsJson,
  summarizeBatch,
  type GradedSubmission,
  type GradedSubmissionOk,
  type TeacherLabelMap,
} from "../domain/batchGrader";
import { MAX_SAVE_ZIP_BYTES } from "../domain/zipArchiveCodec";
import { COMPETENCY_FRAMEWORKS, getCompetencyFrameworkById } from "../domain/competencies/registry";
import type { CompetencyFramework } from "../domain/competencies/types";
import {
  applyCorrectorDomTranslations,
  formatCorrectorWarningMessage,
  formatCorrectorWarningShort,
  getBatchExportLabels,
  tc,
  type CorrectorTranslationKey,
} from "../i18n/correctorTranslations";
import { I18nStore, renderFlagSelectorHtml } from "../i18n/i18nStore";
import { t, type TranslationKey } from "../i18n/translations";
import {
  getCompetencyColumnCount,
  renderCompetencyDetailCard,
  renderCompetencyHeaderCells,
  renderCompetencyLegend,
  renderCompetencyRowCells,
  renderMilestoneCriteriaBadges,
} from "./competencyView";
import { mountCorrectorFooter } from "../ui/footer";

type FilterMode = "all" | "easy" | "hard" | "warnings" | "errors";
type SortMode = "order" | "label" | "score_desc" | "score_asc" | "difficulty" | "warnings";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function todaySlug(): string {
  return new Date().toISOString().slice(0, 10);
}

function scoreClass(score: number): string {
  if (score >= 8.5) return "score-pill--high";
  if (score >= 5) return "score-pill--mid";
  return "score-pill--low";
}

const FILTER_LABEL_KEYS: Readonly<Record<FilterMode, CorrectorTranslationKey>> = {
  all: "filter_all",
  easy: "filter_easy",
  hard: "filter_hard",
  warnings: "filter_warnings",
  errors: "filter_errors",
};

function bootstrapCorrector(): void {
  const i18n = new I18nStore(window.location.search, {
    pageTitle: (lang) => tc(lang, "page_title"),
  });

  const dropZone = document.getElementById("dropZone") as HTMLElement;
  const zipFilesInput = document.getElementById("zipFilesInput") as HTMLInputElement;
  const summaryStrip = document.getElementById("summaryStrip") as HTMLElement;
  const searchInput = document.getElementById("searchInput") as HTMLInputElement;
  const sortSelect = document.getElementById("sortSelect") as HTMLSelectElement;
  const competencySelect = document.getElementById("competencySelect") as HTMLSelectElement;
  const competencyLegend = document.getElementById("competencyLegend") as HTMLElement;
  const resultsHeadRow = document.getElementById("resultsHeadRow") as HTMLTableRowElement;
  const exportCsvBtn = document.getElementById("exportCsvBtn") as HTMLButtonElement;
  const copyTsvBtn = document.getElementById("copyTsvBtn") as HTMLButtonElement;
  const exportLabelsBtn = document.getElementById("exportLabelsBtn") as HTMLButtonElement;
  const importLabelsBtn = document.getElementById("importLabelsBtn") as HTMLButtonElement;
  const importLabelsInput = document.getElementById("importLabelsInput") as HTMLInputElement;
  const clearBatchBtn = document.getElementById("clearBatchBtn") as HTMLButtonElement;
  const statusToast = document.getElementById("statusToast") as HTMLElement;
  const emptyState = document.getElementById("emptyState") as HTMLElement;
  const tableWrapper = document.getElementById("tableWrapper") as HTMLElement;
  const resultsBody = document.getElementById("resultsBody") as HTMLElement;
  const headerLang = document.getElementById("correctorHeaderLang");
  if (headerLang) {
    headerLang.innerHTML = renderFlagSelectorHtml(i18n.t("lang_selector_aria"));
    i18n.bindFlagButtons(headerLang);
  }
  const correctorFooter = document.getElementById("correctorFooter");
  if (correctorFooter) {
    mountCorrectorFooter(correctorFooter, i18n);
  }
  const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".filter-chip[data-filter]"));

  for (const fw of COMPETENCY_FRAMEWORKS) {
    const opt = document.createElement("option");
    opt.value = fw.id;
    opt.textContent = fw.label;
    competencySelect.appendChild(opt);
  }

  let submissions: GradedSubmission[] = [];
  let savedLabelOverrides: TeacherLabelMap = {};
  const expandedIds = new Set<string>();
  let activeFilter: FilterMode = "all";
  let activeSort: SortMode = "order";
  let activeFramework: CompetencyFramework | null = null;
  let searchQuery = "";
  let nextOrder = 1;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function showToast(message: string, isError = false): void {
    statusToast.textContent = message;
    statusToast.classList.toggle("is-error", isError);
    statusToast.classList.remove("is-hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      statusToast.classList.add("is-hidden");
    }, 4500);
  }

  function recomputeForensics(): void {
    submissions = analyzeBatchForensics(submissions);
  }

  function getVisibleSubmissions(): GradedSubmission[] {
    const lang = i18n.getLang();
    const query = searchQuery.trim().toLowerCase();
    const filtered = submissions.filter((sub) => {
      if (activeFilter === "easy" && (sub.status !== "ok" || sub.difficulty !== "easy")) return false;
      if (activeFilter === "hard" && (sub.status !== "ok" || sub.difficulty !== "hard")) return false;
      if (activeFilter === "warnings" && allWarnings(sub).length === 0) return false;
      if (activeFilter === "errors" && sub.status !== "error") return false;

      if (!query) return true;
      const haystack = [
        sub.teacherLabel,
        sub.teacherNotes,
        sub.fileName,
        sub.status === "ok" ? `${sub.student.firstName} ${sub.student.lastName} ${sub.student.group}` : sub.errorMessage,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (activeSort) {
        case "label":
          return a.teacherLabel.localeCompare(b.teacherLabel, lang, { sensitivity: "base" });
        case "score_desc": {
          const sa = a.status === "ok" ? a.scoreOutOf10 : -1;
          const sb = b.status === "ok" ? b.scoreOutOf10 : -1;
          return sb - sa || a.loadedAtOrder - b.loadedAtOrder;
        }
        case "score_asc": {
          const sa = a.status === "ok" ? a.scoreOutOf10 : -1;
          const sb = b.status === "ok" ? b.scoreOutOf10 : -1;
          return sa - sb || a.loadedAtOrder - b.loadedAtOrder;
        }
        case "difficulty": {
          const da = a.status === "ok" ? (a.difficulty === "easy" ? 0 : 1) : 2;
          const db = b.status === "ok" ? (b.difficulty === "easy" ? 0 : 1) : 2;
          return da - db || a.teacherLabel.localeCompare(b.teacherLabel, lang);
        }
        case "warnings": {
          const wa = allWarnings(a).length + (a.status === "error" ? 10 : 0);
          const wb = allWarnings(b).length + (b.status === "error" ? 10 : 0);
          return wb - wa || a.loadedAtOrder - b.loadedAtOrder;
        }
        default:
          return a.loadedAtOrder - b.loadedAtOrder;
      }
    });
    return sorted;
  }

  function renderSummary(): void {
    const lang = i18n.getLang();
    const summary = summarizeBatch(submissions);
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

    summaryStrip.innerHTML = `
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

  function renderLegend(): void {
    if (!activeFramework) {
      competencyLegend.innerHTML = "";
      competencyLegend.classList.add("is-hidden");
      return;
    }
    competencyLegend.innerHTML = renderCompetencyLegend(activeFramework, i18n.getLang());
    competencyLegend.classList.remove("is-hidden");
  }

  function renderTableHeader(): void {
    const lang = i18n.getLang();
    resultsHeadRow.innerHTML = `
      <th class="col-label">${escapeHtml(tc(lang, "col_label"))}</th>
      <th class="col-mode">${escapeHtml(tc(lang, "col_mode"))}</th>
      <th class="col-progress">${escapeHtml(tc(lang, "col_progress"))}</th>
      <th class="col-score">${escapeHtml(tc(lang, "col_score"))}</th>
      ${renderCompetencyHeaderCells(activeFramework)}
      <th class="col-activity">${escapeHtml(tc(lang, "col_activity"))}</th>
      <th class="col-alerts">${escapeHtml(tc(lang, "col_alerts"))}</th>
      <th class="col-actions">${escapeHtml(tc(lang, "col_actions"))}</th>
    `;
  }

  function renderDetailPanel(sub: GradedSubmission): string {
    const lang = i18n.getLang();
    if (sub.status === "error") {
      return `
        <div class="detail-section">
          <div class="detail-heading">${escapeHtml(tc(lang, "detail_error_heading"))}</div>
          <div class="detail-warning-item is-error">${escapeHtml(sub.errorMessage)}</div>
          <label class="detail-heading" for="notes-${escapeHtml(sub.id)}">${escapeHtml(tc(lang, "detail_notes_label"))}</label>
          <textarea id="notes-${escapeHtml(sub.id)}" class="detail-notes-input" data-notes-id="${escapeHtml(sub.id)}" placeholder="${escapeHtml(tc(lang, "detail_notes_error_placeholder"))}">${escapeHtml(sub.teacherNotes)}</textarea>
        </div>
      `;
    }

    const warnings = allWarnings(sub);
    const checklistHtml = sub.checklist
      .map((item) => {
        const label = t(lang, `milestone_${item.id}` as TranslationKey);
        const critBadges = renderMilestoneCriteriaBadges(activeFramework, sub.difficulty, item.id);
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

    const competencyBreakdownHtml = renderCompetencyDetailCard(sub, activeFramework, lang);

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

  function renderRow(sub: GradedSubmission): string {
    const lang = i18n.getLang();
    const isExpanded = expandedIds.has(sub.id);
    const warnings = allWarnings(sub);
    const totalCols = 7 + getCompetencyColumnCount(activeFramework);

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

    const compCellsHtml = renderCompetencyRowCells(sub, activeFramework, lang);

    const activityHtml =
      sub.status === "ok"
        ? `<div class="activity-cell">${sub.historyCommands.length} ${escapeHtml(tc(lang, "row_cmd_unit"))} · ${escapeHtml(formatDuration(sub.durationSeconds))}</div>`
        : `<div class="activity-cell">—</div>`;

    const alertsHtml =
      sub.status === "error"
        ? `<div class="alerts-cell"><span class="alert-badge alert-badge--error" title="${escapeHtml(sub.errorMessage)}">${escapeHtml(tc(lang, "row_status_invalid"))}</span></div>`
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
      ? `<tr class="detail-row" data-detail-for="${escapeHtml(sub.id)}"><td colspan="${totalCols}">${renderDetailPanel(sub)}</td></tr>`
      : "";

    return mainRow + detailRow;
  }

  function renderFilterCounts(): void {
    const lang = i18n.getLang();
    const counts = getFilterCounts(submissions);
    for (const btn of filterButtons) {
      const mode = btn.dataset.filter as FilterMode | undefined;
      if (!mode) continue;
      btn.textContent = `${tc(lang, FILTER_LABEL_KEYS[mode])} (${counts[mode]})`;
    }
  }

  function renderAll(): void {
    const lang = i18n.getLang();
    renderSummary();
    renderFilterCounts();
    renderLegend();
    renderTableHeader();
    const hasAny = submissions.length > 0;
    const totalCols = 7 + getCompetencyColumnCount(activeFramework);
    exportCsvBtn.disabled = !hasAny;
    copyTsvBtn.disabled = !hasAny;
    exportLabelsBtn.disabled = !hasAny;
    clearBatchBtn.disabled = !hasAny;

    emptyState.classList.toggle("is-hidden", hasAny);
    tableWrapper.classList.toggle("is-hidden", !hasAny);

    if (!hasAny) {
      resultsBody.innerHTML = "";
      return;
    }

    const visible = getVisibleSubmissions();
    if (visible.length === 0) {
      resultsBody.innerHTML = `<tr><td colspan="${totalCols}" class="corrector-empty">${escapeHtml(tc(lang, "empty_filtered"))}</td></tr>`;
      return;
    }
    resultsBody.innerHTML = visible.map(renderRow).join("");
  }

  async function ingestFiles(fileList: FileList | readonly File[]): Promise<void> {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const lang = i18n.getLang();
    const maxMb = Math.round(MAX_SAVE_ZIP_BYTES / (1024 * 1024));
    let added = 0;
    for (const file of files) {
      let graded: GradedSubmission;
      if (file.size > MAX_SAVE_ZIP_BYTES) {
        const msg = tc(lang, "err_zip_too_large_preflight", {
          maxMb,
          actualMb: (file.size / (1024 * 1024)).toFixed(1),
        });
        graded = createOversizedSubmissionError(file.name, file.size, MAX_SAVE_ZIP_BYTES, nextOrder++, msg);
      } else {
        const bytes = new Uint8Array(await file.arrayBuffer());
        graded = await gradeSubmissionZip(file.name, bytes, nextOrder++);
        const savedOverride = savedLabelOverrides[graded.zipSha256];
        if (savedOverride) {
          graded = {
            ...graded,
            teacherLabel: savedOverride.teacherLabel || graded.teacherLabel,
            teacherNotes: savedOverride.teacherNotes || graded.teacherNotes,
          };
        }
      }
      submissions.push(graded);
      added += 1;
    }

    recomputeForensics();
    renderAll();

    const okCount = submissions.filter((s): s is GradedSubmissionOk => s.status === "ok").length;
    showToast(tc(i18n.getLang(), "toast_ingested", { added, total: submissions.length, ok: okCount }));
  }

  dropZone.addEventListener("click", () => zipFilesInput.click());
  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      zipFilesInput.click();
    }
  });
  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("is-dragover");
  });
  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("is-dragover");
  });
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("is-dragover");
    if (e.dataTransfer?.files?.length) {
      void ingestFiles(e.dataTransfer.files);
    }
  });
  zipFilesInput.addEventListener("change", () => {
    if (zipFilesInput.files?.length) {
      void ingestFiles(zipFilesInput.files);
      zipFilesInput.value = "";
    }
  });

  for (const btn of filterButtons) {
    btn.addEventListener("click", () => {
      activeFilter = (btn.dataset.filter as FilterMode) ?? "all";
      for (const b of filterButtons) b.classList.toggle("is-active", b === btn);
      renderAll();
    });
  }

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderAll();
  });

  sortSelect.addEventListener("change", () => {
    activeSort = (sortSelect.value as SortMode) ?? "order";
    renderAll();
  });

  competencySelect.addEventListener("change", () => {
    activeFramework = getCompetencyFrameworkById(competencySelect.value);
    renderAll();
  });

  // Delegación de eventos en la tabla (edición sin perder foco)
  resultsBody.addEventListener("input", (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target instanceof HTMLInputElement && target.dataset.labelId) {
      const id = target.dataset.labelId;
      submissions = submissions.map((s) => (s.id === id ? { ...s, teacherLabel: target.value } : s));
      const updated = submissions.find((s) => s.id === id);
      if (updated) {
        savedLabelOverrides[updated.zipSha256] = {
          teacherLabel: updated.teacherLabel,
          teacherNotes: updated.teacherNotes,
        };
      }
      return;
    }
    if (target instanceof HTMLTextAreaElement && target.dataset.notesId) {
      const id = target.dataset.notesId;
      submissions = submissions.map((s) => (s.id === id ? { ...s, teacherNotes: target.value } : s));
      const updated = submissions.find((s) => s.id === id);
      if (updated) {
        savedLabelOverrides[updated.zipSha256] = {
          teacherLabel: updated.teacherLabel,
          teacherNotes: updated.teacherNotes,
        };
      }
    }
  });

  resultsBody.addEventListener("change", (e) => {
    const target = e.target as HTMLElement | null;
    if (target instanceof HTMLInputElement && target.dataset.labelId) {
      recomputeForensics();
      if (activeSort === "label") {
        renderAll();
      }
    }
  });

  resultsBody.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button");
    if (!target) return;

    const detailId = target.dataset.toggleDetail;
    if (detailId) {
      if (expandedIds.has(detailId)) {
        expandedIds.delete(detailId);
      } else {
        expandedIds.add(detailId);
      }
      renderAll();
      return;
    }

    const removeId = target.dataset.removeId;
    if (removeId) {
      submissions = submissions.filter((s) => s.id !== removeId);
      expandedIds.delete(removeId);
      recomputeForensics();
      renderAll();
    }
  });

  exportCsvBtn.addEventListener("click", () => {
    if (submissions.length === 0) return;
    const lang = i18n.getLang();
    const csv = buildBatchCsv(getVisibleSubmissions(), activeFramework, getBatchExportLabels(lang));
    triggerDownload(csv, tc(lang, "export_csv_filename", { date: todaySlug() }), "text/csv;charset=utf-8");
    showToast(tc(lang, "toast_csv_exported"));
  });

  copyTsvBtn.addEventListener("click", async () => {
    if (submissions.length === 0) return;
    const lang = i18n.getLang();
    try {
      await navigator.clipboard.writeText(
        buildBatchTsv(getVisibleSubmissions(), activeFramework, getBatchExportLabels(lang)),
      );
      showToast(tc(lang, "toast_tsv_copied"));
    } catch {
      showToast(tc(lang, "toast_tsv_failed"), true);
    }
  });

  exportLabelsBtn.addEventListener("click", () => {
    if (submissions.length === 0) return;
    const lang = i18n.getLang();
    const json = exportTeacherLabelsJson(submissions);
    triggerDownload(json, tc(lang, "export_labels_filename", { date: todaySlug() }), "application/json;charset=utf-8");
    showToast(tc(lang, "toast_labels_exported"));
  });

  importLabelsBtn.addEventListener("click", () => importLabelsInput.click());
  importLabelsInput.addEventListener("change", async () => {
    const file = importLabelsInput.files?.[0];
    importLabelsInput.value = "";
    if (!file) return;
    const lang = i18n.getLang();
    if (file.size > MAX_LABELS_JSON_BYTES) {
      showToast(
        tc(lang, "toast_labels_too_large", { maxMb: Math.round(MAX_LABELS_JSON_BYTES / (1024 * 1024)) }),
        true,
      );
      return;
    }
    try {
      const parsed = parseTeacherLabelsJson(await file.text());
      savedLabelOverrides = { ...savedLabelOverrides, ...parsed };
      let applied = 0;
      submissions = submissions.map((s) => {
        const entry = savedLabelOverrides[s.zipSha256];
        if (!entry) return s;
        applied += 1;
        return {
          ...s,
          teacherLabel: entry.teacherLabel || s.teacherLabel,
          teacherNotes: entry.teacherNotes || s.teacherNotes,
        };
      });
      recomputeForensics();
      renderAll();
      showToast(tc(lang, "toast_labels_imported", { total: Object.keys(parsed).length, applied }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  clearBatchBtn.addEventListener("click", () => {
    submissions = [];
    expandedIds.clear();
    renderAll();
    showToast(tc(i18n.getLang(), "toast_batch_cleared"));
  });

  i18n.subscribe((lang) => {
    applyCorrectorDomTranslations(document, lang);
    renderAll();
  });

  i18n.applyToDocument(false);
  applyCorrectorDomTranslations(document, i18n.getLang());
  renderAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapCorrector);
} else {
  bootstrapCorrector();
}
