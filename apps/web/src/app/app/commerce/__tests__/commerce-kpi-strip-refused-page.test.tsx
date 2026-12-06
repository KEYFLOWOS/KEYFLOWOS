/**
 * FU-S3-02 KST-12 (RND-SALES-KPI-STRIP-TRUTH section 1.3; FAILURE-KIT: "no access is never shown as zeros"): a member
 * without revenue read who opens /app/commerce by its address. The server refuses the lists and the stats read (MT-07
 * pins that half); the page must not answer the refusal with money zeros.
 *
 *   KST-12  RED-BEFORE  the shell and the stats read are refused: the page text has no "TTD 0" or "0%" standing in for
 *                       a figure, and the strip says "No access - ask the owner"
 *
 * The real page, the real strip, the real header chip, the real banners and TabFrame; the tab bodies are stubbed; the
 * shell stub answers the refusal as the real hook does (its error is the first list read's error, the guard's
 * sentence). How the banner and the tab word the refusal is FU-SALES-REFUSED-PAGE's, not this packet's.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { settle } from "@/test/settle";

const GUARD_SENTENCE = "Insufficient permissions: revenue requires read access (you have none)";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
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
// The shell's slots as the real one places them: header right, banners, the metric strip, then the tab body.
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
    businessId: "biz_kst12", status: "ready", error: null, sells: "services", advancedCrm: false, depth: {}, reload: vi.fn(),
  }),
}));
vi.mock("@/lib/api/legacy-modules", () => ({ useLegacyModule: () => ({ known: true, has: false }) }));

vi.mock("../hooks/use-commerce-shell", () => ({
  useCommerceShell: () => ({
    businessId: "biz_kst12", businessCurrency: "TTD", workspaceLoading: false, workspaceError: null,
    products: [], setProducts: vi.fn(), invoices: [], setInvoices: vi.fn(),
    quotes: [], setQuotes: vi.fn(), contacts: [], loading: false, error: GUARD_SENTENCE,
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
vi.mock("../components/service-link-widget", () => ({ ServiceLinkWidget: () => null }));
vi.mock("@/components/keyflow/notes-trigger", () => ({ NotesTrigger: () => null }));
vi.mock("@/lib/api", () => ({
  apiGet: vi.fn(async () => ({ data: null, error: GUARD_SENTENCE, status: 403 })),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_kst12" }));

// The stats read, refused as client.ts apiGet answers it (the 403 told through onStatus where the caller asks).
const fetchCommerceStats = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  fetchCommerceStats: (...args: unknown[]) => fetchCommerceStats(...args),
}));

import CommercePage from "../page";

/** A currency code then a lone 0 (not 0.5k, not 10), or a lone 0%: a zero standing in for a figure. */
const ZERO = /[A-Z]{3}\s?0(?![\d.,k])|(?<!\d)0%/;

afterEach(() => {
  cleanup();
  fetchCommerceStats.mockReset();
});

describe("FU-S3-02 KST-12: Sales for a member the server refuses revenue read", () => {
  it("KST-12 RED-BEFORE: the page shows the no-access state in the strip and no money zero anywhere", async () => {
    fetchCommerceStats.mockImplementation(async (_bid: unknown, opts?: { onStatus?: (s: number) => void }) => {
      opts?.onStatus?.(403);
      return { data: null, error: GUARD_SENTENCE };
    });
    render(<CommercePage />);
    await settle();
    const text = screen.getByRole("main").textContent ?? "";
    expect(text, "a money zero on a refused page").not.toMatch(ZERO);
    expect(text).not.toMatch(/collected/i);
    expect(screen.getByTestId("commerce-kpi-strip").getAttribute("data-state")).toBe("no-access");
    expect(text).toContain("No access - ask the owner");
  });
});
