/**
 * FU-L-087 SWP-CALENDAR-TRUTH (RND-D-V1-JOURNEYS section 3.3), the cancel initiator: an owner's cancel from the
 * booking drawer says who cancelled, and the status POST carries it as `cancelledBy`.
 *
 * Defect at main 272b228c: lib/client.ts updateBookingStatus sent `{ status }` only, and the server reads a missing
 * initiator as a customer cancel (bookings.controller.ts, D-65). So an owner's Cancel on a booking holding a paid
 * deposit was recorded as a customer cancel and the deposit marked forfeited (D-26), even when the business cancelled.
 * The server half (a BUSINESS cancel keeps DEPOSIT_PAID and writes no forfeit row) is proven against a real database
 * in apps/server/test/booking-forfeit-event.integration.test.ts (FE-03).
 *
 * Mounted on the real bookings page, the real BookingDetailDrawer and the real lib/client.ts and lib/api.ts; only
 * global fetch is stood in for, so the assertion is on the request body the page sends. Today's strip is stubbed to a
 * button that opens the drawer on the booking (its own rendering is not under test).
 *
 *   BCI-01 RED-BEFORE  Cancel asks who cancelled (a labelled radio group, nothing chosen, Confirm disabled: no
 *                      request); choosing the business sends { status: 'CANCELLED', cancelledBy: 'BUSINESS' }
 *   BCI-02 RED-BEFORE  choosing the customer sends cancelledBy 'CUSTOMER'
 *   BCI-03 RED-BEFORE  "Keep booking" closes the question and sends nothing
 *   BCI-04 CONTROL     Complete sends { status: 'COMPLETED' } with no initiator
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, cleanup, act, fireEvent, within } from "@testing-library/react";

const BIZ = "biz_bci";
const BOOKING_ID = "bk_bci_1";

const h = vi.hoisted(() => ({
  ai: { aiHook: undefined, updateContext: () => {} },
  intelligence: { moduleCoverage: null, recommendations: [], loading: false, dismiss: () => {} },
}));

const BOOKING = {
  id: "bk_bci_1",
  status: "CONFIRMED",
  startTime: "2026-12-01T14:00:00.000Z",
  endTime: "2026-12-01T15:00:00.000Z",
  serviceId: "svc_1",
  staffId: "stf_1",
  contactId: "c_bci",
  contact: { id: "c_bci", firstName: "Rena", lastName: "Ali", email: null, phone: null },
  service: { id: "svc_1", name: "Fitting", duration: 60, price: 50 },
  staff: { id: "stf_1", name: "Ana" },
};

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
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-open-composer", () => ({ useOpenComposer: () => vi.fn() }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
vi.mock("@/hooks/use-graph-intelligence", () => ({ useGraphIntelligence: () => h.intelligence }));
vi.mock("../hooks/use-bookings-ai-hub", () => ({ useBookingsAiHub: () => h.ai }));
vi.mock("@/components/ui/workspace-shell", () => ({ WorkspaceShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("../../commerce/components/time-log-widget", () => ({ TimeLogWidget: () => null }));
vi.mock("../../calendar/master-calendar", () => ({ MasterCalendar: () => null }));
vi.mock("../components/today-strip", () => ({
  default: ({ bookings, onSelectBooking }: { bookings: Array<{ id: string }>; onSelectBooking: (b: unknown) => void }) => (
    <div>
      {bookings.map((b) => (
        <button key={b.id} type="button" onClick={() => onSelectBooking(b)}>
          open {b.id}
        </button>
      ))}
    </div>
  ),
}));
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
    // The page's reads; updateBookingStatus stays the real one.
    fetchBookings: () => ok([BOOKING]),
    fetchServices: () => ok([{ id: "svc_1", name: "Fitting", durationMins: 60, price: 50, currency: "TTD" }]),
    fetchStaff: () => ok([{ id: "stf_1", name: "Ana" }]),
    fetchContacts: () => ok({ contacts: [], nextCursor: null, hasMore: false }),
    getCalendarStatus: () => ok({ connected: false }),
    fetchBookingStats: () => ok(null),
    fetchScheduleHealth: () => ok(null),
    fetchOrgUnits: () => ok([]),
    getBusinessById: () => ok({ slug: "bci", businessHours: null }),
  };
});

import BookingsPage from "../page";

const fetchMock = vi.fn();
const STATUS_PATH = `/bookings/businesses/${BIZ}/bookings/${BOOKING_ID}/status`;

/** The bodies of every status POST the page sent, parsed. */
function statusPosts(): Array<Record<string, unknown>> {
  return fetchMock.mock.calls
    .filter(([url, init]) => new URL(String(url), "http://localhost").pathname.endsWith(STATUS_PATH) && (init as RequestInit | undefined)?.method === "POST")
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));
}

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-bci");
  window.localStorage.setItem("kf_business_id", BIZ);
  window.history.replaceState({}, "", "/app/bookings");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: unknown, init?: RequestInit) => {
    if (new URL(String(url), "http://localhost").pathname.endsWith(STATUS_PATH)) {
      const sent = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ ...BOOKING, status: sent.status }), { status: 201, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

async function openDrawer() {
  render(<BookingsPage />);
  await settle();
  await settle();
  fireEvent.click(await screen.findByRole("button", { name: `open ${BOOKING_ID}` }));
  await settle();
  expect(screen.getByText("Booking Details")).toBeTruthy();
}

/** The drawer's Cancel action (the status button, not the reschedule form's). */
function cancelButton() {
  return screen.getByRole("button", { name: /^cancel$/i });
}

describe("FU-L-087 the owner's cancel says who cancelled", () => {
  it("BCI-01 RED-BEFORE: Cancel asks who cancelled; choosing the business sends cancelledBy BUSINESS", async () => {
    await openDrawer();
    fireEvent.click(cancelButton());
    await settle();

    const group = screen.getByRole("radiogroup", { name: /who cancelled/i });
    const business = within(group).getByRole("radio", { name: /the business/i }) as HTMLInputElement;
    const customer = within(group).getByRole("radio", { name: /the customer/i }) as HTMLInputElement;
    expect(business.checked, "nothing is chosen for the owner").toBe(false);
    expect(customer.checked).toBe(false);
    const confirm = screen.getByRole("button", { name: /confirm cancel/i }) as HTMLButtonElement;
    expect(confirm.disabled, "Confirm waits for a choice").toBe(true);
    fireEvent.click(confirm);
    await settle();
    expect(statusPosts(), "no request before a choice").toEqual([]);

    fireEvent.click(business);
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await settle();

    expect(statusPosts()).toEqual([{ status: "CANCELLED", cancelledBy: "BUSINESS" }]);
  });

  it("BCI-02 RED-BEFORE: choosing the customer sends cancelledBy CUSTOMER", async () => {
    await openDrawer();
    fireEvent.click(cancelButton());
    await settle();
    fireEvent.click(screen.getByRole("radio", { name: /the customer/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm cancel/i }));
    await settle();

    expect(statusPosts()).toEqual([{ status: "CANCELLED", cancelledBy: "CUSTOMER" }]);
  });

  it("BCI-03 RED-BEFORE: Keep booking closes the question and sends nothing", async () => {
    await openDrawer();
    fireEvent.click(cancelButton());
    await settle();
    fireEvent.click(screen.getByRole("radio", { name: /the business/i }));
    fireEvent.click(screen.getByRole("button", { name: /keep booking/i }));
    await settle();

    expect(screen.queryByRole("radiogroup", { name: /who cancelled/i })).toBeNull();
    expect(statusPosts()).toEqual([]);
  });

  it("BCI-04 CONTROL: Complete sends the status with no initiator", async () => {
    await openDrawer();
    fireEvent.click(screen.getByRole("button", { name: /complete/i }));
    await settle();

    expect(statusPosts()).toEqual([{ status: "COMPLETED" }]);
  });
});
