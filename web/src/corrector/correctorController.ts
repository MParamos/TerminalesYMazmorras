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

export type FilterMode = "all" | "easy" | "hard" | "warnings" | "errors";
export type SortMode = "order" | "label" | "score_desc" | "score_asc" | "difficulty" | "warnings";

export interface IncomingZipFile {
  readonly name: string;
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface IngestResult {
  readonly added: number;
  readonly total: number;
  readonly validCount: number;
}

export interface ImportLabelsResult {
  readonly totalInFile: number;
  readonly applied: number;
}

/**
 * Controlador de estado y lógica de orquestación del corrector masivo,
 * completamente desacoplado del DOM para facilitar su mantenimiento y testeo sin navegador.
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

  getSubmissions(): readonly GradedSubmission[] {
    return this.submissions;
  }

  hasSubmissions(): boolean {
    return this.submissions.length > 0;
  }

  getActiveFilter(): FilterMode {
    return this.activeFilter;
  }

  getActiveSort(): SortMode {
    return this.activeSort;
  }

  getActiveFramework(): CompetencyFramework | null {
    return this.activeFramework;
  }

  isExpanded(id: string): boolean {
    return this.expandedIds.has(id);
  }

  setFilter(mode: FilterMode): void {
    this.activeFilter = mode;
  }

  setSort(mode: SortMode): void {
    this.activeSort = mode;
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query;
  }

  setFrameworkById(frameworkId: string): void {
    this.activeFramework = getCompetencyFrameworkById(frameworkId);
  }

  toggleDetail(id: string): void {
    if (this.expandedIds.has(id)) {
      this.expandedIds.delete(id);
    } else {
      this.expandedIds.add(id);
    }
  }

  removeSubmission(id: string): void {
    this.submissions = this.submissions.filter((s) => s.id !== id);
    this.expandedIds.delete(id);
    this.recomputeForensics();
  }

  clear(): void {
    this.submissions = [];
    this.expandedIds.clear();
  }

  getSummary(): BatchSummary {
    return summarizeBatch(this.submissions);
  }

  getFilterCounts(): FilterCounts {
    return getFilterCounts(this.submissions);
  }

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

  commitTeacherLabelChange(): boolean {
    this.recomputeForensics();
    return this.activeSort === "label";
  }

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

  exportLabelsJson(): string {
    return exportTeacherLabelsJson(this.submissions);
  }

  buildCsv(lang: SupportedLang): string {
    return buildBatchCsv(this.getVisibleSubmissions(lang), this.activeFramework, getBatchExportLabels(lang));
  }

  buildTsv(lang: SupportedLang): string {
    return buildBatchTsv(this.getVisibleSubmissions(lang), this.activeFramework, getBatchExportLabels(lang));
  }

  private recomputeForensics(): void {
    this.submissions = analyzeBatchForensics(this.submissions);
  }
}
