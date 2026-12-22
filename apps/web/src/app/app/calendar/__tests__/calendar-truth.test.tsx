/**
 * SWP-CALENDAR-TRUTH (BUG-066, BUG-120; journeys F6 and F7, JOURNEYS-RED-ROOT-CAUSE-2026-12-02 row C2).
 *
 * BUG-066: /app/calendar mounted a "temporal intelligence" panel of made-up statistics ("3.2x higher booking
 * conversion", "book at 78% rate") on every business, a new one included. It is unmounted.
 *
 * BUG-120: Schedule (/app/bookings) embeds MasterCalendar, whose click opens CalendarEventDrawer. For a booking that
 * drawer printed the raw contact and staff ids and offered only a generic "Mark done" / "Cancel event", so the owner
 * could not confirm, complete, mark no-show or cancel a booking that is not today. For a booking event the drawer now
 * reads the booking, names the customer and the staff member, and offers the booking's own status changes, each
 * written through the booking's status route (the same write the booking drawer makes). Cancel asks who cancelled
 * (FU-L-087, D-26, D-65, V1-84) and sends nothing until the owner chooses.
 *
 *   CT-01  RED-BEFORE  /app/calendar shows none of the panel's made-up figures
 *   CT-02  RED-BEFORE  a booking's drawer names the customer and the staff member and prints no raw id
 *   CT-03  RED-BEFORE  a pending booking's Confirm writes CONFIRMED through the booking's status route
 *   CT-04  RED-BEFORE  a confirmed booking offers Complete and No-show, each writing its status
 *   CT-05  RED-BEFORE  Cancel asks who cancelled; "The business cancelled" sends CANCELLED with cancelledBy BUSINESS
 *   CT-06  control     a non-booking event keeps the generic drawer and reads no booking
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, cleanup, act, fireEvent, within } from "@testing-library/react";

const BIZ = "biz_ct";
const CONTACT_ID = "cm4contactidabcdefghijklmn";
const STAFF_ID = "cm4staffidabcdefghijklmnop";

const h = vi.hoisted(() => ({
  bookings: [] as Array<Record<string, unknown>>,
  statusWrites: [] as Array<{ bookingId: string; status: string; businessId?: string; cancelledBy?: string }>,
  bookingReads: 0,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/workspace", async (orig) => ({
  ...(await orig<typeof import("@/lib/workspace")>()),
  refreshWorkspace: async () => BIZ,
  getStoredBusinessId: () => BIZ,
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children, metricStrip }: { children: ReactNode; metricStrip?: ReactNode }) => (
    <div>
      {metricStrip}
      {children}
    </div>
  ),
}));
vi.mock("../master-calendar", () => ({ MasterCalendar: () => <div>calendar</div> }));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  apiGet: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/lib/client", async (orig) => {
  const real = await orig<typeof import("@/lib/client")>();
  return {
    ...real,
    fetchBookings: vi.fn(async () => {
      h.bookingReads += 1;
      return { data: h.bookings, error: null };
    }),
    updateBookingStatus: vi.fn(async (bookingId: string, status: string, businessId?: string, cancelledBy?: string) => {
      h.statusWrites.push({ bookingId, status, businessId, cancelledBy });
      const b = h.bookings.find((x) => x.id === bookingId);
      if (b) b.status = status;
      return { data: b ?? null, error: null };
    }),
    patchCalendarEvent: vi.fn(async () => ({ data: null, error: null })),
    cancelCalendarEvent: vi.fn(async () => ({ data: null, error: null })),
  };
});

import CalendarPage from "../page";
import { CalendarEventDrawer } from "../event-drawer";
import type { CalendarEvent } from "@/lib/client";

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

function booking(status: string) {
  return {
    id: "bk_ct_1",
    businessId: BIZ,
    status,
    startTime: "2026-12-05T15:00:00.000Z",
    endTime: "2026-12-05T16:00:00.000Z",
    serviceId: "svc_ct",
    staffId: STAFF_ID,
    contactId: CONTACT_ID,
    contact: { id: CONTACT_ID, firstName: "Yara", lastName: "Mohammed", email: "yara@example.test", phone: null },
    staff: { id: STAFF_ID, name: "Kezia Ramdial" },
    service: { id: "svc_ct", name: "Consultation", durationMins: 60, price: 120 },
  };
}

function event(over: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: "evt_ct_1",
    businessId: BIZ,
    title: "Consultation",
    description: null,
    type: "BOOKING",
    module: "BOOKINGS",
    startAt: "2026-12-05T15:00:00.000Z",
    endAt: "2026-12-05T16:00:00.000Z",
    allDay: false,
    timezone: "America/Port_of_Spain",
    status: "SCHEDULED",
    priority: "NORMAL",
    color: null,
    visibility: "PRIVATE",
    sourceType: "booking",
    sourceId: "bk_ct_1",
    sourceUrl: null,
    contactId: CONTACT_ID,
    staffId: STAFF_ID,
    assigneeId: null,
    amount: 120,
    currency: "TTD",
    meta: null,
    syncStatus: "NOT_SYNCED",
    googleEventId: null,
    googleCalendarId: null,
    lastSyncedAt: null,
    syncError: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  } as CalendarEvent;
}

async function openDrawer(ev: CalendarEvent, onChanged = vi.fn()) {
  render(<CalendarEventDrawer open businessId={BIZ} event={ev} onClose={vi.fn()} onChanged={onChanged} />);
  await settle();
  await settle();
  return screen.getByRole("dialog");
}

beforeEach(() => {
  h.bookings = [];
  h.statusWrites = [];
  h.bookingReads = 0;
});
afterEach(() => {
  cleanup();
});

describe("SWP-CALENDAR-TRUTH: the calendar tells the truth", () => {
  it("CT-01 /app/calendar shows none of the temporal panel's made-up figures (BUG-066)", async () => {
    render(<CalendarPage />);
    await settle();
    await settle();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/3\.2x/);
    expect(text).not.toMatch(/78%/);
    expect(text).not.toMatch(/Peak Conversion Window/i);
  });

  it("CT-02 a booking's drawer names the customer and the staff member and prints no raw id (BUG-120, F6)", async () => {
    h.bookings = [booking("PENDING")];
    const dialog = await openDrawer(event());
    expect(within(dialog).getAllByText(/Yara Mohammed/).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/Kezia Ramdial/).length).toBeGreaterThan(0);
    const text = dialog.textContent ?? "";
    expect(text).not.toContain(CONTACT_ID);
    expect(text).not.toContain(STAFF_ID);
    expect(text.match(/\bc[a-z0-9]{20,}\b/g) ?? []).toEqual([]);
  });

  it("CT-03 a pending booking's Confirm writes CONFIRMED through the booking's status route (F7a)", async () => {
    h.bookings = [booking("PENDING")];
    const onChanged = vi.fn();
    const dialog = await openDrawer(event(), onChanged);
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /^confirm$/i })); });
    await settle();
    expect(h.statusWrites).toEqual([{ bookingId: "bk_ct_1", status: "CONFIRMED", businessId: BIZ, cancelledBy: undefined }]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("CT-04 a confirmed booking offers Complete and No-show, each writing its status (F7a, F7d)", async () => {
    h.bookings = [booking("CONFIRMED")];
    let dialog = await openDrawer(event());
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /^complete$/i })); });
    await settle();
    expect(h.statusWrites.at(-1)).toMatchObject({ bookingId: "bk_ct_1", status: "COMPLETED" });
    cleanup();

    h.bookings = [booking("CONFIRMED")];
    dialog = await openDrawer(event());
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /^no.?show$/i })); });
    await settle();
    expect(h.statusWrites.at(-1)).toMatchObject({ bookingId: "bk_ct_1", status: "NO_SHOW" });
  });

  it("CT-05 Cancel asks who cancelled and sends nothing until the owner chooses (F7c, F7e; D-26, D-65, V1-84)", async () => {
    h.bookings = [booking("CONFIRMED")];
    const dialog = await openDrawer(event());
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /^cancel$/i })); });
    await settle();
    expect(h.statusWrites, "nothing is sent before the owner says who cancelled").toEqual([]);
    const confirmCancel = within(dialog).getByRole("button", { name: /^confirm cancel$/i });
    expect(confirmCancel).toBeDisabled();
    await act(async () => { fireEvent.click(within(dialog).getByRole("radio", { name: /the business cancelled/i })); });
    await act(async () => { fireEvent.click(confirmCancel); });
    await settle();
    expect(h.statusWrites).toEqual([{ bookingId: "bk_ct_1", status: "CANCELLED", businessId: BIZ, cancelledBy: "BUSINESS" }]);
  });

  it("CT-06 control: a non-booking event keeps the generic drawer and reads no booking", async () => {
    const dialog = await openDrawer(event({ type: "PROJECT_TASK", module: "PROJECTS", sourceType: "project_task", sourceId: "task_1", contactId: null, staffId: null }));
    expect(h.bookingReads).toBe(0);
    expect(within(dialog).getByRole("button", { name: /mark done/i })).toBeInTheDocument();
  });

  it("CT-07 (FU-CAL-CANCEL-QUESTION): closing and reopening the same booking clears the cancel question and earlier choice", async () => {
    h.bookings = [booking("CONFIRMED")];
    const ev = event();
    const { rerender } = render(<CalendarEventDrawer open businessId={BIZ} event={ev} onClose={vi.fn()} onChanged={vi.fn()} />);
    await settle();
    await settle();

    let dialog = screen.getByRole("dialog");
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /^cancel$/i })); });
    await act(async () => { fireEvent.click(within(dialog).getByRole("radio", { name: /the customer cancelled/i })); });
    expect((within(dialog).getByRole("radio", { name: /the customer cancelled/i }) as HTMLInputElement).checked).toBe(true);

    // Close and reopen the exact same booking (same sourceId).
    rerender(<CalendarEventDrawer open={false} businessId={BIZ} event={ev} onClose={vi.fn()} onChanged={vi.fn()} />);
    await settle();
    rerender(<CalendarEventDrawer open businessId={BIZ} event={ev} onClose={vi.fn()} onChanged={vi.fn()} />);
    await settle();
    await settle();

    dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("radiogroup", { name: /who cancelled/i })).toBeNull();
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /^cancel$/i })); });
    const radios = within(dialog).getAllByRole("radio") as HTMLInputElement[];
    expect(radios.every((r) => !r.checked), "reopened booking must start with neither initiator selected").toBe(true);
    expect(within(dialog).getByRole("button", { name: /^confirm cancel$/i })).toBeDisabled();
  });

  it("CT-08 (FU-CAL-CANCEL-QUESTION): the cancel question renders inside the footer alongside the Cancel button, not inside the scrolling body", async () => {
    h.bookings = [booking("CONFIRMED")];
    const dialog = await openDrawer(event());
    const cancelBtn = within(dialog).getByRole("button", { name: /^cancel$/i });
    await act(async () => { fireEvent.click(cancelBtn); });
    await settle();

    const group = within(dialog).getByRole("radiogroup", { name: /who cancelled/i });
    const scrollBody = dialog.querySelector(".overflow-y-auto");
    expect(scrollBody, "SideSheet renders a scrolling body").toBeTruthy();
    expect(scrollBody!.contains(group), "cancel question must not sit inside the scrolling body").toBe(false);
    const footerEl = cancelBtn.closest(".border-t");
    expect(footerEl, "Cancel button sits inside the SideSheet footer").toBeTruthy();
    expect(footerEl!.contains(group), "cancel question must sit inside the same footer as Cancel").toBe(true);
  });
});
