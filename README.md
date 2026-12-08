[🇬🇧 English](#english) | [🇪🇸 Español](#español) | [🇫🇷 Français](#français)

---

### 📚 Online Documentation (GitHub Pages)
- [🇬🇧 Read the English documentation (Default)](https://mparamos.github.io/TerminalesYMazmorras/en/index.html)
- [🇪🇸 Leer la documentación en Español](https://mparamos.github.io/TerminalesYMazmorras/es/index.html)
- [🇫🇷 Lire la documentation en Français](https://mparamos.github.io/TerminalesYMazmorras/fr/index.html)

---

<a name="english"></a>
# Terminales y Mazmorras (English)

A 100% static, browser-executed educational Linux terminal adventure based on **Bashcrawl**, running a real **Alpine Linux i386** virtual machine inside WebAssembly via **v86** and **xterm.js**, paired with a zero-upload client-side teacher batch grader (`/corrector`) and a LOMLOE competency rubric engine.

Designed for secondary-school computer labs (4º ESO Digitalisation and introductory Linux courses) so students can practice real POSIX shell commands on any operating system (Linux, Windows, macOS, Chromebooks) without installations, user accounts, or storing personal data on any server.

## 🔒 Zero-Backend Privacy Model
- **100% Browser RAM Execution:** The server (`nginx:1.27-alpine`) serves only static files. The Alpine Linux VM, student identity, command history, and `/corrector` batch grading all run locally inside browser memory.
- **Zero Cookies & Zero Browser Storage:** Neither the simulator nor `/corrector` writes to cookies, `localStorage`, or `sessionStorage`. Closing or refreshing the tab leaves no student PII behind on shared classroom computers.
- **Portable Signed Saves (`.zip`):** Students download a single `.zip` containing a human-readable `.txt` report plus a SHA-256-signed `partida/` snapshot (`entrada/`, `bash_history`, `sesion.env`, `visitadas`, `estado.json`) to resume on another day or hand in to the teacher.

## 🎮 Two Pedagogical Modes & Trilingual Experience (EN · ES · FR)
- **Easy Mode (10 milestones, 5 rooms):** Guided introduction covering `pwd`, `ls`, `ls -a`, `cd`, `cat`, `rm`, `mkdir`, `rmdir`, `cp`, `mv`, `./script`, and `cat >` file creation (`1.00 pt` each → `10.00` max).
- **Hard Mode (25 milestones, Full Expanded Bashcrawl):** Deep 5-branch dungeon covering all Easy skills plus live environment variables (`$I`, `$HP`), symbolic link portals (`ln -s`), bomb neutralization, guestbook signatures, `find`, `chmod +x`, `base64 -d`, `sha256sum -c`, and the satellite/robot endgame (`0.40 pt` each → `10.00` max).
- **Live Learning Aids:** Real-time progress HUD (polled silently via `ttyS1`), Fog-of-War Dungeon Map, Quick Help command modal, Victory Fanfare (Web Audio API), and instant flag switching (`?lang=en|es|fr`).

## 📊 Local Teacher Batch Grader (`/corrector`)
- **Zero Uploads:** Drag-and-drop an entire class of `.zip` files directly into `/corrector` (preflight capped at `16 MiB` per ZIP and `2 MiB` for `teacher-labels.json`).
- **Cryptographic Integrity & Forensics:** Verifies SHA-256 manifests (`partida/estado.json`), safely neutralizes external symlinks (`unsafe_symlink` warning without bricking the submission), detects duplicate archives / near-identical `.bash_history` traces, and flags unrealistic completion pace or signature anomalies.
- **LOMLOE Competency Engine:** Built-in **4º ESO Digitalisation (Andalusia)** rubric (`CE1`: `1.2`, `1.3`; `CE2`: `2.2`, `2.3`) with exact 100% milestone weight breakdowns and extensible framework registry.
- **Hardened CSV / TSV Export:** Dynamic competency columns with OWASP spreadsheet Formula Injection sanitization (`=`, `+`, `-`, `@`, `\t`, `\r`).

## 🏗️ Technical Architecture
- **Single Source of Truth:** `shared/gameManifest.ts` defines all locales, room trees, filenames, and inventory tokens shared between TypeScript and Alpine Linux guest scripts (`scripts/generate-guest-locales.ts`).
- **Pure Domain Layer (`web/src/domain/`):** Strictly zero imports from `i18n/`, `ui/`, `vm/`, `terminal/`, `audit/`, `session/`, or `corrector/` (enforced by automated unit tests).
- **Dual Serial Channels (`v86`):** `ttyS0` drives the interactive UTF-8 `xterm.js` PTY (with `PacedSerialSender`), while `ttyS1` carries structured RPC (`PING`, `SET_USER`, `SET_HOSTNAME`, `RESIZE`, `PROGRESS`, `AUDIT`, `RESTORE`) to the root `bashcrawl-audit-daemon`.
- **Fast Boot State Snapshot:** Alpine Linux boots once at build time (`scripts/generate-snapshot.ts`) and resumes in seconds in the browser from `initial_state.bin.gz`.
- **Security Hardening:** Streaming zip-bomb caps (`32 MiB`/entry, `64 MiB` total, `4 MiB` root `.txt`), null-prototype file maps (`Object.create(null)`), strict `estado.json` schema validation, Bash `printf %q` inventory unquoting, and shared XSS-safe `escapeHtml`.

## ⚡ Quick Start & Development (Docker + Bun, Zero `npm`)

Prerequisites: **Docker** (with `linux/386` support) and **Bun ≥ 1.1** (never use `npm`).

```bash
# 1. Install pinned dependencies
bun install --frozen-lockfile

# 2. Build Alpine Linux i386 guest, fetch verified v86 binaries, and generate State Snapshot
bun run build:guest
bun run fetch:v86
bun run build:snapshot

# 3. Typecheck and compile hashed static site into dist/
bun run typecheck
bun run build:web

# 4. Run automated test suites
bun test tests/unit        # 172 unit tests across 27 files
bun test                   # Unit + headless v86 VM integration tests
bun run test:e2e           # Live Chromium Playwright E2E suite

# 5. Build and run containerized static server (nginx:1.27-alpine)
docker compose up -d --build
```

## 🤖 AI-Assisted Development
This project was built through intensive human–AI pair programming, combining classroom pedagogy and human architectural oversight with modern AI coding and auditing assistants, backed by strict automated testing (172 unit tests, VM integration tests, and live Playwright E2E specs).

## 📜 License & Credits
This project is authored by [Miguel Páramos](https://www.miguelparamos.com) (© 2026) and distributed under the **GNU General Public License v3.0 (GPLv3)**. See [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for full license texts and upstream attributions (**Bashcrawl** GPLv3, **v86** BSD 2-Clause, **xterm.js** MIT, **fflate** MIT, **Alpine Linux**).

---

<a name="español"></a>
# Terminales y Mazmorras (Español)

Aplicación web educativa de terminal Linux 100 % estática y ejecutada en el navegador, basada en **Bashcrawl**, que ejecuta una máquina virtual real **Alpine Linux i386** en WebAssembly mediante **v86** y **xterm.js**, acompañada de un corrector docente local por lotes sin subidas a servidor (`/corrector`) y un motor de evaluación competencial LOMLOE.

Diseñada para aulas de Secundaria (4º ESO Digitalización e iniciación a Linux) para que el alumnado practique comandos POSIX reales desde cualquier sistema operativo (Linux, Windows, macOS o Chromebooks) sin instalaciones, sin cuentas de usuario y sin almacenar datos personales en ningún servidor.

## 🔒 Modelo de Privacidad Sin Backend
- **Ejecución 100 % en la RAM del navegador:** El servidor (`nginx:1.27-alpine`) únicamente sirve archivos estáticos. La VM Alpine Linux, la identidad del estudiante, el historial y la corrección por lotes en `/corrector` se ejecutan en memoria local.
- **Cero Cookies y Cero Almacenamiento Local:** Ni el simulador ni `/corrector` escriben en cookies, `localStorage` ni `sessionStorage`. Cerrar o recargar la pestaña no deja rastro de PII del alumnado en ordenadores compartidos.
- **Guardado Portable y Firmado (`.zip`):** El alumno descarga un único `.zip` que incluye un informe legible `.txt` junto a la carpeta `partida/` firmada con SHA-256 (`entrada/`, `bash_history`, `sesion.env`, `visitadas`, `estado.json`) para reanudar otro día o entregar al docente.

## 🎮 Dos Modos Pedagógicos y Experiencia Trilingüe (ES · EN · FR)
- **Modo Fácil (10 hitos, 5 salas):** Introducción guiada con `pwd`, `ls`, `ls -a`, `cd`, `cat`, `rm`, `mkdir`, `rmdir`, `cp`, `mv`, `./script` y creación de ficheros con `cat >` (`1,00 pt` por hito → `10,00` máx.).
- **Modo Difícil (25 hitos, Bashcrawl Ampliado Completo):** Mazmorra profunda de 5 ramas con todas las destrezas del Modo Fácil más variables de entorno vivas (`$I`, `$HP`), portales con enlaces simbólicos (`ln -s`), desactivación de bombas, firmas en salas, `find`, `chmod +x`, `base64 -d`, `sha256sum -c` y el puzle final del satélite/robot (`0,40 pt` por hito → `10,00` máx.).
- **Ayudas didácticas en vivo:** Panel de progreso en tiempo real (consultado silenciosamente por `ttyS1`), Mapa con Niebla de Guerra, modal de Ayuda Rápida, fanfarria de victoria (Web Audio API) y cambio instantáneo de idioma con banderas (`?lang=es|en|fr`).

## 📊 Corrector Docente Local por Lotes (`/corrector`)
- **Cero subidas:** Arrastra los `.zip` de toda la clase directamente a `/corrector` (topes previos de `16 MiB` por ZIP y `2 MiB` para `teacher-labels.json`).
- **Integridad criptográfica y análisis forense:** Verifica manifiestos SHA-256 (`partida/estado.json`), neutraliza de forma segura symlinks externos (aviso `unsafe_symlink` sin inutilizar la entrega), detecta archivos duplicados o historiales `.bash_history` casi idénticos y señala ritmos o firmas anómalas.
- **Motor Competencial LOMLOE:** Marco integrado de **4º ESO Digitalización (Andalucía)** (`CE1`: `1.2`, `1.3`; `CE2`: `2.2`, `2.3`) con desglose exacto de pesos al 100 % y registro extensible a otros currículos.
- **Exportación CSV / TSV endurecida:** Columnas competenciales dinámicas con protección OWASP contra Inyección de Fórmulas (`=`, `+`, `-`, `@`, `\t`, `\r`).

## 🏗️ Arquitectura Técnica
- **Fuente única de verdad:** `shared/gameManifest.ts` define idiomas, árboles de salas, nombres de ficheros y tokens de inventario compartidos entre TypeScript y los scripts de Alpine Linux (`scripts/generate-guest-locales.ts`).
- **Capa de Dominio Pura (`web/src/domain/`):** Cero importaciones desde `i18n/`, `ui/`, `vm/`, `terminal/`, `audit/`, `session/` o `corrector/` (blindado mediante test unitario automático).
- **Doble Canal Serie (`v86`):** `ttyS0` gestiona la PTY UTF-8 interactiva de `xterm.js` (con `PacedSerialSender`), mientras `ttyS1` transporta llamadas RPC estructuradas (`PING`, `SET_USER`, `SET_HOSTNAME`, `RESIZE`, `PROGRESS`, `AUDIT`, `RESTORE`) hacia el demonio root `bashcrawl-audit-daemon`.
- **Arranque Rápido mediante State Snapshot:** Alpine Linux arranca una sola vez en compilación (`scripts/generate-snapshot.ts`) y se restaura en segundos en el navegador desde `initial_state.bin.gz`.
- **Endurecimiento de Seguridad:** Topes anti zip-bomb en streaming (`32 MiB`/entrada, `64 MiB` total, `4 MiB` informe `.txt`), diccionarios sin prototipo (`Object.create(null)`), validación estricta de esquema de `estado.json`, decodificador Bash `printf %q` y `escapeHtml` compartido contra XSS.

## ⚡ Inicio Rápido y Desarrollo (Docker + Bun, Cero `npm`)

Requisitos: **Docker** (con soporte `linux/386`) y **Bun ≥ 1.1** (nunca usar `npm`).

```bash
# 1. Instalar dependencias fijadas
bun install --frozen-lockfile

# 2. Construir invitado Alpine Linux i386, descargar v86 verificado y generar State Snapshot
bun run build:guest
bun run fetch:v86
bun run build:snapshot

# 3. Comprobar tipos y compilar el sitio estático con hashes en dist/
bun run typecheck
bun run build:web

# 4. Ejecutar baterías de tests automatizados
bun test tests/unit        # 172 tests unitarios en 27 archivos
bun test                   # Unitarios + tests de integración VM v86 sin cabeza
bun run test:e2e           # Suite E2E en vivo con Chromium Playwright

# 5. Construir y desplegar el servidor estático contenerizado (nginx:1.27-alpine)
docker compose up -d --build
```

## 🤖 Desarrollo Asistido por IA
Este proyecto ha sido construido mediante *pair-programming* intensivo humano–IA, combinando pedagogía de aula y dirección arquitectónica humana con asistentes avanzados de programación y auditoría, respaldado por pruebas automatizadas rigurosas (172 tests unitarios, integración VM y E2E Playwright en vivo).

## 📜 Licencia y Créditos
Este proyecto es obra de [Miguel Páramos](https://www.miguelparamos.com) (© 2026) y se distribuye bajo la **GNU General Public License v3.0 (GPLv3)**. Consulta [LICENSE](LICENSE) y [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) para los textos completos y atribuciones (**Bashcrawl** GPLv3, **v86** BSD 2-Clause, **xterm.js** MIT, **fflate** MIT, **Alpine Linux**).

---

<a name="français"></a>
# Terminales y Mazmorras (Français)

Une aventure éducative en terminal Linux 100 % statique exécutée dans le navigateur, basée sur **Bashcrawl**, faisant tourner une véritable machine virtuelle **Alpine Linux i386** en WebAssembly via **v86** et **xterm.js**, accompagnée d'un correcteur enseignant local par lots sans téléversement (`/corrector`) et d'un moteur d'évaluation par compétences LOMLOE.

Conçue pour les salles informatiques du secondaire (4º ESO Numérique et initiation Linux) afin que les élèves pratiquent les vraies commandes POSIX sur tout système d'exploitation (Linux, Windows, macOS, Chromebooks) sans installation, sans compte ni stockage de données personnelles sur un serveur.

## 🔒 Modèle de Confidentialité Sans Backend
- **Exécution 100 % en RAM navigateur :** Le serveur (`nginx:1.27-alpine`) ne sert que des fichiers statiques. La VM Alpine Linux, l'identité élève, l'historique et la correction par lots dans `/corrector` tournent uniquement en mémoire locale.
- **Zéro Cookie et Zéro Stockage Navigateur :** Ni le simulateur ni `/corrector` n'écrivent dans les cookies, `localStorage` ou `sessionStorage`. Fermer ou recharger l'onglet ne laisse aucune donnée personnelle sur les postes partagés.
- **Sauvegardes Portables et Signées (`.zip`) :** L'élève télécharge un unique `.zip` contenant un rapport lisible `.txt` ainsi qu'un instantané `partida/` signé en SHA-256 (`entree/`, `bash_history`, `sesion.env`, `visitadas`, `estado.json`) pour reprendre un autre jour ou rendre son travail.

## 🎮 Deux Modes Pédagogiques et Interface Trilingue (FR · EN · ES)
- **Mode Facile (10 jalons, 5 salles) :** Initiation guidée couvrant `pwd`, `ls`, `ls -a`, `cd`, `cat`, `rm`, `mkdir`, `rmdir`, `cp`, `mv`, `./script` et la création de fichiers via `cat >` (`1,00 pt` par jalon → `10,00` max).
- **Mode Difficile (25 jalons, Bashcrawl Étendu Complet) :** Donjon complet en 5 branches mobilisant les variables d'environnement actives (`$I`, `$HP`), les portails par liens symboliques (`ln -s`), le désamorçage des bombes, les signatures de salles, `find`, `chmod +x`, `base64 -d`, `sha256sum -c` et l'énigme finale satellite/robot (`0,40 pt` par jalon → `10,00` max).
- **Aides pédagogiques en direct :** Panneau de progression temps réel (interrogé silencieusement via `ttyS1`), Carte à Brouillard de Guerre, Aide Rapide intégrée, fanfare de victoire (Web Audio API) et changement de langue instantané par drapeaux (`?lang=fr|en|es`).

## 📊 Correcteur Enseignant Local par Lots (`/corrector`)
- **Zéro téléversement :** Glissez-déposez les `.zip` de toute la classe dans `/corrector` (plafonds préliminaires de `16 Mio` par ZIP et `2 Mio` pour `teacher-labels.json`).
- **Intégrité cryptographique et analyse forensique :** Vérifie les manifestes SHA-256 (`partida/estado.json`), neutralise les liens symboliques externes en sécurité (alerte `unsafe_symlink` sans bloquer la copie), détecte les doublons ou historiques `.bash_history` quasi identiques et signale les rythmes ou signatures anormaux.
- **Moteur de Compétences LOMLOE :** Référentiel intégré **4º ESO Numérique (Andalousie)** (`CE1` : `1.2`, `1.3` ; `CE2` : `2.2`, `2.3`) avec pondérations exactes à 100 % et registre extensible.
- **Export CSV / TSV durci :** Colonnes de compétences dynamiques avec protection OWASP contre l'Injection de Formules (`=`, `+`, `-`, `@`, `\t`, `\r`).

## 🏗️ Architecture Technique
- **Source de vérité unique :** `shared/gameManifest.ts` centralise langues, arborescences, noms de fichiers et jetons d'inventaire partagés entre TypeScript et les scripts Alpine Linux (`scripts/generate-guest-locales.ts`).
- **Couche Domaine Pure (`web/src/domain/`) :** Strictement zéro import depuis `i18n/`, `ui/`, `vm/`, `terminal/`, `audit/`, `session/` ou `corrector/` (vérifié par test unitaire automatisé).
- **Double Canal Série (`v86`) :** `ttyS0` gère la PTY UTF-8 interactive `xterm.js` (avec `PacedSerialSender`), tandis que `ttyS1` achemine les appels RPC structurés (`PING`, `SET_USER`, `SET_HOSTNAME`, `RESIZE`, `PROGRESS`, `AUDIT`, `RESTORE`) vers le démon root `bashcrawl-audit-daemon`.
- **Démarrage Rapide par State Snapshot :** Alpine Linux démarre une seule fois au build (`scripts/generate-snapshot.ts`) puis redémarre en quelques secondes dans le navigateur depuis `initial_state.bin.gz`.
- **Durcissement Sécurité :** Plafonds anti zip-bomb en streaming (`32 Mio`/entrée, `64 Mio` cumulés, `4 Mio` rapport `.txt`), cartes sans prototype (`Object.create(null)`), validation stricte du schéma `estado.json`, décodage Bash `printf %q` et `escapeHtml` partagé anti-XSS.

## ⚡ Démarrage Rapide et Développement (Docker + Bun, Zéro `npm`)

Prérequis : **Docker** (avec prise en charge `linux/386`) et **Bun ≥ 1.1** (ne jamais utiliser `npm`).

```bash
# 1. Installer les dépendances figées
bun install --frozen-lockfile

# 2. Construire l'invité Alpine Linux i386, télécharger v86 vérifié et générer le State Snapshot
bun run build:guest
bun run fetch:v86
bun run build:snapshot

# 3. Vérifier les types et compiler le site statique haché dans dist/
bun run typecheck
bun run build:web

# 4. Lancer les suites de tests automatisés
bun test tests/unit        # 172 tests unitaires sur 27 fichiers
bun test                   # Unitaires + tests d'intégration VM v86 headless
bun run test:e2e           # Suite E2E Playwright en direct sur Chromium

# 5. Construire et démarrer le serveur statique conteneurisé (nginx:1.27-alpine)
docker compose up -d --build
```

## 🤖 Développement Assisté par IA
Ce projet a été construit en *pair-programming* intensif humain–IA, alliant pédagogie de terrain et pilotage architectural humain à des assistants avancés de code et d'audit, validé par une batterie de tests rigoureuse (172 tests unitaires, tests d'intégration VM et specs E2E Playwright en direct).

## 📜 Licence et Crédits
Ce projet est l'œuvre de [Miguel Páramos](https://www.miguelparamos.com) (© 2026) et est distribué sous licence **GNU General Public License v3.0 (GPLv3)**. Consultez [LICENSE](LICENSE) et [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) pour les textes intégraux et attributions (**Bashcrawl** GPLv3, **v86** BSD 2-Clause, **xterm.js** MIT, **fflate** MIT, **Alpine Linux**).
