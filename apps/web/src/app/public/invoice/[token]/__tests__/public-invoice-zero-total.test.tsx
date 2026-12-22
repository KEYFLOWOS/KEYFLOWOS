/**
 * FU-QES-ZERO-TOTAL-DOWNSTREAM: public invoice page (/public/invoice/[token])
 * behavior when a 0.00 quote is converted to a SENT invoice with nothing owed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import PublicInvoicePage from "../page";

const TOKEN = "tok_public_invoice_zero_total_fixture";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => `/public/invoice/${TOKEN}`,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ token: TOKEN }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status < 400,
    status,
    statusText: "OK",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

function serve(body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, body)));
}

function makePayload(overrides: {
  invoice?: Record<string, unknown>;
  balance?: Record<string, unknown>;
  totals?: Record<string, unknown> | null;
} = {}) {
  const invoice = {
    id: "inv_zero_1",
    invoiceNumber: "INV-0000",
    status: "SENT",
    total: 0,
    currency: "TTD",
    issueDate: "2026-12-01T00:00:00.000Z",
    dueDate: "2026-12-15T00:00:00.000Z",
    notes: null,
    items: [{ description: "Complimentary consultation", quantity: 1, unitPrice: 0, total: 0 }],
    contact: { firstName: "Maya", lastName: "Ali" },
    business: { name: "Caribbean Hearing Solutions", logoUrl: null, primaryColor: "#F97316", email: null, phone: null },
    ...overrides.invoice,
  };
  const totals =
    overrides.totals === null
      ? undefined
      : { subtotal: 0, taxRate: 0, taxAmount: 0, discountAmount: 0, total: 0, currency: invoice.currency, ...overrides.totals };
  return {
    ok: true,
    token: TOKEN,
    invoice,
    balance: { amountPaid: 0, amountDue: invoice.total, paidAt: null, ...overrides.balance },
    ...(totals ? { totals } : {}),
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FU-QES-ZERO-TOTAL-DOWNSTREAM: /public/invoice/[token]", () => {
  it("shows no-payment-required banner and hides Pay CTA on a 0.00 SENT invoice", async () => {
    serve(makePayload());
    render(<PublicInvoicePage />);

    expect(await screen.findByTestId("public-invoice-no-payment-due")).toHaveTextContent(/no payment is required/i);
    expect(screen.queryByRole("button", { name: /pay this invoice/i })).toBeNull();
    expect(screen.getByTestId("public-invoice-total")).toHaveTextContent("TTD 0.00");
    expect(screen.queryByTestId("public-invoice-subtotal")).toBeNull();
  });

  it("keeps Subtotal and Discount breakdown for a 100%-discounted 0.00 invoice while hiding Pay CTA", async () => {
    serve(
      makePayload({
        totals: { subtotal: 100, taxRate: 0, taxAmount: 0, discountAmount: 100, total: 0, currency: "TTD" },
      }),
    );
    render(<PublicInvoicePage />);

    expect(await screen.findByTestId("public-invoice-no-payment-due")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay this invoice/i })).toBeNull();
    expect(screen.getByTestId("public-invoice-subtotal")).toHaveTextContent("TTD 100.00");
    expect(screen.getByTestId("public-invoice-discount")).toHaveTextContent("-TTD 100.00");
  });

  it("control: positive SENT invoice still shows Pay this invoice CTA", async () => {
    serve(
      makePayload({
        invoice: { total: 150 },
        balance: { amountPaid: 0, amountDue: 150, paidAt: null },
        totals: { subtotal: 150, taxRate: 0, taxAmount: 0, discountAmount: 0, total: 150, currency: "TTD" },
      }),
    );
    render(<PublicInvoicePage />);

    expect(await screen.findByRole("button", { name: /pay this invoice/i })).toBeInTheDocument();
    expect(screen.queryByTestId("public-invoice-no-payment-due")).toBeNull();
  });
});
