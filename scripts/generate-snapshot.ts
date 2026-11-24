import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import V86 from "../web/assets/v86/libv86.mjs";
import { VM_HARDWARE_CONFIG } from "../web/src/vm/vmConfig";

const PROJECT_ROOT = resolve(import.meta.dir, "..");
const V86_DIR = join(PROJECT_ROOT, "web/assets/v86");
const ALPINE_BUILD_DIR = join(PROJECT_ROOT, "alpine/build");
const VM_ASSETS_OUT_DIR = join(PROJECT_ROOT, "web/assets/vm");

function toArrayBuffer(filePath: string): ArrayBuffer {
  const buf = readFileSync(filePath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function assertRequiredBuildFiles(): void {
  const required = [
    join(V86_DIR, "libv86.mjs"),
    join(V86_DIR, "v86.wasm"),
    join(V86_DIR, "seabios.bin"),
    join(V86_DIR, "vgabios.bin"),
    join(ALPINE_BUILD_DIR, "vmlinuz-virt"),
    join(ALPINE_BUILD_DIR, "initramfs.img"),
  ];
  for (const file of required) {
    if (!existsSync(file)) {
      throw new Error(`Falta artefacto requerido para generar snapshot: ${file}`);
    }
  }
}

async function generateSnapshot(): Promise<void> {
  assertRequiredBuildFiles();
  mkdirSync(VM_ASSETS_OUT_DIR, { recursive: true });

  const startMs = Date.now();
  let tty0Text = "";
  let tty1Text = "";
  const tty0Decoder = new TextDecoder("utf-8", { stream: true });
  const tty1Decoder = new TextDecoder("utf-8", { stream: true });

  const emulator = new V86({
    wasm_path: join(V86_DIR, "v86.wasm"),
    memory_size: VM_HARDWARE_CONFIG.memory_size,
    vga_memory_size: VM_HARDWARE_CONFIG.vga_memory_size,
    uart1: VM_HARDWARE_CONFIG.uart1,
    disable_keyboard: true,
    disable_mouse: VM_HARDWARE_CONFIG.disable_mouse,
    disable_speaker: VM_HARDWARE_CONFIG.disable_speaker,
    bios: { buffer: toArrayBuffer(join(V86_DIR, "seabios.bin")) },
    vga_bios: { buffer: toArrayBuffer(join(V86_DIR, "vgabios.bin")) },
    bzimage: { buffer: toArrayBuffer(join(ALPINE_BUILD_DIR, "vmlinuz-virt")) },
    initrd: { buffer: toArrayBuffer(join(ALPINE_BUILD_DIR, "initramfs.img")) },
    cmdline: VM_HARDWARE_CONFIG.cmdline,
    autostart: true,
  });

  emulator.add_listener("serial0-output-byte", (byte: number) => {
    tty0Text += tty0Decoder.decode(new Uint8Array([byte]), { stream: true });
  });

  emulator.add_listener("serial1-output-byte", (byte: number) => {
    tty1Text += tty1Decoder.decode(new Uint8Array([byte]), { stream: true });
  });

  const waitForTty0Prompt = (timeoutMs = 120000): Promise<void> =>
    new Promise((resolveWait, rejectWait) => {
      const promptPattern = /~\/bashcrawl\/entrada(?:\x1b\[[0-9;]*m)*\$ /;
      if (promptPattern.test(tty0Text)) {
        resolveWait();
        return;
      }
      const deadline = setTimeout(() => {
        clearInterval(timer);
        rejectWait(
          new Error(`Timeout esperando prompt en ttyS0. Últimos 600 chars:\n${tty0Text.slice(-600)}`),
        );
      }, timeoutMs);
      const timer = setInterval(() => {
        if (promptPattern.test(tty0Text)) {
          clearTimeout(deadline);
          clearInterval(timer);
          resolveWait();
        }
      }, 50);
    });

  const waitForTty1Pong = (timeoutMs = 30000): Promise<void> =>
    new Promise((resolveWait, rejectWait) => {
      const deadline = setTimeout(() => {
        clearInterval(probeTimer);
        clearInterval(checkTimer);
        rejectWait(new Error(`Timeout esperando PONG en ttyS1. Recibido:\n${tty1Text}`));
      }, timeoutMs);

      const sendPing = () => {
        tty1Text = "";
        emulator.serial_send_bytes(1, new TextEncoder().encode("PING\n"));
      };

      sendPing();
      const probeTimer = setInterval(sendPing, 600);
      const checkTimer = setInterval(() => {
        if (/PONG\n/.test(tty1Text)) {
          clearTimeout(deadline);
          clearInterval(probeTimer);
          clearInterval(checkTimer);
          resolveWait();
        }
      }, 30);
    });

  try {
    console.log("Arrancando invitado Alpine i386 en frío...");
    await waitForTty0Prompt();
    console.log(`Prompt listo en ttyS0 (${Date.now() - startMs} ms). Verificando ttyS1...`);

    await waitForTty1Pong();
    console.log(`Demonio ttyS1 operativo (${Date.now() - startMs} ms). Esperando estabilización de IRQ serie...`);
    await new Promise((r) => setTimeout(r, 800));

    await emulator.stop();
    const rawStateBuffer = await emulator.save_state();
    const rawBytes = new Uint8Array(rawStateBuffer);
    const gzBytes = Bun.gzipSync(rawBytes, { level: 9 });

    const outPath = join(VM_ASSETS_OUT_DIR, "initial_state.bin.gz");
    writeFileSync(outPath, gzBytes);

    const meta = {
      generatedAt: new Date().toISOString(),
      rawBytes: rawBytes.byteLength,
      gzipBytes: gzBytes.byteLength,
      gzipSha256: createHash("sha256").update(gzBytes).digest("hex"),
      hardwareConfig: VM_HARDWARE_CONFIG,
    };
    writeFileSync(join(VM_ASSETS_OUT_DIR, "snapshot.meta.json"), JSON.stringify(meta, null, 2) + "\n");

    console.log(
      `Snapshot guardado en ${outPath} (raw: ${(rawBytes.byteLength / 1024 / 1024).toFixed(2)} MiB, gzip: ${(gzBytes.byteLength / 1024 / 1024).toFixed(2)} MiB) en ${Date.now() - startMs} ms.`,
    );
  } finally {
    await emulator.stop();
    await emulator.destroy();
  }
}

generateSnapshot().catch((err) => {
  console.error(err);
  process.exit(1);
});
