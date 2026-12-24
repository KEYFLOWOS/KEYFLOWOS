import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_UI_PREFERENCES,
  normalizeUiPreferences,
  readUiPreferences,
  resetUiPreferences,
  saveUiPreferences,
} from "../ui-presentation-store";

describe("UiPresentationPreferences Store (OS-wide UI Switching)", () => {
  it("normalizes unknown values safely back to defaults", () => {
    const normalized = normalizeUiPreferences({
      navigationMode: "invalid-mode" as never,
      avatarPresence: "docked-pill",
      symbolicStyle: "neutral-precision",
    });
    expect(normalized.navigationMode).toBe(DEFAULT_UI_PREFERENCES.navigationMode);
    expect(normalized.avatarPresence).toBe("docked-pill");
    expect(normalized.symbolicStyle).toBe("neutral-precision");
  });

  it("persists and reads back valid UI mode switches cleanly", () => {
    resetUiPreferences();
    const res = saveUiPreferences({
      navigationMode: "precision-2d",
      avatarPresence: "minimal",
    });
    expect(res.ok).toBe(true);
    expect(readUiPreferences().navigationMode).toBe("precision-2d");
    expect(readUiPreferences().avatarPresence).toBe("minimal");
    resetUiPreferences();
  });

  it("reports explicit error instead of swallowing storage failures", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const res = saveUiPreferences({ navigationMode: "spatial-astrolabe" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("QuotaExceededError");
    }
    spy.mockRestore();
    resetUiPreferences();
  });
});
