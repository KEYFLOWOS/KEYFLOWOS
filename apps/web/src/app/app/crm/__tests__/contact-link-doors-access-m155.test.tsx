/**
 * Wave M155 security review MINOR (D-100, D-303): a door is offered only to a member whose access opens the page.
 *
 * Automations > Execution log's "Open Related Record" (an invoice, an expense, a client or contact) and the booking
 * drawer's "Open Client" were shown to every member, so one with no access to the record's module got a button to a
 * page that refuses them. The nav's rule applies (canOpenModule): hidden on a known 'none' for the page's module
 * (invoices: revenue; expenses: expenses; contacts: crm); an unknown level hides nothing, and the server still refuses.
 *
 *   LDA-01  RED-BEFORE  revenue 'none': no Open Related Record on an invoice
 *   LDA-02  RED-BEFORE  expenses 'none': none on an expense
 *   LDA-03  RED-BEFORE  crm 'none': none on a client or contact, and no Open Client in the booking drawer
 *   LDA-05  RED-BEFORE  (round 2, security MAJOR) Reports > Revenue by Contact: with crm 'none' a row is not a door
 *                       (no pointer, a click opens nothing); with crm open, or unknown, it opens the customer's page
 *   LDA-04  pin         the levels allow (or are unknown): each door is offered and opens its page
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
const feed = vi.hoisted(() => ({ fetchActivityFeed: vi.fn(), fetchRevenueReport: vi.fn() }));
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  fetchActivityFeed: feed.fetchActivityFeed,
  fetchRevenueReport: feed.fetchRevenueReport,
}));
const access = vi.hoisted(() => ({ levels: null as Record<string, "none" | "read" | "write" | "admin"> | null }));
vi.mock("@/hooks/use-app-layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-app-layout")>()),
  useMemberModuleLevels: () => access.levels,
}));

import BookingDetailDrawer from "../../bookings/components/booking-detail-drawer";
import { ExecutionLog } from "../../automations/components/execution-log";
import { RevenueReportsView } from "../../reports/components/revenue-reports-view";
import { settle } from "@/test/settle";
import type { ActivityItem } from "@/lib/client";

beforeEach(() => {
  nav.router.push.mockClear();
  feed.fetchActivityFeed.mockReset();
  access.levels = null;
});
afterEach(() => {
  cleanup();
});

function item(entityType: string): ActivityItem {
  return {
    id: `act_${entityType}`, module: "automation", action: "executed", entityType, entityId: "rec_1",
    title: `Ran for a ${entityType}`, tone: "success", createdAt: "2026-11-28T12:00:00.000Z",
  };
}

async function openRow(entry: ActivityItem) {
  feed.fetchActivityFeed.mockImplementation(async (_b: string, opts?: { module?: string }) =>
    ({ data: opts?.module === "automation" ? [entry] : [], error: null }));
  render(<ExecutionLog businessId="biz_lda" />);
  fireEvent.click(await screen.findByText(entry.title, {}, { timeout: 4000 }));
  await screen.findByText(/execution trace/i);
}

function renderDrawer() {
  render(
    <BookingDetailDrawer
      selectedBooking={{
        id: "bk_lda", startTime: "2026-11-20T14:00:00.000Z", endTime: "2026-11-20T15:00:00.000Z", status: "CONFIRMED",
        contactId: "c_1", contact: { id: "c_1", firstName: "Ada", lastName: "Byron", email: null, phone: null },
      }}
      onClose={vi.fn()}
      onStatusChange={vi.fn()}
      onSyncCalendar={vi.fn()}
      calendarConnected={false}
    />,
  );
}

describe("Wave M155 MINOR: a door only for a member whose access opens its page", () => {
  it.each([
    ["LDA-01", "invoice", "revenue"],
    ["LDA-02", "expense", "expenses"],
    ["LDA-03", "client", "crm"],
    ["LDA-03", "contact", "crm"],
  ])("%s RED-BEFORE: %s with %s 'none': no Open Related Record", async (_id, kind, module) => {
    access.levels = { crm: "admin", revenue: "admin", expenses: "admin", automations: "admin", [module]: "none" };
    await openRow(item(kind));
    expect(screen.queryByRole("button", { name: /open related record/i })).toBeNull();
  });

  it("LDA-03 RED-BEFORE: crm 'none': no Open Client in the booking drawer", () => {
    access.levels = { crm: "none", bookings: "admin" };
    renderDrawer();
    expect(screen.queryByRole("link", { name: /open client/i })).toBeNull();
  });

  it.each([
    ["invoice", "/app/commerce/invoices/rec_1", { revenue: "read" }],
    ["expense", "/app/expenses/rec_1", { expenses: "read" }],
    ["contact", "/app/crm/contacts/rec_1", { crm: "read" }],
    ["invoice", "/app/commerce/invoices/rec_1", null],
  ] as const)("LDA-04 pin: %s is offered and opens %s (levels %j)", async (kind, page, levels) => {
    access.levels = levels ? { ...levels } : null;
    await openRow(item(kind));
    fireEvent.click(screen.getByRole("button", { name: /open related record/i }));
    expect(nav.router.push.mock.calls.map(([to]) => String(to))).toEqual([page]);
  });

  async function byContactRow() {
    feed.fetchRevenueReport.mockResolvedValue({
      data: { currency: "TTD", totalRevenue: 500, rows: [{ contactId: "c_1", name: "Ada Byron", revenue: 500, invoiceCount: 2, avgInvoice: 250, lastPaymentAt: "2026-11-28T00:00:00.000Z" }] },
      error: null,
    });
    render(<RevenueReportsView businessId="biz_lda" initialPreset="by-contact" />);
    const row = (await screen.findByText("Ada Byron", {}, { timeout: 4000 })).closest("tr") as HTMLElement;
    await settle(20);
    return row;
  }

  it("LDA-05 RED-BEFORE: crm 'none': a Revenue by Contact row is not a door", async () => {
    access.levels = { crm: "none", revenue: "read", analytics: "read" };
    const row = await byContactRow();
    expect(row.className).not.toMatch(/cursor-pointer/);
    fireEvent.click(row);
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  it.each([[{ crm: "read", revenue: "read" }], [null]] as const)("LDA-05 pin: levels %j: a Revenue by Contact row opens the customer's page", async (levels) => {
    access.levels = levels ? { ...levels } : null;
    const row = await byContactRow();
    fireEvent.click(row);
    expect(nav.router.push.mock.calls.map(([to]) => String(to))).toEqual(["/app/crm/contacts/c_1"]);
  });

  it("LDA-04 pin: crm 'read': the booking drawer offers Open Client", () => {
    access.levels = { crm: "read", bookings: "read" };
    renderDrawer();
    expect(screen.getByRole("link", { name: /open client/i }).getAttribute("href")).toBe("/app/crm/contacts/c_1");
  });
});
