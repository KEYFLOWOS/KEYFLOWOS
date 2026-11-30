/**
 * P421 (same mechanism, found in the P419 review): the Stripe-return status poll stops when the page unmounts.
 *
 * pay/link/[token]/page.tsx re-polled every 1.5 s with a timer its cleanup never cleared; the cleanup only set a
 * `cancelled` flag that was read after the next read answered. A customer who left the page still sent the next
 * status read (and a teardown could still run it against a gone `window`).
 *
 *   PPT-01  RED-BEFORE  unmounted while the poll waits: no further status read is made, and no timer is left
 *   PPT-02  pin         mounted, the poll still reads again after 1.5 s
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, act } from "@testing-library/react";

const TOKEN = "cp421abcdefghij0123456789";
const PAY_PATH = `/commerce/public/invoice-link/${TOKEN}/pay`;
const STATUS_PATH = `/payments/public/invoice-link/${TOKEN}/status`;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => `/pay/link/${TOKEN}`,
  useSearchParams: () => new URLSearchParams("stripe=success"),
  useParams: () => ({ token: TOKEN }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

import PaymentLinkPage from "../[token]/page";

const VIEW = {
  businessId: "biz_p421", invoiceNumber: "INV-421", status: "SENT", total: 100, remaining: 100, currency: "TTD",
  subtotal: 100, taxRate: 0, taxAmount: 0, discountType: null, discountValue: null, discountAmount: 0, notes: null,
  issueDate: "2026-11-01T00:00:00.000Z", dueDate: null, paidAt: null,
  items: [{ id: "it1", description: "Consulting", quantity: 1, unitPrice: 100, total: 100 }],
  contact: { firstName: "Ada", lastName: "Customer" },
  business: { name: "Harbour Studio", logoUrl: null, primaryColor: "#F97316", secondaryColor: null },
};
const UNPAID = { status: "SENT", paid: 0, remaining: 100, currency: "TTD", lastPaymentAt: null };

let statusReads = 0;

beforeEach(() => {
  statusReads = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (pathname.endsWith(PAY_PATH)) return json(200, VIEW);
    if (pathname.endsWith(STATUS_PATH)) { statusReads += 1; return json(200, UNPAID); }
    return json(200, []);
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("P421: the status poll stops at unmount", () => {
  it("PPT-01 RED-BEFORE: unmounted while the poll waits, no further status read and no timer left", async () => {
    vi.useFakeTimers();
    const view = render(<PaymentLinkPage />);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(statusReads).toBe(1);
    view.unmount();
    await vi.advanceTimersByTimeAsync(5000);
    expect(statusReads, "a status read after the customer left").toBe(1);
  });

  it("PPT-02 pin: mounted, the poll reads again after 1.5 s", async () => {
    vi.useFakeTimers();
    render(<PaymentLinkPage />);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(statusReads).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(statusReads).toBe(2);
  });
});
