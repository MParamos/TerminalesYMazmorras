/**
 * Unit tests for `web/src/domain/ansiCleaner.ts`.
 *
 * Covers stripping CSI/OSC ANSI escape sequences while preserving UTF-8 characters,
 * resolving backspace (`\x08`) and carriage-return (`\r`) overwrites, and normalizing
 * trailing whitespace and consecutive blank lines.
 */

import { describe, expect, test } from "bun:test";
import { cleanAnsiTranscript } from "../../web/src/domain/ansiCleaner";

describe("ansiCleaner", () => {
  test("elimina códigos de color CSI y secuencias OSC conservando ñ y tildes", () => {
    const raw =
      "\x1b]0;aventurero@mazmorra\x07\x1b[1;32maventurero\x1b[0m:\x1b[1;34m~/bashcrawl/entrada\x1b[0m$ cat pergamino\r\n" +
      "\x1b[33m¡España, pingüino y acción!\x1b[0m\r\n";

    const clean = cleanAnsiTranscript(raw);
    expect(clean).toBe(
      "aventurero:~/bashcrawl/entrada$ cat pergamino\n¡España, pingüino y acción!",
    );
  });

  test("resuelve backspaces (\\x08) correctamente sobre caracteres UTF-8", () => {
    const raw = "cat > \"Esther Colero estubo\x08\x08vo aquí\"\n";
    expect(cleanAnsiTranscript(raw)).toBe('cat > "Esther Colero estuvo aquí"');
  });

  test("resuelve sobrescrituras con retorno de carro \\r", () => {
    const raw = "Cargando 10%\rCargando 100%\nListo\n";
    expect(cleanAnsiTranscript(raw)).toBe("Cargando 100%\nListo");
  });

  test("colapsa líneas vacías excesivas y limpia espacios al final", () => {
    const raw = "Linea 1   \n\n\n\nLinea 2\t  \n";
    expect(cleanAnsiTranscript(raw)).toBe("Linea 1\n\nLinea 2");
  });
});
