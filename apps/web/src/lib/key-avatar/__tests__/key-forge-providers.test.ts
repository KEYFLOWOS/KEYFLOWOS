import { describe, expect, it } from "vitest";
import {
  getKeyForgeProviderAvailability,
  selectKeyForgeProvider,
} from "../key-forge-providers";

describe("SPF-02+ Multi-Provider .GLB Forge Router", () => {
  it("defaults to procedural glTF 2.0 synthesizer when no cloud API keys are configured", () => {
    const avail = getKeyForgeProviderAvailability({});
    expect(avail.activeDefault).toBe("procedural");
    expect(selectKeyForgeProvider("auto", avail)).toBe("procedural");
    expect(selectKeyForgeProvider("tripo3d", avail)).toBe("procedural");
  });

  it("selects Tripo3D / Meshy / Rodin when configured in environment", () => {
    const avail = getKeyForgeProviderAvailability({
      TRIPO3D_API_KEY: "trp_test",
      MESHY_API_KEY: "msy_test",
    });
    expect(avail.tripo3d).toBe(true);
    expect(avail.meshy).toBe(true);
    expect(avail.rodin).toBe(false);
    expect(selectKeyForgeProvider("auto", avail)).toBe("tripo3d");
    expect(selectKeyForgeProvider("meshy", avail)).toBe("meshy");
    expect(selectKeyForgeProvider("procedural", avail)).toBe("procedural");
  });
});
