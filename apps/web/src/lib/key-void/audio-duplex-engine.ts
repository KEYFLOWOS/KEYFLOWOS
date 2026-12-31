/**
 * KEYFLOWOS Full-Duplex Audio Telemetry & <150ms Barge-In Engine.
 *
 * Pure Web Audio API (zero external dependencies, D-403 compliant):
 *  - Extracts 300Hz–3400Hz human vocal-band FFT energy from AnalyserNode at 60fps
 *    with zero React re-renders (writes to a mutable telemetry ref read directly
 *    inside Three.js `useFrame`).
 *  - Hardware Acoustic Echo Cancellation (`echoCancellation: true`,
 *    `noiseSuppression: true`, `autoGainControl: true`) + muted GainNode(0)
 *    monitor routing so zero microphone feedback ever reaches speakers.
 *  - Deterministic <150ms barge-in detector with adaptive ambient noise floor
 *    and `disallowInterruptions` transaction lock for irreversible DB writes.
 */

export interface KeyAudioTelemetry {
  inputLevel: number;
  outputLevel: number;
  voiceBandEnergy: number;
  bands: [number, number, number, number, number];
  bargeInArmed: boolean;
}

export function createInitialAudioTelemetry(): KeyAudioTelemetry {
  return {
    inputLevel: 0,
    outputLevel: 0,
    voiceBandEnergy: 0,
    bands: [0, 0, 0, 0, 0],
    bargeInArmed: false,
  };
}

/**
 * Pure deterministic DSP: extracts normalized energy (0..1) strictly within
 * the human vocal formant band (300Hz–3400Hz), ignoring low-frequency HVAC/fan
 * rumble (<250Hz) and high-frequency mic hiss (>4000Hz).
 */
export function computeVoiceBandEnergy(
  freqData: Uint8Array,
  sampleRate = 48000,
  fftSize = 512,
): number {
  if (freqData.length === 0 || sampleRate <= 0 || fftSize <= 0) return 0;
  const binHz = sampleRate / fftSize;
  const startBin = Math.max(0, Math.floor(300 / binHz));
  const endBin = Math.min(freqData.length - 1, Math.ceil(3400 / binHz));
  if (endBin < startBin) return 0;

  let sum = 0;
  let count = 0;
  for (let i = startBin; i <= endBin; i += 1) {
    sum += freqData[i];
    count += 1;
  }
  return count > 0 ? Math.min(1, Math.max(0, sum / (count * 255))) : 0;
}

/**
 * Computes 5 crisp log-spaced equalizer bars (0..1) for KEY's live voice strip.
 */
export function computeEqualizerBands(freqData: Uint8Array): [number, number, number, number, number] {
  if (freqData.length < 16) return [0, 0, 0, 0, 0];
  const ranges: readonly [number, number][] = [
    [2, 5],
    [6, 11],
    [12, 22],
    [23, 40],
    [41, 72],
  ];
  const out: number[] = [];
  for (const [lo, hi] of ranges) {
    const end = Math.min(hi, freqData.length - 1);
    let peak = 0;
    for (let i = lo; i <= end; i += 1) {
      if (freqData[i] > peak) peak = freqData[i];
    }
    out.push(Math.min(1, peak / 255));
  }
  return [out[0] ?? 0, out[1] ?? 0, out[2] ?? 0, out[3] ?? 0, out[4] ?? 0];
}

export interface BargeInConfig {
  /** Sustained speech duration required to trigger barge-in (default 120ms, <150ms target). */
  sustainMs?: number;
  /** Minimum absolute vocal energy floor (0..1). */
  minThreshold?: number;
  /** Multiplier above adaptive ambient noise floor. */
  floorMultiplier?: number;
  /** Cooldown between barge-in triggers to prevent double-fires. */
  cooldownMs?: number;
}

/**
 * Deterministic <150ms Barge-In State Machine (unit-testable without Web Audio).
 */
export class BargeInDetector {
  private readonly sustainMs: number;
  private readonly minThreshold: number;
  private readonly floorMultiplier: number;
  private readonly cooldownMs: number;

  private ambientFloor = 0.04;
  private speechOnsetAt: number | null = null;
  private lastTriggerAt = -Infinity;
  private interruptionsDisallowed = false;

  constructor(config: BargeInConfig = {}) {
    this.sustainMs = config.sustainMs ?? 120;
    this.minThreshold = config.minThreshold ?? 0.16;
    this.floorMultiplier = config.floorMultiplier ?? 2.4;
    this.cooldownMs = config.cooldownMs ?? 650;
  }

  setDisallowInterruptions(locked: boolean): void {
    this.interruptionsDisallowed = locked;
    if (locked) this.speechOnsetAt = null;
  }

  isLocked(): boolean {
    return this.interruptionsDisallowed;
  }

  getAmbientFloor(): number {
    return this.ambientFloor;
  }

  reset(): void {
    this.speechOnsetAt = null;
  }

  /**
   * Feed one vocal-band energy sample (0..1) at timestamp `nowMs`.
   * Returns `true` strictly when human barge-in speech has been sustained
   * >= `sustainMs` while KEY is actively speaking and not write-locked.
   */
  sample(energy: number, isAgentSpeaking: boolean, nowMs: number): boolean {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(energy) ? energy : 0));

    if (!isAgentSpeaking) {
      // Track ambient room floor gently while KEY is quiet
      this.ambientFloor = this.ambientFloor * 0.94 + clamped * 0.06;
      this.speechOnsetAt = null;
      return false;
    }

    if (this.interruptionsDisallowed) {
      this.speechOnsetAt = null;
      return false;
    }

    if (nowMs - this.lastTriggerAt < this.cooldownMs) {
      return false;
    }

    const threshold = Math.min(0.65, Math.max(this.minThreshold, this.ambientFloor * this.floorMultiplier));
    if (clamped >= threshold) {
      if (this.speechOnsetAt === null) {
        this.speechOnsetAt = nowMs;
      } else if (nowMs - this.speechOnsetAt >= this.sustainMs) {
        this.lastTriggerAt = nowMs;
        this.speechOnsetAt = null;
        return true;
      }
    } else {
      // Smoothly decay onset if momentary noise drops below threshold
      this.speechOnsetAt = null;
      this.ambientFloor = this.ambientFloor * 0.98 + clamped * 0.02;
    }
    return false;
  }
}

/**
 * Browser Web Audio Controller connecting AEC microphone + TTS audio playback
 * into a zero-rerender 60fps telemetry ref + <150ms barge-in callback.
 */
export class KeyDuplexAudioController {
  private ctx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private outAnalyser: AnalyserNode | null = null;
  private connectedAudioEls = new WeakSet<HTMLAudioElement>();
  private rafId: number | null = null;
  private readonly detector = new BargeInDetector();
  private isSpeakingFn: () => boolean = () => false;
  private onBargeInFn: () => void = () => {};
  private readonly telemetryRef: { current: KeyAudioTelemetry };
  private micBins: Uint8Array<ArrayBuffer> = new Uint8Array(256);
  private outBins: Uint8Array<ArrayBuffer> = new Uint8Array(256);

  constructor(telemetryRef: { current: KeyAudioTelemetry }) {
    this.telemetryRef = telemetryRef;
  }

  configureCallbacks(opts: { isAgentSpeaking: () => boolean; onBargeIn: () => void }): void {
    this.isSpeakingFn = opts.isAgentSpeaking;
    this.onBargeInFn = opts.onBargeIn;
  }

  setDisallowInterruptions(locked: boolean): void {
    this.detector.setDisallowInterruptions(locked);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async startMicMonitor(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return false;
    if (this.micStream && this.micAnalyser) {
      this.startLoop();
      return true;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      const ctx = this.ensureContext();
      if (!ctx) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      // Route through GainNode(0) so audio graph evaluates with ZERO speaker feedback
      const muted = ctx.createGain();
      muted.gain.value = 0;
      source.connect(analyser);
      analyser.connect(muted);
      muted.connect(ctx.destination);

      this.micStream = stream;
      this.micAnalyser = analyser;
      this.micBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.telemetryRef.current.bargeInArmed = true;
      this.startLoop();
      return true;
    } catch {
      this.telemetryRef.current.bargeInArmed = false;
      return false;
    }
  }

  attachOutputAudio(audioEl: HTMLAudioElement): void {
    const ctx = this.ensureContext();
    if (!ctx || this.connectedAudioEls.has(audioEl)) return;
    try {
      const source = ctx.createMediaElementSource(audioEl);
      if (!this.outAnalyser) {
        this.outAnalyser = ctx.createAnalyser();
        this.outAnalyser.fftSize = 512;
        this.outAnalyser.smoothingTimeConstant = 0.72;
        this.outBins = new Uint8Array(new ArrayBuffer(this.outAnalyser.frequencyBinCount));
        this.outAnalyser.connect(ctx.destination);
      }
      source.connect(this.outAnalyser);
      this.connectedAudioEls.add(audioEl);
      this.startLoop();
    } catch {
      // Fallback safely if media element already bound
    }
  }

  private startLoop(): void {
    if (this.rafId !== null || typeof window === "undefined") return;
    const tick = () => {
      const sampleRate = this.ctx?.sampleRate ?? 48000;
      let inputEnergy = 0;
      let outputEnergy = 0;
      let activeBands: [number, number, number, number, number] = [0, 0, 0, 0, 0];

      if (this.micAnalyser) {
        this.micAnalyser.getByteFrequencyData(this.micBins);
        inputEnergy = computeVoiceBandEnergy(this.micBins, sampleRate, this.micAnalyser.fftSize);
        activeBands = computeEqualizerBands(this.micBins);
      }
      if (this.outAnalyser && this.isSpeakingFn()) {
        this.outAnalyser.getByteFrequencyData(this.outBins);
        outputEnergy = computeVoiceBandEnergy(this.outBins, sampleRate, this.outAnalyser.fftSize);
        if (outputEnergy > inputEnergy) {
          activeBands = computeEqualizerBands(this.outBins);
        }
      }

      const prev = this.telemetryRef.current;
      prev.inputLevel = prev.inputLevel * 0.55 + Math.min(1, inputEnergy * 2.2) * 0.45;
      prev.outputLevel = prev.outputLevel * 0.5 + Math.min(1, outputEnergy * 2.4) * 0.5;
      prev.voiceBandEnergy = inputEnergy;
      prev.bands = activeBands;
      prev.bargeInArmed = Boolean(this.micAnalyser) && !this.detector.isLocked();

      if (this.micAnalyser && this.detector.sample(inputEnergy, this.isSpeakingFn(), performance.now())) {
        this.onBargeInFn();
      }

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stopMicMonitor(): void {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micAnalyser = null;
    this.telemetryRef.current.inputLevel = 0;
    this.telemetryRef.current.bargeInArmed = false;
    this.detector.reset();
  }

  dispose(): void {
    if (this.rafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopMicMonitor();
    this.outAnalyser = null;
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}
