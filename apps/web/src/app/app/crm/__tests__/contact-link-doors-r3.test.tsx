/**
 * FU-CONTACTS-OPEN-DOORS round 3 (board P347; review A of 70b104c6, items A and D).
 *
 *   LD-12b pin         the booking drawer's "Open Client" names the joined contact's page (contact.id), not the
 *                      booking's own contactId (using selectedBooking.contactId survived: LD-12's fixture had them equal)
 *   LD-14  RED-BEFORE  (A, LOW, a missed dead door) Automations > Execution log's "Open Related Record" on a client or a
 *                      contact opens /app/crm/contacts/<id, encoded> (it set window.location to /app/clients/<id>, a
 *                      route that does not exist, and a contact fell through to /app/<id>)
 *   LD-15  RED-BEFORE  (A) a record with no page of its own in the app (a playbook, today the feed's only kind, and the
 *                      quote, booking and project the map named: none has a per-record page) shows no "Open Related
 *                      Record" (it went to /app/<id>, or /app/quotes/<id> and the rest: each a 404)
 *   R4 (review A of e1131f93, LOW): an invoice and an expense do have a page (/app/commerce/invoices/<id>,
 *   /app/expenses/<id>), which LD-15 had pinned as button-less: they move to LD-14, opening it (RED-BEFORE at
 *   e1131f93). NIT: LD-15 now checks the row is open ("Execution Trace", shown only in an open row) before it checks
 *   there is no button (a row that never opened passed).
 *
 * LD-13 (contact-link-doors-r2.test.tsx) is widened in place: no source file links to /app/clients or /app/contacts at
 * all (neither route exists), not only the two old forms.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/app/automations",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: () => {} }) }));
vi.mock("../../commerce/components/time-log-widget", () => ({ TimeLogWidget: () => null }));
const feed = vi.hoisted(() => ({ fetchActivityFeed: vi.fn() }));
vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), fetchActivityFeed: feed.fetchActivityFeed }));

import BookingDetailDrawer from "../../bookings/components/booking-detail-drawer";
import { ExecutionLog, relatedRecordHref } from "../../automations/components/execution-log";
import type { ActivityItem } from "@/lib/client";

/** An id with characters a path segment must encode. */
const ODD = "c ld/ada#1";
const ODD_PATH = `/app/crm/contacts/${encodeURIComponent(ODD)}`;

beforeEach(() => {
  nav.router.push.mockClear();
  feed.fetchActivityFeed.mockReset();
});
afterEach(() => {
  cleanup();
});

function item(entityType: string, entityId: string): ActivityItem {
  return {
    id: `act_${entityType}`, module: "automation", action: "executed", entityType, entityId,
    title: `Ran for a ${entityType}`, tone: "success", createdAt: "2026-11-28T12:00:00.000Z",
  };
}

/** The execution log with one item, its row opened. */
async function openRow(entry: ActivityItem) {
  feed.fetchActivityFeed.mockImplementation(async (_b: string, opts?: { module?: string }) =>
    ({ data: opts?.module === "automation" ? [entry] : [], error: null }));
  render(<ExecutionLog businessId="biz_ld3" />);
  fireEvent.click(await screen.findByText(entry.title, {}, { timeout: 4000 }));
}

describe("FU-CONTACTS-OPEN-DOORS round 3: the link doors (review A, items A and D)", () => {
  it("LD-12b pin: Open Client names the joined contact's page, not the booking's own contactId", () => {
    render(
      <BookingDetailDrawer
        selectedBooking={{
          id: "bk_ld3", startTime: "2026-11-20T14:00:00.000Z", endTime: "2026-11-20T15:00:00.000Z", status: "CONFIRMED",
          // The booking's contactId is a stale id; the joined contact is the one the drawer shows.
          contactId: "c_stale_id", contact: { id: ODD, firstName: "Ada", lastName: "Byron", email: null, phone: null },
        }}
        onClose={vi.fn()}
        onStatusChange={vi.fn()}
        onSyncCalendar={vi.fn()}
        calendarConnected={false}
      />,
    );
    expect(screen.getByRole("link", { name: /open client/i }).getAttribute("href")).toBe(ODD_PATH);
  });

  it.each([
    ["client", ODD_PATH],
    ["contact", ODD_PATH],
    ["Client", ODD_PATH],
    // R4: at e1131f93 no button (LD-15 pinned them so); before that, window.location to /app/invoices/<id>, a 404.
    ["invoice", `/app/commerce/invoices/${encodeURIComponent(ODD)}`],
    ["Invoice", `/app/commerce/invoices/${encodeURIComponent(ODD)}`],
    ["expense", `/app/expenses/${encodeURIComponent(ODD)}`],
  ])("LD-14 RED-BEFORE: Open Related Record on a %s opens its page", async (kind, page) => {
    await openRow(item(kind, ODD));
    // At 70b104c6: window.location.href = "/app/clients/<id>" (client) or "/app/<id>" (contact), each a 404.
    fireEvent.click(await screen.findByRole("button", { name: /open related record/i }));
    expect(nav.router.push.mock.calls.map(([to]) => String(to))).toEqual([page]);
  });

  it.each([["playbook"], ["quote"], ["booking"], ["project"], ["something-else"], ["constructor"]])(
    "LD-15 RED-BEFORE: a %s, which has no page of its own in the app, shows no Open Related Record",
    async (kind) => {
      await openRow(item(kind, "rec_1"));
      // The row is open (R4 NIT: its trace shows only when it is), and the door to a page that does not exist is not offered.
      expect(await screen.findByText(/execution trace/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /open related record/i })).toBeNull();
      expect(nav.router.push).not.toHaveBeenCalled();
    },
  );

  it("LD-16 pin (review B): relatedRecordHref matches exact kinds only, and needs an id", () => {
    expect(relatedRecordHref("contact", undefined), "no id").toBeNull();
    expect(relatedRecordHref("contact", ""), "an empty id").toBeNull();
    for (const kind of ["contact_list", "contacts", "client-portal", "my_invoice", "expense_report"]) {
      expect(relatedRecordHref(kind, "rec_1"), kind).toBeNull();
    }
    expect(relatedRecordHref("CONTACT", "c 1")).toBe("/app/crm/contacts/c%201");
  });
});
