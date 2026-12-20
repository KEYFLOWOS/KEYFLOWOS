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
 * The store gate (owner rulings D-263 'wedge' and D-300 'store-gate'; lane review repair): selling online is not
 * offered to a new business at launch, so Sales > Orders is shown only to a business whose legacy answer names
 * `store` (useLegacyModule("store"), lib/api/legacy-modules.ts, as WEDGE-HIDE-STORE reads it). Fail closed: until
 * the answer is known, and when it does not name the store, there is no tab, no shortcut and no orders read.
 *
 *   SOT-11  RED-BEFORE  a products business off the store list has no Orders tab; ?tab=orders is the Snapshot; no order is read
 *   SOT-12  RED-BEFORE  while the legacy answer is not known there is no Orders tab and no order is read; ?tab=orders
 *                       waits, then opens Orders once the answer names the store
 *   SOT-13  RED-BEFORE  the answer asked for is the `store` module's, and another module's answer opens nothing
 *   SOT-14  RED-BEFORE  the Orders keyboard shortcut exists only with the tab
 *
 * Lane correctness review (round 2):
 *
 *   SOT-15  RED-BEFORE  the panel is not mounted, and no order read, while the tab is not allowed, whatever the tab
 *                       frame does with its children (the mount carries its own guard)
 *   SOT-16  control     the same with the real TabFrame: its loading skeleton shows and no order is read
 *   SOT-17  RED-BEFORE  a refused ?tab=orders settles on the Snapshot: the URL drops the tab, and an answer that
 *                       later allows Orders (a settings retry) does not move the screen there by itself
 *   SOT-18  RED-BEFORE  while ?tab=orders waits on its answers the shell's selected tab is one in the list (the
 *                       tablist stays keyboard-reachable), and the body is the loading frame
 *
 * SOT-08 also pins (review N1) that a row served without money offers no "Complete offline", whatever payment fields
 * it carries.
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
const shortcuts = vi.hoisted(() => ({ groups: [] as Array<{ shortcuts: Array<{ key: string; description: string }> }> }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({
  useKeyboardShortcuts: (groups: Array<{ shortcuts: Array<{ key: string; description: string }> }>) => { shortcuts.groups = groups; },
}));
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
// The tab frame: a stub that drops its children while loading (as the real one does); "passthrough" renders them
// whatever it is told (SOT-15: the page's own guard), and "real" is the real component (SOT-16).
const frame = vi.hoisted(() => ({ mode: "stub" as "stub" | "passthrough" | "real" }));
vi.mock("../components/tab-frame", async () => {
  const actual = await vi.importActual<typeof import("../components/tab-frame")>("../components/tab-frame");
  return {
    TabFrame: (props: React.ComponentProps<typeof actual.TabFrame>) => {
      if (frame.mode === "real") return <actual.TabFrame {...props} />;
      if (frame.mode === "passthrough") return <>{props.loading && <div data-testid="tab-loading" />}{props.children}</>;
      return props.loading ? <div data-testid="tab-loading" /> : <>{props.children}</>;
    },
  };
});
vi.mock("../components/commerce-kpi-strip", () => ({ CommerceKpiStrip: () => null }));
// FU-S3-02: the page owns the stats read (useCommerceStatsRead) for the strip and the chip, both stubbed here;
// a fixed answered read keeps the page from sending it.
vi.mock("../hooks/use-commerce-stats-read", () => ({
  useCommerceStatsRead: () => ({ read: { kind: "ok" }, stats: null, refreshing: false, retry: () => {} }),
}));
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

// The store gate: the legacy answer of the business on screen (WEDGE-HIDE-STORE's reader), per module key.
const legacy = vi.hoisted(() => ({ known: true, modules: ["store"] as string[], asked: [] as string[] }));
vi.mock("@/lib/api/legacy-modules", () => ({
  useLegacyModule: (key: string) => {
    legacy.asked.push(key);
    return { known: legacy.known, has: legacy.known && legacy.modules.includes(key) };
  },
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
import { MONEY_WITHHELD_TEXT } from "../../store/components/money-withheld";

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
/**
 * The list row of an order, found as journey G7 finds it (e2e/journeys/g-sell-online.spec.ts): the last block in the
 * document (a table row, list item, article or div) that holds both the order's number and one of its items. The
 * journey reads the customer, the items and the total out of that one block, so they must all be inside it (review
 * repair: the total sat in a sibling of the block the journey resolves, and a button is not a block it looks at).
 */
const JOURNEY_ROW = "tr, li, [role=row], [role=listitem], article, div";
async function rowOf(orderNumber: string, itemName: string): Promise<HTMLElement> {
  await screen.findByText(orderNumber);
  const blocks = Array.from(document.querySelectorAll<HTMLElement>(JOURNEY_ROW)).filter((el) => {
    const text = el.textContent ?? "";
    return text.includes(orderNumber) && text.includes(itemName);
  });
  expect(blocks.length, `a block naming order ${orderNumber} and its item ${itemName}`).toBeGreaterThan(0);
  return blocks[blocks.length - 1];
}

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
  legacy.known = true;
  legacy.modules = ["store"];
  legacy.asked = [];
  shortcuts.groups = [];
  frame.mode = "stub";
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

    const row = await rowOf("MKT-V1SOT-0001", "Benne balls");
    const text = row.textContent ?? "";
    expect(text).toContain("Keisha Ramdeen");
    expect(text).toContain("Benne balls");
    expect(text).toContain("Kurma pack");
    expect(text).toContain("TTD 1,750.00");
    // One row, not the whole list: it is the row's own block, inside the list's item for that order.
    expect(row.closest("[role=listitem]")).toBe(row);
    expect(text.toLowerCase()).toContain("confirmed");
    // BUG-105: the app's formatter and the order's currency, never a bare "$".
    expect(text).not.toContain("$");
  });

  it("SOT-03 RED-BEFORE: a quick sale is a row of the same list", async () => {
    serve([quickSale(), order()]);
    openOrders();

    const sale = await rowOf("QS-V1SOT-0002", "Tamarind ball");
    expect(sale.textContent ?? "").toContain("TTD 22.00");
    expect(sale.textContent ?? "").not.toContain("MKT-V1SOT-0001");
    expect((await rowOf("MKT-V1SOT-0001", "Benne balls")).textContent ?? "").toContain("TTD 1,750.00");
  });

  it("SOT-04 RED-BEFORE: a business that sells both has the Orders tab too", async () => {
    settings.sells = "both";
    openOrders();
    expect(tabNames()).toContain("Orders");
    expect(await rowOf("MKT-V1SOT-0001", "Benne balls")).toBeTruthy();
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
    expect(await rowOf("MKT-V1SOT-0001", "Benne balls")).toBeTruthy();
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
    // The order as the server serves it without revenue read (no total), here with stray payment fields and item
    // prices left on it: the screen prints none of them (review repair: the fixture carried nothing to withhold).
    serve([{
      ...redacted(),
      paymentMethod: "BANK_TRANSFER",
      paymentStatus: "PARTIALLY_PAID",
      subtotal: 1750,
      items: order().items,
    }]);
    openOrders();

    const row = await rowOf("MKT-V1SOT-0001", "Benne balls");
    const text = row.textContent ?? "";
    expect(text).toContain("Keisha Ramdeen");
    expect(text).toContain("Benne balls");
    const noMoney = () => {
      const body = document.body.textContent ?? "";
      expect(body).not.toMatch(/TTD\s?\d/);
      for (const amount of ["1,750", "1750", "1,500", "1500", "750", "250", "$"]) expect(body, amount).not.toContain(amount);
      expect(body).not.toContain("BANK_TRANSFER");
      expect(body).not.toContain("PARTIALLY_PAID");
      expect(body).toContain(MONEY_WITHHELD_TEXT);
      // Review N1: no payment affordance is derived from the payment fields of a row served without money.
      expect(screen.queryByText(/complete offline/i)).toBeNull();
    };
    noMoney();
    // The order's detail sheet withholds the same.
    fireEvent.click(screen.getByText("MKT-V1SOT-0001"));
    await screen.findByText("Order MKT-V1SOT-0001");
    noMoney();
  });

  it("SOT-09 RED-BEFORE: the orders are read from the money-scoped list only, never the marketplace list", async () => {
    openOrders();
    await rowOf("MKT-V1SOT-0001", "Benne balls");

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
    expect(await rowOf("MKT-V1SOT-0001", "Benne balls")).toBeTruthy();
  });

  const ordersNotOffered = (label: string) => {
    expect(tabNames(), label).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);
    expect(screen.queryByRole("tab", { name: /orders/i }), label).toBeNull();
    expect(screen.queryByLabelText("Search orders"), label).toBeNull();
    expect(pathsRead().filter((p) => p.includes("/orders")), label).toEqual([]);
  };
  const shortcutNames = () => shortcuts.groups.flatMap((g) => g.shortcuts.map((sc) => sc.description));

  it("SOT-11 RED-BEFORE: a products business off the store list has no Orders tab; ?tab=orders is the Snapshot; no order is read", () => {
    for (const sells of ["products", "both"] as const) {
      settings.sells = sells;
      legacy.modules = [];
      openAt("/app/commerce");
      ordersNotOffered(sells);
      expect(shown(), sells).toEqual(["snapshot"]);
      cleanup();

      openAt("/app/commerce?tab=orders");
      ordersNotOffered(`${sells} ?tab=orders`);
      expect(activeTab(), sells).toBe("snapshot");
      expect(shown(), sells).toEqual(["snapshot"]);
      cleanup();
    }
  });

  it("SOT-12 RED-BEFORE: while the legacy answer is not known there is no Orders tab and no order is read; ?tab=orders waits, then opens Orders", async () => {
    legacy.known = false;
    openAt("/app/commerce");
    ordersNotOffered("unknown");
    expect(shown()).toEqual(["snapshot"]);
    cleanup();

    const { rerender } = openAt("/app/commerce?tab=orders");
    ordersNotOffered("unknown ?tab=orders");
    expect(shown()).toEqual([]);
    expect(screen.getByTestId("tab-loading")).toBeTruthy();

    legacy.known = true;
    act(() => rerender(<CommercePage />));
    expect(tabNames()).toContain("Orders");
    expect(activeTab()).toBe("orders");
    expect(await rowOf("MKT-V1SOT-0001", "Benne balls")).toBeTruthy();
    cleanup();

    // The answer arriving without the store: the Snapshot, and still nothing read.
    apiGet.mockClear();
    legacy.known = false;
    const second = openAt("/app/commerce?tab=orders");
    legacy.known = true;
    legacy.modules = [];
    act(() => second.rerender(<CommercePage />));
    ordersNotOffered("answered without the store");
    expect(activeTab()).toBe("snapshot");
    expect(shown()).toEqual(["snapshot"]);
  });

  it("SOT-13 RED-BEFORE: the answer asked for is the store module's; another module's answer opens nothing", () => {
    legacy.modules = ["marketplace", "inventory"];
    openAt("/app/commerce?tab=orders");
    expect(legacy.asked).toContain("store");
    expect(new Set(legacy.asked)).toEqual(new Set(["store"]));
    ordersNotOffered("other modules");
  });

  it("SOT-14 RED-BEFORE: the Orders keyboard shortcut exists only with the tab", () => {
    openAt("/app/commerce");
    expect(shortcutNames()).toContain("Orders");
    cleanup();

    legacy.modules = [];
    openAt("/app/commerce");
    expect(shortcutNames()).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);
    cleanup();

    legacy.modules = ["store"];
    settings.sells = "services";
    openAt("/app/commerce");
    expect(shortcutNames()).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);
  });

  const urlTab = () => new URLSearchParams(window.location.search).get("tab");
  /** Every state in which ?tab=orders is not (or not yet) allowed. */
  const NOT_ALLOWED: Array<[string, () => void]> = [
    ["settings loading", () => { settings.status = "loading"; }],
    ["settings failed", () => { settings.status = "failed"; }],
    ["services only", () => { settings.sells = "services"; }],
    ["legacy answer not known", () => { legacy.known = false; }],
    ["off the store list", () => { legacy.modules = []; }],
    ["settings loading, legacy not known", () => { settings.status = "loading"; legacy.known = false; }],
  ];
  const resetAnswers = () => {
    settings.status = "ready";
    settings.sells = "products";
    legacy.known = true;
    legacy.modules = ["store"];
    apiGet.mockClear();
  };

  it("SOT-15 RED-BEFORE: the panel is not mounted and no order is read while the tab is not allowed, whatever the tab frame renders", () => {
    frame.mode = "passthrough";
    for (const [label, arrange] of NOT_ALLOWED) {
      resetAnswers();
      arrange();
      openAt("/app/commerce?tab=orders");
      expect(screen.queryByLabelText("Search orders"), label).toBeNull();
      expect(pathsRead().filter((p) => p.includes("/orders")), label).toEqual([]);
      cleanup();
    }
  });

  it("SOT-16 control: with the real tab frame, a waiting ?tab=orders shows its loading skeleton and reads no order; an allowed one lists", async () => {
    frame.mode = "real";
    for (const [label, arrange] of NOT_ALLOWED) {
      resetAnswers();
      arrange();
      openAt("/app/commerce?tab=orders");
      expect(screen.queryByLabelText("Search orders"), label).toBeNull();
      expect(pathsRead().filter((p) => p.includes("/orders")), label).toEqual([]);
      cleanup();
    }
    resetAnswers();
    settings.status = "loading";
    openAt("/app/commerce?tab=orders");
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    expect(pathsRead().filter((p) => p.includes("/orders"))).toEqual([]);
    cleanup();

    resetAnswers();
    openAt("/app/commerce?tab=orders");
    expect(await rowOf("MKT-V1SOT-0001", "Benne balls")).toBeTruthy();
  });

  it("SOT-17 RED-BEFORE: a refused ?tab=orders settles on the Snapshot; an answer that later allows Orders does not move the screen", () => {
    const refusals: Array<[string, () => void]> = [
      ["settings failed", () => { settings.status = "failed"; }],
      ["settings idle", () => { settings.status = "idle"; }],
      ["services only", () => { settings.sells = "services"; }],
      ["off the store list", () => { legacy.modules = []; }],
    ];
    for (const [label, arrange] of refusals) {
      resetAnswers();
      arrange();
      const { rerender } = openAt("/app/commerce?tab=orders&view=x");
      expect(activeTab(), label).toBe("snapshot");
      expect(shown(), label).toEqual(["snapshot"]);
      // The URL no longer names a tab the screen is not on.
      expect(urlTab(), label).toBeNull();

      // The answers now allow Orders (a retry on focus, a setting changed elsewhere): the tab appears, unselected.
      resetAnswers();
      act(() => rerender(<CommercePage />));
      expect(tabNames(), label).toContain("Orders");
      expect(activeTab(), label).toBe("snapshot");
      expect(shown(), label).toEqual(["snapshot"]);
      expect(screen.queryByLabelText("Search orders"), label).toBeNull();
      expect(pathsRead().filter((p) => p.includes("/orders")), label).toEqual([]);
      cleanup();
    }
  });

  it("SOT-17b RED-BEFORE: Orders taken away while it is open (the business leaves the list) settles on the Snapshot too", async () => {
    const { rerender } = openAt("/app/commerce?tab=orders");
    expect(await rowOf("MKT-V1SOT-0001", "Benne balls")).toBeTruthy();
    legacy.modules = [];
    act(() => rerender(<CommercePage />));
    expect(activeTab()).toBe("snapshot");
    expect(shown()).toEqual(["snapshot"]);
    expect(urlTab()).toBeNull();
    expect(screen.queryByLabelText("Search orders")).toBeNull();
  });

  it("SOT-18 RED-BEFORE: while ?tab=orders waits on its answers, the shell's selected tab is one in the list and the body is the loading frame", () => {
    for (const arrange of [() => { settings.status = "loading"; }, () => { legacy.known = false; }]) {
      resetAnswers();
      arrange();
      openAt("/app/commerce?tab=orders");
      // The selected tab is a tab the list has (a tablist with no selected tab cannot be reached by keyboard).
      expect(activeTab()).toBe("snapshot");
      // The Snapshot's body is not shown as if it had been asked for, and the wait keeps the door.
      expect(shown()).toEqual([]);
      expect(screen.getByTestId("tab-loading")).toBeTruthy();
      expect(urlTab()).toBe("orders");
      cleanup();
    }
  });

  it("SOT-19 (FU-SOT-IDLE-FINAL-NO-CLIENT-ONLY): refused Orders settles activeTab on Snapshot even when URL searchParams have not yet dropped ?tab=orders", () => {
    // Pin the render-time `if (activeTab === "orders" && ordersRefused) setActiveTab("snapshot")` guard directly,
    // independently of the effect that removes ?tab=orders via replaceState (which would otherwise also reset via urlTabKey).
    resetAnswers();
    legacy.modules = [];
    window.history.replaceState({}, "", "/app/commerce?tab=orders");
    const replaceSpy = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    try {
      const { rerender } = render(<CommercePage />);
      expect(activeTab()).toBe("snapshot");
      expect(shown()).toEqual(["snapshot"]);
      expect(urlTab()).toBe("orders");

      // Answers later allow Orders while ?tab=orders is still unchanged in searchParams (urlTabKey did not change).
      resetAnswers();
      act(() => rerender(<CommercePage />));
      expect(tabNames()).toContain("Orders");
      expect(activeTab()).toBe("snapshot");
      expect(shown()).toEqual(["snapshot"]);
      expect(screen.queryByLabelText("Search orders")).toBeNull();
      expect(pathsRead().filter((p) => p.includes("/orders"))).toEqual([]);
    } finally {
      replaceSpy.mockRestore();
    }
  });
});
