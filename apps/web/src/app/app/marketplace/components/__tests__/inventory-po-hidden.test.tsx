/**
 * W11-WEB-INVENTORY-REFUSALS, BUG-057 by removal (re-cut v1 plan; purchase orders are V1.5 with procurement):
 * /app/inventory (nav "Inventory") showed a "Purchase Orders" tab and create-PO actions (the tab's "New PO", the
 * Alerts tab's "Create PO") although v1 does not promise procurement. They now render only when
 * useModuleVisible("procurement") is true (lib/module-visibility.ts), a flag-only hook over the build-time flag
 * `procurement` in lib/feature-flags.ts, off in production like every dormant module.
 *
 *   IPH-01  RED-BEFORE  the flag defaults: off in production, on in development, NEXT_PUBLIC_FF_PROCUREMENT overrides
 *   IPH-02  RED-BEFORE  under production flags /app/inventory shows no Purchase Orders tab, no create-PO action, and
 *                       never reads a purchase order
 *   IPH-03  control     with the flag on, the tab and both create-PO actions are there
 *
 * The flag module computes its map once, at load, from NODE_ENV and the NEXT_PUBLIC_FF_* overrides (Next inlines
 * both at build time). As marketing-redirect-gate.test.ts does, the registry is reset and the flag module alone is
 * evaluated under the stubbed environment; the environment is restored before the page is imported, so React and
 * the rest keep the test build.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createElement, type ComponentType } from "react";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const api = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
  getAuthHeaders: () => ({}),
  API_BASE: "http://api.test",
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/lib/download", () => ({ saveAs: vi.fn() }));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_1" }));

import { clickAndSettle, settle } from "@/test/settle";

const BASE = "/marketplace/businesses/biz_1";
const WAREHOUSE = { id: "wh_1", name: "Main", type: "STORAGE", isActive: true };
const PRODUCT = { id: "prod_1", name: "Widget", sku: "W-1", price: 10 };
const STOCK = { id: "stock_1", productId: "prod_1", warehouseId: "wh_1", quantity: 0, reserved: 0, reorderAt: 5, product: PRODUCT, warehouse: WAREHOUSE };
const ALERT = {
  productId: "prod_1", warehouseId: "wh_1", type: "OUT_OF_STOCK", productName: "Widget", warehouseName: "Main",
  quantity: 0, reserved: 0, available: 0, reorderAt: 5,
};
const PO = { id: "po_1", poNumber: "PO-0001", status: "DRAFT", supplierName: "Acme", items: [], totalAmount: 0 };

type FlagEnv = { NODE_ENV: string; NEXT_PUBLIC_FF_PROCUREMENT?: string };

async function loadFlags(env: FlagEnv) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", env.NODE_ENV);
  vi.stubEnv("NEXT_PUBLIC_FF_PROCUREMENT", env.NEXT_PUBLIC_FF_PROCUREMENT);
  const flags = await import("@/lib/feature-flags");
  vi.unstubAllEnvs();
  return flags;
}

async function renderInventoryPage(env: FlagEnv) {
  await loadFlags(env);
  const InventoryPage = (await import("@/app/app/inventory/page")).default as ComponentType;
  render(createElement(InventoryPage));
  await settle();
  await screen.findByText("Inventory");
  await settle();
}

const PRODUCTION: FlagEnv = { NODE_ENV: "production", NEXT_PUBLIC_FF_PROCUREMENT: undefined };
const PRODUCTION_FLAG_ON: FlagEnv = { NODE_ENV: "production", NEXT_PUBLIC_FF_PROCUREMENT: "true" };

function readPurchaseOrders(): boolean {
  return api.apiGet.mock.calls.some(([path]) => String(path).includes("/purchase-orders"));
}

beforeEach(() => {
  api.apiGet.mockReset();
  api.apiPost.mockReset();
  toast.error.mockReset();
  api.apiGet.mockImplementation(async (path: string) => {
    if (path === `${BASE}/warehouses`) return { data: [WAREHOUSE], error: null };
    if (path === `${BASE}/inventory`) return { data: [STOCK], error: null };
    if (path === `${BASE}/inventory/alerts`) return { data: [ALERT], error: null };
    if (path === `${BASE}/purchase-orders`) return { data: [PO], error: null };
    if (path.endsWith("/products")) return { data: [PRODUCT], error: null };
    return { data: null, error: null };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("BUG-057: the procurement flag", () => {
  it("[IPH-01] RED-BEFORE: procurement is off in production, on in development, and NEXT_PUBLIC_FF_PROCUREMENT overrides it", async () => {
    const prod = await loadFlags(PRODUCTION);
    expect((prod.featureFlags as Record<string, boolean>).procurement).toBe(false);
    const dev = await loadFlags({ NODE_ENV: "development" });
    expect((dev.featureFlags as Record<string, boolean>).procurement).toBe(true);
    const on = await loadFlags(PRODUCTION_FLAG_ON);
    expect((on.featureFlags as Record<string, boolean>).procurement).toBe(true);
  });
});

describe("BUG-057: /app/inventory under production flags", () => {
  it("[IPH-02] RED-BEFORE: no Purchase Orders tab, no create-PO action, and no purchase order is read", async () => {
    await renderInventoryPage(PRODUCTION);
    expect(screen.queryByRole("button", { name: /purchase orders/i })).toBeNull();
    expect(screen.queryByText(/purchase orders/i)).toBeNull();

    await clickAndSettle(screen.getByRole("button", { name: /alerts/i }));
    await screen.findByText("Widget");
    expect(screen.queryByRole("button", { name: /create po/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /new po/i })).toBeNull();

    expect(readPurchaseOrders()).toBe(false);
  });
});

describe("BUG-057: /app/inventory with the procurement flag on", () => {
  it("[IPH-03] the Purchase Orders tab and both create-PO actions are there", async () => {
    await renderInventoryPage(PRODUCTION_FLAG_ON);
    await clickAndSettle(screen.getByRole("button", { name: /alerts/i }));
    await screen.findByText("Widget");
    expect(screen.getByRole("button", { name: /create po/i })).toBeInTheDocument();

    await clickAndSettle(screen.getByRole("button", { name: /purchase orders/i }));
    expect(await screen.findByText("PO-0001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /new po/i })).toBeInTheDocument();
    expect(readPurchaseOrders()).toBe(true);
  });
});
