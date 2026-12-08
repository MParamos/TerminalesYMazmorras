/**
 * Unit tests for the guest audit daemon and its modular Bash libraries under
 * `alpine/rootfs-overlay/usr/local/lib/bashcrawl/` (`locales.sh`, `progress.sh`, `restore.sh`).
 *
 * Verifies `bash -n` syntax validity, locale path resolution and unpacked `entrada/`
 * detection, JSON progress serialization with control characters in room names, and
 * restore sequence validation plus symlink escape detection.
 */

import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");
const DAEMON_PATH = join(PROJECT_ROOT, "alpine/rootfs-overlay/usr/local/sbin/bashcrawl-audit-daemon");
const LIB_DIR = join(PROJECT_ROOT, "alpine/rootfs-overlay/usr/local/lib/bashcrawl");

describe("Módulos de bashcrawl-audit-daemon (/usr/local/lib/bashcrawl)", () => {
  test("daemon y los 3 módulos pasan bash -n sin errores de sintaxis", () => {
    const scripts = [
      DAEMON_PATH,
      join(LIB_DIR, "locales.sh"),
      join(LIB_DIR, "progress.sh"),
      join(LIB_DIR, "restore.sh"),
    ];
    for (const script of scripts) {
      const res = spawnSync("bash", ["-n", script], { encoding: "utf8" });
      expect(res.status, `Error en ${script}: ${res.stderr}`).toBe(0);
    }
  });

  test("locales.sh actualiza rutas por idioma y detecta entrada/entrance/entree tras desempaquetar", () => {
    const unpackDir = mkdtempSync(join(tmpdir(), "bashcrawl-locales-"));
    try {
      mkdirSync(join(unpackDir, "donjons et terminaux/entree"), { recursive: true });
      const res = spawnSync(
        "bash",
        [
          "-c",
          `
          set -u
          ACTIVE_USER="esther_colero"
          ACTIVE_LANG="en"
          source "${join(LIB_DIR, "locales.sh")}"
          update_user_paths
          printf 'PATHS=%s|%s\n' "$GAME_DIR_NAME" "$ENTRADA"
          detected=""
          detect_unpacked_entrada detected "${unpackDir}"
          printf 'DETECTED=%s|%s|%s\n' "$ACTIVE_LANG" "$ENTRADA_NAME" "$detected"
          `,
        ],
        { encoding: "utf8" },
      );

      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toContain("PATHS=dungeons and terminals|/home/esther_colero/dungeons and terminals/entrance");
      expect(res.stdout).toContain(`DETECTED=fr|entree|${join(unpackDir, "donjons et terminaux/entree")}`);
    } finally {
      rmSync(unpackDir, { recursive: true, force: true });
    }
  });

  test("progress.sh genera JSON válido en modo fácil y difícil con nombres de sala con caracteres de control", () => {
    const homeDir = mkdtempSync(join(tmpdir(), "bashcrawl-progress-"));
    try {
      const entradaEs = join(homeDir, "terminales y mazmorras/entrada");
      mkdirSync(join(entradaEs, "refugio"), { recursive: true });
      mkdirSync(join(entradaEs, "galeria"), { recursive: true });
      mkdirSync(join(entradaEs, "secreto"), { recursive: true });
      writeFileSync(join(entradaEs, "secreto/clave.txt"), "dragon\n", "utf8");
      writeFileSync(join(entradaEs, "secreto/victoria.txt"), "ok\n", "utf8");
      writeFileSync(join(homeDir, ".bashcrawl_inv"), "", "utf8");
      writeFileSync(join(homeDir, ".bashcrawl_pwd"), `${entradaEs}/sala\t"rara"`, "utf8");
      writeFileSync(join(homeDir, ".bashcrawl_visited"), '.\nrefugio\nsala\t"rara"\n', "utf8");

      const easyRes = spawnSync(
        "bash",
        [
          "-c",
          `
          set -u
          ACTIVE_USER="aitor_tilla"
          ACTIVE_DIFFICULTY="easy"
          ACTIVE_LANG="es"
          source "${join(LIB_DIR, "locales.sh")}"
          source "${join(LIB_DIR, "progress.sh")}"
          HOME_DIR="${homeDir}"
          GAME_DIR="${homeDir}/terminales y mazmorras"
          ENTRADA="${entradaEs}"
          INV_FILE="${homeDir}/.bashcrawl_inv"
          PWD_FILE="${homeDir}/.bashcrawl_pwd"
          VISITED_FILE="${homeDir}/.bashcrawl_visited"
          build_progress_json full
          printf '{%s}' "$PROGRESS_JSON"
          `,
        ],
        { encoding: "utf8" },
      );

      expect(easyRes.status, easyRes.stderr).toBe(0);
      const parsedEasy = JSON.parse(easyRes.stdout);
      expect(parsedEasy.difficulty).toBe("easy");
      expect(parsedEasy.lang).toBe("es");
      expect(Buffer.from(parsedEasy.currentRoomBase64, "base64").toString("utf8")).toBe('sala\t"rara"');
      expect(parsedEasy.easyMilestones.trampaEliminada).toBe(true);
      expect(parsedEasy.easyMilestones.refugioCreado).toBe(true);
      expect(parsedEasy.easyMilestones.claveCreada).toBe(true);
      expect(parsedEasy.easyMilestones.guardianCompletado).toBe(true);

      mkdirSync(join(entradaEs, "capilla/patio/aviario"), { recursive: true });
      writeFileSync(join(entradaEs, "capilla/patio/aviario/.pinguino_alimentado"), "1\n", "utf8");
      writeFileSync(join(homeDir, ".bashcrawl_inv"), "harapos,", "utf8");

      const hardRes = spawnSync(
        "bash",
        [
          "-c",
          `
          set -u
          ACTIVE_USER="aitor_tilla"
          ACTIVE_DIFFICULTY="hard"
          ACTIVE_LANG="es"
          source "${join(LIB_DIR, "locales.sh")}"
          source "${join(LIB_DIR, "progress.sh")}"
          HOME_DIR="${homeDir}"
          GAME_DIR="${homeDir}/terminales y mazmorras"
          ENTRADA="${entradaEs}"
          INV_FILE="${homeDir}/.bashcrawl_inv"
          PWD_FILE="${homeDir}/.bashcrawl_pwd"
          VISITED_FILE="${homeDir}/.bashcrawl_visited"
          build_progress_json fast
          printf '{%s}' "$PROGRESS_JSON"
          `,
        ],
        { encoding: "utf8" },
      );

      expect(hardRes.status, hardRes.stderr).toBe(0);
      const parsedHard = JSON.parse(hardRes.stdout);
      expect(parsedHard.difficulty).toBe("hard");
      expect(parsedHard.milestones.capillaVisible).toBe(true);
      expect(parsedHard.milestones.haraposRecogidos).toBe(true);
      expect(parsedHard.milestones.pinguinoAlimentado).toBe(true);
      expect(parsedHard.milestones.estatuaDestruida).toBe(false);
    } finally {
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  test("restore.sh valida cabecera/secuencia y detecta enlaces simbólicos que escapan de entrada", () => {
    const workDir = mkdtempSync(join(tmpdir(), "bashcrawl-restore-"));
    try {
      const safeDir = join(workDir, "safe/entrada");
      mkdirSync(join(safeDir, "sub"), { recursive: true });
      symlinkSync("../sub", join(safeDir, "sub/portal"));

      const badDir = join(workDir, "bad/entrada");
      mkdirSync(badDir, { recursive: true });
      symlinkSync("../../etc/passwd", join(badDir, "evil_link"));

      const res = spawnSync(
        "bash",
        [
          "-c",
          `
          set -u
          RESTORE_DIR="${join(workDir, "stage")}"
          source "${join(LIB_DIR, "locales.sh")}"
          source "${join(LIB_DIR, "restore.sh")}"
          exec 3>&1
          handle_restore_begin 0 deadbeef
          handle_restore_begin 2 "$(printf '0%.0s' {1..64})"
          handle_restore_chunk 1 "AAAA"
          validate_unpacked_symlinks "${safeDir}" && echo "SAFE_OK"
          validate_unpacked_symlinks "${badDir}" || echo "EVIL_BLOCKED"
          `,
        ],
        { encoding: "utf8" },
      );

      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toContain("RESTORE_ERR invalid_total");
      expect(res.stdout).toContain("RESTORE_READY");
      expect(res.stdout).toContain("RESTORE_ERR bad_seq");
      expect(res.stdout).toContain("SAFE_OK");
      expect(res.stdout).toContain("EVIL_BLOCKED");
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
});
