/**
 * Static audit and contract tests for the dungeon source trees (`game-src*`),
 * `alpine/rootfs-overlay/usr/local/bin/bashcrawl-hp`, and `shared/gameManifest.ts`.
 *
 * Verifies executable permissions and `bash -n` validity across all ES/EN/FR trees,
 * absence of `perl` and unquoted `basename $PWD`, `.satelite` robot assembly integrity,
 * mandatory combat HP enforcement via `bashcrawl-hp`, readable `.bless`/`.curse` notes,
 * and full structural alignment between `GAME_MANIFEST` and on-disk rooms/files.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, cpSync, rmSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import {
  GAME_MANIFEST,
  SUPPORTED_LANGS,
  flattenRoomSpecs,
  getRoomDiskName,
  getRoomInitialRelPath,
} from "../../shared/gameManifest";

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

describe("Guía de hitos: instrucciones claras y sin operaciones huérfanas", () => {
  const read = (rel: string) => readFileSync(join(GAME_ENTRADA_DIR, rel), "utf8");

  test("hechizo de la cámara indica dónde ejecutar ln -fs y cómo cruzar el portal", () => {
    const text = read("sotano/armeria/camara/hechizo");
    expect(text).toContain("ln -fs ../../../capilla/patio/aviario/salon portal");
    expect(text).toContain("AQUÍ, en esta cámara");
    expect(text).toContain("cd portal");
    expect(text).not.toContain("hacia la adyacente");
  });

  test(".nota explica el segundo portal (salón -> grieta) con ruta completa", () => {
    const text = read(".nota");
    expect(text).toContain("ln -s ../../../../.grieta portal");
    expect(text).toContain("entrada/capilla/patio/aviario/salon");
    expect(text).toContain("cd portal");
  });

  test("pergamino del foso lista rm tambor, cp mago-luz mago-oscuro y ./nyarlathotep", () => {
    const text = read(".grieta/arena/foso/pergamino");
    expect(text).toContain("rm tambor");
    expect(text).toContain("cp mago-luz mago-oscuro");
    expect(text).toContain("./nyarlathotep");
  });

  test("tamborilero y mago-luz dan el comando exacto y sin backticks que se ejecutarían en el heredoc", () => {
    expect(read(".grieta/arena/foso/tamborilero")).toContain("rm tambor");
    expect(read(".grieta/arena/foso/mago-luz")).toContain("cp mago-luz mago-oscuro");
    for (const rel of [
      ".grieta/arena/foso/tamborilero",
      ".grieta/arena/foso/mago-luz",
      "sotano/tesoro",
      "sotano/armeria/tesoro",
      "sotano/armeria/pocion",
      "sotano/armeria/camara/hechizo",
    ]) {
      const body = read(rel).split("\n").filter((l) => !l.startsWith("#")).join("\n");
      expect(body.includes("`")).toBe(false);
    }
  });

  test("los scripts que revelan capilla/boveda/nota avisan al alumno y siguen siendo bash válido", () => {
    for (const rel of ["sotano/tesoro", "sotano/armeria/tesoro", "sotano/armeria/pocion"]) {
      const text = read(rel);
      expect(text).toContain("REVEAL");
      expect(text).toContain("cat nota");
      const check = spawnSync("bash", ["-n", join(GAME_ENTRADA_DIR, rel)]);
      expect(check.status).toBe(0);
    }
  });
});

describe("Avisos obligatorios en rojo y comandos exactos", () => {
  const read = (rel: string) => readFileSync(join(GAME_ENTRADA_DIR, rel), "utf8");

  test("tomo avisa en rojo y mayúsculas de que no es necesario para completar hitos", () => {
    const text = read(".capilla/patio/aviario/salon/biblioteca/tomo");
    expect(text).toContain("\\033[1;31m");
    expect(text).toContain("NO ES NECESARIO");
    expect(text).toContain("NO FORMA PARTE DEL JUEGO");
  });

  test("altar indica el comando exacto export I=reliquia,$I", () => {
    const text = read(".capilla/altar");
    expect(text).toContain("export I=reliquia,\\$I");
  });

  test("pinguino marca .pinguino_alimentado y avisa en rojo que hay que borrar pescado de $I", () => {
    const text = read(".capilla/patio/aviario/pinguino");
    expect(text).toContain("touch .pinguino_alimentado");
    expect(text).toContain("\\033[1;31m");
    expect(text).toContain("EL HITO DE ALIMENTAR AL PINGÜINO NO SE COMPLETARÁ");
  });

  test("vidrio avisa en rojo que el hito no se completa hasta borrar cristal de $I", () => {
    const text = read(".boveda/vidrio");
    expect(text).toContain("\\033[1;31m");
    expect(text).toContain("EL HITO DE COLOCAR EL CRISTAL EN EL VIDRIO NO SE");
  });

  test("monstruo y biblioteca/pergamino recuerdan cómo abrir el portal a .grieta desde el salón", () => {
    expect(read(".capilla/patio/aviario/salon/monstruo")).toContain("ln -s ../../../../.grieta portal");
    expect(read(".capilla/patio/aviario/salon/biblioteca/pergamino")).toContain("ln -s ../../../../.grieta portal");
  });
});

describe("Sistema obligatorio de HP, respawn y textos aclaratorios en .bless/.curse", () => {
  const read = (rel: string) => readFileSync(join(GAME_ENTRADA_DIR, rel), "utf8");
  const hpHelper = join(PROJECT_ROOT, "alpine/rootfs-overlay/usr/local/bin/bashcrawl-hp");

  test("todos los scripts de combate/daño verifican y registran daño con bashcrawl-hp", () => {
    for (const rel of [
      "sotano/armeria/camara/estatua",
      ".capilla/patio/fuente",
      ".capilla/patio/aviario/pinguino",
      ".capilla/patio/aviario/salon/monstruo",
      ".boveda/fortaleza/vivero/laboratorio/fantasma",
      ".grieta/arena/foso/nyarlathotep",
    ]) {
      const text = read(rel);
      expect(text, `${rel} debe comprobar HP pendiente`).toContain("bashcrawl-hp check");
      expect(text, `${rel} debe registrar daño pendiente`).toContain("bashcrawl-hp damage");
    }
  });

  test("bashcrawl-hp bloquea combates si no se resta HP y libera cuando HP <= esperado", () => {
    const fakeHome = mkdtempSync(join(tmpdir(), "bashcrawl-hp-test-"));
    try {
      // Record 5 damage against 15 HP -> expected HP <= 10
      const dmgRes = spawnSync(hpHelper, ["damage", "5", "15", "estatua"], {
        env: { ...process.env, HOME: fakeHome, HP: "15" },
        encoding: "utf8",
      });
      expect(dmgRes.status).toBe(0);

      // If the student skips subtracting HP (still at 15), check must block (exit 1)
      const blocked = spawnSync(hpHelper, ["check"], {
        env: { ...process.env, HOME: fakeHome, HP: "15" },
        encoding: "utf8",
      });
      expect(blocked.status).toBe(1);
      expect(blocked.stdout).toContain("DAÑO PENDIENTE");

      // If the student tries to cheat by raising HP to 99, it remains blocked
      const cheatBlocked = spawnSync(hpHelper, ["check"], {
        env: { ...process.env, HOME: fakeHome, HP: "99" },
        encoding: "utf8",
      });
      expect(cheatBlocked.status).toBe(1);

      // Once HP is subtracted down to 10, check passes (exit 0)
      const ok = spawnSync(hpHelper, ["check"], {
        env: { ...process.env, HOME: fakeHome, HP: "10" },
        encoding: "utf8",
      });
      expect(ok.status).toBe(0);
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  test("altar, vidrio y caja escriben explicación legible en .bless y .curse (no ficheros vacíos)", () => {
    const altar = read(".capilla/altar");
    expect(altar).toContain("Bendición del Altar de la Capilla (.bless)");
    expect(altar).toContain("Maldición del Altar de la Capilla (.curse)");
    expect(altar).not.toContain("touch .bless");
    expect(altar).not.toContain("touch .curse");

    const vidrio = read(".boveda/vidrio");
    expect(vidrio).toContain("Bendición Invernal del Vidrio (.bless)");
    expect(vidrio).not.toContain("touch .bless");

    const caja = read(".grieta/caja");
    expect(caja).toContain("Bendición de la Armadura de la Grieta (.bless)");
    expect(caja).not.toContain("touch .bless");
  });
});

describe("Localización completa de mazmorras EN y FR (Fácil y Difícil)", () => {
  test("game-src-en y game-src-fr pasan bash -n y tienen puzle satélite con sha256sum válido", () => {
    for (const [relRoot, satRel] of [
      ["game-src-en/entrance", ".rift/spire/mezzanine/.lift/.satellite"],
      ["game-src-fr/entree", ".faille/fleche/mezzanine/.ascenseur/.satellite"],
    ] as const) {
      const rootDir = join(PROJECT_ROOT, relRoot);
      const files = collectFiles(rootDir);
      const execs = files.filter((f) => (statSync(f).mode & 0o111) !== 0);
      expect(execs.length).toBeGreaterThanOrEqual(18);
      for (const f of execs) {
        const res = spawnSync("bash", ["-n", f]);
        expect(res.status, `bash -n falló en ${f}`).toBe(0);
      }

      const workDir = mkdtempSync(join(tmpdir(), "sat-i18n-"));
      try {
        cpSync(join(rootDir, satRel), workDir, { recursive: true });
        const res = spawnSync(
          "bash",
          ["-c", "cat delta beta alpha gamma | base64 -d > robot && chmod +x robot && sha256sum -c sha256sums && bash -n robot"],
          { cwd: workDir, encoding: "utf8", env: { ...process.env, LC_ALL: "C" } },
        );
        expect(res.status, res.stderr).toBe(0);
        expect(res.stdout).toContain("robot: OK");
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  });

  test("game-src-facil-en y game-src-facil-fr tienen sus 2 ejecutables válidos y sin alias ni sleep", () => {
    for (const relRoot of ["game-src-facil-en/entrance", "game-src-facil-fr/entree"] as const) {
      const files = collectFiles(join(PROJECT_ROOT, relRoot));
      const execs = files.filter((f) => (statSync(f).mode & 0o111) !== 0);
      expect(execs.length).toBe(2);
      for (const f of execs) {
        expect(spawnSync("bash", ["-n", f]).status).toBe(0);
      }
      for (const f of files) {
        const content = readFileSync(f, "utf8");
        expect(/\bsleep\b/.test(content)).toBe(false);
        expect(/\balias\b/.test(content)).toBe(false);
      }
    }
  });
});

describe("Auditoría estática del manifiesto único (shared/gameManifest.ts) frente a game-src*", () => {
  test("todas las salas declaradas en GAME_MANIFEST existen en los 6 árboles game-src*", () => {
    for (const lang of SUPPORTED_LANGS) {
      for (const difficulty of ["easy", "hard"] as const) {
        const rootDir = join(PROJECT_ROOT, GAME_MANIFEST.langs[lang].sourceDirs[difficulty]);
        expect(existsSync(rootDir), `Falta carpeta raíz ${rootDir}`).toBe(true);
        for (const room of flattenRoomSpecs(GAME_MANIFEST.rooms[difficulty])) {
          const rel = getRoomInitialRelPath(difficulty, room.id, lang);
          const full = rel ? join(rootDir, rel) : rootDir;
          expect(
            existsSync(full) && statSync(full).isDirectory(),
            `Falta sala "${room.id}" (${difficulty}/${lang}) en ${full}`,
          ).toBe(true);
        }
      }
    }
  });

  test("todos los ficheros clave iniciales de Modo Fácil y Modo Difícil existen en ES, EN y FR", () => {
    for (const lang of SUPPORTED_LANGS) {
      const easyRoot = join(PROJECT_ROOT, GAME_MANIFEST.langs[lang].sourceDirs.easy);
      const ef = GAME_MANIFEST.easyFiles[lang];
      const pasillo = getRoomDiskName("easy", "pasillo", lang);
      const galeria = getRoomDiskName("easy", "galeria", lang);
      const secretoInit = getRoomInitialRelPath("easy", "secreto", lang);

      for (const rel of [
        ef.trampa,
        `${pasillo}/${ef.cofreExec}`,
        `${galeria}/${ef.cuadro}`,
        `${galeria}/${ef.llave}`,
        `${secretoInit}/${ef.pista}`,
        `${secretoInit}/${ef.guardianExec}`,
      ]) {
        expect(existsSync(join(easyRoot, rel)), `Falta archivo easy/${lang}: ${rel}`).toBe(true);
      }

      const hardRoot = join(PROJECT_ROOT, GAME_MANIFEST.langs[lang].sourceDirs.hard);
      const hf = GAME_MANIFEST.hardFiles[lang];
      const initPath = (id: string) => getRoomInitialRelPath("hard", id, lang);

      for (const rel of [
        `${initPath("sotano/armeria")}/${hf.loot1}`,
        `${initPath("capilla/patio/aviario")}/${hf.loot2}`,
        `${initPath("boveda/fortaleza")}/${hf.loot3}`,
        `${initPath("grieta/aguja")}/${hf.loot4}`,
        `${initPath("sotano/armeria/camara")}/${hf.mural}`,
        `.${hf.nota}`,
        `${initPath("grieta/arena/foso")}/${hf.tambor}`,
      ]) {
        expect(existsSync(join(hardRoot, rel)), `Falta archivo hard/${lang}: ${rel}`).toBe(true);
      }

      const hardFiles = collectFiles(hardRoot);
      const bombCount = hardFiles.filter((f) => f.endsWith(`/${hf.bomba}`)).length;
      expect(bombCount, `Debe haber bombas (${hf.bomba}) en hard/${lang}`).toBeGreaterThanOrEqual(3);
    }
  });
});

