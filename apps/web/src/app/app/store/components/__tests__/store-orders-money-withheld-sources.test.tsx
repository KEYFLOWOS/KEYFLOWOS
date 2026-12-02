/**
 * FU-STORE-ORDERS-MONEY-SCOPE, web half, review round 2 (SOM-1, SOM-2; owner rulings D-100, D-234).
 *
 * GET marketplace/businesses/:b/orders applies no revenue scope today and serves every order with its
 * money; GET site/businesses/:b/orders withholds it from a member without revenue read. The data door
 * (@/lib/api) is stubbed so that the two routes answer exactly that way.
 *
 *   SOMR-01  Overview's recent orders read the site route, so a withheld member sees no amount there
 *   SOMR-02  a revenue reader still sees each recent order's total on Overview
 *   SOMR-03  Profit does not ask for the margin report (landed cost) once the orders come back withheld
 *   SOMR-04  Profit still asks for the margin report for a revenue reader
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const apiPost = vi.fn();
const apiGet = vi.fn();
const apiPatch = vi.fn();

vi.mock("@/lib/api", () => ({
  apiPost: (...args: unknown[]) => apiPost(...args),
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPatch: (...args: unknown[]) => apiPatch(...args),
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => BIZ }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));
vi.mock("../ai-layout-suggestions", () => ({ AiLayoutSuggestions: () => null }));

import { ProfitPanel } from "../profit-panel";
import { OverviewMode } from "../overview-mode";
import type { StorefrontConfig } from "@/lib/client";

const BIZ = "biz_somr";
const WITHHELD = /revenue read access/i;

function redactedOrder(n: number) {
  return {
    id: `ord_somr_${n}`,
    businessId: BIZ,
    orderNumber: `ORD-SOMR-${n}`,
    status: "PENDING",
    type: "STOREFRONT",
    customerName: `Customer ${n}`,
    customerEmail: `somr${n}@test.local`,
    metadata: {},
    createdAt: `2026-11-1${n}T10:00:00.000Z`,
    updatedAt: `2026-11-1${n}T10:00:00.000Z`,
    items: [{ id: `it_${n}`, orderId: `ord_somr_${n}`, productId: "prod_coffee", name: "Coffee", sku: null, quantity: 2 }],
  };
}

function fullOrder(n: number) {
  const base = redactedOrder(n);
  return {
    ...base,
    subtotal: 240,
    shippingFee: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 240,
    currency: "TTD",
    paymentStatus: "PAID",
    paymentMethod: "STRIPE",
    items: [{ ...base.items[0], unitPrice: 120, total: 240, currency: "TTD" }],
  };
}

function page(rows: unknown[]) {
  return { data: { data: rows, total: rows.length, page: 1, pageSize: 100, totalPages: 1 }, error: null };
}

/**
 * The two order routes as the server answers them today: the marketplace route always serves the
 * money; the site route serves `siteRows` (redacted for a member without revenue read).
 */
function routes(siteRows: unknown[]) {
  apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith("/marketplace/") && path.includes("/orders")) return page([fullOrder(1)]);
    if (path.startsWith("/site/") && path.includes("/orders")) return page(siteRows);
    if (path.includes("/insights/margins")) {
      return { data: { totalProducts: 1, productsWithCostData: 1, products: [{ productId: "prod_coffee", landedCost: 30 }] }, error: null };
    }
    return { data: null, error: null };
  });
}

function renderOverview() {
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
}

function marginRequests() {
  return apiGet.mock.calls.filter(([path]) => String(path).includes("/insights/margins"));
}

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
  apiPatch.mockReset();
});
afterEach(() => cleanup());

describe("Store order money: the source each screen reads (FU-STORE-ORDERS-MONEY-SCOPE round 2)", () => {
  it("[SOMR-01] Overview's recent orders show a withheld member no amount", async () => {
    routes([redactedOrder(1)]);
    renderOverview();
    fireEvent.click(screen.getByRole("button", { name: /Load Recent Orders/i }));
    await screen.findByText(/#ORD-SOMR-1/);

    expect(document.body.textContent ?? "").not.toContain("240.00");
    expect(apiGet).toHaveBeenCalledWith(`/site/businesses/${BIZ}/orders?pageSize=5`);
  });

  it("[SOMR-02] a revenue reader still sees each recent order's total on Overview", async () => {
    routes([fullOrder(1)]);
    renderOverview();
    fireEvent.click(screen.getByRole("button", { name: /Load Recent Orders/i }));
    await screen.findByText(/#ORD-SOMR-1/);

    expect(document.body.textContent ?? "").toContain("240.00");
  });

  it("[SOMR-03] Profit does not request the margin report once the orders come back withheld", async () => {
    routes([redactedOrder(1), redactedOrder(2)]);
    render(<ProfitPanel />);

    await waitFor(() => expect(screen.getAllByText(WITHHELD).length).toBeGreaterThan(0));
    expect(marginRequests()).toHaveLength(0);
  });

  it("[SOMR-04] Profit still requests the margin report for a revenue reader", async () => {
    routes([fullOrder(1)]);
    render(<ProfitPanel />);

    await screen.findByText("Gross Profit");
    expect(marginRequests()).toHaveLength(1);
  });
});
