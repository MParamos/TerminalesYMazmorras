import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { TranscriptBuffer } from "./transcriptBuffer";

export interface TerminalControllerOptions {
  readonly container: HTMLElement;
  readonly onInput: (text: string) => void;
  readonly onResize: (cols: number, rows: number) => void;
}

/**
 * Controlador de `xterm.js` + `FitAddon` conectado al flujo de bytes UTF-8 de `ttyS0`.
 * Mantiene el buffer crudo de la sesión actual únicamente en RAM para la transcripción final.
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

  writeByte(byte: number): void {
    const text = this.decoder.decode(new Uint8Array([byte]), { stream: true });
    if (text) {
      this.transcript.append(text);
      this.terminal.write(text);
    }
  }

  writeSystemNotice(message: string): void {
    this.terminal.writeln(`\r\n\x1b[1;36m${message}\x1b[0m\r\n`);
  }

  fit(): void {
    this.fitAddon.fit();
    const { cols, rows } = this.terminal;
    if (cols > 0 && rows > 0 && (cols !== this.lastCols || rows !== this.lastRows)) {
      this.lastCols = cols;
      this.lastRows = rows;
      this.options.onResize(cols, rows);
    }
  }

  getDimensions(): { cols: number; rows: number } {
    return { cols: this.terminal.cols || 80, rows: this.terminal.rows || 24 };
  }

  focus(): void {
    this.terminal.focus();
  }

  clearScreen(): void {
    this.terminal.reset();
  }

  resetTranscript(): void {
    this.transcript.reset();
  }

  getTranscriptLength(): number {
    return this.transcript.getLength();
  }

  getRawTranscript(): string {
    return this.transcript.getRaw();
  }

  waitForCleanOutputAfter(fromRawOffset: number, pattern: RegExp, timeoutMs = 15_000): Promise<boolean> {
    return this.transcript.waitForCleanMatchAfter(fromRawOffset, pattern, timeoutMs);
  }

  dispose(): void {
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeObserver.disconnect();
    this.transcript.dispose();
    this.terminal.dispose();
  }
}
