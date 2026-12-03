/**
 * PUBLIC-BOOKING-SERVICE-INFO (FU-L-063, RND-D section 3.4; journey F4): the checkout tells the customer the deposit
 * due now before Place Order, as the server computed it.
 *
 * At the base nothing in the checkout named a deposit: the amount reached the customer only after the booking was
 * placed. The checkout now reads `depositDue` (minor units, from the public storefront read's serviceBookingInfo)
 * for each service in the cart and prints "Deposit due now" beside the total. It computes no deposit of its own.
 *
 *   PBSI-C1  the first step already shows "Deposit due now" and "TTD 30.00"
 *   PBSI-C2  no deposit line when the server gives no deposit, or gives no info at all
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

import { CheckoutFlow } from "../checkout-flow";
import type { Business, CartItem, ServiceBookingInfo } from "../types";

const BUSINESS: Business = {
  id: "biz_pbsi_cf",
  name: "Sample Studio",
  slug: "sample-studio",
  timezone: "America/Port_of_Spain",
  currency: "TTD",
  businessHours: { tue: { open: "09:00", close: "17:00", closed: false } },
};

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

/** Renders the checkout and lets its mount-time reads settle. */
async function renderCheckout(serviceBookingInfo?: ServiceBookingInfo[]) {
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

describe("PUBLIC-BOOKING-SERVICE-INFO: the checkout shows the deposit due before Place Order", () => {
  it("PBSI-C1 the first step shows 'Deposit due now' and TTD 30.00 from the server's depositDue", async () => {
    await renderCheckout([{ serviceId: "svc_cut", staff: [], depositDue: 3000, currency: "TTD" }]);
    expect(screen.queryByRole("button", { name: /Place Order/i }), "still before Place Order").toBeNull();
    expect(screen.getByText(/Deposit due now/)).toBeInTheDocument();
    expect(screen.getByText(/TTD 30\.00/)).toBeInTheDocument();
  });

  it("PBSI-C2 no deposit line for a zero deposit, or without the server's info", async () => {
    await renderCheckout([{ serviceId: "svc_cut", staff: [], depositDue: 0, currency: "TTD" }]);
    expect(screen.queryByText(/Deposit/)).toBeNull();
    cleanup();
    await renderCheckout(undefined);
    expect(screen.queryByText(/Deposit/)).toBeNull();
  });
});
