import { AuditClient, type SerialChannel } from "../audit/auditClient";
import type { LoadingFlowMode, LoadingMilestoneId } from "../domain/loadingProgress";
import { buildChecklist, isChecklistComplete } from "../domain/progressChecklist";
import { buildPosixUsername, escapeRegExp } from "../domain/studentIdentity";
import type {
  AuditReport,
  GameDifficulty,
  ProgressSnapshot,
  StudentProfile,
} from "../domain/types";
import { buildSaveZip } from "../domain/zipArchiveCodec";
import type { SupportedLang } from "../i18n/placeholderNames";
import type { TranslationKey } from "../i18n/translations";
import type { SessionStartResult } from "../ui/sessionModal";
import type { VictoryDetails } from "../ui/victoryModal";

export interface SessionI18nLike {
  getLang(): SupportedLang;
  setLang(lang: SupportedLang, syncToUrl?: boolean): void;
  t(key: TranslationKey, vars?: Record<string, string | number>): string;
  subscribe(listener: (lang: SupportedLang) => void): () => void;
}

export interface SessionVmBridgeLike {
  preloadAssets(onStage?: (stage: "downloading") => void): Promise<void>;
  bootFromSnapshot(onStage?: (stage: "downloading" | "decompressing" | "booting") => void): Promise<void>;
  sendTty0Text(text: string): void;
  onTty0Byte(listener: (byte: number) => void): () => void;
  getSerial1Channel(): SerialChannel;
}

export interface SessionTerminalLike {
  writeByte(byte: number): void;
  writeSystemNotice(msg: string): void;
  getDimensions(): { cols: number; rows: number };
  focus(): void;
  clearScreen(): void;
  resetTranscript(): void;
  getTranscriptLength(): number;
  getRawTranscript(): string;
  waitForCleanOutputAfter(fromRawOffset: number, pattern: RegExp, timeoutMs?: number): Promise<boolean>;
}

export interface SessionAuditClientLike {
  ping(timeoutMs?: number): Promise<void>;
  setUser(
    username: string,
    respawn?: boolean,
    timeoutMs?: number,
    hostname?: string,
    difficulty?: GameDifficulty,
    lang?: SupportedLang,
  ): Promise<string>;
  setHostname(hostname: string, timeoutMs?: number): Promise<string>;
  resize(cols: number, rows: number, timeoutMs?: number): Promise<void>;
  getProgress(timeoutMs?: number): Promise<ProgressSnapshot>;
  runAudit(timeoutMs?: number): Promise<AuditReport>;
  restoreCheckpoint(
    tarGzBytes: Uint8Array,
    onProgress?: (pct: number) => void,
    timeoutMs?: number,
  ): Promise<void>;
  dispose(): void;
}

export interface SessionProgressPanelLike {
  setDifficulty(diff: GameDifficulty): void;
  update(snapshot: ProgressSnapshot): void;
  reset(difficulty?: GameDifficulty): void;
}

export interface SessionMapModalLike {
  open(): void;
  close(): void;
  update(
    difficulty: GameDifficulty,
    currentRoom: string,
    visitedRooms: readonly string[],
    lang?: SupportedLang,
  ): void;
  reset(difficulty: GameDifficulty, lang?: SupportedLang): void;
}

export interface SessionLoadingModalLike {
  open(mode: LoadingFlowMode): void;
  setMilestone(
    id: LoadingMilestoneId,
    options?: {
      readonly subProgressPct?: number;
      readonly vars?: Record<string, string | number>;
    },
  ): void;
  close(): void;
}

export interface SessionVictoryModalLike {
  open(details: VictoryDetails): void;
  close(): void;
}

export interface SessionAuxModalsLike {
  openHelp(): void;
  confirmReset(): Promise<boolean>;
}

export interface SessionTopBarLike {
  setStudent(student: StudentProfile | null, difficulty?: GameDifficulty): void;
  setStatus(
    key: TranslationKey,
    state: "loading" | "ready" | "busy" | "error",
    vars?: Record<string, string | number>,
  ): void;
  setControlsEnabled(enabled: boolean): void;
  setGameLang(lang: SupportedLang | null): void;
}

export interface GameSessionControllerDeps {
  readonly i18n: SessionI18nLike;
  readonly vmBridge: SessionVmBridgeLike;
  readonly terminal: SessionTerminalLike;
  readonly progressPanel: SessionProgressPanelLike;
  readonly mapModal: SessionMapModalLike;
  readonly loadingModal: SessionLoadingModalLike;
  readonly victoryModal: SessionVictoryModalLike;
  readonly auxModals: SessionAuxModalsLike;
  readonly topBar: SessionTopBarLike;
  readonly downloadBlob: (bytes: Uint8Array, filename: string, mimeType: string) => void;
  readonly createAuditClient?: (channel: SerialChannel) => SessionAuditClientLike;
  readonly saveZipBuilder?: typeof buildSaveZip;
  readonly pollIntervalMs?: number;
  readonly afterEnterDelayMs?: number;
}

export function makeUserPromptRegex(username: string): RegExp {
  return new RegExp(`${escapeRegExp(username)}@[a-z0-9-]+:[^\\n]*\\$$`);
}

export class GameSessionController {
  private readonly deps: GameSessionControllerDeps;
  private readonly createAuditClient: (channel: SerialChannel) => SessionAuditClientLike;
  private readonly saveZipBuilder: typeof buildSaveZip;
  private readonly pollIntervalMs: number;
  private readonly afterEnterDelayMs: number;

  private auditClient: SessionAuditClientLike | null = null;
  private activeStudent: StudentProfile | null = null;
  private activePosixUser = "aventurero";
  private activeDifficulty: GameDifficulty = "easy";
  private activeGameLang: SupportedLang;
  private lastAppliedVmHost = "";
  private sessionStartedAtIso = "";
  private priorTranscript = "";
  private sessionActive = false;
  private operationBusy = false;
  private victoryShownForSession = false;

  private progressPollTimer: ReturnType<typeof setInterval> | null = null;
  private progressEnterTimer: ReturnType<typeof setTimeout> | null = null;
  private progressRefreshInFlight = false;

  private readonly unsubscribeTty0: () => void;
  private readonly unsubscribeI18n: () => void;

  constructor(deps: GameSessionControllerDeps) {
    this.deps = deps;
    this.createAuditClient = deps.createAuditClient ?? ((ch) => new AuditClient(ch));
    this.saveZipBuilder = deps.saveZipBuilder ?? buildSaveZip;
    this.pollIntervalMs = deps.pollIntervalMs ?? 8_000;
    this.afterEnterDelayMs = deps.afterEnterDelayMs ?? 1_500;
    this.activeGameLang = deps.i18n.getLang();

    this.unsubscribeTty0 = deps.vmBridge.onTty0Byte((byte) => {
      this.deps.terminal.writeByte(byte);
    });

    this.unsubscribeI18n = deps.i18n.subscribe(() => {
      if (this.sessionActive && !this.operationBusy && this.auditClient) {
        void this.syncVmHostname().catch(() => {
          // Ignorar errores transitorios de cambio de hostname
        });
      }
    });
  }

  public isSessionActive(): boolean {
    return this.sessionActive;
  }

  public isBusy(): boolean {
    return this.operationBusy;
  }

  public getActivePosixUser(): string {
    return this.activePosixUser;
  }

  public preloadVmAssets(): void {
    void this.deps.vmBridge
      .preloadAssets(() => this.deps.topBar.setStatus("status_downloading_vm", "loading"))
      .then(
        () => {
          if (!this.sessionActive) {
            this.deps.topBar.setStatus("status_ready_identify", "ready");
          }
        },
        () => {
          // Si falla la precarga en segundo plano, se reintentará al pulsar "Entrar en la mazmorra"
        },
      );
  }

  public handleTerminalInput(text: string): void {
    if (this.sessionActive && !this.operationBusy) {
      this.deps.vmBridge.sendTty0Text(text);
      if (text.includes("\r") || text.includes("\n")) {
        this.scheduleProgressAfterEnter();
      }
    }
  }

  public handleTerminalResize(cols: number, rows: number): void {
    if (this.auditClient && this.sessionActive && !this.operationBusy) {
      void this.auditClient.resize(cols, rows).catch(() => {
        // Ignorar errores transitorios de resize durante arranque/reinicio
      });
    }
  }

  public openMap(): void {
    this.deps.mapModal.open();
    void this.refreshProgress();
  }

  public async refreshProgress(): Promise<void> {
    if (!this.auditClient || !this.sessionActive || this.operationBusy || this.progressRefreshInFlight) {
      return;
    }
    this.progressRefreshInFlight = true;
    try {
      const snapshot = await this.auditClient.getProgress(15_000);
      if (this.sessionActive) {
        this.applyProgressSnapshot(snapshot);
        this.maybeShowVictory(snapshot);
      }
    } catch {
      // Un fallo transitorio de STATUS no debe molestar al alumno; se reintenta en el siguiente ciclo
    } finally {
      this.progressRefreshInFlight = false;
    }
  }

  public async startSession(result: SessionStartResult): Promise<void> {
    if (this.operationBusy) return;
    this.operationBusy = true;
    this.victoryShownForSession = false;
    this.deps.victoryModal.close();
    this.deps.topBar.setControlsEnabled(false);
    this.deps.loadingModal.open(result.mode);
    let startedOk = false;
    try {
      await this.startFreshVm((stage) => this.deps.loadingModal.setMilestone(stage));
      this.deps.terminal.clearScreen();
      this.deps.terminal.resetTranscript();

      if (result.mode === "new") {
        await this.runNewSessionFlow(result);
      } else {
        await this.runResumeSessionFlow(result);
      }

      this.deps.loadingModal.setMilestone("ready");
      this.sessionActive = true;
      startedOk = true;
      this.deps.topBar.setStatus("status_online", "ready");
    } finally {
      this.deps.loadingModal.close();
      this.operationBusy = false;
      this.deps.topBar.setControlsEnabled(this.sessionActive);
    }

    if (startedOk) {
      this.deps.terminal.focus();
      this.startProgressPolling();
    }
  }

  public async resetSession(): Promise<void> {
    if (!this.sessionActive || this.operationBusy) return;
    const confirmed = await this.deps.auxModals.confirmReset();
    if (!confirmed) return;

    this.operationBusy = true;
    this.victoryShownForSession = false;
    this.deps.victoryModal.close();
    this.activeGameLang = this.deps.i18n.getLang();
    this.deps.topBar.setGameLang(this.activeGameLang);
    this.deps.topBar.setControlsEnabled(false);
    this.deps.topBar.setStatus("status_resetting", "busy");
    this.deps.progressPanel.reset(this.activeDifficulty);
    this.deps.mapModal.reset(this.activeDifficulty, this.activeGameLang);
    this.deps.loadingModal.open("reset");
    let resetOk = false;
    try {
      await this.startFreshVm((stage) => {
        if (stage !== "downloading") {
          this.deps.loadingModal.setMilestone(stage);
        }
      });
      this.deps.terminal.clearScreen();
      this.deps.terminal.resetTranscript();
      this.deps.loadingModal.setMilestone("user");
      this.activePosixUser = await this.applyStudentLinuxUser(
        this.activePosixUser,
        true,
        this.activeDifficulty,
        this.activeGameLang,
      );
      await this.syncVmHostname().catch(() => {});
      this.priorTranscript = "";
      this.sessionStartedAtIso = new Date().toISOString();
      this.deps.terminal.clearScreen();
      this.deps.terminal.resetTranscript();
      this.deps.terminal.writeSystemNotice(this.deps.i18n.t("notice_reset_done"));
      this.deps.vmBridge.sendTty0Text("\n");
      this.deps.loadingModal.setMilestone("ready");
      this.deps.topBar.setStatus("status_ready_entrada", "ready");
      resetOk = true;
    } catch (err) {
      this.deps.topBar.setStatus("status_reset_error", "error");
      this.deps.terminal.writeSystemNotice(
        this.deps.i18n.t("notice_reset_error", {
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    } finally {
      this.deps.loadingModal.close();
      this.operationBusy = false;
      this.deps.topBar.setControlsEnabled(true);
    }

    if (resetOk) {
      this.deps.terminal.focus();
      void this.refreshProgress();
    }
  }

  public async saveZip(): Promise<void> {
    if (!this.sessionActive || !this.activeStudent || !this.auditClient || this.operationBusy) {
      return;
    }
    this.operationBusy = true;
    this.deps.topBar.setControlsEnabled(false);
    this.deps.topBar.setStatus("status_saving_zip", "busy");
    try {
      const audit = await this.auditClient.runAudit(25_000);
      this.applyProgressSnapshot(audit);
      const built = await this.saveZipBuilder({
        student: this.activeStudent,
        posixUsername: this.activePosixUser,
        difficulty: this.activeDifficulty,
        lang: this.activeGameLang,
        filePrefix: this.deps.i18n.t("zip_filename_prefix"),
        audit,
        sessionStartedAtIso: this.sessionStartedAtIso,
        savedAtIso: new Date().toISOString(),
        priorTranscript: this.priorTranscript,
        currentRawTranscript: this.deps.terminal.getRawTranscript(),
      });
      this.deps.downloadBlob(built.zipBytes, built.filename, "application/zip");
      this.deps.topBar.setStatus("status_saved_file", "ready", { filename: built.filename });
      this.deps.terminal.focus();
    } catch (err) {
      this.deps.topBar.setStatus("status_save_error", "error");
      this.deps.terminal.writeSystemNotice(
        this.deps.i18n.t("notice_save_error", {
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    } finally {
      this.operationBusy = false;
      this.deps.topBar.setControlsEnabled(true);
    }
  }

  public dispose(): void {
    this.stopProgressPolling();
    this.unsubscribeTty0();
    this.unsubscribeI18n();
    this.auditClient?.dispose();
    this.auditClient = null;
    this.sessionActive = false;
  }

  private applyProgressSnapshot(snapshot: ProgressSnapshot): void {
    this.deps.progressPanel.update(snapshot);
    this.deps.mapModal.update(
      snapshot.difficulty ?? this.activeDifficulty,
      snapshot.currentRoom ?? "",
      snapshot.visitedRooms ?? [""],
      snapshot.lang ?? this.activeGameLang,
    );
  }

  private maybeShowVictory(snapshot: ProgressSnapshot): void {
    if (this.victoryShownForSession || !this.activeStudent) return;
    const checklist = buildChecklist(snapshot);
    if (isChecklistComplete(checklist)) {
      this.victoryShownForSession = true;
      this.deps.victoryModal.open({
        student: this.activeStudent,
        difficulty: snapshot.difficulty ?? this.activeDifficulty,
        completedCount: checklist.length,
      });
    }
  }

  private startProgressPolling(): void {
    this.stopProgressPolling();
    void this.refreshProgress();
    this.progressPollTimer = setInterval(() => void this.refreshProgress(), this.pollIntervalMs);
  }

  private stopProgressPolling(): void {
    if (this.progressPollTimer) clearInterval(this.progressPollTimer);
    if (this.progressEnterTimer) clearTimeout(this.progressEnterTimer);
    this.progressPollTimer = null;
    this.progressEnterTimer = null;
  }

  private scheduleProgressAfterEnter(): void {
    if (this.progressEnterTimer) clearTimeout(this.progressEnterTimer);
    this.progressEnterTimer = setTimeout(() => {
      this.progressEnterTimer = null;
      void this.refreshProgress();
    }, this.afterEnterDelayMs);
  }

  private async syncVmHostname(): Promise<void> {
    if (!this.auditClient) return;
    const targetHost = this.deps.i18n.t("vm_hostname");
    if (targetHost === this.lastAppliedVmHost) return;
    this.lastAppliedVmHost = await this.auditClient.setHostname(targetHost);
  }

  private async applyStudentLinuxUser(
    username: string,
    respawn: boolean,
    difficulty: GameDifficulty,
    lang: SupportedLang,
  ): Promise<string> {
    const beforeOffset = this.deps.terminal.getTranscriptLength();
    const targetHost = this.deps.i18n.t("vm_hostname");
    const appliedUser = await this.auditClient!.setUser(
      username,
      respawn,
      25_000,
      targetHost,
      difficulty,
      lang,
    );
    this.lastAppliedVmHost = targetHost;
    if (respawn) {
      await this.deps.terminal.waitForCleanOutputAfter(
        beforeOffset,
        makeUserPromptRegex(appliedUser),
        25_000,
      );
      const { cols, rows } = this.deps.terminal.getDimensions();
      await this.auditClient!.resize(cols, rows).catch(() => {});
    }
    return appliedUser;
  }

  private async startFreshVm(
    onMilestone?: (stage: "downloading" | "decompressing" | "booting" | "connecting") => void,
  ): Promise<void> {
    this.auditClient?.dispose();
    this.auditClient = null;
    this.lastAppliedVmHost = "";
    await this.deps.vmBridge.bootFromSnapshot((stage) => {
      this.deps.topBar.setStatus(
        stage === "downloading" ? "status_downloading_vm" : "status_restoring_snapshot",
        "loading",
      );
      onMilestone?.(stage);
    });
    onMilestone?.("connecting");
    this.auditClient = this.createAuditClient(this.deps.vmBridge.getSerial1Channel());
    await this.auditClient.ping(15_000);
  }

  private async runNewSessionFlow(
    result: Extract<SessionStartResult, { readonly mode: "new" }>,
  ): Promise<void> {
    this.activeStudent = result.student;
    this.activeDifficulty = result.difficulty;
    this.activeGameLang = this.deps.i18n.getLang();
    this.sessionStartedAtIso = new Date().toISOString();
    this.priorTranscript = "";
    this.deps.progressPanel.reset(this.activeDifficulty);
    this.deps.mapModal.reset(this.activeDifficulty, this.activeGameLang);
    this.deps.topBar.setStudent(this.activeStudent, this.activeDifficulty);
    this.deps.topBar.setGameLang(this.activeGameLang);
    this.deps.topBar.setStatus("status_preparing_user", "busy");
    this.deps.loadingModal.setMilestone("user");

    this.activePosixUser = await this.applyStudentLinuxUser(
      buildPosixUsername(this.activeStudent),
      true,
      this.activeDifficulty,
      this.activeGameLang,
    );
    await this.syncVmHostname().catch(() => {});
    this.deps.terminal.clearScreen();
    this.deps.terminal.resetTranscript();
    this.deps.terminal.writeSystemNotice(
      this.deps.i18n.t("notice_welcome", { title: this.deps.i18n.t("app_title") }),
    );
    this.deps.vmBridge.sendTty0Text("\n");
  }

  private async runResumeSessionFlow(
    result: Extract<SessionStartResult, { readonly mode: "resume" }>,
  ): Promise<void> {
    const { state, restoredTarGzBytes } = result.saved;
    this.activeStudent = state.student;
    this.activeDifficulty = state.difficulty === "easy" ? "easy" : "hard";
    this.activeGameLang = state.lang === "en" || state.lang === "fr" ? state.lang : "es";
    if (this.deps.i18n.getLang() !== this.activeGameLang) {
      this.deps.i18n.setLang(this.activeGameLang, true);
    }
    this.sessionStartedAtIso = state.sessionStartedAtIso;
    this.priorTranscript = state.priorTranscript;
    this.deps.progressPanel.reset(this.activeDifficulty);
    this.deps.mapModal.reset(this.activeDifficulty, this.activeGameLang);
    this.deps.topBar.setStudent(this.activeStudent, this.activeDifficulty);
    this.deps.topBar.setGameLang(this.activeGameLang);
    this.deps.topBar.setStatus("status_configuring_restore", "busy");
    this.deps.loadingModal.setMilestone("user");

    const targetPosixUser = state.posixUsername || buildPosixUsername(this.activeStudent);
    this.activePosixUser = await this.applyStudentLinuxUser(
      targetPosixUser,
      false,
      this.activeDifficulty,
      this.activeGameLang,
    );

    const beforeRestoreOffset = this.deps.terminal.getTranscriptLength();
    this.deps.loadingModal.setMilestone("transferring", { subProgressPct: 0, vars: { pct: 0 } });
    await this.auditClient!.restoreCheckpoint(restoredTarGzBytes, (pct) => {
      this.deps.topBar.setStatus("status_restoring_pct", "busy", { pct });
      this.deps.loadingModal.setMilestone("transferring", { subProgressPct: pct, vars: { pct } });
    });

    // Esperar al respawn real de getty/login/bash tras RESTORE_COMMIT (ya con el usuario del alumno)
    this.deps.topBar.setStatus("status_starting_restored", "busy");
    this.deps.loadingModal.setMilestone("starting_restored");
    const promptRe = makeUserPromptRegex(this.activePosixUser);
    await this.deps.terminal.waitForCleanOutputAfter(beforeRestoreOffset, promptRe, 20_000);

    const { cols, rows } = this.deps.terminal.getDimensions();
    await this.auditClient!.resize(cols, rows).catch(() => {});
    await this.syncVmHostname().catch(() => {});

    this.deps.terminal.clearScreen();
    this.deps.terminal.resetTranscript();
    this.deps.terminal.writeSystemNotice(
      this.deps.i18n.t("notice_restored", {
        name: `${this.activeStudent.firstName} ${this.activeStudent.lastName}`,
      }),
    );
    const afterNoticeOffset = this.deps.terminal.getTranscriptLength();
    this.deps.vmBridge.sendTty0Text("pwd\n");
    await this.deps.terminal.waitForCleanOutputAfter(afterNoticeOffset, promptRe, 5_000);

    const snapshot = await this.auditClient!.getProgress(15_000).catch(() => null);
    if (snapshot) {
      this.applyProgressSnapshot(snapshot);
      if (isChecklistComplete(buildChecklist(snapshot))) {
        this.victoryShownForSession = true;
      }
    }
  }
}
