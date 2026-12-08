/**
 * Heroic victory fanfare synthesized 100% locally via the Web Audio API.
 *
 * Loads no external audio assets and degrades silently in headless or audio-restricted environments.
 */

interface FanfareNote {
  readonly freq: number;
  readonly startSec: number;
  readonly durationSec: number;
  readonly gain: number;
  readonly type: OscillatorType;
}

const HEROIC_FANFARE_NOTES: readonly FanfareNote[] = [
  // Ascending opening call (G4 -> C5 -> E5 -> G5)
  { freq: 392.0, startSec: 0.0, durationSec: 0.14, gain: 0.14, type: "triangle" },
  { freq: 523.25, startSec: 0.14, durationSec: 0.14, gain: 0.16, type: "triangle" },
  { freq: 659.25, startSec: 0.28, durationSec: 0.14, gain: 0.16, type: "triangle" },
  { freq: 783.99, startSec: 0.42, durationSec: 0.28, gain: 0.18, type: "sawtooth" },
  // Heroic response (E5 -> G5 -> C6)
  { freq: 659.25, startSec: 0.72, durationSec: 0.14, gain: 0.16, type: "triangle" },
  { freq: 783.99, startSec: 0.86, durationSec: 0.16, gain: 0.18, type: "sawtooth" },
  // Triumphant final C-major chord (C4 + C5 + E5 + G5 + C6)
  { freq: 261.63, startSec: 1.04, durationSec: 1.05, gain: 0.14, type: "triangle" },
  { freq: 523.25, startSec: 1.04, durationSec: 1.05, gain: 0.11, type: "triangle" },
  { freq: 659.25, startSec: 1.04, durationSec: 1.05, gain: 0.11, type: "triangle" },
  { freq: 783.99, startSec: 1.04, durationSec: 1.05, gain: 0.11, type: "sawtooth" },
  { freq: 1046.5, startSec: 1.04, durationSec: 1.15, gain: 0.16, type: "triangle" },
];

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Schedules and plays the synthesized victory fanfare when Web Audio API is available,
 * closing the temporary `AudioContext` once playback completes.
 * Returns `true` if audio nodes were scheduled, or `false` in environments without audio support.
 */
export function playVictoryFanfare(): boolean {
  const Ctor = resolveAudioContextCtor();
  if (!Ctor) return false;

  try {
    const ctx = new Ctor();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 2600;
    masterFilter.connect(ctx.destination);

    const baseTime = ctx.currentTime + 0.03;

    for (const note of HEROIC_FANFARE_NOTES) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, baseTime + note.startSec);

      const t0 = baseTime + note.startSec;
      const tEnd = t0 + note.durationSec;
      gainNode.gain.setValueAtTime(0.0001, t0);
      gainNode.gain.linearRampToValueAtTime(note.gain, t0 + 0.025);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      osc.connect(gainNode);
      gainNode.connect(masterFilter);
      osc.start(t0);
      osc.stop(tEnd + 0.04);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2600);
    return true;
  } catch {
    return false;
  }
}
