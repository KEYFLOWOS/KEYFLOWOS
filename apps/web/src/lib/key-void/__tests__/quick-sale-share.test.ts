import { describe, expect, it } from "vitest";
import { buildQuickSaleShareAction } from "../quick-sale-share";

describe("quick-sale-share (PKT-05)", () => {
  it("builds a phone-addressed WhatsApp link with clickable public quote URL", () => {
    const share = buildQuickSaleShareAction({
      kind: "quote",
      documentNumber: "QT-1042",
      clientName: "Marcus",
      clientPhone: "+18685550199",
      itemDescription: "AC Full Service",
      amountLabel: "$450",
      dueLabel: "Next week",
      publicUrl: "/quote/tok_abc123",
      origin: "https://app.example.com",
      country: "TT",
    });

    expect(share.label).toBe("Send to Marcus on WhatsApp");
    expect(share.publicUrl).toBe("https://app.example.com/quote/tok_abc123");
    expect(share.copyText).toContain("QT-1042");
    expect(share.copyText).toContain("https://app.example.com/quote/tok_abc123");
    expect(share.whatsappUrl).toContain("wa.me/18685550199");
    expect(share.whatsappUrl).toContain(encodeURIComponent("https://app.example.com/quote/tok_abc123"));
  });

  it("builds an open WhatsApp share link when contact has no phone number", () => {
    const share = buildQuickSaleShareAction({
      kind: "invoice",
      documentNumber: "INV-209",
      clientName: "Sarah",
      itemDescription: "Brand Package",
      amountLabel: "$300",
      dueLabel: "Friday",
      publicUrl: "https://pay.example.com/inv-209",
      country: "US",
    });

    expect(share.label).toBe("Send on WhatsApp");
    expect(share.recipientPhone).toBeUndefined();
    expect(share.copyText).toContain("INV-209");
    expect(share.copyText).toContain("View & pay here: https://pay.example.com/inv-209");
    expect(share.whatsappUrl).toContain("wa.me/?text=");
  });
});
