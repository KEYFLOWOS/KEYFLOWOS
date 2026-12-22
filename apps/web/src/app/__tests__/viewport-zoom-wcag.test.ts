import { describe, it, expect, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "--font-geist" }),
  Geist_Mono: () => ({ variable: "--font-geist-mono" }),
}));

describe("WCAG 1.4.4 Resize Text — Root Viewport Pinch-to-Zoom Guard (UI-Wave 7)", () => {
  it("never disables pinch-to-zoom via userScalable: false or maximumScale < 5", async () => {
    const { viewport } = await import("../layout");
    expect(viewport.userScalable).not.toBe(false);
    if (typeof viewport.maximumScale === "number") {
      expect(viewport.maximumScale).toBeGreaterThanOrEqual(5);
    }
    expect(viewport.viewportFit).toBe("cover");
  });
});
