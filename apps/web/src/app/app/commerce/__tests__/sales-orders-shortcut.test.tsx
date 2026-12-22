/**
 * FU-SOT-SHORTCUT-NUMBER:
 * On the Sales page (/app/commerce), keyboard shortcut numbers (1..N) must
 * match each tab's position in the visible tab list — verified with the REAL
 * useKeyboardShortcuts hook (no mock).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const BIZ = "biz_sot_sc";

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
// Intentionally NOT mocking @/hooks/use-keyboard-shortcuts: tests real keydown handling.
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
vi.mock("../../store/components/orders-panel", () => ({ OrdersPanel: () => <div data-testid="tab-orders" /> }));
vi.mock("../components/tab-frame", () => ({ TabFrame: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../components/commerce-kpi-strip", () => ({ CommerceKpiStrip: () => null }));
vi.mock("../hooks/use-commerce-stats-read", () => ({
  useCommerceStatsRead: () => ({ read: { kind: "ok" }, stats: null, refreshing: false, retry: () => {} }),
}));
vi.mock("../components/revenue-record-drawer", () => ({ RevenueRecordDrawer: () => null }));
vi.mock("../components/commerce-banners", () => ({ CommerceBanners: () => null }));
vi.mock("../components/commerce-header-right", () => ({ CommerceHeaderRight: () => null }));
vi.mock("../components/revenue-action-menu", () => ({ RevenueActionMenu: () => null }));
vi.mock("../components/standalone-payment-recorder", () => ({ StandalonePaymentRecorder: () => null }));

const settings = vi.hoisted(() => ({ sells: "products" as "services" | "products" | "both" }));
vi.mock("@/lib/business-settings", () => ({
  useBusinessSettings: () => ({
    businessId: BIZ, status: "ready", error: null,
    sells: settings.sells, advancedCrm: false, depth: {}, reload: vi.fn(),
  }),
}));

const legacy = vi.hoisted(() => ({ has: true }));
vi.mock("@/lib/api/legacy-modules", () => ({
  useLegacyModule: () => ({ known: true, has: legacy.has }),
}));

import CommercePage from "../page";

function pressKey(key: string) {
  fireEvent.keyDown(document.body, { key, metaKey: true });
}

function activeTab() {
  return screen.getByTestId("shell").getAttribute("data-active-tab");
}

beforeEach(() => {
  window.history.replaceState({}, "", "/app/commerce");
  settings.sells = "products";
  legacy.has = true;
  vi.clearAllMocks();
});

afterEach(() => cleanup());

describe("FU-SOT-SHORTCUT-NUMBER: Sales tab keyboard shortcuts match visible tab order", () => {
  it("when Orders is shown (position 3), keys 1..5 select Snapshot, Quotes, Orders, Collections, Recurring", () => {
    render(<CommercePage />);
    const labels = screen.getAllByRole("tab").map((el) => el.textContent);
    expect(labels).toEqual(["Snapshot", "Quotes", "Orders", "Collections", "Recurring"]);

    pressKey("3");
    expect(activeTab()).toBe("orders");

    pressKey("4");
    expect(activeTab()).toBe("collections");

    pressKey("5");
    expect(activeTab()).toBe("recurring");

    pressKey("2");
    expect(activeTab()).toBe("quotes");

    pressKey("1");
    expect(activeTab()).toBe("snapshot");
  });

  it("when Orders is hidden, keys 1..4 select Snapshot, Quotes, Collections, Recurring and key 5 does nothing", () => {
    settings.sells = "services";
    render(<CommercePage />);
    const labels = screen.getAllByRole("tab").map((el) => el.textContent);
    expect(labels).toEqual(["Snapshot", "Quotes", "Collections", "Recurring"]);

    pressKey("3");
    expect(activeTab()).toBe("collections");

    pressKey("4");
    expect(activeTab()).toBe("recurring");

    pressKey("5");
    expect(activeTab()).toBe("recurring");
  });
});
