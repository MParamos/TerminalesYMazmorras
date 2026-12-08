/**
 * Unit tests for `web/src/domain/zipArchiveCodec.ts`.
 *
 * Covers Windows-browsable save ZIP construction and round-trip POSIX restoration
 * (`+x` permissions, symlinks, `posixUsername`, `.bashcrawl_visited`, localized prefixes),
 * backward compatibility with legacy archives, SHA-256 tamper detection, symlink escape
 * and zip-bomb defenses, root `.txt` report extraction limits, and strict `estado.json`
 * runtime schema validation.
 */

import { describe, expect, test } from "bun:test";
import { gunzipSync, gzipSync, unzipSync, zipSync } from "fflate";
import { buildPosixTar, parsePosixTar } from "../../web/src/domain/posixTar";
import type { AuditReport } from "../../web/src/domain/types";
import { buildSaveZip, parseSaveZip } from "../../web/src/domain/zipArchiveCodec";

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

function createSampleAudit(tarPrefix = "terminales y mazmorras/entrada"): AuditReport {
  const tarBytes = buildPosixTar([
    { name: tarPrefix, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    { name: `${tarPrefix}/sotano`, type: "dir", mode: 0o755, content: new Uint8Array(0) },
    {
      name: `${tarPrefix}/sotano/tesoro`,
      type: "file",
      mode: 0o755,
      content: enc.encode("#!/bin/bash\necho oro\n"),
    },
    {
      name: `${tarPrefix}/sotano/portal`,
      type: "symlink",
      mode: 0o777,
      content: new Uint8Array(0),
      linkTarget: "../.capilla",
    },
    {
      name: `${tarPrefix}/sotano/Lola Mento estuvo aquí`,
      type: "file",
      mode: 0o644,
      content: enc.encode("Saludos desde 4º ESO con ñ"),
    },
    {
      name: ".bash_history",
      type: "file",
      mode: 0o600,
      content: enc.encode("#1795470900\ncd sotano\n"),
    },
    {
      name: ".bashcrawl_session.env",
      type: "file",
      mode: 0o644,
      content: enc.encode("SAVED_PWD='/home/lola_mento_4esoa/terminales y mazmorras/entrada/sotano'\nI=espada\nHP=15\n"),
    },
  ]);

  return {
    loot: {
      loot_1: { inEntrada: true, inOrigin: false },
      loot_2: { inEntrada: false, inOrigin: true },
      loot_3: { inEntrada: false, inOrigin: true },
      loot_4: { inEntrada: false, inOrigin: true },
    },
    mural: { inEntrada: true, inOrigin: true },
    bombsRemaining: [".grieta/arena/bomba.txt"],
    signatures: [{ path: "sotano/Lola Mento estuvo aquí", content: "Saludos desde 4º ESO con ñ" }],
    milestones: {
      capillaVisible: true,
      bovedaVisible: false,
      notaVisible: true,
      estatuaDestruida: true,
      monstruoDerrotado: false,
      orbe2Creado: false,
      orbe3Creado: false,
      pocionCopiada: false,
      tamborEliminado: false,
      magoOscuro: false,
      fosoFin: false,
      armaduraCreada: false,
      portalCamara: false,
      portalGrieta: false,
      firmaBiblioteca: false,
      firmaLaboratorio: false,
      firmaFoso: false,
      haraposRecogidos: false,
      pinguinoAlimentado: false,
      vidrioBendecido: false,
      robotEnsamblado: false,
      robotDerrotado: false,
      robotMataAlumno: false,
    },
    treeText: "entrada/\n`-- sotano/\n    |-- Lola Mento estuvo aquí\n    `-- tesoro*\n",
    rawHistoryText: "#1795470900\ncd sotano\n",
    historyCommands: ["cd sotano"],
    sessionEnvText: "SAVED_PWD='/home/lola_mento_4esoa/terminales y mazmorras/entrada/sotano'\nI=espada\nHP=15\n",
    checkpointTarGzBytes: gzipSync(tarBytes),
  };
}

describe("zipArchiveCodec", () => {
  test("construye Terminales_Y_Mazmorras_Lola_Mento.zip navegable en Windows y restaura +x, symlinks, posixUsername e integridad SHA-256", async () => {
    const audit = createSampleAudit();
    const built = await buildSaveZip({
      student: { firstName: "Lola", lastName: "Mento", group: "4º ESO A" },
      audit,
      sessionStartedAtIso: "2026-11-24T08:00:00.000Z",
      savedAtIso: "2026-11-24T08:30:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "\x1b[32mlola_mento_4esoa$\x1b[0m cd sotano\r\n",
    });

    expect(built.filename).toBe("Terminales_Y_Mazmorras_Lola_Mento.zip");
    expect(built.reportFilename).toBe("Terminales_Y_Mazmorras_Lola_Mento.txt");

    // Verify internal layout browsable from Windows
    const unzipped = unzipSync(built.zipBytes);
    expect(unzipped["Terminales_Y_Mazmorras_Lola_Mento.txt"]).toBeDefined();
    expect(unzipped["partida/estado.json"]).toBeDefined();
    expect(unzipped["partida/bash_history"]).toBeDefined();
    expect(unzipped["partida/sesion.env"]).toBeDefined();
    expect(unzipped["partida/entrada/sotano/tesoro"]).toBeDefined();
    expect(unzipped["partida/entrada/sotano/Lola Mento estuvo aquí"]).toBeDefined();

    const txtContent = dec.decode(unzipped["Terminales_Y_Mazmorras_Lola_Mento.txt"]!);
    expect(txtContent).toContain("TERMINALES Y MAZMORRAS");
    expect(txtContent).toContain("Lola Mento");
    expect(txtContent).toContain("Usuario terminal:   lola_mento_4esoa");
    expect(txtContent).toContain("2. ÁRBOL FINAL DE DIRECTORIOS (entrada/)");
    expect(txtContent).toContain("Lola Mento estuvo aquí");

    // Re-import ZIP and verify exact restoration of POSIX permissions and symlinks
    const parsed = await parseSaveZip(built.zipBytes);
    expect(parsed.state.student.firstName).toBe("Lola");
    expect(parsed.state.student.lastName).toBe("Mento");
    expect(parsed.state.posixUsername).toBe("lola_mento_4esoa");

    const restoredTarEntries = parsePosixTar(gunzipSync(parsed.restoredTarGzBytes));
    const tesoro = restoredTarEntries.find((e) => e.name === "terminales y mazmorras/entrada/sotano/tesoro")!;
    expect(tesoro.mode).toBe(0o755);

    const portal = restoredTarEntries.find((e) => e.name === "terminales y mazmorras/entrada/sotano/portal")!;
    expect(portal.type).toBe("symlink");
    expect(portal.linkTarget).toBe("../.capilla");
  });

  test("aplica el prefijo traducido (EN/FR) tanto al .zip como al informe .txt interior", async () => {
    const audit = createSampleAudit();
    const builtEn = await buildSaveZip({
      student: { firstName: "Justin", lastName: "Case", group: "Grade 10 A" },
      filePrefix: "Dungeons_And_Terminals",
      audit,
      sessionStartedAtIso: "2026-11-24T08:00:00.000Z",
      savedAtIso: "2026-11-24T08:30:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "",
    });
    expect(builtEn.filename).toBe("Dungeons_And_Terminals_Justin_Case.zip");
    expect(builtEn.reportFilename).toBe("Dungeons_And_Terminals_Justin_Case.txt");
    expect(unzipSync(builtEn.zipBytes)["Dungeons_And_Terminals_Justin_Case.txt"]).toBeDefined();

    const builtFr = await buildSaveZip({
      student: { firstName: "Alain", lastName: "Proviste", group: "2de B" },
      filePrefix: "Donjons_Et_Terminaux",
      audit,
      sessionStartedAtIso: "2026-11-24T08:00:00.000Z",
      savedAtIso: "2026-11-24T08:30:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "",
    });
    expect(builtFr.filename).toBe("Donjons_Et_Terminaux_Alain_Proviste.zip");
    expect(builtFr.reportFilename).toBe("Donjons_Et_Terminaux_Alain_Proviste.txt");
    expect(unzipSync(builtFr.zipBytes)["Donjons_Et_Terminaux_Alain_Proviste.txt"]).toBeDefined();
  });

  test("mantiene compatibilidad al importar checkpoints TAR con prefijo legado bashcrawl/entrada", async () => {
    const legacyAudit = createSampleAudit("bashcrawl/entrada");
    const built = await buildSaveZip({
      student: { firstName: "Zoila", lastName: "Guerra", group: "4º ESO B" },
      audit: legacyAudit,
      sessionStartedAtIso: "2026-11-24T08:00:00.000Z",
      savedAtIso: "2026-11-24T08:10:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "",
    });
    const parsed = await parseSaveZip(built.zipBytes);
    const restoredTarEntries = parsePosixTar(gunzipSync(parsed.restoredTarGzBytes));
    expect(restoredTarEntries.some((e) => e.name === "terminales y mazmorras/entrada/sotano/tesoro")).toBe(true);
  });

  test("rechaza un .zip manipulado cuya integridad SHA-256 no coincide", async () => {
    const audit = createSampleAudit();
    const built = await buildSaveZip({
      student: { firstName: "Armando", lastName: "Bronca", group: "4º ESO C" },
      audit,
      sessionStartedAtIso: "2026-11-24T08:00:00.000Z",
      savedAtIso: "2026-11-24T08:15:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "ls\n",
    });

    const tamperedEntries = unzipSync(built.zipBytes);
    tamperedEntries["partida/entrada/sotano/tesoro"] = enc.encode("#!/bin/bash\necho manipulado\n");
    const tamperedZip = zipSync(tamperedEntries);

    await expect(parseSaveZip(tamperedZip)).rejects.toThrow(/integridad SHA-256/);
  });

  test("rechaza archivos que no son ZIP válidos", async () => {
    await expect(parseSaveZip(enc.encode("no soy un zip"))).rejects.toThrow(/\.zip válido/);
  });

  test("guarda y detecta automáticamente difficulty='easy' en el .zip e invalida si se manipula", async () => {
    const audit = {
      ...createSampleAudit(),
      difficulty: "easy" as const,
      easyMilestones: {
        trampaEliminada: true,
        refugioCreado: true,
        salaVaciaEliminada: false,
        cofreAbierto: false,
        cuadroCopiado: false,
        llaveMovida: false,
        secretoVisible: false,
        claveCreada: false,
        firmaCreada: false,
        guardianCompletado: false,
      },
    };
    const built = await buildSaveZip({
      student: { firstName: "Zacaría", lastName: "Flores", group: "4º ESO C" },
      difficulty: "easy",
      audit,
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-24T09:40:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "rm trampa.txt\n",
    });

    const parsed = await parseSaveZip(built.zipBytes);
    expect(parsed.state.difficulty).toBe("easy");
    expect(built.reportText).toContain("Modo fácil (10 hitos)");

    const entries = unzipSync(built.zipBytes);
    const tamperedState = JSON.parse(new TextDecoder().decode(entries["partida/estado.json"]!));
    tamperedState.difficulty = "hard";
    entries["partida/estado.json"] = enc.encode(JSON.stringify(tamperedState));
    const tamperedZip = zipSync(entries);
    await expect(parseSaveZip(tamperedZip)).rejects.toThrow(/integridad SHA-256/);
  });

  test("preserva .bashcrawl_visited dentro de partida/visitadas, restaura en tar y valida su SHA-256", async () => {
    const baseTarEntries = parsePosixTar(gunzipSync(createSampleAudit().checkpointTarGzBytes));
    baseTarEntries.push({
      name: ".bashcrawl_visited",
      type: "file",
      mode: 0o644,
      content: enc.encode(".\nsotano\nsotano/armeria\n.grieta\n"),
    });
    const audit = {
      ...createSampleAudit(),
      checkpointTarGzBytes: gzipSync(buildPosixTar(baseTarEntries)),
    };

    const built = await buildSaveZip({
      student: { firstName: "Elena", lastName: "Nito", group: "4º ESO A" },
      audit,
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-24T09:40:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "cd sotano/armeria\n",
    });

    const entries = unzipSync(built.zipBytes);
    expect(dec.decode(entries["partida/visitadas"]!)).toBe(".\nsotano\nsotano/armeria\n.grieta\n");

    const parsed = await parseSaveZip(built.zipBytes);
    const restoredTarEntries = parsePosixTar(gunzipSync(parsed.restoredTarGzBytes));
    const restoredVisited = restoredTarEntries.find((e) => e.name === ".bashcrawl_visited");
    expect(restoredVisited).toBeDefined();
    expect(dec.decode(restoredVisited!.content)).toBe(".\nsotano\nsotano/armeria\n.grieta\n");

    // Tampering with partida/visitadas must invalidate the SHA-256 checksum
    entries["partida/visitadas"] = enc.encode(".\nsotano\n.grieta/aguja/entresuelo/ascensor/satelite\n");
    await expect(parseSaveZip(zipSync(entries))).rejects.toThrow(/integridad SHA-256/);
  });

  test("mantiene retrocompatibilidad al abrir un .zip antiguo sin partida/visitadas", async () => {
    const audit = createSampleAudit();
    const built = await buildSaveZip({
      student: { firstName: "Esteban", lastName: "Dido", group: "4º ESO B" },
      audit,
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-24T09:40:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "",
    });

    // Simulate a .zip generated before partida/visitadas existed: recompute legacy hash without visitedBytes
    const entries = unzipSync(built.zipBytes);
    const oldState = JSON.parse(dec.decode(entries["partida/estado.json"]!));
    delete entries["partida/visitadas"];

    const legacyMeta = JSON.stringify({
      v: 1,
      student: oldState.student,
      sessionStartedAtIso: oldState.sessionStartedAtIso,
      savedAtIso: oldState.savedAtIso,
      priorTranscript: oldState.priorTranscript,
      posixManifest: oldState.posixManifest,
      posixUsername: oldState.posixUsername,
      difficulty: oldState.difficulty,
    });
    const legacyChunks = [
      enc.encode(legacyMeta),
      enc.encode("\n--HIST--\n"),
      entries["partida/bash_history"]!,
      enc.encode("\n--ENV--\n"),
      entries["partida/sesion.env"]!,
      enc.encode("\n--FILE:sotano/Lola Mento estuvo aquí--\n"),
      entries["partida/entrada/sotano/Lola Mento estuvo aquí"]!,
      enc.encode("\n--FILE:sotano/tesoro--\n"),
      entries["partida/entrada/sotano/tesoro"]!,
    ];
    const totalLen = legacyChunks.reduce((acc, c) => acc + c.byteLength, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of legacyChunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    const digest = await crypto.subtle.digest("SHA-256", merged);
    oldState.integritySha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    entries["partida/estado.json"] = enc.encode(JSON.stringify(oldState));

    const parsed = await parseSaveZip(zipSync(entries));
    const restoredTarEntries = parsePosixTar(gunzipSync(parsed.restoredTarGzBytes));
    expect(restoredTarEntries.some((e) => e.name === ".bashcrawl_visited")).toBe(false);
  });

  test("lanza SaveZipError con código traducible y localiza el informe .txt según lang", async () => {
    const { SaveZipError } = await import("../../web/src/domain/zipArchiveCodec");
    const { TRANSLATIONS } = await import("../../web/src/i18n/translations");

    await expect(parseSaveZip(enc.encode("no es un zip"))).rejects.toMatchObject({
      code: "zip_err_invalid_zip",
    });

    const missingStateZip = zipSync({ "otro.txt": enc.encode("hola") });
    await expect(parseSaveZip(missingStateZip)).rejects.toBeInstanceOf(SaveZipError);
    await expect(parseSaveZip(missingStateZip)).rejects.toMatchObject({
      code: "zip_err_missing_state",
    });

    for (const lang of ["es", "en", "fr"] as const) {
      expect(TRANSLATIONS[lang].zip_err_invalid_zip.length).toBeGreaterThan(0);
      expect(TRANSLATIONS[lang].zip_err_sha_mismatch.length).toBeGreaterThan(0);
    }

    const builtFr = await buildSaveZip({
      student: { firstName: "Alain", lastName: "Proviste", group: "2de B" },
      lang: "fr",
      filePrefix: "Donjons_Et_Terminaux",
      audit: { ...createSampleAudit("donjons et terminaux/entree"), lang: "fr" },
      sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
      savedAtIso: "2026-11-24T09:40:00.000Z",
      priorTranscript: "Jour 1",
      currentRawTranscript: "ls\n",
    });
    expect(builtFr.reportText).toContain("DONJONS ET TERMINAUX — RAPPORT DE PROGRESSION / RENDU");
    expect(builtFr.reportText).toContain("--- SESSION REPRISE ---");
  });

  test("rechaza symlinks que escapan de entrada/, rutas absolutas y padres symlink incluso con SHA-256 recalculado", async () => {
    const { isSafeManifestRelPath, isSafeSymlinkTarget } = await import("../../web/src/domain/zipArchiveCodec");

    expect(isSafeManifestRelPath("sotano/armeria/camara/portal")).toBe(true);
    expect(isSafeManifestRelPath("../etc/passwd")).toBe(false);
    expect(isSafeManifestRelPath("/etc/passwd")).toBe(false);
    expect(isSafeManifestRelPath("a\\b")).toBe(false);

    expect(isSafeSymlinkTarget("sotano/armeria/camara/portal", "../../../capilla/patio/aviario/salon")).toBe(true);
    expect(isSafeSymlinkTarget("sotano/armeria/camara/portal", "../../../../etc/passwd")).toBe(false);
    expect(isSafeSymlinkTarget("portal", "/etc/passwd")).toBe(false);
    expect(isSafeSymlinkTarget("sotano/link", "armeria/../../../etc")).toBe(false);

    const buildZipWithCustomManifest = async (
      manifestMutator: (state: any, entries: Record<string, Uint8Array>) => void,
    ) => {
      const built = await buildSaveZip({
        student: { firstName: "Elena", lastName: "Nito", group: "4º ESO A" },
        audit: createSampleAudit(),
        sessionStartedAtIso: "2026-11-24T09:00:00.000Z",
        savedAtIso: "2026-11-24T09:40:00.000Z",
        priorTranscript: "",
        currentRawTranscript: "",
      });
      const entries = unzipSync(built.zipBytes);
      const state = JSON.parse(dec.decode(entries["partida/estado.json"]!));
      manifestMutator(state, entries);
      // Recompute SHA-256 as an attacker would, verifying structural validation still blocks it
      const meta: Record<string, unknown> = {
        v: 1,
        student: state.student,
        sessionStartedAtIso: state.sessionStartedAtIso,
        savedAtIso: state.savedAtIso,
        priorTranscript: state.priorTranscript,
        posixManifest: state.posixManifest,
        posixUsername: state.posixUsername,
        difficulty: state.difficulty,
      };
      const parts: Uint8Array[] = [
        enc.encode(JSON.stringify(meta)),
        enc.encode("\n--HIST--\n"),
        entries["partida/bash_history"]!,
        enc.encode("\n--ENV--\n"),
        entries["partida/sesion.env"]!,
        enc.encode("\n--VISITED--\n"),
        entries["partida/visitadas"]!,
      ];
      const fileKeys = state.posixManifest
        .filter((m: any) => m.type === "file")
        .map((m: any) => m.path)
        .sort();
      for (const rel of fileKeys) {
        parts.push(enc.encode(`\n--FILE:${rel}--\n`));
        parts.push(entries[`partida/entrada/${rel}`]!);
      }
      const total = parts.reduce((acc, p) => acc + p.byteLength, 0);
      const merged = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        merged.set(p, off);
        off += p.byteLength;
      }
      const digest = await crypto.subtle.digest("SHA-256", merged);
      state.integritySha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      entries["partida/estado.json"] = enc.encode(JSON.stringify(state));
      return zipSync(entries);
    };

    // 1. Relative symlink escaping outside entrada/
    const zipRelEscape = await buildZipWithCustomManifest((state) => {
      const portal = state.posixManifest.find((m: any) => m.path === "sotano/portal");
      portal.linkTarget = "../../../../etc/passwd";
    });
    await expect(parseSaveZip(zipRelEscape)).rejects.toMatchObject({ code: "zip_err_invalid_manifest_path" });

    // 2. Absolute symlink
    const zipAbsEscape = await buildZipWithCustomManifest((state) => {
      const portal = state.posixManifest.find((m: any) => m.path === "sotano/portal");
      portal.linkTarget = "/etc/shadow";
    });
    await expect(parseSaveZip(zipAbsEscape)).rejects.toMatchObject({ code: "zip_err_invalid_manifest_path" });

    // 3. File whose path traverses a symlink parent directory
    const zipSymlinkParent = await buildZipWithCustomManifest((state, entries) => {
      state.posixManifest.push({ path: "sotano/portal/evil.txt", type: "file", mode: 0o644 });
      entries["partida/entrada/sotano/portal/evil.txt"] = enc.encode("evil");
    });
    await expect(parseSaveZip(zipSymlinkParent)).rejects.toMatchObject({ code: "zip_err_invalid_manifest_path" });
  });

  test("protege contra Zip Bomb: rechaza archivos excesivos en tamaño comprimido, descomprimido o nº de entradas", async () => {
    const {
      MAX_SAVE_ZIP_BYTES,
      MAX_ZIP_ENTRIES,
      MAX_ZIP_ENTRY_BYTES,
      safeUnzipSaveEntries,
    } = await import("../../web/src/domain/zipArchiveCodec");

    // 1. Compressed archive > MAX_SAVE_ZIP_BYTES (16 MiB)
    const hugeFakeZip = new Uint8Array(MAX_SAVE_ZIP_BYTES + 1);
    hugeFakeZip.set([0x50, 0x4b, 0x03, 0x04], 0);
    await expect(parseSaveZip(hugeFakeZip)).rejects.toMatchObject({ code: "zip_err_too_large" });

    // 2. Single compressed entry (33 MiB of zeros -> <200 KB in ZIP, > MAX_ZIP_ENTRY_BYTES=32 MiB)
    const entryBomb = zipSync({ "partida/bomba.bin": new Uint8Array(MAX_ZIP_ENTRY_BYTES + 1024) }, { level: 6 });
    expect(entryBomb.byteLength).toBeLessThan(200_000);
    await expect(parseSaveZip(entryBomb)).rejects.toMatchObject({ code: "zip_err_too_large" });

    // 3. Multiple individually valid entries (25 MiB x 3 = 75 MiB > MAX_ZIP_UNCOMPRESSED_BYTES=64 MiB)
    const chunk25 = new Uint8Array(25 * 1024 * 1024);
    const totalBomb = zipSync(
      {
        "partida/a.bin": chunk25,
        "partida/b.bin": chunk25,
        "partida/c.bin": chunk25,
      },
      { level: 6 },
    );
    expect(totalBomb.byteLength).toBeLessThan(400_000);
    expect(() => safeUnzipSaveEntries(totalBomb)).toThrow(/tamaño máximo/);

    // 4. Excessive entry count (> MAX_ZIP_ENTRIES = 1000)
    const manyEntries: Record<string, Uint8Array> = {};
    for (let i = 0; i <= MAX_ZIP_ENTRIES; i++) {
      manyEntries[`partida/f_${i}`] = new Uint8Array(0);
    }
    const floodZip = zipSync(manyEntries);
    await expect(parseSaveZip(floodZip)).rejects.toMatchObject({ code: "zip_err_too_large" });
  }, 15_000);

  test("extrae el informe .txt raíz solo con includeRootReport, limita a 1 archivo y respeta MAX_ROOT_REPORT_BYTES", async () => {
    const { MAX_ROOT_REPORT_BYTES, inspectSaveZipForGrading, safeUnzipSaveEntries } = await import(
      "../../web/src/domain/zipArchiveCodec"
    );

    const built = await buildSaveZip({
      student: { firstName: "Teresa", lastName: "Caojos", group: "4º ESO A" },
      audit: createSampleAudit(),
      sessionStartedAtIso: "2026-12-08T09:00:00.000Z",
      savedAtIso: "2026-12-08T09:30:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "ls\n",
    });

    // By default (game resume), no root .txt file is extracted
    const defaultEntries = safeUnzipSaveEntries(built.zipBytes);
    expect(Object.keys(defaultEntries).every((k) => k.startsWith("partida/"))).toBe(true);
    expect(Object.getPrototypeOf(defaultEntries)).toBeNull();

    // With includeRootReport (grader), the root .txt report is extracted
    const inspected = await inspectSaveZipForGrading(built.zipBytes);
    expect(inspected.embeddedReportText).not.toBeNull();
    expect(inspected.embeddedReportText).toContain("Teresa Caojos");

    // Does not extract non-.txt root files or a second root .txt file
    const multiRootZip = zipSync({
      "informe1.txt": enc.encode("uno"),
      "informe2.txt": enc.encode("dos"),
      "otro.bin": enc.encode("bin"),
      "partida/estado.json": enc.encode("{}"),
    });
    const withReport = safeUnzipSaveEntries(multiRootZip, { includeRootReport: true });
    expect(Object.keys(withReport).sort()).toEqual(["informe1.txt", "partida/estado.json"]);

    // Rejects a compression bomb in the root .txt file (> MAX_ROOT_REPORT_BYTES = 4 MiB)
    const rootBomb = zipSync(
      {
        "bomba.txt": new Uint8Array(MAX_ROOT_REPORT_BYTES + 1024),
        "partida/estado.json": enc.encode("{}"),
      },
      { level: 6 },
    );
    expect(() => safeUnzipSaveEntries(rootBomb, { includeRootReport: true })).toThrow(/tamaño máximo/);
  });

  test("normaliza symlinks absolutos internos a relativos al guardar y omite symlinks externos sin romper el .zip", async () => {
    const { inspectSaveZipForGrading, normalizeSymlinkTargetForSave } = await import(
      "../../web/src/domain/zipArchiveCodec"
    );

    expect(
      normalizeSymlinkTargetForSave(
        "sotano/armeria/camara/portal",
        "/home/esther/terminales y mazmorras/entrada/capilla/patio/aviario/salon",
      ),
    ).toBe("../../../capilla/patio/aviario/salon");
    expect(
      normalizeSymlinkTargetForSave(
        "cellar/armoury/chamber/portal",
        "/home/hugo/dungeons and terminals/entrance/chapel/courtyard/aviary/hall",
      ),
    ).toBe("../../../chapel/courtyard/aviary/hall");
    expect(normalizeSymlinkTargetForSave("portal", "/home/esther/terminales y mazmorras/entrada")).toBe(".");
    expect(normalizeSymlinkTargetForSave("sotano/link", "/etc/passwd")).toBeNull();
    expect(normalizeSymlinkTargetForSave("sotano/link", "../../../../etc/shadow")).toBeNull();
    expect(
      normalizeSymlinkTargetForSave(
        "sotano/link",
        "/home/esther/terminales y mazmorras/entrada/../../../../etc/passwd",
      ),
    ).toBeNull();

    // buildSaveZip converts internal absolute symlinks to relative ones and drops external ones (/etc/passwd)
    const tar = buildPosixTar([
      { name: "terminales y mazmorras", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada/sotano", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada/sotano/armeria", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      { name: "terminales y mazmorras/entrada/sotano/armeria/camara", type: "dir", mode: 0o755, content: new Uint8Array(0) },
      {
        name: "terminales y mazmorras/entrada/sotano/armeria/camara/portal",
        type: "symlink",
        mode: 0o777,
        content: new Uint8Array(0),
        linkTarget: "/home/esther/terminales y mazmorras/entrada/capilla/patio/aviario/salon",
      },
      {
        name: "terminales y mazmorras/entrada/malo",
        type: "symlink",
        mode: 0o777,
        content: new Uint8Array(0),
        linkTarget: "/etc/passwd",
      },
      { name: ".bash_history", type: "file", mode: 0o600, content: enc.encode("ls\n") },
      { name: ".bashcrawl_session.env", type: "file", mode: 0o644, content: enc.encode("I=\nHP=15\n") },
    ]);

    const built = await buildSaveZip({
      student: { firstName: "Enrique", lastName: "Cido", group: "4º ESO A" },
      audit: { ...createSampleAudit(), checkpointTarGzBytes: gzipSync(tar) },
      sessionStartedAtIso: "2026-12-08T09:00:00.000Z",
      savedAtIso: "2026-12-08T09:30:00.000Z",
      priorTranscript: "",
      currentRawTranscript: "ls\n",
    });

    // Both parseSaveZip (resume) and inspectSaveZipForGrading (grader) accept the resulting .zip
    const resumed = await parseSaveZip(built.zipBytes);
    const portalEntry = resumed.state.posixManifest.find((m) => m.path === "sotano/armeria/camara/portal");
    expect(portalEntry?.linkTarget).toBe("../../../capilla/patio/aviario/salon");
    expect(resumed.state.posixManifest.some((m) => m.path === "malo")).toBe(false);

    // For a legacy .zip that still contains an external symlink in estado.json:
    // parseSaveZip keeps rejecting it (strict), whereas inspectSaveZipForGrading skips it with a warning without breaking grading
    const legacyEntries = unzipSync(built.zipBytes);
    const legacyState = JSON.parse(dec.decode(legacyEntries["partida/estado.json"]!));
    legacyState.posixManifest.push({ path: "escape", type: "symlink", mode: 0o777, linkTarget: "/etc/hosts" });
    legacyEntries["partida/estado.json"] = enc.encode(JSON.stringify(legacyState));
    const legacyZip = zipSync(legacyEntries);

    await expect(parseSaveZip(legacyZip)).rejects.toMatchObject({ code: "zip_err_invalid_manifest_path" });
    const inspected = await inspectSaveZipForGrading(legacyZip);
    expect(inspected.skippedUnsafeSymlinks).toEqual(["escape -> /etc/hosts"]);
    expect(inspected.effectivePosixManifest.some((m) => m.path === "escape")).toBe(false);
    expect(inspected.effectivePosixManifest.some((m) => m.path === "sotano/armeria/camara/portal")).toBe(true);
  });

  test("rechaza estado.json con tipos manipulados lanzando SaveZipError('zip_err_incompatible_format') en lugar de TypeError", async () => {
    const { SaveZipError, isValidSavedGameStateJson } = await import("../../web/src/domain/zipArchiveCodec");

    const validBase = {
      formatVersion: 1,
      app: "Terminales y Mazmorras",
      difficulty: "easy",
      lang: "es",
      student: { firstName: "Dolores", lastName: "Fuertes", group: "4ESO-A" },
      sessionStartedAtIso: "2026-12-08T10:00:00.000Z",
      savedAtIso: "2026-12-08T10:15:00.000Z",
      priorTranscript: "",
      posixManifest: [{ path: "", type: "dir", mode: 0o755 }],
      integritySha256: "a".repeat(64),
    };
    expect(isValidSavedGameStateJson(validBase)).toBe(true);

    const invalidPayloads: unknown[] = [
      null,
      [],
      { ...validBase, student: { firstName: { evil: 1 }, lastName: "Fuertes", group: "4ESO-A" } },
      { ...validBase, student: { firstName: "Dolores", lastName: "Fuertes", group: 123 } },
      { ...validBase, difficulty: "ultra" },
      { ...validBase, lang: "de" },
      { ...validBase, sessionStartedAtIso: 12345 },
      { ...validBase, priorTranscript: ["no"] },
      { ...validBase, posixManifest: [{ path: 42, type: "file", mode: 0o644 }] },
      { ...validBase, posixManifest: [{ path: "x", type: "fifo", mode: 0o644 }] },
      { ...validBase, posixManifest: [{ path: "x", type: "file", mode: -1 }] },
      { ...validBase, posixManifest: [{ path: "x", type: "symlink", mode: 0o777, linkTarget: 999 }] },
    ];

    for (const payload of invalidPayloads) {
      expect(isValidSavedGameStateJson(payload)).toBe(false);
      const craftedZip = zipSync({ "partida/estado.json": enc.encode(JSON.stringify(payload)) });
      await expect(parseSaveZip(craftedZip)).rejects.toBeInstanceOf(SaveZipError);
      await expect(parseSaveZip(craftedZip)).rejects.toMatchObject({ code: "zip_err_incompatible_format" });
    }
  });
});
