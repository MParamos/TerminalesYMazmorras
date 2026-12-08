/**
 * In-memory terminal transcript store for raw `ttyS0` output.
 *
 * Keeps raw decoded text solely in RAM for inclusion in exported `.zip` reports and
 * provides event-driven matching against ANSI-stripped output without busy polling.
 */

import { cleanAnsiTranscript } from "../domain/ansiCleaner";

/**
 * In-memory accumulator for raw `ttyS0` output with event-driven waiting for
 * ANSI-cleaned text patterns (used to detect shell prompts after user switch or restore).
 */
export class TranscriptBuffer {
  private chunks: string[] = [];
  private totalLength = 0;
  private readonly listeners = new Set<() => void>();

  /** Appends a decoded text chunk and notifies any active pattern waiters. */
  append(text: string): void {
    if (!text) return;
    this.chunks.push(text);
    this.totalLength += text.length;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  /** Clears all accumulated transcript chunks without removing pending listeners. */
  reset(): void {
    this.chunks = [];
    this.totalLength = 0;
  }

  /** Returns the total UTF-16 character length of the raw transcript accumulated so far. */
  getLength(): number {
    return this.totalLength;
  }

  /** Joins and returns the complete raw transcript, including ANSI escape sequences. */
  getRaw(): string {
    return this.chunks.join("");
  }

  /**
   * Waits until the ANSI-stripped output emitted at or after `fromRawOffset` matches `pattern`.
   * Resolves to `true` if matched before `timeoutMs`, or `false` if the timeout expires.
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

  /** Detaches all active update listeners. */
  dispose(): void {
    this.listeners.clear();
  }
}
