import { I18nStore } from "./i18n/i18nStore";
import { GameSessionController } from "./session/gameSessionController";
import { TerminalController } from "./terminal/terminalController";
import { mountFooter } from "./ui/footer";
import { mountAuxModals } from "./ui/helpModal";
import { mountLoadingModal } from "./ui/loadingModal";
import { mountMapModal } from "./ui/mapModal";
import { mountProgressPanel } from "./ui/progressPanel";
import { mountSessionModal } from "./ui/sessionModal";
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

function bootstrap(): void {
  const headerEl = document.getElementById("appHeader")!;
  const mainStageEl = document.getElementById("mainStage")!;
  const terminalContainer = document.getElementById("terminalContainer")!;
  const progressPanelEl = document.getElementById("progressPanel")!;
  const modalsRoot = document.getElementById("modalsRoot")!;
  const footerEl = document.getElementById("appFooter")!;

  const i18n = new I18nStore();
  const vmBridge = new V86Bridge();

  const progressPanel = mountProgressPanel(progressPanelEl, i18n);
  const auxModals = mountAuxModals(modalsRoot, i18n);
  const mapModal = mountMapModal(modalsRoot, i18n);
  const loadingModal = mountLoadingModal(modalsRoot, i18n);
  mountFooter(footerEl, i18n);

  let controller: GameSessionController | null = null;

  const victoryModal = mountVictoryModal(modalsRoot, i18n, () => controller?.saveZip() ?? Promise.resolve());
  const topBar = mountTopBar(headerEl, i18n, {
    onOpenMap: () => controller?.openMap(),
    onOpenHelp: () => auxModals.openHelp(),
    onReset: () => controller?.resetSession() ?? Promise.resolve(),
    onSaveZip: () => controller?.saveZip() ?? Promise.resolve(),
  });
  const terminal = new TerminalController({
    container: terminalContainer,
    onInput: (text) => controller?.handleTerminalInput(text),
    onResize: (cols, rows) => controller?.handleTerminalResize(cols, rows),
  });

  controller = new GameSessionController({
    i18n,
    vmBridge,
    terminal,
    progressPanel,
    mapModal,
    loadingModal,
    victoryModal,
    auxModals,
    topBar,
    downloadBlob: triggerLocalBlobDownload,
  });

  mountSessionModal(
    mainStageEl,
    i18n,
    (result) => controller.startSession(result),
    (diff) => progressPanel.setDifficulty(diff),
  );
  i18n.applyToDocument(false);
  controller.preloadVmAssets();

  // Aviso nativo antes de cerrar/recargar pestaña si la partida está activa (cero localStorage)
  window.addEventListener("beforeunload", (event) => {
    if (controller.isSessionActive()) {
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
