import { describe, it, expect } from "vitest";
import {
  PHONE_CAPABILITY_SPECS,
  PHONE_CAPABILITY_IDS,
  parseBankTransferSlip,
  encodeEscPosReceipt,
  buildNavigationUrl,
  buildOnMyWayMessage,
  sortStopsNearestFirst,
  buildNfcCounterTagUrl,
  parseVCard,
  v1HiddenModuleForPath,
} from "@keyflow/shared";
import manifest from "@/app/manifest";

describe("@keyflow/shared PhoneBridge deterministic core", () => {
  it("registers all 32 canonical smartphone hardware & external connection capabilities with unique IDs", () => {
    expect(PHONE_CAPABILITY_SPECS).toHaveLength(32);
    expect(new Set(PHONE_CAPABILITY_IDS).size).toBe(32);
    expect(PHONE_CAPABILITY_SPECS.map((c) => c.number)).toEqual(
      Array.from({ length: 32 }, (_, i) => i + 1),
    );
  });

  it("parses Republic Bank, FCB, Scotiabank, and WiPay transfer slips deterministically", () => {
    const rbl = parseBankTransferSlip(
      "Republic Bank Online Transfer Confirmed — Amount: TTD 1,250.50, Reference: RBL-884129, Date: 2026-12-13",
    );
    expect(rbl).toMatchObject({
      bank: "Republic Bank",
      amount: 1250.5,
      currency: "TTD",
      reference: "RBL-884129",
      dateText: "2026-12-13",
      confidence: "high",
    });

    const fcb = parseBankTransferSlip("First Citizens Transfer Paid US$320.00 Ref #FCB99210");
    expect(fcb).toMatchObject({
      bank: "First Citizens (FCB)",
      amount: 320,
      currency: "USD",
      reference: "FCB99210",
      confidence: "high",
    });

    const weak = parseBankTransferSlip("Hey good morning, are you open Saturday?");
    expect(weak.confidence).toBe("low");
    expect(weak.amount).toBeNull();
  });

  it("encodes valid ESC/POS thermal receipt bytes including init, total, paper cut, and optional cash drawer kick", () => {
    const bytes = encodeEscPosReceipt(
      {
        businessName: "Island Glow Studio",
        orderNumber: "1048",
        dateLabel: "2026-12-13",
        currency: "TTD",
        items: [
          { name: "Haircut", quantity: 1, lineTotal: 150 },
          { name: "Beard Trim", quantity: 1, lineTotal: 75 },
        ],
        subtotal: 225,
        tax: 0,
        total: 225,
        paymentMethod: "Cash",
      },
      { columns: 32, kickCashDrawer: true, cutPaper: true },
    );

    // Starts with ESC @ (0x1B 0x40)
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    // Ends with GS V 66 0 (partial cut)
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]);
    // Includes cash drawer kick sequence ESC p 0 25 250 immediately before cut
    expect(Array.from(bytes.slice(-9, -4))).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa]);
    // Contains readable business name and total
    const ascii = new TextDecoder().decode(bytes);
    expect(ascii).toContain("Island Glow Studio");
    expect(ascii).toContain("TOTAL");
    expect(ascii).toContain("TTD 225.00");
  });

  it("builds navigation URLs, On-My-Way WhatsApp text, nearest-first stop sorting, and NFC tag URLs", () => {
    expect(buildNavigationUrl("Chaguanas, Trinidad", "google")).toContain("google.com/maps/dir");
    expect(buildNavigationUrl({ lat: 10.516, lng: -61.411 }, "waze")).toBe(
      "https://waze.com/ul?ll=10.516,-61.411&navigate=yes",
    );
    expect(
      buildOnMyWayMessage({ businessName: "CoolAir TT", customerName: "Marcus", etaMinutes: 15, serviceName: "AC Service" }),
    ).toBe("Hi Marcus, this is CoolAir TT. I am on my way for your AC Service and should arrive in about 15 minutes.");

    const origin = { lat: 10.6596, lng: -61.5086 }; // Port of Spain
    const stops = [
      { id: "sando", location: { lat: 10.2797, lng: -61.4684 } }, // San Fernando (farthest)
      { id: "aranguez", location: { lat: 10.646, lng: -61.456 } }, // Aranguez (closest)
      { id: "chaguanas", location: { lat: 10.5167, lng: -61.4114 } }, // Chaguanas (middle)
    ];
    expect(sortStopsNearestFirst(origin, stops).map((s) => s.id)).toEqual(["aranguez", "chaguanas", "sando"]);

    expect(buildNfcCounterTagUrl("https://keyflowos.com/", "island-glow", "Chair 2")).toBe(
      "https://keyflowos.com/book/island-glow?source=nfc_chair_2",
    );
  });

  it("parses multi-contact vCard (.vcf) exports cleanly", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Ali;Tessa;;;",
      "FN:Tessa Ali",
      "TEL;TYPE=CELL:+1 868 555 0142",
      "EMAIL:tessa@example.com",
      "ORG:Glow Events",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Devon Charles",
      "TEL:+18685550199",
      "END:VCARD",
    ].join("\n");

    expect(parseVCard(vcf)).toEqual([
      { firstName: "Tessa", lastName: "Ali", phone: "+1 868 555 0142", email: "tessa@example.com", companyName: "Glow Events" },
      { firstName: "Devon", lastName: "Charles", phone: "+18685550199", email: null, companyName: null },
    ]);
  });

  it("declares PWA shortcuts and share_target in manifest.ts with zero hidden-module routes", () => {
    const m = manifest() as Record<string, unknown>;
    const shortcuts = m.shortcuts as Array<{ url: string }>;
    expect(shortcuts.length).toBeGreaterThanOrEqual(4);
    for (const s of shortcuts) {
      expect(v1HiddenModuleForPath(s.url.split("?")[0])).toBeUndefined();
    }
    const shareTarget = m.share_target as { action: string };
    expect(shareTarget.action).toBe("/app/share-intake");
    expect(v1HiddenModuleForPath(shareTarget.action)).toBeUndefined();
  });
});
