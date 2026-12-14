/**
 * FU-ATLAS-SCHEDULE-FILTERS-INERT: MasterCalendar controlled filter props
 * (staffId, statuses, allowedSourceIds) flow to fetchCalendarEvents and filter rendered events.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import type { CalendarEvent } from "@/lib/client";

const BIZ = "biz_mc_filters";

const h = vi.hoisted(() => ({
  fetchCalls: [] as Array<{ businessId: string; filters: Record<string, unknown> }>,
  eventsFixture: [] as CalendarEvent[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/bookings",
  useSearchParams: () => new URLSearchParams("view=agenda"),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("../event-drawer", () => ({ CalendarEventDrawer: () => null }));
vi.mock("../create-event-dialog", () => ({ CreateEventDialog: () => null }));
vi.mock("../filter-sidebar", () => ({ FilterSidebar: () => null }));
vi.mock("../time-intelligence-rail", () => ({ TimeIntelligenceRail: () => null }));
vi.mock("@/lib/client", async (orig) => {
  const real = await orig<typeof import("@/lib/client")>();
  const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
  return {
    ...real,
    fetchCalendarEvents: (businessId: string, filters: Record<string, unknown>) => {
      h.fetchCalls.push({ businessId, filters });
      return ok({ events: h.eventsFixture });
    },
    fetchCalendarConflicts: () => ok({ conflicts: [] }),
  };
});

import { MasterCalendar } from "../master-calendar";

const baseEvent = {
  businessId: BIZ,
  description: null,
  type: "BOOKING" as const,
  module: "BOOKINGS" as const,
  startAt: new Date().toISOString(),
  endAt: new Date(Date.now() + 3600000).toISOString(),
  allDay: false,
  timezone: "America/Port_of_Spain",
  priority: "NORMAL" as const,
  color: null,
  visibility: "TEAM" as const,
  sourceType: "BOOKING",
  sourceUrl: null,
  contactId: null,
  assigneeId: null,
  amount: null,
  currency: "TTD",
  meta: null,
  syncStatus: "LOCAL",
  googleEventId: null,
  googleCalendarId: null,
  lastSyncedAt: null,
  syncError: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

beforeEach(() => {
  h.fetchCalls = [];
  h.eventsFixture = [
    { ...baseEvent, id: "ev_1", title: "Haircut — Ana", sourceId: "bk_1", staffId: "stf_ana", status: "CONFIRMED" },
    { ...baseEvent, id: "ev_2", title: "Color — Marcus", sourceId: "bk_2", staffId: "stf_marcus", status: "TENTATIVE" },
    { ...baseEvent, id: "ev_3", title: "Haircut — Marcus", sourceId: "bk_3", staffId: "stf_marcus", status: "COMPLETED" },
  ];
});

afterEach(() => {
  cleanup();
});

describe("MasterCalendar controlled filter props", () => {
  it("forwards staffId and statuses to fetchCalendarEvents and enforces allowedSourceIds client-side", async () => {
    render(
      <MasterCalendar
        businessId={BIZ}
        scopeModule={["BOOKINGS"]}
        scopeTypes={["BOOKING"]}
        staffId="stf_marcus"
        statuses={["TENTATIVE"]}
        allowedSourceIds={["bk_2"]}
        compact
        hideRail
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Color — Marcus")).toBeInTheDocument();
    });

    expect(h.fetchCalls.length).toBeGreaterThan(0);
    const lastCall = h.fetchCalls[h.fetchCalls.length - 1];
    expect(lastCall.filters.staffId).toBe("stf_marcus");
    expect(lastCall.filters.statuses).toEqual(["TENTATIVE"]);

    expect(screen.queryByText("Haircut — Ana")).toBeNull();
    expect(screen.queryByText("Haircut — Marcus")).toBeNull();
  });
});
