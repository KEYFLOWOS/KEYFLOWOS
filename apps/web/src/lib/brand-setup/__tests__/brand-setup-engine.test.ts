import { describe, expect, it } from "vitest";
import {
  computeContrastRatio,
  computeSetupReadiness,
  createDefaultBrandSetupDraft,
  extractMonogram,
  generateCompleteBrandPacket,
  normalizeSocialUrl,
  synthesizeStudioLogoSvg,
  validatePixelIds,
} from "../brand-setup-engine";

describe("brand-setup-engine", () => {
  it("synthesizes XSS-safe SVG logos across all 4 styles and 4 shapes", () => {
    const styles = ["monogram", "geometric", "emblem", "wordmark"] as const;
    const shapes = ["squircle", "circle", "hexagon", "shield"] as const;

    for (const style of styles) {
      for (const shape of shapes) {
        const svg = synthesizeStudioLogoSvg({
          businessName: '<script>alert("x")</script> Solar Craft',
          primaryColor: "#F97316",
          secondaryColor: "#14B8A6",
          style,
          shape,
          font: "modern",
        });
        expect(svg).toContain("<svg");
        expect(svg).toContain("</svg>");
        expect(svg).not.toContain("<script>");
      }
    }
    expect(extractMonogram("Nova Studio")).toBe("NS");
    expect(extractMonogram("Nova Studio", "nvx")).toBe("NVX");
  });

  it("normalizes social handles into strict HTTPS URLs for UpdateBusinessDto", () => {
    expect(normalizeSocialUrl("instagram", "@aurorastudio")).toBe("https://instagram.com/aurorastudio");
    expect(normalizeSocialUrl("facebook", "aurorastudio")).toBe("https://facebook.com/aurorastudio");
    expect(normalizeSocialUrl("tiktok", "@aurorastudio")).toBe("https://tiktok.com/@aurorastudio");
    expect(normalizeSocialUrl("linkedin", "aurora-studio")).toBe("https://linkedin.com/company/aurora-studio");
    expect(normalizeSocialUrl("twitter", "@aurorastudio")).toBe("https://x.com/aurorastudio");
    expect(normalizeSocialUrl("youtube", "aurorastudio")).toBe("https://youtube.com/@aurorastudio");
    expect(normalizeSocialUrl("instagram", "https://instagram.com/already-full")).toBe(
      "https://instagram.com/already-full",
    );
    expect(normalizeSocialUrl("instagram", "   ")).toBeUndefined();
  });

  it("validates Meta, GA4, Google Ads, and TikTok pixel IDs strictly", () => {
    const valid = validatePixelIds({
      metaPixelId: "123456789012345",
      ga4MeasurementId: "G-ABC1234567",
      googleAdsId: "AW-987654321",
      tiktokPixelId: "C123456789ABCDEF",
    });
    expect(Object.values(valid).every((v) => v.valid)).toBe(true);

    const invalid = validatePixelIds({
      metaPixelId: "not-digits",
      ga4MeasurementId: "UA-12345",
      googleAdsId: "12345",
      tiktokPixelId: "bad!",
    });
    expect(Object.values(invalid).every((v) => !v.valid)).toBe(true);
  });

  it("generates complete SEO, social bios, 4-week content calendar, and multi-platform ads kit", () => {
    const draft = createDefaultBrandSetupDraft({
      businessName: "Aurora Studio",
      mode: "ecommerce",
      city: "Port of Spain",
      country: "Trinidad",
      monthlyAdBudget: 900,
    });
    const packet = generateCompleteBrandPacket(draft);

    expect(packet.seoTitle).toContain("Aurora Studio");
    expect(packet.jsonLdSchema).toContain('"@type": "LocalBusiness"');
    expect(packet.embedSnippet).toContain('data-slug="aurora-studio"');
    expect(packet.socialBios.instagram.length).toBeLessThanOrEqual(150);
    expect(packet.contentCalendar.length).toBe(4);
    expect(packet.adBlueprints.map((a) => a.platform)).toEqual([
      "Meta (FB + IG Ads)",
      "Google Search & PMax",
      "TikTok Ads",
    ]);
    expect(computeContrastRatio("#F97316", "#070A12")).toBeGreaterThan(6);
  });

  it("computes live 6-pillar readiness score accurately", () => {
    const draft = createDefaultBrandSetupDraft({
      businessName: "Aurora Studio",
      tagline: "Crafted for modern buyers",
      slug: "aurora-studio",
      socials: {
        instagram: "@aurorastudio",
        facebook: "",
        tiktok: "",
        whatsapp: "+18685550199",
        linkedin: "",
        twitter: "",
        youtube: "",
      },
    });
    const readiness = computeSetupReadiness(draft, new Set(["gmail", "google_calendar", "meta_social"]));
    expect(readiness.score).toBe(100);
    expect(readiness.pillars).toHaveLength(6);
  });
});
