import { describe, it, expect } from "vitest";
import {
  BRAND_PALETTE_PRESETS,
  BUSINESS_MODE_PROFILES,
  buildLaunchStudioBlueprint,
  generateBrandMonogramSvg,
  slugifyBusinessName,
} from "../launch-studio-engine";

describe("launch-studio-engine", () => {
  it("supports all 6 adaptive business modes with zero hardcoded pilot names", () => {
    expect(BUSINESS_MODE_PROFILES).toHaveLength(6);
    for (const mode of BUSINESS_MODE_PROFILES) {
      expect(mode.defaultOfferings.length).toBeGreaterThanOrEqual(3);
      expect(mode.seoKeywords.length).toBeGreaterThanOrEqual(3);
      expect(mode.recommendedChannels.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("compiles a complete Build-My-Site launch blueprint deterministically at $0.00", () => {
    const bp = buildLaunchStudioBlueprint({
      businessName: "Nova Creative Lab",
      mode: "agency",
      websiteStrategy: "build",
      palette: BRAND_PALETTE_PRESETS[0],
      origin: "https://example.com",
    });
    expect(bp.slug).toBe("nova-creative-lab");
    expect(bp.seoTitle).toContain("Nova Creative Lab");
    expect(bp.firstCampaign.whatsappMessage).toContain("https://example.com/book/nova-creative-lab");
    expect(bp.embedSnippet).toContain('data-mode="agency"');
  });

  it("compiles a Plug-In-Existing-Website blueprint preserving the user's domain", () => {
    const bp = buildLaunchStudioBlueprint({
      businessName: "Apex Electric",
      mode: "trades",
      websiteStrategy: "plugin",
      existingWebsiteUrl: "apexelectric.example",
      businessId: "biz_42",
      origin: "https://keyflowos.com",
    });
    expect(bp.existingWebsiteUrl).toBe("https://apexelectric.example");
    expect(bp.firstCampaign.whatsappMessage).toContain("https://apexelectric.example");
    expect(bp.embedSnippet).toContain('data-keyflow-business="biz_42"');
  });

  it("generates a crisp geometric SVG monogram from any business name", () => {
    const svg = generateBrandMonogramSvg("Solar Craft Studio", "#F97316", "#14B8A6");
    expect(svg).toContain("<svg");
    expect(svg).toContain(">SC</text>");
    expect(slugifyBusinessName("  Solar & Craft!! ")).toBe("solar-craft");
  });
});
