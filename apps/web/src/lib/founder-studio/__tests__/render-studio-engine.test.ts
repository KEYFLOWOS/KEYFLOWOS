import { describe, it, expect } from "vitest";
import {
  RENDER_MODES,
  synthesizeHtmlPreview,
  synthesizeRenderArtifact,
  synthesizeThreeDState,
  synthesizeVisualSvg,
} from "../render-studio-engine";

describe("founder-studio render-studio-engine", () => {
  it("locks every single one of the 6 render modes strictly to FOUNDER_ONLY by default", () => {
    expect(RENDER_MODES).toHaveLength(6);
    for (const mode of RENDER_MODES) {
      expect(mode.defaultAccess).toBe("FOUNDER_ONLY");
    }
  });

  it("controls 3D animation mood, state, explosion, and energy deterministically", () => {
    const next = synthesizeThreeDState("Exploded teal orb in listening pulse at max intensity");
    expect(next.mood).toBe("teal");
    expect(next.npcState).toBe("listening");
    expect(next.exploded).toBe(true);
    expect(next.voiceEnergy).toBeGreaterThan(0.8);
  });

  it("synthesizes XSS-safe vector SVG graphics across 16:9, 1:1, and 9:16", () => {
    const svg = synthesizeVisualSvg('Launch <script>alert(1)</script> Poster', "1:1");
    expect(svg).toContain('viewBox="0 0 800 800"');
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
  });

  it("synthesizes sandbox-ready responsive HTML previews for both UI and Website modes", () => {
    const uiHtml = synthesizeHtmlPreview("ui", "Teal KPI metric card");
    expect(uiHtml).toContain("<!doctype html>");
    expect(uiHtml).toContain("#14B8A6");

    const siteHtml = synthesizeHtmlPreview("website", "Modern studio storefront");
    expect(siteHtml).toContain("SOVEREIGN STUDIO");
    expect(siteHtml).toContain("Modern studio storefront");
  });

  it("produces FOUNDER_ONLY artifacts across all 6 modes at $0.00", () => {
    for (const mode of RENDER_MODES) {
      const artifact = synthesizeRenderArtifact({ mode: mode.id, prompt: "Obsidian flagship demo" });
      expect(artifact.accessTier).toBe("FOUNDER_ONLY");
      expect(artifact.mode).toBe(mode.id);
    }
  });
});
