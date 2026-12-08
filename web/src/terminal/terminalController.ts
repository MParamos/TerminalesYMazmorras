/**
 * Browser terminal view adapter built on `xterm.js` and `@xterm/addon-fit`.
 *
 * Bridges raw UTF-8 byte streams from the VM's `ttyS0` console into the rendered terminal,
 * tracks responsive container resizes, and records session output in `TranscriptBuffer`.
 */

import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { TranscriptBuffer } from "./transcriptBuffer";

/** Configuration and event hooks required to mount `TerminalController`. */
export interface TerminalControllerOptions {
  readonly container: HTMLElement;
  readonly onInput: (text: string) => void;
  readonly onResize: (cols: number, rows: number) => void;
}

/**
 * `xterm.js` + `FitAddon` controller connected to the UTF-8 byte stream of `ttyS0`.
 * Keeps the raw session buffer strictly in RAM for the final exported transcript.
 */
export class TerminalController {
  private readonly terminal: Terminal;
  private readonly fitAddon: FitAddon;
  private readonly decoder = new TextDecoder("utf-8");
  private readonly resizeObserver: ResizeObserver;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly transcript = new TranscriptBuffer();
  private lastCols = 0;
  private lastRows = 0;

  constructor(private readonly options: TerminalControllerOptions) {
    this.terminal = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
      fontSize: 15,
      lineHeight: 1.25,
      scrollback: 5000,
      theme: {
        background: "#0d1117",
        foreground: "#c9d1d9",
        cursor: "#10b981",
        cursorAccent: "#0d1117",
        selectionBackground: "rgba(59, 130, 246, 0.35)",
        black: "#0d1117",
        red: "#f87171",
        green: "#10b981",
        yellow: "#fbbf24",
        blue: "#60a5fa",
        magenta: "#c084fc",
        cyan: "#22d3ee",
        white: "#f3f4f6",
        brightBlack: "#6b7280",
        brightRed: "#fca5a5",
        brightGreen: "#34d399",
        brightYellow: "#fde68a",
        brightBlue: "#93c5fd",
        brightMagenta: "#d8b4fe",
        brightCyan: "#67e8f9",
        brightWhite: "#ffffff",
      },
    });

    this.fitAddon = new FitAddon();
    this.terminal.loadAddon(this.fitAddon);
    this.terminal.open(this.options.container);
    this.fit();

    this.terminal.onData((data) => {
      this.options.onInput(data);
    });

    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeTimer) clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.fit();
      }, 150);
    });
    this.resizeObserver.observe(this.options.container);
  }

  /** Decodes a single UTF-8 stream byte, appends it to the in-memory transcript, and writes it to `xterm.js`. */
  writeByte(byte: number): void {
    const text = this.decoder.decode(new Uint8Array([byte]), { stream: true });
    if (text) {
      this.transcript.append(text);
      this.terminal.write(text);
    }
  }

  /** Prints a highlighted local notice directly to the terminal without recording it in the VM transcript. */
  writeSystemNotice(message: string): void {
    this.terminal.writeln(`\r\n\x1b[1;36m${message}\x1b[0m\r\n`);
  }

  /** Recomputes terminal dimensions to fit its container and notifies `onResize` when `cols`/`rows` change. */
  fit(): void {
    this.fitAddon.fit();
    const { cols, rows } = this.terminal;
    if (cols > 0 && rows > 0 && (cols !== this.lastCols || rows !== this.lastRows)) {
      this.lastCols = cols;
      this.lastRows = rows;
      this.options.onResize(cols, rows);
    }
  }

  /** Returns the current terminal dimensions, falling back to `80x24` before layout settles. */
  getDimensions(): { cols: number; rows: number } {
    return { cols: this.terminal.cols || 80, rows: this.terminal.rows || 24 };
  }

  /** Focuses the terminal input element so keyboard events go straight to the shell. */
  focus(): void {
    this.terminal.focus();
  }

  /** Performs a full terminal reset, clearing the visible screen and scrollback state. */
  clearScreen(): void {
    this.terminal.reset();
  }

  /** Clears the accumulated in-memory transcript buffer. */
  resetTranscript(): void {
    this.transcript.reset();
  }

  /** Returns the current raw character offset in the transcript buffer. */
  getTranscriptLength(): number {
    return this.transcript.getLength();
  }

  /** Returns the full raw transcript captured since the last reset. */
  getRawTranscript(): string {
    return this.transcript.getRaw();
  }

  /** Waits until ANSI-stripped output after `fromRawOffset` matches `pattern` or `timeoutMs` elapses. */
  waitForCleanOutputAfter(fromRawOffset: number, pattern: RegExp, timeoutMs = 15_000): Promise<boolean> {
    return this.transcript.waitForCleanMatchAfter(fromRawOffset, pattern, timeoutMs);
  }

  /** Disconnects observers, clears pending timers, and disposes `xterm.js` resources. */
  dispose(): void {
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeObserver.disconnect();
    this.transcript.dispose();
    this.terminal.dispose();
  }
}
