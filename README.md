# Terminales y Mazmorras

Aplicación web 100 % estática de **Bashcrawl en Español (Edición Ampliada)** ejecutada íntegramente en el navegador del alumnado mediante **v86** + **Alpine Linux i386** + **xterm.js**, diseñada para aprender el uso real de una terminal POSIX sin depender del sistema operativo del aula ni almacenar datos personales en el servidor.

- **Autoría de la edición web y adaptación:** Miguel Páramos (© 2026)
- **Licencia:** [GNU General Public License v3.0 (GPLv3)](LICENSE)
- **Atribuciones de terceros:** [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)

---

## Características principales

- **Ejecución 100 % en el navegador:** El servidor (`nginx:alpine`) únicamente entrega archivos estáticos. Todo el sistema Linux emulado y la gestión de partidas ocurren en la memoria RAM del dispositivo del alumno.
- **Privacidad total en aulas compartidas:** No se utiliza `localStorage`, `sessionStorage`, cookies propias ni peticiones de red con datos del alumno. La única analítica es Umami (servidor propio, anónimo, sin cookies de rastreo), inyectada por el proxy inverso y declarada en el pie de página.
- **Arranque rápido mediante *State Snapshot*:** La máquina virtual restaura una instantánea de sesión ya iniciada en `~/terminales y mazmorras/entrada` y personaliza dinámicamente el usuario Linux (`$USER`, `$HOME`, `whoami` y *prompt*) con el nombre, apellidos y curso introducidos por el alumno.
- **Soporte completo de español (UTF-8) y utilidades POSIX:** Terminal serie `ttyS0` conectada a `xterm.js` con soporte íntegro de `ñ`, tildes, copiar/pegar, herramientas estándar de Linux (`grep`, `sed`, `find`, `tree`, `ifconfig`, etc.) y el editor `nano`.
- **Guardado único y reanudación portable (`.zip`):**
  - El botón **`Guardar partida (.zip)`** descarga `Terminales_Y_Mazmorras_Nombre_Apellidos.zip` en cualquier momento (con el prefijo traducido según el idioma activo: `Terminales_Y_Mazmorras_`, `Terminals_And_Dungeons_` o `Terminaux_Et_Donjons_`).
  - Incluye el informe `.txt` homónimo (cabecera con usuario Linux, auditoría automática de hitos, árbol final completo de `entrada/`, historial `.bash_history` y transcripción limpia) junto a la carpeta `partida/` para continuar otro día desde el modal inicial conservando usuario, sala, inventario (`$I`), vida (`$HP`), permisos `+x` y enlaces simbólicos.

---

## Estructura del proyecto

- `game-src/`: Código fuente de Bashcrawl en Español Ampliado (adaptado sin dependencia de `perl`).
- `alpine/`: Definición reproducible (`--platform=linux/386`) del sistema invitado Alpine Linux y el demonio de auditoría/restauración en `ttyS1`.
- `scripts/`: Descarga verificada de `v86`, generación automática del snapshot inicial y pruebas E2E.
- `web/`: Frontend modular en TypeScript compilado y testeado con **Bun** (sin `npm`).
- `tests/`: Batería de tests unitarios e integración VM.
- `docker/`: Configuración de `nginx:alpine` y despliegue contenerizado.

---

## Stack y requisitos de desarrollo

- **Docker** (soporte multi-arquitectura `linux/386` para el invitado Alpine)
- **Bun** (gestión de paquetes, compilación TypeScript y `bun test`; sin `npm`)

### Comandos habituales

```bash
# Instalar dependencias locales
bun install --frozen-lockfile

# Construir sistema invitado Alpine i386, descargar v86 y generar State Snapshot
bun run build:guest
bun run fetch:v86
bun run build:snapshot

# Compilar frontend estático en dist/
bun run typecheck
bun run build:web

# Ejecutar tests (unitarios, integración VM y E2E en Chromium real)
bun run test:unit
bun test
bun run test:e2e

# Despliegue contenerizado (nginx:1.27-alpine en red proxy_network)
docker compose up -d --build
```

---

## Créditos y licencias

- Basado en **Bashcrawl** (GNU GPLv3).
- Emulación x86 en navegador con **v86** (BSD 2-Clause).
- Emulador de terminal **xterm.js** y `@xterm/addon-fit` (MIT).
- Empaquetado ZIP en navegador con **fflate** (MIT).
- Sistema invitado sobre **Alpine Linux** (véase `THIRD_PARTY_LICENSES.md` para detalles de licencias y código fuente).
