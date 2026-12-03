# Licencias de Terceros y Atribuciones

**Terminales y Mazmorras** se distribuye bajo la licencia **GNU General Public License v3.0 (GPLv3)** (véase [`LICENSE`](LICENSE)).  
A continuación se recogen las atribuciones y textos de licencia completos de los componentes de terceros integrados o ejecutados en el proyecto.

---

## 1. Bashcrawl (Juego original)

- **Proyecto original:** `bashcrawl` (`bashcrawl-stable-2024.02.09`)
- **Licencia:** GNU General Public License v3.0 (GPLv3)
- **Uso en este proyecto:** `game-src/` contiene la traducción al español y ampliación didáctica del árbol de mazmorras y scripts originales de Bashcrawl, distribuida como obra derivada bajo la misma licencia GPLv3 (véase [`LICENSE`](LICENSE) y [`game-src/LICENSE`](game-src/LICENSE)).

---

## 2. v86 (Emulador x86 en WebAssembly / JavaScript)

- **Repositorio:** <https://github.com/copy/v86>
- **Licencia:** BSD 2-Clause License

```text
Copyright (c) 2012, The v86 contributors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

---

## 3. xterm.js y `@xterm/addon-fit`

- **Repositorio:** <https://github.com/xtermjs/xterm.js>
- **Licencia:** MIT License

```text
Copyright (c) 2017-2019, The xterm.js authors (https://github.com/xtermjs/xterm.js)
Copyright (c) 2014-2016, SourceLair Private Company (https://www.sourcelair.com)
Copyright (c) 2012-2013, Christopher Jeffrey (https://github.com/chjj/)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

## 4. fflate (Compresión ZIP / GZIP en navegador)

- **Repositorio:** <https://github.com/101arrowz/fflate>
- **Licencia:** MIT License

```text
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

## 5. Alpine Linux (Sistema operativo invitado ejecutado en `v86`)

- **Sitio oficial:** <https://alpinelinux.org/>
- **Licencias del SO invitado:** El sistema invitado empaquetado como imagen independiente para `v86` incluye paquetes de software libre bajo distintas licencias (entre ellas **GPLv2-only** para el kernel Linux y BusyBox, **MIT** para `musl`, y **GPLv3** para GNU `bash`, `coreutils` y `nano`).
- **Cumplimiento y oferta de código fuente:** Este repositorio **no** almacena binarios precompilados de Alpine Linux en el historial Git; únicamente incluye el `Dockerfile` y scripts reproducibles de construcción desde los repositorios oficiales de Alpine (`aports`). Junto con los artefactos compilados en `dist/` se acompaña el inventario exacto de paquetes instalados (`ALPINE_PACKAGES.txt`) y la referencia a los fuentes oficiales correspondientes en <https://git.alpinelinux.org/aports/>.
