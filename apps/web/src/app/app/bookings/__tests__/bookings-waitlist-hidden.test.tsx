/**
 * SWP-CALENDAR-TRUTH, BUG-121 by removal on the v1 Bookings page (D-86, D-152).
 *
 * A waitlist "offer" has no customer accept link (D-86), so the Send Offer actions (Schedule's hints and the
 * Performance tab's underbooked days) promised something v1 cannot do: they are removed. The Waitlist tab, its
 * keyboard shortcut '2', the hub's switch_tab:waitlist and the conflict form's "add to waitlist" render only when
 * useModuleVisible("waitlist") is true: a new build-time flag `waitlist` in lib/feature-flags.ts, off in production
 * like every dormant module (NAV-B-HIDE later shows a read-only waitlist to a business that has entries).
 *
 * The flag module computes its map once, at load, from NODE_ENV and the NEXT_PUBLIC_FF_* overrides; as
 * inventory-po-hidden.test.tsx does, the registry is reset and the flag module alone is evaluated under the stubbed
 * environment, which is restored before the page is imported.
 *
 *   BWH-01  RED-BEFORE  the `waitlist` flag defaults: off in production, on in development, NEXT_PUBLIC_FF_WAITLIST
 *                       overrides
 *   BWH-02  RED-BEFORE  under production flags the Bookings page has no Waitlist tab and no '2' shortcut to it
 *   BWH-03  control     with the flag on, the Waitlist tab is there
 *   BWH-04  RED-BEFORE  Schedule's hints show an underbooked day without a Send Offer action
 *   BWH-05  RED-BEFORE  the Performance tab shows underbooked days without a Send Offer action
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ComponentType, ReactNode } from "react";
import { createElement } from "react";
import { render, screen, cleanup, act } from "@testing-library/react";

const BIZ = "biz_bwh";

const h = vi.hoisted(() => ({
  shortcuts: [] as Array<{ groupName: string; shortcuts: Array<{ key: string; description?: string; action: () => void }> }>,
  ai: { aiHook: undefined, updateContext: () => {} },
  intelligence: { moduleCoverage: null, recommendations: [], loading: false, dismiss: () => {} },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/workspace", async (orig) => ({
  ...(await orig<typeof import("@/lib/workspace")>()),
  refreshWorkspace: async () => BIZ,
  getStoredBusinessId: () => BIZ,
}));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({
  useKeyboardShortcuts: (groups: typeof h.shortcuts) => {
    h.shortcuts = groups ?? [];
  },
}));
vi.mock("@/hooks/use-open-composer", () => ({ useOpenComposer: () => vi.fn() }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
vi.mock("@/hooks/use-graph-intelligence", () => ({ useGraphIntelligence: () => h.intelligence }));
vi.mock("../hooks/use-bookings-ai-hub", () => ({ useBookingsAiHub: () => h.ai }));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children, tabs }: { children: ReactNode; tabs?: Array<{ key: string; label: string }> }) => (
    <div>
      <nav>{(tabs ?? []).map((t) => <button key={t.key} type="button" role="tab">{t.label}</button>)}</nav>
      {children}
    </div>
  ),
}));
vi.mock("../../calendar/master-calendar", () => ({ MasterCalendar: () => null }));
vi.mock("../components/booking-detail-drawer", () => ({ default: () => null }));
vi.mock("../components/today-strip", () => ({ default: () => null }));
vi.mock("../components/schedule-hints", () => ({ ScheduleHints: () => null }));
vi.mock("../components/schedule-filters", () => ({ default: () => null }));
vi.mock("../components/catalog-capacity-tab", () => ({ default: () => null }));
vi.mock("../components/performance-view", () => ({ default: () => null }));
vi.mock("../components/waitlist-panel", () => ({ default: () => null }));
vi.mock("@/components/keyflow/notes-trigger", () => ({ NotesTrigger: () => null }));
vi.mock("@/components/ui/share-link-modal", () => ({ ShareLinkModal: () => null }));
vi.mock("@/components/ui/setup-mode-banner", () => ({ SetupModeBanner: () => null }));
vi.mock("@/components/ui/rich-tooltip", () => ({ RichTooltip: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/upgrade-prompt", () => ({ PlanLimitBanner: () => null }));
vi.mock("@/components/ai/graph-insights-panel", () => ({ GraphInsightsPanel: () => null }));
vi.mock("@/components/ai/automation-coverage-indicator", () => ({ AutomationCoverageIndicator: () => null }));
vi.mock("@/components/ui/resume-task-system", () => ({ ResumePrompt: () => null }));
vi.mock("@/lib/client", async (orig) => {
  const real = await orig<typeof import("@/lib/client")>();
  const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
  return {
    ...real,
    fetchBookings: () => ok([{ id: "bk_1", status: "CONFIRMED", startTime: "2026-12-01T14:00:00.000Z", endTime: "2026-12-01T15:00:00.000Z", serviceId: "svc_1", staffId: "stf_1", contactId: "c_1" }]),
    fetchServices: () => ok([{ id: "svc_1", name: "Fitting", durationMins: 60, price: 50, currency: "TTD" }]),
    fetchStaff: () => ok([{ id: "stf_1", name: "Ana" }]),
    getCalendarStatus: () => ok({ connected: false }),
    fetchBookingStats: () => ok(null),
    fetchScheduleHealth: () => ok(null),
    fetchOrgUnits: () => ok([]),
    getBusinessById: () => ok({ slug: "bwh", businessHours: null }),
    fetchContacts: () => ok({ contacts: [], nextCursor: null, hasMore: false }),
  };
});

type FlagEnv = { NODE_ENV: string; NEXT_PUBLIC_FF_WAITLIST?: string };

async function loadFlags(env: FlagEnv) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", env.NODE_ENV);
  vi.stubEnv("NEXT_PUBLIC_FF_WAITLIST", env.NEXT_PUBLIC_FF_WAITLIST);
  const flags = await import("@/lib/feature-flags");
  vi.unstubAllEnvs();
  return flags;
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

async function renderBookingsPage(env: FlagEnv) {
  await loadFlags(env);
  const BookingsPage = (await import("../page")).default as ComponentType;
  render(createElement(BookingsPage));
  await settle();
  await settle();
}

const PRODUCTION: FlagEnv = { NODE_ENV: "production", NEXT_PUBLIC_FF_WAITLIST: undefined };
const PRODUCTION_FLAG_ON: FlagEnv = { NODE_ENV: "production", NEXT_PUBLIC_FF_WAITLIST: "true" };

const HEALTH = {
  utilizationRate: 40,
  noShowRate: 0,
  noShowTrend: 0,
  avgRevenuePerSlot: 0,
  peakDay: "Friday",
  slowestDay: "Monday",
  weeklyUtilization: [],
  promotionSuggestions: [{ date: "2026-12-07", dayOfWeek: "Monday", emptySlots: 5, suggestion: "Monday has open slots.", targetClientCount: 4 }],
  noShowRisks: [],
  rebookingSuggestions: [],
  recommendations: [],
};

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-bwh");
  window.localStorage.setItem("kf_business_id", BIZ);
  window.history.replaceState({}, "", "/app/bookings");
  h.shortcuts = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  window.localStorage.clear();
});

describe("SWP-CALENDAR-TRUTH: the waitlist and Send Offer are not on the v1 Bookings page (BUG-121)", () => {
  it("BWH-01 the waitlist flag is off in production, on in development, and NEXT_PUBLIC_FF_WAITLIST overrides it", async () => {
    expect((await loadFlags(PRODUCTION)).isFeatureEnabled("waitlist" as never)).toBe(false);
    expect((await loadFlags({ NODE_ENV: "development" })).isFeatureEnabled("waitlist" as never)).toBe(true);
    expect((await loadFlags(PRODUCTION_FLAG_ON)).isFeatureEnabled("waitlist" as never)).toBe(true);
    expect((await loadFlags(PRODUCTION)).DORMANT_FEATURE_FLAG_KEYS).toContain("waitlist");
  });

  it("BWH-02 under production flags the Bookings page has no Waitlist tab and no shortcut to it", async () => {
    await renderBookingsPage(PRODUCTION);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toContain("Schedule");
    expect(screen.queryByRole("tab", { name: /waitlist/i })).toBeNull();
    const shortcuts = h.shortcuts.flatMap((g) => g.shortcuts);
    expect(shortcuts.some((s) => /waitlist/i.test(s.description ?? ""))).toBe(false);
  });

  it("BWH-03 control: with the flag on, the Waitlist tab is there", async () => {
    await renderBookingsPage(PRODUCTION_FLAG_ON);
    expect(screen.getByRole("tab", { name: /waitlist/i })).toBeInTheDocument();
  });

  it("BWH-04 Schedule's hints show an underbooked day without a Send Offer action", async () => {
    const { ScheduleHints } = await vi.importActual<typeof import("../components/schedule-hints")>("../components/schedule-hints");
    render(createElement(ScheduleHints as ComponentType<Record<string, unknown>>, { scheduleHealth: HEALTH, onRebook: vi.fn() }));
    expect(screen.getAllByText(/Monday/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/send offer/i)).toBeNull();
  });

  it("BWH-05 the Performance tab shows underbooked days without a Send Offer action", async () => {
    const PerformanceView = (await vi.importActual<typeof import("../components/performance-view")>("../components/performance-view")).default;
    render(createElement(PerformanceView as ComponentType<Record<string, unknown>>, { bookings: [], services: [], staff: [], stats: null, scheduleHealth: HEALTH }));
    expect(screen.getAllByText(/Monday/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/send offer/i)).toBeNull();
  });
});
