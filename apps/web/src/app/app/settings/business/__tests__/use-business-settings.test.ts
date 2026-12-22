import { describe, expect, it } from "vitest";
import { buildBusinessPatchPayload, businessToForm, type Business, type FormState } from "../use-business-settings";

function makeBusiness(overrides: Partial<Business> = {}): Business {
  return {
    id: "biz_1",
    name: "Acme Trading",
    slug: "acme",
    timezone: "America/Port_of_Spain",
    currency: "TTD",
    logoUrl: null,
    address: null,
    phone: null,
    email: null,
    website: null,
    facebook: null,
    instagram: null,
    twitter: null,
    linkedin: null,
    tiktok: null,
    youtube: null,
    whatsapp: null,
    primaryColor: null,
    secondaryColor: null,
    defaultTaxRate: null,
    vatNumber: null,
    invoiceTemplate: null,
    quoteTemplate: null,
    tagline: null,
    description: null,
    city: null,
    country: null,
    ...overrides,
  };
}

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
    defaultTaxRate: "",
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

describe("businessToForm (TAX-DEFAULT-OFF-WEB)", () => {
  it("leaves defaultTaxRate blank when the business has defaultTaxRate null instead of defaulting to 12.5", () => {
    const form = businessToForm(makeBusiness({ defaultTaxRate: null }));
    expect(form.defaultTaxRate).toBe("");
  });

  it("preserves explicit defaultTaxRate values including 0 and 15", () => {
    expect(businessToForm(makeBusiness({ name: "Zero Tax", defaultTaxRate: 0 })).defaultTaxRate).toBe("0");
    expect(businessToForm(makeBusiness({ name: "Custom Tax", defaultTaxRate: 15 })).defaultTaxRate).toBe("15");
    expect(businessToForm(makeBusiness({ name: "TT VAT", defaultTaxRate: 12.5 })).defaultTaxRate).toBe("12.5");
  });
});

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
