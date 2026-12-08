/**
 * Terminal transcript sanitizer for plain-text submission reports.
 *
 * Strips ANSI/VT100 escape sequences, carriage-return line overwrites, and raw
 * control bytes while preserving UTF-8 characters (diacritics, box-drawing, Unicode art).
 */

const OSC_SEQUENCE_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const CSI_SEQUENCE_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ESC_SINGLE_RE = /\x1b[@-Z\\-_]/g;
const CHARSET_ESC_RE = /\x1b[()*+][0-9A-Za-z]/g;

/**
 * Strips ANSI/VT100 escape sequences, control characters, and backspaces (`\x08`)
 * from raw terminal output, preserving UTF-8 text (accents, `ñ`, ASCII/Unicode art)
 * for the plain-text `.txt` delivery transcript.
 *
 * Also normalizes CRLF to LF, collapses stray `\r` overwrites to the last non-empty
 * segment, trims trailing horizontal whitespace per line, and collapses runs of 3+
 * consecutive blank lines to a single blank line.
 */
export function cleanAnsiTranscript(raw: string): string {
  const withoutOsc = raw.replace(OSC_SEQUENCE_RE, "");
  const withoutCsi = withoutOsc.replace(CSI_SEQUENCE_RE, "");
  const withoutCharset = withoutCsi.replace(CHARSET_ESC_RE, "");
  const withoutEsc = withoutCharset.replace(ESC_SINGLE_RE, "");
  const normalizedNewlines = withoutEsc.replace(/\r\n/g, "\n");

  const lines = normalizedNewlines.split("\n");
  const cleanedLines = lines.map((line) => {
    // For bare carriage returns (e.g. in-place line overwrites), keep the last non-empty write
    const segments = line.split("\r");
    let effective = segments[0] ?? "";
    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i] ?? "";
      if (seg.length > 0) {
        effective = seg;
      }
    }

    // Apply backspaces (\x08) at the Unicode code-point level to avoid splitting surrogate pairs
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
