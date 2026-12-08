/**
 * Unit tests for `web/src/audit/auditClient.ts` (`ttyS1` host-guest serial protocol).
 *
 * Verifies byte-by-byte frame assembly and Base64 UTF-8 decoding for `AUDIT` and `STATUS`,
 * chunked 2048-byte `RESTORE` transfers with progress callbacks and commit handshakes,
 * `SET_USER`/`SET_HOST` command formatting and error handling, and explicit timeouts.
 */

import { describe, expect, test } from "bun:test";
import { AuditClient, encodeBytesToBase64, type SerialChannel } from "../../web/src/audit/auditClient";

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

function createMockSerialChannel(onHostLine: (line: string, emitBytes: (text: string) => void) => void): SerialChannel {
  const listeners = new Set<(b: number) => void>();
  let rx = "";

  const emitBytes = (text: string) => {
    const bytes = enc.encode(text);
    // Emit byte-by-byte to simulate real 16550 UART fragmentation
    for (const byte of bytes) {
      for (const fn of listeners) fn(byte);
    }
  };

  return {
    sendBytes(bytes) {
      rx += dec.decode(bytes);
      let nl = rx.indexOf("\n");
      while (nl !== -1) {
        const line = rx.slice(0, nl);
        rx = rx.slice(nl + 1);
        onHostLine(line, emitBytes);
        nl = rx.indexOf("\n");
      }
    },
    onOutputByte(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

describe("AuditClient (protocolo ttyS1)", () => {
  test("ensambla tramas AUDIT byte a byte y decodifica UTF-8 Base64", async () => {
    const channel = createMockSerialChannel((line, emit) => {
      if (line === "AUDIT") {
        const payload = {
          loot: {
            loot_1: { inEntrada: true, inOrigin: false },
            loot_2: { inEntrada: false, inOrigin: true },
            loot_3: { inEntrada: false, inOrigin: true },
            loot_4: { inEntrada: false, inOrigin: true },
          },
          mural: { inEntrada: false, inOrigin: true },
          bombsRemainingBase64: [encodeBytesToBase64(enc.encode("sotano/bomba.txt"))],
          signatures: [
            {
              pathBase64: encodeBytesToBase64(enc.encode("biblioteca/Esther Colero estuvo aquí")),
              contentBase64: encodeBytesToBase64(enc.encode("¡Hola España!")),
            },
          ],
          milestones: {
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
          },
          treeBase64: encodeBytesToBase64(enc.encode("entrada/\n")),
          historyBase64: encodeBytesToBase64(enc.encode("#1700000001\nls -la\n")),
          sessionEnvBase64: encodeBytesToBase64(enc.encode("SAVED_PWD=/home/aventurero/bashcrawl/entrada\n")),
          checkpointTarGzBase64: encodeBytesToBase64(new Uint8Array([1, 2, 3])),
        };
        emit(`<<<BASHCRAWL_AUDIT_START>>>\n${JSON.stringify(payload)}\n<<<BASHCRAWL_AUDIT_END>>>\n`);
      }
    });

    const client = new AuditClient(channel);
    const report = await client.runAudit(2000);

    expect(report.bombsRemaining).toEqual(["sotano/bomba.txt"]);
    expect(report.signatures).toEqual([
      { path: "biblioteca/Esther Colero estuvo aquí", content: "¡Hola España!" },
    ]);
    expect(report.historyCommands).toEqual(["ls -la"]);
    expect(Array.from(report.checkpointTarGzBytes)).toEqual([1, 2, 3]);
    client.dispose();
  });

  test("consulta STATUS con getProgress() y decodifica hitos ligeros y rutas Base64 con caracteres de control", async () => {
    const weirdDir = 'sala\t\x1b"con\\control';
    const channel = createMockSerialChannel((line, emit) => {
      if (line === "STATUS") {
        const payload = {
          currentRoomBase64: encodeBytesToBase64(enc.encode(weirdDir)),
          visitedRoomsBase64: [
            encodeBytesToBase64(enc.encode("")),
            encodeBytesToBase64(enc.encode(weirdDir)),
          ],
          loot: {
            loot_1: { inEntrada: true, inOrigin: false },
            loot_2: { inEntrada: false, inOrigin: true },
            loot_3: { inEntrada: false, inOrigin: true },
            loot_4: { inEntrada: false, inOrigin: true },
          },
          mural: { inEntrada: true, inOrigin: true },
          bombsRemainingBase64: [],
          signatures: [
            {
              pathBase64: encodeBytesToBase64(enc.encode("sotano/Zoila Guerra estuvo aquí")),
              contentBase64: encodeBytesToBase64(enc.encode("¡Listo!")),
            },
          ],
          milestones: {
            capillaVisible: true,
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
            robotMataAlumno: true,
          },
        };
        emit(`<<<BASHCRAWL_STATUS_START>>>\n${JSON.stringify(payload)}\n<<<BASHCRAWL_STATUS_END>>>\n`);
      }
    });

    const client = new AuditClient(channel);
    const progress = await client.getProgress(2000);

    expect(progress.currentRoom).toBe(weirdDir);
    expect(progress.visitedRooms).toEqual(["", weirdDir]);
    expect(progress.loot.loot_1).toEqual({ inEntrada: true, inOrigin: false });
    expect(progress.bombsRemaining).toEqual([]);
    expect(progress.signatures[0]?.path).toBe("sotano/Zoila Guerra estuvo aquí");
    expect(progress.milestones.robotMataAlumno).toBe(true);
    client.dispose();
  });

  test("envía chunks RESTORE de 2048 bytes esperando OK <seq> y valida commit", async () => {
    const receivedChunks: number[] = [];
    let committed = false;

    const channel = createMockSerialChannel((line, emit) => {
      if (line.startsWith("RESTORE_BEGIN ")) {
        emit("RESTORE_READY\n");
      } else if (line.startsWith("RESTORE_CHUNK ")) {
        const seq = Number(line.split(" ")[1]);
        receivedChunks.push(seq);
        emit(`OK ${seq}\n`);
      } else if (line === "RESTORE_COMMIT") {
        committed = true;
        emit("RESTORE_OK\n");
      }
    });

    const client = new AuditClient(channel);
    const sample = new Uint8Array(5000).fill(0x41);
    const progressValues: number[] = [];
    await client.restoreCheckpoint(sample, (pct) => progressValues.push(pct), 2000);

    expect(receivedChunks).toEqual([0, 1, 2, 3]);
    expect(committed).toBe(true);
    expect(progressValues.at(-1)).toBe(100);
    client.dispose();
  });

  test("envía SET_USER con modo respawn/norespawn + hostname opcional y SET_HOST con manejo de errores", async () => {
    const sentLines: string[] = [];
    const channel = createMockSerialChannel((line, emit) => {
      sentLines.push(line);
      if (line === "SET_USER aitor_tilla_4esob respawn simulador") {
        emit("SET_USER_OK aitor_tilla_4esob\n");
      } else if (line === "SET_USER helen_chufe_4esoa respawn simulador easy") {
        emit("SET_USER_OK helen_chufe_4esoa\n");
      } else if (line === "SET_USER esther_colero_4esoa norespawn") {
        emit("SET_USER_OK esther_colero_4esoa\n");
      } else if (line.startsWith("SET_USER ")) {
        emit("SET_USER_ERR user_exists\n");
      } else if (line === "SET_HOST simulator") {
        emit("SET_HOST_OK simulator\n");
      } else if (line.startsWith("SET_HOST ")) {
        emit("SET_HOST_ERR invalid_hostname\n");
      }
    });

    const client = new AuditClient(channel);
    expect(await client.setUser("aitor_tilla_4esob", true, 1000, "simulador")).toBe("aitor_tilla_4esob");
    expect(await client.setUser("helen_chufe_4esoa", true, 1000, "simulador", "easy")).toBe("helen_chufe_4esoa");
    expect(await client.setUser("esther_colero_4esoa", false, 1000)).toBe("esther_colero_4esoa");
    await expect(client.setUser("root", true, 1000)).rejects.toThrow(/SET_USER_ERR/);
    expect(await client.setHostname("simulator", 1000)).toBe("simulator");
    await expect(client.setHostname("BAD HOST!", 1000)).rejects.toThrow(/SET_HOST_ERR/);
    expect(sentLines).toEqual([
      "SET_USER aitor_tilla_4esob respawn simulador",
      "SET_USER helen_chufe_4esoa respawn simulador easy",
      "SET_USER esther_colero_4esoa norespawn",
      "SET_USER root respawn",
      "SET_HOST simulator",
      "SET_HOST BAD HOST!",
    ]);
    client.dispose();
  });

  test("lanza timeout explícito cuando ttyS1 no responde", async () => {
    const silentChannel = createMockSerialChannel(() => {});
    const client = new AuditClient(silentChannel);
    await expect(client.ping(80)).rejects.toThrow(/Timeout/);
    client.dispose();
  });
});
