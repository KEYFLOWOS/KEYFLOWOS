/**
 * P391 FU-PAYLINK-GOOGLE-PAY-FAKE (D-303, D-331; truth and money). The pay-link page offered "Google Pay" whenever the
 * browser's PaymentRequest could pay, with the placeholder gateway "example" and merchant "exampleMerchantId": it showed
 * Google's sheet, called response.complete("success"), threw the card token away and posted a payment-intent
 * {method:"google_pay"}, which the server records as a PENDING offline claim; the page then said "Cash Payment Noted -
 * Please arrange payment in person". The customer approved a card payment, saw Google's success tick, was charged
 * nothing, and was told to pay cash.
 *
 * There is no Google Pay gateway behind the page, so the option is gone: the page does not offer it, does not build a
 * PaymentRequest at all (so it can never show Google's sheet or tell it "success"), and never posts a google_pay claim.
 *
 * The page is mounted with the real lib/api.ts and lib/client.ts clients; only `fetch`, the Next router hooks and the
 * browser's PaymentRequest (one that says it can pay, and counts every use) are stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import PaymentLinkPage from "../[token]/page";

const TOKEN = "p391abcdefghij0123456789";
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
    ok: status >= 200 && status < 300, status, statusText: status === 404 ? "Not Found" : "OK",
    json: async () => JSON.parse(text) as unknown, text: async () => text,
  } as unknown as Response;
}

const VIEW = {
  businessId: "biz_p391", invoiceNumber: "INV-3910", status: "SENT", total: 100, remaining: 100, currency: "TTD",
  subtotal: 100, taxRate: 0, taxAmount: 0, discountType: null, discountValue: null, discountAmount: 0, notes: null,
  issueDate: "2026-11-01T00:00:00.000Z", dueDate: null, paidAt: null,
  items: [{ id: "it1", description: "Consulting", quantity: 1, unitPrice: 100, total: 100 }],
  contact: { firstName: "Ada", lastName: "Customer" },
  business: { name: "Harbour Studio", logoUrl: null, primaryColor: "#F97316", secondaryColor: null },
};

/** Every PaymentRequest the page builds, shows or completes (a browser that can pay by Google Pay). */
const browser = { built: 0, shown: 0, completed: [] as string[] };
const posts: Array<{ path: string; body: unknown }> = [];

beforeEach(() => {
  browser.built = 0; browser.shown = 0; browser.completed = [];
  posts.length = 0;
  try { window.localStorage.clear(); } catch { /* storage unavailable */ }
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    if ((init?.method ?? "GET").toUpperCase() === "POST") {
      posts.push({ path: pathname, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      return jsonResponse(200, { success: true });
    }
    if (pathname.endsWith(PAY_PATH)) return jsonResponse(200, VIEW);
    if (pathname.endsWith("/gateways")) return jsonResponse(200, [{ id: "wipay", name: "WiPay", currencies: ["TTD"] }]);
    return jsonResponse(404, { statusCode: 404, message: "Not Found" });
  }));
  vi.stubGlobal("PaymentRequest", class {
    constructor() { browser.built += 1; }
    canMakePayment() { return Promise.resolve(true); }
    async show() {
      browser.shown += 1;
      return { complete: async (result: string) => { browser.completed.push(result); }, details: { paymentMethodData: { tokenizationData: { token: "tok" } } } };
    }
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

describe("P391: the pay link offers no Google Pay (there is no gateway behind it)", () => {
  it("a browser that can pay by Google Pay is offered no Google Pay option, and the page builds no PaymentRequest", async () => {
    render(<PaymentLinkPage />);
    await screen.findByText("INV-3910");
    // the methods the page does offer have answered (WiPay is listed), so an absence now is not a race
    await screen.findByRole("button", { name: /wipay/i });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(text()).not.toMatch(/google\s*pay/i);
    expect(screen.queryByRole("button", { name: /google/i })).toBeNull();
    expect(browser.built, "the page asked the browser for a PaymentRequest").toBe(0);
  });

  it("whatever the customer presses, Google's sheet is never shown or told \"success\", and no google_pay claim is posted", async () => {
    render(<PaymentLinkPage />);
    await screen.findByText("INV-3910");
    await screen.findByRole("button", { name: /wipay/i });
    // the Google Pay tile and its Pay button, if the page offers them (it did: the sheet, "success" and the claim)
    const tile = screen.queryAllByRole("button", { name: /google pay/i }).find((b) => !/^pay /i.test((b.textContent ?? "").trim()));
    if (tile) {
      await act(async () => { fireEvent.click(tile); });
      const pay = screen.queryAllByRole("button", { name: /with google pay/i })[0];
      if (pay) await act(async () => { fireEvent.click(pay); await new Promise((r) => setTimeout(r, 30)); });
    }
    expect(browser.shown, "Google's payment sheet was shown").toBe(0);
    expect(browser.completed, "the page told Google's sheet a payment succeeded").toEqual([]);
    expect(posts.filter((p) => JSON.stringify(p.body ?? "").includes("google_pay")), "a google_pay claim was posted").toEqual([]);
  });

  it("no web source builds a PaymentRequest, names google_pay or Google's pay method, or completes a sheet with \"success\"", () => {
    const SRC = join(__dirname, "..", "..", "..", "..");
    const files = (function walk(dir: string): string[] {
      return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" || e.name === "__tests__" ? [] : walk(p);
        return /\.(?:[cm]?[jt]sx?)$/.test(e.name) ? [p] : [];
      });
    })(SRC);
    const offenders = files
      .filter((f) => /\bnew\s+PaymentRequest\b|google_pay|google\.com\/pay|\.complete\(\s*["'`]success["'`]\s*\)/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });
});
