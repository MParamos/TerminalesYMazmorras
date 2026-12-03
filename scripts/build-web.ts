import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dir, "..");
const WEB_DIR = join(PROJECT_ROOT, "web");
const DIST_DIR = join(PROJECT_ROOT, "dist");

async function buildWeb(): Promise<void> {
  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(join(DIST_DIR, "assets/v86"), { recursive: true });
  mkdirSync(join(DIST_DIR, "assets/vm"), { recursive: true });

  console.log("[1/3] Compilando bundle TypeScript con Bun...");
  const result = await Bun.build({
    entrypoints: [join(WEB_DIR, "src/main.ts")],
    outdir: join(DIST_DIR, "assets"),
    naming: "app.js",
    target: "browser",
    format: "esm",
    minify: true,
    sourcemap: "none",
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error("Fallo compilando el bundle web con Bun.");
  }

  console.log("[2/3] Copiando HTML, CSS y documentación de licencias...");
  cpSync(join(WEB_DIR, "index.html"), join(DIST_DIR, "index.html"));
  cpSync(join(WEB_DIR, "styles/main.css"), join(DIST_DIR, "assets/main.css"));
  cpSync(
    join(WEB_DIR, "assets/logo-terminales-mazmorras.svg"),
    join(DIST_DIR, "assets/logo-terminales-mazmorras.svg"),
  );
  const xtermCssCandidates = [
    join(WEB_DIR, "node_modules/@xterm/xterm/css/xterm.css"),
    join(PROJECT_ROOT, "node_modules/@xterm/xterm/css/xterm.css"),
  ];
  const xtermCssSrc = xtermCssCandidates.find((p) => existsSync(p));
  if (!xtermCssSrc) {
    throw new Error("No se encontró @xterm/xterm/css/xterm.css. Ejecuta `bun install`.");
  }
  cpSync(xtermCssSrc, join(DIST_DIR, "assets/xterm.css"));
  cpSync(join(PROJECT_ROOT, "THIRD_PARTY_LICENSES.md"), join(DIST_DIR, "THIRD_PARTY_LICENSES.md"));
  cpSync(join(PROJECT_ROOT, "LICENSE"), join(DIST_DIR, "LICENSE"));

  const alpinePackages = join(PROJECT_ROOT, "alpine/build/ALPINE_PACKAGES.txt");
  if (existsSync(alpinePackages)) {
    cpSync(alpinePackages, join(DIST_DIR, "ALPINE_PACKAGES.txt"));
  }

  console.log("[3/3] Copiando artefactos v86 y State Snapshot...");
  for (const v86File of ["libv86.js", "v86.wasm", "v86-fallback.wasm", "seabios.bin", "vgabios.bin"]) {
    const src = join(WEB_DIR, "assets/v86", v86File);
    if (!existsSync(src)) {
      throw new Error(`Falta artefacto v86 requerido: ${src} (ejecuta bun run scripts/fetch-v86.ts)`);
    }
    cpSync(src, join(DIST_DIR, "assets/v86", v86File));
  }

  const snapshotSrc = join(WEB_DIR, "assets/vm/initial_state.bin.gz");
  if (!existsSync(snapshotSrc)) {
    throw new Error(`Falta snapshot requerido: ${snapshotSrc} (ejecuta bun run scripts/generate-snapshot.ts)`);
  }
  cpSync(snapshotSrc, join(DIST_DIR, "assets/vm/initial_state.bin.gz"));

  console.log(`Build estático completado en ${DIST_DIR}`);
}

buildWeb().catch((err) => {
  console.error(err);
  process.exit(1);
});
