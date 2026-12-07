import { AuditClient } from "./audit/auditClient";
import { buildChecklist, isChecklistComplete } from "./domain/progressChecklist";
import { buildPosixUsername, escapeRegExp } from "./domain/studentIdentity";
import type { GameDifficulty, ProgressSnapshot, StudentProfile } from "./domain/types";
import { buildSaveZip } from "./domain/zipArchiveCodec";
import { I18nStore } from "./i18n/i18nStore";
import type { SupportedLang } from "./i18n/placeholderNames";
import { TerminalController } from "./terminal/terminalController";
import { mountFooter } from "./ui/footer";
import { mountProgressPanel } from "./ui/progressPanel";
import { mountAuxModals } from "./ui/helpModal";
import { mountLoadingModal } from "./ui/loadingModal";
import { mountMapModal } from "./ui/mapModal";
import { mountSessionModal, type SessionStartResult } from "./ui/sessionModal";
import { mountTopBar } from "./ui/topBar";
import { mountVictoryModal } from "./ui/victoryModal";
import { V86Bridge } from "./vm/v86Bridge";

function triggerLocalBlobDownload(bytes: Uint8Array, filename: string, mimeType: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function makeUserPromptRegex(username: string): RegExp {
  return new RegExp(`${escapeRegExp(username)}@[a-z0-9-]+:[^\\n]*\\$$`);
}

function bootstrap(): void {
  const headerEl = document.getElementById("appHeader")!;
  const mainStageEl = document.getElementById("mainStage")!;
  const terminalContainer = document.getElementById("terminalContainer")!;
  const modalsRoot = document.getElementById("modalsRoot")!;
  const footerEl = document.getElementById("appFooter")!;

  const i18n = new I18nStore();
  const vmBridge = new V86Bridge();
  let auditClient: AuditClient | null = null;
  let activeStudent: StudentProfile | null = null;
  let activePosixUser = "aventurero";
  let activeDifficulty: GameDifficulty = "easy";
  let activeGameLang: SupportedLang = i18n.getLang();
  let lastAppliedVmHost = "";
  let sessionStartedAtIso = "";
  let priorTranscript = "";
  let sessionActive = false;
  let operationBusy = false;
  let victoryShownForSession = false;

  const progressPanel = mountProgressPanel(document.getElementById("progressPanel")!, i18n);
  const auxModals = mountAuxModals(modalsRoot, i18n);
  const mapModal = mountMapModal(modalsRoot, i18n);
  const loadingModal = mountLoadingModal(modalsRoot, i18n);
  let saveCurrentGameZip: () => Promise<void> = async () => {};
  const victoryModal = mountVictoryModal(modalsRoot, i18n, () => saveCurrentGameZip());
  mountFooter(footerEl, i18n);

  function maybeShowVictory(snapshot: ProgressSnapshot): void {
    if (victoryShownForSession || !activeStudent) return;
    const checklist = buildChecklist(snapshot);
    if (isChecklistComplete(checklist)) {
      victoryShownForSession = true;
      victoryModal.open({
        student: activeStudent,
        difficulty: snapshot.difficulty ?? activeDifficulty,
        completedCount: checklist.length,
      });
    }
  }

  // Sondeo ligero (STATUS por ttyS1) del progreso: periódico y tras cada Enter del alumno
  const PROGRESS_POLL_INTERVAL_MS = 8_000;
  const PROGRESS_AFTER_ENTER_MS = 1_500;
  let progressPollTimer: ReturnType<typeof setInterval> | null = null;
  let progressEnterTimer: ReturnType<typeof setTimeout> | null = null;
  let progressRefreshInFlight = false;

  async function refreshProgress(): Promise<void> {
    if (!auditClient || !sessionActive || operationBusy || progressRefreshInFlight) return;
    progressRefreshInFlight = true;
    try {
      const snapshot: ProgressSnapshot = await auditClient.getProgress(15_000);
      if (sessionActive) {
        progressPanel.update(snapshot);
        mapModal.update(
          snapshot.difficulty ?? activeDifficulty,
          snapshot.currentRoom ?? "",
          snapshot.visitedRooms ?? [""],
          snapshot.lang ?? activeGameLang,
        );
        maybeShowVictory(snapshot);
      }
    } catch {
      // Un fallo transitorio de STATUS no debe molestar al alumno; se reintenta en el siguiente ciclo
    } finally {
      progressRefreshInFlight = false;
    }
  }

  function startProgressPolling(): void {
    stopProgressPolling();
    void refreshProgress();
    progressPollTimer = setInterval(() => void refreshProgress(), PROGRESS_POLL_INTERVAL_MS);
  }

  function stopProgressPolling(): void {
    if (progressPollTimer) clearInterval(progressPollTimer);
    if (progressEnterTimer) clearTimeout(progressEnterTimer);
    progressPollTimer = null;
    progressEnterTimer = null;
  }

  function scheduleProgressAfterEnter(): void {
    if (progressEnterTimer) clearTimeout(progressEnterTimer);
    progressEnterTimer = setTimeout(() => {
      progressEnterTimer = null;
      void refreshProgress();
    }, PROGRESS_AFTER_ENTER_MS);
  }

  const terminal = new TerminalController({
    container: terminalContainer,
    onInput: (text) => {
      if (sessionActive && !operationBusy) {
        vmBridge.sendTty0Text(text);
        if (text.includes("\r") || text.includes("\n")) scheduleProgressAfterEnter();
      }
    },
    onResize: (cols, rows) => {
      if (auditClient && sessionActive && !operationBusy) {
        void auditClient.resize(cols, rows).catch(() => {
          // Ignorar errores transitorios de resize durante arranque/reinicio
        });
      }
    },
  });

  vmBridge.onTty0Byte((byte) => {
    terminal.writeByte(byte);
  });

  async function syncVmHostname(): Promise<void> {
    if (!auditClient) return;
    const targetHost = i18n.t("vm_hostname");
    if (targetHost === lastAppliedVmHost) return;
    lastAppliedVmHost = await auditClient.setHostname(targetHost);
  }

  i18n.subscribe(() => {
    if (sessionActive && !operationBusy && auditClient) {
      void syncVmHostname().catch(() => {
        // Ignorar errores transitorios de cambio de hostname
      });
    }
  });

  async function applyStudentLinuxUser(
    username: string,
    respawn: boolean,
    difficulty: GameDifficulty,
    lang: SupportedLang,
  ): Promise<string> {
    const beforeOffset = terminal.getTranscriptLength();
    const targetHost = i18n.t("vm_hostname");
    const appliedUser = await auditClient!.setUser(username, respawn, 25_000, targetHost, difficulty, lang);
    lastAppliedVmHost = targetHost;
    if (respawn) {
      await terminal.waitForCleanOutputAfter(beforeOffset, makeUserPromptRegex(appliedUser), 25_000);
      const { cols, rows } = terminal.getDimensions();
      await auditClient!.resize(cols, rows).catch(() => {});
    }
    return appliedUser;
  }

  saveCurrentGameZip = async () => {
    if (!sessionActive || !activeStudent || !auditClient || operationBusy) return;
    operationBusy = true;
    topBar.setControlsEnabled(false);
    topBar.setStatus("status_saving_zip", "busy");
    try {
      const audit = await auditClient.runAudit(25_000);
      progressPanel.update(audit);
      mapModal.update(
        audit.difficulty ?? activeDifficulty,
        audit.currentRoom ?? "",
        audit.visitedRooms ?? [""],
        audit.lang ?? activeGameLang,
      );
      const built = await buildSaveZip({
        student: activeStudent,
        posixUsername: activePosixUser,
        difficulty: activeDifficulty,
        lang: activeGameLang,
        filePrefix: i18n.t("zip_filename_prefix"),
        audit,
        sessionStartedAtIso,
        savedAtIso: new Date().toISOString(),
        priorTranscript,
        currentRawTranscript: terminal.getRawTranscript(),
      });
      triggerLocalBlobDownload(built.zipBytes, built.filename, "application/zip");
      topBar.setStatus("status_saved_file", "ready", { filename: built.filename });
      terminal.focus();
    } catch (err) {
      topBar.setStatus("status_save_error", "error");
      terminal.writeSystemNotice(
        i18n.t("notice_save_error", { error: err instanceof Error ? err.message : String(err) }),
      );
    } finally {
      operationBusy = false;
      topBar.setControlsEnabled(true);
    }
  };

  const topBar = mountTopBar(headerEl, i18n, {
    onOpenMap: () => {
      mapModal.open();
      void refreshProgress();
    },
    onOpenHelp: () => auxModals.openHelp(),
    onReset: async () => {
      if (!sessionActive || operationBusy) return;
      const confirmed = await auxModals.confirmReset();
      if (!confirmed) return;

      operationBusy = true;
      victoryShownForSession = false;
      victoryModal.close();
      activeGameLang = i18n.getLang();
      topBar.setGameLang(activeGameLang);
      topBar.setControlsEnabled(false);
      topBar.setStatus("status_resetting", "busy");
      progressPanel.reset(activeDifficulty);
      mapModal.reset(activeDifficulty, activeGameLang);
      loadingModal.open("reset");
      let resetOk = false;
      try {
        await startFreshVm((stage) => {
          if (stage !== "downloading") {
            loadingModal.setMilestone(stage);
          }
        });
        terminal.clearScreen();
        terminal.resetTranscript();
        loadingModal.setMilestone("user");
        activePosixUser = await applyStudentLinuxUser(activePosixUser, true, activeDifficulty, activeGameLang);
        await syncVmHostname().catch(() => {});
        priorTranscript = "";
        sessionStartedAtIso = new Date().toISOString();
        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(i18n.t("notice_reset_done"));
        vmBridge.sendTty0Text("\n");
        loadingModal.setMilestone("ready");
        topBar.setStatus("status_ready_entrada", "ready");
        resetOk = true;
      } catch (err) {
        topBar.setStatus("status_reset_error", "error");
        terminal.writeSystemNotice(
          i18n.t("notice_reset_error", { error: err instanceof Error ? err.message : String(err) }),
        );
      } finally {
        loadingModal.close();
        operationBusy = false;
        topBar.setControlsEnabled(true);
      }
      if (resetOk) {
        terminal.focus();
        void refreshProgress();
      }
    },
    onSaveZip: () => saveCurrentGameZip(),
  });

  async function startFreshVm(
    onMilestone?: (stage: "downloading" | "decompressing" | "booting" | "connecting") => void,
  ): Promise<void> {
    auditClient?.dispose();
    auditClient = null;
    lastAppliedVmHost = "";
    await vmBridge.bootFromSnapshot((stage) => {
      topBar.setStatus(
        stage === "downloading" ? "status_downloading_vm" : "status_restoring_snapshot",
        "loading",
      );
      onMilestone?.(stage);
    });
    onMilestone?.("connecting");
    auditClient = new AuditClient(vmBridge.getSerial1Channel());
    await auditClient.ping(15_000);
  }

  async function handleSessionStart(result: SessionStartResult): Promise<void> {
    operationBusy = true;
    victoryShownForSession = false;
    victoryModal.close();
    topBar.setControlsEnabled(false);
    loadingModal.open(result.mode);
    let startedOk = false;
    try {
      await startFreshVm((stage) => loadingModal.setMilestone(stage));
      terminal.clearScreen();
      terminal.resetTranscript();

      if (result.mode === "new") {
        activeStudent = result.student;
        activeDifficulty = result.difficulty;
        activeGameLang = i18n.getLang();
        sessionStartedAtIso = new Date().toISOString();
        priorTranscript = "";
        progressPanel.reset(activeDifficulty);
        mapModal.reset(activeDifficulty, activeGameLang);
        topBar.setStudent(activeStudent, activeDifficulty);
        topBar.setGameLang(activeGameLang);
        topBar.setStatus("status_preparing_user", "busy");
        loadingModal.setMilestone("user");
        activePosixUser = await applyStudentLinuxUser(
          buildPosixUsername(activeStudent),
          true,
          activeDifficulty,
          activeGameLang,
        );
        await syncVmHostname().catch(() => {});
        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(i18n.t("notice_welcome", { title: i18n.t("app_title") }));
        vmBridge.sendTty0Text("\n");
      } else {
        const { state, restoredTarGzBytes } = result.saved;
        activeStudent = state.student;
        activeDifficulty = state.difficulty === "easy" ? "easy" : "hard";
        activeGameLang = state.lang === "en" || state.lang === "fr" ? state.lang : "es";
        if (i18n.getLang() !== activeGameLang) {
          i18n.setLang(activeGameLang, true);
        }
        sessionStartedAtIso = state.sessionStartedAtIso;
        priorTranscript = state.priorTranscript;
        progressPanel.reset(activeDifficulty);
        mapModal.reset(activeDifficulty, activeGameLang);
        topBar.setStudent(activeStudent, activeDifficulty);
        topBar.setGameLang(activeGameLang);
        topBar.setStatus("status_configuring_restore", "busy");
        loadingModal.setMilestone("user");

        const targetPosixUser = state.posixUsername || buildPosixUsername(activeStudent);
        activePosixUser = await applyStudentLinuxUser(targetPosixUser, false, activeDifficulty, activeGameLang);

        const beforeRestoreOffset = terminal.getTranscriptLength();
        loadingModal.setMilestone("transferring", { subProgressPct: 0, vars: { pct: 0 } });
        await auditClient!.restoreCheckpoint(restoredTarGzBytes, (pct) => {
          topBar.setStatus("status_restoring_pct", "busy", { pct });
          loadingModal.setMilestone("transferring", { subProgressPct: pct, vars: { pct } });
        });

        // Esperar al respawn real de getty/login/bash tras RESTORE_COMMIT (ya con el usuario del alumno)
        topBar.setStatus("status_starting_restored", "busy");
        loadingModal.setMilestone("starting_restored");
        const promptRe = makeUserPromptRegex(activePosixUser);
        await terminal.waitForCleanOutputAfter(beforeRestoreOffset, promptRe, 20_000);

        const { cols, rows } = terminal.getDimensions();
        await auditClient!.resize(cols, rows).catch(() => {});
        await syncVmHostname().catch(() => {});

        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(
          i18n.t("notice_restored", {
            name: `${activeStudent.firstName} ${activeStudent.lastName}`,
          }),
        );
        const afterNoticeOffset = terminal.getTranscriptLength();
        vmBridge.sendTty0Text("pwd\n");
        await terminal.waitForCleanOutputAfter(afterNoticeOffset, promptRe, 5_000);

        const snapshot = await auditClient!.getProgress(15_000).catch(() => null);
        if (snapshot) {
          progressPanel.update(snapshot);
          mapModal.update(
            snapshot.difficulty ?? activeDifficulty,
            snapshot.currentRoom ?? "",
            snapshot.visitedRooms ?? [""],
            snapshot.lang ?? activeGameLang,
          );
          if (isChecklistComplete(buildChecklist(snapshot))) {
            victoryShownForSession = true;
          }
        }
      }

      loadingModal.setMilestone("ready");
      sessionActive = true;
      startedOk = true;
      topBar.setStatus("status_online", "ready");
    } finally {
      loadingModal.close();
      operationBusy = false;
      topBar.setControlsEnabled(sessionActive);
    }

    if (startedOk) {
      terminal.focus();
      startProgressPolling();
    }
  }

  mountSessionModal(mainStageEl, i18n, handleSessionStart, (diff) => {
    progressPanel.setDifficulty(diff);
  });
  i18n.applyToDocument(false);

  // Precargar los estáticos de la VM en segundo plano mientras el alumno rellena el modal
  void vmBridge.preloadAssets(() => topBar.setStatus("status_downloading_vm", "loading")).then(
    () => {
      if (!sessionActive) {
        topBar.setStatus("status_ready_identify", "ready");
      }
    },
    () => {
      // Si falla la precarga en segundo plano, se reintentará al pulsar "Entrar en la mazmorra"
    },
  );

  // Aviso nativo antes de cerrar/recargar pestaña si la partida está activa (cero localStorage)
  window.addEventListener("beforeunload", (event) => {
    if (sessionActive) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
