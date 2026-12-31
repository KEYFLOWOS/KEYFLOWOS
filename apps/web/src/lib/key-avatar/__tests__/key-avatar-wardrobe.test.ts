import { describe, expect, it } from "vitest";
import { KEY_AVATAR_PRESETS } from "../key-avatar-config";
import {
  DEFAULT_KEY_WARDROBE,
  WARDROBE_PRESET_RECIPES,
  WARDROBE_SLOT_ORDER,
  WARDROBE_SLOTS_REGISTRY,
  getWardrobeRecipeForRenderStyle,
  normalizeKeyAvatarWardrobe,
} from "../key-avatar-wardrobe";

describe("KEY Modular 6-Slot Wardrobe Invariants (Zero-Dead-Toggle Contract)", () => {
  it("maps every single preset renderStyle in KEY_AVATAR_PRESETS to a valid 6-slot Wardrobe recipe", () => {
    for (const preset of KEY_AVATAR_PRESETS) {
      const recipe = WARDROBE_PRESET_RECIPES[preset.config.renderStyle];
      expect(recipe, `Missing recipe for ${preset.config.renderStyle}`).toBeDefined();

      // Every slot variant must exist in the Studio registry (zero dead variants)
      for (const slotId of WARDROBE_SLOT_ORDER) {
        const slot = recipe[slotId];
        const validIds = WARDROBE_SLOTS_REGISTRY[slotId].variants.map((v) => v.id);
        expect(validIds).toContain(slot.variant);
      }
    }
  });

  it("clamps touch-sculpt scale, opacity, speed, and position safely within mobile-safe bounds", () => {
    const normalized = normalizeKeyAvatarWardrobe({
      core: {
        ...DEFAULT_KEY_WARDROBE.core,
        scale: 99,
        opacity: -5,
        speed: 40,
        position: [12, -12, 0.5],
        rotation: [10, -10, 0],
        colorOverride: "not-a-hex",
      },
      orbitals: {
        ...DEFAULT_KEY_WARDROBE.orbitals,
        enabled: true,
        variant: "sacred-rune-orbitals",
        count: 99,
      },
    });

    expect(normalized.core.scale).toBe(2.5);
    expect(normalized.core.opacity).toBe(0);
    expect(normalized.core.speed).toBe(2.5);
    expect(normalized.core.position).toEqual([1.5, -1.5, 0.5]);
    expect(normalized.core.rotation[0]).toBeCloseTo(Math.PI, 4);
    expect(normalized.core.rotation[1]).toBeCloseTo(-Math.PI, 4);
    expect(normalized.core.colorOverride).toBeNull();
    expect(normalized.orbitals.count).toBe(6);
  });

  it("returns isolated deep copies from getWardrobeRecipeForRenderStyle so mutating one slot never mutates presets", () => {
    const a = getWardrobeRecipeForRenderStyle("crystal-geodesic-rift");
    const b = getWardrobeRecipeForRenderStyle("crystal-geodesic-rift");
    a.dome.scale = 1.85;
    a.dome.position[1] = 0.4;
    expect(b.dome.scale).toBe(1.0);
    expect(b.dome.position[1]).toBe(0);
  });
});
