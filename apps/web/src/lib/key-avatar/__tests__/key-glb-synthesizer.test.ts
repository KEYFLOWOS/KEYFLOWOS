import { describe, expect, it } from "vitest";
import { validateGlbBuffer } from "../key-spatial-forge";
import {
  resolveArchetypeFromPrompt,
  synthesizeKeyGlb,
  type KeyForgeArchetypeId,
} from "../key-glb-synthesizer";

describe("SPF-02 Binary glTF 2.0 .GLB Synthesizer", () => {
  const archetypes: KeyForgeArchetypeId[] = [
    "sovereign-key-totem",
    "sacred-brain-key",
    "luminous-companion",
    "crystal-octa-sanctuary",
  ];

  it("synthesizes valid, zero-SSRF, mobile-optimal (<2MB) binary .GLB files for all 4 archetypes", () => {
    for (const arch of archetypes) {
      const result = synthesizeKeyGlb(arch, `forge ${arch}`);
      expect(result.filename.endsWith(".glb")).toBe(true);
      expect(result.vertexCount).toBeGreaterThan(20);
      expect(result.triangleCount).toBeGreaterThan(10);

      // Copy into a clean ArrayBuffer and verify against our strict SPF-01 security validator
      const ab = new ArrayBuffer(result.buffer.byteLength);
      new Uint8Array(ab).set(result.buffer);
      const validation = validateGlbBuffer(ab);
      expect(validation.ok, `Validation failed for ${arch}: ${!validation.ok ? validation.error : ""}`).toBe(true);
      if (validation.ok) {
        expect(validation.meshCount).toBe(1);
        expect(validation.warning).toBeUndefined();
      }
    }
  });

  it("maps natural-language concept prompts to the right 3D archetype", () => {
    expect(resolveArchetypeFromPrompt("a sentient neural brain key")).toBe("sacred-brain-key");
    expect(resolveArchetypeFromPrompt("cute friendly companion buddy")).toBe("luminous-companion");
    expect(resolveArchetypeFromPrompt("faceted crystal diamond sanctuary")).toBe("crystal-octa-sanctuary");
    expect(resolveArchetypeFromPrompt("royal obsidian gold keyhole")).toBe("sovereign-key-totem");
  });
});
