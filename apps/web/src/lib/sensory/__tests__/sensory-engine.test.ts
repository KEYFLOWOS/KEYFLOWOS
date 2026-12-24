import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fireSensory,
  getSensorySoundEnabled,
  setSensorySoundEnabled,
  triggerSensoryHaptic,
} from "../sensory-engine";

describe("KEY Sensory Engine", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("persists opt-in sound preference safely (defaults to off)", () => {
    expect(getSensorySoundEnabled()).toBe(false);
    setSensorySoundEnabled(true);
    expect(getSensorySoundEnabled()).toBe(true);
    setSensorySoundEnabled(false);
    expect(getSensorySoundEnabled()).toBe(false);
  });

  it("fires structured haptic patterns via navigator.vibrate when available", () => {
    const vibrate = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "vibrate", {
      value: vibrate,
      configurable: true,
    });

    triggerSensoryHaptic("tick");
    triggerSensoryHaptic("tap");
    triggerSensoryHaptic("confirm");
    triggerSensoryHaptic("warning");

    expect(vibrate).toHaveBeenNthCalledWith(1, 8);
    expect(vibrate).toHaveBeenNthCalledWith(2, 14);
    expect(vibrate).toHaveBeenNthCalledWith(3, [12, 32, 18]);
    expect(vibrate).toHaveBeenNthCalledWith(4, [28, 36, 28]);
  });

  it("fireSensory never throws when Web Audio is unavailable in jsdom", () => {
    setSensorySoundEnabled(true);
    expect(() => fireSensory("confirm")).not.toThrow();
  });
});
