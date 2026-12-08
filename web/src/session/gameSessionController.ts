/**
 * Core application session orchestrator for the browser dungeon simulator.
 *
 * Coordinates the VM bridge, `AuditClient`, terminal view, progress panel, map modal,
 * loading/victory modals, top bar, and `.zip` save export/restore flows through
 * dependency-injected interfaces so the full lifecycle is unit-testable without a DOM or VM.
 */

import { AuditClient, type SerialChannel } from "../audit/auditClient";
import type { LoadingFlowMode, LoadingMilestoneId } from "../domain/loadingProgress";
import { buildChecklist, isChecklistComplete } from "../domain/progressChecklist";
import { buildPosixUsername, escapeRegExp } from "../domain/studentIdentity";
import type {
  AuditReport,
  GameDifficulty,
  ProgressSnapshot,
  StudentProfile,
  SupportedLang,
} from "../domain/types";
import { buildSaveZip } from "../domain/zipArchiveCodec";
import type { TranslationKey } from "../i18n/translations";
import type { SessionStartResult } from "../ui/sessionModal";
import type { VictoryDetails } from "../ui/victoryModal";

/** Minimal i18n store contract required by `GameSessionController`. */
export interface SessionI18nLike {
  getLang(): SupportedLang;
  setLang(lang: SupportedLang, syncToUrl?: boolean): void;
  t(key: TranslationKey, vars?: Record<string, string | number>): string;
  subscribe(listener: (lang: SupportedLang) => void): () => void;
}

/** Minimal VM bridge contract required by `GameSessionController`. */
export interface SessionVmBridgeLike {
  preloadAssets(onStage?: (stage: "downloading") => void): Promise<void>;
  bootFromSnapshot(onStage?: (stage: "downloading" | "decompressing" | "booting") => void): Promise<void>;
  sendTty0Text(text: string): void;
  onTty0Byte(listener: (byte: number) => void): () => void;
  getSerial1Channel(): SerialChannel;
}

/** Minimal terminal view contract required by `GameSessionController`. */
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

/** Minimal out-of-band audit RPC contract required by `GameSessionController`. */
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

/** Minimal side progress panel contract required by `GameSessionController`. */
export interface SessionProgressPanelLike {
  setDifficulty(diff: GameDifficulty): void;
  update(snapshot: ProgressSnapshot): void;
  reset(difficulty?: GameDifficulty): void;
}

/** Minimal dungeon map modal contract required by `GameSessionController`. */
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

/** Minimal blocking loading modal contract required by `GameSessionController`. */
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

/** Minimal victory modal contract required by `GameSessionController`. */
export interface SessionVictoryModalLike {
  open(details: VictoryDetails): void;
  close(): void;
}

/** Minimal auxiliary modals contract (help and reset confirmation) required by `GameSessionController`. */
export interface SessionAuxModalsLike {
  openHelp(): void;
  confirmReset(): Promise<boolean>;
}

/** Minimal top toolbar contract required by `GameSessionController`. */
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

/** Dependency bundle injected into `GameSessionController`. */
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

/**
 * Builds a regex matching the student's Bash shell prompt (`<user>@<host>:<cwd>$`)
 * in ANSI-cleaned terminal output so boot and restore flows know when the shell is ready.
 */
export function makeUserPromptRegex(username: string): RegExp {
  return new RegExp(`${escapeRegExp(username)}@[a-z0-9-]+:[^\\n]*\\$$`);
}

/**
 * Stateful session coordinator managing VM boot, user provisioning, `.zip` save/restore,
 * live milestone polling, victory detection, and dungeon resets.
 *
 * Invariants:
 * - Only one mutating lifecycle operation (`startSession`, `resetSession`, `saveZip`) can run
 *   at a time, guarded by `operationBusy`.
 * - Periodic `STATUS` polling never overlaps with itself (`progressRefreshInFlight`) or with
 *   mutating lifecycle operations.
 */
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
          // Ignore transient hostname-update errors during active gameplay.
        });
      }
    });
  }

  /** Returns `true` once a game session has booted and has not been disposed. */
  public isSessionActive(): boolean {
    return this.sessionActive;
  }

  /** Returns `true` while a blocking lifecycle operation (start, reset, or save) is in progress. */
  public isBusy(): boolean {
    return this.operationBusy;
  }

  /** Returns the POSIX username currently provisioned inside the guest VM. */
  public getActivePosixUser(): string {
    return this.activePosixUser;
  }

  /**
   * Starts non-blocking background preloading of BIOS and snapshot assets while the student
   * fills out the identification modal. Failures are swallowed and retried on session start.
   */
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
          // If background preloading fails, bootFromSnapshot() will retry when the student enters.
        },
      );
  }

  /** Forwards user keystrokes to `ttyS0` when active and schedules a debounced progress poll on Enter. */
  public handleTerminalInput(text: string): void {
    if (this.sessionActive && !this.operationBusy) {
      this.deps.vmBridge.sendTty0Text(text);
      if (text.includes("\r") || text.includes("\n")) {
        this.scheduleProgressAfterEnter();
      }
    }
  }

  /** Propagates `xterm.js` dimension changes to the guest `ttyS0` via `AuditClient.resize`. */
  public handleTerminalResize(cols: number, rows: number): void {
    if (this.auditClient && this.sessionActive && !this.operationBusy) {
      void this.auditClient.resize(cols, rows).catch(() => {
        // Ignore transient resize failures during boot or reset.
      });
    }
  }

  /** Opens the dungeon map modal and triggers an immediate progress refresh. */
  public openMap(): void {
    this.deps.mapModal.open();
    void this.refreshProgress();
  }

  /**
   * Queries the guest daemon for the latest `ProgressSnapshot`, updates the checklist
   * and dungeon map, and opens the victory modal once all milestones are complete.
   */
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
      // Transient STATUS failures are silently retried on the next polling cycle.
    } finally {
      this.progressRefreshInFlight = false;
    }
  }

  /**
   * Boots a fresh VM from the cached snapshot and executes either the new-session
   * or `.zip` checkpoint resume flow, updating the loading modal at each milestone.
   */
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

  /**
   * Prompts for user confirmation and, if accepted, reboots the VM cleanly from the cached
   * snapshot, adopting the current UI language as the new dungeon language while keeping
   * the active student's identity and difficulty.
   */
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

  /**
   * Runs a full guest audit, packages the checkpoint, transcript, and signed metadata into
   * a `.zip` archive via `saveZipBuilder`, and triggers a local browser download.
   */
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

  /** Stops polling timers, detaches VM/i18n subscriptions, and disposes the active `AuditClient`. */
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

  /**
   * Provisions the Linux user and dungeon configuration inside the guest VM.
   * When `respawn` is `true`, waits until the new user's shell prompt appears on `ttyS0`
   * and immediately synchronizes terminal dimensions.
   */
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

  /** Reboots the VM from snapshot, attaches a fresh `AuditClient` on `ttyS1`, and confirms liveness via `PING`. */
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

  /**
   * Restores a previously saved `.zip` checkpoint: configures the user without respawning,
   * streams the `.tar.gz` archive over `ttyS1`, waits for `getty`/`login`/Bash to respawn
   * after `RESTORE_COMMIT`, and suppresses a duplicate victory fanfare if the save was already 100% complete.
   */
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

    // Wait for the actual getty/login/bash respawn triggered by RESTORE_COMMIT under the student's user.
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
