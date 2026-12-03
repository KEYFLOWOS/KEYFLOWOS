/**
 * CHECKOUT-GETTING-PAID (FU-L-061, RND-D-V1-JOURNEYS section 3.1; folds in FU-L-011, RND-F-PIPELINE; rulings D-18,
 * D-106, D-138, D-333, D-388; owner question OQ-JRN-03, recommended default) — the web half: the booking page's
 * checkout offers exactly what Settings > Getting paid enables.
 *
 * At origin/main 1be773a82 the Payment step listed WiPay and PayPal from the storefront gateway list and Cash always
 * ("Cash is always offered", a packet decision no ruling made); Bank transfer was never offered, so a business that
 * takes only bank transfer could not be paid online, and Cash was offered after the owner turned it off. The first
 * offered method was the silent default, recomputed when the gateway answer arrived, so the screen changed the
 * selected method without the customer acting (FU-L-011; WCAG 2.2 3.2.2) and nothing said the methods were pending
 * (4.1.3).
 *
 * The offline methods come from the public business read (publicGettingPaid: cash, and bank transfer with its bank
 * details), so they are known before the gateway answer; the gateways still come from the storefront gateway list.
 *
 *   CGP-01  paymentMethodsFor: bank transfer on and cash off offers Bank transfer only (with the bank name and
 *           account); cash on and bank transfer off offers Cash only; nothing saved offers Cash (OQ-JRN-03)
 *   CGP-02  the Payment step offers Bank transfer with the bank name and account number, hides Cash, and places
 *           the order with bank_transfer
 *   CGP-03  the Payment step hides Cash when Getting paid turns it off, and offers it for a business that never
 *           saved Getting paid
 *   CGP-04  (FU-L-011) until the gateway answer arrives no method is selected, "Checking payment options" is
 *           announced, and Place Order is disabled; the answer selects the first offered method once, and a later
 *           answer never changes a selection the customer has seen
 *   CGP-05  (OQ-JRN-03, every method off) an order cannot be placed and the page says the business is not taking
 *           online payment yet (the booking-only half, placed with no method, is not driven here: its schedule
 *           step needs the slots harness; the code path is the same flag)
 *   CGP-06  the order confirmation for bank transfer shows the bank details and the order reference
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const apiGet = vi.fn();
vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));

import { CheckoutFlow, paymentMethodsFor } from "../checkout-flow";
import { OrderConfirmation } from "../order-confirmation";
import type { Business, CartItem } from "../types";

const SLUG = "cgp-store";
const BANK = { bankName: "CGP Test Bank", bankAccountNumber: "000111222", bankRoutingNumber: null, bankBranch: "Main St", bankInstructions: null };

type GettingPaidOnPage = { cash: boolean; bankTransfer: typeof BANK | null } | undefined;

function business(gettingPaid: GettingPaidOnPage, currency = "TTD"): Business {
  return { id: "biz_cgp", name: "CGP Store", slug: SLUG, timezone: "America/Port_of_Spain", currency, ...(gettingPaid ? { gettingPaid } : {}) } as Business;
}

const product: CartItem = { id: "pkg_cgp", name: "CGP Bundle", price: 40, currency: "TTD", itemType: "package", requiresBooking: false, quantity: 1 };

function serveGateways(ids: string[]) {
  apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith(`/site/storefront/public/${SLUG}/gateways`)) return { data: ids.map((id) => ({ id, name: id, currencies: ["TTD"] })), error: null };
    return { data: null, error: "unexpected path" };
  });
}

beforeEach(() => {
  apiGet.mockReset();
});
afterEach(() => {
  cleanup();
  try { window.localStorage.clear(); } catch { /* best-effort */ }
});

function props(gettingPaid: GettingPaidOnPage, onSubmit = vi.fn(async () => undefined), currency = "TTD", cart: CartItem[] = [product]) {
  return {
    business: business(gettingPaid, currency),
    cart,
    staff: [],
    primaryColor: "#112233",
    secondaryColor: "#445566",
    accentColor: "#778899",
    cartTotal: 40,
    cartCurrency: currency,
    promoCode: null,
    shippingZones: [],
    onBack: vi.fn(),
    onUpdateQuantity: vi.fn(),
    onSubmit,
  };
}

/** Renders the checkout, fills the information step and continues to the payment step (a product-only cart). */
function toPaymentStep(gettingPaid: GettingPaidOnPage, onSubmit = vi.fn(async () => undefined), currency = "TTD") {
  const view = render(<CheckoutFlow {...props(gettingPaid, onSubmit, currency)} />);
  fireEvent.change(screen.getByPlaceholderText("John"), { target: { value: "Cee" } });
  fireEvent.change(screen.getByPlaceholderText("john@example.com"), { target: { value: "cgp@test.local" } });
  fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
  return { onSubmit, view };
}

const cashOption = () => screen.queryByRole("button", { name: /Cash/ });
const bankOption = () => screen.queryByRole("button", { name: /Bank transfer/i });
const placeButton = () => screen.getByRole("button", { name: /Place Order/i }) as HTMLButtonElement;
const selected = () => screen.queryAllByRole("button", { pressed: true }).map((b) => b.textContent ?? "");

async function placeOrder(onSubmit: ReturnType<typeof vi.fn>): Promise<string | null> {
  fireEvent.click(screen.getByText(/I agree to the terms of service/));
  await waitFor(() => expect(placeButton().disabled).toBe(false));
  fireEvent.click(placeButton());
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  const [data] = onSubmit.mock.calls[0] as unknown as [{ paymentMethod: string | null }];
  return data.paymentMethod;
}

describe("CHECKOUT-GETTING-PAID: the checkout offers what Settings > Getting paid enables (FU-L-061)", () => {
  it("CGP-01: paymentMethodsFor offers bank transfer for bank-on/cash-off, cash for cash-on/bank-off, and cash for nothing saved (OQ-JRN-03)", () => {
    const ids = (gp: GettingPaidOnPage) => paymentMethodsFor("TTD", { wipay: false, paypal: false }, gp).map((m) => m.id);
    expect(ids({ cash: false, bankTransfer: BANK })).toEqual(["bank_transfer"]);
    expect(ids({ cash: true, bankTransfer: null })).toEqual(["cash"]);
    expect(ids(undefined)).toEqual(["cash"]);
    expect(ids({ cash: false, bankTransfer: null })).toEqual([]);
    const bank = paymentMethodsFor("TTD", null, { cash: false, bankTransfer: BANK }).find((m) => m.id === "bank_transfer");
    expect(bank?.description).toContain("CGP Test Bank");
    expect(bank?.description).toContain("000111222");
  });

  it("CGP-02: bank transfer on and cash off: Bank transfer is offered with the bank name and account, Cash is not, and the order is placed with bank_transfer", async () => {
    serveGateways([]);
    const { onSubmit } = toPaymentStep({ cash: false, bankTransfer: BANK });
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // At 1be773a82: only "Cash / Manual Payment" is offered.
    expect(await screen.findByRole("button", { name: /Bank transfer/i })).toBeInTheDocument();
    expect(screen.getAllByText(/CGP Test Bank/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/000111222/).length).toBeGreaterThan(0);
    expect(cashOption(), "Cash is not offered once Getting paid turns it off").toBeNull();
    expect(await placeOrder(onSubmit)).toBe("bank_transfer");
  });

  it("CGP-03: cash off hides Cash; a business that never saved Getting paid is offered Cash and not Bank transfer (OQ-JRN-03)", async () => {
    serveGateways([]);
    toPaymentStep({ cash: false, bankTransfer: BANK });
    await waitFor(() => expect(bankOption()).not.toBeNull());
    expect(cashOption()).toBeNull();
    cleanup();

    apiGet.mockReset();
    serveGateways([]);
    const { onSubmit } = toPaymentStep(undefined);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(cashOption()).not.toBeNull();
    expect(bankOption()).toBeNull();
    expect(await placeOrder(onSubmit)).toBe("cash");
  });

  it("CGP-04 (FU-L-011): while the gateway answer is pending nothing is selected, 'Checking payment options' is announced and Place Order is disabled", async () => {
    let answer: (value: unknown) => void = () => undefined;
    apiGet.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const { onSubmit } = toPaymentStep(undefined, undefined, "USD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    fireEvent.click(screen.getByText(/I agree to the terms of service/));

    // At 1be773a82: Cash is preselected and Place Order is enabled while the list is pending.
    expect(selected(), "no method is preselected while pending").toEqual([]);
    expect(screen.getByRole("status")).toHaveTextContent(/Checking payment options/i);
    expect(placeButton().disabled, "Place Order waits for the payment options").toBe(true);

    // The answer arrives: the first offered method is selected once, and the status is gone.
    await act(async () => { answer({ data: [{ id: "paypal", name: "paypal", currencies: ["USD"] }], error: null }); });
    expect(await screen.findByRole("button", { name: /PayPal/ })).toBeInTheDocument();
    expect(screen.queryByText(/Checking payment options/i)).toBeNull();
    expect(selected().join(" ")).toMatch(/PayPal/);
    expect(placeButton().disabled).toBe(false);
    fireEvent.click(placeButton());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect((onSubmit.mock.calls[0] as unknown as [{ paymentMethod: string }])[0].paymentMethod).toBe("paypal");
  });

  it("CGP-04 (FU-L-011): a later answer never changes a selection the customer has seen", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.endsWith("currency=TTD")) return { data: [], error: null };
      if (path.endsWith("currency=USD")) return { data: [{ id: "paypal", name: "paypal", currencies: ["USD"] }], error: null };
      return { data: null, error: "unexpected path" };
    });
    const onSubmit = vi.fn(async () => undefined);
    const { rerender } = render(<CheckoutFlow {...props(undefined, onSubmit, "TTD")} />);
    fireEvent.change(screen.getByPlaceholderText("John"), { target: { value: "Cee" } });
    fireEvent.change(screen.getByPlaceholderText("john@example.com"), { target: { value: "cgp@test.local" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await waitFor(() => expect(selected().join(" ")).toMatch(/Cash/));

    // A later answer (the cart's currency changed) now carries PayPal, which is listed first: the seen Cash stays.
    rerender(<CheckoutFlow {...props(undefined, onSubmit, "USD")} />);
    expect(await screen.findByRole("button", { name: /PayPal/ })).toBeInTheDocument();
    expect(selected().join(" ")).toMatch(/Cash/);
    expect(await placeOrder(onSubmit)).toBe("cash");
  });

  it("CGP-05 (OQ-JRN-03, every method off): an order cannot be placed and the page says the business is not taking online payment yet", async () => {
    serveGateways([]);
    toPaymentStep({ cash: false, bankTransfer: null });
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    fireEvent.click(screen.getByText(/I agree to the terms of service/));
    expect(await screen.findByText(/not taking online payment yet/i)).toBeInTheDocument();
    expect(cashOption()).toBeNull();
    expect(placeButton().disabled).toBe(true);
  });

  it("CGP-06: the bank-transfer confirmation shows the bank details and the order reference", () => {
    render(
      <OrderConfirmation
        isOrder
        businessName="CGP Store"
        primaryColor="#112233"
        secondaryColor="#445566"
        accentColor="#778899"
        confirmedDetails={null}
        bookingResults={[]}
        calendarUrl={null}
        apiBase="http://api.test"
        orderItems={[product]}
        orderTotal={40}
        orderCurrency="TTD"
        paymentMethod="bank_transfer"
        bankTransfer={BANK}
        orderNumber="ORD-CGP-1"
        onContinueShopping={vi.fn()}
        formatDate={(d) => d}
        formatTime={(t) => t}
      />,
    );
    expect(screen.getAllByText(/Bank transfer/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/CGP Test Bank/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/000111222/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ORD-CGP-1/).length).toBeGreaterThan(0);
  });
});
