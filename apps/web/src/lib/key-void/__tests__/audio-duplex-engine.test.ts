import { describe, it, expect } from "vitest";
import {
  BargeInDetector,
  computeEqualizerBands,
  computeVoiceBandEnergy,
} from "../audio-duplex-engine";

describe("audio-duplex-engine", () => {
  it("extracts strictly 300Hz-3400Hz vocal formant energy and ignores low-frequency rumble", () => {
    const bins = new Uint8Array(256);
    // Low-frequency HVAC rumble at bin 0-2 (<250Hz at 48kHz / 512 FFT = 93.75Hz/bin)
    bins[0] = 255;
    bins[1] = 255;
    bins[2] = 255;
    expect(computeVoiceBandEnergy(bins, 48000, 512)).toBe(0);

    // Clear human speech formants around 600Hz-2000Hz (bins 6..22)
    for (let i = 6; i <= 22; i += 1) bins[i] = 204;
    const vocal = computeVoiceBandEnergy(bins, 48000, 512);
    expect(vocal).toBeGreaterThan(0.35);
    expect(vocal).toBeLessThanOrEqual(1);
  });

  it("produces 5 bounded equalizer bars", () => {
    const bins = new Uint8Array(256);
    bins[4] = 128;
    bins[15] = 255;
    const bars = computeEqualizerBands(bins);
    expect(bars).toHaveLength(5);
    expect(bars[0]).toBeCloseTo(128 / 255, 2);
    expect(bars[2]).toBe(1);
    expect(bars[4]).toBe(0);
  });

  it("triggers barge-in under 150ms on sustained speech and ignores momentary cough spikes", () => {
    const detector = new BargeInDetector({ sustainMs: 120, minThreshold: 0.16, cooldownMs: 600 });

    // Momentary 50ms spike while speaking -> must NOT false-trigger
    expect(detector.sample(0.45, true, 100)).toBe(false);
    expect(detector.sample(0.42, true, 150)).toBe(false);
    expect(detector.sample(0.02, true, 180)).toBe(false);

    // Sustained human speech >= 120ms -> triggers cleanly at t=1130 (130ms)
    expect(detector.sample(0.4, true, 1000)).toBe(false);
    expect(detector.sample(0.42, true, 1060)).toBe(false);
    expect(detector.sample(0.44, true, 1130)).toBe(true);

    // Cooldown prevents immediate double-fire
    expect(detector.sample(0.48, true, 1300)).toBe(false);
    expect(detector.sample(0.48, true, 1450)).toBe(false);
  });

  it("respects disallowInterruptions lock during irreversible DB writes", () => {
    const detector = new BargeInDetector({ sustainMs: 100, minThreshold: 0.15 });
    detector.setDisallowInterruptions(true);
    expect(detector.sample(0.8, true, 0)).toBe(false);
    expect(detector.sample(0.8, true, 120)).toBe(false);
    expect(detector.sample(0.8, true, 260)).toBe(false);

    detector.setDisallowInterruptions(false);
    expect(detector.sample(0.8, true, 300)).toBe(false);
    expect(detector.sample(0.8, true, 420)).toBe(true);
  });
});
