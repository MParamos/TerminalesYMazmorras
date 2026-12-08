/**
 * Localization catalog and domain-error formatters for the local batch grader (`/corrector`).
 *
 * Supplies Spanish (`es`), English (`en`), and French (`fr`) strings, warning/error formatters,
 * localized CSV/TSV export column labels, and declarative `[data-ci18n*]` DOM translation.
 */

import {
  TeacherLabelsError,
  type BatchExportLabels,
  type GradedSubmissionError,
  type SubmissionWarning,
} from "../domain/batchGrader";
import type { SupportedLang } from "../domain/types";
import { t } from "./translations";

const CORRECTOR_ES = {
  page_title: "Corrector Masivo — Terminales y Mazmorras",
  header_title: "Corrector masivo de entregas (.zip)",
  header_subtitle: "Fácil (10 hitos) y Difícil (25 hitos) mezclables · 100 % local en tu navegador",
  header_back_title: "Volver al simulador",
  header_back_btn: "← Volver al simulador",
  header_privacy_pill: "🔒 100 % local",
  header_privacy_title: "Ningún archivo ni nombre sale de tu equipo",

  dropzone_aria: "Seleccionar o arrastrar archivos .zip de alumnos",
  dropzone_heading_html: "Arrastra aquí los archivos <code>.zip</code> de tus alumnos o haz clic para seleccionarlos",
  dropzone_hint_html:
    "Puedes mezclar entregas de <strong>Modo Fácil</strong> y <strong>Modo Difícil</strong> en cualquier idioma (ES / EN / FR) y seguir añadiendo archivos al lote.",

  summary_aria: "Resumen del lote",
  kpi_loaded: "Entregas cargadas",
  kpi_loaded_sub: "{easy} Fácil · {hard} Difícil{errorPart}",
  kpi_loaded_error_part: " · {errors} error",
  kpi_avg_score: "Nota media (/10)",
  kpi_avg_easy: "Fácil: {avg}",
  kpi_avg_hard: "Difícil: {avg}",
  kpi_avg_none: "Sin entregas válidas",
  kpi_completed100: "Completados 100 %",
  kpi_completed100_sub: "de {valid} entregas válidas",
  kpi_alerts_errors: "Alertas / Errores",
  kpi_alerts_errors_sub: "{warnings} avisos forenses · {errors} corruptos",

  toolbar_aria: "Controles del lote",
  filter_group_aria: "Filtrar por tipo",
  filter_all: "Todos",
  filter_easy: "Modo Fácil",
  filter_hard: "Modo Difícil",
  filter_warnings: "Con alertas",
  filter_errors: "Con error",

  search_placeholder: "Buscar por nombre, alumno, curso o archivo...",
  search_aria: "Buscar entregas",
  sort_aria: "Ordenar entregas",
  sort_order: "Orden de carga",
  sort_label: "Nombre asignado (A-Z)",
  sort_score_desc: "Nota (mayor a menor)",
  sort_score_asc: "Nota (menor a mayor)",
  sort_difficulty: "Modo (Fácil / Difícil)",
  sort_warnings: "Con alertas primero",

  competency_label: "Corrección competencial:",
  competency_aria: "Corrección competencial",
  competency_none: "Nada",

  btn_export_csv: "Exportar CSV (Excel)",
  btn_copy_tsv: "Copiar tabla",
  btn_export_labels: "Guardar nombres (.json)",
  btn_import_labels: "Cargar nombres (.json)",
  btn_clear_batch: "Limpiar lote",

  legend_aria: "Leyenda de competencias específicas y criterios de evaluación",
  table_aria: "Resultados de corrección",
  empty_state_html:
    "Aún no hay entregas cargadas. Suelta arriba uno o varios archivos <code>.zip</code> para corregirlos al instante.",
  empty_filtered: "Ninguna entrega coincide con el filtro o búsqueda actual.",

  col_label: "Nombre asignado (editable)",
  col_mode: "Modo",
  col_progress: "Progreso",
  col_score: "Nota /10",
  col_activity: "Actividad",
  col_alerts: "Estado / Alertas",
  col_actions: "Acciones",

  row_zip_prefix: "ZIP:",
  row_student_zip_prefix: "Alumno ZIP:",
  row_no_group: "sin grupo",
  row_format_error: "Error de formato",
  row_mode_easy_badge: "Fácil · 10",
  row_mode_hard_badge: "Difícil · 25",
  row_mode_error_badge: "ERROR",
  row_cmd_unit: "cmd",
  row_status_invalid: "✘ Inválido",
  row_status_ok: "✔ OK",
  row_label_aria: "Nombre asignado para {file}",
  row_label_placeholder: "Escribe el nombre real del alumno...",
  row_btn_details: "Detalles",
  row_btn_hide: "Ocultar",
  row_btn_remove_title: "Quitar del lote",
  row_btn_remove_aria: "Quitar {file}",

  detail_error_heading: "Error al leer el archivo",
  detail_notes_label: "Observaciones del profesor (local)",
  detail_notes_placeholder: "Anotaciones privadas para la calificación...",
  detail_notes_error_placeholder: "Anotaciones privadas sobre esta entrega...",
  detail_milestones_heading: "Hitos evaluados independientemente ({done}/{total})",
  detail_alerts_heading: "Alertas e integridad",
  detail_alerts_none: "Sin anomalías de integridad, ritmo ni similitud con el resto del lote.",
  detail_signatures_heading: "Firmas detectadas ({count})",
  detail_signatures_none: "No se encontraron archivos de firma en la mazmorra.",
  detail_signature_empty: "(vacío)",
  detail_history_summary: "Ver historial de comandos ({count})",
  detail_history_empty: "(Sin comandos registrados)",
  detail_embedded_report_summary: "Ver informe .txt incluido en el .zip",

  warning_short_integrity: "SHA-256 alterado",
  warning_short_duplicate_zip: "ZIP duplicado",
  warning_short_duplicate_history: "Historial idéntico",
  warning_short_fast: "Ritmo inusual",
  warning_short_zero_history: "Sin historial",
  warning_short_signature: "Firma distinta",
  warning_short_unsafe_symlink: "Enlace omitido",

  warning_msg_integrity:
    "El hash SHA-256 interno no coincide: algún archivo del .zip fue alterado tras el guardado.",
  warning_msg_zero_history: "Hay {done} hitos completados pero .bash_history está vacío.",
  warning_msg_fast: "Ritmo inusual: {done}/{total} hitos en {duration} con {commands} comandos.",
  warning_msg_signature:
    "La firma encontrada en la mazmorra no coincide con el nombre/apellidos registrados en la partida.",
  warning_msg_unsafe_symlink:
    "Se omitió algún enlace simbólico fuera de entrada/ ({count}): {paths}.",
  warning_msg_duplicate_zip: "Archivo .zip idéntico (SHA-256) a: {peers}.",
  warning_msg_duplicate_history: "Secuencia de comandos (.bash_history) idéntica a: {peers}.",

  comp_ce_tip: "{code} (media de {criteria})",
  comp_crit_tip: "Criterio {code}: {done}/{total} hitos completados",
  comp_detail_heading: "Desglose competencial ({label})",
  comp_detail_milestones_count: "{done}/{total} hitos",
  comp_legend_title: "📚 Leyenda competencial — {label}",
  comp_legend_hint:
    "Cada criterio se califica (0–10) según los hitos asociados en el modo jugado; cada CE es la media de sus criterios",
  comp_legend_evidence: "Fácil: {easy} hitos · Difícil: {hard} hitos",
  comp_legend_knowledge: "Saberes: {items}",
  comp_accordion_easy: "Correspondencia hitos - CE en modo fácil",
  comp_accordion_hard: "Correspondencia hitos - CE en modo difícil",
  comp_accordion_count: "{count} hitos",
  comp_col_milestone: "Hito",
  comp_col_criteria: "Criterios (% del criterio)",
  comp_col_ce: "Aporte a cada CE (% de la nota CE)",
  comp_col_general: "Nota /10",
  comp_pill_crit_title: "Peso dentro del criterio {code}",
  comp_pill_ce_title: "Aporte de este hito a la nota final de {code}",

  toast_ingested: "Añadida(s) {added} entrega(s). Total en lote: {total} ({ok} válidas).",
  toast_csv_exported: "CSV exportado para Excel / LibreOffice Calc.",
  toast_tsv_copied: "Tabla copiada al portapapeles (lista para pegar en Excel / Sheets).",
  toast_tsv_failed: "No se pudo acceder al portapapeles. Usa Exportar CSV.",
  toast_labels_exported: "Nombres y observaciones guardados en archivo .json local.",
  toast_labels_imported: "Etiquetas cargadas ({total} en archivo, {applied} aplicadas al lote actual).",
  toast_labels_too_large: "El archivo de etiquetas supera el límite seguro de {maxMb} MiB y no se cargó.",
  toast_batch_cleared: "Lote limpiado.",
  err_zip_too_large_preflight:
    "El archivo supera el límite seguro de {maxMb} MiB ({actualMb} MiB) y no se cargó en memoria.",
  labels_err_invalid_json: "El archivo de etiquetas no es un JSON válido.",
  labels_err_missing_field: "El archivo JSON no contiene el campo 'labels'.",
  labels_err_invalid_format: "El formato de 'labels' es inválido.",

  export_csv_filename: "Correccion_Terminales_Y_Mazmorras_{date}.csv",
  export_labels_filename: "Etiquetas_Corrector_{date}.json",
  export_col_label: "Nombre asignado",
  export_col_zip: "Archivo ZIP",
  export_col_student: "Alumno (ZIP)",
  export_col_group: "Grupo",
  export_col_mode: "Modo",
  export_col_lang: "Idioma",
  export_col_milestones: "Hitos",
  export_col_total: "Total",
  export_col_percent: "Completado (%)",
  export_col_score: "Nota /10",
  export_col_commands: "Comandos",
  export_col_duration: "Duración",
  export_col_integrity: "Integridad",
  export_col_alerts: "Alertas",
  export_col_notes: "Observaciones",
  export_mode_easy: "Fácil (10)",
  export_mode_hard: "Difícil (25)",
  export_integrity_ok: "OK",
  export_integrity_altered: "ALTERADO",
  export_error_value: "ERROR",

  footer_role: "Corrector docente local",
  footer_manifest: "Evaluación independiente basada en el manifiesto maestro del juego",
  footer_cookies_notice:
    "Este sitio usa exclusivamente cookies técnicas esenciales y analítica anónima (Umami en servidor propio, sin cookies de rastreo). No almacena datos personales ni cede información a terceros; los archivos .zip y los nombres asignados permanecen solo en la memoria local de tu navegador.",
} as const;

/** Union of all valid batch-grader translation keys, derived from `CORRECTOR_ES`. */
export type CorrectorTranslationKey = keyof typeof CORRECTOR_ES;

const CORRECTOR_EN: Record<CorrectorTranslationKey, string> = {
  page_title: "Batch Grader — Dungeons and Terminals",
  header_title: "Batch submission grader (.zip)",
  header_subtitle: "Easy (10 milestones) and Hard (25 milestones) mixable · 100% local in your browser",
  header_back_title: "Back to simulator",
  header_back_btn: "← Back to simulator",
  header_privacy_pill: "🔒 100% local",
  header_privacy_title: "No files or names ever leave your device",

  dropzone_aria: "Select or drag student .zip files",
  dropzone_heading_html: "Drag and drop your students' <code>.zip</code> files here or click to select them",
  dropzone_hint_html:
    "You can mix <strong>Easy Mode</strong> and <strong>Hard Mode</strong> submissions in any language (ES / EN / FR) and keep adding files to the batch.",

  summary_aria: "Batch summary",
  kpi_loaded: "Loaded submissions",
  kpi_loaded_sub: "{easy} Easy · {hard} Hard{errorPart}",
  kpi_loaded_error_part: " · {errors} error",
  kpi_avg_score: "Average grade (/10)",
  kpi_avg_easy: "Easy: {avg}",
  kpi_avg_hard: "Hard: {avg}",
  kpi_avg_none: "No valid submissions",
  kpi_completed100: "100% completed",
  kpi_completed100_sub: "out of {valid} valid submissions",
  kpi_alerts_errors: "Alerts / Errors",
  kpi_alerts_errors_sub: "{warnings} forensic alerts · {errors} corrupted",

  toolbar_aria: "Batch controls",
  filter_group_aria: "Filter by type",
  filter_all: "All",
  filter_easy: "Easy Mode",
  filter_hard: "Hard Mode",
  filter_warnings: "With alerts",
  filter_errors: "With errors",

  search_placeholder: "Search by name, student, group or file...",
  search_aria: "Search submissions",
  sort_aria: "Sort submissions",
  sort_order: "Upload order",
  sort_label: "Assigned name (A-Z)",
  sort_score_desc: "Grade (highest first)",
  sort_score_asc: "Grade (lowest first)",
  sort_difficulty: "Mode (Easy / Hard)",
  sort_warnings: "Alerts first",

  competency_label: "Competency grading:",
  competency_aria: "Competency grading",
  competency_none: "None",

  btn_export_csv: "Export CSV (Excel)",
  btn_copy_tsv: "Copy table",
  btn_export_labels: "Save names (.json)",
  btn_import_labels: "Load names (.json)",
  btn_clear_batch: "Clear batch",

  legend_aria: "Specific competencies and evaluation criteria legend",
  table_aria: "Grading results",
  empty_state_html:
    "No submissions loaded yet. Drop one or more <code>.zip</code> files above to grade them instantly.",
  empty_filtered: "No submissions match the current filter or search.",

  col_label: "Assigned name (editable)",
  col_mode: "Mode",
  col_progress: "Progress",
  col_score: "Grade /10",
  col_activity: "Activity",
  col_alerts: "Status / Alerts",
  col_actions: "Actions",

  row_zip_prefix: "ZIP:",
  row_student_zip_prefix: "ZIP student:",
  row_no_group: "no group",
  row_format_error: "Format error",
  row_mode_easy_badge: "Easy · 10",
  row_mode_hard_badge: "Hard · 25",
  row_mode_error_badge: "ERROR",
  row_cmd_unit: "cmd",
  row_status_invalid: "✘ Invalid",
  row_status_ok: "✔ OK",
  row_label_aria: "Assigned name for {file}",
  row_label_placeholder: "Enter the student's real name...",
  row_btn_details: "Details",
  row_btn_hide: "Hide",
  row_btn_remove_title: "Remove from batch",
  row_btn_remove_aria: "Remove {file}",

  detail_error_heading: "Error reading file",
  detail_notes_label: "Teacher notes (local)",
  detail_notes_placeholder: "Private grading notes...",
  detail_notes_error_placeholder: "Private notes about this submission...",
  detail_milestones_heading: "Independently verified milestones ({done}/{total})",
  detail_alerts_heading: "Alerts & integrity",
  detail_alerts_none: "No integrity, pace, or similarity anomalies detected in this batch.",
  detail_signatures_heading: "Detected signatures ({count})",
  detail_signatures_none: "No signature files were found in the dungeon.",
  detail_signature_empty: "(empty)",
  detail_history_summary: "View command history ({count})",
  detail_history_empty: "(No commands recorded)",
  detail_embedded_report_summary: "View .txt report embedded in the .zip",

  warning_short_integrity: "SHA-256 altered",
  warning_short_duplicate_zip: "Duplicate ZIP",
  warning_short_duplicate_history: "Identical history",
  warning_short_fast: "Unusual pace",
  warning_short_zero_history: "No history",
  warning_short_signature: "Signature mismatch",
  warning_short_unsafe_symlink: "Symlink skipped",

  warning_msg_integrity:
    "Internal SHA-256 hash mismatch: a file inside the .zip was modified after saving.",
  warning_msg_zero_history: "{done} milestones completed, but .bash_history is empty.",
  warning_msg_fast: "Unusual pace: {done}/{total} milestones in {duration} with {commands} commands.",
  warning_msg_signature:
    "The signature found in the dungeon does not match the student name registered in the save.",
  warning_msg_unsafe_symlink:
    "Skipped symlink(s) pointing outside entrance/ ({count}): {paths}.",
  warning_msg_duplicate_zip: "Identical .zip file (SHA-256) to: {peers}.",
  warning_msg_duplicate_history: "Identical command sequence (.bash_history) to: {peers}.",

  comp_ce_tip: "{code} (average of {criteria})",
  comp_crit_tip: "Criterion {code}: {done}/{total} milestones completed",
  comp_detail_heading: "Competency breakdown ({label})",
  comp_detail_milestones_count: "{done}/{total} milestones",
  comp_legend_title: "📚 Competency legend — {label}",
  comp_legend_hint:
    "Each criterion is graded (0–10) from its associated milestones in the played mode; each CE is the average of its criteria",
  comp_legend_evidence: "Easy: {easy} milestones · Hard: {hard} milestones",
  comp_legend_knowledge: "Basic knowledge: {items}",
  comp_accordion_easy: "Milestone – CE mapping (Easy mode)",
  comp_accordion_hard: "Milestone – CE mapping (Hard mode)",
  comp_accordion_count: "{count} milestones",
  comp_col_milestone: "Milestone",
  comp_col_criteria: "Criteria (% of criterion)",
  comp_col_ce: "Contribution to each CE (% of CE grade)",
  comp_col_general: "Grade /10",
  comp_pill_crit_title: "Weight within criterion {code}",
  comp_pill_ce_title: "Contribution of this milestone to the final {code} grade",

  toast_ingested: "Added {added} submission(s). Batch total: {total} ({ok} valid).",
  toast_csv_exported: "CSV exported for Excel / LibreOffice Calc.",
  toast_tsv_copied: "Table copied to clipboard (ready to paste into Excel / Sheets).",
  toast_tsv_failed: "Could not access the clipboard. Use Export CSV instead.",
  toast_labels_exported: "Names and notes saved to local .json file.",
  toast_labels_imported: "Labels loaded ({total} in file, {applied} applied to current batch).",
  toast_labels_too_large: "The labels file exceeds the safe {maxMb} MiB limit and was not loaded.",
  toast_batch_cleared: "Batch cleared.",
  err_zip_too_large_preflight:
    "File exceeds the safe {maxMb} MiB limit ({actualMb} MiB) and was not loaded into memory.",
  labels_err_invalid_json: "The labels file is not valid JSON.",
  labels_err_missing_field: "The JSON file does not contain the 'labels' field.",
  labels_err_invalid_format: "The 'labels' format is invalid.",

  export_csv_filename: "Grading_Dungeons_And_Terminals_{date}.csv",
  export_labels_filename: "Grader_Labels_{date}.json",
  export_col_label: "Assigned name",
  export_col_zip: "ZIP file",
  export_col_student: "Student (ZIP)",
  export_col_group: "Group",
  export_col_mode: "Mode",
  export_col_lang: "Language",
  export_col_milestones: "Milestones",
  export_col_total: "Total",
  export_col_percent: "Completed (%)",
  export_col_score: "Grade /10",
  export_col_commands: "Commands",
  export_col_duration: "Duration",
  export_col_integrity: "Integrity",
  export_col_alerts: "Alerts",
  export_col_notes: "Notes",
  export_mode_easy: "Easy (10)",
  export_mode_hard: "Hard (25)",
  export_integrity_ok: "OK",
  export_integrity_altered: "ALTERED",
  export_error_value: "ERROR",

  footer_role: "Local teacher grader",
  footer_manifest: "Independent evaluation powered by the game's master manifest",
  footer_cookies_notice:
    "This site uses only essential technical cookies and anonymous analytics (self-hosted Umami, no tracking cookies). It stores no personal data and shares nothing with third parties; .zip files and assigned names stay strictly in your browser's local memory.",
};

const CORRECTOR_FR: Record<CorrectorTranslationKey, string> = {
  page_title: "Correcteur par lots — Donjons et Terminaux",
  header_title: "Correcteur par lots des rendus (.zip)",
  header_subtitle: "Facile (10 jalons) et Difficile (25 jalons) combinables · 100 % local dans votre navigateur",
  header_back_title: "Retour au simulateur",
  header_back_btn: "← Retour au simulateur",
  header_privacy_pill: "🔒 100 % local",
  header_privacy_title: "Aucun fichier ni nom ne quitte votre appareil",

  dropzone_aria: "Sélectionner ou glisser les fichiers .zip des élèves",
  dropzone_heading_html: "Glissez ici les fichiers <code>.zip</code> de vos élèves ou cliquez pour les sélectionner",
  dropzone_hint_html:
    "Vous pouvez mélanger des rendus en <strong>Mode Facile</strong> et <strong>Mode Difficile</strong> dans n'importe quelle langue (ES / EN / FR) et continuer à ajouter des fichiers au lot.",

  summary_aria: "Résumé du lot",
  kpi_loaded: "Rendus chargés",
  kpi_loaded_sub: "{easy} Facile · {hard} Difficile{errorPart}",
  kpi_loaded_error_part: " · {errors} erreur",
  kpi_avg_score: "Note moyenne (/10)",
  kpi_avg_easy: "Facile : {avg}",
  kpi_avg_hard: "Difficile : {avg}",
  kpi_avg_none: "Aucun rendu valide",
  kpi_completed100: "Terminés à 100 %",
  kpi_completed100_sub: "sur {valid} rendus valides",
  kpi_alerts_errors: "Alertes / Erreurs",
  kpi_alerts_errors_sub: "{warnings} alertes forensiques · {errors} corrompus",

  toolbar_aria: "Contrôles du lot",
  filter_group_aria: "Filtrer par type",
  filter_all: "Tous",
  filter_easy: "Mode Facile",
  filter_hard: "Mode Difficile",
  filter_warnings: "Avec alertes",
  filter_errors: "Avec erreur",

  search_placeholder: "Rechercher par nom, élève, groupe ou fichier...",
  search_aria: "Rechercher des rendus",
  sort_aria: "Trier les rendus",
  sort_order: "Ordre de chargement",
  sort_label: "Nom attribué (A-Z)",
  sort_score_desc: "Note (décroissante)",
  sort_score_asc: "Note (croissante)",
  sort_difficulty: "Mode (Facile / Difficile)",
  sort_warnings: "Alertes en premier",

  competency_label: "Correction par compétences :",
  competency_aria: "Correction par compétences",
  competency_none: "Aucune",

  btn_export_csv: "Exporter CSV (Excel)",
  btn_copy_tsv: "Copier le tableau",
  btn_export_labels: "Enregistrer les noms (.json)",
  btn_import_labels: "Charger les noms (.json)",
  btn_clear_batch: "Vider le lot",

  legend_aria: "Légende des compétences spécifiques et critères d'évaluation",
  table_aria: "Résultats de la correction",
  empty_state_html:
    "Aucun rendu chargé pour l'instant. Déposez ci-dessus un ou plusieurs fichiers <code>.zip</code> pour les corriger instantanément.",
  empty_filtered: "Aucun rendu ne correspond au filtre ou à la recherche actuelle.",

  col_label: "Nom attribué (modifiable)",
  col_mode: "Mode",
  col_progress: "Progression",
  col_score: "Note /10",
  col_activity: "Activité",
  col_alerts: "État / Alertes",
  col_actions: "Actions",

  row_zip_prefix: "ZIP :",
  row_student_zip_prefix: "Élève ZIP :",
  row_no_group: "sans groupe",
  row_format_error: "Erreur de format",
  row_mode_easy_badge: "Facile · 10",
  row_mode_hard_badge: "Difficile · 25",
  row_mode_error_badge: "ERREUR",
  row_cmd_unit: "cmd",
  row_status_invalid: "✘ Invalide",
  row_status_ok: "✔ OK",
  row_label_aria: "Nom attribué pour {file}",
  row_label_placeholder: "Saisissez le nom réel de l'élève...",
  row_btn_details: "Détails",
  row_btn_hide: "Masquer",
  row_btn_remove_title: "Retirer du lot",
  row_btn_remove_aria: "Retirer {file}",

  detail_error_heading: "Erreur lors de la lecture du fichier",
  detail_notes_label: "Observations de l'enseignant (local)",
  detail_notes_placeholder: "Notes privées pour la notation...",
  detail_notes_error_placeholder: "Notes privées sur ce rendu...",
  detail_milestones_heading: "Jalons vérifiés indépendamment ({done}/{total})",
  detail_alerts_heading: "Alertes et intégrité",
  detail_alerts_none: "Aucune anomalie d'intégrité, de rythme ou de similitude détectée dans ce lot.",
  detail_signatures_heading: "Signatures détectées ({count})",
  detail_signatures_none: "Aucun fichier de signature trouvé dans le donjon.",
  detail_signature_empty: "(vide)",
  detail_history_summary: "Voir l'historique des commandes ({count})",
  detail_history_empty: "(Aucune commande enregistrée)",
  detail_embedded_report_summary: "Voir le rapport .txt inclus dans le .zip",

  warning_short_integrity: "SHA-256 modifié",
  warning_short_duplicate_zip: "ZIP dupliqué",
  warning_short_duplicate_history: "Historique identique",
  warning_short_fast: "Rythme inhabituel",
  warning_short_zero_history: "Sans historique",
  warning_short_signature: "Signature différente",
  warning_short_unsafe_symlink: "Lien ignoré",

  warning_msg_integrity:
    "Le hachage SHA-256 interne ne correspond pas : un fichier du .zip a été modifié après la sauvegarde.",
  warning_msg_zero_history: "{done} jalons validés mais .bash_history est vide.",
  warning_msg_fast: "Rythme inhabituel : {done}/{total} jalons en {duration} avec {commands} commandes.",
  warning_msg_signature:
    "La signature trouvée dans le donjon ne correspond pas au nom enregistré dans la partie.",
  warning_msg_unsafe_symlink:
    "Lien(s) symbolique(s) pointant hors de entree/ ignoré(s) ({count}) : {paths}.",
  warning_msg_duplicate_zip: "Fichier .zip identique (SHA-256) à : {peers}.",
  warning_msg_duplicate_history: "Séquence de commandes (.bash_history) identique à : {peers}.",

  comp_ce_tip: "{code} (moyenne de {criteria})",
  comp_crit_tip: "Critère {code} : {done}/{total} jalons validés",
  comp_detail_heading: "Détail par compétences ({label})",
  comp_detail_milestones_count: "{done}/{total} jalons",
  comp_legend_title: "📚 Légende des compétences — {label}",
  comp_legend_hint:
    "Chaque critère est noté (0–10) selon les jalons associés dans le mode joué ; chaque CE est la moyenne de ses critères",
  comp_legend_evidence: "Facile : {easy} jalons · Difficile : {hard} jalons",
  comp_legend_knowledge: "Savoirs de base : {items}",
  comp_accordion_easy: "Correspondance jalons – CE (mode facile)",
  comp_accordion_hard: "Correspondance jalons – CE (mode difficile)",
  comp_accordion_count: "{count} jalons",
  comp_col_milestone: "Jalon",
  comp_col_criteria: "Critères (% du critère)",
  comp_col_ce: "Apport à chaque CE (% de la note CE)",
  comp_col_general: "Note /10",
  comp_pill_crit_title: "Poids dans le critère {code}",
  comp_pill_ce_title: "Apport de ce jalon à la note finale de {code}",

  toast_ingested: "{added} rendu(s) ajouté(s). Total du lot : {total} ({ok} valides).",
  toast_csv_exported: "CSV exporté pour Excel / LibreOffice Calc.",
  toast_tsv_copied: "Tableau copié dans le presse-papiers (prêt à coller dans Excel / Sheets).",
  toast_tsv_failed: "Impossible d'accéder au presse-papiers. Utilisez Exporter CSV.",
  toast_labels_exported: "Noms et observations enregistrés dans un fichier .json local.",
  toast_labels_imported: "Étiquettes chargées ({total} dans le fichier, {applied} appliquées au lot actuel).",
  toast_labels_too_large: "Le fichier d'étiquettes dépasse la limite sûre de {maxMb} Mio et n'a pas été chargé.",
  toast_batch_cleared: "Lot vidé.",
  err_zip_too_large_preflight:
    "Le fichier dépasse la limite sûre de {maxMb} Mio ({actualMb} Mio) et n'a pas été chargé en mémoire.",
  labels_err_invalid_json: "Le fichier d'étiquettes n'est pas un JSON valide.",
  labels_err_missing_field: "Le fichier JSON ne contient pas le champ 'labels'.",
  labels_err_invalid_format: "Le format de 'labels' est invalide.",

  export_csv_filename: "Correction_Donjons_Et_Terminaux_{date}.csv",
  export_labels_filename: "Etiquettes_Correcteur_{date}.json",
  export_col_label: "Nom attribué",
  export_col_zip: "Fichier ZIP",
  export_col_student: "Élève (ZIP)",
  export_col_group: "Groupe",
  export_col_mode: "Mode",
  export_col_lang: "Langue",
  export_col_milestones: "Jalons",
  export_col_total: "Total",
  export_col_percent: "Complété (%)",
  export_col_score: "Note /10",
  export_col_commands: "Commandes",
  export_col_duration: "Durée",
  export_col_integrity: "Intégrité",
  export_col_alerts: "Alertes",
  export_col_notes: "Observations",
  export_mode_easy: "Facile (10)",
  export_mode_hard: "Difficile (25)",
  export_integrity_ok: "OK",
  export_integrity_altered: "MODIFIÉ",
  export_error_value: "ERREUR",

  footer_role: "Correcteur enseignant local",
  footer_manifest: "Évaluation indépendante basée sur le manifeste maître du jeu",
  footer_cookies_notice:
    "Ce site utilise uniquement des cookies techniques essentiels et une analytique anonyme (Umami auto-hébergé, sans cookies de suivi). Aucune donnée personnelle n'est stockée ni transmise à des tiers ; les fichiers .zip et les noms attribués restent uniquement dans la mémoire locale de votre navigateur.",
};

/** Complete map of batch-grader translation dictionaries indexed by `SupportedLang`. */
export const CORRECTOR_TRANSLATIONS: Record<SupportedLang, Record<CorrectorTranslationKey, string>> = {
  es: CORRECTOR_ES,
  en: CORRECTOR_EN,
  fr: CORRECTOR_FR,
};

/**
 * Looks up a batch-grader translation key in `lang` (falling back to `CORRECTOR_ES`)
 * and interpolates any `{varKey}` placeholders.
 */
export function tc(
  lang: SupportedLang,
  key: CorrectorTranslationKey,
  vars?: Record<string, string | number>,
): string {
  const dict = CORRECTOR_TRANSLATIONS[lang] ?? CORRECTOR_ES;
  let text = dict[key] ?? CORRECTOR_ES[key];
  if (vars) {
    for (const [varKey, val] of Object.entries(vars)) {
      text = text.replaceAll(`{${varKey}}`, String(val));
    }
  }
  return text;
}

/** Returns the compact localized badge label for a forensic `SubmissionWarning`. */
export function formatCorrectorWarningShort(warning: SubmissionWarning, lang: SupportedLang): string {
  switch (warning.code) {
    case "integrity_mismatch":
      return tc(lang, "warning_short_integrity");
    case "duplicate_zip":
      return tc(lang, "warning_short_duplicate_zip");
    case "duplicate_history":
      return tc(lang, "warning_short_duplicate_history");
    case "fast_completion":
      return tc(lang, "warning_short_fast");
    case "zero_history_with_progress":
      return tc(lang, "warning_short_zero_history");
    case "signature_name_mismatch":
      return tc(lang, "warning_short_signature");
    case "unsafe_symlink":
      return tc(lang, "warning_short_unsafe_symlink");
  }
}

/** Returns the full localized explanation for a `SubmissionWarning`, falling back to `warning.message` if parameters are absent. */
export function formatCorrectorWarningMessage(warning: SubmissionWarning, lang: SupportedLang): string {
  const params = warning.params as Record<string, string | number> | undefined;
  switch (warning.code) {
    case "integrity_mismatch":
      return tc(lang, "warning_msg_integrity");
    case "zero_history_with_progress":
      return params ? tc(lang, "warning_msg_zero_history", params) : warning.message;
    case "fast_completion":
      return params ? tc(lang, "warning_msg_fast", params) : warning.message;
    case "signature_name_mismatch":
      return tc(lang, "warning_msg_signature");
    case "unsafe_symlink":
      return params ? tc(lang, "warning_msg_unsafe_symlink", params) : warning.message;
    case "duplicate_zip":
      return params ? tc(lang, "warning_msg_duplicate_zip", params) : warning.message;
    case "duplicate_history":
      return params ? tc(lang, "warning_msg_duplicate_history", params) : warning.message;
  }
}

/** Formats a failed submission's error code and variables in `lang`, routing preflight and `.zip` codec errors appropriately. */
export function formatSubmissionError(sub: GradedSubmissionError, lang: SupportedLang): string {
  const vars = sub.errorVars as Record<string, string | number> | undefined;
  if (sub.errorCode === "zip_err_too_large_preflight") {
    return vars ? tc(lang, "err_zip_too_large_preflight", vars) : sub.errorMessage;
  }
  if (sub.errorCode) {
    return t(lang, sub.errorCode, vars);
  }
  return sub.errorMessage;
}

/** Formats a `TeacherLabelsError` (or generic thrown value) into a localized user-facing message. */
export function formatTeacherLabelsError(err: unknown, lang: SupportedLang): string {
  if (err instanceof TeacherLabelsError) {
    return tc(lang, err.code);
  }
  return err instanceof Error ? err.message : String(err);
}

/** Builds the localized column headers, status labels, and formatters used by CSV/TSV batch exports. */
export function getBatchExportLabels(lang: SupportedLang): BatchExportLabels {
  return {
    colLabel: tc(lang, "export_col_label"),
    colZip: tc(lang, "export_col_zip"),
    colStudent: tc(lang, "export_col_student"),
    colGroup: tc(lang, "export_col_group"),
    colMode: tc(lang, "export_col_mode"),
    colLang: tc(lang, "export_col_lang"),
    colMilestones: tc(lang, "export_col_milestones"),
    colTotal: tc(lang, "export_col_total"),
    colPercent: tc(lang, "export_col_percent"),
    colScore: tc(lang, "export_col_score"),
    colCommands: tc(lang, "export_col_commands"),
    colDuration: tc(lang, "export_col_duration"),
    colIntegrity: tc(lang, "export_col_integrity"),
    colAlerts: tc(lang, "export_col_alerts"),
    colNotes: tc(lang, "export_col_notes"),
    modeEasy: tc(lang, "export_mode_easy"),
    modeHard: tc(lang, "export_mode_hard"),
    integrityOk: tc(lang, "export_integrity_ok"),
    integrityAltered: tc(lang, "export_integrity_altered"),
    errorValue: tc(lang, "export_error_value"),
    formatWarning: (w) => formatCorrectorWarningMessage(w, lang),
    formatError: (sub) => formatSubmissionError(sub, lang),
  };
}

/**
 * Applies localized batch-grader strings to all declarative `[data-ci18n*]` elements
 * (text, HTML, placeholder, title, and `aria-label`) within `root`.
 */
export function applyCorrectorDomTranslations(root: ParentNode, lang: SupportedLang): void {
  root.querySelectorAll<HTMLElement>("[data-ci18n]").forEach((el) => {
    const key = el.dataset.ci18n as CorrectorTranslationKey | undefined;
    if (key) el.textContent = tc(lang, key);
  });

  root.querySelectorAll<HTMLElement>("[data-ci18n-html]").forEach((el) => {
    const key = el.dataset.ci18nHtml as CorrectorTranslationKey | undefined;
    if (key) el.innerHTML = tc(lang, key);
  });

  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-ci18n-placeholder]").forEach((el) => {
    const key = el.dataset.ci18nPlaceholder as CorrectorTranslationKey | undefined;
    if (key) el.placeholder = tc(lang, key);
  });

  root.querySelectorAll<HTMLElement>("[data-ci18n-title]").forEach((el) => {
    const key = el.dataset.ci18nTitle as CorrectorTranslationKey | undefined;
    if (key) el.title = tc(lang, key);
  });

  root.querySelectorAll<HTMLElement>("[data-ci18n-aria-label]").forEach((el) => {
    const key = el.dataset.ci18nAriaLabel as CorrectorTranslationKey | undefined;
    if (key) el.setAttribute("aria-label", tc(lang, key));
  });
}
