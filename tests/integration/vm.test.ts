/**
 * End-to-end VM integration tests covering a Terminales y Mazmorras playthrough,
 * save-archive generation, and cross-VM restoration.
 *
 * Exercises custom POSIX users and live hostname switching (`SET_USER`/`SET_HOST`),
 * core dungeon mechanics (bombs, loot, mural, statue `sed -i`, `$USER` armor box,
 * `.satelite` robot assembly, UTF-8 signatures), `AuditClient` + `buildSaveZip`, and
 * restoring the resulting ZIP cleanly into a second snapshot-booted VM.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
import V86 from "../../web/assets/v86/libv86.mjs";
import { AuditClient } from "../../web/src/audit/auditClient";
import { buildSaveZip, parseSaveZip } from "../../web/src/domain/zipArchiveCodec";
import { VM_HARDWARE_CONFIG } from "../../web/src/vm/vmConfig";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");
const V86_DIR = join(PROJECT_ROOT, "web/assets/v86");
const SNAPSHOT_GZ_PATH = join(PROJECT_ROOT, "web/assets/vm/initial_state.bin.gz");

function toArrayBuffer(filePath: string): ArrayBuffer {
  const buf = readFileSync(filePath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function bootVmFromSnapshot() {
  const gzBytes = new Uint8Array(readFileSync(SNAPSHOT_GZ_PATH));
  const rawBytes = Bun.gunzipSync(gzBytes);
  const stateBuffer = rawBytes.buffer.slice(
    rawBytes.byteOffset,
    rawBytes.byteOffset + rawBytes.byteLength,
  );

  let tty0Text = "";
  const dec0 = new TextDecoder("utf-8");
  const tty1Listeners = new Set<(byte: number) => void>();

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
    for (const fn of tty1Listeners) fn(byte);
  });

  await new Promise<void>((resolveReady, rejectReady) => {
    const timer = setTimeout(() => rejectReady(new Error("Timeout esperando emulator-ready")), 10000);
    emulator.add_listener("emulator-ready", () => {
      clearTimeout(timer);
      resolveReady();
    });
  });
  await new Promise((r) => setTimeout(r, 200));

  const auditClient = new AuditClient({
    sendBytes: (bytes) => emulator.serial_send_bytes(1, bytes),
    onOutputByte: (listener) => {
      tty1Listeners.add(listener);
      return () => tty1Listeners.delete(listener);
    },
  });

  await auditClient.ping(5000);

  const sendTty0 = async (text: string) => {
    const bytes = new TextEncoder().encode(text);
    // Send in small chunks to respect the 16-byte FIFO of the 16550 UART
    for (let i = 0; i < bytes.byteLength; i += 8) {
      emulator.serial_send_bytes(0, bytes.subarray(i, Math.min(i + 8, bytes.byteLength)));
      await new Promise((r) => setTimeout(r, 8));
    }
  };

  const waitTty0After = (offset: number, pattern: RegExp, timeoutMs = 20000): Promise<void> =>
    new Promise((resolveWait, rejectWait) => {
      if (pattern.test(tty0Text.slice(offset))) {
        resolveWait();
        return;
      }
      const deadline = setTimeout(() => {
        clearInterval(timer);
        rejectWait(
          new Error(`Timeout esperando ${pattern}. Tail:\n${tty0Text.slice(offset).slice(-600)}`),
        );
      }, timeoutMs);
      const timer = setInterval(() => {
        if (pattern.test(tty0Text.slice(offset))) {
          clearTimeout(deadline);
          clearInterval(timer);
          resolveWait();
        }
      }, 30);
    });

  const runCmd = async (cmd: string, expectedPrompt = /[a-z_][a-z0-9_-]*@[a-z0-9-]+(?:\x1b\[[0-9;]*m)*:[^$]*\$ /) => {
    const mark = tty0Text.length;
    await sendTty0(`${cmd}\n`);
    await waitTty0After(mark, expectedPrompt);
    return tty0Text.slice(mark);
  };

  return {
    emulator,
    auditClient,
    getTty0Text: () => tty0Text,
    sendTty0,
    waitTty0After,
    runCmd,
    dispose: async () => {
      auditClient.dispose();
      await emulator.stop();
      await emulator.destroy();
    },
  };
}

describe("Fase 4 Integración VM: Recorrido Terminales y Mazmorras + Guardar ZIP + Restaurar en segunda VM", () => {
  test(
    "verifica usuario personalizado, carpeta con espacios, nano, mecánicas del juego (estatua, caja con $USER, satelite, firma UTF-8) y restauración íntegra desde ZIP",
    async () => {
      const vm1 = await bootVmFromSnapshot();
      let builtZipBytes: Uint8Array;
      let builtReportText: string;
      const expectedUser = "esther_colero_4esoa";

      try {
        // 0. Configure custom user + hostname over ttyS1 and verify nano is available
        const beforeUser = vm1.getTty0Text().length;
        const applied = await vm1.auditClient.setUser(expectedUser, true, 15000, "simulador");
        expect(applied).toBe(expectedUser);
        await vm1.waitTty0After(beforeUser, /esther_colero_4esoa@simulador(?:\x1b\[[0-9;]*m)*:[^$]*\$ /, 20000);

        const envOut = await vm1.runCmd("whoami && hostname && pwd && nano --version | head -n 1");
        expect(envOut).toContain(expectedUser);
        expect(envOut).toContain("simulador");
        expect(envOut).toContain(`/home/${expectedUser}/terminales y mazmorras/entrada`);
        expect(envOut).toContain("GNU nano");

        // Verify live hostname switching (SET_HOST) without respawning the session
        expect(await vm1.auditClient.setHostname("simulator", 5000)).toBe("simulator");
        const hostEnOut = await vm1.runCmd("hostname");
        expect(hostEnOut).toContain("simulator");
        expect(hostEnOut).toMatch(/esther_colero_4esoa@simulator/);
        expect(await vm1.auditClient.setHostname("simulador", 5000)).toBe("simulador");

        // 1. Cellar (sotano): defuse bomb
        await vm1.runCmd("cd sotano && rm bomba.txt");

        // 2. Armory (armeria): move loot_1.txt to entrada/ and prepare sword + HP
        await vm1.runCmd("cd armeria && mv loot_1.txt ../.. && export I=espada,amuleto HP=15");

        // 3. Chamber (camara): copy mensaje_pared.txt to entrada/ and defeat statue (verifies sed -i and quoted basename "$PWD")
        await vm1.runCmd("cd camara && cp mensaje_pared.txt ../../..");
        const estatuaOut = await vm1.runCmd("printf 's\\ns\\n' | ./estatua");
        expect(estatuaOut).toContain("pedazos");
        const tesoroChanged = await vm1.runCmd("grep -q diamantes ./tesoro && echo SED_DIAMANTES_OK");
        expect(tesoroChanged).toContain("SED_DIAMANTES_OK");

        // 4. Rift (.grieta): verify armor box with custom $USER, armor export, and robot assembly in .satelite
        await vm1.runCmd(`cd "/home/${expectedUser}/terminales y mazmorras/entrada/.grieta"`);
        const cajaOut = await vm1.runCmd(`printf 's\\n${expectedUser}\\n' | ./caja`);
        expect(cajaOut).toContain("Sientes magia en el aire.");
        // Without exporting armadura into $I, the milestone must still report false
        const statusBeforeArmadura = await vm1.auditClient.getProgress(15000);
        expect(statusBeforeArmadura.milestones.armaduraCreada).toBe(false);
        await vm1.runCmd('export I="armadura,$I"');

        await vm1.runCmd("cd aguja/entresuelo/.ascensor/.satelite");
        const satOut = await vm1.runCmd(
          "cat delta beta alpha gamma | base64 -d > robot && chmod +x robot && sha256sum -c sha256sums",
        );
        expect(satOut).toContain("robot: OK");

        // 5. Library (biblioteca): leave a UTF-8 signature with ñ and accents via cat > + Ctrl+D
        await vm1.runCmd(`cd "/home/${expectedUser}/terminales y mazmorras/entrada/.capilla/patio/aviario/salon/biblioteca"`);
        const sigMark = vm1.getTty0Text().length;
        await vm1.sendTty0('cat > "Esther Colero estuvo aquí"\n');
        await vm1.waitTty0After(sigMark, /estuvo aquí"[^\n]*\n/);
        await vm1.sendTty0("Firmado desde España con ñ y pingüino\n");
        await vm1.waitTty0After(sigMark, /Firmado desde España con ñ y pingüino[^\n]*\n/);
        await vm1.sendTty0("\x04");
        await vm1.waitTty0After(sigMark, /biblioteca[^$]*\$ /);

        // 6. Run a real AUDIT and build Terminales_Y_Mazmorras_Esther_Colero.zip
        const audit = await vm1.auditClient.runAudit(40000);
        expect(audit.loot.loot_1).toEqual({ inEntrada: true, inOrigin: false });
        expect(audit.mural).toEqual({ inEntrada: true, inOrigin: true });
        expect(audit.bombsRemaining).not.toContain("sotano/bomba.txt");
        expect(audit.milestones.estatuaDestruida).toBe(true);
        expect(audit.milestones.armaduraCreada).toBe(true);
        expect(audit.milestones.firmaBiblioteca).toBe(true);
        expect(audit.milestones.firmaLaboratorio).toBe(false);
        expect(audit.milestones.robotEnsamblado).toBe(true);
        expect(audit.visitedRooms).toContain(".grieta");
        expect(audit.signatures.length).toBe(1);
        expect(audit.signatures[0]!.path).toContain("biblioteca/Esther Colero estuvo aquí");
        expect(audit.signatures[0]!.content).toContain("Firmado desde España con ñ y pingüino");

        const built = await buildSaveZip({
          student: { firstName: "Esther", lastName: "Colero", group: "4º ESO A" },
          posixUsername: expectedUser,
          audit,
          sessionStartedAtIso: "2026-11-24T08:00:00.000Z",
          savedAtIso: "2026-11-24T08:45:00.000Z",
          priorTranscript: "",
          currentRawTranscript: vm1.getTty0Text(),
        });
        builtZipBytes = built.zipBytes;
        builtReportText = built.reportText;

        expect(built.filename).toBe("Terminales_Y_Mazmorras_Esther_Colero.zip");
        expect(builtReportText).toContain("TERMINALES Y MAZMORRAS");
        expect(builtReportText).toContain(`Usuario terminal:   ${expectedUser}`);
        expect(builtReportText).toContain("2. ÁRBOL FINAL DE DIRECTORIOS (entrada/)");
        expect(builtReportText).toContain("Esther Colero estuvo aquí");

        const zipFiles = unzipSync(builtZipBytes);
        expect(zipFiles["Terminales_Y_Mazmorras_Esther_Colero.txt"]).toBeDefined();
        expect(
          zipFiles["partida/entrada/.capilla/patio/aviario/salon/biblioteca/Esther Colero estuvo aquí"],
        ).toBeDefined();
      } finally {
        await vm1.dispose();
      }

      // 7. Boot a clean SECOND VM and restore the user + downloaded ZIP archive
      const parsed = await parseSaveZip(builtZipBytes);
      expect(parsed.state.posixUsername).toBe(expectedUser);

      const vm2 = await bootVmFromSnapshot();
      try {
        await vm2.auditClient.setUser(parsed.state.posixUsername!, false, 15000, "simulateur");
        const beforeRestore = vm2.getTty0Text().length;
        await vm2.auditClient.restoreCheckpoint(parsed.restoredTarGzBytes, undefined, 25000);
        await vm2.waitTty0After(beforeRestore, /esther_colero_4esoa@simulateur(?:\x1b\[[0-9;]*m)*:.*biblioteca[^$]*\$ /, 20000);

        const stateCheck = await vm2.runCmd(
          `echo "RESUME:$(whoami)@$(hostname)|$PWD|$I|$HP" && cat "Esther Colero estuvo aquí" && test -x "/home/${expectedUser}/terminales y mazmorras/entrada/.grieta/aguja/entresuelo/.ascensor/.satelite/robot" && echo ROBOT_EXEC_OK`,
        );
        expect(stateCheck).toContain(
          `RESUME:${expectedUser}@simulateur|/home/${expectedUser}/terminales y mazmorras/entrada/.capilla/patio/aviario/salon/biblioteca|armadura,espada,amuleto|15`,
        );
        expect(stateCheck).toContain("Firmado desde España con ñ y pingüino");
        expect(stateCheck).toContain("ROBOT_EXEC_OK");
      } finally {
        await vm2.dispose();
      }
    },
    180000,
  );
});
