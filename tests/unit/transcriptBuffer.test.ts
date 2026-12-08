/**
 * Unit tests for `web/src/terminal/transcriptBuffer.ts`.
 *
 * Verifies raw terminal output accumulation, immediate and reactive ANSI-cleaned
 * regex matching scoped to a starting offset, timeout expiry, and state clearing on `reset()`.
 */

import { describe, expect, test } from "bun:test";
import { TranscriptBuffer } from "../../web/src/terminal/transcriptBuffer";

describe("TranscriptBuffer", () => {
  test("acumula texto crudo, reporta longitud y resuelve coincidencias ANSI-limpias ya presentes", async () => {
    const buf = new TranscriptBuffer();
    buf.append("\x1b[1;32maventurero\x1b[0m:\x1b[1;34m~/bashcrawl/entrada\x1b[0m$ ");

    expect(buf.getLength()).toBeGreaterThan(0);
    const matched = await buf.waitForCleanMatchAfter(0, /aventurero:[^\n]*\$$/, 500);
    expect(matched).toBe(true);
  });

  test("espera de forma reactiva solo a la salida posterior al offset indicado", async () => {
    const buf = new TranscriptBuffer();
    buf.append("\x1b[1;32maventurero\x1b[0m:\x1b[1;34m~/bashcrawl/entrada\x1b[0m$ ");
    const offset = buf.getLength();

    const waitPromise = buf.waitForCleanMatchAfter(offset, /aventurero:[^\n]*sotano\$$/, 2000);

    setTimeout(() => {
      buf.append("Bienvenido a Terminales y Mazmorras\r\n");
    }, 10);
    setTimeout(() => {
      buf.append("\x1b[1;32maventurero\x1b[0m:\x1b[1;34m~/bashcrawl/entrada/sotano\x1b[0m$ ");
    }, 30);

    expect(await waitPromise).toBe(true);
  });

  test("devuelve false al agotar timeout y limpia estado en reset", async () => {
    const buf = new TranscriptBuffer();
    buf.append("sin prompt todavia");
    expect(await buf.waitForCleanMatchAfter(0, /aventurero:[^\n]*\$$/, 50)).toBe(false);

    buf.reset();
    expect(buf.getLength()).toBe(0);
    expect(buf.getRaw()).toBe("");
    buf.dispose();
  });
});
