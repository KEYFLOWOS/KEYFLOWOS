/**
 * Wave M211 merge check (MERGE-1): PUBLIC-BOOKING-SERVICE-INFO (M209, the deposit due line) meets
 * CHECKOUT-GETTING-PAID (OQ-JRN-03, every method off). When the business offers no payment method, a booking whose
 * service needs a deposit is refused by the server (400 PAYMENT_METHOD_NOT_OFFERED, CGP CR-2). The page must say so
 * before Place Order and must not offer a placeable booking with "the business will send you an invoice".
 *
 *   CGP-M1  nothingOfferedNotice: orders cannot be placed; a deposit booking cannot be placed and says it needs a
 *           deposit (the server's wording); a booking with no deposit can be placed and is invoiced
 *   CGP-M2  every method off and a deposit due: the summary shows the deposit and the deposit notice, not the
 *           invoice notice
 *   CGP-M3  every method off and no deposit: no deposit notice
 *   CGP-M4  paymentMethodReady (the Payment step's Place Order rule the component uses): every method off, a bookings
 *           cart with a deposit is not ready; with no deposit it is; an order is not; a chosen method is; pending is not
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";

const apiGet = vi.fn();
vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));

import { CheckoutFlow, nothingOfferedNotice, paymentMethodReady } from "../checkout-flow";
import type { Business, CartItem, ServiceBookingInfo } from "../types";

const DEPOSIT_TEXT = "This service needs a deposit and this business is not taking payment online yet: contact the business to book it.";

const BUSINESS = {
  id: "biz_cgp_m1",
  name: "Sample Studio",
  slug: "sample-studio-m1",
  timezone: "America/Port_of_Spain",
  currency: "TTD",
  businessHours: { tue: { open: "09:00", close: "17:00", closed: false } },
  gettingPaid: { cash: false, bankTransfer: null },
} as Business;

const SERVICE: CartItem = {
  id: "svc_cut",
  name: "Signature Cut",
  price: 120,
  currency: "TTD",
  itemType: "service",
  requiresBooking: true,
  sourceServiceId: "svc_cut",
  quantity: 1,
};

async function renderCheckout(serviceBookingInfo: ServiceBookingInfo[]) {
  const view = render(
    <CheckoutFlow
      business={BUSINESS}
      cart={[SERVICE]}
      staff={[]}
      serviceBookingInfo={serviceBookingInfo}
      primaryColor="#112233"
      secondaryColor="#445566"
      accentColor="#778899"
      cartTotal={120}
      cartCurrency="TTD"
      promoCode={null}
      shippingZones={[]}
      onBack={vi.fn()}
      onUpdateQuantity={vi.fn()}
      onSubmit={vi.fn(async () => undefined)}
    />,
  );
  await act(async () => {});
  return view;
}

beforeEach(() => {
  apiGet.mockReset();
  apiGet.mockResolvedValue({ data: [], error: null });
});

afterEach(() => {
  cleanup();
  try { window.localStorage.clear(); } catch { /* best-effort */ }
});

describe("M211 merge: a deposit booking when every payment method is off", () => {
  it("CGP-M1 nothingOfferedNotice: orders and deposit bookings cannot be placed; a no-deposit booking is invoiced", () => {
    expect(nothingOfferedNotice(true, false)).toEqual({
      text: "This business is not taking online payment yet. Contact the business to place this order.",
      placeable: false,
    });
    expect(nothingOfferedNotice(true, true).placeable).toBe(false);
    expect(nothingOfferedNotice(false, true)).toEqual({ text: DEPOSIT_TEXT, placeable: false });
    expect(nothingOfferedNotice(false, false)).toEqual({
      text: "No payment is taken now: the business will send you an invoice for this booking.",
      placeable: true,
    });
  });

  it("CGP-M2 every method off with a deposit due: the summary shows the deposit and says it cannot be booked online", async () => {
    await renderCheckout([{ serviceId: "svc_cut", staff: [], depositDue: 3000, currency: "TTD" }]);
    expect(screen.getByText(/Deposit due now/)).toBeInTheDocument();
    expect(screen.getByText(DEPOSIT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/send you an invoice/)).toBeNull();
  });

  it("CGP-M3 every method off with no deposit: no deposit notice", async () => {
    await renderCheckout([{ serviceId: "svc_cut", staff: [], depositDue: 0, currency: "TTD" }]);
    expect(screen.queryByText(DEPOSIT_TEXT)).toBeNull();
  });

  it("CGP-M4 paymentMethodReady: every method off blocks a deposit booking and an order, and lets a no-deposit booking through", () => {
    const off = { pending: false, selectedPayment: null, nothingOffered: true };
    expect(paymentMethodReady({ ...off, hasOrderLines: false, hasDepositDue: true }), "deposit booking, nothing offered").toBe(false);
    expect(paymentMethodReady({ ...off, hasOrderLines: false, hasDepositDue: false }), "no-deposit booking, invoiced").toBe(true);
    expect(paymentMethodReady({ ...off, hasOrderLines: true, hasDepositDue: false }), "order, nothing offered").toBe(false);
    expect(paymentMethodReady({ pending: false, selectedPayment: "cash", nothingOffered: false, hasOrderLines: true, hasDepositDue: true }), "a method chosen").toBe(true);
    expect(paymentMethodReady({ pending: true, selectedPayment: null, nothingOffered: false, hasOrderLines: false, hasDepositDue: false }), "pending").toBe(false);
  });
});
