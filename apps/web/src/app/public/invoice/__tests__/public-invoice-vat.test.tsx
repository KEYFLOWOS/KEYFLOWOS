/**
 * V1-66 (VAT-BASICS, D-165, journey E4): the business's VAT registration number
 * prints on the public invoice and receipt whenever tax is charged, and stays
 * hidden whenever no tax is charged.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import PublicInvoicePage from "../[token]/page";
import { visibleVatNumber } from "@/lib/finance/vat-display";

const TOKEN = "VatToken1234567890abcdefghijklmn";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => `/public/invoice/${TOKEN}`,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ token: TOKEN }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

function jsonResponse(status: number, body: unknown, statusText = "OK"): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

describe("VAT-BASICS (D-165, E4): public invoice, receipt & helper VAT display", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
  });

  it("visibleVatNumber returns trimmed VAT only when taxAmount > 0", () => {
    expect(visibleVatNumber("  VAT-TT-12345 ", 12.5)).toBe("VAT-TT-12345");
    expect(visibleVatNumber("VAT-TT-12345", 0)).toBeNull();
    expect(visibleVatNumber("VAT-TT-12345", null)).toBeNull();
    expect(visibleVatNumber("   ", 12.5)).toBeNull();
    expect(visibleVatNumber(null, 12.5)).toBeNull();
  });

  it("renders the VAT number on a taxed public invoice and hides it on an untaxed invoice", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        token: TOKEN,
        invoice: {
          id: "inv_taxed",
          invoiceNumber: "INV-1001",
          status: "SENT",
          total: 112.5,
          currency: "TTD",
          items: [{ description: "Consultation", quantity: 1, unitPrice: 100, total: 100 }],
          contact: { firstName: "Rena", lastName: "Pay" },
          business: { name: "Harbour Clinic", vatNumber: "VAT-E4-999" },
        },
        totals: { subtotal: 100, taxRate: 12.5, taxAmount: 12.5, discountAmount: 0, total: 112.5, currency: "TTD" },
        balance: { amountPaid: 0, amountDue: 112.5, paidAt: null },
      }),
    );

    render(<PublicInvoicePage />);
    expect(await screen.findByText(/VAT-E4-999/)).toBeInTheDocument();
    expect(screen.getByTestId("public-invoice-vat")).toHaveTextContent("VAT No. VAT-E4-999");

    cleanup();

    global.fetch = vi.fn().mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        token: TOKEN,
        invoice: {
          id: "inv_untaxed",
          invoiceNumber: "INV-1002",
          status: "SENT",
          total: 100,
          currency: "TTD",
          items: [{ description: "Exempt item", quantity: 1, unitPrice: 100, total: 100 }],
          contact: { firstName: "Rena", lastName: "Pay" },
          business: { name: "Harbour Clinic", vatNumber: "VAT-E4-999" },
        },
        totals: { subtotal: 100, taxRate: 0, taxAmount: 0, discountAmount: 0, total: 100, currency: "TTD" },
        balance: { amountPaid: 0, amountDue: 100, paidAt: null },
      }),
    );

    render(<PublicInvoicePage />);
    expect(await screen.findByText("#INV-1002")).toBeInTheDocument();
    expect(screen.queryByText(/VAT-E4-999/)).not.toBeInTheDocument();
  });

  it("renders the VAT number on the paid public invoice page and inside the expanded receipt", async () => {
    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/receipt")) {
        return jsonResponse(200, {
          invoiceNumber: "INV-1003",
          status: "PAID",
          currency: "TTD",
          total: 112.5,
          amountPaid: 112.5,
          amountDue: 0,
          paidAt: "2026-12-17T12:00:00.000Z",
          business: { name: "Harbour Clinic", vatNumber: "VAT-RCPT-777" },
        });
      }
      return jsonResponse(200, {
        ok: true,
        token: TOKEN,
        invoice: {
          id: "inv_paid",
          invoiceNumber: "INV-1003",
          status: "PAID",
          total: 112.5,
          currency: "TTD",
          items: [{ description: "Service", quantity: 1, unitPrice: 100, total: 100 }],
          contact: { firstName: "Rena", lastName: "Pay" },
          business: { name: "Harbour Clinic", vatNumber: "VAT-RCPT-777" },
        },
        totals: { subtotal: 100, taxRate: 12.5, taxAmount: 12.5, discountAmount: 0, total: 112.5, currency: "TTD" },
        balance: { amountPaid: 112.5, amountDue: 0, paidAt: "2026-12-17T12:00:00.000Z" },
      });
    });

    render(<PublicInvoicePage />);
    expect(await screen.findByTestId("public-invoice-vat")).toHaveTextContent("VAT No. VAT-RCPT-777");
    fireEvent.click(screen.getByTestId("public-invoice-receipt-button"));
    expect(await screen.findByTestId("public-receipt-vat")).toHaveTextContent("VAT-RCPT-777");
  });
});
