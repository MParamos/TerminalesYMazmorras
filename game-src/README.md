# ¡Bienvenido a Terminales y Mazmorras!

Este juego (basado en **Bashcrawl**, GNU GPLv3) sirve para enseñarte los conceptos básicos del uso de una terminal POSIX (Linux, BSD, UNIX).

## Pruébalo en tu máquina

Para empezar a jugar, abre una terminal.

Escribe las letras "cd " (solo las letras, sin las comillas) en la terminal...

Luego un espacio (pulsa la barra espaciadora)...

Después arrastra y suelta el directorio ``entrada`` de la carpeta ``terminales y mazmorras`` dentro de tu terminal.

Si tu terminal te pregunta qué quieres hacer con lo que acabas de arrastrar, selecciona "Pegar ubicación" ("Paste location").
Si no pregunta, pegará directamente la ruta de la carpeta que acabas de arrastrar.

Una vez que tengas algo como:

```
$ cd "/home/tu_usuario/terminales y mazmorras/entrada"
```

en la ventana de tu terminal, pulsa INTRO (RETURN).
La ruta exacta a `entrada` variará dependiendo de dónde hayas guardado el juego (recuerda usar comillas si la ruta contiene espacios).

Tu primer movimiento es muy importante.
Escribe esto en tu terminal:

```
cat pergamino
```

Ya estás jugando al juego.
Que los dioses te salven.

## Comandos adicionales de esta edición ampliada en español

A partir del segundo nivel de carpetas (como `sotano`), los pergaminos te guiarán para practicar comandos fundamentales adicionales según lo que encuentres en cada habitación:

- `rm`: Desactiva y elimina las bombas (`bomba.txt`) que encuentres en algunas salas (`rm bomba.txt`).
- `mv`: Recoge los botines (`loot_1.txt`, `loot_2.txt`, etc.) y muévelos a la carpeta `entrada`.
- `cp`: Copia el mensaje grabado en el muro (`mensaje_pared.txt`) a la carpeta `entrada`, además de duplicar objetos mágicos.
- `cat >`: En la habitación más profunda de las catacumbas, deja constancia de tu visita ejecutando `cat > "Nombre Apellidos estuvo aquí"` (escribe tu mensaje, pulsa INTRO y finaliza con `Ctrl+D`).

## Basado en Bashcrawl

Esta edición en español forma parte de **Terminales y Mazmorras** y está basada en la obra original **Bashcrawl** (GNU GPLv3).

- Versión original en línea en mybinder: [![Binder](https://mybinder.org/badge_logo.svg)](https://mybinder.org/v2/gl/nthiery%2Fbashcrawl/HEAD).

## NOTAS PARA macOS X

Si descargas el código fuente en formato ZIP en macOS con `Finder` / `Archive Utility`, es posible que los archivos queden marcados como ejecutables. Para evitarlo, descomprime desde la terminal:

1. Abre tu aplicación de terminal favorita (por ejemplo, `Terminal.app` o `iTerm2`).
2. Navega hasta el directorio donde quieras descomprimir el archivo zip:
   ```
   cd /ruta/al/destino
   ```
3. Descomprime el archivo con `unzip` y entra en la carpeta de inicio del juego:
   ```
   cd "terminales y mazmorras/entrada"
   ```

¡En este punto ya estás dentro del juego! ¡Diviértete!
