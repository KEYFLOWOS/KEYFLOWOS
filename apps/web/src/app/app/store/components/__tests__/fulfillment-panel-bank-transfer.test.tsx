/**
 * CHECKOUT-GETTING-PAID review repair (CGP correctness CR-1; FU-L-061, RND-D section 3.1, D-18): a store order placed
 * by bank transfer is paid outside a provider, like CASH and MANUAL, and the owner records it with Complete offline.
 *
 * At 9a0f20c5c the server took BANK_TRANSFER as an offline method (completeOfflineOrder, @keyflow/shared
 * OFFLINE_CHECKOUT_METHODS), but the web kept its own list (CASH, MANUAL): a bank-transfer order had no Complete
 * offline action in the panel or the order list, and Operations filed it under "active", not "awaiting payment".
 *
 *   FPB-01  canCompleteOffline holds for an unpaid BANK_TRANSFER storefront order (any case), as for CASH and MANUAL,
 *           and for every offline method the server completes (OFFLINE_CHECKOUT_METHODS, one list)
 *   FPB-02  the panel shows Complete offline for it and posts the site complete-offline route
 *   FPB-03  not for a PAID, cancelled or STANDARD bank-transfer order, nor for a provider method
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { OFFLINE_CHECKOUT_METHODS } from "@keyflow/shared";

const apiPost = vi.fn();
const apiGet = vi.fn();

vi.mock("@/lib/api", () => ({
  apiPost: (...args: unknown[]) => apiPost(...args),
  apiGet: (...args: unknown[]) => apiGet(...args),
}));

import { FulfillmentPanel, canCompleteOffline, type Order } from "../fulfillment-panel";

const BIZ = "biz_fpb";

function orderOf(over: Partial<Order> = {}): Order {
  return {
    id: "ord_fpb_1",
    orderNumber: "ORD-FPB-1",
    status: "PENDING",
    customerName: "Bee Tee",
    customerEmail: "fpb@test.local",
    total: 80,
    currency: "TTD",
    items: [{ id: "it_1", name: "Widget", quantity: 2, unitPrice: 40, total: 80 }],
    type: "STOREFRONT",
    paymentMethod: "BANK_TRANSFER",
    paymentStatus: "UNPAID",
    ...over,
  } as Order;
}

const completeOffline = () => screen.queryByRole("button", { name: /Complete offline/i });

beforeEach(() => {
  apiPost.mockReset();
  apiGet.mockReset();
});
afterEach(() => cleanup());

describe("CHECKOUT-GETTING-PAID CR-1: a bank-transfer store order is completed offline", () => {
  it("FPB-01: canCompleteOffline holds for an unpaid BANK_TRANSFER storefront order and for every offline method the server completes", () => {
    // At 9a0f20c5c: false (the web list was CASH and MANUAL).
    expect(canCompleteOffline(orderOf())).toBe(true);
    expect(canCompleteOffline(orderOf({ paymentMethod: "bank_transfer" }))).toBe(true);
    for (const method of OFFLINE_CHECKOUT_METHODS) {
      expect(canCompleteOffline(orderOf({ paymentMethod: method })), method).toBe(true);
    }
  });

  it("FPB-02: the panel offers Complete offline for it and posts the site complete-offline route", async () => {
    const answered = orderOf({ status: "CONFIRMED", paymentStatus: "PAID" });
    apiPost.mockResolvedValue({ data: answered, error: null });
    const onUpdate = vi.fn();
    render(<FulfillmentPanel order={orderOf()} businessId={BIZ} onUpdate={onUpdate} />);

    fireEvent.click(completeOffline()!);

    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith(answered));
    const [{ path }] = apiPost.mock.calls[0] as [{ path: string }];
    expect(path).toBe(`/site/businesses/${BIZ}/orders/ord_fpb_1/complete-offline`);
  });

  it.each([
    ["a PAID bank-transfer order", { paymentStatus: "PAID" }],
    ["a cancelled bank-transfer order", { status: "cancelled" }],
    ["a STANDARD (marketplace) bank-transfer order", { type: "STANDARD" }],
    ["a provider order (PAYPAL)", { paymentMethod: "PAYPAL" }],
  ])("FPB-03: no Complete offline for %s", (_label, over) => {
    expect(canCompleteOffline(orderOf(over))).toBe(false);
    render(<FulfillmentPanel order={orderOf(over)} businessId={BIZ} onUpdate={vi.fn()} />);
    expect(completeOffline()).toBeNull();
  });
});
