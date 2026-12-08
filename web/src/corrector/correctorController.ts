/**
 * DOM-independent state controller and orchestration layer for the batch corrector.
 *
 * Manages submission ingestion, cross-batch forensics, filtering, sorting,
 * row expansion state, active competency framework selection, teacher-label
 * overrides, and localized CSV/TSV/JSON export.
 */
import {
  allWarnings,
  analyzeBatchForensics,
  buildBatchCsv,
  buildBatchTsv,
  createOversizedSubmissionError,
  exportTeacherLabelsJson,
  getFilterCounts,
  gradeSubmissionZip,
  parseTeacherLabelsJson,
  summarizeBatch,
  type BatchSummary,
  type FilterCounts,
  type GradedSubmission,
  type GradedSubmissionOk,
  type TeacherLabelMap,
} from "../domain/batchGrader";
import { getCompetencyFrameworkById } from "../domain/competencies/registry";
import type { CompetencyFramework } from "../domain/competencies/types";
import type { SupportedLang } from "../domain/types";
import { MAX_SAVE_ZIP_BYTES } from "../domain/zipArchiveCodec";
import { getBatchExportLabels, tc } from "../i18n/correctorTranslations";

/** Filter chip modes supported by the corrector toolbar. */
export type FilterMode = "all" | "easy" | "hard" | "warnings" | "errors";

/** Sort criteria supported by the corrector results table. */
export type SortMode = "order" | "label" | "score_desc" | "score_asc" | "difficulty" | "warnings";

/** Minimal `File`-compatible contract allowing headless testing without DOM globals. */
export interface IncomingZipFile {
  readonly name: string;
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Summary returned after ingesting a batch of incoming ZIP files. */
export interface IngestResult {
  readonly added: number;
  readonly total: number;
  readonly validCount: number;
}

/** Summary returned after importing a teacher-labels JSON file. */
export interface ImportLabelsResult {
  readonly totalInFile: number;
  readonly applied: number;
}

/**
 * Stateful orchestrator for the batch corrector, completely decoupled from the
 * DOM for straightforward maintenance and headless unit testing.
 */
export class CorrectorController {
  private submissions: GradedSubmission[] = [];
  private savedLabelOverrides: TeacherLabelMap = {};
  private readonly expandedIds = new Set<string>();
  private activeFilter: FilterMode = "all";
  private activeSort: SortMode = "order";
  private activeFramework: CompetencyFramework | null = null;
  private searchQuery = "";
  private nextOrder = 1;

  /** Returns all loaded submissions in ingestion order (before filtering or sorting). */
  getSubmissions(): readonly GradedSubmission[] {
    return this.submissions;
  }

  /** Returns `true` when at least one submission (valid or errored) is loaded. */
  hasSubmissions(): boolean {
    return this.submissions.length > 0;
  }

  /** Returns the currently active filter chip mode. */
  getActiveFilter(): FilterMode {
    return this.activeFilter;
  }

  /** Returns the currently active sort order. */
  getActiveSort(): SortMode {
    return this.activeSort;
  }

  /** Returns the currently selected competency framework, or `null` if disabled. */
  getActiveFramework(): CompetencyFramework | null {
    return this.activeFramework;
  }

  /** Returns `true` if the inspection drawer for submission `id` is currently expanded. */
  isExpanded(id: string): boolean {
    return this.expandedIds.has(id);
  }

  /** Updates the active filter chip mode. */
  setFilter(mode: FilterMode): void {
    this.activeFilter = mode;
  }

  /** Updates the active sort mode. */
  setSort(mode: SortMode): void {
    this.activeSort = mode;
  }

  /** Updates the free-text search query applied by {@link getVisibleSubmissions}. */
  setSearchQuery(query: string): void {
    this.searchQuery = query;
  }

  /** Activates a registered competency framework by ID, or clears it for unknown/empty IDs. */
  setFrameworkById(frameworkId: string): void {
    this.activeFramework = getCompetencyFrameworkById(frameworkId);
  }

  /** Toggles the expanded detail drawer state for the given submission row ID. */
  toggleDetail(id: string): void {
    if (this.expandedIds.has(id)) {
      this.expandedIds.delete(id);
    } else {
      this.expandedIds.add(id);
    }
  }

  /** Removes a submission by ID, collapses its detail state, and recomputes cross-batch forensics. */
  removeSubmission(id: string): void {
    this.submissions = this.submissions.filter((s) => s.id !== id);
    this.expandedIds.delete(id);
    this.recomputeForensics();
  }

  /** Clears all loaded submissions and expanded rows while retaining cached `savedLabelOverrides`. */
  clear(): void {
    this.submissions = [];
    this.expandedIds.clear();
  }

  /** Computes aggregate batch KPI metrics across all currently loaded submissions. */
  getSummary(): BatchSummary {
    return summarizeBatch(this.submissions);
  }

  /** Computes dynamic filter-chip counts across all currently loaded submissions. */
  getFilterCounts(): FilterCounts {
    return getFilterCounts(this.submissions);
  }

  /**
   * Updates a submission's `teacherLabel` in place and caches the override by
   * `zipSha256` without running forensics (call {@link commitTeacherLabelChange} on blur/change).
   */
  updateTeacherLabel(id: string, value: string): void {
    this.submissions = this.submissions.map((s) => (s.id === id ? { ...s, teacherLabel: value } : s));
    const updated = this.submissions.find((s) => s.id === id);
    if (updated) {
      this.savedLabelOverrides[updated.zipSha256] = {
        teacherLabel: updated.teacherLabel,
        teacherNotes: updated.teacherNotes,
      };
    }
  }

  /** Updates a submission's `teacherNotes` in place and caches the override by `zipSha256`. */
  updateTeacherNotes(id: string, value: string): void {
    this.submissions = this.submissions.map((s) => (s.id === id ? { ...s, teacherNotes: value } : s));
    const updated = this.submissions.find((s) => s.id === id);
    if (updated) {
      this.savedLabelOverrides[updated.zipSha256] = {
        teacherLabel: updated.teacherLabel,
        teacherNotes: updated.teacherNotes,
      };
    }
  }

  /**
   * Finalizes a teacher label edit by refreshing cross-batch forensic peer names.
   *
   * @returns `true` if the active sort mode is `"label"`, signaling callers to re-render row order.
   */
  commitTeacherLabelChange(): boolean {
    this.recomputeForensics();
    return this.activeSort === "label";
  }

  /**
   * Returns the filtered, search-matched, and sorted subset of submissions.
   *
   * Error rows receive a `-1` sentinel score in score sorts, rank after Hard in
   * difficulty sort, and add `+10` weight in warning sort so they bubble to the top.
   */
  getVisibleSubmissions(lang: SupportedLang): GradedSubmission[] {
    const query = this.searchQuery.trim().toLowerCase();
    const filtered = this.submissions.filter((sub) => {
      if (this.activeFilter === "easy" && (sub.status !== "ok" || sub.difficulty !== "easy")) return false;
      if (this.activeFilter === "hard" && (sub.status !== "ok" || sub.difficulty !== "hard")) return false;
      if (this.activeFilter === "warnings" && allWarnings(sub).length === 0) return false;
      if (this.activeFilter === "errors" && sub.status !== "error") return false;

      if (!query) return true;
      const haystack = [
        sub.teacherLabel,
        sub.teacherNotes,
        sub.fileName,
        sub.status === "ok"
          ? `${sub.student.firstName} ${sub.student.lastName} ${sub.student.group}`
          : sub.errorMessage,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (this.activeSort) {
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

  /**
   * Grades and appends incoming ZIP files to the batch.
   *
   * Rejects files larger than {@link MAX_SAVE_ZIP_BYTES} before reading bytes into
   * memory, reapplies any cached `savedLabelOverrides` matching a file's SHA-256,
   * and recomputes cross-batch forensics once all files are appended.
   */
  async ingestFiles(files: readonly IncomingZipFile[], lang: SupportedLang): Promise<IngestResult> {
    if (files.length === 0) {
      return {
        added: 0,
        total: this.submissions.length,
        validCount: this.submissions.filter((s): s is GradedSubmissionOk => s.status === "ok").length,
      };
    }

    const maxMb = Math.round(MAX_SAVE_ZIP_BYTES / (1024 * 1024));
    let added = 0;
    for (const file of files) {
      let graded: GradedSubmission;
      if (file.size > MAX_SAVE_ZIP_BYTES) {
        const msg = tc(lang, "err_zip_too_large_preflight", {
          maxMb,
          actualMb: (file.size / (1024 * 1024)).toFixed(1),
        });
        graded = createOversizedSubmissionError(file.name, file.size, MAX_SAVE_ZIP_BYTES, this.nextOrder++, msg);
      } else {
        const bytes = new Uint8Array(await file.arrayBuffer());
        graded = await gradeSubmissionZip(file.name, bytes, this.nextOrder++);
        const savedOverride = this.savedLabelOverrides[graded.zipSha256];
        if (savedOverride) {
          graded = {
            ...graded,
            teacherLabel: savedOverride.teacherLabel || graded.teacherLabel,
            teacherNotes: savedOverride.teacherNotes || graded.teacherNotes,
          };
        }
      }
      this.submissions.push(graded);
      added += 1;
    }

    this.recomputeForensics();
    const validCount = this.submissions.filter((s): s is GradedSubmissionOk => s.status === "ok").length;
    return { added, total: this.submissions.length, validCount };
  }

  /**
   * Parses an exported teacher-labels JSON payload, merges it into the in-memory
   * override cache (so future uploads inherit labels too), applies matching entries
   * to currently loaded submissions, and refreshes forensic peer names.
   */
  importLabels(rawJson: string): ImportLabelsResult {
    const parsed = parseTeacherLabelsJson(rawJson);
    this.savedLabelOverrides = { ...this.savedLabelOverrides, ...parsed };
    let applied = 0;
    this.submissions = this.submissions.map((s) => {
      const entry = this.savedLabelOverrides[s.zipSha256];
      if (!entry) return s;
      applied += 1;
      return {
        ...s,
        teacherLabel: entry.teacherLabel || s.teacherLabel,
        teacherNotes: entry.teacherNotes || s.teacherNotes,
      };
    });
    this.recomputeForensics();
    return { totalInFile: Object.keys(parsed).length, applied };
  }

  /** Serializes all loaded submissions' teacher labels and notes to JSON. */
  exportLabelsJson(): string {
    return exportTeacherLabelsJson(this.submissions);
  }

  /** Exports the currently visible (filtered and sorted) rows as localized CSV. */
  buildCsv(lang: SupportedLang): string {
    return buildBatchCsv(this.getVisibleSubmissions(lang), this.activeFramework, getBatchExportLabels(lang));
  }

  /** Exports the currently visible (filtered and sorted) rows as localized TSV. */
  buildTsv(lang: SupportedLang): string {
    return buildBatchTsv(this.getVisibleSubmissions(lang), this.activeFramework, getBatchExportLabels(lang));
  }

  /** Re-runs cross-batch duplicate ZIP and history detection across all loaded submissions. */
  private recomputeForensics(): void {
    this.submissions = analyzeBatchForensics(this.submissions);
  }
}
