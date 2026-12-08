/**
 * Unit tests for `web/src/ui/helpModal.ts` command coverage and translations.
 *
 * Ensures every shell command required to complete the dungeon is documented in the
 * quick-help modal across ES, EN, and FR, and that all `data-i18n-html` help entries
 * have non-empty translations in every supported language.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { TRANSLATIONS } from "../../web/src/i18n/translations";

const ROOT = resolve(import.meta.dir, "../..");
const helpSource = readFileSync(join(ROOT, "web/src/ui/helpModal.ts"), "utf8");

describe("Ayuda rápida: cubre los comandos que exige el juego", () => {
  const REQUIRED_BY_LANG = {
    es: ["cp ", "mv ", "rm ", "rmdir", "mkdir", "ln -s", "export I=", "echo $HP", "find . -name", "alias ls", "base64 -d", "sha256sum -c", "chmod +x", "cat &gt;", "cat a b c &gt; todo"],
    en: ["cp ", "mv ", "rm ", "rmdir", "mkdir", "ln -s", "export I=", "echo $HP", "find . -name", "alias ls", "base64 -d", "sha256sum -c", "chmod +x", "cat &gt;", "cat a b c &gt; all"],
    fr: ["cp ", "mv ", "rm ", "rmdir", "mkdir", "ln -s", "export I=", "echo $HP", "find . -name", "alias ls", "base64 -d", "sha256sum -c", "chmod +x", "cat &gt;", "cat a b c &gt; tout"],
  } as const;

  for (const lang of ["es", "en", "fr"] as const) {
    const combinedCorpus = `${helpSource}\n${Object.values(TRANSLATIONS[lang]).join("\n")}`;
    test.each([...REQUIRED_BY_LANG[lang]])(`el modal documenta \`%s\` en ${lang}`, (cmd) => {
      expect(combinedCorpus).toContain(cmd);
    });
  }

  test("cada entrada nueva del modal tiene traducción en es, en y fr", () => {
    const keys = [...helpSource.matchAll(/data-i18n-html="(help_[a-z0-9_]+(?:_desc|_dt)_html)"/g)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThanOrEqual(25);
    for (const lang of ["es", "en", "fr"] as const) {
      const dict = TRANSLATIONS[lang] as Record<string, string>;
      for (const key of keys) expect(dict[key]?.trim().length ?? 0, `${lang}.${key}`).toBeGreaterThan(0);
    }
  });
});
