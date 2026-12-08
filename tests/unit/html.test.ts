/**
 * Unit tests for `web/src/ui/html.ts`.
 *
 * Verifies HTML entity escaping for `&`, `<`, `>`, `"`, and `'` to prevent XSS
 * while leaving benign Unicode text untouched.
 */

import { describe, expect, test } from "bun:test";
import { escapeHtml } from "../../web/src/ui/html";

describe("escapeHtml (ui/html.ts)", () => {
  test("escapa &, <, >, comilla doble y comilla simple de forma segura", () => {
    expect(escapeHtml(`& < > " '`)).toBe("&amp; &lt; &gt; &quot; &#39;");
    expect(escapeHtml(`<img src='x' onerror="alert('XSS')">&`)).toBe(
      "&lt;img src=&#39;x&#39; onerror=&quot;alert(&#39;XSS&#39;)&quot;&gt;&amp;",
    );
    expect(escapeHtml("Susana Torio — 4º ESO")).toBe("Susana Torio — 4º ESO");
    expect(escapeHtml("")).toBe("");
  });
});
