/**
 * @file Static production web bundler with content-hashed cache busting.
 *
 * Pipeline stages:
 * 1. Copy and fingerprint static assets (logo SVG, CSS, xterm.css, VM state
 *    snapshot, and the v86 runtime directory) using 10-character SHA-256 hashes.
 * 2. Compile both browser ESM bundles (`web/src/main.ts` and
 *    `web/src/corrector/correctorApp.ts`) with Bun, injecting `__BUILD_ASSETS__`.
 * 3. Rewrite asset references in `index.html`, `corrector.html`, and
 *    `corrector/index.html`, and copy license/Alpine package manifests to `dist/`.
 */

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dir, "..");
const WEB_DIR = join(PROJECT_ROOT, "web");
const DIST_DIR = join(PROJECT_ROOT, "dist");

/** Number of hex characters kept from SHA-256 digests for cache-busted filenames. */
const HASH_LENGTH = 10;
/** v86 emulator and BIOS files copied together under a single content-hashed directory. */
const V86_RUNTIME_FILES = ["libv86.js", "v86.wasm", "v86-fallback.wasm", "seabios.bin", "vgabios.bin"] as const;

/**
 * Computes a truncated lowercase hex SHA-256 digest over one or more byte/string chunks.
 */
export function computeShortHash(chunks: ReadonlyArray<Uint8Array | string>): string {
  const hash = createHash("sha256");
  for (const chunk of chunks) {
    hash.update(chunk);
  }
  return hash.digest("hex").slice(0, HASH_LENGTH);
}

/**
 * Inserts a content hash before the file extension (or before `forcedExt` for
 * compound extensions such as `.bin.gz`).
 */
export function versionedFilename(filename: string, hash: string, forcedExt?: string): string {
  if (forcedExt) {
    if (!filename.endsWith(forcedExt)) {
      throw new Error(`El archivo "${filename}" no termina con la extensión esperada "${forcedExt}".`);
    }
    const stem = filename.slice(0, -forcedExt.length);
    return `${stem}.${hash}${forcedExt}`;
  }
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx <= 0) {
    return `${filename}.${hash}`;
  }
  return `${filename.slice(0, dotIdx)}.${hash}${filename.slice(dotIdx)}`;
}

/**
 * Applies exact string replacements to an HTML template to inject hashed asset
 * paths, throwing if any expected placeholder reference is missing.
 */
export function rewriteIndexHtml(
  html: string,
  replacements: ReadonlyArray<readonly [from: string, to: string]>,
): string {
  let out = html;
  for (const [from, to] of replacements) {
    if (!out.includes(from)) {
      throw new Error(`No se encontró la referencia "${from}" en index.html para aplicar cache-busting.`);
    }
    out = out.replaceAll(from, to);
  }
  return out;
}

/** Reads `srcPath`, writes a SHA-256-versioned copy to `destDir`, and returns its filename. */
function writeHashedFile(srcPath: string, destDir: string, filename: string, forcedExt?: string): string {
  const bytes = readFileSync(srcPath);
  const hash = computeShortHash([bytes]);
  const outName = versionedFilename(filename, hash, forcedExt);
  writeFileSync(join(destDir, outName), bytes);
  return outName;
}

/** Locates `@xterm/xterm/css/xterm.css` across workspace and root `node_modules`. */
function resolveXtermCssPath(): string {
  const candidates = [
    join(WEB_DIR, "node_modules/@xterm/xterm/css/xterm.css"),
    join(PROJECT_ROOT, "node_modules/@xterm/xterm/css/xterm.css"),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new Error("No se encontró @xterm/xterm/css/xterm.css. Ejecuta `bun install`.");
  }
  return found;
}

/**
 * Executes the full static web build into `dist/`, producing cache-busted assets,
 * browser bundles, rewritten HTML entrypoints, and license files.
 */
export async function buildWeb(): Promise<void> {
  rmSync(DIST_DIR, { recursive: true, force: true });
  const distAssetsDir = join(DIST_DIR, "assets");
  const distVmDir = join(distAssetsDir, "vm");
  mkdirSync(distAssetsDir, { recursive: true });
  mkdirSync(distVmDir, { recursive: true });

  console.log("[1/3] Versionando assets estáticos, v86 y State Snapshot...");
  const headerLogoFile = writeHashedFile(
    join(WEB_DIR, "assets/logo-terminales-mazmorras.svg"),
    distAssetsDir,
    "logo-terminales-mazmorras.svg",
  );
  const mainCssFile = writeHashedFile(join(WEB_DIR, "styles/main.css"), distAssetsDir, "main.css");
  const correctorCssFile = writeHashedFile(join(WEB_DIR, "styles/corrector.css"), distAssetsDir, "corrector.css");
  const xtermCssFile = writeHashedFile(resolveXtermCssPath(), distAssetsDir, "xterm.css");

  const snapshotSrc = join(WEB_DIR, "assets/vm/initial_state.bin.gz");
  if (!existsSync(snapshotSrc)) {
    throw new Error(`Falta snapshot requerido: ${snapshotSrc} (ejecuta bun run scripts/generate-snapshot.ts)`);
  }
  const snapshotFile = writeHashedFile(snapshotSrc, distVmDir, "initial_state.bin.gz", ".bin.gz");

  const v86Buffers = V86_RUNTIME_FILES.map((file) => {
    const src = join(WEB_DIR, "assets/v86", file);
    if (!existsSync(src)) {
      throw new Error(`Falta artefacto v86 requerido: ${src} (ejecuta bun run scripts/fetch-v86.ts)`);
    }
    return { file, bytes: readFileSync(src) };
  });
  const v86DirName = `v86-${computeShortHash(v86Buffers.map((entry) => entry.bytes))}`;
  const distV86Dir = join(distAssetsDir, v86DirName);
  mkdirSync(distV86Dir, { recursive: true });
  for (const entry of v86Buffers) {
    writeFileSync(join(distV86Dir, entry.file), entry.bytes);
  }

  const assetManifest = {
    headerLogo: `./assets/${headerLogoFile}`,
    v86Wasm: `./assets/${v86DirName}/v86.wasm`,
    seabios: `./assets/${v86DirName}/seabios.bin`,
    vgabios: `./assets/${v86DirName}/vgabios.bin`,
    initialStateGz: `./assets/vm/${snapshotFile}`,
  };

  console.log("[2/3] Compilando bundles TypeScript con Bun...");
  const result = await Bun.build({
    entrypoints: [join(WEB_DIR, "src/main.ts")],
    target: "browser",
    format: "esm",
    minify: true,
    sourcemap: "none",
    define: {
      __BUILD_ASSETS__: JSON.stringify(assetManifest),
    },
  });

  if (!result.success || result.outputs.length === 0) {
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error("Fallo compilando el bundle web con Bun.");
  }

  const appJsBytes = new Uint8Array(await result.outputs[0]!.arrayBuffer());
  const appJsFile = versionedFilename("app.js", computeShortHash([appJsBytes]));
  writeFileSync(join(distAssetsDir, appJsFile), appJsBytes);

  const correctorResult = await Bun.build({
    entrypoints: [join(WEB_DIR, "src/corrector/correctorApp.ts")],
    target: "browser",
    format: "esm",
    minify: true,
    sourcemap: "none",
  });

  if (!correctorResult.success || correctorResult.outputs.length === 0) {
    for (const log of correctorResult.logs) {
      console.error(log);
    }
    throw new Error("Fallo compilando el bundle del corrector con Bun.");
  }

  const correctorJsBytes = new Uint8Array(await correctorResult.outputs[0]!.arrayBuffer());
  const correctorJsFile = versionedFilename("corrector.js", computeShortHash([correctorJsBytes]));
  writeFileSync(join(distAssetsDir, correctorJsFile), correctorJsBytes);

  console.log("[3/3] Generando index.html, corrector y documentación de licencias...");
  const rawHtml = readFileSync(join(WEB_DIR, "index.html"), "utf8");
  const versionedHtml = rewriteIndexHtml(rawHtml, [
    ["./assets/xterm.css", `./assets/${xtermCssFile}`],
    ["./assets/main.css", `./assets/${mainCssFile}`],
    ["./assets/v86/libv86.js", `./assets/${v86DirName}/libv86.js`],
    ["./assets/app.js", `./assets/${appJsFile}`],
  ]);
  writeFileSync(join(DIST_DIR, "index.html"), versionedHtml);

  // Emit both `/corrector.html` (root-relative `./assets/`) and `/corrector/index.html`
  // (parent-relative `../assets/` and `href="../"`) so Nginx can serve `/corrector` and `/corrector/` cleanly.
  const rawCorrectorHtml = readFileSync(join(WEB_DIR, "corrector.html"), "utf8");
  const correctorRootHtml = rewriteIndexHtml(rawCorrectorHtml, [
    ["./assets/main.css", `./assets/${mainCssFile}`],
    ["./assets/corrector.css", `./assets/${correctorCssFile}`],
    ["./assets/corrector.js", `./assets/${correctorJsFile}`],
    ["./assets/logo-terminales-mazmorras.svg", `./assets/${headerLogoFile}`],
  ]);
  writeFileSync(join(DIST_DIR, "corrector.html"), correctorRootHtml);

  const distCorrectorDir = join(DIST_DIR, "corrector");
  mkdirSync(distCorrectorDir, { recursive: true });
  const correctorSubdirHtml = rewriteIndexHtml(rawCorrectorHtml, [
    ["./assets/main.css", `../assets/${mainCssFile}`],
    ["./assets/corrector.css", `../assets/${correctorCssFile}`],
    ["./assets/corrector.js", `../assets/${correctorJsFile}`],
    ["./assets/logo-terminales-mazmorras.svg", `../assets/${headerLogoFile}`],
    ['href="./"', 'href="../"'],
  ]);
  writeFileSync(join(distCorrectorDir, "index.html"), correctorSubdirHtml);

  cpSync(join(PROJECT_ROOT, "THIRD_PARTY_LICENSES.md"), join(DIST_DIR, "THIRD_PARTY_LICENSES.md"));
  cpSync(join(PROJECT_ROOT, "LICENSE"), join(DIST_DIR, "LICENSE"));

  const alpinePackages = join(PROJECT_ROOT, "alpine/build/ALPINE_PACKAGES.txt");
  if (existsSync(alpinePackages)) {
    cpSync(alpinePackages, join(DIST_DIR, "ALPINE_PACKAGES.txt"));
  }

  console.log(
    `Build estático con cache-busting completado en ${DIST_DIR} (app=${appJsFile}, corrector=${correctorJsFile}, css=${mainCssFile}, vm=${snapshotFile})`,
  );
}

if (import.meta.main) {
  buildWeb().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
