import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import V86 from "../../web/assets/v86/libv86.mjs";
import { VM_HARDWARE_CONFIG } from "../../web/src/vm/vmConfig";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");
const V86_DIR = join(PROJECT_ROOT, "web/assets/v86");
const SNAPSHOT_GZ_PATH = join(PROJECT_ROOT, "web/assets/vm/initial_state.bin.gz");

function toArrayBuffer(filePath: string): ArrayBuffer {
  const buf = readFileSync(filePath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe("Fase 2 Gate: Restauración rápida desde State Snapshot", () => {
  test("restaura initial_state.bin.gz en frío y responde ttyS0 y ttyS1 al instante", async () => {
    const gzBytes = new Uint8Array(readFileSync(SNAPSHOT_GZ_PATH));
    const rawBytes = Bun.gunzipSync(gzBytes);
    const stateBuffer = rawBytes.buffer.slice(
      rawBytes.byteOffset,
      rawBytes.byteOffset + rawBytes.byteLength,
    );

    const t0 = Date.now();
    let tty0Text = "";
    let tty1Text = "";
    const dec0 = new TextDecoder("utf-8");
    const dec1 = new TextDecoder("utf-8");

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
      initial_state: { buffer: stateBuffer },
      autostart: true,
    });

    emulator.add_listener("serial0-output-byte", (byte: number) => {
      tty0Text += dec0.decode(new Uint8Array([byte]), { stream: true });
    });
    emulator.add_listener("serial1-output-byte", (byte: number) => {
      tty1Text += dec1.decode(new Uint8Array([byte]), { stream: true });
    });

    const waitUntil = (check: () => boolean, label: string, timeoutMs = 5000): Promise<void> =>
      new Promise((resolveWait, rejectWait) => {
        if (check()) {
          resolveWait();
          return;
        }
        const deadline = setTimeout(() => {
          clearInterval(timer);
          rejectWait(new Error(`Timeout (${timeoutMs}ms) esperando ${label}. tty0=${tty0Text} tty1=${tty1Text}`));
        }, timeoutMs);
        const timer = setInterval(() => {
          if (check()) {
            clearTimeout(deadline);
            clearInterval(timer);
            resolveWait();
          }
        }, 15);
      });

    try {
      await new Promise<void>((resolveReady, rejectReady) => {
        const deadline = setTimeout(() => rejectReady(new Error("Timeout esperando emulator-ready")), 5000);
        emulator.add_listener("emulator-ready", () => {
          clearTimeout(deadline);
          resolveReady();
        });
      });

      tty1Text = "";
      emulator.serial_send_bytes(1, new TextEncoder().encode("PING\n"));
      await waitUntil(() => /PONG\n/.test(tty1Text), "PONG en ttyS1", 5000);

      emulator.serial_send_bytes(0, new TextEncoder().encode("pwd\n"));
      await waitUntil(
        () => /\/home\/aventurero\/terminales y mazmorras\/entrada/.test(tty0Text),
        "pwd en entrada por ttyS0",
        5000,
      );

      const readyMs = Date.now() - t0;
      expect(readyMs).toBeLessThan(5000);

      // Comprobar que el snapshot arranca con historial limpio antes de nuestros comandos
      tty1Text = "";
      emulator.serial_send_bytes(1, new TextEncoder().encode("AUDIT\n"));
      await waitUntil(() => /<<<BASHCRAWL_AUDIT_END>>>\n/.test(tty1Text), "AUDIT tras restore", 35000);

      const startIdx = tty1Text.indexOf("<<<BASHCRAWL_AUDIT_START>>>\n");
      const endIdx = tty1Text.indexOf("<<<BASHCRAWL_AUDIT_END>>>");
      const audit = JSON.parse(
        tty1Text.slice(startIdx + "<<<BASHCRAWL_AUDIT_START>>>\n".length, endIdx).trim(),
      );

      const historyText = Buffer.from(audit.historyBase64, "base64").toString("utf8");
      expect(historyText).toContain("pwd");
      expect(historyText.split("\n").filter((l) => l && !l.startsWith("#"))).toEqual(["pwd"]);
      expect(audit.checkpointTarGzBase64.length).toBeGreaterThan(1000);

      // Crear un directorio con tabulador y carácter de control para verificar que STATUS no rompe JSON
      const ctrlCmd = "mkdir $'dir\\t\\x1bctrl' && cd $'dir\\t\\x1bctrl' && echo CTRL_DIR_OK\n";
      const ctrlBytes = new TextEncoder().encode(ctrlCmd);
      for (let i = 0; i < ctrlBytes.byteLength; i += 8) {
        emulator.serial_send_bytes(0, ctrlBytes.subarray(i, i + 8));
        await new Promise((r) => setTimeout(r, 8));
      }
      await waitUntil(
        () => /CTRL_DIR_OK[\s\S]*\$ $/.test(tty0Text),
        "mkdir/cd con caracteres de control y prompt",
        8000,
      );

      tty1Text = "";
      emulator.serial_send_bytes(1, new TextEncoder().encode("STATUS\n"));
      await waitUntil(() => /<<<BASHCRAWL_STATUS_END>>>\n/.test(tty1Text), "STATUS con caracteres de control", 10000);
      const stStart = tty1Text.indexOf("<<<BASHCRAWL_STATUS_START>>>\n");
      const stEnd = tty1Text.indexOf("<<<BASHCRAWL_STATUS_END>>>");
      const statusObj = JSON.parse(
        tty1Text.slice(stStart + "<<<BASHCRAWL_STATUS_START>>>\n".length, stEnd).trim(),
      );
      expect(Buffer.from(statusObj.currentRoomBase64, "base64").toString("utf8")).toBe("dir\t\x1bctrl");
      expect(
        statusObj.visitedRoomsBase64.map((b: string) => Buffer.from(b, "base64").toString("utf8")),
      ).toContain("dir\t\x1bctrl");

      // Comprobar que incluso si llega un usuario existente en Alpine (/etc/passwd o /etc/group),
      // el demonio resuelve la colisión con sufijo en lugar de devolver SET_USER_ERR user_exists
      tty1Text = "";
      emulator.serial_send_bytes(1, new TextEncoder().encode("SET_USER klogd norespawn\n"));
      await waitUntil(() => /SET_USER_OK [a-z_][a-z0-9_-]*\n/.test(tty1Text), "SET_USER_OK para klogd", 10000);
      expect(tty1Text).toContain("SET_USER_OK klogd_2");

      tty1Text = "";
      emulator.serial_send_bytes(1, new TextEncoder().encode("SET_USER abuild norespawn\n"));
      await waitUntil(() => /SET_USER_OK [a-z_][a-z0-9_-]*\n/.test(tty1Text), "SET_USER_OK para abuild", 10000);
      expect(tty1Text).toContain("SET_USER_OK abuild_2");
    } finally {
      await emulator.stop();
      await emulator.destroy();
    }
  }, 50000);
});
