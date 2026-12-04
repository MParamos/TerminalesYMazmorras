import { parseBashHistoryCommands } from "../domain/reportFormatter";
import type { AuditReport, GameDifficulty, ProgressSnapshot, RawAuditReport } from "../domain/types";
import type { SupportedLang } from "../i18n/placeholderNames";

export interface SerialChannel {
  sendBytes(bytes: Uint8Array): void;
  onOutputByte(listener: (byte: number) => void): () => void;
}

const AUDIT_START_MARKER = "<<<BASHCRAWL_AUDIT_START>>>\n";
const AUDIT_END_MARKER = "<<<BASHCRAWL_AUDIT_END>>>\n";
const STATUS_START_MARKER = "<<<BASHCRAWL_STATUS_START>>>\n";
const STATUS_END_MARKER = "<<<BASHCRAWL_STATUS_END>>>\n";
const RESTORE_CHUNK_SIZE = 2048;

const encoder = new TextEncoder();

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, "");
  if (!clean) return new Uint8Array(0);
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function decodeBase64Utf8(base64: string): string {
  const bytes = decodeBase64ToBytes(base64);
  return new TextDecoder("utf-8").decode(bytes);
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function normalizeDifficulty(value: unknown): GameDifficulty {
  return value === "easy" ? "easy" : "hard";
}

function normalizeLang(value: unknown): SupportedLang {
  return value === "en" || value === "fr" ? value : "es";
}

export function parseAuditPayload(rawJsonText: string): AuditReport {
  const raw = JSON.parse(rawJsonText) as RawAuditReport;
  const rawHistoryText = decodeBase64Utf8(raw.historyBase64 || "");
  return {
    difficulty: normalizeDifficulty(raw.difficulty),
    lang: normalizeLang(raw.lang),
    currentRoom: typeof raw.currentRoom === "string" ? raw.currentRoom : "",
    visitedRooms: Array.isArray(raw.visitedRooms) ? raw.visitedRooms : [""],
    loot: raw.loot,
    mural: raw.mural,
    bombsRemaining: (raw.bombsRemainingBase64 || []).map(decodeBase64Utf8),
    signatures: (raw.signatures || []).map((s) => ({
      path: decodeBase64Utf8(s.pathBase64),
      content: decodeBase64Utf8(s.contentBase64),
    })),
    milestones: raw.milestones,
    easyMilestones: raw.easyMilestones,
    treeText: decodeBase64Utf8(raw.treeBase64 || ""),
    rawHistoryText,
    historyCommands: parseBashHistoryCommands(rawHistoryText),
    sessionEnvText: decodeBase64Utf8(raw.sessionEnvBase64 || ""),
    checkpointTarGzBytes: decodeBase64ToBytes(raw.checkpointTarGzBase64 || ""),
  };
}

export function parseStatusPayload(rawJsonText: string): ProgressSnapshot {
  const raw = JSON.parse(rawJsonText) as RawAuditReport;
  return {
    difficulty: normalizeDifficulty(raw.difficulty),
    lang: normalizeLang(raw.lang),
    currentRoom: typeof raw.currentRoom === "string" ? raw.currentRoom : "",
    visitedRooms: Array.isArray(raw.visitedRooms) ? raw.visitedRooms : [""],
    loot: raw.loot,
    mural: raw.mural,
    bombsRemaining: (raw.bombsRemainingBase64 || []).map(decodeBase64Utf8),
    signatures: (raw.signatures || []).map((sig) => ({
      path: decodeBase64Utf8(sig.pathBase64),
      content: decodeBase64Utf8(sig.contentBase64),
    })),
    milestones: raw.milestones,
    easyMilestones: raw.easyMilestones,
  };
}

/**
 * Cliente secuencial sobre el puerto serie secundario (`ttyS1` / `uart1`).
 * Garantiza que PING, RESIZE, AUDIT y RESTORE nunca se solapen ni ensucien `ttyS0`.
 */
export class AuditClient {
  private buffer = "";
  private readonly decoder = new TextDecoder("utf-8");
  private readonly unsubscribe: () => void;
  private queue: Promise<unknown> = Promise.resolve();
  private onBufferChange: (() => void) | null = null;

  constructor(private readonly channel: SerialChannel) {
    this.unsubscribe = this.channel.onOutputByte((byte) => {
      this.buffer += this.decoder.decode(new Uint8Array([byte]), { stream: true });
      this.onBufferChange?.();
    });
  }

  dispose(): void {
    this.unsubscribe();
    this.onBufferChange = null;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => {});
    return next;
  }

  private waitForMatch(predicate: (buf: string) => boolean, timeoutMs: number, label: string): Promise<string> {
    return new Promise((resolveMatch, rejectMatch) => {
      if (predicate(this.buffer)) {
        resolveMatch(this.buffer);
        return;
      }
      const timer = setTimeout(() => {
        this.onBufferChange = null;
        rejectMatch(new Error(`Timeout (${timeoutMs} ms) esperando respuesta en ttyS1: ${label}`));
      }, timeoutMs);

      this.onBufferChange = () => {
        if (predicate(this.buffer)) {
          clearTimeout(timer);
          this.onBufferChange = null;
          resolveMatch(this.buffer);
        }
      };
    });
  }

  private sendLine(line: string): void {
    this.channel.sendBytes(encoder.encode(`${line}\n`));
  }

  ping(timeoutMs = 15000): Promise<void> {
    return this.enqueue(async () => {
      this.buffer = "";
      this.sendLine("PING");
      await this.waitForMatch((b) => b.includes("PONG\n"), timeoutMs, "PING");
      this.buffer = "";
    });
  }

  setUser(
    username: string,
    respawn = true,
    timeoutMs = 25000,
    hostname?: string,
    difficulty?: GameDifficulty,
    lang?: SupportedLang,
  ): Promise<string> {
    return this.enqueue(async () => {
      const mode = respawn ? "respawn" : "norespawn";
      let suffix = "";
      if (lang) {
        suffix = ` ${hostname || "-"} ${difficulty || "hard"} ${lang}`;
      } else if (difficulty) {
        suffix = ` ${hostname || "-"} ${difficulty}`;
      } else if (hostname) {
        suffix = ` ${hostname}`;
      }
      this.buffer = "";
      this.sendLine(`SET_USER ${username} ${mode}${suffix}`);
      const res = await this.waitForMatch(
        (b) => /SET_USER_OK [a-z_][a-z0-9_-]*\n/.test(b) || b.includes("SET_USER_ERR"),
        timeoutMs,
        "SET_USER",
      );
      this.buffer = "";
      if (res.includes("SET_USER_ERR")) {
        throw new Error(`Error configurando usuario Linux: ${res.trim()}`);
      }
      const match = res.match(/SET_USER_OK ([a-z_][a-z0-9_-]*)\n/);
      return match?.[1] ?? username;
    });
  }

  setHostname(hostname: string, timeoutMs = 12000): Promise<string> {
    return this.enqueue(async () => {
      this.buffer = "";
      this.sendLine(`SET_HOST ${hostname}`);
      const res = await this.waitForMatch(
        (b) => /SET_HOST_OK [a-z0-9][a-z0-9-]*\n/.test(b) || b.includes("SET_HOST_ERR"),
        timeoutMs,
        "SET_HOST",
      );
      this.buffer = "";
      if (res.includes("SET_HOST_ERR")) {
        throw new Error(`Error configurando nombre de equipo: ${res.trim()}`);
      }
      const match = res.match(/SET_HOST_OK ([a-z0-9][a-z0-9-]*)\n/);
      return match?.[1] ?? hostname;
    });
  }

  resize(cols: number, rows: number, timeoutMs = 8000): Promise<void> {
    const safeCols = Math.max(20, Math.min(300, Math.floor(cols)));
    const safeRows = Math.max(10, Math.min(200, Math.floor(rows)));
    return this.enqueue(async () => {
      this.buffer = "";
      this.sendLine(`RESIZE ${safeCols} ${safeRows}`);
      await this.waitForMatch(
        (b) => b.includes("RESIZE_OK\n") || b.includes("RESIZE_ERR"),
        timeoutMs,
        "RESIZE",
      );
      this.buffer = "";
    });
  }

  /** Consulta ligera de hitos (sin tar, árbol ni historial) para el panel de progreso. */
  getProgress(timeoutMs = 15000): Promise<ProgressSnapshot> {
    return this.enqueue(async () => {
      this.buffer = "";
      this.sendLine("STATUS");
      const raw = await this.waitForMatch(
        (b) => b.includes(STATUS_START_MARKER) && b.includes(STATUS_END_MARKER),
        timeoutMs,
        "STATUS",
      );
      const startIdx = raw.indexOf(STATUS_START_MARKER);
      const endIdx = raw.indexOf(STATUS_END_MARKER, startIdx);
      if (startIdx === -1 || endIdx === -1) {
        throw new Error("Trama de estado incompleta o mal delimitada.");
      }
      const jsonText = raw.slice(startIdx + STATUS_START_MARKER.length, endIdx).trim();
      this.buffer = "";
      return parseStatusPayload(jsonText);
    });
  }

  runAudit(timeoutMs = 35000): Promise<AuditReport> {
    return this.enqueue(async () => {
      this.buffer = "";
      this.sendLine("AUDIT");
      const raw = await this.waitForMatch(
        (b) => b.includes(AUDIT_START_MARKER) && b.includes(AUDIT_END_MARKER),
        timeoutMs,
        "AUDIT",
      );
      const startIdx = raw.indexOf(AUDIT_START_MARKER);
      const endIdx = raw.indexOf(AUDIT_END_MARKER, startIdx);
      if (startIdx === -1 || endIdx === -1) {
        throw new Error("Trama de auditoría incompleta o mal delimitada.");
      }
      const jsonText = raw.slice(startIdx + AUDIT_START_MARKER.length, endIdx).trim();
      this.buffer = "";
      return parseAuditPayload(jsonText);
    });
  }

  restoreCheckpoint(tarGzBytes: Uint8Array, onProgress?: (pct: number) => void, timeoutMs = 20000): Promise<void> {
    return this.enqueue(async () => {
      const sha = await sha256HexBytes(tarGzBytes);
      const b64 = encodeBytesToBase64(tarGzBytes);
      const totalChunks = Math.ceil(b64.length / RESTORE_CHUNK_SIZE);
      if (totalChunks < 1) {
        throw new Error("El archivo de partida está vacío.");
      }

      this.buffer = "";
      this.sendLine(`RESTORE_BEGIN ${totalChunks} ${sha}`);
      const beginRes = await this.waitForMatch(
        (b) => b.includes("RESTORE_READY\n") || b.includes("RESTORE_ERR"),
        timeoutMs,
        "RESTORE_BEGIN",
      );
      if (beginRes.includes("RESTORE_ERR")) {
        throw new Error(`Error iniciando restauración: ${beginRes.trim()}`);
      }

      for (let seq = 0; seq < totalChunks; seq++) {
        const slice = b64.slice(seq * RESTORE_CHUNK_SIZE, (seq + 1) * RESTORE_CHUNK_SIZE);
        this.buffer = "";
        this.sendLine(`RESTORE_CHUNK ${seq} ${slice}`);
        const chunkRes = await this.waitForMatch(
          (b) => b.includes(`OK ${seq}\n`) || b.includes("RESTORE_ERR"),
          timeoutMs,
          `RESTORE_CHUNK ${seq}`,
        );
        if (chunkRes.includes("RESTORE_ERR")) {
          throw new Error(`Error transfiriendo fragmento ${seq}: ${chunkRes.trim()}`);
        }
        onProgress?.(Math.round(((seq + 1) / totalChunks) * 90));
      }

      this.buffer = "";
      this.sendLine("RESTORE_COMMIT");
      const commitRes = await this.waitForMatch(
        (b) => b.includes("RESTORE_OK\n") || b.includes("RESTORE_ERR"),
        Math.max(timeoutMs, 15000),
        "RESTORE_COMMIT",
      );
      this.buffer = "";
      if (commitRes.includes("RESTORE_ERR")) {
        throw new Error(`Error al aplicar la partida restaurada: ${commitRes.trim()}`);
      }
      onProgress?.(100);
    });
  }
}
