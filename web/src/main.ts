import { AuditClient } from "./audit/auditClient";
import { APP_CONFIG } from "./config";
import { buildPosixUsername, escapeRegExp } from "./domain/studentIdentity";
import type { StudentProfile } from "./domain/types";
import { buildSaveZip } from "./domain/zipArchiveCodec";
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
  return new RegExp(`${escapeRegExp(username)}:[^\\n]*\\$$`);
}

function bootstrap(): void {
  const headerEl = document.getElementById("appHeader")!;
  const terminalContainer = document.getElementById("terminalContainer")!;
  const modalsRoot = document.getElementById("modalsRoot")!;
  const footerEl = document.getElementById("appFooter")!;

  const vmBridge = new V86Bridge();
  let auditClient: AuditClient | null = null;
  let activeStudent: StudentProfile | null = null;
  let activePosixUser = "aventurero";
  let sessionStartedAtIso = "";
  let priorTranscript = "";
  let sessionActive = false;
  let operationBusy = false;

  const auxModals = mountAuxModals(modalsRoot);
  mountFooter(footerEl, () => auxModals.openLicenses());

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

  async function applyStudentLinuxUser(username: string, respawn: boolean): Promise<string> {
    const beforeOffset = terminal.getTranscriptLength();
    const appliedUser = await auditClient!.setUser(username, respawn);
    if (respawn) {
      await terminal.waitForCleanOutputAfter(beforeOffset, makeUserPromptRegex(appliedUser), 15_000);
      const { cols, rows } = terminal.getDimensions();
      void auditClient!.resize(cols, rows).catch(() => {});
    }
    return appliedUser;
  }

  const topBar = mountTopBar(headerEl, {
    onOpenHelp: () => auxModals.openHelp(),
    onReset: async () => {
      if (!sessionActive || operationBusy) return;
      const confirmed = await auxModals.confirmReset();
      if (!confirmed) return;

      operationBusy = true;
      topBar.setControlsEnabled(false);
      topBar.setStatus("Reiniciando mazmorra...", "busy");
      try {
        await startFreshVm();
        terminal.clearScreen();
        terminal.resetTranscript();
        activePosixUser = await applyStudentLinuxUser(activePosixUser, true);
        priorTranscript = "";
        sessionStartedAtIso = new Date().toISOString();
        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice("Mazmorra reiniciada. Escribe `cat pergamino` para comenzar.");
        vmBridge.sendTty0Text("\n");
        topBar.setStatus("Listo en entrada/", "ready");
        terminal.focus();
      } catch (err) {
        topBar.setStatus("Error al reiniciar", "error");
        terminal.writeSystemNotice(
          `Error reiniciando la mazmorra: ${err instanceof Error ? err.message : String(err)}`,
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
      topBar.setStatus("Generando archivo .zip...", "busy");
      try {
        const audit = await auditClient.runAudit(25_000);
        const built = await buildSaveZip({
          student: activeStudent,
          posixUsername: activePosixUser,
          audit,
          sessionStartedAtIso,
          savedAtIso: new Date().toISOString(),
          priorTranscript,
          currentRawTranscript: terminal.getRawTranscript(),
        });
        triggerLocalBlobDownload(built.zipBytes, built.filename, "application/zip");
        topBar.setStatus(`Guardado: ${built.filename}`, "ready");
        terminal.focus();
      } catch (err) {
        topBar.setStatus("Error al guardar .zip", "error");
        terminal.writeSystemNotice(
          `No se pudo guardar la partida: ${err instanceof Error ? err.message : String(err)}`,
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
    await vmBridge.bootFromSnapshot((msg) => topBar.setStatus(msg, "loading"));
    auditClient = new AuditClient(vmBridge.getSerial1Channel());
    await auditClient.ping(8_000);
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
        topBar.setStatus("Preparando sesión de usuario...", "busy");
        activePosixUser = await applyStudentLinuxUser(buildPosixUsername(activeStudent), true);
        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(
          `Bienvenido/a a ${APP_CONFIG.title}. Escribe \`cat pergamino\` y pulsa INTRO para empezar.`,
        );
        vmBridge.sendTty0Text("\n");
      } else {
        const { state, restoredTarGzBytes } = result.saved;
        activeStudent = state.student;
        sessionStartedAtIso = state.sessionStartedAtIso;
        priorTranscript = state.priorTranscript;
        topBar.setStudent(activeStudent);
        topBar.setStatus("Configurando usuario y restaurando partida...", "busy");

        const targetPosixUser = state.posixUsername || buildPosixUsername(activeStudent);
        activePosixUser = await applyStudentLinuxUser(targetPosixUser, false);

        const beforeRestoreOffset = terminal.getTranscriptLength();
        await auditClient!.restoreCheckpoint(restoredTarGzBytes, (pct) => {
          topBar.setStatus(`Restaurando partida (${pct}%)...`, "busy");
        });

        // Esperar al respawn real de getty/login/bash tras RESTORE_COMMIT (ya con el usuario del alumno)
        topBar.setStatus("Iniciando sesión restaurada...", "busy");
        const promptRe = makeUserPromptRegex(activePosixUser);
        await terminal.waitForCleanOutputAfter(beforeRestoreOffset, promptRe, 20_000);

        const { cols, rows } = terminal.getDimensions();
        await auditClient!.resize(cols, rows).catch(() => {});

        terminal.clearScreen();
        terminal.resetTranscript();
        terminal.writeSystemNotice(
          `Partida restaurada correctamente (${activeStudent.firstName} ${activeStudent.lastName}). Continúa donde lo dejaste.`,
        );
        const afterNoticeOffset = terminal.getTranscriptLength();
        vmBridge.sendTty0Text("pwd\n");
        await terminal.waitForCleanOutputAfter(afterNoticeOffset, promptRe, 5_000);
      }

      sessionActive = true;
      topBar.setStatus("En línea (100 % local)", "ready");
      terminal.focus();
    } finally {
      operationBusy = false;
      topBar.setControlsEnabled(sessionActive);
    }
  }

  mountSessionModal(modalsRoot, handleSessionStart);

  // Precargar los estáticos de la VM en segundo plano mientras el alumno rellena el modal
  void vmBridge.preloadAssets((msg) => topBar.setStatus(msg, "loading")).then(
    () => {
      if (!sessionActive) {
        topBar.setStatus("Entorno listo · Identifícate para entrar", "ready");
      }
    },
    () => {
      if (!sessionActive) {
        topBar.setStatus("Error precargando entorno", "error");
      }
    },
  );

  // Aviso antes de cerrar pestaña si hay partida activa en RAM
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
