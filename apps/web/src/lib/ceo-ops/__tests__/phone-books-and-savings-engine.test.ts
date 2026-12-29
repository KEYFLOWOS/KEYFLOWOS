import { describe, expect, it } from "vitest";
import {
  computeSaasSavings,
  matchDepositToUnpaidInvoices,
  parseReceiptOrBankAlertText,
  runSeeded90DayRunwaySimulation,
  sanitizeCsvCell,
} from "../phone-books-and-savings-engine";

describe("phone-books-and-savings-engine (Wave D: PKT-04, PKT-07, COMP-11)", () => {
  it("parses snapped receipt OCR and bank credit alerts into exact integer cents", () => {
    const receipt = parseReceiptOrBankAlertText(
      "Hardware Depot\nDate: 2026-12-28\nSubtotal: $100.00\nVAT: $12.50\nTotal: $112.50 USD",
    );
    expect(receipt.kind).toBe("expense_receipt");
    expect(receipt.vendor).toBe("Hardware Depot");
    expect(receipt.amountCents).toBe(11250);
    expect(receipt.taxCents).toBe(1250);
    expect(receipt.conservationVerified).toBe(true);
    expect(receipt.dateIso).toBe("2026-12-28");

    const alert = parseReceiptOrBankAlertText(
      "Bank Alert: Your account was credited $750.00 TTD payment from Marcus Holdings on 2026-12-28.",
    );
    expect(alert.kind).toBe("bank_deposit");
    expect(alert.amountCents).toBe(75000);
    expect(alert.currency).toBe("TTD");
  });

  it("matches lump-sum bank deposits to exact unpaid invoices via bounded subset-sum and fails closed on ambiguity", () => {
    const unpaid = [
      { id: "inv-1", invoiceNumber: "INV-101", remainingCents: 30000 },
      { id: "inv-2", invoiceNumber: "INV-102", remainingCents: 45000 },
      { id: "inv-3", invoiceNumber: "INV-103", remainingCents: 20000 },
    ];

    const combo = matchDepositToUnpaidInvoices(75000, unpaid);
    expect(combo.status).toBe("exact_combo");
    expect(combo.matchedInvoices.map((i) => i.id)).toEqual(["inv-1", "inv-2"]);

    const ambiguous = matchDepositToUnpaidInvoices(50000, [
      { id: "a", remainingCents: 50000 },
      { id: "b", remainingCents: 30000 },
      { id: "c", remainingCents: 20000 },
    ]);
    expect(ambiguous.status).toBe("ambiguous");
    expect(ambiguous.matchedInvoices).toEqual([]);
  });

  it("sanitizes CSV formula injection cells per OWASP rules", () => {
    expect(sanitizeCsvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCsvCell("Normal, Vendor")).toBe('"Normal, Vendor"');
  });

  it("computes monthly and annualized SaaS bill savings accurately", () => {
    const summary = computeSaasSavings(new Set(["shopify", "qbo", "calendly", "zapier"]), {
      hasContacts: true,
      hasInvoicesOrExpenses: true,
      hasStoreOrBrand: true,
      hasBookings: false,
    });
    expect(summary.selectedCount).toBe(4);
    expect(summary.monthlySavingsCents).toBe((39 + 38 + 12 + 30) * 100);
    expect(summary.annualSavingsCents).toBe((39 + 38 + 12 + 30) * 1200);
    expect(summary.readyToCancelCount).toBe(3); // bookings not ready yet
  });

  it("produces bit-identical, monotonically ordered 90-day Monte Carlo runway quantiles", () => {
    const input = {
      openingCashUsd: 8000,
      monthlyRevenueUsd: 5200,
      monthlyExpensesUsd: 4100,
      unpaidReceivablesUsd: 1850,
      seed: 424242,
    };
    const r1 = runSeeded90DayRunwaySimulation(input);
    const r2 = runSeeded90DayRunwaySimulation(input);

    expect(r1).toEqual(r2);
    expect(r1.p10Cents).toBeLessThanOrEqual(r1.p25Cents);
    expect(r1.p25Cents).toBeLessThanOrEqual(r1.p50Cents);
    expect(r1.p50Cents).toBeLessThanOrEqual(r1.p75Cents);
    expect(r1.p75Cents).toBeLessThanOrEqual(r1.p90Cents);
    expect(r1.cashCrunchProbability).toBeGreaterThanOrEqual(0);
    expect(r1.cashCrunchProbability).toBeLessThanOrEqual(1);
    expect(r1.bottleneckHeadline).toContain("1,850.00");
  });
});
