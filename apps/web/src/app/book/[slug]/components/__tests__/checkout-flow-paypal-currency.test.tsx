/**
 * W10-PAYPAL-CURRENCY review PPC-REV-02 (owner ruling D-106): PayPal is not
 * offered for an order in a currency PayPal does not support (TTD, JMD, BBD,
 * GYD, XCD and any other it does not list).
 *
 * The server's storefront gateway list (GET /site/storefront/public/:slug/
 * gateways?currency=, PaymentsService.getAvailableGateways) leaves PayPal out
 * for such a cart (and for a store with no PayPal configured), but the
 * checkout listed PayPal from a static list for every cart: a TTD cart of a
 * store with no WiPay key of its own (D-105) got PayPal as the default choice,
 * and its order was refused 400 PAYPAL_CURRENCY_UNSUPPORTED. The checkout now
 * drops PayPal once the server's list leaves it out.
 *
 * W11-STOREFRONT-PAYPAL-LIST (F-21 web half, sweep BUG-037; D-106, D-138):
 * PayPal was still listed while the list was pending, or when it failed, and
 * for a non-TTD cart it was then the default, so a USD store with no PayPal
 * was offered (and defaulted to) a method that cannot pay. PayPal is now
 * offered only from the server's answer, the same rule as WiPay (CFW-05).
 *
 *   CFP-01  a TTD cart whose list carries neither PayPal nor WiPay: neither is
 *           listed, and the default choice places a cash order
 *   CFP-02  a TTD cart whose list carries WiPay only: WiPay is listed and is
 *           the default; PayPal is not listed
 *   CFP-03  while the list is pending PayPal is not listed; when it answers
 *           [] it stays absent; when it answers ['paypal'] for a USD cart it
 *           appears and becomes the default if the customer has not chosen,
 *           but does not override a customer's explicit cash choice
 *   CFP-04  a USD cart of a store with no PayPal configured (the list leaves
 *           it out) is not offered PayPal; control: a USD cart whose list
 *           carries PayPal is offered it, as the default
 *   CFP-05  while the list is pending (never answers), failed ({data:null,
 *           error}) or rejected (apiGet throws: the hook's .catch), a USD cart
 *           and a TTD cart list no PayPal, PayPal is never the default, and
 *           placing the order sends 'cash' (CHECKOUT-GETTING-PAID, FU-L-011:
 *           while pending, Place Order waits and nothing is sent)
 *   CFP-06  PayPal chosen from a USD list that carries it, then the cart's
 *           currency becomes TTD and the new list leaves PayPal out: PayPal is
 *           no longer listed and the order is not sent to PayPal (the guard
 *           that a chosen method the cart is no longer offered is never sent)
 *   CFP-07  the same, while the TTD list is still pending: the USD answer is
 *           not reused for the TTD cart, so PayPal is not listed and nothing is
 *           sent while it is pending (CHECKOUT-GETTING-PAID, FU-L-011; it was
 *           sent as cash) (the answer is kept by the slug and currency asked)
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

import { CheckoutFlow } from "../checkout-flow";
import type { Business, CartItem } from "../types";

const SLUG = "cfp-store";

/** The storefront's gateway list as the server answers it for the cart's currency (PaymentsService.getAvailableGateways). */
function serveGateways(ids: string[], currency: string) {
  apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith(`/site/storefront/public/${SLUG}/gateways`)) {
      return { data: ids.map((id) => ({ id, name: id, currencies: [currency] })), error: null };
    }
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

function business(currency: string): Business {
  return { id: "biz_cfp", name: "CFP Store", slug: SLUG, timezone: "America/Port_of_Spain", currency };
}

function cartOf(currency: string): CartItem[] {
  return [{ id: "pkg_cfp", name: "CFP Bundle", price: 40, currency, itemType: "package", requiresBooking: false, quantity: 2 }];
}

/** Renders the checkout, fills the information step and continues to the payment step. */
function toPaymentStep(currency: string, onSubmit = vi.fn(async () => undefined)) {
  render(
    <CheckoutFlow
      business={business(currency)}
      cart={cartOf(currency)}
      staff={[]}
      primaryColor="#112233"
      secondaryColor="#445566"
      accentColor="#778899"
      cartTotal={80}
      cartCurrency={currency}
      promoCode={null}
      shippingZones={[]}
      onBack={vi.fn()}
      onUpdateQuantity={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  fireEvent.change(screen.getByPlaceholderText("John"), { target: { value: "Cee" } });
  fireEvent.change(screen.getByPlaceholderText("john@example.com"), { target: { value: "cfp@test.local" } });
  fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
  return onSubmit;
}

const paypalOption = () => screen.queryByRole("button", { name: /PayPal/ });
const wipayOption = () => screen.queryByRole("button", { name: /WiPay/ });

async function placeOrder(onSubmit: ReturnType<typeof vi.fn>): Promise<string> {
  fireEvent.click(screen.getByText(/I agree to the terms of service/));
  fireEvent.click(screen.getByRole("button", { name: /Place Order/i }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  const [data] = onSubmit.mock.calls[0] as unknown as [{ paymentMethod: string }];
  return data.paymentMethod;
}

describe("storefront checkout: PayPal only where the server lists it (W10-PAYPAL-CURRENCY review PPC-REV-02, D-106)", () => {
  it("CFP-01 (W10-PAYPAL-CURRENCY review PPC-REV-02, D-106): a TTD cart whose gateway list carries neither PayPal nor WiPay lists neither, and the default choice places a cash order", async () => {
    serveGateways([], "TTD");
    const onSubmit = toPaymentStep("TTD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // At 0d9babbe: PayPal is listed, as the default, and the server refuses the order (400 PAYPAL_CURRENCY_UNSUPPORTED).
    await waitFor(() => expect(paypalOption(), "PayPal is not offered for a TTD cart").toBeNull());
    expect(wipayOption()).toBeNull();
    expect(screen.getByRole("button", { name: /Cash \/ Manual Payment/ })).toBeInTheDocument();

    expect(await placeOrder(onSubmit), "the order is not sent to PayPal").toBe("cash");
  });

  it("CFP-02 (W10-PAYPAL-CURRENCY review PPC-REV-02, D-106): a TTD cart whose gateway list carries WiPay only lists WiPay, as the default, and no PayPal", async () => {
    serveGateways(["wipay"], "TTD");
    const onSubmit = toPaymentStep("TTD");
    expect(await screen.findByRole("button", { name: /WiPay/ })).toBeInTheDocument();
    // At 0d9babbe: PayPal is listed beside WiPay.
    expect(paypalOption(), "PayPal is not offered for a TTD cart").toBeNull();

    expect(await placeOrder(onSubmit)).toBe("wipay");
  });

  it("CFP-03 (W11-STOREFRONT-PAYPAL-LIST, D-106, D-138): while the gateway list is pending PayPal is not listed, and when the list answers [] it stays absent", async () => {
    let answer: (value: unknown) => void = () => undefined;
    apiGet.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const onSubmit = toPaymentStep("USD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // At df9b2b47: PayPal is listed, as the default of a USD cart, until the list answers.
    expect(paypalOption(), "PayPal is not listed while the list is pending").toBeNull();
    expect(screen.getByRole("button", { name: /Cash \/ Manual Payment/ })).toBeInTheDocument();

    await act(async () => { answer({ data: [], error: null }); });
    expect(screen.getByRole("button", { name: /Cash \/ Manual Payment/ })).toBeInTheDocument();
    expect(paypalOption(), "PayPal stays absent once the list leaves it out").toBeNull();

    expect(await placeOrder(onSubmit), "the order is not sent to PayPal").toBe("cash");
  });

  it("CFP-03 (W11-STOREFRONT-PAYPAL-LIST, D-106, D-138): when the pending list answers ['paypal'] for a USD cart, PayPal appears and becomes the default of a customer who has not chosen", async () => {
    let answer: (value: unknown) => void = () => undefined;
    apiGet.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const onSubmit = toPaymentStep("USD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // At df9b2b47: PayPal is listed before the list answers.
    expect(paypalOption(), "PayPal is not listed while the list is pending").toBeNull();

    answer({ data: [{ id: "paypal", name: "paypal", currencies: ["USD"] }], error: null });
    expect(await screen.findByRole("button", { name: /PayPal/ })).toBeInTheDocument();

    expect(await placeOrder(onSubmit), "PayPal is the default once the list carries it").toBe("paypal");
  });

  it("CFP-03 (W11-STOREFRONT-PAYPAL-LIST, D-106, D-138): a customer who chose cash while the list was pending stays on cash when the list then carries PayPal", async () => {
    let answer: (value: unknown) => void = () => undefined;
    apiGet.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const onSubmit = toPaymentStep("USD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // At df9b2b47: PayPal is listed before the list answers.
    expect(paypalOption(), "PayPal is not listed while the list is pending").toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Cash \/ Manual Payment/ }));

    answer({ data: [{ id: "paypal", name: "paypal", currencies: ["USD"] }], error: null });
    expect(await screen.findByRole("button", { name: /PayPal/ })).toBeInTheDocument();

    expect(await placeOrder(onSubmit), "the customer's explicit cash choice is kept").toBe("cash");
  });

  it("CFP-04 (W10-PAYPAL-CURRENCY review PPC-REV-02, D-106): a USD cart of a store with no PayPal configured is not offered PayPal; control: a USD cart whose gateway list carries PayPal is offered it, as the default", async () => {
    serveGateways([], "USD");
    const unconfigured = toPaymentStep("USD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // At 0d9babbe: PayPal is listed and is the default (createStorePayment then fails: PayPal is not configured).
    await waitFor(() => expect(paypalOption(), "PayPal is not offered").toBeNull());
    expect(await placeOrder(unconfigured)).toBe("cash");
    cleanup();

    apiGet.mockReset();
    serveGateways(["paypal"], "USD");
    const configured = toPaymentStep("USD");
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: /PayPal/ })).toBeInTheDocument();
    expect(await placeOrder(configured)).toBe("paypal");
  });

  it.each([
    ["pending", "USD", () => apiGet.mockImplementation(() => new Promise(() => undefined))],
    ["pending", "TTD", () => apiGet.mockImplementation(() => new Promise(() => undefined))],
    ["failed", "USD", () => apiGet.mockResolvedValue({ data: null, error: "Network error" })],
    ["failed", "TTD", () => apiGet.mockResolvedValue({ data: null, error: "Network error" })],
    // P338 R1 (review B NIT): apiGet rejecting (it throws rather than answering {data:null}) goes through the hook's
    // .catch, which must also leave PayPal out.
    ["rejected", "USD", () => apiGet.mockRejectedValue(new Error("Failed to fetch"))],
    ["rejected", "TTD", () => apiGet.mockRejectedValue(new Error("Failed to fetch"))],
  ])("CFP-05 (W11-STOREFRONT-PAYPAL-LIST, D-106, D-138): while the gateway answer is %s, a %s cart lists no PayPal, PayPal is never the default, and the order sends cash", async (state, currency, arrange) => {
    arrange();
    const onSubmit = toPaymentStep(currency);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    // Let a failed answer land (and its state update render) before reading the step.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    // At df9b2b47: PayPal is listed (gateways === null), and for a USD cart it is the default.
    expect(paypalOption(), `PayPal is not offered while the answer is ${state}`).toBeNull();
    expect(wipayOption()).toBeNull();
    expect(screen.getByRole("button", { name: /Cash \/ Manual Payment/ })).toBeInTheDocument();

    if (state === "pending") {
      // CHECKOUT-GETTING-PAID (FU-L-011, folded from RND-F-PIPELINE): while the answer is pending nothing is
      // preselected and Place Order waits, so nothing is sent (it sent the silent default, cash).
      fireEvent.click(screen.getByText(/I agree to the terms of service/));
      const place = screen.getByRole("button", { name: /Place Order/i }) as HTMLButtonElement;
      expect(place.disabled).toBe(true);
      fireEvent.click(place);
      expect(onSubmit).not.toHaveBeenCalled();
      return;
    }
    expect(await placeOrder(onSubmit), "the order is sent as cash").toBe("cash");
  });

  it("CFP-06 (W11-STOREFRONT-PAYPAL-LIST review): PayPal chosen from a USD list that carries it is not sent once the cart's currency becomes TTD and the new list leaves PayPal out", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path === `/site/storefront/public/${SLUG}/gateways?currency=USD`) return { data: [{ id: "paypal", name: "paypal", currencies: ["USD"] }], error: null };
      if (path === `/site/storefront/public/${SLUG}/gateways?currency=TTD`) return { data: [], error: null };
      return { data: null, error: "unexpected path" };
    });
    const onSubmit = vi.fn(async () => undefined);
    const props = (currency: string) => ({
      business: business(currency),
      cart: cartOf(currency),
      staff: [],
      primaryColor: "#112233",
      secondaryColor: "#445566",
      accentColor: "#778899",
      cartTotal: 80,
      cartCurrency: currency,
      promoCode: null,
      shippingZones: [],
      onBack: vi.fn(),
      onUpdateQuantity: vi.fn(),
      onSubmit,
    });
    const { rerender } = render(<CheckoutFlow {...props("USD")} />);
    fireEvent.change(screen.getByPlaceholderText("John"), { target: { value: "Cee" } });
    fireEvent.change(screen.getByPlaceholderText("john@example.com"), { target: { value: "cfp@test.local" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    fireEvent.click(await screen.findByRole("button", { name: /PayPal/ }));

    rerender(<CheckoutFlow {...props("TTD")} />);
    await waitFor(() => expect(apiGet.mock.calls.map(([p]) => String(p))).toContain(`/site/storefront/public/${SLUG}/gateways?currency=TTD`));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(paypalOption(), "PayPal is not listed for the TTD list").toBeNull();

    expect(await placeOrder(onSubmit), "the chosen PayPal is not sent once it is no longer offered").toBe("cash");
  });

  it("CFP-07 (W11-STOREFRONT-PAYPAL-LIST review R2): PayPal chosen from a USD list that carries it is not listed or sent while the TTD cart's list is still pending", async () => {
    apiGet.mockImplementation((path: string) => {
      if (path === `/site/storefront/public/${SLUG}/gateways?currency=USD`) return Promise.resolve({ data: [{ id: "paypal", name: "paypal", currencies: ["USD"] }], error: null });
      // The TTD read never answers.
      return new Promise(() => undefined);
    });
    const onSubmit = vi.fn(async () => undefined);
    const props = (currency: string) => ({
      business: business(currency),
      cart: cartOf(currency),
      staff: [],
      primaryColor: "#112233",
      secondaryColor: "#445566",
      accentColor: "#778899",
      cartTotal: 80,
      cartCurrency: currency,
      promoCode: null,
      shippingZones: [],
      onBack: vi.fn(),
      onUpdateQuantity: vi.fn(),
      onSubmit,
    });
    const { rerender } = render(<CheckoutFlow {...props("USD")} />);
    fireEvent.change(screen.getByPlaceholderText("John"), { target: { value: "Cee" } });
    fireEvent.change(screen.getByPlaceholderText("john@example.com"), { target: { value: "cfp@test.local" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    fireEvent.click(await screen.findByRole("button", { name: /PayPal/ }));

    rerender(<CheckoutFlow {...props("TTD")} />);
    await waitFor(() => expect(apiGet.mock.calls.map(([p]) => String(p))).toContain(`/site/storefront/public/${SLUG}/gateways?currency=TTD`));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(paypalOption(), "the USD answer is not reused while the TTD list is pending").toBeNull();

    // CHECKOUT-GETTING-PAID (FU-L-011): while the TTD list is pending Place Order waits: neither the chosen PayPal nor
    // a silent default is sent (it sent cash).
    fireEvent.click(screen.getByText(/I agree to the terms of service/));
    const place = screen.getByRole("button", { name: /Place Order/i }) as HTMLButtonElement;
    expect(place.disabled).toBe(true);
    fireEvent.click(place);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
