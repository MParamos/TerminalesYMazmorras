import { AuditClient } from "./audit/auditClient";
import { buildPosixUsername, escapeRegExp } from "./domain/studentIdentity";
import type { StudentProfile } from "./domain/types";
import { buildSaveZip } from "./domain/zipArchiveCodec";
import { I18nStore } from "./i18n/i18nStore";
import { TerminalController } from "./terminal/terminalController";
import { mountFooter } from "./ui/footer";
import { mountAuxModals } from "./ui/helpModal";
import { mountSessionModal, type SessionStartResult } from "./ui/sessionModal";
import { mountTopBar } from "./ui/topBar";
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
  let lastAppliedVmHost = "";
  let sessionStartedAtIso = "";
  let priorTranscript = "";
  let sessionActive = false;
  let operationBusy = false;

  const auxModals = mountAuxModals(modalsRoot, i18n);
  mountFooter(footerEl, i18n);

  const terminal = new TerminalController({
    container: terminalContainer,
    onInput: (text) => {
      if (sessionActive && !operationBusy) {
        vmBridge.sendTty0Text(text);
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

  async function applyStudentLinuxUser(username: string, respawn: boolean): Promise<string> {
    const beforeOffset = terminal.getTranscriptLength();
    const targetHost = i18n.t("vm_hostname");
    const appliedUser = await auditClient!.setUser(username, respawn, 25_000, targetHost);
    lastAppliedVmHost = targetHost;
    if (respawn) {
      await terminal.waitForCleanOutputAfter(beforeOffset, makeUserPromptRegex(appliedUser), 25_000);
      const { cols, rows } = terminal.getDimensions();
      await auditClient!.resize(cols, rows).catch(() => {});
    }
    return appliedUser;
  }

  const topBar = mountTopBar(headerEl, i18n, {
    onOpenHelp: () => auxModals.openHelp(),
    onReset: async () => {
      if (!sessionActive || operationBusy) return;
      const confirmed = await auxModals.confirmReset();
      if (!confirmed) return;

      operationBusy = true;
      topBar.setControlsEnabled(false);
      topBar.setStatus("status_resetting", "busy");
      try {
        await startFreshVm();
        terminal.clearScreen();
        terminal.resetTranscript();
        activePosixUser = await applyStudentLinuxUser(activePosixUser, true);
        await syncVmHostname().catch(() => {});
        priorTranscript = "";
        sessionStartedAtIso = new Date().toISOString();
        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(i18n.t("notice_reset_done"));
        vmBridge.sendTty0Text("\n");
        topBar.setStatus("status_ready_entrada", "ready");
        terminal.focus();
      } catch (err) {
        topBar.setStatus("status_reset_error", "error");
        terminal.writeSystemNotice(
          i18n.t("notice_reset_error", { error: err instanceof Error ? err.message : String(err) }),
        );
      } finally {
        operationBusy = false;
        topBar.setControlsEnabled(true);
      }
    },
    onSaveZip: async () => {
      if (!sessionActive || !activeStudent || !auditClient || operationBusy) return;
      operationBusy = true;
      topBar.setControlsEnabled(false);
      topBar.setStatus("status_saving_zip", "busy");
      try {
        const audit = await auditClient.runAudit(25_000);
        const built = await buildSaveZip({
          student: activeStudent,
          posixUsername: activePosixUser,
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
    },
  });

  async function startFreshVm(): Promise<void> {
    auditClient?.dispose();
    auditClient = null;
    lastAppliedVmHost = "";
    await vmBridge.bootFromSnapshot((stage) => {
      topBar.setStatus(
        stage === "downloading" ? "status_downloading_vm" : "status_restoring_snapshot",
        "loading",
      );
    });
    auditClient = new AuditClient(vmBridge.getSerial1Channel());
    await auditClient.ping(15_000);
  }

  async function handleSessionStart(result: SessionStartResult): Promise<void> {
    operationBusy = true;
    topBar.setControlsEnabled(false);
    try {
      await startFreshVm();
      terminal.clearScreen();
      terminal.resetTranscript();

      if (result.mode === "new") {
        activeStudent = result.student;
        sessionStartedAtIso = new Date().toISOString();
        priorTranscript = "";
        topBar.setStudent(activeStudent);
        topBar.setStatus("status_preparing_user", "busy");
        activePosixUser = await applyStudentLinuxUser(buildPosixUsername(activeStudent), true);
        await syncVmHostname().catch(() => {});
        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(i18n.t("notice_welcome", { title: i18n.t("app_title") }));
        vmBridge.sendTty0Text("\n");
      } else {
        const { state, restoredTarGzBytes } = result.saved;
        activeStudent = state.student;
        sessionStartedAtIso = state.sessionStartedAtIso;
        priorTranscript = state.priorTranscript;
        topBar.setStudent(activeStudent);
        topBar.setStatus("status_configuring_restore", "busy");

        const targetPosixUser = state.posixUsername || buildPosixUsername(activeStudent);
        activePosixUser = await applyStudentLinuxUser(targetPosixUser, false);

        const beforeRestoreOffset = terminal.getTranscriptLength();
        await auditClient!.restoreCheckpoint(restoredTarGzBytes, (pct) => {
          topBar.setStatus("status_restoring_pct", "busy", { pct });
        });

        // Esperar al respawn real de getty/login/bash tras RESTORE_COMMIT (ya con el usuario del alumno)
        topBar.setStatus("status_starting_restored", "busy");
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
      }

      sessionActive = true;
      topBar.setStatus("status_online", "ready");
      terminal.focus();
    } finally {
      operationBusy = false;
      topBar.setControlsEnabled(sessionActive);
    }
  }

  mountSessionModal(mainStageEl, i18n, handleSessionStart);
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
