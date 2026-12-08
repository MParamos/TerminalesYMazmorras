/**
 * Shared virtual hardware specification for the `v86` x86 emulator.
 *
 * Used by both the offline snapshot generator (`scripts/generate-snapshot.ts`)
 * and the browser runtime bridge (`web/src/vm/v86Bridge.ts`).
 */

/**
 * Canonical VM hardware topology for snapshot creation and restoration.
 *
 * Invariant: `v86.restore_state()` requires the exact same memory sizes and device
 * configuration that were active when `v86.save_state()` captured the snapshot.
 */
export const VM_HARDWARE_CONFIG = {
  memory_size: 128 * 1024 * 1024,
  vga_memory_size: 8 * 1024 * 1024,
  uart1: true,
  disable_mouse: true,
  disable_speaker: true,
  cmdline: "console=ttyS0 quiet mitigations=off",
} as const;
