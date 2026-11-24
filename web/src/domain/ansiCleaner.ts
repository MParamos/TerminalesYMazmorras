const OSC_SEQUENCE_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const CSI_SEQUENCE_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ESC_SINGLE_RE = /\x1b[@-Z\\-_]/g;
const CHARSET_ESC_RE = /\x1b[()*+][0-9A-Za-z]/g;

/**
 * Limpia secuencias ANSI/VT100, caracteres de control y retrocesos (\x08)
 * preservando texto UTF-8 (ñ, tildes, arte ASCII/Unicode) para la transcripción .txt.
 */
export function cleanAnsiTranscript(raw: string): string {
  const withoutOsc = raw.replace(OSC_SEQUENCE_RE, "");
  const withoutCsi = withoutOsc.replace(CSI_SEQUENCE_RE, "");
  const withoutCharset = withoutCsi.replace(CHARSET_ESC_RE, "");
  const withoutEsc = withoutCharset.replace(ESC_SINGLE_RE, "");
  const normalizedNewlines = withoutEsc.replace(/\r\n/g, "\n");

  const lines = normalizedNewlines.split("\n");
  const cleanedLines = lines.map((line) => {
    // Si hay \r sueltos (p.ej. sobrescritura de línea), nos quedamos con la última escritura no vacía
    const segments = line.split("\r");
    let effective = segments[0] ?? "";
    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i] ?? "";
      if (seg.length > 0) {
        effective = seg;
      }
    }

    // Procesar backspaces (\x08) preservando code points UTF-8 completos
    const chars: string[] = [];
    for (const ch of effective) {
      const code = ch.codePointAt(0) ?? 0;
      if (code === 0x08) {
        chars.pop();
      } else if (code === 0x09 || code >= 0x20) {
        chars.push(ch);
      }
    }
    return chars.join("").replace(/[ \t]+$/g, "");
  });

  return cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
