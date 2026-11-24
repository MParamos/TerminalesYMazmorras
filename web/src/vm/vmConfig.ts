/**
 * Configuración hardware única y compartida entre el generador de snapshot
 * (`scripts/generate-snapshot.ts`) y el puente del navegador (`web/src/vm/v86Bridge.ts`).
 *
 * `v86.restore_state()` exige exactamente la misma topología de memoria y
 * dispositivos que la utilizada al invocar `v86.save_state()`.
 */
export const VM_HARDWARE_CONFIG = {
  memory_size: 128 * 1024 * 1024,
  vga_memory_size: 8 * 1024 * 1024,
  uart1: true,
  disable_mouse: true,
  disable_speaker: true,
  cmdline: "console=ttyS0 quiet mitigations=off",
} as const;
