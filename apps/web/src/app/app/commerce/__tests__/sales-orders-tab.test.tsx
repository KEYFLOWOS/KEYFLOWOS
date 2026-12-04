/**
 * SALES-ORDERS-TAB (journeys G7 and L5; owner rulings D-150 hubs, D-155 quicksale): Sales > Orders.
 *
 * Journey G ("the order shows in Sales > Orders") and journey L ("the sale appears in Sales > Orders") name an Orders
 * tab on Sales (/app/commerce) that no packet had built: the page's tabs were Snapshot, Quotes, Collections and
 * Recurring, and store orders were only on Your page (/app/store).
 *
 * THE RULE: for a business that sells products, or both (useBusinessSettings().sells, once the settings are read),
 * Sales has an Orders tab that mounts the store's orders panel (store/components/orders-panel.tsx). The panel reads
 * the money-scoped order list (GET /site/businesses/:b/orders, FU-STORE-ORDERS-MONEY-SCOPE; D-100, D-234), never the
 * unscoped marketplace list, so a member without revenue read sees each order and no amount. Each row names the
 * order's number, customer, items and fulfilment status, and its total in the order's currency through the app's
 * formatter. A quick counter sale (type QUICK_SALE) is a row of the same list. A services-only business has no Orders
 * tab, and neither does a business whose settings are not read yet (the nav's rule, FU-NAV-A1-CODEX-224: nothing a
 * business may not have is shown on a guess).
 *
 *   SOT-01  RED-BEFORE  a products business has an Orders tab on Sales, after Quotes
 *   SOT-02  RED-BEFORE  the Orders tab lists a store order: number, customer, items, status and "TTD 1,750.00"
 *   SOT-03  RED-BEFORE  a quick sale is a row of the same list
 *   SOT-04  RED-BEFORE  a business that sells both has the Orders tab too
 *   SOT-05  control     a services-only business has no Orders tab; ?tab=orders shows the Snapshot and reads no orders
 *   SOT-06  control     while the settings are loading, or failed, there is no Orders tab and no order is read
 *   SOT-07  RED-BEFORE  /app/commerce?tab=orders opens the Orders tab for a products business; a tab click writes it
 *   SOT-08  RED-BEFORE  a member without revenue read sees the order's number, customer and items and no amount
 *   SOT-09  RED-BEFORE  the orders are read from the money-scoped list only; the marketplace list is never asked
 *   SOT-10  RED-BEFORE  ?tab=orders arriving before the settings are read opens Orders once they say products
 *
 * The page's other children are stubbed to markers, as commerce-no-pipeline-tab.test.tsx does; the orders panel is
 * the real one, over a mocked api client.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

const BIZ = "biz_v1sot";

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/use-return-navigation", () => ({ useReturnNavigation: () => ({ getReturnLabel: () => "Back", navigateBack: vi.fn() }) }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: () => {} }) }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEvent: () => {}, useModuleEmit: () => vi.fn() }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
vi.mock("@/components/guide/keyflow-unified-shell", () => ({
  KeyflowUnifiedShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ tabs, activeTab, onTabChange, children }: {
    tabs: Array<{ key: string; label: string }>; activeTab: string; onTabChange: (k: string) => void; children: React.ReactNode;
  }) => (
    <div data-testid="shell" data-active-tab={activeTab}>
      <div role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" type="button" onClick={() => onTabChange(t.key)}>{t.label}</button>
        ))}
      </div>
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/skeleton", () => ({ ListPageSkeleton: () => <div>loading</div> }));
vi.mock("@/components/ui/workspace-error", () => ({ WorkspaceError: () => <div>error</div> }));
vi.mock("@/components/ui/mobile-action-sheet", () => ({ MobileActionSheet: () => null }));
vi.mock("@/components/layout/flow-quick-launcher", () => ({ FlowQuickLauncher: () => null }));

vi.mock("../hooks/use-commerce-shell", () => ({
  useCommerceShell: () => ({
    businessId: BIZ, businessCurrency: "TTD", workspaceLoading: false, workspaceError: null,
    products: [], setProducts: vi.fn(), invoices: [], setInvoices: vi.fn(),
    quotes: [], setQuotes: vi.fn(), contacts: [], loading: false, error: null,
  }),
}));
vi.mock("../hooks/use-billing-workspace", () => ({
  useBillingWorkspace: () => ({
    pendingPrefill: null, prefillForContact: vi.fn(), clearPrefill: vi.fn(),
    triggerNewQuote: 0, triggerNewInvoice: 0, triggerNewSchedule: 0,
    setTriggerNewQuote: vi.fn(), setTriggerNewInvoice: vi.fn(), setTriggerNewSchedule: vi.fn(),
  }),
}));
vi.mock("../quotes/quotes-panel", () => ({ default: () => <div data-testid="tab-quotes" /> }));
vi.mock("../payments/payments-tab", () => ({ default: () => <div data-testid="tab-collections" /> }));
vi.mock("../../finance/components/revenue-composer", () => ({ RevenueComposer: () => null }));
vi.mock("../recurring/recurring-panel", () => ({ default: () => <div data-testid="tab-recurring" /> }));
vi.mock("../components/commerce-overview-tab", () => ({ CommerceOverviewTab: () => <div data-testid="tab-snapshot" /> }));
vi.mock("../components/tab-frame", () => ({
  TabFrame: ({ loading, children }: { loading?: boolean; children: React.ReactNode }) =>
    loading ? <div data-testid="tab-loading" /> : <>{children}</>,
}));
vi.mock("../components/commerce-kpi-strip", () => ({ CommerceKpiStrip: () => null }));
vi.mock("../components/revenue-record-drawer", () => ({ RevenueRecordDrawer: () => null }));
vi.mock("../components/commerce-banners", () => ({ CommerceBanners: () => null }));
vi.mock("../components/commerce-header-right", () => ({ CommerceHeaderRight: () => null }));
vi.mock("../components/revenue-action-menu", () => ({ RevenueActionMenu: () => null }));
vi.mock("../components/standalone-payment-recorder", () => ({ StandalonePaymentRecorder: () => null }));

// What the business sells, as the one reader of the business settings answers it (BIZ-SETTINGS-WEB).
const settings = vi.hoisted(() => ({ status: "ready" as "idle" | "loading" | "ready" | "failed", sells: "products" as "services" | "products" | "both" }));
vi.mock("@/lib/business-settings", () => ({
  useBusinessSettings: () => ({
    businessId: "biz_v1sot", status: settings.status, error: null,
    // Until the settings are ready the hook holds the default, "both" (business-settings.ts).
    sells: settings.status === "ready" ? settings.sells : "both",
    advancedCrm: false, depth: {}, reload: vi.fn(),
  }),
}));

// The orders panel is the real one; its api client is mocked.
const apiGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_v1sot" }));

import CommercePage from "../page";

function order(over: Record<string, unknown> = {}) {
  return {
    id: "ord_v1sot_1",
    businessId: BIZ,
    orderNumber: "MKT-V1SOT-0001",
    status: "CONFIRMED",
    type: "STOREFRONT",
    customerName: "Keisha Ramdeen",
    customerEmail: "keisha@test.local",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    subtotal: 1750,
    total: 1750,
    currency: "TTD",
    paymentStatus: "PENDING",
    paymentMethod: "CASH",
    items: [
      { id: "it_a", productId: "prod_a", name: "Benne balls", quantity: 2, unitPrice: 750, total: 1500, currency: "TTD" },
      { id: "it_b", productId: "prod_b", name: "Kurma pack", quantity: 1, unitPrice: 250, total: 250, currency: "TTD" },
    ],
    ...over,
  };
}
const quickSale = () =>
  order({
    id: "ord_v1sot_qs",
    orderNumber: "QS-V1SOT-0002",
    type: "QUICK_SALE",
    status: "DELIVERED",
    customerName: "Walk-in customer",
    customerEmail: null,
    createdAt: "2026-11-21T10:00:00.000Z",
    updatedAt: "2026-11-21T10:00:00.000Z",
    subtotal: 22,
    total: 22,
    paymentStatus: "PAID",
    items: [{ id: "it_q", productId: "prod_q", name: "Tamarind ball", quantity: 1, unitPrice: 22, total: 22, currency: "TTD" }],
  });
/** The same order as a member without revenue read receives it (FU-STORE-ORDERS-MONEY-SCOPE): no money fields. */
function redacted() {
  const { subtotal: _s, total: _t, currency: _c, paymentStatus: _p, paymentMethod: _m, items, ...rest } = order();
  return { ...rest, items: items.map(({ id, productId, name, quantity }) => ({ id, productId, name, quantity })) };
}

const SITE_ORDERS = `/site/businesses/${BIZ}/orders`;
function serve(rows: unknown[]) {
  apiGet.mockImplementation(async (path: unknown) => {
    if (typeof path === "string" && path.startsWith(SITE_ORDERS)) {
      return { data: { data: rows, total: rows.length, page: 1, pageSize: 100, totalPages: 1 }, error: null };
    }
    return { data: null, error: null };
  });
}
const pathsRead = () => apiGet.mock.calls.map((c) => String(c[0]));

const activeTab = () => screen.getByTestId("shell").getAttribute("data-active-tab");
const tabNames = () => screen.getAllByRole("tab").map((t) => t.textContent);
const shown = () => ["snapshot", "quotes", "collections", "recurring"].filter((t) => screen.queryByTestId(`tab-${t}`));
/** The list row of an order: the button that holds its number. */
const rowOf = async (orderNumber: string) => (await screen.findByText(orderNumber)).closest("button") as HTMLElement;

function openAt(path: string) {
  window.history.replaceState({}, "", path);
  return render(<CommercePage />);
}
function openOrders() {
  openAt("/app/commerce");
  fireEvent.click(screen.getByRole("tab", { name: "Orders" }));
}

beforeEach(() => {
  window.history.replaceState({}, "", "/app/commerce");
  nav.router.replace.mockClear();
  nav.router.push.mockClear();
  apiGet.mockReset();
  serve([order()]);
  settings.status = "ready";
  settings.sells = "products";
});
afterEach(cleanup);

describe("SALES-ORDERS-TAB: Sales > Orders for a business that sells products", () => {
  it("SOT-01 RED-BEFORE: a products business has an Orders tab on Sales, after Quotes", () => {
    openAt("/app/commerce");
    expect(tabNames()).toEqual(["Snapshot", "Quotes", "Orders", "Collections", "Recurring"]);
    // The page still opens on the Snapshot.
    expect(activeTab()).toBe("snapshot");
    expect(shown()).toEqual(["snapshot"]);
  });

  it("SOT-02 RED-BEFORE: the Orders tab lists a store order with its number, customer, items, status and total in TTD", async () => {
    openOrders();
    expect(activeTab()).toBe("orders");
    expect(shown()).toEqual([]);

    const row = await rowOf("MKT-V1SOT-0001");
    const text = row.textContent ?? "";
    expect(text).toContain("Keisha Ramdeen");
    expect(text).toContain("Benne balls");
    expect(text).toContain("Kurma pack");
    expect(text).toContain("TTD 1,750.00");
    expect(text.toLowerCase()).toContain("confirmed");
    // BUG-105: the app's formatter and the order's currency, never a bare "$".
    expect(text).not.toContain("$");
  });

  it("SOT-03 RED-BEFORE: a quick sale is a row of the same list", async () => {
    serve([quickSale(), order()]);
    openOrders();

    const sale = await rowOf("QS-V1SOT-0002");
    expect(sale.textContent ?? "").toContain("Tamarind ball");
    expect(sale.textContent ?? "").toContain("TTD 22.00");
    expect(await rowOf("MKT-V1SOT-0001")).toBeTruthy();
  });

  it("SOT-04 RED-BEFORE: a business that sells both has the Orders tab too", async () => {
    settings.sells = "both";
    openOrders();
    expect(tabNames()).toContain("Orders");
    expect(await rowOf("MKT-V1SOT-0001")).toBeTruthy();
  });

  it("SOT-05 control: a services-only business has no Orders tab; ?tab=orders shows the Snapshot and reads no orders", () => {
    settings.sells = "services";
    openAt("/app/commerce");
    expect(tabNames()).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);
    expect(screen.queryByRole("tab", { name: /orders/i })).toBeNull();
    cleanup();

    openAt("/app/commerce?tab=orders");
    expect(screen.queryByRole("tab", { name: /orders/i })).toBeNull();
    expect(activeTab()).toBe("snapshot");
    expect(shown()).toEqual(["snapshot"]);
    expect(screen.queryByLabelText("Search orders")).toBeNull();
    expect(pathsRead().filter((p) => p.includes("/orders"))).toEqual([]);
  });

  it("SOT-06 control: while the settings are loading, or failed, there is no Orders tab and no order is read", () => {
    for (const status of ["loading", "failed", "idle"] as const) {
      settings.status = status;
      openAt("/app/commerce");
      expect(tabNames(), status).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);
      expect(shown(), status).toEqual(["snapshot"]);
      cleanup();

      openAt("/app/commerce?tab=orders");
      expect(tabNames(), status).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);
      expect(screen.queryByLabelText("Search orders"), status).toBeNull();
      expect(pathsRead().filter((p) => p.includes("/orders")), status).toEqual([]);
      cleanup();
    }
  });

  it("SOT-07 RED-BEFORE: /app/commerce?tab=orders opens the Orders tab; a click on the tab writes ?tab=orders", async () => {
    openAt("/app/commerce?tab=orders");
    expect(activeTab()).toBe("orders");
    expect(shown()).toEqual([]);
    expect(await rowOf("MKT-V1SOT-0001")).toBeTruthy();
    expect(nav.router.replace).not.toHaveBeenCalled();
    cleanup();

    openOrders();
    expect(new URLSearchParams(window.location.search).get("tab")).toBe("orders");
    // And the other tabs still answer.
    fireEvent.click(screen.getByRole("tab", { name: "Quotes" }));
    expect(activeTab()).toBe("quotes");
    expect(shown()).toEqual(["quotes"]);
    expect(screen.queryByLabelText("Search orders")).toBeNull();
  });

  it("SOT-08 RED-BEFORE: a member without revenue read sees the order's number, customer and items, and no amount", async () => {
    serve([redacted()]);
    openOrders();

    const row = await rowOf("MKT-V1SOT-0001");
    const text = row.textContent ?? "";
    expect(text).toContain("Keisha Ramdeen");
    expect(text).toContain("Benne balls");
    const body = document.body.textContent ?? "";
    expect(body).not.toMatch(/TTD\s?\d/);
    expect(body).not.toContain("1,750");
    expect(body).not.toContain("1750");
    expect(body).not.toContain("$");
  });

  it("SOT-09 RED-BEFORE: the orders are read from the money-scoped list only, never the marketplace list", async () => {
    openOrders();
    await rowOf("MKT-V1SOT-0001");

    const reads = pathsRead();
    expect(reads.some((p) => p.startsWith(SITE_ORDERS))).toBe(true);
    expect(reads.filter((p) => p.includes("/marketplace/"))).toEqual([]);
  });

  it("SOT-10 RED-BEFORE: ?tab=orders arriving before the settings are read opens Orders once they say products", async () => {
    settings.status = "loading";
    const { rerender } = openAt("/app/commerce?tab=orders");
    expect(screen.queryByRole("tab", { name: /orders/i })).toBeNull();
    // Nothing of another tab is shown as if it had been asked for.
    expect(shown()).toEqual([]);
    expect(screen.getByTestId("tab-loading")).toBeTruthy();

    settings.status = "ready";
    act(() => rerender(<CommercePage />));
    expect(tabNames()).toContain("Orders");
    expect(activeTab()).toBe("orders");
    expect(await rowOf("MKT-V1SOT-0001")).toBeTruthy();
  });
});
