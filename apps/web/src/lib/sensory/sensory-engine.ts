import { useSyncExternalStore } from "react";

export type SensoryCue = "tick" | "tap" | "confirm" | "warning";

const SOUND_PREF_KEY = "kf_sensory_sound";
const soundListeners = new Set<() => void>();

let sharedAudioCtx: AudioContext | null = null;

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
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + opts.durationSec + 0.01);
}

/**
 * Zero-download procedural Web Audio micro-tones with smooth ADSR envelopes.
 * Fires only when the user has opted into sound (or when `force: true` is passed on toggle-on).
 */
export function playSensoryTone(cue: SensoryCue, opts: { force?: boolean } = {}): void {
  if (!opts.force && !getSensorySoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    switch (cue) {
      case "tick":
        scheduleTone(ctx, { startFreq: 620, endFreq: 440, durationSec: 0.035, peakGain: 0.032, wave: "triangle" });
        return;
      case "tap":
        scheduleTone(ctx, { startFreq: 420, endFreq: 280, durationSec: 0.048, peakGain: 0.038, wave: "sine" });
        return;
      case "confirm":
        scheduleTone(ctx, { startFreq: 523.25, endFreq: 523.25, durationSec: 0.16, peakGain: 0.04, wave: "sine" });
        scheduleTone(ctx, { startFreq: 783.99, endFreq: 783.99, durationSec: 0.22, delaySec: 0.045, peakGain: 0.042, wave: "sine" });
        return;
      case "warning":
        scheduleTone(ctx, { startFreq: 220, endFreq: 150, durationSec: 0.12, peakGain: 0.045, wave: "sine" });
        return;
    }
  } catch {
    // Ignore autoplay blocks prior to user gesture.
  }
}

/** Unified sensory feedback cue: tactile haptic + optional procedural acoustic micro-tone. */
export function fireSensory(cue: SensoryCue): void {
  triggerSensoryHaptic(cue);
  playSensoryTone(cue);
}
