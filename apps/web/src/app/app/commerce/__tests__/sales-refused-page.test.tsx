/**
 * FU-SALES-REFUSED-PAGE (RND-SALES-KPI-STRIP-TRUTH section 6):
 * - Path 1 (levels known `none`): one NoAccessState for the page, no KPI strip, zero revenue reads sent.
 * - Path 2 (levels unknown, reads refused): exactly one NoAccessState (`[role="status"][data-state="no-access"]`),
 *   raw guard sentence shown at most once (never duplicated across banner + tab + strip).
 * - Path 3 (generic failure, not refusal): banner and tab frame render failure-kit wording.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { settle } from "@/test/settle";
import { NO_ACCESS_TITLE } from "@/components/ui/no-access-state";

const GUARD_SENTENCE = "Insufficient permissions: revenue requires read access (you have none)";

const moduleLevelsMock = vi.hoisted(() => vi.fn<() => Record<string, string> | null>(() => null));
const fetchProductsMock = vi.hoisted(() => vi.fn());
const fetchInvoicesMock = vi.hoisted(() => vi.fn());
const fetchContactsMock = vi.hoisted(() => vi.fn());
const listQuotesMock = vi.hoisted(() => vi.fn());
const fetchCommerceStatsMock = vi.hoisted(() => vi.fn());
const apiGetMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/use-return-navigation", () => ({ useReturnNavigation: () => ({ getReturnLabel: () => "Back", navigateBack: vi.fn() }) }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEvent: () => {}, useModuleEmit: () => vi.fn() }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ current: 0, limit: 100, isUnlimited: true, nearLimit: false, atLimit: false, percent: 0, upgradeTo: null }) }) }));
vi.mock("@/hooks/use-app-layout", () => ({
  useMemberModuleLevels: () => moduleLevelsMock(),
}));
vi.mock("@/components/guide/keyflow-unified-shell", () => ({
  KeyflowUnifiedShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ headerRight, banners, metricStrip, children }: {
    headerRight?: React.ReactNode; banners?: React.ReactNode; metricStrip?: React.ReactNode; children: React.ReactNode;
  }) => (
    <main>
      <header>{headerRight}</header>
      {banners}
      {metricStrip}
      {children}
    </main>
  ),
}));
vi.mock("@/components/ui/skeleton", () => ({ ListPageSkeleton: () => <div>loading</div> }));
vi.mock("@/components/ui/workspace-error", () => ({ WorkspaceError: () => <div>error</div> }));
vi.mock("@/components/ui/mobile-action-sheet", () => ({ MobileActionSheet: () => null }));
vi.mock("@/components/layout/flow-quick-launcher", () => ({ FlowQuickLauncher: () => null }));
vi.mock("@/lib/business-settings", () => ({
  useBusinessSettings: () => ({
    businessId: "biz_srp_1", status: "ready", error: null, sells: "services", advancedCrm: false, depth: {}, reload: vi.fn(),
  }),
}));
vi.mock("@/lib/api/legacy-modules", () => ({ useLegacyModule: () => ({ known: true, has: false }) }));
vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: async () => "biz_srp_1",
  getStoredBusinessId: () => "biz_srp_1",
}));
vi.mock("@/lib/image-store", () => ({
  getAllProductImages: async () => ({}),
}));
vi.mock("../hooks/use-commerce-integrations", () => ({
  useCommerceIntegrations: () => ({
    gmailStatus: null,
    pendingGmail: null,
    confirmingGmail: false,
    handleConfirmPendingGmail: vi.fn(),
    handleCancelPendingGmail: vi.fn(),
    setPaymentGateways: vi.fn(),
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
vi.mock("../components/revenue-record-drawer", () => ({ RevenueRecordDrawer: () => null }));
vi.mock("../components/revenue-action-menu", () => ({ RevenueActionMenu: () => null }));
vi.mock("../components/standalone-payment-recorder", () => ({ StandalonePaymentRecorder: () => null }));
vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGetMock(...args),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  fetchProducts: (...args: unknown[]) => fetchProductsMock(...args),
  fetchInvoices: (...args: unknown[]) => fetchInvoicesMock(...args),
  fetchContacts: (...args: unknown[]) => fetchContactsMock(...args),
  listQuotes: (...args: unknown[]) => listQuotesMock(...args),
  fetchCommerceStats: (...args: unknown[]) => fetchCommerceStatsMock(...args),
}));

import CommercePage from "../page";

afterEach(() => {
  cleanup();
  moduleLevelsMock.mockReset();
  fetchProductsMock.mockReset();
  fetchInvoicesMock.mockReset();
  fetchContactsMock.mockReset();
  listQuotesMock.mockReset();
  fetchCommerceStatsMock.mockReset();
  apiGetMock.mockReset();
});

describe("FU-SALES-REFUSED-PAGE: single NoAccessState and no revenue reads when known none", () => {
  it("levels known none: shows one NoAccessState for the page, no KPI strip, and sends zero revenue reads", async () => {
    moduleLevelsMock.mockReturnValue({ revenue: "none", crm: "read" });

    const { container } = render(<CommercePage />);
    await settle();

    expect(container.querySelectorAll('[role="status"][data-state="no-access"]').length).toBe(1);
    expect(screen.getAllByText(NO_ACCESS_TITLE)).toHaveLength(1);
    expect(screen.queryByTestId("commerce-kpi-strip")).toBeNull();
    expect(fetchProductsMock).not.toHaveBeenCalled();
    expect(fetchInvoicesMock).not.toHaveBeenCalled();
    expect(fetchContactsMock).not.toHaveBeenCalled();
    expect(listQuotesMock).not.toHaveBeenCalled();
    expect(fetchCommerceStatsMock).not.toHaveBeenCalled();
    expect(apiGetMock).not.toHaveBeenCalled();
  });

  it("levels unknown and server refuses reads: shows exactly one NoAccessState and never duplicates raw refusal across banner and tab", async () => {
    moduleLevelsMock.mockReturnValue(null);
    fetchProductsMock.mockResolvedValue({ data: null, error: GUARD_SENTENCE });
    fetchInvoicesMock.mockResolvedValue({ data: null, error: GUARD_SENTENCE });
    fetchContactsMock.mockResolvedValue({ data: { contacts: [] }, error: null });
    listQuotesMock.mockResolvedValue({ data: null, error: GUARD_SENTENCE });
    apiGetMock.mockResolvedValue({ data: { currency: "TTD" }, error: null });
    fetchCommerceStatsMock.mockImplementation(async (_bid: unknown, opts?: { onStatus?: (s: number) => void }) => {
      opts?.onStatus?.(403);
      return { data: null, error: GUARD_SENTENCE };
    });

    const { container } = render(<CommercePage />);
    await settle();

    expect(container.querySelectorAll('[role="status"][data-state="no-access"]').length).toBe(1);
    expect(screen.getAllByText(NO_ACCESS_TITLE)).toHaveLength(1);
    const text = screen.getByRole("main").textContent ?? "";
    const guardOccurrences = text.split(GUARD_SENTENCE).length - 1;
    expect(guardOccurrences).toBeLessThanOrEqual(1);
  });

  it("levels unknown and server fails with network error: banner and tab frame render failure-kit wording", async () => {
    moduleLevelsMock.mockReturnValue(null);
    fetchProductsMock.mockResolvedValue({ data: null, error: "503 Service Unavailable" });
    fetchInvoicesMock.mockResolvedValue({ data: [], error: null });
    fetchContactsMock.mockResolvedValue({ data: { contacts: [] }, error: null });
    listQuotesMock.mockResolvedValue({ data: [], error: null });
    apiGetMock.mockResolvedValue({ data: { currency: "TTD" }, error: null });
    fetchCommerceStatsMock.mockResolvedValue({ data: null, error: "503 Service Unavailable" });

    const { container } = render(<CommercePage />);
    await settle();

    expect(container.querySelectorAll('[role="status"][data-state="no-access"]').length).toBe(0);
    expect(screen.queryByText(NO_ACCESS_TITLE)).toBeNull();
    expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(1);
    const text = screen.getByRole("main").textContent ?? "";
    expect(text).toMatch(/Couldn't load/i);
  });
});
