import { APP_CONFIG, resolveRelativeAsset } from "../config";
import type { SerialChannel } from "../audit/auditClient";
import { VM_HARDWARE_CONFIG } from "./vmConfig";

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
 * Encapsula el ciclo de vida de `v86` en el navegador:
 * - Descarga una sola vez BIOS y `initial_state.bin.gz` y los cachea en RAM.
 * - Permite reiniciar la mazmorra al instante sin volver a descargar assets.
 * - Envía UTF-8 íntegro por `serial_send_bytes(0, ...)` sin truncar `ñ` ni tildes.
 */
export class V86Bridge {
  private biosBuffer: ArrayBuffer | null = null;
  private vgaBiosBuffer: ArrayBuffer | null = null;
  private compressedSnapshot: ArrayBuffer | null = null;
  private emulator: V86InstanceLike | null = null;

  private readonly tty0Listeners = new Set<(byte: number) => void>();
  private readonly tty1Listeners = new Set<(byte: number) => void>();
  private readonly encoder = new TextEncoder();
  private tty0SendQueue: Uint8Array[] = [];
  private tty0DrainTimer: ReturnType<typeof setTimeout> | null = null;

  async preloadAssets(onStatus?: (msg: string) => void): Promise<void> {
    if (this.biosBuffer && this.vgaBiosBuffer && this.compressedSnapshot) {
      return;
    }
    onStatus?.("Descargando entorno Linux en el navegador...");
    const [bios, vgaBios, snapshotGz] = await Promise.all([
      fetchArrayBuffer(resolveRelativeAsset(APP_CONFIG.assets.seabios)),
      fetchArrayBuffer(resolveRelativeAsset(APP_CONFIG.assets.vgabios)),
      fetchArrayBuffer(resolveRelativeAsset(APP_CONFIG.assets.initialStateGz)),
    ]);
    this.biosBuffer = bios;
    this.vgaBiosBuffer = vgaBios;
    this.compressedSnapshot = snapshotGz;
  }

  async bootFromSnapshot(onStatus?: (msg: string) => void): Promise<void> {
    await this.preloadAssets(onStatus);
    await this.destroyEmulator();

    const V86Ctor = window.V86;
    if (!V86Ctor) {
      throw new Error("El motor v86 (libv86.js) no se ha cargado correctamente.");
    }

    onStatus?.("Restaurando instantánea de la mazmorra...");
    const stateBuffer = await gunzipArrayBuffer(this.compressedSnapshot!.slice(0));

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
      }, 15000);
      emulator.add_listener("emulator-ready", () => {
        clearTimeout(timer);
        resolveReady();
      });
    });

    // Breve respiro para que v86.run() entre en su primer tick tras emulator-ready
    await new Promise((r) => setTimeout(r, 150));
  }

  sendTty0Text(text: string): void {
    if (!this.emulator || !text) return;
    const bytes = this.encoder.encode(text);
    if (bytes.length <= 8 && this.tty0SendQueue.length === 0) {
      this.emulator.serial_send_bytes(0, bytes);
      return;
    }
    for (let i = 0; i < bytes.length; i += 8) {
      this.tty0SendQueue.push(bytes.subarray(i, i + 8));
    }
    this.drainTty0Queue();
  }

  private drainTty0Queue(): void {
    if (this.tty0DrainTimer || !this.emulator) return;
    const next = this.tty0SendQueue.shift();
    if (!next) return;
    this.emulator.serial_send_bytes(0, next);
    if (this.tty0SendQueue.length > 0) {
      this.tty0DrainTimer = setTimeout(() => {
        this.tty0DrainTimer = null;
        this.drainTty0Queue();
      }, 8);
    }
  }

  onTty0Byte(listener: (byte: number) => void): () => void {
    this.tty0Listeners.add(listener);
    return () => this.tty0Listeners.delete(listener);
  }

  getSerial1Channel(): SerialChannel {
    return {
      sendBytes: (bytes: Uint8Array) => {
        if (!this.emulator) {
          throw new Error("El emulador v86 no está inicializado.");
        }
        this.emulator.serial_send_bytes(1, bytes);
      },
      onOutputByte: (listener: (byte: number) => void) => {
        this.tty1Listeners.add(listener);
        return () => this.tty1Listeners.delete(listener);
      },
    };
  }

  async destroyEmulator(): Promise<void> {
    if (this.tty0DrainTimer) {
      clearTimeout(this.tty0DrainTimer);
      this.tty0DrainTimer = null;
    }
    this.tty0SendQueue = [];
    if (!this.emulator) return;
    const current = this.emulator;
    this.emulator = null;
    try {
      await current.stop();
      await current.destroy();
    } catch {
      // Ignorar errores al destruir instancia ya detenida
    }
  }
}
