/**
 * Unit tests for `PacedSerialSender` in `web/src/vm/v86Bridge.ts`.
 *
 * Verifies immediate delivery for single-chunk payloads, ordered chunked pacing for
 * larger payloads, cancellation of pending chunks via `clear()`, and no-op handling
 * for empty buffers.
 */

import { describe, expect, test } from "bun:test";
import { PacedSerialSender } from "../../web/src/vm/v86Bridge";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("PacedSerialSender", () => {
  test("envía de inmediato si cabe en un bloque", () => {
    const sent: Uint8Array[] = [];
    const s = new PacedSerialSender(8, 5, (c) => sent.push(c));
    s.enqueue(new Uint8Array([1, 2, 3]));
    expect(sent.length).toBe(1);
  });

  test("fragmenta en bloques y conserva orden y contenido", async () => {
    const sent: Uint8Array[] = [];
    const s = new PacedSerialSender(4, 2, (c) => sent.push(c));
    const data = Uint8Array.from({ length: 10 }, (_, i) => i);
    s.enqueue(data);
    await sleep(60);
    expect(sent.every((c) => c.byteLength <= 4)).toBe(true);
    expect(sent.length).toBe(3);
    expect(Array.from(sent.flatMap((c) => Array.from(c)))).toEqual(Array.from(data));
  });

  test("clear descarta lo pendiente", async () => {
    const sent: Uint8Array[] = [];
    const s = new PacedSerialSender(2, 20, (c) => sent.push(c));
    s.enqueue(new Uint8Array(10));
    s.clear();
    await sleep(60);
    expect(sent.length).toBe(1);
  });

  test("ignora entradas vacías", () => {
    const sent: Uint8Array[] = [];
    new PacedSerialSender(2, 1, (c) => sent.push(c)).enqueue(new Uint8Array(0));
    expect(sent.length).toBe(0);
  });
});
