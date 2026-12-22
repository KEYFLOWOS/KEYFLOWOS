/**
 * FU-STORE-ORDERS-MONEY-SCOPE, web half (owner rulings D-100, D-234): the store order screens for a
 * member without revenue read.
 *
 * GET site/businesses/:b/orders, GET .../orders/:id and PATCH .../orders/:id/status now answer such a
 * member with order rows that carry no money (apps/server/src/modules/site/store-order.service.ts,
 * FULFILMENT_ORDER_SELECT and redactOrderForFulfilment): `subtotal`, `shippingFee`, `taxAmount`,
 * `dutyAmount`, `discountAmount`, `total`, `currency`, `paymentStatus`, `paymentMethod`, `paymentRef`,
 * `promoCodeId` and `billingAddress` are ABSENT (not null, not zero), and each item keeps only
 * id, orderId, productId, name, sku and quantity (no `unitPrice`, `total`, `currency`). The list's
 * count and pagination are kept. The screens called `order.total.toFixed(2)` / `item.total.toFixed(2)`
 * on those rows and threw.
 *
 * Required here, with the data door (@/lib/api) stubbed with exactly those bodies:
 *
 *   SOMW-01  Orders list + order detail: render, print no amount (no "$", no NaN, no "undefined"),
 *            keep what fulfilment needs (order number, customer, items and quantities) and say the
 *            amounts are withheld; no payment line
 *   SOMW-02  a status change answered with a redacted order (PATCH for that member) renders
 *   SOMW-03  a revenue reader still sees the order total and item totals, and no withheld note
 *   SOMW-04  Customers: renders the customers grouped from the redacted orders, with no spend,
 *            no average order value, no spend ranking (no "Top Customers by Spend", no
 *            "Top Spenders" sort) and the withheld note; the expanded order history prints no amount
 *   SOMW-05  a revenue reader still sees the average order value and each customer's spend
 *   SOMW-06  Profit: a withheld state, no revenue / cost / profit / margin figure (no sum is built
 *            from the withheld parts)
 *   SOMW-07  a revenue reader still sees the Profit tiles
 *   SOMW-08  Overview's recent orders and the fulfilment panel's refund form take a redacted order
 *            without printing NaN or "undefined" (both read the marketplace route today, which still
 *            serves the whole row; they must not throw on the redacted shape either)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const apiPost = vi.fn();
const apiGet = vi.fn();
const apiPatch = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();

vi.mock("@/lib/api", () => ({
  apiPost: (...args: unknown[]) => apiPost(...args),
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPatch: (...args: unknown[]) => apiPatch(...args),
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => BIZ }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: (...a: unknown[]) => toastError(...a),
    success: (...a: unknown[]) => toastSuccess(...a),
  }),
}));
vi.mock("../ai-layout-suggestions", () => ({ AiLayoutSuggestions: () => null }));

import { OrdersPanel } from "../orders-panel";
import { CustomersPanel } from "../customers-panel";
import { ProfitPanel } from "../profit-panel";
import { OverviewMode } from "../overview-mode";
import { FulfillmentPanel, type Order as FulfilmentOrder } from "../fulfillment-panel";
import type { StorefrontConfig } from "@/lib/client";

const BIZ = "biz_somw";
const WITHHELD = /revenue read access/i;

/** An order row as GET site/.../orders serves it to a member without revenue read. */
function redactedOrder(n: number, over: Record<string, unknown> = {}) {
  return {
    id: `ord_somw_${n}`,
    businessId: BIZ,
    orderNumber: `ORD-SOMW-${n}`,
    status: "PENDING",
    type: "STOREFRONT",
    customerName: `Customer ${n}`,
    customerEmail: `somw${n}@test.local`,
    customerPhone: null,
    customerCountry: "TT",
    shippingAddress: { city: "POS" },
    notes: null,
    metadata: { storefrontSlug: "shop" },
    createdAt: `2026-11-1${n}T10:00:00.000Z`,
    updatedAt: `2026-11-1${n}T10:00:00.000Z`,
    items: [
      { id: `it_${n}_a`, orderId: `ord_somw_${n}`, productId: "prod_coffee", name: "Coffee", sku: "COF-1", quantity: 2 },
      { id: `it_${n}_b`, orderId: `ord_somw_${n}`, productId: "prod_mug", name: "Mug", sku: null, quantity: 1 },
    ],
    ...over,
  };
}

/** The same order as a revenue reader receives it. */
function fullOrder(n: number, over: Record<string, unknown> = {}) {
  const base = redactedOrder(n);
  return {
    ...base,
    subtotal: 200,
    shippingFee: 20,
    taxAmount: 25,
    dutyAmount: 0,
    discountAmount: 5,
    total: 240,
    currency: "TTD",
    paymentStatus: "PAID",
    paymentMethod: "STRIPE",
    paymentRef: "pi_x",
    items: [
      { ...base.items[0], unitPrice: 75, total: 150, currency: "TTD" },
      { ...base.items[1], unitPrice: 50, total: 50, currency: "TTD" },
    ],
    ...over,
  };
}

function page(rows: unknown[]) {
  return { data: { data: rows, total: rows.length, page: 1, pageSize: 100, totalPages: 1 }, error: null };
}

/** The money and blank markers a withheld screen must never print. */
function expectNoMoneyPrinted() {
  const text = document.body.textContent ?? "";
  expect(text).not.toMatch(/\$/);
  expect(text).not.toContain("NaN");
  expect(text).not.toContain("undefined");
  expect(text).not.toMatch(/TTD\s*\d/);
}

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
  apiPatch.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
});
afterEach(() => cleanup());

describe("Store orders: money withheld below revenue read (FU-STORE-ORDERS-MONEY-SCOPE)", () => {
  it("[SOMW-01] the order list and the order detail render with no amount and say the amounts are withheld", async () => {
    apiGet.mockResolvedValue(page([redactedOrder(1), redactedOrder(2, { status: "SHIPPED" })]));
    render(<OrdersPanel />);

    await screen.findByText("ORD-SOMW-1");
    expect(screen.getByText("ORD-SOMW-2")).toBeTruthy();
    expect(screen.getAllByText("2 items").length).toBe(2);
    expectNoMoneyPrinted();

    fireEvent.click(screen.getByText("ORD-SOMW-1"));
    await screen.findByText("Order ORD-SOMW-1");
    expect(screen.getAllByText("Coffee").length).toBeGreaterThan(0);
    expect(screen.getByText("× 2")).toBeTruthy();
    expect(screen.getByText("× 1")).toBeTruthy();
    expect(screen.getAllByText(WITHHELD).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Payment:/)).toBeNull();
    expectNoMoneyPrinted();
  });

  it("[SOMW-02] a status change answered with a redacted order renders", async () => {
    apiGet.mockResolvedValue(page([redactedOrder(1)]));
    apiPatch.mockResolvedValue({ data: redactedOrder(1, { status: "CONFIRMED", updatedAt: "2026-11-11T11:00:00.000Z" }), error: null });
    render(<OrdersPanel />);

    fireEvent.click(await screen.findByText("ORD-SOMW-1"));
    fireEvent.click(await screen.findByRole("button", { name: /Mark as Confirmed/i }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Order ORD-SOMW-1 is now confirmed"));
    expect(apiPatch).toHaveBeenCalledWith(`/site/businesses/${BIZ}/orders/ord_somw_1/status`, { status: "CONFIRMED" });
    expect(screen.getAllByText(WITHHELD).length).toBeGreaterThan(0);
    expectNoMoneyPrinted();
  });

  it("[SOMW-03] a revenue reader still sees the order total and the item totals", async () => {
    apiGet.mockResolvedValue(page([fullOrder(1)]));
    render(<OrdersPanel />);

    // SWP-STORE-OPS-WEB (BUG-105): amounts print in the order's currency through @/lib/currency formatCurrency.
    await screen.findByText("ORD-SOMW-1");
    expect(screen.getByText("TTD 240.00")).toBeTruthy();

    fireEvent.click(screen.getByText("ORD-SOMW-1"));
    await screen.findByText("Order ORD-SOMW-1");
    expect(screen.getByText("TTD 150.00")).toBeTruthy();
    expect(screen.getByText("TTD 50.00")).toBeTruthy();
    expect(screen.getAllByText("TTD 240.00").length).toBe(2);
    expect(screen.getByText(/^Payment:/)).toBeTruthy();
    expect(screen.queryByText(WITHHELD)).toBeNull();
  });

  it("[SOMW-04] Customers renders with no spend, no average order value and no spend ranking", async () => {
    apiGet.mockResolvedValue(
      page([
        redactedOrder(1, { customerEmail: "repeat@test.local", customerName: "Repeat Buyer" }),
        redactedOrder(2, { customerEmail: "repeat@test.local", customerName: "Repeat Buyer" }),
        redactedOrder(3, { customerEmail: "once@test.local", customerName: "Once Buyer" }),
      ]),
    );
    render(<CustomersPanel />);

    await screen.findByText("repeat@test.local");
    expect(screen.getByText("once@test.local")).toBeTruthy();
    expect(screen.getByText("2 orders")).toBeTruthy();
    expect(screen.queryByText("Avg Order Value")).toBeNull();
    expect(screen.queryByText("AOV Trend")).toBeNull();
    expect(screen.queryByText("Top Customers by Spend")).toBeNull();
    expect(screen.queryByRole("button", { name: "Top Spenders" })).toBeNull();
    expect(screen.getAllByText(WITHHELD).length).toBeGreaterThan(0);
    expectNoMoneyPrinted();

    fireEvent.click(screen.getByText("once@test.local"));
    await screen.findByText("ORD-SOMW-3");
    expect(screen.getByText("Coffee, Mug")).toBeTruthy();
    expectNoMoneyPrinted();
  });

  it("[SOMW-05] a revenue reader still sees the average order value and each customer's spend", async () => {
    apiGet.mockResolvedValue(page([fullOrder(1, { customerEmail: "a@test.local" }), fullOrder(2, { customerEmail: "b@test.local", total: 100 })]));
    render(<CustomersPanel />);

    await screen.findByText("a@test.local");
    expect(screen.getByText("Avg Order Value")).toBeTruthy();
    expect(screen.getByText("$170.00")).toBeTruthy();
    expect(screen.getByText("Top Customers by Spend")).toBeTruthy();
    expect(screen.getAllByText("$240.00").length).toBeGreaterThan(0);
    expect(screen.queryByText(WITHHELD)).toBeNull();
    // FU-L-070: orders in one month must show honest empty-trend note, never fabricated $185/$210/$245 bars
    expect(screen.getByText(/Monthly AOV trend appears once orders span 2 or more months/)).toBeTruthy();
    expect(document.querySelector('[title="$185.00"]')).toBeNull();
    expect(document.querySelector('[title="$245.00"]')).toBeNull();
  });

  it("[FU-L-070] CustomersPanel renders real monthly AOV trend bars when priced orders span 2+ months", async () => {
    apiGet.mockResolvedValue(
      page([
        fullOrder(1, { customerEmail: "oct@test.local", total: 120, createdAt: "2026-10-12T12:00:00.000Z" }),
        fullOrder(2, { customerEmail: "nov@test.local", total: 360, createdAt: "2026-11-15T12:00:00.000Z" }),
      ]),
    );
    render(<CustomersPanel />);

    await screen.findByText("oct@test.local");
    expect(screen.getByText("AOV Trend")).toBeTruthy();
    expect(document.querySelector('[title="Oct 26: $120.00"]')).toBeTruthy();
    expect(document.querySelector('[title="Nov 26: $360.00"]')).toBeTruthy();
    expect(document.querySelector('[title="$185.00"]')).toBeNull();
  });

  it("[SOMW-06] Profit shows a withheld state and no figure built from the withheld parts", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/insights/margins")) {
        return {
          data: { totalProducts: 2, productsWithCostData: 2, products: [{ productId: "prod_coffee", landedCost: 30 }, { productId: "prod_mug", landedCost: 10 }] },
          error: null,
        };
      }
      return page([redactedOrder(1), redactedOrder(2)]);
    });
    render(<ProfitPanel />);

    await waitFor(() => expect(screen.getAllByText(WITHHELD).length).toBeGreaterThan(0));
    expect(screen.queryByText("Gross Profit")).toBeNull();
    expect(screen.queryByText("Cost of Goods")).toBeNull();
    expect(screen.queryByText("Gross Margin")).toBeNull();
    expect(screen.queryByText("Net Revenue")).toBeNull();
    expectNoMoneyPrinted();
    expect(document.body.textContent ?? "").not.toMatch(/\d%/);
  });

  it("[SOMW-07] a revenue reader still sees the Profit tiles", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/insights/margins")) {
        return { data: { totalProducts: 2, productsWithCostData: 2, products: [{ productId: "prod_coffee", landedCost: 30 }] }, error: null };
      }
      return page([fullOrder(1)]);
    });
    render(<ProfitPanel />);

    await screen.findByText("Gross Profit");
    expect(screen.getByText("Cost of Goods")).toBeTruthy();
    expect(screen.queryByText(WITHHELD)).toBeNull();
  });

  it("[SOMW-08] Overview's recent orders and the fulfilment refund form take a redacted order", async () => {
    apiGet.mockImplementation(async (path: string) =>
      path.includes("/orders?pageSize=5") ? page([redactedOrder(1)]) : { data: null, error: null },
    );
    render(
      <OverviewMode
        businessId={BIZ}
        storeEnabled
        publicUrl=""
        businessData={null}
        commerceProducts={[]}
        services={[]}
        storefrontConfig={{} as StorefrontConfig}
        analytics={{ period: { days: 30, since: "2026-10-23T00:00:00.000Z" }, bookings: { total: 1, inPeriod: 1, last7Days: 1 }, catalog: { products: 1, services: 0 }, storefrontEvents: {} }}
        businessHours={{}}
        onModeChange={() => {}}
        activeDeliveryMethodsCount={0}
        storeGraph={null}
        readiness={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Load Recent Orders/i }));
    await screen.findByText(/#ORD-SOMW-1/);
    expect(document.body.textContent ?? "").not.toContain("NaN");
    expect(document.body.textContent ?? "").not.toContain("undefined");
    cleanup();

    render(
      <FulfillmentPanel
        order={redactedOrder(1, { status: "DELIVERED" }) as unknown as FulfilmentOrder}
        businessId={BIZ}
        onUpdate={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Refund/i }));
    const amount = (await screen.findByRole("spinbutton")) as HTMLInputElement;
    expect(screen.getByText(/^Refund Amount/).textContent?.trim()).toBe("Refund Amount");
    expect(amount.value).toBe("");
    expect(amount.getAttribute("max")).toBeNull();
    expect(document.body.textContent ?? "").not.toContain("undefined");
    expect(document.body.textContent ?? "").not.toContain("NaN");
  });
});
