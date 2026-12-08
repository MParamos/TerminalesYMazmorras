/**
 * Unit tests for the static GitHub Pages documentation under `docs/`.
 *
 * Verifies English default redirect in `docs/index.html`, 1-to-1 file parity
 * across `docs/en/`, `docs/es/`, and `docs/fr/`, presence of the ES/EN/FR
 * flag-button language switcher on every page, zero broken local links/assets,
 * and presence of the root `LICENSE` file.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const PROJECT_ROOT = join(import.meta.dir, "../..");
const DOCS_ROOT = join(PROJECT_ROOT, "docs");
const DOC_LANGS = ["en", "es", "fr"] as const;

describe("GitHub Pages documentation (docs/)", () => {
  test("docs/index.html redirects by default to English and .nojekyll + LICENSE exist", () => {
    expect(existsSync(join(DOCS_ROOT, ".nojekyll"))).toBe(true);
    expect(existsSync(join(PROJECT_ROOT, "LICENSE"))).toBe(true);
    expect(readFileSync(join(PROJECT_ROOT, "LICENSE"), "utf8")).toContain("GNU GENERAL PUBLIC LICENSE");

    const rootIndex = readFileSync(join(DOCS_ROOT, "index.html"), "utf8");
    expect(rootIndex).toContain('url=en/index.html');
    expect(rootIndex).toContain('href="en/index.html"');
    expect(rootIndex).toContain('href="es/index.html"');
    expect(rootIndex).toContain('href="fr/index.html"');
  });

  test("en/, es/, and fr/ have exact 1-to-1 page parity and include required sections", () => {
    const pagesByLang = DOC_LANGS.map((lang) =>
      readdirSync(join(DOCS_ROOT, lang))
        .filter((file) => file.endsWith(".html"))
        .sort(),
    );

    expect(pagesByLang[0]).toEqual(pagesByLang[1]);
    expect(pagesByLang[1]).toEqual(pagesByLang[2]);

    const expectedPages = [
      "about.html",
      "architecture.html",
      "contact.html",
      "corrector-guide.html",
      "deployment.html",
      "index.html",
      "legal.html",
      "student-guide.html",
      "troubleshooting.html",
    ];
    expect(pagesByLang[0]).toEqual(expectedPages);
  });

  test("every documentation page has zero broken local links/assets and embeds ES/EN/FR flag switcher", () => {
    const htmlFiles = [
      join(DOCS_ROOT, "index.html"),
      ...DOC_LANGS.flatMap((lang) =>
        readdirSync(join(DOCS_ROOT, lang))
          .filter((file) => file.endsWith(".html"))
          .map((file) => join(DOCS_ROOT, lang, file)),
      ),
    ];

    for (const file of htmlFiles) {
      const html = readFileSync(file, "utf8");
      for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const target = match[1]!;
        if (
          target.startsWith("http://") ||
          target.startsWith("https://") ||
          target.startsWith("mailto:") ||
          target.startsWith("#")
        ) {
          continue;
        }
        const resolved = resolve(dirname(file), target);
        expect(existsSync(resolved)).toBe(true);
      }

      if (file !== join(DOCS_ROOT, "index.html")) {
        expect(html).toContain("flag-es");
        expect(html).toContain("flag-en");
        expect(html).toContain("flag-fr");
      }
    }
  });
});
