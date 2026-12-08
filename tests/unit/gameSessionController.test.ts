/**
 * Unit tests for `web/src/session/gameSessionController.ts`.
 *
 * Exercises browser-free session lifecycle orchestration using stubbed UI, VM, and
 * `ttyS1` dependencies: starting new sessions, resuming localized saves without
 * re-triggering victory, saving ZIPs with error recovery, reset confirmation handling,
 * live hostname sync on language changes, terminal I/O/resize forwarding, and cleanup.
 */

import { describe, expect, test } from "bun:test";
import type { SerialChannel } from "../../web/src/audit/auditClient";
import type {
  AuditReport,
  EasyMilestoneStatus,
  GameDifficulty,
  MilestoneStatus,
  ParsedSaveZip,
  ProgressSnapshot,
  StudentProfile,
  SupportedLang,
} from "../../web/src/domain/types";
import type { TranslationKey } from "../../web/src/i18n/translations";
import {
  GameSessionController,
  type SessionAuditClientLike,
  type SessionAuxModalsLike,
  type SessionI18nLike,
  type SessionLoadingModalLike,
  type SessionMapModalLike,
  type SessionProgressPanelLike,
  type SessionTerminalLike,
  type SessionTopBarLike,
  type SessionVictoryModalLike,
  type SessionVmBridgeLike,
} from "../../web/src/session/gameSessionController";
import type { VictoryDetails } from "../../web/src/ui/victoryModal";

function emptyHardMilestones(): MilestoneStatus {
  return {
    capillaVisible: false,
    bovedaVisible: false,
    notaVisible: false,
    estatuaDestruida: false,
    monstruoDerrotado: false,
    orbe2Creado: false,
    orbe3Creado: false,
    pocionCopiada: false,
    tamborEliminado: false,
    magoOscuro: false,
    fosoFin: false,
    armaduraCreada: false,
    portalCamara: false,
    portalGrieta: false,
    firmaBiblioteca: false,
    firmaLaboratorio: false,
    firmaFoso: false,
    haraposRecogidos: false,
    pinguinoAlimentado: false,
    vidrioBendecido: false,
    robotEnsamblado: false,
    robotDerrotado: false,
    robotMataAlumno: false,
  };
}

function makeEasyMilestones(allDone: boolean): EasyMilestoneStatus {
  return {
    trampaEliminada: allDone,
    refugioCreado: allDone,
    salaVaciaEliminada: allDone,
    cofreAbierto: allDone,
    cuadroCopiado: allDone,
    llaveMovida: allDone,
    secretoVisible: allDone,
    claveCreada: allDone,
    firmaCreada: allDone,
    guardianCompletado: allDone,
  };
}

function makeSnapshot(overrides: Partial<ProgressSnapshot> = {}): ProgressSnapshot {
  return {
    difficulty: "easy",
    lang: "es",
    currentRoom: "",
    visitedRooms: [""],
    loot: {
      loot_1: { inEntrada: false, inOrigin: false },
      loot_2: { inEntrada: false, inOrigin: false },
      loot_3: { inEntrada: false, inOrigin: false },
      loot_4: { inEntrada: false, inOrigin: false },
    },
    mural: { inEntrada: false, inOrigin: false },
    bombsRemaining: [],
    signatures: [],
    milestones: emptyHardMilestones(),
    easyMilestones: makeEasyMilestones(false),
    ...overrides,
  };
}

function makeAuditReport(snapshotOverrides: Partial<ProgressSnapshot> = {}): AuditReport {
  return {
    ...makeSnapshot(snapshotOverrides),
    treeText: ".\n",
    historyCommands: ["ls", "pwd"],
    sessionEnvText: "SAVED_PWD='/home/esther_colero/terminales y mazmorras/entrada'\n",
    checkpointTarGzBytes: new Uint8Array([1, 2, 3, 4]),
  };
}

interface HarnessOptions {
  initialLang?: SupportedLang;
  confirmReset?: boolean;
  progressQueue?: ProgressSnapshot[];
  auditResult?: AuditReport | Error;
  setUserResult?: string;
}

function createControllerHarness(options: HarnessOptions = {}) {
  let currentLang: SupportedLang = options.initialLang ?? "es";
  const langListeners = new Set<(lang: SupportedLang) => void>();
  const setLangCalls: Array<{ lang: SupportedLang; syncToUrl?: boolean }> = [];

  const i18n: SessionI18nLike = {
    getLang: () => currentLang,
    setLang: (lang, syncToUrl) => {
      currentLang = lang;
      setLangCalls.push({ lang, syncToUrl });
      for (const listener of langListeners) listener(lang);
    },
    t: (key, vars) => {
      if (key === "vm_hostname") {
        return currentLang === "en" ? "dungeon" : currentLang === "fr" ? "donjon" : "mazmorra";
      }
      if (key === "zip_filename_prefix") return "partida";
      if (!vars) return String(key);
      return `${String(key)}(${JSON.stringify(vars)})`;
    },
    subscribe: (listener) => {
      langListeners.add(listener);
      return () => langListeners.delete(listener);
    },
  };

  const tty0Inputs: string[] = [];
  const tty0Listeners = new Set<(b: number) => void>();
  let preloadResolve: () => void = () => {};
  const preloadPromise = new Promise<void>((resolve) => {
    preloadResolve = resolve;
  });

  const vmBridge: SessionVmBridgeLike = {
    preloadAssets: (onStage) => {
      onStage?.("downloading");
      return preloadPromise;
    },
    bootFromSnapshot: async (onStage) => {
      onStage?.("downloading");
      onStage?.("decompressing");
      onStage?.("booting");
    },
    sendTty0Text: (text) => {
      tty0Inputs.push(text);
    },
    onTty0Byte: (listener) => {
      tty0Listeners.add(listener);
      return () => tty0Listeners.delete(listener);
    },
    getSerial1Channel: () => ({}) as SerialChannel,
  };

  const writtenBytes: number[] = [];
  const systemNotices: string[] = [];
  const waitCalls: Array<{ fromRawOffset: number; pattern: RegExp }> = [];
  let clearCount = 0;
  let resetTranscriptCount = 0;
  let focusCount = 0;

  const terminal: SessionTerminalLike = {
    writeByte: (b) => writtenBytes.push(b),
    writeSystemNotice: (msg) => systemNotices.push(msg),
    getDimensions: () => ({ cols: 100, rows: 30 }),
    focus: () => {
      focusCount += 1;
    },
    clearScreen: () => {
      clearCount += 1;
    },
    resetTranscript: () => {
      resetTranscriptCount += 1;
    },
    getTranscriptLength: () => 42,
    getRawTranscript: () => "raw-transcript-data",
    waitForCleanOutputAfter: async (fromRawOffset, pattern) => {
      waitCalls.push({ fromRawOffset, pattern });
      return true;
    },
  };

  const setUserCalls: Array<{
    username: string;
    respawn?: boolean;
    hostname?: string;
    difficulty?: GameDifficulty;
    lang?: SupportedLang;
  }> = [];
  const hostnameCalls: string[] = [];
  const resizeCalls: Array<{ cols: number; rows: number }> = [];
  const restoreCalls: number[] = [];
  let pingCount = 0;
  let auditDisposeCount = 0;
  let statusCallCount = 0;
  const progressQueue = [...(options.progressQueue ?? [])];

  const auditClient: SessionAuditClientLike = {
    ping: async () => {
      pingCount += 1;
    },
    setUser: async (username, respawn, _timeoutMs, hostname, difficulty, lang) => {
      setUserCalls.push({ username, respawn, hostname, difficulty, lang });
      return options.setUserResult ?? username;
    },
    setHostname: async (hostname) => {
      hostnameCalls.push(hostname);
      return hostname;
    },
    resize: async (cols, rows) => {
      resizeCalls.push({ cols, rows });
    },
    getProgress: async () => {
      statusCallCount += 1;
      if (progressQueue.length > 0) {
        return progressQueue.shift()!;
      }
      return makeSnapshot({ lang: currentLang });
    },
    runAudit: async () => {
      if (options.auditResult instanceof Error) {
        throw options.auditResult;
      }
      return options.auditResult ?? makeAuditReport({ lang: currentLang });
    },
    restoreCheckpoint: async (tarGzBytes, onProgress) => {
      restoreCalls.push(tarGzBytes.byteLength);
      onProgress?.(50);
      onProgress?.(100);
    },
    dispose: () => {
      auditDisposeCount += 1;
    },
  };

  const progressUpdates: ProgressSnapshot[] = [];
  const progressResets: Array<GameDifficulty | undefined> = [];
  const progressPanel: SessionProgressPanelLike = {
    setDifficulty: () => {},
    update: (snap) => progressUpdates.push(snap),
    reset: (diff) => progressResets.push(diff),
  };

  const mapUpdates: Array<{ difficulty: GameDifficulty; currentRoom: string; lang?: SupportedLang }> = [];
  const mapResets: Array<{ difficulty: GameDifficulty; lang?: SupportedLang }> = [];
  let mapOpenCount = 0;
  const mapModal: SessionMapModalLike = {
    open: () => {
      mapOpenCount += 1;
    },
    close: () => {},
    update: (difficulty, currentRoom, _visitedRooms, lang) => {
      mapUpdates.push({ difficulty, currentRoom, lang });
    },
    reset: (difficulty, lang) => {
      mapResets.push({ difficulty, lang });
    },
  };

  const loadingMilestones: string[] = [];
  let loadingOpenMode: string | null = null;
  let loadingCloseCount = 0;
  const loadingModal: SessionLoadingModalLike = {
    open: (mode) => {
      loadingOpenMode = mode;
    },
    setMilestone: (id) => {
      loadingMilestones.push(id);
    },
    close: () => {
      loadingCloseCount += 1;
    },
  };

  const victoryOpens: VictoryDetails[] = [];
  let victoryCloseCount = 0;
  const victoryModal: SessionVictoryModalLike = {
    open: (details) => victoryOpens.push(details),
    close: () => {
      victoryCloseCount += 1;
    },
  };

  const auxModals: SessionAuxModalsLike = {
    openHelp: () => {},
    confirmReset: async () => options.confirmReset ?? true,
  };

  const statusHistory: Array<{ key: TranslationKey; state: string; vars?: Record<string, string | number> }> = [];
  const studentUpdates: Array<{ student: StudentProfile | null; difficulty?: GameDifficulty }> = [];
  const controlsHistory: boolean[] = [];
  const gameLangUpdates: Array<SupportedLang | null> = [];
  const topBar: SessionTopBarLike = {
    setStudent: (student, difficulty) => studentUpdates.push({ student, difficulty }),
    setStatus: (key, state, vars) => statusHistory.push({ key, state, vars }),
    setControlsEnabled: (enabled) => controlsHistory.push(enabled),
    setGameLang: (lang) => gameLangUpdates.push(lang),
  };

  const downloadedBlobs: Array<{ bytes: Uint8Array; filename: string; mimeType: string }> = [];

  const controller = new GameSessionController({
    i18n,
    vmBridge,
    terminal,
    progressPanel,
    mapModal,
    loadingModal,
    victoryModal,
    auxModals,
    topBar,
    downloadBlob: (bytes, filename, mimeType) => downloadedBlobs.push({ bytes, filename, mimeType }),
    createAuditClient: () => auditClient,
    saveZipBuilder: async (opts) => ({
      zipBytes: new Uint8Array([80, 75, 3, 4]),
      filename: `${opts.filePrefix}_${opts.posixUsername}.zip`,
    }),
    pollIntervalMs: 60_000,
    afterEnterDelayMs: 10,
  });

  return {
    controller,
    i18n,
    emitTty0Byte: (b: number) => {
      for (const listener of tty0Listeners) listener(b);
    },
    resolvePreload: preloadResolve,
    state: {
      tty0Inputs,
      writtenBytes,
      systemNotices,
      waitCalls,
      setUserCalls,
      hostnameCalls,
      resizeCalls,
      restoreCalls,
      progressUpdates,
      progressResets,
      mapUpdates,
      mapResets,
      loadingMilestones,
      victoryOpens,
      statusHistory,
      studentUpdates,
      controlsHistory,
      gameLangUpdates,
      downloadedBlobs,
      setLangCalls,
      get pingCount() {
        return pingCount;
      },
      get auditDisposeCount() {
        return auditDisposeCount;
      },
      get statusCallCount() {
        return statusCallCount;
      },
      get clearCount() {
        return clearCount;
      },
      get resetTranscriptCount() {
        return resetTranscriptCount;
      },
      get focusCount() {
        return focusCount;
      },
      get mapOpenCount() {
        return mapOpenCount;
      },
      get loadingOpenMode() {
        return loadingOpenMode;
      },
      get loadingCloseCount() {
        return loadingCloseCount;
      },
      get victoryCloseCount() {
        return victoryCloseCount;
      },
    },
  };
}

describe("GameSessionController (orquestación sin navegador)", () => {
  test("inicia una partida nueva, configura usuario POSIX, redimensiona y abre victoria una única vez al completarse", async () => {
    const h = createControllerHarness({
      initialLang: "es",
      progressQueue: [
        makeSnapshot({ difficulty: "easy", easyMilestones: makeEasyMilestones(false) }),
        makeSnapshot({ difficulty: "easy", easyMilestones: makeEasyMilestones(true) }),
        makeSnapshot({ difficulty: "easy", easyMilestones: makeEasyMilestones(true) }),
      ],
    });

    const student: StudentProfile = { firstName: "Esther", lastName: "Colero", group: "4ESO-A" };
    await h.controller.startSession({ mode: "new", student, difficulty: "easy" });

    expect(h.controller.isSessionActive()).toBe(true);
    expect(h.controller.getActivePosixUser()).toBe("esther_colero_4esoa");
    expect(h.state.pingCount).toBe(1);
    expect(h.state.setUserCalls[0]).toEqual({
      username: "esther_colero_4esoa",
      respawn: true,
      hostname: "mazmorra",
      difficulty: "easy",
      lang: "es",
    });
    expect(h.state.resizeCalls).toEqual([{ cols: 100, rows: 30 }]);
    expect(h.state.focusCount).toBe(1);
    expect(h.state.loadingOpenMode).toBe("new");
    expect(h.state.loadingCloseCount).toBe(1);
    expect(h.state.loadingMilestones).toContain("ready");
    expect(h.state.controlsHistory.at(-1)).toBe(true);
    expect(h.state.tty0Inputs).toContain("\n");
    expect(h.state.victoryOpens).toEqual([]);

    // Pressing Enter schedules a quick refresh and detects all 10 completed milestones
    h.controller.handleTerminalInput("pwd\r");
    expect(h.state.tty0Inputs).toContain("pwd\r");
    await new Promise((r) => setTimeout(r, 30));

    expect(h.state.victoryOpens.length).toBe(1);
    expect(h.state.victoryOpens[0]).toEqual({
      student,
      difficulty: "easy",
      completedCount: 10,
    });

    // A subsequent refresh while already complete does not reopen the victory modal
    await h.controller.refreshProgress();
    expect(h.state.victoryOpens.length).toBe(1);

    h.controller.dispose();
  });

  test("reanuda partida en otro idioma, sincroniza i18n, restaura tar.gz y no reabre victoria si ya estaba ganada", async () => {
    const completedSnapshot = makeSnapshot({
      difficulty: "easy",
      lang: "en",
      currentRoom: "secret",
      visitedRooms: ["", "secret"],
      easyMilestones: makeEasyMilestones(true),
    });
    const h = createControllerHarness({
      initialLang: "es",
      progressQueue: [completedSnapshot],
    });

    const saved: ParsedSaveZip = {
      state: {
        schemaVersion: 1,
        student: { firstName: "Aitor", lastName: "Tilla", group: "4ESO-B" },
        posixUsername: "aitor_tilla",
        difficulty: "easy",
        lang: "en",
        sessionStartedAtIso: "2026-12-01T10:00:00.000Z",
        savedAtIso: "2026-12-01T10:20:00.000Z",
        priorTranscript: "prev",
        audit: makeAuditReport({ difficulty: "easy", lang: "en" }),
      },
      restoredTarGzBytes: new Uint8Array(512),
    };

    await h.controller.startSession({ mode: "resume", saved });

    expect(h.i18n.getLang()).toBe("en");
    expect(h.state.setLangCalls).toEqual([{ lang: "en", syncToUrl: true }]);
    expect(h.state.setUserCalls[0]).toEqual({
      username: "aitor_tilla",
      respawn: false,
      hostname: "dungeon",
      difficulty: "easy",
      lang: "en",
    });
    expect(h.state.restoreCalls).toEqual([512]);
    expect(h.state.tty0Inputs).toContain("pwd\n");
    expect(h.state.victoryOpens.length).toBe(0);

    // Refreshing again on a session already won when resumed must still not open victory
    await h.controller.refreshProgress();
    expect(h.state.victoryOpens.length).toBe(0);

    h.controller.dispose();
  });

  test("saveZip descarga el archivo con runAudit y recupera controles si runAudit falla", async () => {
    const h = createControllerHarness({
      initialLang: "es",
      setUserResult: "zacaria_flores",
    });
    await h.controller.startSession({
      mode: "new",
      student: { firstName: "Zacaría", lastName: "Flores", group: "4ESO-C" },
      difficulty: "hard",
    });

    await h.controller.saveZip();
    expect(h.state.downloadedBlobs.length).toBe(1);
    expect(h.state.downloadedBlobs[0]?.filename).toBe("partida_zacaria_flores.zip");
    expect(h.state.statusHistory.at(-1)?.key).toBe("status_saved_file");
    expect(h.controller.isBusy()).toBe(false);

    const errHarness = createControllerHarness({
      auditResult: new Error("timeout AUDIT"),
    });
    await errHarness.controller.startSession({
      mode: "new",
      student: { firstName: "Lola", lastName: "Mento", group: "4ESO-A" },
      difficulty: "easy",
    });
    await errHarness.controller.saveZip();

    expect(errHarness.state.downloadedBlobs.length).toBe(0);
    expect(errHarness.state.statusHistory.at(-1)?.key).toBe("status_save_error");
    expect(errHarness.state.systemNotices.some((n) => n.includes("timeout AUDIT"))).toBe(true);
    expect(errHarness.controller.isBusy()).toBe(false);

    h.controller.dispose();
    errHarness.controller.dispose();
  });

  test("resetSession respeta cancelación y ejecuta reinicio completo al confirmar", async () => {
    const cancelHarness = createControllerHarness({ confirmReset: false });
    await cancelHarness.controller.startSession({
      mode: "new",
      student: { firstName: "Armando", lastName: "Bronca", group: "4ESO-A" },
      difficulty: "easy",
    });
    await cancelHarness.controller.resetSession();
    expect(cancelHarness.state.pingCount).toBe(1);

    const confirmHarness = createControllerHarness({ confirmReset: true });
    await confirmHarness.controller.startSession({
      mode: "new",
      student: { firstName: "Alan", lastName: "Brito", group: "4ESO-B" },
      difficulty: "hard",
    });
    await confirmHarness.controller.resetSession();

    expect(confirmHarness.state.pingCount).toBe(2);
    expect(confirmHarness.state.auditDisposeCount).toBe(1);
    expect(confirmHarness.state.setUserCalls.length).toBe(2);
    expect(confirmHarness.state.statusHistory.some((s) => s.key === "status_ready_entrada")).toBe(true);
    expect(confirmHarness.controller.isBusy()).toBe(false);

    cancelHarness.controller.dispose();
    confirmHarness.controller.dispose();
  });

  test("sincroniza hostname al cambiar idioma, reenvía tty0/resize y respeta dispose", async () => {
    const h = createControllerHarness({ initialLang: "es" });
    h.controller.preloadVmAssets();
    h.resolvePreload();
    await Promise.resolve();
    expect(h.state.statusHistory.some((s) => s.key === "status_ready_identify")).toBe(true);

    // Without an active session, neither input nor resize is forwarded
    h.controller.handleTerminalInput("ls");
    h.controller.handleTerminalResize(80, 24);
    expect(h.state.tty0Inputs).toEqual([]);
    expect(h.state.resizeCalls).toEqual([]);

    await h.controller.startSession({
      mode: "new",
      student: { firstName: "Elba", lastName: "Lazo", group: "4ESO-A" },
      difficulty: "easy",
    });

    h.i18n.setLang("fr", false);
    await Promise.resolve();
    expect(h.state.hostnameCalls).toEqual(["donjon"]);

    h.emitTty0Byte(65);
    expect(h.state.writtenBytes).toEqual([65]);

    h.controller.openMap();
    expect(h.state.mapOpenCount).toBe(1);

    h.controller.handleTerminalResize(120, 40);
    expect(h.state.resizeCalls.at(-1)).toEqual({ cols: 120, rows: 40 });

    h.controller.dispose();
    expect(h.controller.isSessionActive()).toBe(false);
    h.emitTty0Byte(66);
    expect(h.state.writtenBytes).toEqual([65]);
  });
});
