/**
 * FU-CAL-DRAWER-REFRESH:
 * A status change from the calendar booking drawer must notify the parent host so:
 * 1. CalendarPage re-fetches `/temporal/businesses/:id/overview` and updates its metric strip.
 * 2. BookingsPage passes `onChanged` to embedded MasterCalendar so TodayStrip and metrics refresh.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const BIZ = "biz_cal_refresh";

const h = vi.hoisted(() => ({
  overviewCalls: 0,
  statsBookings: 2,
  drawerOnChanged: null as (() => void) | null,
  apiGet: vi.fn(),
}));

const mockRouter = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };
const mockSearchParams = new URLSearchParams("view=agenda");

vi.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  usePathname: () => "/app/calendar",
  useSearchParams: () => mockSearchParams,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: async () => BIZ,
  getStoredBusinessId: () => BIZ,
}));
vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => h.apiGet(...args),
}));
vi.mock("../event-drawer", () => ({
  CalendarEventDrawer: (props: { onChanged?: () => void }) => {
    h.drawerOnChanged = props.onChanged ?? null;
    return (
      <button type="button" onClick={() => props.onChanged?.()}>
        Trigger drawer status change
      </button>
    );
  },
}));
vi.mock("../create-event-dialog", () => ({ CreateEventDialog: () => null }));
vi.mock("../filter-sidebar", () => ({ FilterSidebar: () => null }));
vi.mock("../time-intelligence-rail", () => ({ TimeIntelligenceRail: () => null }));
vi.mock("@/lib/client", async (orig) => {
  const real = await orig<typeof import("@/lib/client")>();
  const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
  return {
    ...real,
    fetchCalendarEvents: () => ok({ events: [] }),
    fetchCalendarConflicts: () => ok({ conflicts: [] }),
  };
});

import CalendarPage from "../page";
import { MasterCalendar } from "../master-calendar";

beforeEach(() => {
  h.overviewCalls = 0;
  h.statsBookings = 2;
  h.drawerOnChanged = null;
  h.apiGet.mockImplementation(async (path: string) => {
    if (path === `/temporal/businesses/${BIZ}/overview`) {
      h.overviewCalls += 1;
      return {
        data: {
          today: { bookings: h.statsBookings, tasksDue: 1, tasksOverdue: 0, events: 3 },
          upcoming: { pendingBookings: 1, confirmedBookings: 1, activeProjects: 0, blockedTasks: 0 },
          capacity: { staffCount: 2, utilizationPct: h.statsBookings * 20 },
        },
        error: null,
      };
    }
    return { data: null, error: null };
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FU-CAL-DRAWER-REFRESH: calendar drawer status changes refresh parent strip and metrics", () => {
  it("MasterCalendar invokes parent onChanged when CalendarEventDrawer reports a change", async () => {
    const onChanged = vi.fn();
    render(<MasterCalendar businessId={BIZ} onChanged={onChanged} compact hideRail />);
    const btn = await screen.findByRole("button", { name: "Trigger drawer status change" });
    await waitFor(() => expect(screen.queryByText(/loading/i)).toBeNull());
    fireEvent.click(btn);
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(/loading/i)).toBeNull());
  });

  it("CalendarPage refreshes its overview metric strip when the booking drawer changes status", async () => {
    render(<CalendarPage />);
    await waitFor(() => expect(h.overviewCalls).toBe(1));
    expect(await screen.findByText("40%")).toBeInTheDocument();

    h.statsBookings = 3;
    fireEvent.click(screen.getByRole("button", { name: "Trigger drawer status change" }));

    await waitFor(() => expect(h.overviewCalls).toBe(2));
    expect(await screen.findByText("60%")).toBeInTheDocument();
  });

  it("BookingsPage passes an onChanged refresh callback into its embedded MasterCalendar", () => {
    const src = readFileSync(resolve(__dirname, "../../bookings/page.tsx"), "utf8");
    const idx = src.indexOf("<MasterCalendar");
    expect(idx).toBeGreaterThan(-1);
    const snippet = src.slice(idx, idx + 500);
    expect(snippet).toMatch(/onChanged=\{/);
  });
});
