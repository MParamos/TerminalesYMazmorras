/**
 * @file Generates `alpine/rootfs-overlay/usr/local/lib/bashcrawl/locales.generated.sh`
 * from the single source of truth in `shared/gameManifest.ts`.
 *
 * Keeping guest Bash localization tables generated from TypeScript guarantees
 * 100% parity between the in-VM audit daemon (`progress.sh` / `restore.sh`)
 * and the browser-side progress evaluator (`web/src/domain/progressEvaluator.ts`).
 */

import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  GAME_MANIFEST,
  SUPPORTED_LANGS,
  getAllEntradaPrefixes,
  getAllGameDirNames,
  getRoomDiskName,
  type SupportedLang,
} from "../shared/gameManifest";

/** Absolute path to the repository root. */
export const PROJECT_ROOT = resolve(import.meta.dir, "..");
/** Output path for the auto-generated Bash localization helper library. */
export const GENERATED_LOCALES_PATH = join(
  PROJECT_ROOT,
  "alpine/rootfs-overlay/usr/local/lib/bashcrawl/locales.generated.sh",
);

/** Safely single-quotes an arbitrary string for POSIX/Bash shell emission. */
function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Emits `bashcrawl_resolve_lang_names()` mapping a language code to canonical directory names. */
function renderResolveLangNames(): string {
  const lines: string[] = [
    "bashcrawl_resolve_lang_names() {",
    '    local _in_lang="${1:-es}"',
    '    local _out_lang="$2"',
    '    local _out_game_dir="$3"',
    '    local _out_entrada="$4"',
    '    case "$_in_lang" in',
  ];

  for (const lang of SUPPORTED_LANGS) {
    if (lang === "es") continue;
    const spec = GAME_MANIFEST.langs[lang];
    lines.push(`        ${lang})`);
    lines.push(`            printf -v "$_out_lang" '%s' ${shQuote(lang)}`);
    lines.push(`            printf -v "$_out_game_dir" '%s' ${shQuote(spec.gameDir)}`);
    lines.push(`            printf -v "$_out_entrada" '%s' ${shQuote(spec.entradaDir)}`);
    lines.push("            ;;");
  }

  const esSpec = GAME_MANIFEST.langs.es;
  lines.push("        *)");
  lines.push(`            printf -v "$_out_lang" '%s' 'es'`);
  lines.push(`            printf -v "$_out_game_dir" '%s' ${shQuote(esSpec.gameDir)}`);
  lines.push(`            printf -v "$_out_entrada" '%s' ${shQuote(esSpec.entradaDir)}`);
  lines.push("            ;;");
  lines.push("    esac");
  lines.push("}");
  return lines.join("\n");
}

/** Emits `bashcrawl_clean_all_game_dirs()` removing every known localized game root folder. */
function renderCleanAllGameDirs(): string {
  const dirs = getAllGameDirNames();
  const args = dirs.map((d) => `        "$home_dir/"${shQuote(d)}`).join(" \\\n");
  return [
    "bashcrawl_clean_all_game_dirs() {",
    '    local home_dir="$1"',
    "    /bin/rm -rf \\",
    args,
    "}",
  ].join("\n");
}

/** Emits `bashcrawl_detect_unpacked_entrada()` detecting canonical or legacy entry directories in an unpacked save. */
function renderDetectUnpackedEntrada(): string {
  const prefixes = getAllEntradaPrefixes();
  const lines: string[] = [
    "bashcrawl_detect_unpacked_entrada() {",
    '    local _out_lang="$1"',
    '    local _out_found="$2"',
    '    local unpack_root="$3"',
  ];

  prefixes.forEach((entry, idx) => {
    const kw = idx === 0 ? "if" : "elif";
    lines.push(`    ${kw} [ -d "$unpack_root/"${shQuote(entry.entradaPrefix)} ]; then`);
    lines.push(`        printf -v "$_out_lang" '%s' ${shQuote(entry.lang)}`);
    lines.push(`        printf -v "$_out_found" '%s' "$unpack_root/"${shQuote(entry.entradaPrefix)}`);
  });

  lines.push("    else");
  lines.push("        return 1");
  lines.push("    fi");
  lines.push("    return 0");
  lines.push("}");
  return lines.join("\n");
}

/** Emits `bashcrawl_remap_saved_pwd()` rewriting a saved working directory onto the active user's entry path. */
function renderRemapSavedPwd(): string {
  const prefixes = getAllEntradaPrefixes();
  const exactPattern = prefixes
    .map((p) => `*/${shQuote(p.gameDir)}/${shQuote(p.entradaDir)}`)
    .join("|");

  const lines: string[] = [
    "bashcrawl_remap_saved_pwd() {",
    '    local target_pwd="$1"',
    '    local current_entrada="$2"',
    '    local _out_var="$3"',
    '    local remapped="$target_pwd"',
    '    case "$target_pwd" in',
    `        ${exactPattern})`,
    '            remapped="$current_entrada"',
    "            ;;",
  ];

  for (const p of prefixes) {
    lines.push(`        */${shQuote(p.gameDir)}/${shQuote(p.entradaDir)}/*)`);
    lines.push(`            remapped="$current_entrada/\${target_pwd#*/${p.entradaPrefix}/}"`);
    lines.push("            ;;");
  }

  lines.push("    esac");
  lines.push(`    printf -v "$_out_var" '%s' "$remapped"`);
  lines.push("}");
  return lines.join("\n");
}

/** Formats the variable assignments for a single language branch of Easy Mode. */
function renderEasyCaseBody(lang: SupportedLang): string {
  const f = GAME_MANIFEST.easyFiles[lang];
  const pasillo = getRoomDiskName("easy", "pasillo", lang);
  const salaVacia = getRoomDiskName("easy", "pasillo/sala_vacia", lang);
  const galeria = getRoomDiskName("easy", "galeria", lang);
  const secreto = getRoomDiskName("easy", "secreto", lang);

  return [
    `            ez_trampa=${shQuote(f.trampa)}; ez_refugio=${shQuote(f.refugio)}; ez_pasillo=${shQuote(pasillo)}; ez_sala_vacia=${shQuote(salaVacia)}`,
    `            ez_cofre_out=${shQuote(f.cofreOut)}; ez_galeria=${shQuote(galeria)}; ez_cuadro=${shQuote(f.cuadro)}; ez_llave=${shQuote(f.llave)}`,
    `            ez_secreto=${shQuote(secreto)}; ez_clave=${shQuote(f.clave)}; ez_firma_name=${shQuote(f.firmaName)}; ez_victoria=${shQuote(f.victoria)}; ez_sig_pat=${shQuote(f.sigPattern)}`,
  ].join("\n");
}

/** Emits `bashcrawl_load_easy_locale_names()` populating localized Easy Mode filenames and rooms. */
function renderLoadEasyLocaleNames(): string {
  const lines: string[] = [
    "bashcrawl_load_easy_locale_names() {",
    '    local lang="${1:-es}"',
    '    case "$lang" in',
  ];

  for (const lang of SUPPORTED_LANGS) {
    if (lang === "es") continue;
    lines.push(`        ${lang})`);
    lines.push(renderEasyCaseBody(lang));
    lines.push("            ;;");
  }

  lines.push("        *)");
  lines.push(renderEasyCaseBody("es"));
  lines.push("            ;;");
  lines.push("    esac");
  lines.push("}");
  return lines.join("\n");
}

/** Formats the variable assignments for a single language branch of Hard Mode. */
function renderHardCaseBody(lang: SupportedLang): string {
  const f = GAME_MANIFEST.hardFiles[lang];
  const inv = GAME_MANIFEST.hardInventory[lang];
  const r = (id: string) => shQuote(getRoomDiskName("hard", id, lang));

  return [
    `            d_sot=${r("sotano")}; d_arm=${r("sotano/armeria")}; d_cam=${r("sotano/armeria/camara")}`,
    `            d_cap=${r("capilla")}; d_pat=${r("capilla/patio")}; d_avi=${r("capilla/patio/aviario")}; d_sal=${r("capilla/patio/aviario/salon")}; d_bib=${r("capilla/patio/aviario/salon/biblioteca")}`,
    `            d_bov=${r("boveda")}; d_for=${r("boveda/fortaleza")}; d_viv=${r("boveda/fortaleza/vivero")}; d_lab=${r("boveda/fortaleza/vivero/laboratorio")}`,
    `            d_gri=${r("grieta")}; d_are=${r("grieta/arena")}; d_fos=${r("grieta/arena/foso")}; d_agu=${r("grieta/aguja")}; d_ent=${r("grieta/aguja/entresuelo")}; d_asc=${r("grieta/aguja/entresuelo/ascensor")}; d_sat=${r("grieta/aguja/entresuelo/ascensor/satelite")}`,
    `            f_l1=${shQuote(f.loot1)}; f_l2=${shQuote(f.loot2)}; f_l3=${shQuote(f.loot3)}; f_l4=${shQuote(f.loot4)}`,
    `            f_mural=${shQuote(f.mural)}; f_bomba=${shQuote(f.bomba)}; f_nota=${shQuote(f.nota)}; f_pedazos=${shQuote(f.pedazos)}; f_despojos=${shQuote(f.despojos)}`,
    `            f_orbe2=${shQuote(f.orbe2)}; f_orbe3=${shQuote(f.orbe3)}; f_pocion=${shQuote(f.pocion)}; f_tambor=${shQuote(f.tambor)}; f_mago=${shQuote(f.mago)}; f_fin=${shQuote(f.fin)}`,
    `            f_armadura=${shQuote(f.armadura)}; f_robot_win=${shQuote(f.robotWin)}; f_robot_dead=${shQuote(f.robotDead)}; f_pinguino_fed=${shQuote(f.pinguinoFed)}`,
    `            i_harapos=${shQuote(inv.harapos)}; i_pescado=${shQuote(inv.pescado)}; i_cristal=${shQuote(inv.cristal)}; i_armadura=${shQuote(inv.armadura)}`,
    `            sig_pat=${shQuote(f.sigPattern)}`,
  ].join("\n");
}

/** Emits `bashcrawl_load_hard_locale_names()` populating localized Hard Mode filenames, rooms, and items. */
function renderLoadHardLocaleNames(): string {
  const lines: string[] = [
    "bashcrawl_load_hard_locale_names() {",
    '    local lang="${1:-es}"',
    '    case "$lang" in',
  ];

  for (const lang of SUPPORTED_LANGS) {
    if (lang === "es") continue;
    lines.push(`        ${lang})`);
    lines.push(renderHardCaseBody(lang));
    lines.push("            ;;");
  }

  lines.push("        *)");
  lines.push(renderHardCaseBody("es"));
  lines.push("            ;;");
  lines.push("    esac");
  lines.push("}");
  return lines.join("\n");
}

/** Renders the complete contents of `locales.generated.sh` deterministically from `GAME_MANIFEST`. */
export function renderGuestLocalesScript(): string {
  return [
    "#!/bin/bash",
    "# AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.",
    "# Single source of truth: shared/gameManifest.ts",
    "# Regenerate with: bun run generate:locales",
    "",
    renderResolveLangNames(),
    "",
    renderCleanAllGameDirs(),
    "",
    renderDetectUnpackedEntrada(),
    "",
    renderRemapSavedPwd(),
    "",
    renderLoadEasyLocaleNames(),
    "",
    renderLoadHardLocaleNames(),
    "",
  ].join("\n");
}

if (import.meta.main) {
  const content = renderGuestLocalesScript();
  writeFileSync(GENERATED_LOCALES_PATH, content, "utf8");
  console.log(`[generate-guest-locales] Generado ${GENERATED_LOCALES_PATH} (${content.length} bytes).`);
}
