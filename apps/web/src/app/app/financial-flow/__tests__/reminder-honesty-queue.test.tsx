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
 *   RH-Q06  a reminder answered 200 { delivered: false } (no email on file) is not taken as sent: the item stays, is
 *           not cleared, and the queue says it was logged but not emailed
 *   RH-Q07  a reminder answered { delivered: true } clears the item as before, with no "not emailed" message
 *   RH-Q08  a member the server states has no revenue read makes no invoice reads
 *   RH-Q09  an invoice whose recorded status is VOID (terminal) is not read; a recorded PAID, an unknown or a
 *           remindable one is (FU-L-077: a refund reopens PAID, D-14, D-102)
 *   RH-Q10  the invoice reads run at most 6 at a time
 *   RH-Q11  a signal recorded as PAID whose invoice a refund reopened to SENT offers Remind (FU-L-077, RND-B 0b)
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
const access: { answer: unknown; invoiceReadDelayMs: number; inFlight: number; maxInFlight: number } = {
  answer: null,
  invoiceReadDelayMs: 0,
  inFlight: 0,
  maxInFlight: 0,
};
const INVOICE_READ = /^\/commerce\/businesses\/biz_rh_1\/invoices\/([^/?]+)$/;
const apiGetMock = vi.fn(async (path: string) => {
  if (path === "/identity/businesses/biz_rh_1/my-access") return { data: access.answer, error: null };
  const m = INVOICE_READ.exec(path);
  if (m) {
    access.inFlight += 1;
    access.maxInFlight = Math.max(access.maxInFlight, access.inFlight);
    if (access.invoiceReadDelayMs) await new Promise((resolve) => setTimeout(resolve, access.invoiceReadDelayMs));
    access.inFlight -= 1;
    if (invoiceStatusById[m[1]]) return { data: { id: m[1], status: invoiceStatusById[m[1]] }, error: null };
  }
  return { data: null, error: null };
});
function invoiceReads(): string[] {
  return apiGetMock.mock.calls.map((c) => c[0] as string).filter((p) => INVOICE_READ.test(p));
}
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
  Object.assign(access, { answer: null, invoiceReadDelayMs: 0, inFlight: 0, maxInFlight: 0 });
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

  it("RH-Q06 a 200 { delivered: false } (no email on file) is not taken as sent: the item stays and says it was not emailed", async () => {
    invoiceStatusById.inv_noemail = "OVERDUE";
    apiPostMock.mockResolvedValue({ data: { delivered: false }, error: null });
    resolveFlowSignalMock.mockResolvedValue({ data: { status: "RESOLVED" }, error: null });
    await renderQueue([signal("sig_noemail", "Invoice Overdue: Invoice inv_noemail", "invoice.overdue", { invoiceId: "inv_noemail" })]);
    await clickAndSettle(remindButtons()[0]);
    expect(apiPostMock).toHaveBeenCalledWith({ path: "/commerce/businesses/biz_rh_1/invoices/inv_noemail/send-reminder", body: {} });
    // Nothing was emailed: the item is not cleared as handled, and stays in the queue.
    expect(resolveFlowSignalMock).not.toHaveBeenCalled();
    expect(screen.getByText("Invoice Overdue: Invoice inv_noemail")).toBeTruthy();
    expect(screen.getByText(/logged but not emailed/i)).toBeTruthy();
    expect(screen.getByText(/no email on file/i)).toBeTruthy();
    expect(screen.queryByText(/reminder was sent/i)).toBeNull();
  });

  it("RH-Q07 a { delivered: true } reminder clears the item as before, with no 'not emailed' message", async () => {
    invoiceStatusById.inv_emailed = "OVERDUE";
    apiPostMock.mockResolvedValue({ data: { delivered: true, channel: "email" }, error: null });
    resolveFlowSignalMock.mockResolvedValue({ data: { status: "RESOLVED" }, error: null });
    await renderQueue([signal("sig_emailed", "Invoice Overdue: Invoice inv_emailed", "invoice.overdue", { invoiceId: "inv_emailed" })]);
    await clickAndSettle(remindButtons()[0]);
    expect(resolveFlowSignalMock).toHaveBeenCalledWith("biz_rh_1", "sig_emailed");
    expect(screen.queryByText(/not emailed/i)).toBeNull();
    expect(screen.queryByText(/could not be cleared/i)).toBeNull();
  });

  it("RH-Q08 a member the server states has no revenue read makes no invoice reads", async () => {
    access.answer = { modules: { revenue: "none", operations: "write" } };
    invoiceStatusById.inv_hidden = "PAID";
    await renderQueue([signal("sig_hidden", "Invoice Overdue: Invoice inv_hidden", "invoice.overdue", { invoiceId: "inv_hidden" })]);
    await settle(50);
    expect(apiGetMock).toHaveBeenCalledWith("/identity/businesses/biz_rh_1/my-access");
    expect(invoiceReads()).toEqual([]);
  });

  it("RH-Q09 a recorded VOID invoice is not read; a recorded PAID, an unknown or a remindable one is", async () => {
    access.answer = { modules: { revenue: "read" } };
    await renderQueue([
      signal("sig_p", "Invoice Paid: Invoice inv_p", "invoice.paid", { invoice: { id: "inv_p", status: "PAID" } }),
      signal("sig_v", "Invoice Void: Invoice inv_v", "invoice.void", { invoice: { id: "inv_v", status: "VOID" } }),
      signal("sig_s", "Invoice Sent: Invoice inv_s", "invoice.sent", { invoice: { id: "inv_s", status: "SENT" } }),
      signal("sig_u", "Invoice Overdue: Invoice inv_u", "invoice.overdue", { invoiceId: "inv_u" }),
    ]);
    await settle(50);
    expect([...invoiceReads()].sort()).toEqual([
      "/commerce/businesses/biz_rh_1/invoices/inv_p",
      "/commerce/businesses/biz_rh_1/invoices/inv_s",
      "/commerce/businesses/biz_rh_1/invoices/inv_u",
    ]);
  });

  it("RH-Q10 the invoice reads run at most 6 at a time", async () => {
    access.invoiceReadDelayMs = 20;
    const items = Array.from({ length: 15 }, (_, i) =>
      signal(`sig_c${i}`, `Invoice Overdue: Invoice inv_c${i}`, "invoice.overdue", { invoiceId: `inv_c${i}` }),
    );
    await renderQueue(items);
    await waitFor(() => expect(invoiceReads()).toHaveLength(15));
    await settle(100);
    expect(access.maxInFlight).toBeGreaterThan(0);
    expect(access.maxInFlight).toBeLessThanOrEqual(6);
  });

  it("RH-Q11 a signal recorded as PAID whose invoice a refund reopened to SENT offers Remind (FU-L-077)", async () => {
    access.answer = { modules: { revenue: "read" } };
    invoiceStatusById.inv_refunded = "SENT";
    apiPostMock.mockResolvedValue({ data: { delivered: true, channel: "email" }, error: null });
    resolveFlowSignalMock.mockResolvedValue({ data: { status: "RESOLVED" }, error: null });
    await renderQueue([
      signal("sig_refunded", "Invoice Paid: Invoice inv_refunded", "invoice.paid", { invoice: { id: "inv_refunded", status: "PAID" } }),
    ]);
    await waitFor(() => expect(remindButtons()).toHaveLength(1));
    expect(screen.queryByText(/No reminder: this invoice is PAID/)).toBeNull();
    expect(apiGetMock).toHaveBeenCalledWith("/commerce/businesses/biz_rh_1/invoices/inv_refunded");
    await clickAndSettle(remindButtons()[0]);
    expect(apiPostMock).toHaveBeenCalledWith({ path: "/commerce/businesses/biz_rh_1/invoices/inv_refunded/send-reminder", body: {} });
  });
});
