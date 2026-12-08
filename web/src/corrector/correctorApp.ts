import {
  allWarnings,
  analyzeBatchForensics,
  buildBatchCsv,
  buildBatchTsv,
  exportTeacherLabelsJson,
  formatDuration,
  getFilterCounts,
  gradeSubmissionZip,
  parseTeacherLabelsJson,
  summarizeBatch,
  type GradedSubmission,
  type GradedSubmissionOk,
  type SubmissionWarning,
  type TeacherLabelMap,
} from "../domain/batchGrader";
import { COMPETENCY_FRAMEWORKS, getCompetencyFrameworkById } from "../domain/competencies/registry";
import type { CompetencyFramework } from "../domain/competencies/types";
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

function shortWarningLabel(warning: SubmissionWarning): string {
  switch (warning.code) {
    case "integrity_mismatch":
      return "SHA-256 alterado";
    case "duplicate_zip":
      return "ZIP duplicado";
    case "duplicate_history":
      return "Historial idéntico";
    case "fast_completion":
      return "Ritmo inusual";
    case "zero_history_with_progress":
      return "Sin historial";
    case "signature_name_mismatch":
      return "Firma distinta";
  }
}

function scoreClass(score: number): string {
  if (score >= 8.5) return "score-pill--high";
  if (score >= 5) return "score-pill--mid";
  return "score-pill--low";
}

function bootstrapCorrector(): void {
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
  const correctorFooter = document.getElementById("correctorFooter");
  if (correctorFooter) {
    mountCorrectorFooter(correctorFooter);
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
          return a.teacherLabel.localeCompare(b.teacherLabel, "es", { sensitivity: "base" });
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
          return da - db || a.teacherLabel.localeCompare(b.teacherLabel, "es");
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
    const summary = summarizeBatch(submissions);
    const avgText = summary.avgScoreAll !== null ? summary.avgScoreAll.toFixed(2) : "—";
    const avgBreakdownParts: string[] = [];
    if (summary.avgScoreEasy !== null) avgBreakdownParts.push(`Fácil: ${summary.avgScoreEasy.toFixed(2)}`);
    if (summary.avgScoreHard !== null) avgBreakdownParts.push(`Difícil: ${summary.avgScoreHard.toFixed(2)}`);
    const avgSub = avgBreakdownParts.length > 0 ? avgBreakdownParts.join(" · ") : "Sin entregas válidas";

    summaryStrip.innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Entregas cargadas</span>
        <span class="kpi-value">${summary.total}</span>
        <span class="kpi-sub">${summary.easyCount} Fácil · ${summary.hardCount} Difícil${summary.errorCount > 0 ? ` · ${summary.errorCount} error` : ""}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Nota media (/10)</span>
        <span class="kpi-value ${summary.avgScoreAll !== null && summary.avgScoreAll >= 5 ? "kpi-value--good" : ""}">${avgText}</span>
        <span class="kpi-sub">${escapeHtml(avgSub)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Completados 100 %</span>
        <span class="kpi-value kpi-value--good">${summary.completed100Count}</span>
        <span class="kpi-sub">de ${summary.validCount} entregas válidas</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Alertas / Errores</span>
        <span class="kpi-value ${summary.warningCount + summary.errorCount > 0 ? "kpi-value--warn" : ""}">${summary.warningCount + summary.errorCount}</span>
        <span class="kpi-sub">${summary.warningCount} avisos forenses · ${summary.errorCount} corruptos</span>
      </div>
    `;
  }

  function renderLegend(): void {
    if (!activeFramework) {
      competencyLegend.innerHTML = "";
      competencyLegend.classList.add("is-hidden");
      return;
    }
    competencyLegend.innerHTML = renderCompetencyLegend(activeFramework);
    competencyLegend.classList.remove("is-hidden");
  }

  function renderTableHeader(): void {
    resultsHeadRow.innerHTML = `
      <th class="col-label">Nombre asignado (editable)</th>
      <th class="col-mode">Modo</th>
      <th class="col-progress">Progreso</th>
      <th class="col-score">Nota /10</th>
      ${renderCompetencyHeaderCells(activeFramework)}
      <th class="col-activity">Actividad</th>
      <th class="col-alerts">Estado / Alertas</th>
      <th class="col-actions">Acciones</th>
    `;
  }

  function renderDetailPanel(sub: GradedSubmission): string {
    if (sub.status === "error") {
      return `
        <div class="detail-section">
          <div class="detail-heading">Error al leer el archivo</div>
          <div class="detail-warning-item is-error">${escapeHtml(sub.errorMessage)}</div>
          <label class="detail-heading" for="notes-${escapeHtml(sub.id)}">Observaciones del profesor (local)</label>
          <textarea id="notes-${escapeHtml(sub.id)}" class="detail-notes-input" data-notes-id="${escapeHtml(sub.id)}" placeholder="Anotaciones privadas sobre esta entrega...">${escapeHtml(sub.teacherNotes)}</textarea>
        </div>
      `;
    }

    const warnings = allWarnings(sub);
    const checklistHtml = sub.checklist
      .map((item) => {
        const label = t("es", `milestone_${item.id}` as TranslationKey);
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
                `<li class="detail-warning-item ${w.severity === "error" ? "is-error" : ""}">⚠ ${escapeHtml(w.message)}</li>`,
            )
            .join("")}</ul>`
        : `<p class="kpi-sub">Sin anomalías de integridad, ritmo ni similitud con el resto del lote.</p>`;

    const sigsHtml =
      sub.signatures.length > 0
        ? sub.signatures
            .map(
              (sig) =>
                `<div class="detail-pre"><strong>${escapeHtml(sig.path)}</strong>\n${escapeHtml(sig.content.trim() || "(vacío)")}</div>`,
            )
            .join("")
        : `<p class="kpi-sub">No se encontraron archivos de firma en la mazmorra.</p>`;

    const historyText =
      sub.historyCommands.length > 0
        ? sub.historyCommands.map((cmd, idx) => `${String(idx + 1).padStart(3, " ")}  ${cmd}`).join("\n")
        : "(Sin comandos registrados)";

    const embeddedReportBlock = sub.embeddedReportText
      ? `<details class="detail-collapsible">
           <summary>Ver informe .txt incluido en el .zip</summary>
           <pre class="detail-pre">${escapeHtml(sub.embeddedReportText)}</pre>
         </details>`
      : "";

    const competencyBreakdownHtml = renderCompetencyDetailCard(sub, activeFramework);

    return `
      <div class="detail-grid">
        <div class="detail-section">
          <div class="detail-heading">Hitos evaluados independientemente (${sub.doneCount}/${sub.totalCount})</div>
          <ul class="detail-checklist">${checklistHtml}</ul>
        </div>
        <div class="detail-section">
          ${competencyBreakdownHtml}
          <div class="detail-heading">Alertas e integridad</div>
          ${warningsHtml}
          <div class="detail-heading">Firmas detectadas (${sub.signatures.length})</div>
          ${sigsHtml}
          <label class="detail-heading" for="notes-${escapeHtml(sub.id)}">Observaciones del profesor (local)</label>
          <textarea id="notes-${escapeHtml(sub.id)}" class="detail-notes-input" data-notes-id="${escapeHtml(sub.id)}" placeholder="Anotaciones privadas para la calificación...">${escapeHtml(sub.teacherNotes)}</textarea>
          <details class="detail-collapsible">
            <summary>Ver historial de comandos (${sub.historyCommands.length})</summary>
            <pre class="detail-pre">${escapeHtml(historyText)}</pre>
          </details>
          ${embeddedReportBlock}
        </div>
      </div>
    `;
  }

  function renderRow(sub: GradedSubmission): string {
    const isExpanded = expandedIds.has(sub.id);
    const warnings = allWarnings(sub);
    const totalCols = 7 + getCompetencyColumnCount(activeFramework);

    const metaText =
      sub.status === "ok"
        ? `<span>ZIP: ${escapeHtml(sub.fileName)}</span><span>Alumno ZIP: ${escapeHtml(sub.student.firstName)} ${escapeHtml(sub.student.lastName)} (${escapeHtml(sub.student.group || "sin grupo")})</span>`
        : `<span>ZIP: ${escapeHtml(sub.fileName)}</span><span>Error de formato</span>`;

    const modeHtml =
      sub.status === "ok"
        ? `<div class="mode-cell">
             <span class="mode-badge ${sub.difficulty === "easy" ? "mode-badge--easy" : "mode-badge--hard"}">
               ${sub.difficulty === "easy" ? "Fácil · 10" : "Difícil · 25"}
             </span>
             <span class="lang-tag">${sub.lang.toUpperCase()}</span>
           </div>`
        : `<div class="mode-cell"><span class="mode-badge mode-badge--error">ERROR</span></div>`;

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

    const compCellsHtml = renderCompetencyRowCells(sub, activeFramework);

    const activityHtml =
      sub.status === "ok"
        ? `<div class="activity-cell">${sub.historyCommands.length} cmd · ${escapeHtml(formatDuration(sub.durationSeconds))}</div>`
        : `<div class="activity-cell">—</div>`;

    const alertsHtml =
      sub.status === "error"
        ? `<div class="alerts-cell"><span class="alert-badge alert-badge--error" title="${escapeHtml(sub.errorMessage)}">✘ Inválido</span></div>`
        : warnings.length === 0
          ? `<div class="alerts-cell"><span class="alert-badge alert-badge--ok">✔ OK</span></div>`
          : `<div class="alerts-cell">${warnings
              .map(
                (w) =>
                  `<span class="alert-badge ${w.severity === "error" ? "alert-badge--error" : "alert-badge--warn"}" title="${escapeHtml(w.message)}">⚠ ${escapeHtml(shortWarningLabel(w))}</span>`,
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
              aria-label="Nombre asignado para ${escapeHtml(sub.fileName)}"
              placeholder="Escribe el nombre real del alumno..."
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
              ${isExpanded ? "Ocultar" : "Detalles"}
            </button>
            <button type="button" class="btn btn-danger btn-sm" data-remove-id="${escapeHtml(sub.id)}" title="Quitar del lote" aria-label="Quitar ${escapeHtml(sub.fileName)}">✕</button>
          </div>
        </td>
      </tr>
    `;

    const detailRow = isExpanded
      ? `<tr class="detail-row" data-detail-for="${escapeHtml(sub.id)}"><td colspan="${totalCols}">${renderDetailPanel(sub)}</td></tr>`
      : "";

    return mainRow + detailRow;
  }

  const FILTER_LABELS: Readonly<Record<FilterMode, string>> = {
    all: "Todos",
    easy: "Modo Fácil",
    hard: "Modo Difícil",
    warnings: "Con alertas",
    errors: "Con error",
  };

  function renderFilterCounts(): void {
    const counts = getFilterCounts(submissions);
    for (const btn of filterButtons) {
      const mode = btn.dataset.filter as FilterMode | undefined;
      if (!mode) continue;
      btn.textContent = `${FILTER_LABELS[mode]} (${counts[mode]})`;
    }
  }

  function renderAll(): void {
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
      resultsBody.innerHTML = `<tr><td colspan="${totalCols}" class="corrector-empty">Ninguna entrega coincide con el filtro o búsqueda actual.</td></tr>`;
      return;
    }
    resultsBody.innerHTML = visible.map(renderRow).join("");
  }

  async function ingestFiles(fileList: FileList | readonly File[]): Promise<void> {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    let added = 0;
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let graded = await gradeSubmissionZip(file.name, bytes, nextOrder++);
      const savedOverride = savedLabelOverrides[graded.zipSha256];
      if (savedOverride) {
        graded = {
          ...graded,
          teacherLabel: savedOverride.teacherLabel || graded.teacherLabel,
          teacherNotes: savedOverride.teacherNotes || graded.teacherNotes,
        };
      }
      submissions.push(graded);
      added += 1;
    }

    recomputeForensics();
    renderAll();

    const okCount = submissions.filter((s): s is GradedSubmissionOk => s.status === "ok").length;
    showToast(`Añadida(s) ${added} entrega(s). Total en lote: ${submissions.length} (${okCount} válidas).`);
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
    const csv = buildBatchCsv(getVisibleSubmissions(), activeFramework);
    triggerDownload(csv, `Correccion_Terminales_Y_Mazmorras_${todaySlug()}.csv`, "text/csv;charset=utf-8");
    showToast("CSV exportado para Excel / LibreOffice Calc.");
  });

  copyTsvBtn.addEventListener("click", async () => {
    if (submissions.length === 0) return;
    try {
      await navigator.clipboard.writeText(buildBatchTsv(getVisibleSubmissions(), activeFramework));
      showToast("Tabla copiada al portapapeles (lista para pegar en Excel / Sheets).");
    } catch {
      showToast("No se pudo acceder al portapapeles. Usa Exportar CSV.", true);
    }
  });

  exportLabelsBtn.addEventListener("click", () => {
    if (submissions.length === 0) return;
    const json = exportTeacherLabelsJson(submissions);
    triggerDownload(json, `Etiquetas_Corrector_${todaySlug()}.json`, "application/json;charset=utf-8");
    showToast("Nombres y observaciones guardados en archivo .json local.");
  });

  importLabelsBtn.addEventListener("click", () => importLabelsInput.click());
  importLabelsInput.addEventListener("change", async () => {
    const file = importLabelsInput.files?.[0];
    importLabelsInput.value = "";
    if (!file) return;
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
      showToast(`Etiquetas cargadas (${Object.keys(parsed).length} en archivo, ${applied} aplicadas al lote actual).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  clearBatchBtn.addEventListener("click", () => {
    submissions = [];
    expandedIds.clear();
    renderAll();
    showToast("Lote limpiado.");
  });

  renderAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapCorrector);
} else {
  bootstrapCorrector();
}
