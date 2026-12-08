/**
 * Integration tests for cold-booting the Alpine Linux i386 guest image inside v86.
 *
 * Covers kernel/initramfs boot, automatic login into `entrada/`, UTF-8 I/O over `ttyS0`,
 * and the `ttyS1` audit daemon protocol (`PING`, `SET_USER`, `AUDIT`, and chunked
 * `RESTORE` with full session recovery).
 */

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import V86 from "../../web/assets/v86/libv86.mjs";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");
const V86_DIR = join(PROJECT_ROOT, "web/assets/v86");
const ALPINE_BUILD_DIR = join(PROJECT_ROOT, "alpine/build");

function toArrayBuffer(path: string): ArrayBuffer {
  const buf = readFileSync(path);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe("Fase 1 Gate: Arranque real de Alpine i386 en v86 + ttyS0/ttyS1", () => {
  test(
    "arranca linux-virt, hace autologin en entrada, soporta UTF-8 en ttyS0 y responde PING/AUDIT/RESTORE en ttyS1",
    async () => {
      let tty0Text = "";
      let tty1Text = "";
      const tty0Decoder = new TextDecoder("utf-8");
      const tty1Decoder = new TextDecoder("utf-8");

      const emulator = new V86({
        wasm_path: join(V86_DIR, "v86.wasm"),
        memory_size: 128 * 1024 * 1024,
        vga_memory_size: 8 * 1024 * 1024,
        bios: { buffer: toArrayBuffer(join(V86_DIR, "seabios.bin")) },
        vga_bios: { buffer: toArrayBuffer(join(V86_DIR, "vgabios.bin")) },
        bzimage: { buffer: toArrayBuffer(join(ALPINE_BUILD_DIR, "vmlinuz-virt")) },
        initrd: { buffer: toArrayBuffer(join(ALPINE_BUILD_DIR, "initramfs.img")) },
        cmdline: "console=ttyS0 quiet mitigations=off",
        uart1: true,
        autostart: true,
        disable_keyboard: true,
        disable_mouse: true,
        disable_speaker: true,
      });

      const sendTty0 = async (text: string): Promise<void> => {
        const bytes = new TextEncoder().encode(text);
        for (let i = 0; i < bytes.length; i += 8) {
          emulator.serial_send_bytes(0, bytes.subarray(i, i + 8));
          await new Promise((r) => setTimeout(r, 8));
        }
      };

      const sendTty1 = (text: string) => {
        emulator.serial_send_bytes(1, new TextEncoder().encode(text));
      };

      const waitForTty0After = (offset: number, pattern: RegExp, timeoutMs = 110000): Promise<void> =>
        new Promise((resolveWait, rejectWait) => {
          if (pattern.test(tty0Text.slice(offset))) {
            resolveWait();
            return;
          }
          const deadline = setTimeout(() => {
            clearInterval(timer);
            rejectWait(
              new Error(
                `Timeout esperando ${pattern} en ttyS0. Salida desde offset:\n${tty0Text.slice(offset).slice(-800)}`,
              ),
            );
          }, timeoutMs);
          const timer = setInterval(() => {
            if (pattern.test(tty0Text.slice(offset))) {
              clearTimeout(deadline);
              clearInterval(timer);
              resolveWait();
            }
          }, 50);
        });

      const waitForTty1 = (pattern: RegExp, timeoutMs = 30000): Promise<void> =>
        new Promise((resolveWait, rejectWait) => {
          if (pattern.test(tty1Text)) {
            resolveWait();
            return;
          }
          const deadline = setTimeout(() => {
            clearInterval(timer);
            rejectWait(
              new Error(`Timeout esperando ${pattern} en ttyS1. Últimos 600 chars:\n${tty1Text.slice(-600)}`),
            );
          }, timeoutMs);
          const timer = setInterval(() => {
            if (pattern.test(tty1Text)) {
              clearTimeout(deadline);
              clearInterval(timer);
              resolveWait();
            }
          }, 30);
        });

      emulator.add_listener("serial0-output-byte", (byte: number) => {
        tty0Text += tty0Decoder.decode(new Uint8Array([byte]), { stream: true });
      });
      emulator.add_listener("serial1-output-byte", (byte: number) => {
        tty1Text += tty1Decoder.decode(new Uint8Array([byte]), { stream: true });
      });

      try {
        // 1. Wait for the automatic aventurero shell prompt inside entrada
        await waitForTty0After(0, /~\/terminales y mazmorras\/entrada(?:\x1b\[[0-9;]*m)*\$ /);

        // Verify initial environment, nano availability, and absence of /ALPINE_PACKAGES.txt at root
        let mark = tty0Text.length;
        await sendTty0("pwd && echo USER=$USER LANG=$LANG && command -v nano && test ! -e /ALPINE_PACKAGES.txt && echo ROOT_CLEAN\n");
        await waitForTty0After(
          mark,
          /\/home\/aventurero\/terminales y mazmorras\/entrada[\r\n]+USER=aventurero LANG=C\.UTF-8[\r\n]+\/usr\/bin\/nano[\r\n]+ROOT_CLEAN/,
        );
        await waitForTty0After(mark, /~\/terminales y mazmorras\/entrada(?:\x1b\[[0-9;]*m)*\$ /);

        // 2. Verify PING -> PONG and SET_USER over ttyS1
        tty1Text = "";
        sendTty1("PING\n");
        await waitForTty1(/PONG\n/);
        expect(tty0Text).not.toContain("PONG");

        mark = tty0Text.length;
        tty1Text = "";
        sendTty1("SET_USER esther_colero_4esoa respawn simulador\n");
        await waitForTty1(/SET_USER_OK esther_colero_4esoa\n/);
        await waitForTty0After(
          mark,
          /esther_colero_4esoa@simulador(?:\x1b\[[0-9;]*m)*:(?:\x1b\[[0-9;]*m)*~\/terminales y mazmorras\/entrada(?:\x1b\[[0-9;]*m)*\$ /,
        );

        // 3. Enter sotano, set inventory/HP, and create a UTF-8 signature file with ñ and accents
        mark = tty0Text.length;
        await sendTty0("export I=espada,amuleto HP=15 && cd sotano\n");
        await waitForTty0After(mark, /~\/terminales y mazmorras\/entrada\/sotano(?:\x1b\[[0-9;]*m)*\$ /);

        mark = tty0Text.length;
        await sendTty0('cat > "Esther Colero estuvo aquí"\n');
        await waitForTty0After(mark, /estuvo aquí"[^\n]*\n/);
        await sendTty0("España y pingüino mágico en la mazmorra\n");
        await waitForTty0After(mark, /España y pingüino mágico en la mazmorra[^\n]*\n/);
        await sendTty0("\x04"); // Ctrl+D
        await waitForTty0After(mark, /~\/terminales y mazmorras\/entrada\/sotano(?:\x1b\[[0-9;]*m)*\$ /);

        // 4. Run AUDIT over ttyS1 and validate the JSON payload, treeBase64, and signature
        tty1Text = "";
        sendTty1("AUDIT\n");
        await waitForTty1(/<<<BASHCRAWL_AUDIT_END>>>\n/);

        const startIdx = tty1Text.indexOf("<<<BASHCRAWL_AUDIT_START>>>\n");
        const endIdx = tty1Text.indexOf("<<<BASHCRAWL_AUDIT_END>>>");
        expect(startIdx).toBeGreaterThanOrEqual(0);
        expect(endIdx).toBeGreaterThan(startIdx);

        const jsonRaw = tty1Text
          .slice(startIdx + "<<<BASHCRAWL_AUDIT_START>>>\n".length, endIdx)
          .trim();
        const audit = JSON.parse(jsonRaw);
        const treeText = Buffer.from(audit.treeBase64, "base64").toString("utf8");
        expect(audit.signatures.length).toBe(1);
        const sigPath = Buffer.from(audit.signatures[0].pathBase64, "base64").toString("utf8");
        const sigContent = Buffer.from(audit.signatures[0].contentBase64, "base64").toString("utf8");
        expect(sigPath).toBe("sotano/Esther Colero estuvo aquí");
        expect(sigContent).toContain("España y pingüino mágico en la mazmorra");

        expect(treeText).toContain("Esther Colero estuvo aquí");

        const sessionEnv = Buffer.from(audit.sessionEnvBase64, "base64").toString("utf8");
        expect(sessionEnv).toContain("/home/esther_colero_4esoa/terminales");
        expect(sessionEnv).toMatch(/I=espada\\?,amuleto/);
        expect(sessionEnv).toContain("HP=15");

        // 5. Mutate live state (delete signature, return to entrada without inventory) and test chunked RESTORE
        mark = tty0Text.length;
        await sendTty0('rm "Esther Colero estuvo aquí" && cd .. && unset I HP\n');
        await waitForTty0After(mark, /~\/terminales y mazmorras\/entrada(?:\x1b\[[0-9;]*m)*\$ /);

        const tarGzBytes = Buffer.from(audit.checkpointTarGzBase64, "base64");
        const tarSha256 = createHash("sha256").update(tarGzBytes).digest("hex");
        const b64Payload = audit.checkpointTarGzBase64 as string;
        const chunkSize = 512;
        const totalChunks = Math.ceil(b64Payload.length / chunkSize);

        tty1Text = "";
        sendTty1(`RESTORE_BEGIN ${totalChunks} ${tarSha256}\n`);
        await waitForTty1(/RESTORE_READY\n/);

        for (let seq = 0; seq < totalChunks; seq++) {
          const slice = b64Payload.slice(seq * chunkSize, (seq + 1) * chunkSize);
          tty1Text = "";
          sendTty1(`RESTORE_CHUNK ${seq} ${slice}\n`);
          await waitForTty1(new RegExp(`OK ${seq}\\n`));
        }

        const tty0BeforeRestore = tty0Text.length;
        tty1Text = "";
        sendTty1("RESTORE_COMMIT\n");
        await waitForTty1(/RESTORE_OK\n/);

        // Wait for the respawned ttyS0 shell prompt back in sotano
        await waitForTty0After(tty0BeforeRestore, /~\/terminales y mazmorras\/entrada\/sotano(?:\x1b\[[0-9;]*m)*\$ /);

        mark = tty0Text.length;
        await sendTty0('echo "CHECK:$(whoami)|$PWD|$I|$HP" && cat "Esther Colero estuvo aquí"\n');
        await waitForTty0After(
          mark,
          /CHECK:esther_colero_4esoa\|\/home\/esther_colero_4esoa\/terminales y mazmorras\/entrada\/sotano\|espada,amuleto\|15/,
        );
        await waitForTty0After(mark, /España y pingüino mágico en la mazmorra/);
      } finally {
        await emulator.stop();
        await emulator.destroy();
      }
    },
    180000,
  );
});
