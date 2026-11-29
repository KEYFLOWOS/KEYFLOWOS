/**
 * P301 FG-PAYLINK-WORDING (D-333, the owner): on /pay/link/[token] the customer's bank-transfer button reads "I've paid
 * by bank transfer" (the plan's wording; journey E8 finds it by that name). The behaviour is unchanged: the same
 * offline payment intent is sent, and the page then says the business was notified. Cash keeps "Confirm Cash Payment".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const client = vi.hoisted(() => ({
  capturePayLinkPaypalOrder: vi.fn(),
  createPayLinkCheckout: vi.fn(),
  getPayLinkGateways: vi.fn(),
  getPayLinkStatus: vi.fn(),
  getPublicInvoiceByToken: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), ...api }));
vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), ...client }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ token: "tok_P301" }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pay/link/tok_P301",
}));
vi.mock("@/app/_lib/PresenceTracker", () => ({ PresenceTracker: () => null }));

import PaymentLinkPage from "../page";

const INVOICE = {
  invoiceNumber: "INV-P301", status: "SENT", total: 450, subtotal: 450, taxRate: null, taxAmount: null,
  discountType: null, discountValue: null, discountAmount: null, notes: null, currency: "TTD",
  issueDate: "2026-11-20", dueDate: "2026-12-20", paidAt: null, remaining: 450, paid: 0,
  business: { name: "Shop P301" },
};
beforeEach(() => {
  api.apiGet.mockImplementation(async () => ({ data: INVOICE, error: null }));
  api.apiPost.mockImplementation(async () => ({ data: { success: true }, error: null }));
  client.getPayLinkGateways.mockResolvedValue({ data: [], error: null });
  client.getPayLinkStatus.mockResolvedValue({ data: null, error: null });
  client.getPublicInvoiceByToken.mockResolvedValue({ data: null, error: null });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function choose(method: RegExp) {
  render(<PaymentLinkPage />);
  const option = await screen.findByRole("button", { name: method });
  await act(async () => { fireEvent.click(option); });
}

describe("P301 (D-333): the pay link's bank-transfer button says what the customer did", () => {
  it('with Bank Transfer chosen, the button reads "I\'ve paid by bank transfer" (no "Confirm Bank Transfer")', async () => {
    await choose(/^bank transfer/i);
    const claim = screen.getByRole("button", { name: /i.?ve paid by bank transfer/i });
    expect(claim.textContent?.trim()).toBe("I've paid by bank transfer");
    expect(screen.queryByRole("button", { name: /confirm bank transfer/i })).toBeNull();
  });
  it("the behaviour is unchanged: it sends the bank-transfer payment intent, once, and the page says the business was notified", async () => {
    await choose(/^bank transfer/i);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /i.?ve paid by bank transfer/i })); });
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledTimes(1));
    expect(api.apiPost).toHaveBeenCalledWith({ path: "/commerce/public/invoice-link/tok_P301/payment-intent", body: { method: "bank_transfer" } });
    expect(await screen.findByText(/notified/i)).toBeTruthy();
  });
  it('control: cash keeps "Confirm Cash Payment"', async () => {
    await choose(/^cash/i);
    expect(screen.getByRole("button", { name: /^confirm cash payment$/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /i.?ve paid/i })).toBeNull();
  });
  // P301 R1 (WEDGE B, MINOR, truthfulness): the reply after the press said "Please complete the bank transfer" to a
  // customer who had just said they paid
  it('R1: after "I\'ve paid by bank transfer" the page says "Payment reported" and that the business will confirm once it arrives', async () => {
    await choose(/^bank transfer/i);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /i.?ve paid by bank transfer/i })); });
    expect(await screen.findByRole("heading", { name: "Payment reported" })).toBeTruthy();
    expect(screen.getByText("Shop P301 has been notified that you paid by bank transfer and will confirm once it arrives.")).toBeTruthy();
    expect(document.body.textContent, "the reply asks for a transfer the customer said they made").not.toMatch(/please complete the bank transfer|intent to pay|Bank Transfer Noted/i);
  });
  it("R1 control: the cash reply is unchanged", async () => {
    await choose(/^cash/i);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^confirm cash payment$/i })); });
    expect(await screen.findByRole("heading", { name: "Cash Payment Noted" })).toBeTruthy();
    expect(screen.getByText("Please arrange payment in person with Shop P301. They have been notified.")).toBeTruthy();
  });
});
