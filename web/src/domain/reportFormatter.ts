/**
 * Plain-text submission report formatter and delivery filename utilities.
 *
 * Generates the localized `<Prefix>_<First>_<Last>.txt` report bundled at the root
 * of every saved `.zip` archive, combining session metadata, automatic audit results,
 * final directory tree, `.bash_history`, and merged ANSI-cleaned console transcript.
 */

import { GAME_MANIFEST } from "../../../shared/gameManifest";
import { cleanAnsiTranscript } from "./ansiCleaner";
import { buildPosixUsername } from "./studentIdentity";
import type { AuditReport, StudentProfile, SupportedLang } from "./types";

/**
 * Strips diacritics and replaces non-alphanumeric runs with underscores to produce
 * a portable ASCII filename slug, falling back to `"Aventurero"` if empty.
 */
export function sanitizeFileSlug(text: string): string {
  const cleaned = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "Aventurero";
}

/** Default filename prefix used for delivery `.zip` and `.txt` artifacts when no localized prefix is supplied. */
export const DEFAULT_DELIVERY_PREFIX = "Terminales_Y_Mazmorras";

/** Builds the extensionless base filename `<filePrefix>_<firstName>_<lastName>` for save and report exports. */
export function buildDeliveryBaseName(student: StudentProfile, filePrefix = DEFAULT_DELIVERY_PREFIX): string {
  const cleanPrefix = filePrefix.trim() ? sanitizeFileSlug(filePrefix) : DEFAULT_DELIVERY_PREFIX;
  const first = sanitizeFileSlug(student.firstName);
  const last = sanitizeFileSlug(student.lastName);
  return `${cleanPrefix}_${first}_${last}`;
}

const RESUME_BANNER_BY_LANG: Readonly<Record<SupportedLang, string>> = {
  es: "--- SESIÓN REANUDADA ---",
  en: "--- RESUMED SESSION ---",
  fr: "--- SESSION REPRISE ---",
};

/**
 * Cleans ANSI sequences from `currentRawTranscript` and appends it to `priorTranscript`
 * separated by a localized resumed-session banner when both segments are non-empty.
 */
export function mergeTranscripts(
  priorTranscript: string,
  currentRawTranscript: string,
  lang: SupportedLang = "es",
): string {
  const currentClean = cleanAnsiTranscript(currentRawTranscript);
  const priorClean = priorTranscript.trim();
  if (!priorClean) return currentClean;
  if (!currentClean) return priorClean;
  return `${priorClean}\n\n${RESUME_BANNER_BY_LANG[lang]}\n\n${currentClean}`;
}

interface ReportLocaleStrings {
  readonly appTitleUpper: string;
  readonly headerSubtitle: string;
  readonly okTag: string;
  readonly pendingTag: string;
  readonly yesWord: string;
  readonly noWord: string;
  readonly emptyWord: string;
  readonly difficultyEasyLabel: string;
  readonly difficultyHardLabel: string;
  readonly labelStudent: string;
  readonly labelGroup: string;
  readonly labelUser: string;
  readonly labelDifficulty: string;
  readonly labelSessionStart: string;
  readonly labelSavedAt: string;
  readonly labelPrivacy: string;
  readonly privacyText: string;
  readonly section1Title: string;
  readonly section2Title: string;
  readonly section3Title: string;
  readonly section4Title: string;
  readonly emptyHistory: string;
  readonly emptyTree: string;
  readonly emptyTranscript: string;
  readonly entradaDir: string;
  readonly easySectionTitle: string;
  readonly easyMilestones: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  readonly easySigHeader: string;
  readonly easySigPending: string;
  readonly easySigFileLabel: string;
  readonly easySigContentLabel: string;
  readonly hardLootHeader: string;
  readonly hardLootLabels: readonly [string, string, string, string];
  readonly hardLootMoved: string;
  readonly hardLootCopied: string;
  readonly hardLootPending: string;
  readonly hardMuralHeader: string;
  readonly hardMuralName: string;
  readonly hardMuralOk: string;
  readonly hardMuralMoved: string;
  readonly hardMuralPending: string;
  readonly hardBombsHeader: string;
  readonly hardBombsOk: string;
  readonly hardBombsRemaining: (count: number) => string;
  readonly hardSigHeader: string;
  readonly hardSigPending: string;
  readonly hardMilestonesHeader: string;
  readonly hardMilestoneLines: {
    readonly capilla: string;
    readonly boveda: string;
    readonly nota: string;
    readonly estatua: string;
    readonly harapos: string;
    readonly pinguino: string;
    readonly monstruo: string;
    readonly vidrio: string;
    readonly orbes: (o2: string, o3: string) => string;
    readonly pocion: string;
    readonly firmaBib: string;
    readonly firmaLab: string;
    readonly firmaFoso: string;
    readonly tambor: string;
    readonly foso: (mago: string, fin: string) => string;
    readonly armadura: string;
    readonly portalCamara: string;
    readonly portalGrieta: string;
    readonly robot: (detail: string) => string;
    readonly robotDead: string;
    readonly robotWin: string;
    readonly robotReady: string;
    readonly robotNone: string;
  };
}

const REPORT_LOCALE: Readonly<Record<SupportedLang, ReportLocaleStrings>> = {
  es: {
    appTitleUpper: "TERMINALES Y MAZMORRAS",
    headerSubtitle: "INFORME DE PROGRESO / ENTREGA",
    okTag: "[OK]",
    pendingTag: "[PENDIENTE]",
    yesWord: "sí",
    noWord: "no",
    emptyWord: "(vacío)",
    difficultyEasyLabel: "Modo fácil (10 hitos)",
    difficultyHardLabel: "Modo difícil (25 hitos)",
    labelStudent: "Alumno/a:",
    labelGroup: "Grupo / Curso:",
    labelUser: "Usuario terminal:",
    labelDifficulty: "Dificultad:",
    labelSessionStart: "Inicio de sesión:",
    labelSavedAt: "Fecha de guardado:",
    labelPrivacy: "Privacidad:",
    privacyText: "Generado 100% en local (navegador del alumno).",
    section1Title: "1. RESUMEN DE AUDITORÍA AUTOMÁTICA",
    section2Title: `2. ÁRBOL FINAL DE DIRECTORIOS (${GAME_MANIFEST.langs.es.entradaDir}/)`,
    section3Title: "3. HISTORIAL DE COMANDOS (.bash_history)",
    section4Title: "4. TRANSCRIPCIÓN COMPLETA DE LA CONSOLA",
    emptyHistory: "  (Sin comandos registrados en .bash_history)",
    emptyTree: "(Árbol no disponible)",
    emptyTranscript: "(Sin salida registrada)",
    entradaDir: GAME_MANIFEST.langs.es.entradaDir,
    easySectionTitle: "Hitos del Modo Fácil (10 objetivos):",
    easyMilestones: [
      `1. Eliminar ${GAME_MANIFEST.easyFiles.es.trampa} en ${GAME_MANIFEST.langs.es.entradaDir}/ (rm)`,
      `2. Crear la carpeta ${GAME_MANIFEST.easyFiles.es.refugio}/ en ${GAME_MANIFEST.langs.es.entradaDir}/ (mkdir)`,
      "3. Eliminar la carpeta vacía pasillo/sala_vacia/ (rmdir)",
      `4. Abrir el cofre ejecutando ./${GAME_MANIFEST.easyFiles.es.cofreExec} en pasillo/`,
      `5. Copiar galeria/${GAME_MANIFEST.easyFiles.es.cuadro} a ${GAME_MANIFEST.langs.es.entradaDir}/ conservando el original (cp)`,
      `6. Mover galeria/${GAME_MANIFEST.easyFiles.es.llave} a ${GAME_MANIFEST.langs.es.entradaDir}/ (mv)`,
      "7. Descubrir .secreto/ y renombrarla a secreto/ (ls -a y mv)",
      `8. Leer ${GAME_MANIFEST.easyFiles.es.pista} (cat) y crear ${GAME_MANIFEST.easyFiles.es.clave} con la palabra secreta`,
      `9. Crear archivo de firma (${GAME_MANIFEST.easyFiles.es.firmaName})`,
      `10. Completar el reto final ejecutando ./${GAME_MANIFEST.easyFiles.es.guardianExec}`,
    ],
    easySigHeader: `Firma del alumno/a (${GAME_MANIFEST.easyFiles.es.firmaName}):`,
    easySigPending: `  [PENDIENTE] No se ha encontrado ${GAME_MANIFEST.easyFiles.es.firmaName} con contenido.`,
    easySigFileLabel: "Archivo:",
    easySigContentLabel: "Contenido:",
    hardLootHeader: `Botines (mv hacia ${GAME_MANIFEST.langs.es.entradaDir}/):`,
    hardLootLabels: [
      `${GAME_MANIFEST.hardFiles.es.loot1} (Armería)`,
      `${GAME_MANIFEST.hardFiles.es.loot2} (Aviario)`,
      `${GAME_MANIFEST.hardFiles.es.loot3} (Fortaleza)`,
      `${GAME_MANIFEST.hardFiles.es.loot4} (Aguja)`,
    ],
    hardLootMoved: `Movido correctamente a ${GAME_MANIFEST.langs.es.entradaDir}/`,
    hardLootCopied: `Copiado en ${GAME_MANIFEST.langs.es.entradaDir}/, pero sigue existiendo en su origen (debía moverse con mv)`,
    hardLootPending: `Todavía no movido a ${GAME_MANIFEST.langs.es.entradaDir}/`,
    hardMuralHeader: `Mensaje mural (cp hacia ${GAME_MANIFEST.langs.es.entradaDir}/):`,
    hardMuralName: GAME_MANIFEST.hardFiles.es.mural,
    hardMuralOk: `Copiado a ${GAME_MANIFEST.langs.es.entradaDir}/ manteniendo el original en camara/`,
    hardMuralMoved: `En ${GAME_MANIFEST.langs.es.entradaDir}/, pero falta el original en camara/ (debía copiarse con cp)`,
    hardMuralPending: `No copiado aún a ${GAME_MANIFEST.langs.es.entradaDir}/`,
    hardBombsHeader: `Bombas (rm ${GAME_MANIFEST.hardFiles.es.bomba}):`,
    hardBombsOk: `  [OK] Todas las bombas (${GAME_MANIFEST.hardFiles.es.bomba}) han sido desactivadas.`,
    hardBombsRemaining: (count) => `  [PENDIENTE] Quedan ${count} bomba(s) sin desactivar:`,
    hardSigHeader: 'Firma en la mazmorra (cat > "Nombre Apellidos estuvo aquí"):',
    hardSigPending: "  [PENDIENTE] No se ha encontrado ningún archivo de firma (*estuvo aquí*).",
    hardMilestonesHeader: "Hitos de exploración y juego:",
    hardMilestoneLines: {
      capilla: ".capilla revelada (renombrada a capilla)",
      boveda: ".boveda revelada (renombrada a boveda)",
      nota: ".nota revelada (renombrada a nota)",
      estatua: "Estatua destruida (pedazos en camara/)",
      harapos: "Harapos y pescado añadidos al inventario ($I)",
      pinguino: "Pingüino alimentado y pescado borrado de $I",
      monstruo: "Monstruo derrotado (despojos en salon/)",
      vidrio: "Cristal de hielo colocado en vidrio y borrado de $I",
      orbes: (o2, o3) => `Orbes duplicados en fortaleza/ (orbe2=${o2}, orbe3=${o3})`,
      pocion: "Poción copiada (desde sotano/armeria) al vivero/",
      firmaBib: "Firma dejada en la biblioteca/",
      firmaLab: "Firma dejada en el laboratorio/",
      firmaFoso: "Firma dejada en el foso/",
      tambor: "Tambor eliminado en foso/",
      foso: (mago, fin) => `Enfrentamiento final en foso/ (mago-oscuro=${mago}, fin=${fin})`,
      armadura: "Armadura obtenida en .grieta/ y guardada en $I",
      portalCamara: "Portal creado en la cámara (ln -s hacia el salón)",
      portalGrieta: "Portal creado en el salón hacia la grieta (ln -s)",
      robot: (detail) => `Robot ensamblado en .satelite/ (${detail})`,
      robotDead: "el robot abatió al alumno",
      robotWin: "robot derrotado",
      robotReady: "ejecutable listo",
      robotNone: "sin enfrentamiento",
    },
  },
  en: {
    appTitleUpper: "DUNGEONS & TERMINALS",
    headerSubtitle: "PROGRESS / SUBMISSION REPORT",
    okTag: "[OK]",
    pendingTag: "[PENDING]",
    yesWord: "yes",
    noWord: "no",
    emptyWord: "(empty)",
    difficultyEasyLabel: "Easy mode (10 milestones)",
    difficultyHardLabel: "Hard mode (25 milestones)",
    labelStudent: "Student:",
    labelGroup: "Group / Class:",
    labelUser: "Terminal user:",
    labelDifficulty: "Difficulty:",
    labelSessionStart: "Session start:",
    labelSavedAt: "Saved at:",
    labelPrivacy: "Privacy:",
    privacyText: "Generated 100% locally (student's browser).",
    section1Title: "1. AUTOMATIC AUDIT SUMMARY",
    section2Title: `2. FINAL DIRECTORY TREE (${GAME_MANIFEST.langs.en.entradaDir}/)`,
    section3Title: "3. COMMAND HISTORY (.bash_history)",
    section4Title: "4. FULL CONSOLE TRANSCRIPT",
    emptyHistory: "  (No commands recorded in .bash_history)",
    emptyTree: "(Tree not available)",
    emptyTranscript: "(No output recorded)",
    entradaDir: GAME_MANIFEST.langs.en.entradaDir,
    easySectionTitle: "Easy Mode Milestones (10 objectives):",
    easyMilestones: [
      `1. Remove ${GAME_MANIFEST.easyFiles.en.trampa} in ${GAME_MANIFEST.langs.en.entradaDir}/ (rm)`,
      `2. Create the ${GAME_MANIFEST.easyFiles.en.refugio}/ folder in ${GAME_MANIFEST.langs.en.entradaDir}/ (mkdir)`,
      "3. Remove the empty folder corridor/empty_room/ (rmdir)",
      `4. Open the chest by running ./${GAME_MANIFEST.easyFiles.en.cofreExec} in corridor/`,
      `5. Copy gallery/${GAME_MANIFEST.easyFiles.en.cuadro} to ${GAME_MANIFEST.langs.en.entradaDir}/ keeping the original (cp)`,
      `6. Move gallery/${GAME_MANIFEST.easyFiles.en.llave} to ${GAME_MANIFEST.langs.en.entradaDir}/ (mv)`,
      "7. Discover .secret/ and rename it to secret/ (ls -a and mv)",
      `8. Read ${GAME_MANIFEST.easyFiles.en.pista} (cat) and create ${GAME_MANIFEST.easyFiles.en.clave} with the secret word`,
      `9. Create signature file (${GAME_MANIFEST.easyFiles.en.firmaName})`,
      `10. Complete the final challenge by running ./${GAME_MANIFEST.easyFiles.en.guardianExec}`,
    ],
    easySigHeader: `Student signature (${GAME_MANIFEST.easyFiles.en.firmaName}):`,
    easySigPending: `  [PENDING] No non-empty ${GAME_MANIFEST.easyFiles.en.firmaName} found.`,
    easySigFileLabel: "File:",
    easySigContentLabel: "Content:",
    hardLootHeader: `Loot (mv to ${GAME_MANIFEST.langs.en.entradaDir}/):`,
    hardLootLabels: [
      `${GAME_MANIFEST.hardFiles.en.loot1} (Armoury)`,
      `${GAME_MANIFEST.hardFiles.en.loot2} (Aviary)`,
      `${GAME_MANIFEST.hardFiles.en.loot3} (Stronghold)`,
      `${GAME_MANIFEST.hardFiles.en.loot4} (Spire)`,
    ],
    hardLootMoved: `Moved cleanly to ${GAME_MANIFEST.langs.en.entradaDir}/`,
    hardLootCopied: `Copied to ${GAME_MANIFEST.langs.en.entradaDir}/, but still present at origin (should be moved with mv)`,
    hardLootPending: `Not moved to ${GAME_MANIFEST.langs.en.entradaDir}/ yet`,
    hardMuralHeader: `Wall message (cp to ${GAME_MANIFEST.langs.en.entradaDir}/):`,
    hardMuralName: GAME_MANIFEST.hardFiles.en.mural,
    hardMuralOk: `Copied to ${GAME_MANIFEST.langs.en.entradaDir}/ keeping the original in chamber/`,
    hardMuralMoved: `In ${GAME_MANIFEST.langs.en.entradaDir}/, but missing original in chamber/ (should be copied with cp)`,
    hardMuralPending: `Not copied to ${GAME_MANIFEST.langs.en.entradaDir}/ yet`,
    hardBombsHeader: `Bombs (rm ${GAME_MANIFEST.hardFiles.en.bomba}):`,
    hardBombsOk: `  [OK] All bombs (${GAME_MANIFEST.hardFiles.en.bomba}) have been defused.`,
    hardBombsRemaining: (count) => `  [PENDING] ${count} bomb(s) remaining:`,
    hardSigHeader: 'Dungeon signature (cat > "First Last was here"):',
    hardSigPending: "  [PENDING] No signature file (*was here*) found.",
    hardMilestonesHeader: "Exploration and game milestones:",
    hardMilestoneLines: {
      capilla: ".chapel revealed (renamed to chapel)",
      boveda: ".vault revealed (renamed to vault)",
      nota: ".note revealed (renamed to note)",
      estatua: "Statue destroyed (pieces in chamber/)",
      harapos: "Rags and fish added to inventory ($I)",
      pinguino: "Penguin fed and fish removed from $I",
      monstruo: "Monster defeated (carcass in hall/)",
      vidrio: "Ice crystal placed on glass and crystal removed from $I",
      orbes: (o2, o3) => `Orbs duplicated in stronghold/ (orb2=${o2}, orb3=${o3})`,
      pocion: "Potion copied (from cellar/armoury) to nursery/",
      firmaBib: "Signature left in library/",
      firmaLab: "Signature left in lab/",
      firmaFoso: "Signature left in pit/",
      tambor: "Drum removed in pit/",
      foso: (mago, fin) => `Final battle in pit/ (dark-mage=${mago}, end=${fin})`,
      armadura: "Armour obtained in .rift/ and stored in $I",
      portalCamara: "Portal created in chamber (ln -s to hall)",
      portalGrieta: "Portal created in hall to rift (ln -s)",
      robot: (detail) => `Robot assembled in .satellite/ (${detail})`,
      robotDead: "the robot defeated the student",
      robotWin: "robot defeated",
      robotReady: "executable ready",
      robotNone: "no encounter yet",
    },
  },
  fr: {
    appTitleUpper: "DONJONS ET TERMINAUX",
    headerSubtitle: "RAPPORT DE PROGRESSION / RENDU",
    okTag: "[OK]",
    pendingTag: "[EN ATTENTE]",
    yesWord: "oui",
    noWord: "non",
    emptyWord: "(vide)",
    difficultyEasyLabel: "Mode facile (10 jalons)",
    difficultyHardLabel: "Mode difficile (25 jalons)",
    labelStudent: "Élève :",
    labelGroup: "Groupe / Classe :",
    labelUser: "Utilisateur terminal :",
    labelDifficulty: "Difficulté :",
    labelSessionStart: "Début de session :",
    labelSavedAt: "Date de sauvegarde :",
    labelPrivacy: "Confidentialité :",
    privacyText: "Généré 100 % en local (navigateur de l'élève).",
    section1Title: "1. RÉSUMÉ DE L'AUDIT AUTOMATIQUE",
    section2Title: `2. ARBORESCENCE FINALE DES DOSSIERS (${GAME_MANIFEST.langs.fr.entradaDir}/)`,
    section3Title: "3. HISTORIQUE DES COMMANDES (.bash_history)",
    section4Title: "4. TRANSCRIPTION COMPLÈTE DE LA CONSOLE",
    emptyHistory: "  (Aucune commande enregistrée dans .bash_history)",
    emptyTree: "(Arborescence non disponible)",
    emptyTranscript: "(Aucune sortie enregistrée)",
    entradaDir: GAME_MANIFEST.langs.fr.entradaDir,
    easySectionTitle: "Jalons du Mode Facile (10 objectifs) :",
    easyMilestones: [
      `1. Supprimer ${GAME_MANIFEST.easyFiles.fr.trampa} dans ${GAME_MANIFEST.langs.fr.entradaDir}/ (rm)`,
      `2. Créer le dossier ${GAME_MANIFEST.easyFiles.fr.refugio}/ dans ${GAME_MANIFEST.langs.fr.entradaDir}/ (mkdir)`,
      "3. Supprimer le dossier vide couloir/salle_vide/ (rmdir)",
      `4. Ouvrir le coffre en exécutant ./${GAME_MANIFEST.easyFiles.fr.cofreExec} dans couloir/`,
      `5. Copier galerie/${GAME_MANIFEST.easyFiles.fr.cuadro} vers ${GAME_MANIFEST.langs.fr.entradaDir}/ en gardant l'original (cp)`,
      `6. Déplacer galerie/${GAME_MANIFEST.easyFiles.fr.llave} vers ${GAME_MANIFEST.langs.fr.entradaDir}/ (mv)`,
      "7. Découvrir .secret/ et la renommer en secret/ (ls -a et mv)",
      `8. Lire ${GAME_MANIFEST.easyFiles.fr.pista} (cat) et créer ${GAME_MANIFEST.easyFiles.fr.clave} avec le mot secret`,
      `9. Créer un fichier de signature (${GAME_MANIFEST.easyFiles.fr.firmaName})`,
      `10. Accomplir le défi final en exécutant ./${GAME_MANIFEST.easyFiles.fr.guardianExec}`,
    ],
    easySigHeader: `Signature de l'élève (${GAME_MANIFEST.easyFiles.fr.firmaName}) :`,
    easySigPending: `  [EN ATTENTE] Aucun fichier ${GAME_MANIFEST.easyFiles.fr.firmaName} non vide trouvé.`,
    easySigFileLabel: "Fichier :",
    easySigContentLabel: "Contenu :",
    hardLootHeader: `Butins (mv vers ${GAME_MANIFEST.langs.fr.entradaDir}/) :`,
    hardLootLabels: [
      `${GAME_MANIFEST.hardFiles.fr.loot1} (Armurerie)`,
      `${GAME_MANIFEST.hardFiles.fr.loot2} (Volière)`,
      `${GAME_MANIFEST.hardFiles.fr.loot3} (Forteresse)`,
      `${GAME_MANIFEST.hardFiles.fr.loot4} (Flèche)`,
    ],
    hardLootMoved: `Déplacé correctement vers ${GAME_MANIFEST.langs.fr.entradaDir}/`,
    hardLootCopied: `Copié dans ${GAME_MANIFEST.langs.fr.entradaDir}/, mais toujours présent à l'origine (devait être déplacé avec mv)`,
    hardLootPending: `Pas encore déplacé vers ${GAME_MANIFEST.langs.fr.entradaDir}/`,
    hardMuralHeader: `Message mural (cp vers ${GAME_MANIFEST.langs.fr.entradaDir}/) :`,
    hardMuralName: GAME_MANIFEST.hardFiles.fr.mural,
    hardMuralOk: `Copié dans ${GAME_MANIFEST.langs.fr.entradaDir}/ en conservant l'original dans chambre/`,
    hardMuralMoved: `Dans ${GAME_MANIFEST.langs.fr.entradaDir}/, mais l'original manque dans chambre/ (devait être copié avec cp)`,
    hardMuralPending: `Pas encore copié vers ${GAME_MANIFEST.langs.fr.entradaDir}/`,
    hardBombsHeader: `Bombes (rm ${GAME_MANIFEST.hardFiles.fr.bomba}) :`,
    hardBombsOk: `  [OK] Toutes les bombes (${GAME_MANIFEST.hardFiles.fr.bomba}) ont été désamorcées.`,
    hardBombsRemaining: (count) => `  [EN ATTENTE] Il reste ${count} bombe(s) active(s) :`,
    hardSigHeader: 'Signature dans le donjon (cat > "Prénom Nom était ici") :',
    hardSigPending: "  [EN ATTENTE] Aucun fichier de signature (*était ici*) trouvé.",
    hardMilestonesHeader: "Jalons d'exploration et de jeu :",
    hardMilestoneLines: {
      capilla: ".chapelle révélée (renommée en chapelle)",
      boveda: ".voute révélée (renommée en voute)",
      nota: ".note révélée (renommée en note)",
      estatua: "Statue détruite (morceaux dans chambre/)",
      harapos: "Haillons et poisson ajoutés à l'inventaire ($I)",
      pinguino: "Pingouin nourri et poisson retiré de $I",
      monstruo: "Monstre vaincu (dépouilles dans salon/)",
      vidrio: "Cristal de glace placé sur verre et cristal retiré de $I",
      orbes: (o2, o3) => `Orbes dupliqués dans forteresse/ (orbe2=${o2}, orbe3=${o3})`,
      pocion: "Potion copiée (depuis cave/armurerie) vers serre/",
      firmaBib: "Signature laissée dans bibliotheque/",
      firmaLab: "Signature laissée dans laboratoire/",
      firmaFoso: "Signature laissée dans fosse/",
      tambor: "Tambour supprimé dans fosse/",
      foso: (mago, fin) => `Affrontement final dans fosse/ (mage-noir=${mago}, fin=${fin})`,
      armadura: "Armure obtenue dans .faille/ et gardée dans $I",
      portalCamara: "Portail créé dans chambre (ln -s vers salon)",
      portalGrieta: "Portail créé dans salon vers faille (ln -s)",
      robot: (detail) => `Robot assemblé dans .satellite/ (${detail})`,
      robotDead: "le robot a vaincu l'élève",
      robotWin: "robot vaincu",
      robotReady: "exécutable prêt",
      robotNone: "aucun affrontement",
    },
  },
};

function fmtBool(ok: boolean, loc: ReportLocaleStrings): string {
  return ok ? loc.okTag : loc.pendingTag;
}

function formatMetaRow(label: string, value: string): string {
  return `${label.padEnd(20, " ")}${value}`;
}

/** Input payload required to render a localized plain-text student submission report. */
export interface FormatDeliveryReportParams {
  readonly student: StudentProfile;
  readonly posixUsername?: string;
  readonly difficulty?: AuditReport["difficulty"];
  readonly lang?: SupportedLang;
  readonly audit: AuditReport;
  readonly sessionStartedAtIso: string;
  readonly savedAtIso: string;
  readonly mergedTranscript: string;
}

/**
 * Formats the complete four-section plain-text delivery report in the resolved game locale (`es`, `en`, or `fr`):
 * 1. Automatic audit summary (10 Easy milestones or Hard loot/mural/bombs/signatures/milestones)
 * 2. Final directory tree under the entrance folder
 * 3. Numbered `.bash_history` command log
 * 4. Merged ANSI-cleaned console transcript
 */
export function formatDeliveryReport(params: FormatDeliveryReportParams): string {
  const { student, audit, sessionStartedAtIso, savedAtIso, mergedTranscript } = params;
  const lang: SupportedLang = params.lang ?? audit.lang ?? "es";
  const loc = REPORT_LOCALE[lang] ?? REPORT_LOCALE.es;
  const fullName = `${student.firstName.trim()} ${student.lastName.trim()}`.trim();
  const posixUser = params.posixUsername || buildPosixUsername(student);
  const difficulty = params.difficulty ?? audit.difficulty ?? "hard";
  const difficultyLabel = difficulty === "easy" ? loc.difficultyEasyLabel : loc.difficultyHardLabel;
  const groupLine = student.group.trim() ? `${formatMetaRow(loc.labelGroup, student.group.trim())}\n` : "";

  const historyLines =
    audit.historyCommands.length === 0
      ? loc.emptyHistory
      : audit.historyCommands.map((cmd, idx) => `  ${String(idx + 1).padStart(3, " ")}. ${cmd}`).join("\n");

  let auditSectionLines: string[];

  if (difficulty === "easy") {
    const e = audit.easyMilestones;
    const easyFlags = [
      Boolean(e?.trampaEliminada),
      Boolean(e?.refugioCreado),
      Boolean(e?.salaVaciaEliminada),
      Boolean(e?.cofreAbierto),
      Boolean(e?.cuadroCopiado),
      Boolean(e?.llaveMovida),
      Boolean(e?.secretoVisible),
      Boolean(e?.claveCreada),
      Boolean(e?.firmaCreada) || audit.signatures.length > 0,
      Boolean(e?.guardianCompletado),
    ] as const;

    const sigSection =
      audit.signatures.length === 0
        ? loc.easySigPending
        : audit.signatures
            .map(
              (sig) =>
                `  ${loc.okTag} ${loc.easySigFileLabel} ${loc.entradaDir}/${sig.path}\n       ${loc.easySigContentLabel} ${sig.content.trim() || loc.emptyWord}`,
            )
            .join("\n");

    auditSectionLines = [
      loc.easySectionTitle,
      ...loc.easyMilestones.map((text, idx) => `  ${fmtBool(easyFlags[idx]!, loc)} ${text}`),
      "",
      loc.easySigHeader,
      sigSection,
    ];
  } else {
    const lootStates = [
      audit.loot.loot_1,
      audit.loot.loot_2,
      audit.loot.loot_3,
      audit.loot.loot_4,
    ] as const;

    const lootLines = lootStates.map((st, idx) => {
      const movedCleanly = st.inEntrada && !st.inOrigin;
      const detail = movedCleanly
        ? loc.hardLootMoved
        : st.inEntrada && st.inOrigin
          ? loc.hardLootCopied
          : loc.hardLootPending;
      return `  ${fmtBool(movedCleanly, loc)} ${loc.hardLootLabels[idx]}: ${detail}`;
    });

    const muralOk = audit.mural.inEntrada && audit.mural.inOrigin;
    const muralDetail = muralOk
      ? loc.hardMuralOk
      : audit.mural.inEntrada && !audit.mural.inOrigin
        ? loc.hardMuralMoved
        : loc.hardMuralPending;

    const bombsOk = audit.bombsRemaining.length === 0;
    const bombsSection = bombsOk
      ? loc.hardBombsOk
      : [
          loc.hardBombsRemaining(audit.bombsRemaining.length),
          ...audit.bombsRemaining.map((b) => `    - ${loc.entradaDir}/${b}`),
        ].join("\n");

    const sigSection =
      audit.signatures.length === 0
        ? loc.hardSigPending
        : audit.signatures
            .map(
              (sig) =>
                `  ${loc.okTag} ${loc.easySigFileLabel} ${loc.entradaDir}/${sig.path}\n       ${loc.easySigContentLabel} ${sig.content.trim() || loc.emptyWord}`,
            )
            .join("\n");

    const m = audit.milestones;
    const ml = loc.hardMilestoneLines;
    const yn = (v: boolean) => (v ? loc.yesWord : loc.noWord);
    const robotDetail = m.robotMataAlumno
      ? ml.robotDead
      : m.robotDerrotado
        ? ml.robotWin
        : m.robotEnsamblado
          ? ml.robotReady
          : ml.robotNone;

    const milestoneLines = [
      `  ${fmtBool(m.capillaVisible, loc)} ${ml.capilla}`,
      `  ${fmtBool(m.bovedaVisible, loc)} ${ml.boveda}`,
      `  ${fmtBool(m.notaVisible, loc)} ${ml.nota}`,
      `  ${fmtBool(m.estatuaDestruida, loc)} ${ml.estatua}`,
      `  ${fmtBool(m.haraposRecogidos, loc)} ${ml.harapos}`,
      `  ${fmtBool(m.pinguinoAlimentado, loc)} ${ml.pinguino}`,
      `  ${fmtBool(m.monstruoDerrotado, loc)} ${ml.monstruo}`,
      `  ${fmtBool(m.vidrioBendecido, loc)} ${ml.vidrio}`,
      `  ${fmtBool(m.orbe2Creado && m.orbe3Creado, loc)} ${ml.orbes(yn(m.orbe2Creado), yn(m.orbe3Creado))}`,
      `  ${fmtBool(m.pocionCopiada, loc)} ${ml.pocion}`,
      `  ${fmtBool(m.firmaBiblioteca, loc)} ${ml.firmaBib}`,
      `  ${fmtBool(m.firmaLaboratorio, loc)} ${ml.firmaLab}`,
      `  ${fmtBool(m.firmaFoso, loc)} ${ml.firmaFoso}`,
      `  ${fmtBool(m.tamborEliminado, loc)} ${ml.tambor}`,
      `  ${fmtBool(m.magoOscuro && m.fosoFin, loc)} ${ml.foso(yn(m.magoOscuro), yn(m.fosoFin))}`,
      `  ${fmtBool(m.armaduraCreada, loc)} ${ml.armadura}`,
      `  ${fmtBool(m.portalCamara, loc)} ${ml.portalCamara}`,
      `  ${fmtBool(m.portalGrieta, loc)} ${ml.portalGrieta}`,
      `  ${fmtBool(m.robotEnsamblado || m.robotDerrotado || m.robotMataAlumno, loc)} ${ml.robot(robotDetail)}`,
    ];

    auditSectionLines = [
      loc.hardLootHeader,
      ...lootLines,
      "",
      loc.hardMuralHeader,
      `  ${fmtBool(muralOk, loc)} ${loc.hardMuralName}: ${muralDetail}`,
      "",
      loc.hardBombsHeader,
      bombsSection,
      "",
      loc.hardSigHeader,
      sigSection,
      "",
      loc.hardMilestonesHeader,
      ...milestoneLines,
    ];
  }

  return [
    "======================================================================",
    `  ${loc.appTitleUpper} — ${loc.headerSubtitle}`,
    "======================================================================",
    formatMetaRow(loc.labelStudent, fullName),
    `${groupLine}${formatMetaRow(loc.labelUser, posixUser)}`,
    formatMetaRow(loc.labelDifficulty, difficultyLabel),
    formatMetaRow(loc.labelSessionStart, sessionStartedAtIso),
    formatMetaRow(loc.labelSavedAt, savedAtIso),
    formatMetaRow(loc.labelPrivacy, loc.privacyText),
    "",
    "----------------------------------------------------------------------",
    loc.section1Title,
    "----------------------------------------------------------------------",
    ...auditSectionLines,
    "",
    "----------------------------------------------------------------------",
    loc.section2Title,
    "----------------------------------------------------------------------",
    audit.treeText.trim() || loc.emptyTree,
    "",
    "----------------------------------------------------------------------",
    loc.section3Title,
    "----------------------------------------------------------------------",
    historyLines,
    "",
    "----------------------------------------------------------------------",
    loc.section4Title,
    "----------------------------------------------------------------------",
    mergedTranscript || loc.emptyTranscript,
    "",
  ].join("\n");
}
