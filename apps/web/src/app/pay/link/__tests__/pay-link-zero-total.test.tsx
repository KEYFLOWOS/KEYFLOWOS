/**
 * FU-QES-ZERO-TOTAL-DOWNSTREAM: public pay page (/pay/link/[token])
 * behavior when a 0.00 quote converts to a SENT invoice with nothing owed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import PaymentLinkPage from "../[token]/page";

const TOKEN = "zt46wabcdefghij0123456789";
const PAY_PATH = `/commerce/public/invoice-link/${TOKEN}/pay`;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => `/pay/link/${TOKEN}`,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ token: TOKEN }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "OK",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

function stubPayPage(invoice: Record<string, unknown>) {
  const requests: Array<{ method: string; pathname: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      requests.push({ method: init?.method ?? "GET", pathname });
      if (pathname.endsWith(PAY_PATH)) return jsonResponse(200, invoice);
      if (pathname.endsWith("/gateways")) {
        return jsonResponse(200, [{ id: "stripe", name: "Stripe", currencies: ["TTD", "USD"] }]);
      }
      return jsonResponse(404, { statusCode: 404, message: "Not Found" });
    }),
  );
  return requests;
}

function baseInvoice(overrides: Record<string, unknown> = {}) {
  return {
    businessId: "biz_zt",
    invoiceNumber: "INV-ZERO-1",
    status: "SENT",
    total: 0,
    remaining: 0,
    currency: "TTD",
    subtotal: 0,
    taxRate: 0,
    taxAmount: 0,
    discountType: null,
    discountValue: null,
    discountAmount: 0,
    notes: null,
    issueDate: "2026-12-01T00:00:00.000Z",
    dueDate: null,
    paidAt: null,
    items: [{ id: "i1", description: "Complimentary hearing check", quantity: 1, unitPrice: 0, total: 0 }],
    contact: { firstName: "Maya", lastName: "Ali", email: null },
    business: {
      id: "biz_zt",
      name: "Caribbean Hearing Solutions",
      logoUrl: null,
      address: null,
      city: null,
      country: null,
      phone: null,
      email: null,
      website: null,
      primaryColor: "#F97316",
      secondaryColor: null,
      invoiceTemplate: null,
      facebook: null,
      instagram: null,
      twitter: null,
      whatsapp: null,
    },
    ...overrides,
  };
}

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    /* storage unavailable */
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FU-QES-ZERO-TOTAL-DOWNSTREAM: /pay/link/[token]", () => {
  it("shows no-payment-required banner and suppresses payment methods & Pay CTA on a 0.00 SENT invoice", async () => {
    const requests = stubPayPage(baseInvoice());
    render(<PaymentLinkPage />);

    expect(await screen.findByTestId("pay-link-no-payment-due")).toHaveTextContent(/no payment required/i);
    expect(screen.queryByText(/choose payment method/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /^pay\b/i })).toBeNull();
    expect(requests.filter((r) => r.method === "POST")).toEqual([]);
  });

  it("control: positive SENT invoice still shows Choose Payment Method", async () => {
    stubPayPage(baseInvoice({ total: 120, remaining: 120, subtotal: 120 }));
    render(<PaymentLinkPage />);

    expect(await screen.findByText(/choose payment method/i)).toBeInTheDocument();
    expect(screen.queryByTestId("pay-link-no-payment-due")).toBeNull();
  });
});
