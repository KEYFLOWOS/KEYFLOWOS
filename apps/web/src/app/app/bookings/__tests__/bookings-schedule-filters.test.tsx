/**
 * FU-ATLAS-SCHEDULE-FILTERS-INERT: Schedule tab Staff / Service / Status filters
 * must filter both TodayStrip and the embedded MasterCalendar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, fireEvent, cleanup, waitFor, act } from "@testing-library/react";
import type { Booking, CalendarEventStatus } from "@/lib/client";

const BIZ = "biz_sched_filters";

const h = vi.hoisted(() => ({
  todayStripBookings: [] as Booking[],
  onViewStaffLoad: undefined as ((staffId: string) => void) | undefined,
  masterCalendarProps: null as null | {
    businessId: string;
    staffId?: string;
    statuses?: CalendarEventStatus[];
    allowedSourceIds?: readonly string[];
  },
  ai: { aiHook: undefined, updateContext: () => {} },
  intelligence: { moduleCoverage: null, recommendations: [], loading: false, dismiss: () => {} },
}));

const BOOKINGS_FIXTURE = [
  {
    id: "bk_1",
    status: "CONFIRMED",
    startTime: "2026-12-14T14:00:00.000Z",
    endTime: "2026-12-14T15:00:00.000Z",
    serviceId: "svc_cut",
    staffId: "stf_ana",
    contactId: "c_1",
    service: { id: "svc_cut", name: "Haircut", price: 150, duration: 60 },
    staff: { id: "stf_ana", name: "Ana" },
  },
  {
    id: "bk_2",
    status: "PENDING",
    startTime: "2026-12-14T16:00:00.000Z",
    endTime: "2026-12-14T17:00:00.000Z",
    serviceId: "svc_color",
    staffId: "stf_marcus",
    contactId: "c_2",
    service: { id: "svc_color", name: "Color", price: 320, duration: 60 },
    staff: { id: "stf_marcus", name: "Marcus" },
  },
  {
    id: "bk_3",
    status: "COMPLETED",
    startTime: "2026-12-14T18:00:00.000Z",
    endTime: "2026-12-14T19:00:00.000Z",
    serviceId: "svc_cut",
    staffId: "stf_marcus",
    contactId: "c_3",
    service: { id: "svc_cut", name: "Haircut", price: 150, duration: 60 },
    staff: { id: "stf_marcus", name: "Marcus" },
  },
];

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/bookings",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/workspace", async (orig) => ({
  ...(await orig<typeof import("@/lib/workspace")>()),
  refreshWorkspace: async () => BIZ,
  getStoredBusinessId: () => BIZ,
}));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-open-composer", () => ({ useOpenComposer: () => vi.fn() }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
vi.mock("@/hooks/use-graph-intelligence", () => ({ useGraphIntelligence: () => h.intelligence }));
vi.mock("../hooks/use-bookings-ai-hub", () => ({ useBookingsAiHub: () => h.ai }));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../calendar/master-calendar", () => ({
  MasterCalendar: (props: {
    businessId: string;
    staffId?: string;
    statuses?: CalendarEventStatus[];
    allowedSourceIds?: readonly string[];
  }) => {
    h.masterCalendarProps = {
      businessId: props.businessId,
      staffId: props.staffId,
      statuses: props.statuses,
      allowedSourceIds: props.allowedSourceIds,
    };
    return <div data-testid="mock-master-calendar" />;
  },
}));
vi.mock("../components/today-strip", () => ({
  default: (props: { bookings: Booking[]; onViewStaffLoad?: (id: string) => void }) => {
    h.todayStripBookings = props.bookings;
    h.onViewStaffLoad = props.onViewStaffLoad;
    return <div data-testid="mock-today-strip" data-count={props.bookings.length} />;
  },
}));
vi.mock("../components/booking-detail-drawer", () => ({ default: () => null }));
vi.mock("../components/schedule-hints", () => ({ ScheduleHints: () => null }));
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
    fetchBookings: () => ok(BOOKINGS_FIXTURE),
    fetchServices: () =>
      ok([
        { id: "svc_cut", name: "Haircut", durationMins: 60, price: 150, currency: "TTD" },
        { id: "svc_color", name: "Color", durationMins: 60, price: 320, currency: "TTD" },
      ]),
    fetchStaff: () =>
      ok([
        { id: "stf_ana", name: "Ana" },
        { id: "stf_marcus", name: "Marcus" },
      ]),
    getCalendarStatus: () => ok({ connected: false }),
    fetchBookingStats: () => ok(null),
    fetchScheduleHealth: () => ok(null),
    fetchOrgUnits: () => ok([]),
    getBusinessById: () => ok({ slug: "salon", businessHours: null }),
    fetchContacts: () => ok({ contacts: [], nextCursor: null, hasMore: false }),
  };
});

import BookingsPage from "../page";

async function renderBookings() {
  render(<BookingsPage />);
  await waitFor(() => {
    expect(h.todayStripBookings.length).toBe(3);
  });
}

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-sf");
  window.localStorage.setItem("kf_business_id", BIZ);
  h.todayStripBookings = [];
  h.onViewStaffLoad = undefined;
  h.masterCalendarProps = null;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("FU-ATLAS-SCHEDULE-FILTERS-INERT: Bookings Schedule filters", () => {
  it("narrows TodayStrip and MasterCalendar by Staff, Service, and Status and clears cleanly", async () => {
    await renderBookings();

    expect(h.todayStripBookings.map((b) => b.id)).toEqual(["bk_1", "bk_2", "bk_3"]);
    expect(h.masterCalendarProps).toEqual({
      businessId: BIZ,
      staffId: undefined,
      statuses: undefined,
      allowedSourceIds: undefined,
    });

    // Open ScheduleFilters drawer
    fireEvent.click(screen.getByRole("button", { name: /filters/i }));

    const [staffSelect, serviceSelect] = screen.getAllByRole("combobox");

    // 1. Staff filter -> Ana
    fireEvent.change(staffSelect, { target: { value: "stf_ana" } });
    expect(h.todayStripBookings.map((b) => b.id)).toEqual(["bk_1"]);
    expect(h.masterCalendarProps?.staffId).toBe("stf_ana");
    expect(screen.getByTestId("schedule-filter-count").textContent).toContain("Showing 1 of 3 bookings");

    // 2. Clear staff -> select Service = Haircut (matches bk_1 & bk_3)
    fireEvent.change(staffSelect, { target: { value: "" } });
    fireEvent.change(serviceSelect, { target: { value: "svc_cut" } });
    expect(h.todayStripBookings.map((b) => b.id)).toEqual(["bk_1", "bk_3"]);
    expect(h.masterCalendarProps?.allowedSourceIds).toEqual(["bk_1", "bk_3"]);

    // 3. Status = Pending -> maps Booking PENDING -> CalendarEvent TENTATIVE, and combined with Haircut = 0 matches
    fireEvent.click(screen.getByRole("button", { name: "Pending" }));
    expect(h.todayStripBookings).toEqual([]);
    expect(h.masterCalendarProps?.statuses).toEqual(["TENTATIVE"]);
    expect(screen.getByTestId("schedule-filter-empty")).toBeInTheDocument();

    // 4. 1-tap Clear filters resets everything
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(h.todayStripBookings.map((b) => b.id)).toEqual(["bk_1", "bk_2", "bk_3"]);
    expect(h.masterCalendarProps).toEqual({
      businessId: BIZ,
      staffId: undefined,
      statuses: undefined,
      allowedSourceIds: undefined,
    });
  });

  it("maps CONFIRMED status and TodayStrip onViewStaffLoad directly into calendar filters", async () => {
    await renderBookings();

    act(() => {
      h.onViewStaffLoad?.("stf_marcus");
    });
    expect(h.todayStripBookings.map((b) => b.id)).toEqual(["bk_2", "bk_3"]);
    expect(h.masterCalendarProps?.staffId).toBe("stf_marcus");

    fireEvent.click(screen.getByRole("button", { name: /filters/i }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmed" }));
    expect(h.todayStripBookings).toEqual([]);
    expect(h.masterCalendarProps?.statuses).toEqual(["CONFIRMED"]);
  });
});
