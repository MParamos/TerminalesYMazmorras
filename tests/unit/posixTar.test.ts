/**
 * Unit tests for `web/src/domain/posixTar.ts`.
 *
 * Verifies round-trip POSIX ustar serialization and parsing for regular files, hidden
 * dotfiles, executable permissions (`0755`), UTF-8 paths and contents, symlinks, and
 * 512-byte block alignment.
 */

import { describe, expect, test } from "bun:test";
import { buildPosixTar, parsePosixTar, type TarEntry } from "../../web/src/domain/posixTar";

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

describe("posixTar", () => {
  test("preserva archivos regulares, permisos +x (0755), ocultos, UTF-8 y enlaces simbólicos", () => {
    const entries: TarEntry[] = [
      { name: "bashcrawl/entrada", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "bashcrawl/entrada/.nota", type: "file", mode: 0o644, content: enc.encode("Nota oculta") },
      {
        name: "bashcrawl/entrada/sotano/tesoro",
        type: "file",
        mode: 0o755,
        content: enc.encode("#!/bin/bash\necho tesoro\n"),
      },
      {
        name: "bashcrawl/entrada/sotano/armeria/camara/portal",
        type: "symlink",
        mode: 0o777,
        content: new Uint8Array(0),
        linkTarget: "../../../capilla/patio/aviario/salon",
      },
      {
        name: "bashcrawl/entrada/.capilla/patio/aviario/salon/biblioteca/Zacaría Flores estuvo aquí",
        type: "file",
        mode: 0o644,
        content: enc.encode("¡Firma con ñ y tildes!"),
      },
    ];

    const tarBytes = buildPosixTar(entries);
    expect(tarBytes.byteLength % 512).toBe(0);

    const parsed = parsePosixTar(tarBytes);
    expect(parsed.length).toBe(entries.length);

    const tesoro = parsed.find((e) => e.name.endsWith("tesoro"))!;
    expect(tesoro.type).toBe("file");
    expect(tesoro.mode).toBe(0o755);
    expect(dec.decode(tesoro.content)).toContain("echo tesoro");

    const portal = parsed.find((e) => e.name.endsWith("portal"))!;
    expect(portal.type).toBe("symlink");
    expect(portal.linkTarget).toBe("../../../capilla/patio/aviario/salon");

    const firma = parsed.find((e) => e.name.includes("Zacaría Flores estuvo aquí"))!;
    expect(firma.type).toBe("file");
    expect(dec.decode(firma.content)).toBe("¡Firma con ñ y tildes!");
  });
});
