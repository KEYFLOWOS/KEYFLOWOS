import { describe, expect, it } from "vitest";
import { buildBusinessPatchPayload, type FormState } from "../use-business-settings";

function makeForm(overrides: Partial<FormState> = {}): FormState {
  return {
    name: "Acme Trading",
    slug: "acme",
    timezone: "America/Port_of_Spain",
    currency: "TTD",
    logoUrl: "",
    address: "",
    phone: "",
    email: "",
    website: "",
    facebook: "",
    instagram: "",
    twitter: "",
    linkedin: "",
    tiktok: "",
    youtube: "",
    whatsapp: "",
    primaryColor: "#F97316",
    secondaryColor: "#14B8A6",
    defaultTaxRate: "12.5",
    vatNumber: "VAT-2026-01",
    invoiceTemplate: "classic",
    quoteTemplate: "classic",
    tagline: "",
    description: "",
    city: "",
    country: "",
    ...overrides,
  };
}

describe("buildBusinessPatchPayload", () => {
  it("scopes Tax & VAT save to vatNumber and defaultTaxRate even when business email and social URLs are unset", () => {
    const payload = buildBusinessPatchPayload(makeForm({ email: "", vatNumber: "  VAT-TT-99  ", defaultTaxRate: "12.5" }), [
      "vatNumber",
      "defaultTaxRate",
    ]);
    expect(payload).toEqual({
      vatNumber: "VAT-TT-99",
      defaultTaxRate: 12.5,
    });
  });

  it("sends vatNumber as null when cleared on a scoped Tax & VAT save", () => {
    const payload = buildBusinessPatchPayload(makeForm({ vatNumber: "   ", defaultTaxRate: "" }), [
      "vatNumber",
      "defaultTaxRate",
    ]);
    expect(payload).toEqual({
      vatNumber: null,
    });
  });

  it("strips empty optional URL and email strings on full profile save so UpdateBusinessDto @IsUrl/@IsEmail passes", () => {
    const payload = buildBusinessPatchPayload(
      makeForm({
        email: "owner@acme.tt",
        website: "https://acme.tt",
        logoUrl: "",
        facebook: "",
        instagram: "   ",
      }),
    );
    expect(payload.email).toBe("owner@acme.tt");
    expect(payload.website).toBe("https://acme.tt");
    expect(payload).not.toHaveProperty("logoUrl");
    expect(payload).not.toHaveProperty("facebook");
    expect(payload).not.toHaveProperty("instagram");
    expect(payload).not.toHaveProperty("twitter");
    expect(payload).not.toHaveProperty("linkedin");
    expect(payload).not.toHaveProperty("tiktok");
    expect(payload).not.toHaveProperty("youtube");
  });
});
