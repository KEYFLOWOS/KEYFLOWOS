import { useSyncExternalStore } from "react";

export type SensoryCue = "tick" | "tap" | "confirm" | "warning" | "rune" | "detent";

export interface HoldChargeHandle {
  /** Update continuous hold progress in [0, 1] — glides pitch D4 -> A4. */
  update: (progress: number) => void;
  /** Lock in the hold action with a warm harmonic triad and haptic burst. */
  commit: () => void;
  /** Release early with a soft downward exhale. */
  cancel: () => void;
}

const SOUND_PREF_KEY = "kf_sensory_sound";
const VOLUME_PREF_KEY = "kf_sensory_volume";
const DEFAULT_VOLUME = 0.32;

const soundListeners = new Set<() => void>();
const volumeListeners = new Set<() => void>();

let sharedAudioCtx: AudioContext | null = null;

/**
 * Pure Just-Intonation frequency ratios anchored to warm D4 obsidian tuning.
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

/**
 * Quiet-first gesture unlock: if the user has never explicitly muted sound
 * (no stored preference yet), arm audio softly on their first intentional gesture.
 * If they explicitly chose "off", respect their mute choice strictly.
 */
export function armSensoryOnFirstGesture(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const existing = window.localStorage.getItem(SOUND_PREF_KEY);
    if (existing === "off") return false;
    if (existing !== "on") {
      setSensorySoundEnabled(true);
    }
    return true;
  } catch {
    return false;
  }
}

export function getSensoryVolume(): number {
  if (typeof window === "undefined") return DEFAULT_VOLUME;
  try {
    const raw = window.localStorage.getItem(VOLUME_PREF_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_VOLUME;
    return Math.max(0, Math.min(1, parsed));
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function setSensoryVolume(volume: number): void {
  if (typeof window === "undefined") return;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : DEFAULT_VOLUME));
  try {
    window.localStorage.setItem(VOLUME_PREF_KEY, clamped.toFixed(2));
  } catch {
    // Ignore storage errors.
  }
  for (const listener of volumeListeners) listener();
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

function subscribeVolumePref(listener: () => void): () => void {
  volumeListeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      volumeListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === VOLUME_PREF_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    volumeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Hydration-safe subscription to the user's procedural sound preference. */
export function useSensorySoundEnabled(): boolean {
  return useSyncExternalStore(subscribeSoundPref, getSensorySoundEnabled, () => false);
}

/** Hydration-safe subscription to the user's master sensory volume [0, 1]. */
export function useSensoryVolume(): number {
  return useSyncExternalStore(subscribeVolumePref, getSensoryVolume, () => DEFAULT_VOLUME);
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
      case "detent":
        navigator.vibrate(6);
        return;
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

function connectWithPan(ctx: AudioContext, node: AudioNode, pan: number, startAt: number): void {
  if (typeof ctx.createStereoPanner === "function" && Number.isFinite(pan) && pan !== 0) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startAt);
    node.connect(panner);
    panner.connect(ctx.destination);
  } else {
    node.connect(ctx.destination);
  }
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
  const volumeScale = getSensoryVolume() / DEFAULT_VOLUME;
  const effectiveGain = Math.max(0.0002, Math.min(0.18, opts.peakGain * volumeScale));
  if (getSensoryVolume() <= 0.001) return;

  const startAt = ctx.currentTime + (opts.delaySec ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.wave;
  osc.frequency.setValueAtTime(opts.startFreq, startAt);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), startAt + opts.durationSec);

  // Smooth 3ms attack and exponential release to eliminate harsh DC pops.
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(effectiveGain, startAt + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + opts.durationSec);

  osc.connect(gain);
  connectWithPan(ctx, gain, opts.pan ?? 0, startAt);
  osc.start(startAt);
  osc.stop(startAt + opts.durationSec + 0.01);
}

/**
 * Zero-download procedural Just-Intonation Web Audio micro-tones with smooth ADSR envelopes,
 * velocity-mapped gain, stereo panning, and 12ms psychoacoustic iOS/desktop detent clicks.
 */
export function playSensoryTone(
  cue: SensoryCue,
  opts: { force?: boolean; pan?: number; step?: number; gainScale?: number } = {},
): void {
  if (!opts.force && !getSensorySoundEnabled()) return;
  if (getSensoryVolume() <= 0.001 && !opts.force) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const pan = opts.pan ?? 0;
    const g = Math.max(0.5, Math.min(1.5, opts.gainScale ?? 1));
    switch (cue) {
      case "detent":
        // Ultra-short 14ms psychoacoustic tactile "thock" — creates haptic feel on iOS & desktop.
        scheduleTone(ctx, { startFreq: 190, endFreq: 72, durationSec: 0.016, peakGain: 0.042 * g, wave: "triangle", pan });
        return;
      case "tick":
        scheduleTone(ctx, { startFreq: 587.33, endFreq: 440, durationSec: 0.032, peakGain: 0.028 * g, wave: "triangle", pan });
        return;
      case "tap":
        scheduleTone(ctx, { startFreq: 440, endFreq: 293.66, durationSec: 0.044, peakGain: 0.034 * g, wave: "sine", pan });
        return;
      case "rune": {
        const idx = Math.max(0, Math.min(JUST_INTONATION_RATIOS.length - 1, opts.step ?? 0));
        const freq = RUNE_BASE_HZ * JUST_INTONATION_RATIOS[idx];
        const spatialPan = pan || (idx - 1.5) * 0.22;
        scheduleTone(ctx, { startFreq: freq, endFreq: freq, durationSec: 0.19, peakGain: 0.036 * g, wave: "sine", pan: spatialPan });
        scheduleTone(ctx, { startFreq: freq * 2, endFreq: freq * 2, durationSec: 0.14, delaySec: 0.012, peakGain: 0.012 * g, wave: "triangle", pan: -spatialPan * 0.5 });
        return;
      }
      case "confirm": {
        // Just-intonation major triad bloom (1:1 -> 5:4 -> 3:2)
        const base = 440;
        scheduleTone(ctx, { startFreq: base, endFreq: base, durationSec: 0.16, peakGain: 0.036 * g, wave: "sine", pan: Math.max(-0.8, pan - 0.18) });
        scheduleTone(ctx, { startFreq: base * (5 / 4), endFreq: base * (5 / 4), durationSec: 0.18, delaySec: 0.035, peakGain: 0.032 * g, wave: "sine", pan });
        scheduleTone(ctx, { startFreq: base * (3 / 2), endFreq: base * (3 / 2), durationSec: 0.24, delaySec: 0.07, peakGain: 0.038 * g, wave: "sine", pan: Math.min(0.8, pan + 0.18) });
        return;
      }
      case "warning":
        scheduleTone(ctx, { startFreq: 220, endFreq: 146.83, durationSec: 0.13, peakGain: 0.044 * g, wave: "sine", pan });
        return;
    }
  } catch {
    // Ignore autoplay blocks prior to user gesture.
  }
}

/**
 * Continuous Press-and-Hold Charge Synthesizer.
 * Glides smoothly across a pure just-intonation fifth (D4 -> A4) as the user
 * holds a high-stakes governance action, locking in with a triad on commit.
 */
export function startHoldCharge(opts: { pan?: number } = {}): HoldChargeHandle {
  const noop: HoldChargeHandle = { update: () => {}, commit: () => {}, cancel: () => {} };
  if (!getSensorySoundEnabled() || getSensoryVolume() <= 0.001) return noop;
  try {
    const ctx = getAudioContext();
    if (!ctx) return noop;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const volumeScale = getSensoryVolume() / DEFAULT_VOLUME;

    osc.type = "sine";
    osc.frequency.setValueAtTime(RUNE_BASE_HZ, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.min(0.06, 0.018 * volumeScale), now + 0.04);

    osc.connect(gain);
    connectWithPan(ctx, gain, opts.pan ?? 0, now);
    osc.start(now);

    let stopped = false;
    const teardown = (targetFreq: number, fadeSec: number) => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      try {
        osc.frequency.cancelScheduledValues(t);
        osc.frequency.exponentialRampToValueAtTime(Math.max(60, targetFreq), t + fadeSec);
        gain.gain.cancelScheduledValues(t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + fadeSec);
        osc.stop(t + fadeSec + 0.015);
      } catch {
        // Ignore teardown race.
      }
    };

    return {
      update: (progress: number) => {
        if (stopped) return;
        const p = Math.max(0, Math.min(1, progress));
        const freq = RUNE_BASE_HZ * (1 + 0.5 * p); // D4 -> A4 (exact 3:2 fifth)
        const targetGain = Math.min(0.08, (0.018 + 0.026 * p) * volumeScale);
        const t = ctx.currentTime;
        osc.frequency.setTargetAtTime(freq, t, 0.025);
        gain.gain.setTargetAtTime(targetGain, t, 0.03);
      },
      commit: () => {
        teardown(RUNE_BASE_HZ * 1.5, 0.06);
        triggerSensoryHaptic("confirm");
        playSensoryTone("confirm", { pan: opts.pan });
      },
      cancel: () => {
        teardown(RUNE_BASE_HZ * 0.85, 0.09);
      },
    };
  } catch {
    return noop;
  }
}

/** Ascending just-intonation chime for progressive rune lock unlocks (0..4). */
export function playRuneChime(step: number): void {
  triggerSensoryHaptic("rune");
  playSensoryTone("rune", { step });
}

/** Unified sensory feedback cue: tactile haptic + optional procedural acoustic micro-tone. */
export function fireSensory(
  cue: SensoryCue,
  opts?: { pan?: number; step?: number; gainScale?: number; force?: boolean },
): void {
  triggerSensoryHaptic(cue);
  playSensoryTone(cue, opts);
}
