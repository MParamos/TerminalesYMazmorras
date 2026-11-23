# ¡Bienvenido a Bashcrawl!

Este es un juego para enseñarte los conceptos básicos del uso de una terminal POSIX (Linux, BSD, UNIX).

## Pruébalo en tu máquina

Para empezar a jugar, abre una terminal.

Escribe las letras "cd " (solo las letras, sin las comillas) en la terminal...

Luego un espacio (pulsa la barra espaciadora)...

Después arrastra y suelta el directorio ``entrada`` de esta carpeta dentro de tu terminal.

Si tu terminal te pregunta qué quieres hacer con lo que acabas de arrastrar, selecciona "Pegar ubicación" ("Paste location").
Si no pregunta, pegará directamente la ruta de la carpeta que acabas de arrastrar.

Una vez que tengas algo como:

```
$ cd /home/tu_usuario/Downloads/bashcrawl/entrada
```

en la ventana de tu terminal, pulsa INTRO (RETURN).
La ruta exacta a `entrada` variará dependiendo de dónde hayas guardado el juego.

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

## Pruébalo en línea con mybinder

- Sigue este enlace: [![Binder](https://mybinder.org/badge_logo.svg)](https://mybinder.org/v2/gl/nthiery%2Fbashcrawl/HEAD).
- Espera unos segundos o un minuto hasta que aparezca el lanzador.
- Haz clic en el icono de Terminal.

Nota: las sesiones de mybinder son temporales; el juego se reinicia cada vez que te desconectas.
[Más información sobre el servicio mybinder](https://mybinder.readthedocs.io/en/latest/).

## NOTAS PARA macOS X

Parece que hay un problema con la `Utilidad de Compresión` (`Archive Utility`) estándar que se invoca desde `Finder` cuando se hace doble clic en un archivo zip para extraerlo en la carpeta actual, si descargas el archivo desde GitLab en lugar de usar `git clone`. Es posible que todos los archivos de la carpeta de destino queden marcados como ejecutables. Esto causará gran confusión al jugar, ya que los archivos de texto plano serán indistinguibles de los scripts ejecutables. Para evitar este problema:

1. Abre tu aplicación de terminal favorita (por ejemplo, `Terminal.app` o `iTerm2`).
2. Navega hasta el directorio donde quieras descomprimir el archivo zip:
   ```
   cd /ruta/al/destino
   ```
3. Escribe `unzip ` ('unzip' seguido de al menos un *espacio*).
4. Desde el `Finder`, arrastra el archivo zip a la ventana de tu terminal:
   ```
   unzip /Users/${USER}/Downloads/bashcrawl-master.zip
   ```
5. Pulsa `Intro` para descomprimir el contenido en el directorio actual.
6. En la ventana de la terminal, cambia al directorio `entrada`:
   ```
   cd bashcrawl-master/entrada
   ```

¡En este punto ya estás dentro del juego! ¡Diviértete!
