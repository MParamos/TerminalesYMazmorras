import { cleanAnsiTranscript } from "../domain/ansiCleaner";

/**
 * Acumulador en RAM de la salida cruda de `ttyS0` con soporte para esperar
 * patrones de texto limpio (sin secuencias ANSI) sin sondeo activo.
 */
export class TranscriptBuffer {
  private chunks: string[] = [];
  private totalLength = 0;
  private readonly listeners = new Set<() => void>();

  append(text: string): void {
    if (!text) return;
    this.chunks.push(text);
    this.totalLength += text.length;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  reset(): void {
    this.chunks = [];
    this.totalLength = 0;
  }

  getLength(): number {
    return this.totalLength;
  }

  getRaw(): string {
    return this.chunks.join("");
  }

  /**
   * Espera a que el texto limpio emitido a partir de `fromRawOffset` cumpla `pattern`.
   * Devuelve `true` si coincidió antes de `timeoutMs`, o `false` si expiró el plazo.
   */
  waitForCleanMatchAfter(fromRawOffset: number, pattern: RegExp, timeoutMs: number): Promise<boolean> {
    const matchesNow = (): boolean => {
      const slice = this.getRaw().slice(Math.max(0, fromRawOffset));
      return pattern.test(cleanAnsiTranscript(slice));
    };

    if (matchesNow()) {
      return Promise.resolve(true);
    }

    return new Promise<boolean>((resolve) => {
      const onUpdate = (): void => {
        if (matchesNow()) {
          cleanup();
          resolve(true);
        }
      };

      const timer = setTimeout(() => {
        cleanup();
        resolve(false);
      }, timeoutMs);

      const cleanup = (): void => {
        clearTimeout(timer);
        this.listeners.delete(onUpdate);
      };

      this.listeners.add(onUpdate);
    });
  }

  dispose(): void {
    this.listeners.clear();
  }
}
