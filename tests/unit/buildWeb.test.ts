/**
 * Unit tests for `scripts/build-web.ts` and asset/build invariants.
 *
 * Covers deterministic short-hash generation, cache-busted filename rewriting for simple
 * and compound extensions, `web/index.html` asset reference replacement, fallback asset
 * paths in `APP_CONFIG`, and single-source-of-truth Alpine guest export wiring.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { computeShortHash, rewriteIndexHtml, versionedFilename } from "../../scripts/build-web";
import { APP_CONFIG } from "../../web/src/config";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");

describe("build-web (cache-busting de assets)", () => {
  test("computeShortHash genera 10 hex deterministas sensibles al contenido", () => {
    const h1 = computeShortHash(["hola mundo"]);
    const h2 = computeShortHash(["hola mundo"]);
    const h3 = computeShortHash(["hola mundo!"]);
    expect(h1).toMatch(/^[a-f0-9]{10}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  test("versionedFilename inserta el hash en extensiones simples y compuestas", () => {
    expect(versionedFilename("app.js", "1234567890")).toBe("app.1234567890.js");
    expect(versionedFilename("main.css", "abcdef0123")).toBe("main.abcdef0123.css");
    expect(versionedFilename("initial_state.bin.gz", "deadbeef00", ".bin.gz")).toBe(
      "initial_state.deadbeef00.bin.gz",
    );
    expect(() => versionedFilename("archivo.txt", "1234567890", ".bin.gz")).toThrow();
  });

  test("rewriteIndexHtml sustituye todas las referencias de web/index.html y falla si falta una", () => {
    const rawHtml = readFileSync(join(PROJECT_ROOT, "web/index.html"), "utf8");
    const rewritten = rewriteIndexHtml(rawHtml, [
      ["./assets/xterm.css", "./assets/xterm.1111111111.css"],
      ["./assets/main.css", "./assets/main.2222222222.css"],
      ["./assets/v86/libv86.js", "./assets/v86-3333333333/libv86.js"],
      ["./assets/app.js", "./assets/app.4444444444.js"],
    ]);

    expect(rewritten).toContain("./assets/xterm.1111111111.css");
    expect(rewritten).toContain("./assets/main.2222222222.css");
    expect(rewritten).toContain("./assets/v86-3333333333/libv86.js");
    expect(rewritten).toContain("./assets/app.4444444444.js");
    expect(rewritten).not.toContain('"./assets/app.js"');

    expect(() => rewriteIndexHtml(rawHtml, [["./assets/inexistente.js", "./assets/x.js"]])).toThrow();
  });

  test("APP_CONFIG.assets mantiene rutas de respaldo válidas fuera del bundle", () => {
    expect(APP_CONFIG.assets.headerLogo).toContain("logo-terminales-mazmorras");
    expect(APP_CONFIG.assets.v86Wasm).toEndWith("v86.wasm");
    expect(APP_CONFIG.assets.initialStateGz).toEndWith(".bin.gz");
  });

  test("build de Alpine tiene única fuente de verdad (Dockerfile guest-export sin Dockerfile.guest)", () => {
    const rootDockerfile = join(PROJECT_ROOT, "Dockerfile");
    const buildGuestSh = join(PROJECT_ROOT, "alpine/build-guest.sh");
    if (!existsSync(rootDockerfile) || !existsSync(buildGuestSh)) {
      return;
    }
    expect(existsSync(join(PROJECT_ROOT, "alpine/Dockerfile.guest"))).toBe(false);
    expect(readFileSync(rootDockerfile, "utf8")).toContain("AS guest-export");
    const scriptText = readFileSync(buildGuestSh, "utf8");
    expect(scriptText).toContain("--target guest-export");
    expect(scriptText).toContain("Dockerfile");
  });
});
