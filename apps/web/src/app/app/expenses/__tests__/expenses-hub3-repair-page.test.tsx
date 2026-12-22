/**
 * EXPENSES-HUB-3 repair round 1 (acceptance reviews at f6d3c2f0), the Expenses page and its data hook.
 *
 *   SEC-EXH3-1  a business switch with the page open: every figure of the old business goes, the page re-reads for
 *               the new one, late replies for the old one are dropped; the toolbar upload and the save use the
 *               page's own business (a receipt path of another business is never attached)
 *   SEC-EXH3-2  an ok read, then a refusal on refetch, clears the hook's data (not only the render gate)
 *   COR MINOR-2 the toolbar upload keeps the Drive copy the sheet's own photo makes
 *   COR MINOR-3 the Categories tab shows no trend the browser invented ("Spike +100%" on a prevTotal of 0)
 *   COR MINOR-5 page sums say "on this page"; "Missing receipts" is the server's count; no "Owner" column showing the
 *               vendor; no "Forecast risk this month"
 *   COR MINOR-7 a refused summary or budgets read shows no zeros for its block; no stored business is said, not spun
 *   COR MINOR-6 the Recurring builder opens only on a new click, not on every later visit to the tab
 *   COR MINOR-8 a member refused the expenses read is not offered Record bill or Add expense
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, renderHook, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import type { Expense } from "@/lib/client";

const ws = vi.hoisted(() => ({ bid: "biz_A" as string | null }));

const client = vi.hoisted(() => ({
  fetchExpenses: vi.fn(),
  fetchExpenseCategories: vi.fn(),
  fetchExpenseSummary: vi.fn(),
  fetchVendorAnalytics: vi.fn(),
  fetchExpenseBudgets: vi.fn(),
  fetchMarginAnalysis: vi.fn(),
  fetchProjects: vi.fn(),
  fetchServices: vi.fn(),
  fetchContacts: vi.fn(),
  deleteExpense: vi.fn(),
  updateExpense: vi.fn(),
  createExpense: vi.fn(),
  getExpenseExportUrl: vi.fn(() => "http://api.test/export.csv"),
  createExpenseCategory: vi.fn(),
  deleteExpenseCategory: vi.fn(),
  fetchRecurringExpenses: vi.fn(),
  createRecurringExpense: vi.fn(),
  updateRecurringExpense: vi.fn(),
  cancelRecurringExpense: vi.fn(),
  runRecurringExpenseNow: vi.fn(),
  extractReceipt: vi.fn(),
}));
const uploadFile = vi.hoisted(() => vi.fn());
const uploadToDrive = vi.hoisted(() => vi.fn(async (_req: Record<string, unknown>) => true));

vi.mock("@/lib/client", () => ({ ...client, PAYMENT_METHODS: [{ value: "cash", label: "Cash" }] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));
vi.mock("@/hooks/use-upload", () => ({ useUpload: () => ({ uploadFile, isUploading: false, progress: 0 }) }));
vi.mock("@/hooks/use-drive-upload", () => ({ useDriveUpload: () => ({ uploadToDrive }) }));
vi.mock("@/lib/api", () => ({ API_BASE: "http://api.test", getAuthHeaders: () => ({}) }));
vi.mock("@/lib/api/finance", () => ({ createBill: vi.fn(), payBill: vi.fn(), voidBill: vi.fn() }));
vi.mock("@/lib/workspace", () => ({
  BUSINESS_CHANGED_EVENT: "kf:business-changed",
  getCachedBusiness: () => (ws.bid ? { id: ws.bid, name: "Co", currency: "TTD", timezone: "America/Port_of_Spain" } : null),
  getStoredBusinessId: () => ws.bid,
}));

import { toast } from "sonner";
import ExpensesInboxPage from "../page";
import { useExpensesData } from "../components/use-expenses-data";
import { settle } from "@/test/settle";

const ok = <T,>(data: T) => ({ data, error: null });
const REFUSED = { data: null, error: "Insufficient permissions: expenses requires read access (you have none)", status: 403 };
const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";

function expense(over: Partial<Expense> = {}): Expense {
  return {
    id: "exp_a1",
    description: "Alpha rent",
    amount: 4321,
    currency: "TTD",
    date: "2026-11-20T00:00:00.000Z",
    vendor: "Alpha Landlord",
    paymentMethod: "cash",
    tags: [],
    isRecurring: false,
    status: "PAID",
    categoryId: null,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
    ...over,
  } as Expense;
}

function summary(total: number, extra: Record<string, unknown> = {}) {
  return { total, count: 1, byCategory: [], missingReceiptCount: 0, comparison: { prevTotal: 0, prevCount: 0, changePercent: 0, direction: "flat" }, ...extra };
}

/** Per-business answers: each business reads only its own rows. */
function booksFor(byBusiness: Record<string, { expenses: Expense[]; total: number }>) {
  client.fetchExpenses.mockImplementation(async (b: string) => ok({ data: byBusiness[b]?.expenses ?? [], total: byBusiness[b]?.expenses.length ?? 0, page: 1, limit: 20 }));
  client.fetchExpenseSummary.mockImplementation(async (b: string) => ok(summary(byBusiness[b]?.total ?? 0)));
}

beforeEach(() => {
  ws.bid = "biz_A";
  for (const fn of Object.values(client)) fn.mockReset();
  client.getExpenseExportUrl.mockReturnValue("http://api.test/export.csv");
  client.fetchExpenses.mockResolvedValue(ok({ data: [], total: 0, page: 1, limit: 20 }));
  client.fetchExpenseCategories.mockResolvedValue(ok([]));
  client.fetchExpenseSummary.mockResolvedValue(ok(summary(0)));
  client.fetchVendorAnalytics.mockResolvedValue(ok([]));
  client.fetchExpenseBudgets.mockResolvedValue(ok([]));
  client.fetchMarginAnalysis.mockResolvedValue(ok(null));
  client.fetchProjects.mockResolvedValue(ok([]));
  client.fetchServices.mockResolvedValue(ok([]));
  client.fetchContacts.mockResolvedValue(ok({ contacts: [] }));
  client.fetchRecurringExpenses.mockResolvedValue(ok([]));
  client.createExpense.mockResolvedValue(ok({ id: "exp_new", description: "x", amount: 1, status: "PAID" }));
  uploadFile.mockReset();
  uploadToDrive.mockClear();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
});

afterEach(() => cleanup());

/**
 * P265 R2: reads held on a gate, for the twins. A 0 ms timer raced the next poll of a call-only wait, so a twin failed
 * in some whole-file runs and not others. Here the reads answer only once released, and the release is scheduled
 * right after the call-only wait (afterRequest), so a lookup made at once always runs before any reply.
 */
const gate = { release: () => {} };
// P265 R2: the whole page mounts in most of these cases; under a loaded parallel run a case can outlast the 5 s
// default (seen: COR MINOR-2, COR MINOR-6), so the file's test timeout is 30 s (here, once: no case sets its own).
// P265 R3-R5: every wait for something to appear has a 10 s ceiling (a ceiling, not a delay: each ends as soon as it
// holds).
// P265 R6 / R8: what a switch removes (the old business's rows and figures, a sheet or builder open for it) is checked
// in every render the page commits after the switch (a React.Profiler records what the page then shows and says, and
// whether a dialog is open, at each commit). That covers the switch itself, every read of B landing, and then a
// 2000 ms window in which each timer-driven render commits, and is recorded, on its own (afterBsReadsLand): a removal
// made late (in an effect, a microtask, after an intermediate render, or re-shown by a timer within 2 s of B's last
// read) shows the old business in a recorded render, and the check fails on it. A tab change's removal (the Recurring
// builder) is asserted at once after the click.
vi.setConfig({ testTimeout: 30000 });
function holdReads(fns: Array<ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>>) {
  let release: () => void = () => {};
  const opened = new Promise<void>((r) => { release = r; });
  gate.release = release;
  for (const fn of fns) {
    const answer = fn.getMockImplementation();
    fn.mockImplementation((...args: unknown[]) => opened.then(() => (answer ? answer(...args) : undefined)));
  }
}
/** Right after a wait that only checks a read was made: the held reads answer once this task has run on. */
const afterRequest = () => { const release = gate.release; setTimeout(release, 0); };
afterEach(() => { gate.release = () => {}; });

function switchTo(id: string) {
  ws.bid = id;
  act(() => {
    window.dispatchEvent(new CustomEvent("kf:business-changed", { detail: { businessId: id } }));
  });
}

/**
 * P265 R6: every render the page commits, as the page then reads: its text, and whether a dialog is open. R7 / R8
 * (WEDGE N1, A4): the text also holds every element's aria-label, aria-description, aria-valuetext,
 * aria-roledescription, title, placeholder and alt, and the value of every input, select and textarea, so A's figures
 * in what is shown or spoken count too. data-* attributes are left out: they are neither shown nor spoken.
 */
const commits: Array<{ text: string; dialog: boolean }> = [];
const READ_ATTRIBUTES = ["aria-label", "aria-description", "aria-valuetext", "aria-roledescription", "title", "placeholder", "alt"];
function pageRead(): string {
  const attrs = [...document.body.querySelectorAll("*")].flatMap((el) =>
    READ_ATTRIBUTES.map((a) => el.getAttribute(a)).filter((v): v is string => !!v));
  const values = [...document.body.querySelectorAll("input, select, textarea")].map((el) => (el as HTMLInputElement).value).filter(Boolean);
  return [text(), ...attrs, ...values].join(" | ");
}
const recordCommit = () => { commits.push({ text: pageRead(), dialog: document.querySelector('[role="dialog"]') !== null }); };
/** The Expenses page, with each of its commits recorded. */
const renderPage = () => render(<React.Profiler id="expenses-page" onRender={recordCommit}><ExpensesInboxPage /></React.Profiler>);
/** A switch whose every following commit is recorded (commits from before it are dropped). */
function switchWatched(id: string) {
  commits.length = 0;
  switchTo(id);
}
/** No render committed since the switch showed what matches `gone` (and at least one was committed). */
function expectNoCommitShows(gone: RegExp, what: string) {
  expect(commits.length, "no render was committed after the switch").toBeGreaterThan(0);
  const at = commits.findIndex((c) => gone.test(c.text));
  // R8 (A5): the message shows the text around what matched, not the start of the page
  const shown = at < 0 ? "" : commits[at].text;
  const hit = at < 0 ? -1 : shown.search(gone);
  const around = hit < 0 ? "" : shown.slice(Math.max(0, hit - 60), hit + 100);
  expect(at, `render ${at + 1} of ${commits.length} after the switch still showed ${what}: "…${around}…"`).toBe(-1);
}
/** No render committed since the switch had a dialog open. */
function expectNoCommitHasDialog(what: string) {
  expect(commits.length, "no render was committed after the switch").toBeGreaterThan(0);
  const at = commits.findIndex((c) => c.dialog);
  expect(at, `render ${at + 1} of ${commits.length} after the switch still had ${what} open`).toBe(-1);
}
const A_SHOWN = /alpha rent|4,321/i;
afterEach(() => { commits.length = 0; });
/** R8-2: every read the page makes (the expenses, its blocks, the pickers and the Recurring list). */
const READS = () => [
  client.fetchExpenses, client.fetchExpenseCategories, client.fetchExpenseSummary, client.fetchVendorAnalytics,
  client.fetchExpenseBudgets, client.fetchMarginAnalysis, client.fetchProjects, client.fetchServices,
  client.fetchContacts, client.fetchRecurringExpenses,
];
const readCalls = () => READS().reduce((n, fn) => n + fn.mock.calls.length, 0);
/** The window after B's last read in which every timer-driven render is recorded on its own (R8-1). */
const WINDOW_MS = 2000;
/**
 * P265 R8: after the switch, (1) every read made so far has answered, and again until no new read is made (R8-2,
 * anchored to the reads themselves, not to the page's loading status; capped at 20 rounds, which fails loudly); then
 * (2) a 2000 ms window, polled every 10 ms by waitFor outside act, so each render a timer brings (a figure re-shown, a
 * sheet reopened, a flash of 30 ms) commits, and is recorded, on its own (R8-1). Fake timers are not used: the cases
 * wait with RTL's waitFor on real timers, and timers the page set before fake ones were installed would stay real.
 */
async function afterBsReadsLand() {
  for (let round = 0; ; round++) {
    expect(round, "the page kept making new reads (20 rounds)").toBeLessThan(20);
    const before = readCalls();
    await act(async () => {
      await Promise.allSettled(READS().flatMap((fn) => fn.mock.results.map((r) => r.value)));
    });
    if (readCalls() === before) break;
  }
  const end = Date.now() + WINDOW_MS;
  await waitFor(() => { if (Date.now() < end) throw new Error("the window is still open"); }, { interval: 10, timeout: WINDOW_MS + 1500 });
}

/** A photo as a browser gives it (jsdom's File has no arrayBuffer; the sheet's Drive copy reads the bytes). */
const photo = () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const file = new File([bytes], "receipt.jpg", { type: "image/jpeg" });
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
  return file;
};

describe("SEC-EXH3-1: a business switch with the Expenses page open", () => {
  it("drops every figure of the old business and re-reads for the new one", async () => {
    booksFor({ biz_A: { expenses: [expense()], total: 4321 }, biz_B: { expenses: [expense({ id: "exp_b1", description: "Beta fuel", amount: 55, vendor: "Beta Gas" })], total: 55 } });
    renderPage();
    await waitFor(() => expect(text()).toMatch(/alpha rent/i), { timeout: 10000 });
    switchWatched("biz_B");
    await waitFor(() => expect(text()).toMatch(/beta fuel/i), { timeout: 10000 });
    // R6-1: in no render from the switch to B's rows was anything of A's shown
    expectNoCommitShows(A_SHOWN, "A's rows or total");
    expect(client.fetchExpenses.mock.calls.at(-1)?.[0]).toBe("biz_B");
    expect(text()).not.toMatch(/alpha/i);
    expect(text()).not.toMatch(/4,321/);
    // R6-4 / R6-6: B's own figures then appear: its total on the Spent card, from B's own summary, budgets and
    // categories reads. R7-2: a summary that outlived the switch (the hook keeping A's) is pinned below, by the
    // hook-level check that the summary is null at once after a switch (and in the hook's own guard pins:
    // fu-expenses-data-guard-pins, P259 site 1); here, B's total is the one shown once B's summary answers.
    await waitFor(() => expect(screen.getByRole("button", { name: /^spent/i }).textContent).toMatch(/55\.00/), { timeout: 10000 });
    for (const [label, read] of [["summary", client.fetchExpenseSummary], ["budgets", client.fetchExpenseBudgets], ["categories", client.fetchExpenseCategories]] as const) {
      expect(read.mock.calls.at(-1)?.[0], `the ${label} read was not made for B`).toBe("biz_B");
    }
    // R7-1 / R8: and in no render up to B's last read landing, and in the 2 s after it, was anything of A's shown
    await afterBsReadsLand();
    expectNoCommitShows(A_SHOWN, "A's rows or total");
  });
  it("R7-2: the hook's summary is null at once after a switch (A's summary is not kept while B's loads)", async () => {
    booksFor({ biz_A: { expenses: [expense()], total: 4321 } });
    const { result } = renderHook(() => useExpensesData());
    await waitFor(() => expect(result.current.summary?.total).toBe(4321), { timeout: 10000 });
    client.fetchExpenseSummary.mockImplementation(() => new Promise(() => {}));
    switchTo("biz_B");
    expect(result.current.summary, "A's summary was kept after the switch").toBeNull();
    expect(result.current.summaryRead.kind).toBe("loading");
    // P297: the switch's other reads land inside act, and A's summary is still not kept
    await settle();
    expect(result.current.summary, "once B's other reads answered").toBeNull();
  });

  it("shows nothing of the old business while the new one loads", async () => {
    booksFor({ biz_A: { expenses: [expense()], total: 4321 } });
    renderPage();
    await waitFor(() => expect(text()).toMatch(/alpha rent/i), { timeout: 10000 });
    client.fetchExpenses.mockImplementation(() => new Promise(() => {}));
    switchWatched("biz_B");
    // P265 R7-3 / R8-4: what hides A at page level is the expenses read going back to loading in the switch handler
    // (adopt), synchronously, before B's read is made: a loading read replaces the page's whole content (page.tsx:488).
    // That A's lists are also cleared (clearAll) is pinned by fu-expenses-data-guard-pins.test.tsx, site 1 (clearAll).
    // So no render after the switch shows A, and the page says it is loading B.
    expectNoCommitShows(A_SHOWN, "A's rows or total");
    expect(text(), "A's rows were still shown after the switch to B").not.toMatch(/alpha rent/i);
    expect(text(), "A's total was still shown after the switch to B").not.toMatch(/4,321/);
    // R6-3: and what is shown is B loading: the page's loading status, with the read made for B
    expect(screen.getByRole("status", { name: /loading expenses/i })).toBeTruthy();
    expect(client.fetchExpenses.mock.calls.at(-1)?.[0], "the read in flight is not B's").toBe("biz_B");
    // P297: the switch's other reads land inside act, and A is still not shown
    await settle();
    expect(text(), "once B's other reads answered").not.toMatch(/alpha rent|4,321/i);
  });

  it("a late reply for the old business is dropped", async () => {
    let resolveA: (v: unknown) => void = () => {};
    client.fetchExpenses.mockImplementation((b: string) =>
      b === "biz_A" ? new Promise((r) => { resolveA = r; }) : Promise.resolve(ok({ data: [expense({ id: "exp_b1", description: "Beta fuel", amount: 55 })], total: 1, page: 1, limit: 20 })),
    );
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalledWith("biz_A", expect.anything()), { timeout: 10000 });
    switchTo("biz_B");
    await waitFor(() => expect(text()).toMatch(/beta fuel/i), { timeout: 10000 });
    await act(async () => { resolveA(ok({ data: [expense()], total: 1, page: 1, limit: 20 })); });
    expect(text()).not.toMatch(/alpha rent/i);
    expect(text()).toMatch(/beta fuel/i);
  });

  it("a receipt uploaded across a switch is not attached for the new business", async () => {
    let finish: (v: unknown) => void = () => {};
    uploadFile.mockImplementation(() => new Promise((r) => { finish = r; }));
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
    fireEvent.change(await screen.findByLabelText(/^upload receipt$/i, {}, { timeout: 10000 }), { target: { files: [photo()] } });
    await waitFor(() => expect(uploadFile).toHaveBeenCalled(), { timeout: 10000 });
    switchTo("biz_B");
    await act(async () => { finish({ uploadURL: "http://s3.test/put", objectPath: "/objects/uploads/biz_A/obj1", metadata: {} }); });
    // R6 (A3): no sheet is opened for the late upload; that the sheet does open after an upload kept for the page's
    // business is COR MINOR-2's positive check below.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(client.createExpense).not.toHaveBeenCalled();
  });

  it("P262: a reply that comes back to the started business after A -> B -> A, before the page shows A again, is dropped (the page-business half alone)", async () => {
    // The stored id and the data hook's current business are A again (so the start check passes), but the page still
    // shows B: only pageBusiness tells that a switch happened while the upload ran. The reply is dropped.
    let finish: (v: unknown) => void = () => {};
    uploadFile.mockImplementation(() => new Promise((r) => { finish = r; }));
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled());
    fireEvent.change(await screen.findByLabelText(/^upload receipt$/i), { target: { files: [photo()] } });
    await waitFor(() => expect(uploadFile).toHaveBeenCalled());
    switchTo("biz_B");
    await waitFor(() => expect(client.fetchExpenses.mock.calls.at(-1)?.[0]).toBe("biz_B"));
    await act(async () => {
      // back to A and the reply in one batch: the page has not rendered A when the reply is judged
      ws.bid = "biz_A";
      window.dispatchEvent(new CustomEvent("kf:business-changed", { detail: { businessId: "biz_A" } }));
      finish({ uploadURL: "http://s3.test/put", objectPath: "/objects/uploads/biz_A/obj1", metadata: {} });
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(toast.success, "the reply was taken though the page showed another business while it ran").not.toHaveBeenCalledWith("Receipt uploaded");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("control (P262): with no switch, the same reply opens the sheet with the receipt", async () => {
    uploadFile.mockResolvedValue({ uploadURL: "http://s3.test/put", objectPath: "/objects/uploads/biz_A/obj1", metadata: {} });
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled());
    fireEvent.change(await screen.findByLabelText(/^upload receipt$/i), { target: { files: [photo()] } });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Receipt uploaded"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
  it("a receipt path of another business is never attached", async () => {
    uploadFile.mockResolvedValue({ uploadURL: "http://s3.test/put", objectPath: "/objects/uploads/biz_OTHER/obj1", metadata: {} });
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
    fireEvent.change(await screen.findByLabelText(/^upload receipt$/i, {}, { timeout: 10000 }), { target: { files: [photo()] } });
    await waitFor(() => expect(toast.error).toHaveBeenCalled(), { timeout: 10000 });
    // R6 (A3): refused, so no sheet; COR MINOR-2 below is the positive check (a path of the page's business opens it).
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the toolbar upload refuses when the stored business is not the page's", async () => {
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalledWith("biz_A", expect.anything()), { timeout: 10000 });
    ws.bid = "biz_B"; // stored behind the page's back, no event yet
    fireEvent.change(await screen.findByLabelText(/^upload receipt$/i, {}, { timeout: 10000 }), { target: { files: [photo()] } });
    await waitFor(() => expect(toast.error).toHaveBeenCalled(), { timeout: 10000 });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("the Add expense sheet open for the old business closes on a switch", async () => {
    renderPage();
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
    // P265: the button is offered once the read has answered ok, so it is waited for, not looked up at once.
    fireEvent.click(await screen.findByRole("button", { name: /^add expense$/i }, { timeout: 10000 }));
    expect(await screen.findByRole("dialog", {}, { timeout: 10000 })).toBeTruthy();
    switchWatched("biz_B");
    // P265 R6-2: the sheet open for A is in no render committed after the switch (a sheet closed by an effect, one
    // render later, would be).
    expectNoCommitHasDialog("the sheet open for A");
    expect(screen.queryByRole("dialog"), "the sheet open for A did not close in the render that shows B").toBeNull();
    // R7-4: nor once B's read has landed (a sheet reopened on B's answer would be)
    await afterBsReadsLand();
    expectNoCommitHasDialog("the sheet open for A");
  });
  it("P265: the same, with the expenses read held until after the lookup (as a network reply can be)", async () => {
    // The Add expense button is offered only once the expenses read has answered ok (page.tsx). A read that has been
    // made but not answered yet must not be taken as the button being there.
    holdReads([client.fetchExpenses]);
    renderPage();
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
    afterRequest();
    // P265: the button is offered once the read has answered ok, so it is waited for, not looked up at once.
    fireEvent.click(await screen.findByRole("button", { name: /^add expense$/i }, { timeout: 10000 }));
    expect(await screen.findByRole("dialog", {}, { timeout: 10000 })).toBeTruthy();
    switchWatched("biz_B");
    // P265 R6-2: as above, in every render committed after the switch.
    expectNoCommitHasDialog("the sheet open for A");
    expect(screen.queryByRole("dialog"), "the sheet open for A did not close in the render that shows B").toBeNull();
    // R7-4: nor once B's read has landed
    await afterBsReadsLand();
    expectNoCommitHasDialog("the sheet open for A");
  });

  // R6-5: a switch while the Categories tab or the Recurring tab (its list, or its builder) is open.
  it("the Categories tab open: no render after the switch shows A's categories, and B's are then shown", async () => {
    client.fetchExpenseCategories.mockImplementation(async (b: string) => ok([{ id: `c_${b}`, name: b === "biz_A" ? "Alpha Fuel" : "Beta Oil", color: "#f97316", _count: { expenses: 1 } }]));
    client.fetchExpenseSummary.mockImplementation(async (b: string) => ok(summary(b === "biz_A" ? 4321 : 55, {
      byCategory: [{ categoryId: `c_${b}`, name: b === "biz_A" ? "Alpha Fuel" : "Beta Oil", color: "#f97316", total: b === "biz_A" ? 4321 : 55, count: 1, prevTotal: 0, percent: 100 }],
    })));
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Categories" }, { timeout: 10000 }));
    await waitFor(() => expect(text()).toMatch(/alpha fuel/i), { timeout: 10000 });
    switchWatched("biz_B");
    await waitFor(() => expect(text()).toMatch(/beta oil/i), { timeout: 10000 });
    expectNoCommitShows(/alpha fuel|4,321/i, "A's categories or their totals");
    // R7-1 / R8: and up to B's last read landing, and in the 2 s after it
    await afterBsReadsLand();
    expectNoCommitShows(/alpha fuel|4,321/i, "A's categories or their totals");
  });
  // R7-7: the Recurring cases pass because the Recurring panel unmounts while B loads (a loading read replaces the
  // tabs, page.tsx:488), not because of the panel's own guards (those are pinned in its own specs).
  it("the Recurring tab's list open: no render after the switch shows A's recurring expenses", async () => {
    client.fetchRecurringExpenses.mockImplementation(async (b: string) => ok(b === "biz_A"
      ? [{ id: "r_a", name: "Alpha retainer", description: "Alpha retainer", amount: 4321, currency: "TTD", frequency: "MONTHLY", nextRunDate: "2026-12-01T00:00:00.000Z", isActive: true, runCount: 0, failureCount: 0, createsBill: false }]
      : []));
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Recurring" }, { timeout: 10000 }));
    await waitFor(() => expect(text()).toMatch(/alpha retainer/i), { timeout: 10000 });
    switchWatched("biz_B");
    await waitFor(() => expect(client.fetchRecurringExpenses.mock.calls.at(-1)?.[0]).toBe("biz_B"), { timeout: 10000 });
    await screen.findByText(/no recurring expenses/i, {}, { timeout: 10000 });
    await afterBsReadsLand();
    expectNoCommitShows(/alpha retainer|4,321/i, "A's recurring expenses");
  });
  it("the Recurring builder open for A: in no render after the switch is it open", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Recurring" }, { timeout: 10000 }));
    fireEvent.click(await screen.findByRole("button", { name: /new recurring expense/i }, { timeout: 10000 }));
    expect(await screen.findByRole("dialog", {}, { timeout: 10000 })).toBeTruthy();
    switchWatched("biz_B");
    expectNoCommitHasDialog("the Recurring builder opened for A");
    expect(screen.queryByRole("dialog")).toBeNull();
    await afterBsReadsLand();
    expectNoCommitHasDialog("the Recurring builder opened for A");
  });
});

describe("SEC-EXH3-2: an ok read, then a refusal on refetch, clears the hook's data", () => {
  it("expenses, summary, budgets and categories are emptied by the refusal", async () => {
    client.fetchExpenses.mockResolvedValue(ok({ data: [expense()], total: 1, page: 1, limit: 20 }));
    client.fetchExpenseSummary.mockResolvedValue(ok(summary(4321)));
    client.fetchExpenseBudgets.mockResolvedValue(ok([{ id: "bud1", categoryId: "c1", amount: 100, spent: 10, remaining: 90, percentUsed: 10, isOverBudget: false, isNearAlert: false }]));
    client.fetchExpenseCategories.mockResolvedValue(ok([{ id: "c1", name: "Rent" }]));
    const { result } = renderHook(() => useExpensesData());
    await waitFor(() => expect(result.current.expenses).toHaveLength(1), { timeout: 10000 });
    expect(result.current.summary?.total).toBe(4321);

    client.fetchExpenses.mockResolvedValue(REFUSED);
    await act(async () => { result.current.setPeriod("90d"); });
    await waitFor(() => expect(result.current.read.kind).toBe("no-access"), { timeout: 10000 });
    expect(result.current.expenses).toEqual([]);
    expect(result.current.summary).toBeNull();
    expect(result.current.budgets).toEqual([]);
    expect(result.current.categories).toEqual([]);
  });
});

describe("COR MINOR-2: the toolbar upload keeps the Drive copy", () => {
  it("saving after the toolbar upload sends the photo to Drive, as the sheet's own photo does", async () => {
    uploadFile.mockResolvedValue({ uploadURL: "http://s3.test/put", objectPath: "/objects/uploads/biz_A/obj1", metadata: {} });
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
    const file = photo();
    fireEvent.change(await screen.findByLabelText(/^upload receipt$/i, {}, { timeout: 10000 }), { target: { files: [file] } });
    const sheet = await screen.findByRole("dialog", {}, { timeout: 10000 });
    fireEvent.change(within(sheet).getByPlaceholderText(/What was this expense for|description/i), { target: { value: "Flour" } });
    fireEvent.change(within(sheet).getByPlaceholderText("0.00"), { target: { value: "10" } });
    const buttons = within(sheet).getAllByRole("button", { name: /^(add|save|create)( expense)?$/i });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(client.createExpense).toHaveBeenCalled(), { timeout: 10000 });
    await waitFor(() => expect(uploadToDrive).toHaveBeenCalledTimes(1), { timeout: 10000 });
    expect(uploadToDrive.mock.calls[0][0]).toMatchObject({ businessId: "biz_A", entityType: "expense", entityId: "exp_new", mimeType: "image/jpeg" });
  });
});

/** COR MINOR-3's body (P265 R1: shared with the delayed-read twin below). */
async function categoriesInventNoTrend(held: boolean) {
  client.fetchExpenseCategories.mockResolvedValue(ok([{ id: "c1", name: "Fuel", color: "#f97316", _count: { expenses: 2 } }]));
  client.fetchExpenseSummary.mockResolvedValue(ok(summary(200, {
    byCategory: [{ categoryId: "c1", name: "Fuel", color: "#f97316", total: 200, count: 2, prevTotal: 0, percent: 100 }],
    comparison: { prevTotal: 0, prevCount: 0, changePercent: 0, direction: "flat" },
  })));
  render(<ExpensesInboxPage />);
  await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
  if (held) afterRequest(); // R6 (B6): only the held run has reads to release
  // P265 R1-1: the tabs are rendered once the expenses read has answered ok, so the tab is waited for.
  fireEvent.click(await screen.findByRole("tab", { name: "Categories" }, { timeout: 10000 }));
  await waitFor(() => expect(text()).toMatch(/fuel/i), { timeout: 10000 });
  expect(text()).not.toMatch(/spike/i);
  expect(text()).not.toMatch(/\+100%/);
  expect(text()).not.toMatch(/saved/i);
  expect(text()).not.toMatch(/trending down/i);
  expect(text()).not.toMatch(/vs prev period/i);
}
describe("COR MINOR-3: the Categories tab invents no trend", () => {
  it("a category with no spend last period shows no 'Spike' and no browser-made percentage", () => categoriesInventNoTrend(false));
});

describe("COR MINOR-5: page figures say what they are", () => {
  it("pending approval is 'on this page'; missing receipts is the server's count; no Owner column; no forecast risk", async () => {
    client.fetchExpenses.mockResolvedValue(ok({ data: [expense({ status: "BILL", amount: 70 })], total: 45, page: 1, limit: 20 }));
    client.fetchExpenseSummary.mockResolvedValue(ok(summary(500, { missingReceiptCount: 7 })));
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(text()).toMatch(/alpha rent/i), { timeout: 10000 });
    // The stat card, not the status tab of the same name.
    const pending = screen.getAllByRole("button", { name: /pending approval/i }).find((b) => /TTD/.test(b.textContent ?? ""))!;
    expect(pending, "the Pending approval card").toBeTruthy();
    expect(pending.textContent).toMatch(/on this page/i);
    const missing = screen.getByRole("button", { name: /missing receipts/i });
    expect(within(missing).getByText("7"), "the server's missing-receipt count").toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: /^owner$/i })).toBeNull();
    expect(text()).not.toMatch(/forecast risk/i);
  });
});

describe("COR MINOR-7: each block is gated on its own read", () => {
  it("a refused summary shows no TTD 0.00 for the spend; refused budgets show no '0 categories'", async () => {
    client.fetchExpenses.mockResolvedValue(ok({ data: [expense()], total: 1, page: 1, limit: 20 }));
    client.fetchExpenseSummary.mockResolvedValue(REFUSED);
    client.fetchExpenseBudgets.mockResolvedValue(REFUSED);
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(text()).toMatch(/alpha rent/i), { timeout: 10000 });
    const spent = screen.getByRole("button", { name: /^spent/i });
    expect(spent.textContent).not.toMatch(/0\.00/);
    expect(spent.textContent).toMatch(/no access/i);
    const over = screen.getByRole("button", { name: /over budget/i });
    expect(over.textContent).not.toMatch(/0 categories/);
    expect(over.textContent).toMatch(/no access/i);
    expect(text()).not.toMatch(/no budgets set/i);
  });

  it("with no stored business the page says so and does not spin", async () => {
    ws.bid = null;
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(text()).toMatch(/no business (is )?selected/i), { timeout: 10000 });
    expect(screen.queryByRole("status", { name: /loading expenses/i })).toBeNull();
    expect(client.fetchExpenses).not.toHaveBeenCalled();
  });
});

/** COR MINOR-6's body (P265 R1: shared with the delayed-read twin below). */
async function recurringOpensOnce(held: boolean) {
  render(<ExpensesInboxPage />);
  await waitFor(() => expect(client.fetchExpenses).toHaveBeenCalled(), { timeout: 10000 });
  if (held) afterRequest(); // R6 (B6): only the held run has reads to release
  // P265 R1-2: the same for the Recurring tab.
  fireEvent.click(await screen.findByRole("tab", { name: "Recurring" }, { timeout: 10000 }));
  // R26-6: the button is offered once the Recurring list's read has answered, so it is awaited.
  fireEvent.click(await screen.findByRole("button", { name: /new recurring expense/i }, { timeout: 10000 }));
  expect(await screen.findByRole("dialog", {}, { timeout: 10000 })).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "Expenses" }));
  // P265 R5-2: gone at once when the tab is left (asserted immediately, not waited for)
  expect(screen.queryByRole("dialog"), "the Recurring builder outlived leaving its tab").toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Recurring" }));
  await screen.findByText(/no recurring expenses/i, {}, { timeout: 10000 });
  await settle(20); // P297: the wait runs inside act
  expect(screen.queryByRole("dialog")).toBeNull();
}
describe("COR MINOR-6: the Recurring builder opens only on a new click", () => {
  it("New recurring opens it once; leaving and coming back to the tab does not reopen it", () => recurringOpensOnce(false));
});

describe("COR MINOR-8: no expense writes are offered to a member refused the read", () => {
  it("no Record bill and no Add expense on the no-access state", async () => {
    client.fetchExpenses.mockResolvedValue(REFUSED);
    render(<ExpensesInboxPage />);
    await waitFor(() => expect(text()).toMatch(/no access/i), { timeout: 10000 });
    expect(screen.queryByRole("button", { name: /^record bill$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^add expense$/i })).toBeNull();
  });
});

describe("P265 R1: the tab tests with every default expenses read held until after the lookup (as network replies can be)", () => {
  beforeEach(() => {
    holdReads([client.fetchExpenses, client.fetchExpenseCategories, client.fetchExpenseSummary, client.fetchExpenseBudgets]);
  });
  it("COR MINOR-3, delayed: the Categories tab invents no trend", () => categoriesInventNoTrend(true));
  it("COR MINOR-6, delayed: the Recurring builder opens only on a new click", () => recurringOpensOnce(true));
});
