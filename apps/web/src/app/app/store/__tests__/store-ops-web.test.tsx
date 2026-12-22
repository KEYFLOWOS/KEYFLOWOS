/**
 * SWP-STORE-OPS-WEB (journey G; BUG-104, BUG-105): store operations.
 *
 *   SOW-01  BUG-105: the All Orders list prints an order's total in its currency (the business currency the order was
 *           placed in, MarketplaceOrder.currency) with thousands separators, through the app's formatter
 *           (@/lib/currency formatCurrency): "TTD 1,750.00", not "$1750.00"
 *   SOW-02  BUG-105: the order detail sheet prints the item totals and the order total the same way
 *   SOW-03  BUG-105: an order in another currency prints that currency's code, never a "$"
 *   SOW-04  BUG-104: a fulfilment card says which order it is: order number, customer and total
 *   SOW-05  BUG-104: a fulfilment card for an order served without money (no revenue read) still names the order and
 *           the customer, and prints no amount
 *   SOW-06  BUG-104: the Operations tab's Order Fulfillment section, once loaded, shows each card's order number,
 *           customer and total
 *   SOW-07  review repair (security): the Operations cards read the money-scoped order list
 *           (GET /site/businesses/:b/orders, FU-STORE-ORDERS-MONEY-SCOPE), not the unscoped marketplace list, so a
 *           member without revenue read sees each order's number and customer and no amount
 *   SOW-08  review repair (security): a fulfil action's answer (the marketplace route, which carries the money) does
 *           not put an amount on the card of a member the list served without money
 *
 * The packet's other definition-of-done case (?tab=products / ?tab=orders deep links, BUG-108) moved to NAV-A3 with
 * store/page.tsx (the packet's scope note), so it is not pinned here.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const apiGet = vi.fn();
const apiPost = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPost: (...args: unknown[]) => apiPost(...args),
  apiPatch: vi.fn(),
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => BIZ }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("../components/shipping-zones-panel", () => ({ ShippingZonesPanel: () => null }));
vi.mock("../components/delivery-config-panel", () => ({ DeliveryConfigPanel: () => null }));
vi.mock("../components/qualification-config", () => ({ QualificationConfig: () => null }));
vi.mock("../components/hours-editor", () => ({ HoursEditor: () => null }));

import { OrdersPanel } from "../components/orders-panel";
import { FulfillmentPanel, type Order as FulfilmentOrder } from "../components/fulfillment-panel";
import { OperationsMode } from "../components/operations-mode";

const BIZ = "biz_sow";

function order(over: Record<string, unknown> = {}) {
  return {
    id: "ord_sow_1",
    businessId: BIZ,
    orderNumber: "ORD-SOW-1",
    status: "PENDING",
    type: "STANDARD",
    customerName: "Asha Ramdeen",
    customerEmail: "asha@test.local",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    subtotal: 1750,
    total: 1750,
    currency: "TTD",
    paymentStatus: "PENDING",
    paymentMethod: "CARD",
    items: [
      { id: "it_a", productId: "prod_a", name: "Hamper", quantity: 1, unitPrice: 1500, total: 1500, currency: "TTD" },
      { id: "it_b", productId: "prod_b", name: "Card", quantity: 1, unitPrice: 250, total: 250, currency: "TTD" },
    ],
    ...over,
  };
}

/** The same order as a member without revenue read receives it (no money fields). */
function redacted(over: Record<string, unknown> = {}) {
  const { subtotal: _s, total: _t, currency: _c, paymentStatus: _p, paymentMethod: _m, items, ...rest } = order(over);
  return { ...rest, items: items.map(({ id, productId, name, quantity }) => ({ id, productId, name, quantity })) };
}

const page = (rows: unknown[]) => ({ data: { data: rows, total: rows.length, page: 1, pageSize: 50 }, error: null });

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
});

/** Answers the Operations tab's reads: `site` for the money-scoped order list, `marketplace` for the unscoped one. */
function serveOrders(rows: { site: unknown[]; marketplace: unknown[] }) {
  // Some reads on the tab pass an options object, not a path string: only the order lists answer rows.
  apiGet.mockImplementation(async (path: unknown) => {
    if (typeof path !== "string") return { data: null, error: null };
    if (path.startsWith(`/site/businesses/${BIZ}/orders`)) return page(rows.site);
    if (path.startsWith(`/marketplace/businesses/${BIZ}/orders`)) return page(rows.marketplace);
    return { data: null, error: null };
  });
}

function renderOperations() {
  return render(
    <OperationsMode
      businessId={BIZ}
      storeEnabled
      businessHours={{}}
      storefrontConfig={{} as never}
      onConfigChange={vi.fn()}
      onSaveConfig={vi.fn(async () => undefined)}
      onStoreStatusChange={vi.fn(async () => undefined)}
      statusSaving={false}
      statusLocked={false}
      statusUncertain={false}
      configSaving={false}
      onHoursChange={vi.fn()}
      onSaveHours={vi.fn(async () => undefined)}
      hoursSaving={false}
    />,
  );
}
afterEach(() => cleanup());

describe("BUG-105: store order amounts are in the order's currency with separators", () => {
  it("[SOW-01] the All Orders row prints TTD 1,750.00", async () => {
    apiGet.mockResolvedValue(page([order()]));
    render(<OrdersPanel />);

    await screen.findByText("ORD-SOW-1");
    expect(screen.getByText("TTD 1,750.00")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toContain("$");
  });

  it("[SOW-02] the order detail sheet prints item totals and the total in TTD with separators", async () => {
    apiGet.mockResolvedValue(page([order()]));
    render(<OrdersPanel />);

    fireEvent.click(await screen.findByText("ORD-SOW-1"));
    await screen.findByText("Order ORD-SOW-1");
    expect(screen.getByText("TTD 1,500.00")).toBeTruthy();
    expect(screen.getByText("TTD 250.00")).toBeTruthy();
    expect(screen.getAllByText("TTD 1,750.00")).toHaveLength(2);
    expect(document.body.textContent ?? "").not.toContain("$");
  });

  it("[SOW-03] an order in USD prints its own code, not a $ sign", async () => {
    apiGet.mockResolvedValue(
      page([
        order({
          currency: "USD",
          items: [{ id: "it_a", productId: "prod_a", name: "Hamper", quantity: 1, unitPrice: 1750, total: 1750, currency: "USD" }],
        }),
      ]),
    );
    render(<OrdersPanel />);

    await screen.findByText("ORD-SOW-1");
    expect(screen.getByText("USD 1,750.00")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toContain("$");
  });
});

describe("BUG-104: a fulfilment card says which order it is", () => {
  it("[SOW-04] shows the order number, the customer and the total", () => {
    render(<FulfillmentPanel order={order() as unknown as FulfilmentOrder} businessId={BIZ} onUpdate={() => {}} />);

    expect(screen.getByText("ORD-SOW-1")).toBeTruthy();
    expect(screen.getByText("Asha Ramdeen")).toBeTruthy();
    expect(screen.getByText("TTD 1,750.00")).toBeTruthy();
  });

  it("[SOW-05] an order served without money: number and customer, no amount", () => {
    render(<FulfillmentPanel order={redacted() as unknown as FulfilmentOrder} businessId={BIZ} onUpdate={() => {}} />);

    expect(screen.getByText("ORD-SOW-1")).toBeTruthy();
    expect(screen.getByText("Asha Ramdeen")).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/TTD\s*\d/);
    expect(text).not.toContain("$");
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("NaN");
  });

  it("[SOW-06] the Operations tab's loaded fulfilment cards name each order", async () => {
    const rows = [order(), order({ id: "ord_sow_2", orderNumber: "ORD-SOW-2", customerName: "Ravi Mohan", total: 12500.5 })];
    serveOrders({ site: rows, marketplace: rows });
    renderOperations();

    fireEvent.click(screen.getByRole("button", { name: /Load Orders/i }));
    await screen.findByText("ORD-SOW-2");
    expect(screen.getByText("ORD-SOW-1")).toBeTruthy();
    expect(screen.getByText("Asha Ramdeen")).toBeTruthy();
    expect(screen.getByText("Ravi Mohan")).toBeTruthy();
    expect(screen.getByText("TTD 1,750.00")).toBeTruthy();
    expect(screen.getByText("TTD 12,500.50")).toBeTruthy();
  });

  it("[SOW-07] a member without revenue read: the cards come from the money-scoped list and print no amount", async () => {
    // The unscoped marketplace list still carries the money; the scoped list withholds it from this member.
    serveOrders({ site: [redacted()], marketplace: [order()] });
    renderOperations();

    fireEvent.click(screen.getByRole("button", { name: /Load Orders/i }));
    await screen.findByText("ORD-SOW-1");
    expect(screen.getByText("Asha Ramdeen")).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/TTD\s*\d/);
    expect(text).not.toContain("1,750");
    expect(apiGet.mock.calls.some(([p]) => typeof p === "string" && p.startsWith(`/site/businesses/${BIZ}/orders`))).toBe(true);
  });

  it("[SOW-08] a fulfil action answered with the money does not put an amount on a money-withheld card", async () => {
    serveOrders({ site: [redacted()], marketplace: [order()] });
    apiPost.mockResolvedValue({ data: order({ status: "CONFIRMED" }), error: null });
    renderOperations();

    fireEvent.click(screen.getByRole("button", { name: /Load Orders/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Confirm Order/i }));
    await screen.findByRole("button", { name: /Mark Processing/i });
    expect(screen.getByText("ORD-SOW-1")).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/TTD\s*\d/);
    expect(text).not.toContain("1,750");
  });

  it("[SOW-09] FU-SOW-CARD-TOTAL-AFTER-FULFIL: a revenue reader's order card keeps its total after a fulfil action", async () => {
    const priced = order();
    serveOrders({ site: [priced], marketplace: [priced] });
    apiPost.mockResolvedValue({ data: order({ status: "CONFIRMED" }), error: null });
    renderOperations();

    fireEvent.click(screen.getByRole("button", { name: /Load Orders/i }));
    await screen.findByText("TTD 1,750.00");
    fireEvent.click(screen.getByRole("button", { name: /Confirm Order/i }));
    await screen.findByRole("button", { name: /Mark Processing/i });
    expect(screen.getByText("ORD-SOW-1")).toBeTruthy();
    expect(screen.getByText("TTD 1,750.00")).toBeTruthy();
  });

  it("[SOW-10] FU-SOW-FULFILLMENT-TAB-UNUSED: legacy unused fulfillment-tab.tsx is removed", () => {
    const deadTab = path.resolve(__dirname, "../components/fulfillment-tab.tsx");
    expect(fs.existsSync(deadTab)).toBe(false);
  });
});
