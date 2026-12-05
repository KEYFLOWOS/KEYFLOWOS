/**
 * CLAIM-LOOP (V1-65, P76), web half: the bank-transfer claim's two ends, what the customer is told and what the
 * owner can do about it. The server half is on main: an anonymous payment intent opens one pending claim per invoice
 * and emits invoice.payment_claimed (the owner's alert, D-154); GET /commerce/businesses/:id/claims lists the pending
 * claims; POST .../claims/:id/confirm records the payment through the manual-payment door (the claim id is its
 * idempotency key); POST .../claims/:id/dismiss ('Not yet') leaves the invoice open. All three are revenue write.
 *
 * The customer's end (/pay/link/[token]). The page says the business "has been notified" only because the intent
 * now tells it (the claim and its alert); it says so only after the server took the intent, never before and never
 * on a refusal:
 *   PC-01  before any press, nothing on the page says the business was notified
 *   PC-02  a taken bank-transfer intent: "Payment reported" and "<business> has been notified that you paid by bank
 *          transfer and will confirm once it arrives." (journey E8's exact words)
 *   PC-03  a taken cash intent: "They have been notified."
 *   PC-04  a refused intent (429, the link's rate limit; 500): the server's words, no "notified"
 *   PC-05  an intent on an invoice settled meanwhile (409): the paid page, no "notified"
 *   PC-06  a link withdrawn meanwhile (404): the link-error message, no "notified"
 *
 * The owner's end (Money > Money in, /app/payments; journey H3: "Money in lists ... pending bank-transfer claims"):
 *   MI-01  RED-BEFORE: Money in reads GET .../claims and lists each pending claim with its amount, its method, its
 *          invoice and customer, and Confirm and 'Not yet'
 *   MI-02  RED-BEFORE: Confirm posts .../claims/:id/confirm once (a second press while it is in flight sends
 *          nothing), says what was recorded, and reads the claims and the payments recorded by hand again
 *   MI-03  RED-BEFORE: 'Not yet' posts .../claims/:id/dismiss once and nothing to confirm; the claim leaves the list
 *   MI-04  RED-BEFORE: a refusal (409) is shown on the claim in the server's words, never as a payment, and the
 *          claims are read again
 *   MI-05  RED-BEFORE: a member the server refuses the claims (403, no revenue write) sees no claim section and no
 *          Confirm or 'Not yet' (the claims are for revenue writers only)
 *   MI-06  RED-BEFORE: claims that cannot be read (500) say so and show no amount (D-100)
 *   MI-07  RED-BEFORE: with no pending claim there is nothing to Confirm
 *
 * Both pages are mounted with their data doors stubbed with server-shaped answers: @/lib/api (apiGet, apiPost) and
 * @/lib/client. This file is the packet's one web test file (its write set), so it holds both ends.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, act, waitFor, within } from "@testing-library/react";

type Answer = { data: unknown; error: string | null; status?: number; rawError?: Record<string, unknown> | null };

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const client = vi.hoisted(() => ({
  capturePayLinkPaypalOrder: vi.fn(),
  createPayLinkCheckout: vi.fn(),
  getPayLinkGateways: vi.fn(),
  getPayLinkStatus: vi.fn(),
  getPublicInvoiceByToken: vi.fn(),
  fetchPaymentsGateways: vi.fn(),
  fetchPaymentsTransactions: vi.fn(),
  fetchPaymentsLinks: vi.fn(),
  fetchBusinessPayments: vi.fn(),
  listInvoicePayments: vi.fn(),
  refundPayment: vi.fn(),
  refundPaymentsCharge: vi.fn(),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), ...api }));
vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), ...client }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toasts) }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ token: "tok_v65d" }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/app/_lib/PresenceTracker", () => ({ PresenceTracker: () => null }));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/workspace")>()),
  getStoredBusinessId: () => "biz_v65d",
}));

import PaymentLinkPage from "../[token]/page";
import PaymentsPage from "@/app/app/payments/page";
import { formatCurrency } from "@/lib/currency";
import { settle } from "@/test/settle";

const BIZ = "biz_v65d";
const TOKEN = "tok_v65d";
const INTENT_PATH = `/commerce/public/invoice-link/${TOKEN}/payment-intent`;
const CLAIMS_PATH = `/commerce/businesses/${BIZ}/claims`;
const NOTIFIED = /notified|let .* know/i;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------------------------------------------
// The customer's end: /pay/link/[token]
// ---------------------------------------------------------------------------------------------------------------

const INVOICE = {
  invoiceNumber: "INV-V65D", status: "SENT", total: 450, subtotal: 450, taxRate: null, taxAmount: null,
  discountType: null, discountValue: null, discountAmount: null, notes: null, currency: "TTD",
  issueDate: "2026-12-01", dueDate: "2026-12-31", paidAt: null, remaining: 450, paid: 0,
  business: { name: "Rena's Bakes" },
};

describe("CLAIM-LOOP: the pay page says the business was told only once the server took the claim", () => {
  beforeEach(() => {
    api.apiGet.mockImplementation(async () => ({ data: INVOICE, error: null }));
    api.apiPost.mockImplementation(async () => ({ data: { success: true, method: "bank_transfer", invoiceNumber: "INV-V65D" }, error: null }));
    client.getPayLinkGateways.mockResolvedValue({ data: [], error: null });
    client.getPayLinkStatus.mockResolvedValue({ data: null, error: null });
    client.getPublicInvoiceByToken.mockResolvedValue({ data: null, error: null });
  });

  async function choose(method: RegExp) {
    render(<PaymentLinkPage />);
    const option = await screen.findByRole("button", { name: method });
    await act(async () => { fireEvent.click(option); });
  }
  async function press(name: RegExp) {
    await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
  }

  it("PC-01 before any press, nothing on the page says the business was notified", async () => {
    await choose(/^bank transfer/i);
    expect(screen.getByRole("button", { name: /i.?ve paid by bank transfer/i })).toBeTruthy();
    expect(api.apiPost).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/has been notified|Payment reported/);
  });

  it("PC-02 a taken bank-transfer intent: 'Payment reported' and the business has been notified (journey E8's words)", async () => {
    await choose(/^bank transfer/i);
    await press(/i.?ve paid by bank transfer/i);
    expect(api.apiPost).toHaveBeenCalledTimes(1);
    expect(api.apiPost).toHaveBeenCalledWith({ path: INTENT_PATH, body: { method: "bank_transfer" } });
    expect(await screen.findByRole("heading", { name: "Payment reported" })).toBeTruthy();
    expect(screen.getByText("Rena's Bakes has been notified that you paid by bank transfer and will confirm once it arrives.")).toBeTruthy();
  });

  it("PC-03 a taken cash intent: they have been notified", async () => {
    await choose(/^cash/i);
    await press(/^confirm cash payment$/i);
    expect(api.apiPost).toHaveBeenCalledWith({ path: INTENT_PATH, body: { method: "cash" } });
    expect(await screen.findByText("Please arrange payment in person with Rena's Bakes. They have been notified.")).toBeTruthy();
  });

  for (const status of [429, 500]) {
    it(`PC-04 a refused intent (${status}): the server's words, and no 'notified'`, async () => {
      api.apiPost.mockImplementation(async () => ({ data: null, error: `Refused ${status}`, status, rawError: { statusCode: status } }));
      await choose(/^bank transfer/i);
      await press(/i.?ve paid by bank transfer/i);
      expect(await screen.findByText(`Refused ${status}`)).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/has been notified|Payment reported/);
    });
  }

  it("PC-05 an invoice settled meanwhile (409): the paid page, and no 'notified'", async () => {
    let reads = 0;
    api.apiGet.mockImplementation(async () => ({ data: reads++ === 0 ? INVOICE : { ...INVOICE, status: "PAID", remaining: 0, paid: 450, paidAt: "2026-12-02T10:00:00.000Z" }, error: null }));
    api.apiPost.mockImplementation(async () => ({ data: null, error: "Invoice is already paid", status: 409, rawError: { statusCode: 409 } }));
    await choose(/^bank transfer/i);
    await press(/i.?ve paid by bank transfer/i);
    await waitFor(() => expect(screen.queryByRole("button", { name: /i.?ve paid by bank transfer/i })).toBeNull());
    expect(document.body.textContent).not.toMatch(NOTIFIED);
  });

  it("PC-06 a link withdrawn meanwhile (404): the link-error message, and no 'notified'", async () => {
    api.apiPost.mockImplementation(async () => ({ data: null, error: "Not Found", status: 404, rawError: { statusCode: 404 } }));
    await choose(/^bank transfer/i);
    await press(/i.?ve paid by bank transfer/i);
    expect(await screen.findByText(/this payment link is invalid, has expired or has been deactivated/i)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(NOTIFIED);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// The owner's end: Money > Money in (/app/payments)
// ---------------------------------------------------------------------------------------------------------------

/** One row of GET .../claims, as CommerceService.listPaymentClaims answers it. */
function claim(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    invoiceId: `inv_${id}`,
    invoiceNumber: `INV-${id.toUpperCase()}`,
    method: "bank_transfer",
    amount: 450,
    declaredAmount: 0,
    remaining: 450,
    currency: "TTD",
    contactId: "ct_1",
    customerName: "Rena Ali",
    reference: `Intent: INV-${id.toUpperCase()}`,
    createdAt: "2026-12-01T14:00:00.000Z",
    ...over,
  };
}

let claims: ReturnType<typeof claim>[] = [];
let claimsRead: Answer | null = null;
let postAnswer: (path: string) => Answer | Promise<Answer> = () => ({ data: {}, error: null });

const claimsReads = () => api.apiGet.mock.calls.filter(([path]) => path === CLAIMS_PATH).length;
const posts = () => api.apiPost.mock.calls.map(([opts]) => (opts as { path: string }).path);

function claimRow(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-testid='payment-claim-row'][data-claim-id='${id}']`);
  if (!el) throw new Error(`no claim row ${id}`);
  return el;
}

async function openMoneyIn() {
  render(<PaymentsPage />);
  await settle(10);
}

describe("CLAIM-LOOP: Money in lists the pending claims, each with Confirm and 'Not yet'", () => {
  beforeEach(() => {
    claims = [claim("cl_a"), claim("cl_b", { method: "cash", amount: 120, remaining: 120, customerName: null, invoiceNumber: "INV-CL_B" })];
    claimsRead = null;
    postAnswer = () => ({ data: {}, error: null });
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === CLAIMS_PATH) return claimsRead ?? { data: claims, error: null };
      return { data: null, error: "Not Found", status: 404 };
    });
    api.apiPost.mockImplementation(async ({ path }: { path: string }) => postAnswer(path));
    client.fetchPaymentsGateways.mockResolvedValue({ data: [], error: null });
    client.fetchPaymentsTransactions.mockResolvedValue({ data: [], error: null });
    client.fetchPaymentsLinks.mockResolvedValue({ data: [], error: null });
    client.fetchBusinessPayments.mockResolvedValue({ data: [], error: null });
  });

  it("MI-01 RED-BEFORE: each pending claim shows its amount, method, invoice and customer, with Confirm and 'Not yet'", async () => {
    await openMoneyIn();
    expect(claimsReads()).toBeGreaterThan(0);
    const section = screen.getByRole("region", { name: /waiting for you to confirm/i });
    const a = within(section).getByText(formatCurrency(450, "TTD")).closest("[data-testid='payment-claim-row']") as HTMLElement;
    expect(a).toBe(claimRow("cl_a"));
    expect(a.textContent).toMatch(/bank transfer/i);
    expect(a.textContent).toContain("INV-CL_A");
    expect(a.textContent).toContain("Rena Ali");
    expect(within(a).getByRole("button", { name: /^confirm/i })).toBeTruthy();
    expect(within(a).getByRole("button", { name: /^not yet$/i })).toBeTruthy();
    const b = claimRow("cl_b");
    expect(b.textContent).toContain(formatCurrency(120, "TTD"));
    // (textContent joins the amount and the method with no space between them: read the method on its own words)
    expect(b.textContent).toMatch(/cash, not yet confirmed/i);
    // The words journey H3 reads (h-money.spec.ts): a claim word within 120 characters of its amount.
    const text = (section.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toMatch(/(pending|claim|waiting|to confirm)[^]{0,120}450\.00/i);
  });

  it("MI-02 RED-BEFORE: Confirm posts the claim's confirm once, says what was recorded, and reads claims and payments again", async () => {
    let answer: (v: Answer) => void = () => {};
    postAnswer = () => new Promise<Answer>((r) => { answer = r; });
    await openMoneyIn();
    const readsBefore = claimsReads();
    const paymentReadsBefore = client.fetchBusinessPayments.mock.calls.length;
    const confirm = within(claimRow("cl_a")).getByRole("button", { name: /^confirm/i });
    await act(async () => { fireEvent.click(confirm); });
    expect(within(claimRow("cl_a")).getByRole("button", { name: /^confirm|confirming/i })).toBeDisabled();
    expect(within(claimRow("cl_a")).getByRole("button", { name: /^not yet$/i })).toBeDisabled();
    await act(async () => { fireEvent.click(confirm); });
    expect(posts()).toEqual([`${CLAIMS_PATH}/cl_a/confirm`]);
    expect(api.apiPost.mock.calls[0][0]).toEqual({ path: `${CLAIMS_PATH}/cl_a/confirm`, body: {} });
    claims = claims.filter((c) => c.id !== "cl_a");
    // The server's answer (confirmPaymentClaim -> recordPayment): the payment it recorded, which may differ from the
    // listed claim (min(declared, remaining) at confirm time). The message names the server's figure, never the row's.
    await act(async () => { answer({ data: { payment: { id: "pay_1", amount: 400, currency: "TTD" }, invoice: { id: "inv_cl_a", currency: "TTD" }, paidAmount: 400, remaining: 0, claimId: "cl_a", idempotentReplay: false }, error: null }); });
    await settle(10);
    expect(toasts.success).toHaveBeenCalledTimes(1);
    expect(String(toasts.success.mock.calls[0][0])).toContain(formatCurrency(400, "TTD"));
    expect(String(toasts.success.mock.calls[0][0])).not.toContain(formatCurrency(450, "TTD"));
    expect(claimsReads()).toBeGreaterThan(readsBefore);
    expect(client.fetchBusinessPayments.mock.calls.length).toBeGreaterThan(paymentReadsBefore);
    expect(document.querySelector("[data-claim-id='cl_a']")).toBeNull();
    expect(claimRow("cl_b")).toBeTruthy();
  });

  it("MI-08 RED-BEFORE: a confirm the server answers as a replay says the payment was already recorded", async () => {
    postAnswer = async () => ({ data: { payment: { id: "pay_1", amount: 450, currency: "TTD" }, invoice: { id: "inv_cl_a", currency: "TTD" }, paidAmount: 450, remaining: 0, claimId: "cl_a", idempotentReplay: true }, error: null });
    await openMoneyIn();
    await act(async () => { fireEvent.click(within(claimRow("cl_a")).getByRole("button", { name: /^confirm/i })); });
    await settle(10);
    const said = [...toasts.success.mock.calls, ...toasts.info.mock.calls].map((c) => String(c[0])).join("\n");
    expect(said).toMatch(/already recorded/i);
    expect(said).toContain(formatCurrency(450, "TTD"));
  });

  it("MI-09 RED-BEFORE: a confirm that fails with no answer from the server says the result is unknown, not that nothing was recorded", async () => {
    postAnswer = async () => ({ data: null, error: "Failed to fetch" });
    await openMoneyIn();
    await act(async () => { fireEvent.click(within(claimRow("cl_a")).getByRole("button", { name: /^confirm/i })); });
    await settle(10);
    const row = document.querySelector("[data-claim-id='cl_a']") as HTMLElement;
    expect(row.textContent ?? "").toMatch(/could not tell whether/i);
    expect(row.textContent ?? "").toMatch(/will not record it twice/i);
  });

  it("MI-03 RED-BEFORE: 'Not yet' posts the claim's dismiss once and nothing to confirm; the claim leaves the list", async () => {
    await openMoneyIn();
    claims = claims.filter((c) => c.id !== "cl_b");
    await act(async () => { fireEvent.click(within(claimRow("cl_b")).getByRole("button", { name: /^not yet$/i })); });
    await settle(10);
    expect(posts()).toEqual([`${CLAIMS_PATH}/cl_b/dismiss`]);
    expect(posts().some((p) => p.endsWith("/confirm"))).toBe(false);
    expect(document.querySelector("[data-claim-id='cl_b']")).toBeNull();
    expect(toasts.success).not.toHaveBeenCalledWith(expect.stringMatching(/recorded/i), expect.anything());
  });

  it("MI-04 RED-BEFORE: a refusal is shown on the claim in the server's words, never as a payment, and the claims are read again", async () => {
    postAnswer = () => ({ data: null, error: "Invoice is already paid", status: 409, rawError: { statusCode: 409 } });
    await openMoneyIn();
    const readsBefore = claimsReads();
    await act(async () => { fireEvent.click(within(claimRow("cl_a")).getByRole("button", { name: /^confirm/i })); });
    await settle(10);
    expect(within(claimRow("cl_a")).getByRole("alert").textContent).toContain("Invoice is already paid");
    expect(toasts.success).not.toHaveBeenCalled();
    expect(claimsReads()).toBeGreaterThan(readsBefore);
  });

  it("MI-05 RED-BEFORE: a member the server refuses the claims (403) sees no claim section and no Confirm or 'Not yet'", async () => {
    claimsRead = { data: null, error: "You do not have write access to revenue", status: 403 };
    await openMoneyIn();
    expect(claimsReads()).toBeGreaterThan(0);
    expect(screen.queryByRole("region", { name: /waiting for you to confirm/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^confirm/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^not yet$/i })).toBeNull();
  });

  it("MI-06 RED-BEFORE: claims that cannot be read say so and show no amount (D-100)", async () => {
    claimsRead = { data: null, error: "Internal server error", status: 500 };
    await openMoneyIn();
    const section = screen.getByRole("region", { name: /waiting for you to confirm/i });
    expect(section.textContent).toMatch(/could not be read: Internal server error/);
    expect(section.textContent).not.toMatch(/\d+\.\d\d/);
    expect(screen.queryByRole("button", { name: /^confirm/i })).toBeNull();
  });

  it("MI-07 RED-BEFORE: with no pending claim there is nothing to Confirm", async () => {
    claims = [];
    await openMoneyIn();
    expect(claimsReads()).toBeGreaterThan(0);
    const section = screen.getByRole("region", { name: /waiting for you to confirm/i });
    expect(section.textContent).toMatch(/nothing/i);
    expect(screen.queryByRole("button", { name: /^confirm/i })).toBeNull();
  });
});
