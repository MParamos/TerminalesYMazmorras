import { describe, expect, test } from "bun:test";
import { mkdtempSync, cpSync, rmSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");
const GAME_ENTRADA_DIR = join(PROJECT_ROOT, "game-src/entrada");

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Fase 0: Auditoría estática de game-src", () => {
  const allFiles = collectFiles(GAME_ENTRADA_DIR);
  const executables = allFiles.filter((filePath) => (statSync(filePath).mode & 0o111) !== 0);

  test("contiene todos los scripts ejecutables esperados con permiso +x", () => {
    expect(executables.length).toBeGreaterThanOrEqual(24);
  });

  test("ningún archivo en game-src/ invoca perl", () => {
    const filesWithPerl = allFiles.filter((filePath) => {
      const content = readFileSync(filePath, "utf8");
      return /\bperl\b/.test(content);
    });
    expect(filesWithPerl).toEqual([]);
  });

  test("estatua usa sed -i en lugar de perl", () => {
    const estatuaPath = join(GAME_ENTRADA_DIR, "sotano/armeria/camara/estatua");
    const content = readFileSync(estatuaPath, "utf8");
    expect(content).toContain("sed -i 's/monedas/diamantes/g' ./tesoro");
    expect(content).not.toContain("perl");
  });

  test("ningún script ejecutable usa basename $PWD sin comillas (seguridad con espacios en ruta)", () => {
    const unquoted = executables.filter((scriptPath) => {
      const content = readFileSync(scriptPath, "utf8");
      return /basename\s+\$PWD\b/.test(content);
    });
    expect(unquoted).toEqual([]);
  });

  test("todos los scripts ejecutables pasan bash -n sin errores de sintaxis", () => {
    for (const scriptPath of executables) {
      const result = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
      expect(result.status, `Error de sintaxis en ${scriptPath}: ${result.stderr}`).toBe(0);
    }
  });

  test("el puzle de .satelite se ensambla correctamente y pasa sha256sum -c", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "bashcrawl-satelite-"));
    try {
      const srcSatelite = join(GAME_ENTRADA_DIR, ".grieta/aguja/entresuelo/.ascensor/.satelite");
      cpSync(srcSatelite, tempDir, { recursive: true });

      const buildRobot = spawnSync(
        "bash",
        ["-c", "cat delta beta alpha gamma | base64 -d > robot && sha256sum -c sha256sums && bash -n robot"],
        { cwd: tempDir, encoding: "utf8" },
      );

      expect(buildRobot.status, buildRobot.stderr).toBe(0);
      expect(buildRobot.stdout).toContain("robot:");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test("pantalla del ascensor muestra destino, es rápida (step_delay <= 0.05) y cuaderno da los 4 pasos claros", () => {
    const pantalla = readFileSync(join(GAME_ENTRADA_DIR, ".grieta/aguja/entresuelo/.ascensor/pantalla"), "utf8");
    expect(pantalla).toContain("Planta 666");
    expect(pantalla).toContain("Planta 001");
    expect(pantalla).toContain("step_delay=0.04");

    const cuaderno = readFileSync(join(GAME_ENTRADA_DIR, ".grieta/aguja/entresuelo/.ascensor/.satelite/cuaderno"), "utf8");
    expect(cuaderno).toContain("cat delta beta alpha gamma | base64 -d > robot");
    expect(cuaderno).toContain("sha256sum -c sha256sums");
    expect(cuaderno).toContain("chmod +x robot");
    expect(cuaderno).toContain("./robot");
    expect(cuaderno).not.toContain("cat alpha beta gamma delta");
  });
});

describe("Auditoría estática de game-src-facil (Modo Fácil)", () => {
  const EASY_ENTRADA_DIR = join(PROJECT_ROOT, "game-src-facil/entrada");
  const easyFiles = collectFiles(EASY_ENTRADA_DIR).filter((f) => !f.endsWith("/.gitkeep"));
  const easyExecutables = easyFiles.filter((filePath) => (statSync(filePath).mode & 0o111) !== 0);

  test("contiene exactamente los 2 scripts ejecutables sencillos (cofre y guardian) con +x y sintaxis válida", () => {
    const relExecs = easyExecutables.map((p) => p.slice(EASY_ENTRADA_DIR.length + 1)).sort();
    expect(relExecs).toEqual([".secreto/guardian", "pasillo/cofre"]);
    for (const scriptPath of easyExecutables) {
      const result = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
      expect(result.status, `Error de sintaxis en ${scriptPath}: ${result.stderr}`).toBe(0);
    }
  });

  test("no contiene temporizadores (sleep), alias ni perl", () => {
    for (const filePath of easyFiles) {
      const content = readFileSync(filePath, "utf8");
      expect(content).not.toMatch(/\bperl\b/);
      expect(content).not.toMatch(/\bsleep\b/);
      expect(content).not.toMatch(/\balias\b/);
    }
  });
});
