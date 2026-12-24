import { describe, expect, it } from "vitest";
import { DEFAULT_KEY_AVATAR_CONFIG } from "../key-avatar-config";
import { DEFAULT_UI_PREFERENCES } from "../../ui-preferences/ui-presentation-store";
import {
  compileKeySelfEmbodimentDirective,
  fingerprintEmbodiment,
  validateMetaphysicalEmbodiment,
} from "../key-self-embodiment";

describe("KEY Self-Embodiment & Metaphysical UI Compiler", () => {
  it("compiles a combined Avatar + UI directive with constitutional validation", () => {
    const plan = compileKeySelfEmbodimentDirective(
      "Design KEY as a sentient brain-key with a whisper-transparent dome, darker keyhole, and build a deep void 360 spatial UI with organic rounded glass cards and aurora violet palette",
      DEFAULT_KEY_AVATAR_CONFIG,
      DEFAULT_UI_PREFERENCES,
      "key",
    );

    expect(plan.constitutional.valid).toBe(true);
    expect(plan.constitutional.violations).toHaveLength(0);
    expect(plan.nextAvatar.renderStyle).toBe("sentient-brain-key-lotus");
    expect(plan.nextAvatar.taste.domeTransparency).toBeGreaterThanOrEqual(0.84);
    expect(plan.nextAvatar.taste.keyholeDarkness).toBe(0.96);
    expect(plan.nextUi.navigationMode).toBe("spatial-360");
    expect(plan.nextUi.surfaceAtmosphere).toBe("deep-void");
    expect(plan.nextUi.cornerRadius).toBe("organic");
    expect(plan.nextUi.accentPrimary).toBe("#a855f7");
    expect(plan.constitutional.fingerprint).toMatch(/^kf-meta-[0-9a-f]{16}$/);
  });

  it("compiles Precision 2D Executive UI + Omniscient Eye KEY cleanly", () => {
    const plan = compileKeySelfEmbodimentDirective(
      "Switch to Omniscient Eye keyhole and build a precision 2d executive UI with docked pill presence and compact density",
      DEFAULT_KEY_AVATAR_CONFIG,
      DEFAULT_UI_PREFERENCES,
      "owner",
    );

    expect(plan.constitutional.valid).toBe(true);
    expect(plan.nextAvatar.renderStyle).toBe("omniscient-eye-keyhole");
    expect(plan.nextUi.navigationMode).toBe("precision-2d");
    expect(plan.nextUi.avatarPresence).toBe("docked-pill");
    expect(plan.nextUi.density).toBe("compact");
  });

  it("rejects inaccessible dark UI accents under constitutional validation", () => {
    const badUi = {
      ...DEFAULT_UI_PREFERENCES,
      accentPrimary: "#050505",
    };
    const report = validateMetaphysicalEmbodiment(DEFAULT_KEY_AVATAR_CONFIG, badUi);
    expect(report.valid).toBe(false);
    expect(report.violations[0]).toMatch(/too dark/i);
  });

  it("rejects out-of-budget glass blur (>24px) to protect mobile 60fps", () => {
    const badUi = {
      ...DEFAULT_UI_PREFERENCES,
      glassBlur: 60,
    };
    const report = validateMetaphysicalEmbodiment(DEFAULT_KEY_AVATAR_CONFIG, badUi);
    expect(report.valid).toBe(false);
    expect(report.violations[0]).toMatch(/glassBlur/i);
  });

  it("produces deterministic fingerprints for identical Avatar + UI states", () => {
    const a = fingerprintEmbodiment(DEFAULT_KEY_AVATAR_CONFIG, DEFAULT_UI_PREFERENCES);
    const b = fingerprintEmbodiment(DEFAULT_KEY_AVATAR_CONFIG, DEFAULT_UI_PREFERENCES);
    expect(a).toBe(b);
  });

  it("supports mix-and-match 6-slot Wardrobe self-dressing from natural language", () => {
    const plan = compileKeySelfEmbodimentDirective(
      "Use sentient brain-key with fullerene crystal dome, add 4 sacred rune orbitals, and bigger dome",
      DEFAULT_KEY_AVATAR_CONFIG,
      DEFAULT_UI_PREFERENCES,
      "key",
    );
    expect(plan.constitutional.valid).toBe(true);
    expect(plan.nextAvatar.wardrobe?.core.variant).toBe("sentient-brain-key");
    expect(plan.nextAvatar.wardrobe?.dome.variant).toBe("fullerene-tesseract-crystal");
    expect(plan.nextAvatar.wardrobe?.dome.scale).toBeGreaterThan(1.0);
    expect(plan.nextAvatar.wardrobe?.orbitals.enabled).toBe(true);
    expect(plan.nextAvatar.wardrobe?.orbitals.count).toBe(4);
  });
});
