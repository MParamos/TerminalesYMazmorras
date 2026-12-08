/**
 * Browser entrypoint for the standalone batch corrector application.
 *
 * Wires DOM controls, drag-and-drop/file-picker ZIP ingestion, delegated table
 * editing, i18n reactivity, transient toast feedback, and CSV/TSV/JSON export
 * actions to {@link CorrectorController} and the HTML view renderers.
 */
import { MAX_LABELS_JSON_BYTES } from "../domain/batchGrader";
import { COMPETENCY_FRAMEWORKS } from "../domain/competencies/registry";
import { resolveLocalizedText } from "../domain/competencies/types";
import type { SupportedLang } from "../domain/types";
import {
  applyCorrectorDomTranslations,
  formatTeacherLabelsError,
  tc,
  type CorrectorTranslationKey,
} from "../i18n/correctorTranslations";
import { I18nStore, renderFlagSelectorHtml } from "../i18n/i18nStore";
import { mountCorrectorFooter } from "../ui/footer";
import { getCompetencyColumnCount, renderCompetencyLegend } from "./competencyView";
import { CorrectorController, type FilterMode, type SortMode } from "./correctorController";
import {
  renderEmptyFilteredRow,
  renderSubmissionRow,
  renderSummaryCards,
  renderTableHeaderRow,
} from "./correctorTableView";

/** Triggers a client-side file download from an in-memory string and revokes its blob URL after 10 s. */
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

/** Returns the current UTC date formatted as `YYYY-MM-DD` for export filenames. */
function todaySlug(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Maps each filter chip mode to its localized label translation key. */
const FILTER_LABEL_KEYS: Readonly<Record<FilterMode, CorrectorTranslationKey>> = {
  all: "filter_all",
  easy: "filter_easy",
  hard: "filter_hard",
  warnings: "filter_warnings",
  errors: "filter_errors",
};

/**
 * Bootstraps the corrector UI once the DOM is ready: initializes i18n, mounts
 * shared chrome, populates competency frameworks, binds event listeners, and
 * performs the initial render.
 */
function bootstrapCorrector(): void {
  const i18n = new I18nStore(window.location.search, {
    pageTitle: (lang) => tc(lang, "page_title"),
  });
  const controller = new CorrectorController();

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
  const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".filter-chip[data-filter]"));
  const simLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-sim-link]")).map((el) => ({
    el,
    baseHref: el.getAttribute("href") || "./",
  }));

  const headerLang = document.getElementById("correctorHeaderLang");
  if (headerLang) {
    headerLang.innerHTML = renderFlagSelectorHtml(i18n.t("lang_selector_aria"));
    i18n.bindFlagButtons(headerLang);
  }
  const correctorFooter = document.getElementById("correctorFooter");
  if (correctorFooter) {
    mountCorrectorFooter(correctorFooter, i18n);
  }

  const frameworkOptions: Array<{ readonly option: HTMLOptionElement; readonly id: string }> = [];
  for (const fw of COMPETENCY_FRAMEWORKS) {
    const opt = document.createElement("option");
    opt.value = fw.id;
    opt.textContent = resolveLocalizedText(fw.label, i18n.getLang());
    competencySelect.appendChild(opt);
    frameworkOptions.push({ option: opt, id: fw.id });
  }

  /** Updates framework `<option>` labels and simulator navigation links when the active language changes. */
  function syncLanguageDependentChrome(lang: SupportedLang): void {
    for (const { option, id } of frameworkOptions) {
      const fw = COMPETENCY_FRAMEWORKS.find((f) => f.id === id);
      if (fw) option.textContent = resolveLocalizedText(fw.label, lang);
    }
    for (const { el, baseHref } of simLinks) {
      el.setAttribute("href", `${baseHref}?lang=${lang}`);
    }
  }

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  /** Displays a transient toast notification and auto-hides it after 4.5 seconds. */
  function showToast(message: string, isError = false): void {
    statusToast.textContent = message;
    statusToast.classList.toggle("is-error", isError);
    statusToast.classList.remove("is-hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      statusToast.classList.add("is-hidden");
    }, 4500);
  }

  let lastLegendKey = "";
  /**
   * Re-renders the competency legend only when the active framework or language
   * changes, preserving the open/closed state of the outer card and difficulty accordions.
   */
  function renderLegendPreservingOpenState(lang: SupportedLang): void {
    const framework = controller.getActiveFramework();
    const nextKey = `${framework?.id ?? ""}|${lang}`;
    if (nextKey === lastLegendKey) return;

    if (!framework) {
      lastLegendKey = nextKey;
      competencyLegend.innerHTML = "";
      competencyLegend.classList.add("is-hidden");
      return;
    }

    const prevCard = competencyLegend.querySelector<HTMLDetailsElement>("details.competency-legend-card");
    const wasCardOpen = prevCard ? prevCard.open : true;
    const openAccordions = new Set<string>();
    competencyLegend
      .querySelectorAll<HTMLDetailsElement>("details.legend-mapping-accordion[open]")
      .forEach((d) => {
        if (d.dataset.mappingDifficulty) openAccordions.add(d.dataset.mappingDifficulty);
      });

    lastLegendKey = nextKey;
    competencyLegend.innerHTML = renderCompetencyLegend(framework, lang);
    competencyLegend.classList.remove("is-hidden");

    const nextCard = competencyLegend.querySelector<HTMLDetailsElement>("details.competency-legend-card");
    if (nextCard) nextCard.open = wasCardOpen;
    competencyLegend
      .querySelectorAll<HTMLDetailsElement>("details.legend-mapping-accordion")
      .forEach((d) => {
        if (d.dataset.mappingDifficulty && openAccordions.has(d.dataset.mappingDifficulty)) {
          d.open = true;
        }
      });
  }

  /** Synchronizes all DOM regions (KPIs, filter chips, legend, table, and toolbar buttons) with controller state. */
  function renderAll(): void {
    const lang = i18n.getLang();
    const framework = controller.getActiveFramework();

    summaryStrip.innerHTML = renderSummaryCards(controller.getSummary(), lang);

    const counts = controller.getFilterCounts();
    for (const btn of filterButtons) {
      const mode = btn.dataset.filter as FilterMode | undefined;
      if (!mode) continue;
      btn.textContent = `${tc(lang, FILTER_LABEL_KEYS[mode])} (${counts[mode]})`;
    }

    renderLegendPreservingOpenState(lang);
    resultsHeadRow.innerHTML = renderTableHeaderRow(framework, lang);

    const hasAny = controller.hasSubmissions();
    const totalCols = 7 + getCompetencyColumnCount(framework);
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

    const visible = controller.getVisibleSubmissions(lang);
    if (visible.length === 0) {
      resultsBody.innerHTML = renderEmptyFilteredRow(totalCols, lang);
      return;
    }

    resultsBody.innerHTML = visible
      .map((sub) => renderSubmissionRow(sub, { framework, lang, isExpanded: controller.isExpanded(sub.id) }))
      .join("");
  }

  /** Ingests dropped or picker-selected ZIP files, re-renders the UI, and announces the result. */
  async function handleFiles(fileList: FileList | readonly File[]): Promise<void> {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const res = await controller.ingestFiles(files, i18n.getLang());
    renderAll();
    showToast(
      tc(i18n.getLang(), "toast_ingested", {
        added: res.added,
        total: res.total,
        ok: res.validCount,
      }),
    );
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
      void handleFiles(e.dataTransfer.files);
    }
  });
  zipFilesInput.addEventListener("change", () => {
    if (zipFilesInput.files?.length) {
      void handleFiles(zipFilesInput.files);
      zipFilesInput.value = "";
    }
  });

  for (const btn of filterButtons) {
    btn.addEventListener("click", () => {
      controller.setFilter((btn.dataset.filter as FilterMode) ?? "all");
      for (const b of filterButtons) b.classList.toggle("is-active", b === btn);
      renderAll();
    });
  }

  searchInput.addEventListener("input", () => {
    controller.setSearchQuery(searchInput.value);
    renderAll();
  });

  sortSelect.addEventListener("change", () => {
    controller.setSort((sortSelect.value as SortMode) ?? "order");
    renderAll();
  });

  competencySelect.addEventListener("change", () => {
    controller.setFrameworkById(competencySelect.value);
    renderAll();
  });

  // Event delegation on the table body so inline label/notes edits preserve input focus.
  resultsBody.addEventListener("input", (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target instanceof HTMLInputElement && target.dataset.labelId) {
      controller.updateTeacherLabel(target.dataset.labelId, target.value);
    } else if (target instanceof HTMLTextAreaElement && target.dataset.notesId) {
      controller.updateTeacherNotes(target.dataset.notesId, target.value);
    }
  });

  resultsBody.addEventListener("change", (e) => {
    const target = e.target as HTMLElement | null;
    if (target instanceof HTMLInputElement && target.dataset.labelId) {
      if (controller.commitTeacherLabelChange()) {
        renderAll();
      }
    }
  });

  resultsBody.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button");
    if (!target) return;
    if (target.dataset.toggleDetail) {
      controller.toggleDetail(target.dataset.toggleDetail);
      renderAll();
      return;
    }
    if (target.dataset.removeId) {
      controller.removeSubmission(target.dataset.removeId);
      renderAll();
    }
  });

  exportCsvBtn.addEventListener("click", () => {
    if (!controller.hasSubmissions()) return;
    const lang = i18n.getLang();
    triggerDownload(
      controller.buildCsv(lang),
      tc(lang, "export_csv_filename", { date: todaySlug() }),
      "text/csv;charset=utf-8",
    );
    showToast(tc(lang, "toast_csv_exported"));
  });

  copyTsvBtn.addEventListener("click", async () => {
    if (!controller.hasSubmissions()) return;
    const lang = i18n.getLang();
    try {
      await navigator.clipboard.writeText(controller.buildTsv(lang));
      showToast(tc(lang, "toast_tsv_copied"));
    } catch {
      showToast(tc(lang, "toast_tsv_failed"), true);
    }
  });

  exportLabelsBtn.addEventListener("click", () => {
    if (!controller.hasSubmissions()) return;
    const lang = i18n.getLang();
    triggerDownload(
      controller.exportLabelsJson(),
      tc(lang, "export_labels_filename", { date: todaySlug() }),
      "application/json;charset=utf-8",
    );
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
      const { totalInFile, applied } = controller.importLabels(await file.text());
      renderAll();
      showToast(tc(lang, "toast_labels_imported", { total: totalInFile, applied }));
    } catch (err) {
      showToast(formatTeacherLabelsError(err, lang), true);
    }
  });

  clearBatchBtn.addEventListener("click", () => {
    controller.clear();
    renderAll();
    showToast(tc(i18n.getLang(), "toast_batch_cleared"));
  });

  i18n.subscribe((lang) => {
    applyCorrectorDomTranslations(document, lang);
    syncLanguageDependentChrome(lang);
    renderAll();
  });

  const initialLang = i18n.getLang();
  i18n.applyToDocument(false);
  applyCorrectorDomTranslations(document, initialLang);
  syncLanguageDependentChrome(initialLang);
  renderAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapCorrector);
} else {
  bootstrapCorrector();
}
