import { useSyncExternalStore } from "react";

export type SensoryCue = "tick" | "tap" | "confirm" | "warning" | "rune";

const SOUND_PREF_KEY = "kf_sensory_sound";
const soundListeners = new Set<() => void>();

let sharedAudioCtx: AudioContext | null = null;

/**
 * Pure Just-Intonation frequency ratios anchored to warm A3/D4/A4 obsidian tuning.
 * 1:1 (Unison), 5:4 (Just Major 3rd), 3:2 (Just Perfect 5th), 15:8 (Just Major 7th), 2:1 (Octave).
 */
const JUST_INTONATION_RATIOS = [1, 5 / 4, 3 / 2, 15 / 8, 2] as const;
const RUNE_BASE_HZ = 293.66; // D4 warm fundamental

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function getSensorySoundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) === "on";
  } catch {
    return false;
  }
}

export function setSensorySoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? "on" : "off");
  } catch {
    // Ignore storage errors in private browsing.
  }
  for (const listener of soundListeners) listener();
}

function subscribeSoundPref(listener: () => void): () => void {
  soundListeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      soundListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOUND_PREF_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    soundListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Hydration-safe subscription to the user's opt-in procedural sound preference. */
export function useSensorySoundEnabled(): boolean {
  return useSyncExternalStore(subscribeSoundPref, getSensorySoundEnabled, () => false);
}

/**
 * Structured micro-haptic vocabulary across Android / supporting touch devices.
 * Safe silent no-op on desktop browsers, iOS Safari, or when reduced motion is preferred.
 */
export function triggerSensoryHaptic(cue: SensoryCue): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (prefersReducedMotion()) return;
  try {
    switch (cue) {
      case "tick":
        navigator.vibrate(8);
        return;
      case "tap":
        navigator.vibrate(14);
        return;
      case "rune":
        navigator.vibrate([10, 24, 14]);
        return;
      case "confirm":
        navigator.vibrate([12, 32, 18]);
        return;
      case "warning":
        navigator.vibrate([28, 36, 28]);
        return;
    }
  } catch {
    // Ignore blocked vibration calls before user gesture.
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  opts: {
    startFreq: number;
    endFreq: number;
    durationSec: number;
    delaySec?: number;
    peakGain: number;
    wave: OscillatorType;
    pan?: number;
  },
): void {
  const startAt = ctx.currentTime + (opts.delaySec ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.wave;
  osc.frequency.setValueAtTime(opts.startFreq, startAt);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), startAt + opts.durationSec);

  // Smooth 4ms attack and exponential release to eliminate harsh DC pops.
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(opts.peakGain, startAt + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + opts.durationSec);

  osc.connect(gain);
  if (typeof ctx.createStereoPanner === "function" && typeof opts.pan === "number" && opts.pan !== 0) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan)), startAt);
    gain.connect(panner);
    panner.connect(ctx.destination);
  } else {
    gain.connect(ctx.destination);
  }

  osc.start(startAt);
  osc.stop(startAt + opts.durationSec + 0.01);
}

/**
 * Zero-download procedural Just-Intonation Web Audio micro-tones with smooth ADSR envelopes
 * and optional spatial stereo panning.
 * Fires only when the user has opted into sound (or when `force: true` is passed on toggle-on).
 */
export function playSensoryTone(
  cue: SensoryCue,
  opts: { force?: boolean; pan?: number; step?: number } = {},
): void {
  if (!opts.force && !getSensorySoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const pan = opts.pan ?? 0;
    switch (cue) {
      case "tick":
        scheduleTone(ctx, { startFreq: 587.33, endFreq: 440, durationSec: 0.036, peakGain: 0.03, wave: "triangle", pan });
        return;
      case "tap":
        scheduleTone(ctx, { startFreq: 440, endFreq: 293.66, durationSec: 0.048, peakGain: 0.036, wave: "sine", pan });
        return;
      case "rune": {
        const idx = Math.max(0, Math.min(JUST_INTONATION_RATIOS.length - 1, opts.step ?? 0));
        const freq = RUNE_BASE_HZ * JUST_INTONATION_RATIOS[idx];
        const spatialPan = pan || (idx - 1.5) * 0.22;
        scheduleTone(ctx, { startFreq: freq, endFreq: freq, durationSec: 0.19, peakGain: 0.036, wave: "sine", pan: spatialPan });
        scheduleTone(ctx, { startFreq: freq * 2, endFreq: freq * 2, durationSec: 0.14, delaySec: 0.012, peakGain: 0.012, wave: "triangle", pan: -spatialPan * 0.5 });
        return;
      }
      case "confirm": {
        // Just-intonation major triad bloom (1:1 -> 5:4 -> 3:2)
        const base = 440;
        scheduleTone(ctx, { startFreq: base, endFreq: base, durationSec: 0.16, peakGain: 0.036, wave: "sine", pan: -0.18 });
        scheduleTone(ctx, { startFreq: base * (5 / 4), endFreq: base * (5 / 4), durationSec: 0.18, delaySec: 0.035, peakGain: 0.032, wave: "sine", pan: 0.0 });
        scheduleTone(ctx, { startFreq: base * (3 / 2), endFreq: base * (3 / 2), durationSec: 0.24, delaySec: 0.07, peakGain: 0.038, wave: "sine", pan: 0.18 });
        return;
      }
      case "warning":
        scheduleTone(ctx, { startFreq: 220, endFreq: 146.83, durationSec: 0.13, peakGain: 0.044, wave: "sine", pan });
        return;
    }
  } catch {
    // Ignore autoplay blocks prior to user gesture.
  }
}

/** Ascending just-intonation chime for progressive rune lock unlocks (0..4). */
export function playRuneChime(step: number): void {
  triggerSensoryHaptic("rune");
  playSensoryTone("rune", { step });
}

/** Unified sensory feedback cue: tactile haptic + optional procedural acoustic micro-tone. */
export function fireSensory(cue: SensoryCue, opts?: { pan?: number; step?: number }): void {
  triggerSensoryHaptic(cue);
  playSensoryTone(cue, opts);
}
