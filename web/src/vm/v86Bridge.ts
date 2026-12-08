/**
 * Browser lifecycle bridge for the `v86` x86 WebAssembly emulator.
 *
 * Handles one-time asset preloading (BIOS images and compressed memory snapshot),
 * instant snapshot decompression and boot, and paced byte I/O across both emulated
 * serial ports (`ttyS0` for the interactive shell and `ttyS1` for the audit daemon).
 */

import { APP_CONFIG, resolveRelativeAsset } from "../config";
import type { SerialChannel } from "../audit/auditClient";
import { VM_HARDWARE_CONFIG } from "./vmConfig";

/** Minimal runtime contract expected from a `window.V86` emulator instance. */
export interface V86InstanceLike {
  add_listener(event: string, listener: (...args: unknown[]) => void): void;
  remove_listener(event: string, listener: (...args: unknown[]) => void): void;
  serial_send_bytes(serial: number, data: Uint8Array): void;
  stop(): Promise<void>;
  destroy(): Promise<void>;
}

type V86Constructor = new (options: Record<string, unknown>) => V86InstanceLike;

declare global {
  interface Window {
    V86?: V86Constructor;
  }
}

async function fetchArrayBuffer(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`No se pudo cargar ${url} (HTTP ${response.status})`);
  }
  return response.arrayBuffer();
}

/**
 * Decompresses a gzipped snapshot buffer, preferring the native `DecompressionStream`
 * API and falling back to `fflate` in browsers without streaming gzip support.
 */
async function gunzipArrayBuffer(gzBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== "undefined") {
    const stream = new Response(gzBuffer).body!.pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
  }
  const { gunzipSync } = await import("fflate");
  const out = gunzipSync(new Uint8Array(gzBuffer));
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

/**
 * Paced serial transmission queue that splits payloads into small chunks (`<= 16` bytes)
 * so writes do not overflow the 16-byte RX FIFO of the `16550A` UART emulated by `v86`
 * on slower devices.
 */
export class PacedSerialSender {
  private queue: Uint8Array[] = [];
  private drainTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly chunkSize: number,
    private readonly intervalMs: number,
    private readonly sendRaw: (chunk: Uint8Array) => void,
  ) {}

  /**
   * Queues raw bytes for paced delivery. Short chunks sent while the queue is idle
   * bypass the timer and flush immediately to keep interactive typing responsive.
   */
  enqueue(bytes: Uint8Array): void {
    if (bytes.byteLength === 0) return;
    if (bytes.byteLength <= this.chunkSize && this.queue.length === 0 && !this.drainTimer) {
      this.sendRaw(bytes);
      return;
    }
    for (let i = 0; i < bytes.byteLength; i += this.chunkSize) {
      this.queue.push(bytes.subarray(i, i + this.chunkSize));
    }
    this.drain();
  }

  private drain(): void {
    if (this.drainTimer) return;
    const next = this.queue.shift();
    if (!next) return;
    this.sendRaw(next);
    if (this.queue.length > 0) {
      this.drainTimer = setTimeout(() => {
        this.drainTimer = null;
        this.drain();
      }, this.intervalMs);
    }
  }

  /** Cancels any pending drain timer and discards all queued bytes. */
  clear(): void {
    if (this.drainTimer) {
      clearTimeout(this.drainTimer);
      this.drainTimer = null;
    }
    this.queue = [];
  }
}

/**
 * Manages the `v86` emulator lifecycle inside the browser:
 * - Downloads BIOS images and `initial_state.bin.gz` once and caches them in RAM.
 * - Supports instant dungeon resets from the cached snapshot without re-fetching assets.
 * - Transmits full UTF-8 bytes over `serial_send_bytes(0, ...)` without truncating accented characters.
 * - Paces writes on `ttyS0` and `ttyS1` to avoid overflowing the 16-byte `16550A` UART FIFO.
 */
export class V86Bridge {
  private biosBuffer: ArrayBuffer | null = null;
  private vgaBiosBuffer: ArrayBuffer | null = null;
  private compressedSnapshot: ArrayBuffer | null = null;
  private emulator: V86InstanceLike | null = null;

  private readonly tty0Listeners = new Set<(byte: number) => void>();
  private readonly tty1Listeners = new Set<(byte: number) => void>();
  private readonly encoder = new TextEncoder();
  private readonly tty0Sender = new PacedSerialSender(8, 8, (chunk) => {
    this.emulator?.serial_send_bytes(0, chunk);
  });
  private readonly tty1Sender = new PacedSerialSender(12, 4, (chunk) => {
    this.emulator?.serial_send_bytes(1, chunk);
  });

  /**
   * Fetches and caches SeaBIOS, VGA BIOS, and the compressed initial VM state in RAM.
   * No-ops when all assets are already cached.
   */
  async preloadAssets(onStage?: (stage: "downloading") => void): Promise<void> {
    if (this.biosBuffer && this.vgaBiosBuffer && this.compressedSnapshot) {
      return;
    }
    onStage?.("downloading");
    const [bios, vgaBios, snapshotGz] = await Promise.all([
      fetchArrayBuffer(resolveRelativeAsset(APP_CONFIG.assets.seabios)),
      fetchArrayBuffer(resolveRelativeAsset(APP_CONFIG.assets.vgabios)),
      fetchArrayBuffer(resolveRelativeAsset(APP_CONFIG.assets.initialStateGz)),
    ]);
    this.biosBuffer = bios;
    this.vgaBiosBuffer = vgaBios;
    this.compressedSnapshot = snapshotGz;
  }

  /**
   * Tears down any previous VM instance, decompresses a fresh copy of the cached snapshot,
   * boots `v86` with `VM_HARDWARE_CONFIG`, and resolves once `emulator-ready` has settled.
   */
  async bootFromSnapshot(onStage?: (stage: "downloading" | "decompressing" | "booting") => void): Promise<void> {
    await this.preloadAssets(onStage);
    await this.destroyEmulator();

    const V86Ctor = window.V86;
    if (!V86Ctor) {
      throw new Error("El motor v86 (libv86.js) no se ha cargado correctamente.");
    }

    onStage?.("decompressing");
    const stateBuffer = await gunzipArrayBuffer(this.compressedSnapshot!.slice(0));

    onStage?.("booting");
    const emulator = new V86Ctor({
      wasm_path: resolveRelativeAsset(APP_CONFIG.assets.v86Wasm),
      memory_size: VM_HARDWARE_CONFIG.memory_size,
      vga_memory_size: VM_HARDWARE_CONFIG.vga_memory_size,
      uart1: VM_HARDWARE_CONFIG.uart1,
      disable_keyboard: true,
      disable_mouse: VM_HARDWARE_CONFIG.disable_mouse,
      disable_speaker: VM_HARDWARE_CONFIG.disable_speaker,
      bios: { buffer: this.biosBuffer!.slice(0) },
      vga_bios: { buffer: this.vgaBiosBuffer!.slice(0) },
      initial_state: { buffer: stateBuffer },
      autostart: true,
    });

    emulator.add_listener("serial0-output-byte", (byte: unknown) => {
      if (typeof byte === "number") {
        for (const fn of this.tty0Listeners) fn(byte);
      }
    });

    emulator.add_listener("serial1-output-byte", (byte: unknown) => {
      if (typeof byte === "number") {
        for (const fn of this.tty1Listeners) fn(byte);
      }
    });

    this.emulator = emulator;

    await new Promise<void>((resolveReady, rejectReady) => {
      const timer = setTimeout(() => {
        rejectReady(new Error("Tiempo de espera agotado inicializando el emulador v86."));
      }, 20000);
      emulator.add_listener("emulator-ready", () => {
        clearTimeout(timer);
        resolveReady();
      });
    });

    // Brief settle delay so v86.run() completes its first tick after emulator-ready.
    await new Promise((r) => setTimeout(r, 150));
  }

  /** Encodes text as UTF-8 and enqueues it for paced delivery on interactive console `ttyS0`. */
  sendTty0Text(text: string): void {
    if (!this.emulator || !text) return;
    this.tty0Sender.enqueue(this.encoder.encode(text));
  }

  /** Registers a byte listener for `ttyS0` output and returns an unsubscribe callback. */
  onTty0Byte(listener: (byte: number) => void): () => void {
    this.tty0Listeners.add(listener);
    return () => this.tty0Listeners.delete(listener);
  }

  /** Returns a `SerialChannel` facade bound to the secondary control serial port (`ttyS1`). */
  getSerial1Channel(): SerialChannel {
    return {
      sendBytes: (bytes: Uint8Array) => {
        if (!this.emulator) {
          throw new Error("El emulador v86 no está inicializado.");
        }
        this.tty1Sender.enqueue(bytes);
      },
      onOutputByte: (listener: (byte: number) => void) => {
        this.tty1Listeners.add(listener);
        return () => this.tty1Listeners.delete(listener);
      },
    };
  }

  /** Clears pending serial queues and stops/destroys the active `v86` instance if present. */
  async destroyEmulator(): Promise<void> {
    this.tty0Sender.clear();
    this.tty1Sender.clear();
    if (!this.emulator) return;
    const current = this.emulator;
    this.emulator = null;
    try {
      await current.stop();
      await current.destroy();
    } catch {
      // Ignore errors when destroying an instance that is already stopped.
    }
  }
}
