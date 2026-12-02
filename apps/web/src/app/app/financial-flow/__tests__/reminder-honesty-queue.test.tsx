/**
 * FU-REMINDER-HONESTY (web half): the AR Clerk Queue on Money > Overview (/app/financial-flow) offers "Remind" only
 * for an invoice that can be reminded (canRemindInvoice: SENT, OVERDUE, PARTIALLY_PAID, the server's
 * REMINDABLE_INVOICE_STATUSES). The queue's items are flow signals: some name the invoice and its status at the time
 * (invoice.sent / .overdue / .void / .paid carry payload.invoice), the overdue watcher names only payload.invoiceId
 * (and also queues never-issued PENDING invoices). The page reads the invoice's current status
 * (GET /commerce/businesses/:b/invoices/:id) and offers Remind only when that status, or the one the signal recorded
 * while the read has not answered, is remindable; when it is not, the item says why instead of offering a button the
 * server refuses with a 409. An item that names no invoice offers no Remind (it did nothing when pressed).
 *
 *   RH-Q01  a paid invoice (the signal's own status) offers no Remind and says why
 *   RH-Q02  the overdue watcher's PENDING invoice (current status read) offers no Remind and says why
 *   RH-Q03  a signal recorded as SENT whose invoice is now PAID offers no Remind (the current status wins)
 *   RH-Q04  an OVERDUE invoice offers Remind, and pressing it sends the reminder
 *   RH-Q05  an item that names no invoice offers no Remind
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { clickAndSettle, settle } from "@/test/settle";

vi.setConfig({ testTimeout: 20_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/financial-flow",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_rh_1" }));

const apiPostMock = vi.fn();
const invoiceStatusById: Record<string, string> = {};
const apiGetMock = vi.fn(async (path: string) => {
  const m = /^\/commerce\/businesses\/biz_rh_1\/invoices\/([^/?]+)$/.exec(path);
  if (m && invoiceStatusById[m[1]]) return { data: { id: m[1], status: invoiceStatusById[m[1]] }, error: null };
  return { data: null, error: null };
});
vi.mock("@/lib/api", () => ({
  apiGet: (path: string) => apiGetMock(path),
  apiPost: (...args: unknown[]) => apiPostMock(...args),
}));
vi.mock("@/lib/api/finance", () => ({
  fetchReserveBuckets: vi.fn(async () => ({ data: { items: [] }, error: null })),
  createReserveBucket: vi.fn(),
  deleteReserveBucket: vi.fn(),
}));

const fetchRoleFlowQueueMock = vi.fn();
const resolveFlowSignalMock = vi.fn();
vi.mock("@/lib/api/flow-signal", () => ({
  fetchRoleFlowQueue: (...args: unknown[]) => fetchRoleFlowQueueMock(...args),
  resolveFlowSignal: (...args: unknown[]) => resolveFlowSignalMock(...args),
}));

function signal(id: string, title: string, type: string, payload: Record<string, unknown>) {
  return {
    id,
    businessId: "biz_rh_1",
    flows: ["FINANCIAL"],
    source: "commerce",
    type,
    title,
    summary: "",
    occurredAt: "2026-11-10T10:00:00.000Z",
    status: "ACTION_REQUIRED",
    importance: "HIGH",
    payload,
    tags: [],
    createdAt: "2026-11-10T10:00:00.000Z",
    updatedAt: "2026-11-10T10:00:00.000Z",
  };
}

async function renderQueue(items: unknown[]) {
  fetchRoleFlowQueueMock.mockResolvedValue({ data: { items }, error: null });
  const { default: FinancialFlowPage } = await import("../page");
  render(<FinancialFlowPage />);
  const first = items[0] as { title: string };
  await waitFor(() => expect(screen.getByText(first.title)).toBeTruthy());
  await settle(30);
}

function remindButtons() {
  return screen.queryAllByRole("button", { name: /Remind/ });
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(invoiceStatusById)) delete invoiceStatusById[k];
});
afterEach(() => cleanup());

describe("Financial Flow: AR Clerk Queue offers Remind only for a remindable invoice (FU-REMINDER-HONESTY)", () => {
  it("RH-Q01 a paid invoice (the signal's own status) offers no Remind and says why", async () => {
    await renderQueue([signal("sig_paid", "Invoice Paid: Invoice inv_paid", "invoice.paid", { invoice: { id: "inv_paid", status: "PAID" } })]);
    expect(remindButtons()).toHaveLength(0);
    expect(screen.getByText(/No reminder: this invoice is PAID/)).toBeTruthy();
  });

  it("RH-Q02 the overdue watcher's PENDING invoice (current status read) offers no Remind and says why", async () => {
    invoiceStatusById.inv_pending = "PENDING";
    await renderQueue([signal("sig_pending", "Invoice Overdue: Invoice inv_pend", "invoice.overdue", { invoiceId: "inv_pending" })]);
    await waitFor(() => expect(screen.getByText(/No reminder: this invoice is PENDING/)).toBeTruthy());
    expect(remindButtons()).toHaveLength(0);
    expect(apiGetMock).toHaveBeenCalledWith("/commerce/businesses/biz_rh_1/invoices/inv_pending");
  });

  it("RH-Q03 a signal recorded as SENT whose invoice is now PAID offers no Remind (the current status wins)", async () => {
    invoiceStatusById.inv_now_paid = "PAID";
    await renderQueue([
      signal("sig_sent", "Invoice Sent: Invoice inv_now", "invoice.sent", { invoice: { id: "inv_now_paid", status: "SENT" } }),
    ]);
    await waitFor(() => expect(screen.getByText(/No reminder: this invoice is PAID/)).toBeTruthy());
    expect(remindButtons()).toHaveLength(0);
  });

  it("RH-Q04 an OVERDUE invoice offers Remind, and pressing it sends the reminder", async () => {
    invoiceStatusById.inv_over = "OVERDUE";
    apiPostMock.mockResolvedValue({ data: { delivered: true, channel: "email" }, error: null });
    resolveFlowSignalMock.mockResolvedValue({ data: { status: "RESOLVED" }, error: null });
    await renderQueue([signal("sig_over", "Invoice Overdue: Invoice inv_over", "invoice.overdue", { invoiceId: "inv_over" })]);
    const buttons = remindButtons();
    expect(buttons).toHaveLength(1);
    expect(screen.queryByText(/No reminder:/)).toBeNull();
    await clickAndSettle(buttons[0]);
    expect(apiPostMock).toHaveBeenCalledWith({ path: "/commerce/businesses/biz_rh_1/invoices/inv_over/send-reminder", body: {} });
  });

  it("RH-Q05 an item that names no invoice offers no Remind", async () => {
    await renderQueue([signal("sig_none", "Invoice Created", "invoice.created", {})]);
    expect(remindButtons()).toHaveLength(0);
  });
});
