/**
 * Unit tests for `shared/gameManifest.ts`, `scripts/generate-guest-locales.ts`,
 * and `web/src/domain/progressEvaluator.ts`.
 *
 * Enforces exact synchronization between the generated `locales.generated.sh` script
 * and the manifest, legacy/canonical `SAVED_PWD` remapping, 100% evaluation parity
 * between TypeScript and Bash (`progress.sh`) across ES/EN/FR in easy and hard modes,
 * and faithful unquoting of Bash `printf %q` / ANSI-C `$'...'` inventory strings.
 */

import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  GAME_MANIFEST,
  SUPPORTED_LANGS,
  getAllEntradaPrefixes,
  getRoomDiskName,
  type SupportedLang,
} from "../../shared/gameManifest";
import { GENERATED_LOCALES_PATH, renderGuestLocalesScript } from "../../scripts/generate-guest-locales";
import { decodeBase64Utf8 } from "../../web/src/audit/auditClient";
import {
  evaluateProgressFromExtractedFiles,
  parseInventoryFromSessionEnv,
  unquoteBashEnvValue,
} from "../../web/src/domain/progressEvaluator";
import type { PosixManifestEntry, ProgressSnapshot } from "../../web/src/domain/types";

const PROJECT_ROOT = resolve(import.meta.dir, "../..");
const LIB_DIR = join(PROJECT_ROOT, "alpine/rootfs-overlay/usr/local/lib/bashcrawl");

function runBashProgress(params: {
  homeDir: string;
  entradaDir: string;
  difficulty: "easy" | "hard";
  lang: SupportedLang;
}): ProgressSnapshot {
  const res = spawnSync(
    "bash",
    [
      "-c",
      `
      set -u
      ACTIVE_USER="esther_colero"
      ACTIVE_DIFFICULTY="${params.difficulty}"
      ACTIVE_LANG="${params.lang}"
      source "${join(LIB_DIR, "locales.sh")}"
      source "${join(LIB_DIR, "progress.sh")}"
      HOME_DIR="${params.homeDir}"
      GAME_DIR="${join(params.homeDir, GAME_MANIFEST.langs[params.lang].gameDir)}"
      ENTRADA="${params.entradaDir}"
      INV_FILE="${join(params.homeDir, ".bashcrawl_inv")}"
      PWD_FILE="${join(params.homeDir, ".bashcrawl_pwd")}"
      VISITED_FILE="${join(params.homeDir, ".bashcrawl_visited")}"
      build_progress_json full
      printf '{%s}' "$PROGRESS_JSON"
      `,
    ],
    { encoding: "utf8" },
  );
  expect(res.status, res.stderr).toBe(0);
  const raw = JSON.parse(res.stdout);
  return {
    difficulty: raw.difficulty,
    lang: raw.lang,
    currentRoom: decodeBase64Utf8(raw.currentRoomBase64 ?? ""),
    visitedRooms: (raw.visitedRoomsBase64 ?? []).map((b: string) => decodeBase64Utf8(b)),
    loot: raw.loot,
    mural: raw.mural,
    bombsRemaining: (raw.bombsRemainingBase64 ?? []).map((b: string) => decodeBase64Utf8(b)).sort(),
    signatures: (raw.signatures ?? [])
      .map((s: { pathBase64: string; contentBase64: string }) => ({
        path: decodeBase64Utf8(s.pathBase64),
        content: decodeBase64Utf8(s.contentBase64),
      }))
      .sort((a: { path: string }, b: { path: string }) => a.path.localeCompare(b.path)),
    milestones: raw.milestones,
    easyMilestones: raw.easyMilestones,
  };
}

describe("Manifiesto único (shared/gameManifest.ts) y generación de locales.generated.sh", () => {
  test("locales.generated.sh en disco coincide exactamente con renderGuestLocalesScript()", () => {
    const onDisk = readFileSync(GENERATED_LOCALES_PATH, "utf8");
    const generated = renderGuestLocalesScript();
    expect(onDisk).toBe(generated);
  });

  test("locales.generated.sh resuelve prefijos canónicos y legacy en bashcrawl_remap_saved_pwd", () => {
    for (const prefix of getAllEntradaPrefixes()) {
      const sampleOld = `/home/aitor_tilla/${prefix.entradaPrefix}/sub/room`;
      const currentEntrada = `/home/elba_lazo/${GAME_MANIFEST.langs[prefix.lang].gameDir}/${GAME_MANIFEST.langs[prefix.lang].entradaDir}`;
      const res = spawnSync(
        "bash",
        [
          "-c",
          `
          set -u
          source "${GENERATED_LOCALES_PATH}"
          out=""
          bashcrawl_remap_saved_pwd "${sampleOld}" "${currentEntrada}" out
          printf '%s' "$out"
          `,
        ],
        { encoding: "utf8" },
      );
      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toBe(`${currentEntrada}/sub/room`);
    }
  });

  test("paridad 100 % entre evaluateProgressFromExtractedFiles (TS) y progress.sh (Bash) en Modo Fácil (ES/EN/FR)", () => {
    for (const lang of SUPPORTED_LANGS) {
      const homeDir = mkdtempSync(join(tmpdir(), `manifest-easy-${lang}-`));
      try {
        const spec = GAME_MANIFEST.langs[lang];
        const ef = GAME_MANIFEST.easyFiles[lang];
        const pasillo = getRoomDiskName("easy", "pasillo", lang);
        const galeria = getRoomDiskName("easy", "galeria", lang);
        const secreto = getRoomDiskName("easy", "secreto", lang);
        const entradaDir = join(homeDir, spec.gameDir, spec.entradaDir);

        mkdirSync(join(entradaDir, ef.refugio), { recursive: true });
        mkdirSync(join(entradaDir, pasillo), { recursive: true });
        mkdirSync(join(entradaDir, galeria), { recursive: true });
        mkdirSync(join(entradaDir, secreto), { recursive: true });

        const files = new Map<string, Uint8Array>();
        const manifest: PosixManifestEntry[] = [
          { path: ef.refugio, type: "dir", mode: 0o755 },
          { path: pasillo, type: "dir", mode: 0o755 },
          { path: galeria, type: "dir", mode: 0o755 },
          { path: secreto, type: "dir", mode: 0o755 },
        ];

        const addFile = (rel: string, content: string) => {
          writeFileSync(join(entradaDir, rel), content, "utf8");
          files.set(rel, new TextEncoder().encode(content));
          manifest.push({ path: rel, type: "file", mode: 0o644 });
        };

        addFile(`${pasillo}/${ef.cofreOut}`, "oro\n");
        addFile(ef.cuadro, "cuadro\n");
        addFile(`${galeria}/${ef.cuadro}`, "cuadro\n");
        addFile(ef.llave, "llave\n");
        addFile(`${secreto}/${ef.clave}`, "DRAGON\n");
        addFile(`${secreto}/${ef.firmaName}`, "Esther Colero\n");
        addFile(`${secreto}/${ef.victoria}`, "ganaste\n");

        writeFileSync(join(homeDir, ".bashcrawl_inv"), "", "utf8");
        writeFileSync(join(homeDir, ".bashcrawl_pwd"), join(entradaDir, secreto), "utf8");
        writeFileSync(join(homeDir, ".bashcrawl_visited"), `.\n${secreto}\n`, "utf8");

        const bashSnap = runBashProgress({ homeDir, entradaDir, difficulty: "easy", lang });
        const tsSnap = evaluateProgressFromExtractedFiles({
          difficulty: "easy",
          lang,
          currentRoom: secreto,
          visitedRooms: ["", secreto],
          files,
          posixManifest: manifest,
        });

        expect(tsSnap).toEqual(bashSnap);
        expect(Object.values(tsSnap.easyMilestones!).every(Boolean)).toBe(true);
      } finally {
        rmSync(homeDir, { recursive: true, force: true });
      }
    }
  });

  test("paridad 100 % entre evaluateProgressFromExtractedFiles (TS) y progress.sh (Bash) en Modo Difícil (ES/EN/FR)", () => {
    for (const lang of SUPPORTED_LANGS) {
      const homeDir = mkdtempSync(join(tmpdir(), `manifest-hard-${lang}-`));
      try {
        const spec = GAME_MANIFEST.langs[lang];
        const hf = GAME_MANIFEST.hardFiles[lang];
        const hi = GAME_MANIFEST.hardInventory[lang];
        const r = (id: string) => getRoomDiskName("hard", id, lang);
        const entradaDir = join(homeDir, spec.gameDir, spec.entradaDir);

        const dSot = r("sotano");
        const dArm = r("sotano/armeria");
        const dCam = r("sotano/armeria/camara");
        const dCap = r("capilla");
        const dPat = r("capilla/patio");
        const dAvi = r("capilla/patio/aviario");
        const dSal = r("capilla/patio/aviario/salon");
        const dBib = r("capilla/patio/aviario/salon/biblioteca");
        const dBov = r("boveda");
        const dFor = r("boveda/fortaleza");
        const dViv = r("boveda/fortaleza/vivero");
        const dLab = r("boveda/fortaleza/vivero/laboratorio");
        const dGri = r("grieta");
        const dAre = r("grieta/arena");
        const dFos = r("grieta/arena/foso");
        const dAgu = r("grieta/aguja");
        const dEnt = r("grieta/aguja/entresuelo");
        const dAsc = r("grieta/aguja/entresuelo/ascensor");
        const dSat = r("grieta/aguja/entresuelo/ascensor/satelite");

        const dirsToCreate = [
          `${dSot}/${dArm}/${dCam}`,
          `${dCap}/${dPat}/${dAvi}/${dSal}/${dBib}`,
          `${dBov}/${dFor}/${dViv}/${dLab}`,
          `${dGri}/${dAre}/${dFos}`,
          `${dGri}/${dAgu}/${dEnt}/${dAsc}/${dSat}`,
        ];
        const manifest: PosixManifestEntry[] = [];
        for (const d of dirsToCreate) {
          mkdirSync(join(entradaDir, d), { recursive: true });
          manifest.push({ path: d, type: "dir", mode: 0o755 });
        }

        const files = new Map<string, Uint8Array>();
        const addFile = (rel: string, content: string, mode = 0o644) => {
          const full = join(entradaDir, rel);
          writeFileSync(full, content, "utf8");
          if (mode !== 0o644) chmodSync(full, mode);
          files.set(rel, new TextEncoder().encode(content));
          manifest.push({ path: rel, type: "file", mode });
        };

        addFile(hf.loot1, "loot1\n");
        addFile(hf.mural, "mural\n");
        addFile(`${dSot}/${dArm}/${dCam}/${hf.mural}`, "mural\n");
        addFile(`${dSot}/${dArm}/${dCam}/${hf.pedazos}`, "ok\n");
        addFile(`${dCap}/${dPat}/${dAvi}/${hf.pinguinoFed}`, "fed\n");
        addFile(`${dBov}/.bless`, "blessed\n");
        addFile(`${dBov}/${dFor}/${hf.orbe2}`, "orb\n");
        addFile(`${dGri}/${hf.armadura}`, "armor\n");
        addFile(`${dGri}/${dAre}/${hf.bomba}`, "boom\n");
        addFile(`${dGri}/${dAgu}/${dEnt}/${dAsc}/${dSat}/robot`, "#!/bin/bash\n", 0o755);

        const sigFile =
          lang === "en" ? "Hugo First was here" : lang === "fr" ? "Alain Proviste etait ici" : "Aitor Tilla estuvo aqui";
        addFile(`${dCap}/${dPat}/${dAvi}/${dSal}/${dBib}/${sigFile}`, "hola\n");

        const portal1Rel = `${dSot}/${dArm}/${dCam}/portal`;
        const portal1Target = `../../../${dCap}/${dPat}/${dAvi}/${dSal}`;
        symlinkSync(portal1Target, join(entradaDir, portal1Rel));
        manifest.push({ path: portal1Rel, type: "symlink", mode: 0o777, linkTarget: portal1Target });

        const invRaw = `${hi.harapos},${hi.armadura}`;
        const bashQuotedEnv = spawnSync(
          "bash",
          ["-c", 'printf "SAVED_PWD=%q\\nI=%q\\nHP=%q\\n" "$1" "$2" "$3"', "_", "/home/x", invRaw, "15"],
          { encoding: "utf8" },
        );
        expect(bashQuotedEnv.status).toBe(0);
        writeFileSync(join(homeDir, ".bashcrawl_inv"), `${invRaw}\n`, "utf8");
        writeFileSync(join(homeDir, ".bashcrawl_pwd"), join(entradaDir, dSot), "utf8");
        writeFileSync(join(homeDir, ".bashcrawl_visited"), `.\n${dSot}\n`, "utf8");

        const bashSnap = runBashProgress({ homeDir, entradaDir, difficulty: "hard", lang });
        const tsSnap = evaluateProgressFromExtractedFiles({
          difficulty: "hard",
          lang,
          currentRoom: dSot,
          visitedRooms: ["", dSot],
          files,
          posixManifest: manifest,
          sessionEnvText: bashQuotedEnv.stdout,
        });

        expect(tsSnap).toEqual(bashSnap);
        expect(tsSnap.milestones.haraposRecogidos).toBe(true);
        expect(tsSnap.milestones.portalCamara).toBe(true);
        expect(tsSnap.milestones.firmaBiblioteca).toBe(true);
        expect(tsSnap.milestones.pinguinoAlimentado).toBe(true);
        expect(tsSnap.milestones.vidrioBendecido).toBe(true);
        expect(tsSnap.milestones.armaduraCreada).toBe(true);
        expect(tsSnap.milestones.robotEnsamblado).toBe(true);
        expect(tsSnap.bombsRemaining).toEqual([`${dGri}/${dAre}/${hf.bomba}`]);
      } finally {
        rmSync(homeDir, { recursive: true, force: true });
      }
    }
  });

  test("parseInventoryFromSessionEnv decodifica fielmente printf %q de Bash (comas, espacios, $'...' y falsos positivos)", () => {
    // 1) Actual Bash printf %q format with escaped commas and spaces
    expect(parseInventoryFromSessionEnv("SAVED_PWD=/home/x\nI=harapos\\,pescado\\,armadura\nHP=15\n")).toBe(
      "harapos,pescado,armadura",
    );
    expect(parseInventoryFromSessionEnv("I=espada\\,\\ pescado\\,armadura\n")).toBe("espada, pescado,armadura");
    expect(parseInventoryFromSessionEnv("I=''\n")).toBe("");
    // 2) ANSI-C $'...' format with UTF-8 octals (e.g., épée under C locale) and newlines
    expect(unquoteBashEnvValue("$'cristal,\\303\\251p\\303\\251e,armure'")).toBe("cristal,épée,armure");
    expect(unquoteBashEnvValue("$'harapos,armadura\\n'")).toBe("harapos,armadura\n");
    // 3) Verify that if the student STILL holds pescado or cristal (escaped with \,), penguin/glass milestones do not false-positive
    const hf = GAME_MANIFEST.hardFiles.es;
    const dCap = getRoomDiskName("hard", "capilla", "es");
    const dPat = getRoomDiskName("hard", "capilla/patio", "es");
    const dAvi = getRoomDiskName("hard", "capilla/patio/aviario", "es");
    const dBov = getRoomDiskName("hard", "boveda", "es");
    const files = new Map<string, Uint8Array>([
      [`${dCap}/${dPat}/${dAvi}/${hf.pinguinoFed}`, new TextEncoder().encode("fed\n")],
      [`${dBov}/.bless`, new TextEncoder().encode("blessed\n")],
    ]);
    const snapStillHolding = evaluateProgressFromExtractedFiles({
      difficulty: "hard",
      lang: "es",
      files,
      posixManifest: [],
      sessionEnvText: "I=harapos\\,pescado\\,cristal\\,espada\n",
    });
    expect(snapStillHolding.milestones.haraposRecogidos).toBe(true);
    expect(snapStillHolding.milestones.pinguinoAlimentado).toBe(false);
    expect(snapStillHolding.milestones.vidrioBendecido).toBe(false);
  });
});
