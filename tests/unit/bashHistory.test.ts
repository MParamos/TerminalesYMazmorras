/**
 * Unit tests for `web/src/domain/bashHistory.ts`.
 *
 * Verifies filtering of empty lines and `HISTTIMEFORMAT` epoch timestamp markers
 * while preserving user commands and regular `#` comments from `.bash_history`.
 */

import { describe, expect, test } from "bun:test";
import { parseBashHistoryCommands } from "../../web/src/domain/bashHistory";

describe("bashHistory", () => {
  test("filtra líneas vacías y marcas de tiempo de HISTTIMEFORMAT al leer .bash_history", () => {
    const cmds = parseBashHistoryCommands("#1795470900\r\ncat pergamino\n\n#1795470910\nls -F\n# comentario corto\n");
    expect(cmds).toEqual(["cat pergamino", "ls -F", "# comentario corto"]);
  });

  test("devuelve lista vacía si no hay comandos", () => {
    expect(parseBashHistoryCommands("")).toEqual([]);
    expect(parseBashHistoryCommands("\n  \r\n#1795470900\n")).toEqual([]);
  });
});
