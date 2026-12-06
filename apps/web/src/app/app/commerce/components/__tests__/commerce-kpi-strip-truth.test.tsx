/**
 * FU-S3-02 (RND-SALES-KPI-STRIP-TRUTH; D-339 truthfulness on money, D-249 to D-252 one server rule, FAILURE-KIT's
 * "no access is never shown as zeros"): the Sales KPI strip and the header chip show the server's figures, or say
 * that they are loading, could not load, or are refused. Never a figure the browser made up, never a zero standing in
 * for an unanswered read.
 *
 * The real strip, the real header chip and the real useCommerceStatsRead run over a stubbed fetchCommerceStats.
 * Every state case reads each tile's value element on its own (data-testid="kpi-value") and asserts it has no digit;
 * the stubbed failure words are digit-free. Where the whole text is checked, the pattern is ZERO below: jsdom joins
 * labels and values with no space ("RevenueTTD 0Owed..."), so it needs no word boundary.
 *
 *   KST-01  stats pending, lists empty then a PARTIALLY_PAID 1,000 / 400 paid: loading, "…" tiles, no digit
 *   KST-02  a 500 with words, and an empty error: failed, "Couldn't load" tiles, the kit's alert, Retry re-reads
 *   KST-03  the guard's refusal (by its sentence alone, and with its 403): no-access, NoAccessState, no tile
 *   KST-04  BusinessGuard's 403: failed, not no-access
 *   KST-05  answered: loaded marker and the server's figures (control on figures; RED on the marker)
 *   KST-06  answered, then a re-read fails: failed, the old figures gone
 *   KST-07  answered, then a re-read held pending: the old figures, refreshing, aria-busy
 *   KST-08  an older read's answer arriving after a newer one's is dropped (control)
 *   KST-09  no business id: loading, no digit, and no request sent (replaces PO-W09)
 *   KST-10  static: the strip computes nothing from lists (replaces the strip's PO-W15 entry)
 *   KST-11  the chip: monthlyPaid in its own words, "net refunds" for a negative month, not drawn without an answer,
 *           never "collected"
 *   KST-13  readStateLabel's three words; Expenses adopts it with the same words
 *   KST-14  overdueAmount 300 with no OVERDUE status: the figure
 *   KST-15  an OVERDUE count with overdueAmount 0: "None"
 *   KST-16  figures in the answer's currency, not the page's
 *   KST-17  a change of business: the other business's figures are never shown, its late answer is dropped
 *   KST-19  a return to a business while its new read is out says refreshing (its last answer), never loaded
 *   KST-18  the Snapshot hero carries data-testid="sales-revenue-hero" (for FU-S3-03's reads)
 *
 * KST-12 (the page, refused) is ../../__tests__/commerce-kpi-strip-refused-page.test.tsx.
 */
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { CommerceStats, Invoice, PaymentRecord } from "@/lib/client";
import { settle } from "@/test/settle";

const stub = vi.hoisted(() => ({ fetchCommerceStats: vi.fn() }));
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  fetchCommerceStats: (...args: unknown[]) => stub.fetchCommerceStats(...args),
}));
vi.mock("../service-link-widget", () => ({ ServiceLinkWidget: () => null }));
vi.mock("@/components/keyflow/notes-trigger", () => ({ NotesTrigger: () => null }));
vi.mock("../commerce-hub", () => ({ CommerceHub: () => null }));

import { CommerceKpiStrip } from "../commerce-kpi-strip";
import { CommerceHeaderRight } from "../commerce-header-right";
import { CommerceOverviewTab } from "../commerce-overview-tab";
import { useCommerceStatsRead } from "../../hooks/use-commerce-stats-read";
import * as kit from "@/lib/failure-kit";

/** A currency code then a lone 0 (not 0.5k, not 10), or a lone 0%: a zero standing in for a figure. */
const ZERO = /[A-Z]{3}\s?0(?![\d.,k])|(?<!\d)0%/;
const GUARD_SENTENCE = "Insufficient permissions: revenue requires read access (you have none)";
const BIZ = "biz_kst";

let seq = 0;
function payment(invoiceId: string, amount: number): PaymentRecord {
  seq += 1;
  return {
    id: `pay_kst_${seq}`, amount, status: "SUCCESSFUL", currency: "TTD", provider: "manual",
    providerPaymentId: `pp_kst_${seq}`, createdAt: new Date().toISOString(), businessId: BIZ, invoiceId,
  };
}
function invoice(id: string, status: string, total: number, payments: PaymentRecord[] = []): Invoice {
  return {
    id, invoiceNumber: id.toUpperCase(), status, total, currency: "TTD", issueDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 20 * 86_400_000).toISOString(), contactId: null,
    contact: { firstName: "Kst", lastName: id, email: `${id}@example.test` }, items: [], payments,
  };
}
/** The deposit case: 1,000 invoiced, 400 received. A PAID-only rule calls it 0 revenue; the server says 400. */
const partial = () => invoice("inv_kst_part", "PARTIALLY_PAID", 1000, [payment("inv_kst_part", 400)]);

function statsOf(over: Partial<CommerceStats> = {}): CommerceStats {
  return {
    currency: "TTD",
    totalRevenue: 400,
    outstandingAmount: 600,
    overdueAmount: 0,
    monthlyPaid: 400,
    invoiceCount: 1,
    quoteCount: 2,
    productCount: 0,
    activeProductCount: 0,
    averageInvoiceValue: 1000,
    quoteConversionRate: 50,
    invoiceStatusBreakdown: { PARTIALLY_PAID: { count: 1, total: 1000 } },
    quoteStatusBreakdown: {},
    topProducts: [],
    revenueByMonth: [],
    ...over,
  } as CommerceStats;
}

type Answer = { data: CommerceStats | null; error: string | null };
type Opts = { onStatus?: (status: number) => void } | undefined;
/** An answer as client.ts apiGet gives it; `status` is told through onStatus, as apiGet does, when there is one. */
function answering(res: Answer, status?: number) {
  return async (_bid: unknown, opts?: Opts) => {
    if (status !== undefined) opts?.onStatus?.(status);
    return res;
  };
}
function deferred() {
  let resolveIt!: (res: Answer) => void;
  const promise = new Promise<Answer>((r) => { resolveIt = r; });
  return { promise, resolve: resolveIt };
}

interface HarnessProps {
  businessId: string | null;
  invoices?: Invoice[];
}
/** The strip and the chip, wired as commerce/page.tsx wires them. */
function SalesFigures({ businessId, invoices = [] }: HarnessProps) {
  const r = useCommerceStatsRead(businessId, `${invoices.length}|0|0`);
  return (
    <>
      <div data-testid="chip-slot"><CommerceHeaderRight read={r.read} stats={r.stats} /></div>
      <div data-testid="strip-slot"><CommerceKpiStrip read={r.read} stats={r.stats} refreshing={r.refreshing} onRetry={r.retry} /></div>
    </>
  );
}

function renderFigures(props: HarnessProps) {
  const view = render(<div data-testid="figures"><SalesFigures {...props} /></div>);
  return {
    ...view,
    /** The strip's text (its slot, so the RED on a base without the strip's test id reads the strip alone). */
    text: () => screen.getByTestId("strip-slot").textContent ?? "",
    /** The header chip's text. */
    chipText: () => screen.getByTestId("chip-slot").textContent ?? "",
    rerenderWith: (next: HarnessProps) => view.rerender(<div data-testid="figures"><SalesFigures {...next} /></div>),
  };
}
const strip = () => screen.getByTestId("commerce-kpi-strip");
const tileValues = () => screen.getAllByTestId("kpi-value").map((el) => el.textContent ?? "");

function expectNoFigure() {
  const values = tileValues();
  expect(values).toHaveLength(4);
  for (const v of values) expect(v, `tile value "${v}"`).not.toMatch(/\d/);
}

beforeEach(() => {
  stub.fetchCommerceStats.mockReset();
});
afterEach(() => {
  cleanup();
});

describe("FU-S3-02: the Sales KPI strip shows the server's figures or says why not", () => {
  it("KST-01 RED-BEFORE: while the stats read is out, the strip says loading and draws no figure, whatever the lists say", async () => {
    stub.fetchCommerceStats.mockImplementation(() => new Promise(() => {}));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toMatch(ZERO);
    expect(strip().getAttribute("data-state")).toBe("loading");
    expect(strip().getAttribute("aria-busy")).toBe("true");
    for (const label of ["Revenue", "Owed", "Overdue", "Conversion"]) expect(within(strip()).getByText(label)).toBeTruthy();
    expect(tileValues()).toEqual(["…", "…", "…", "…"]);
    expectNoFigure();

    v.rerenderWith({ businessId: BIZ, invoices: [partial()] });
    await settle();
    expect(v.text()).not.toContain("TTD 600");
    expect(v.text()).not.toMatch(ZERO);
    expect(strip().getAttribute("data-state")).toBe("loading");
    expectNoFigure();
  });

  it.each([
    ["a 500 with the server's words", { data: null, error: "Internal server error" }, 500, "Couldn't load the sales figures: Internal server error"],
    ["an empty error (a proxy 502 over HTTP/2)", { data: null, error: "" }, 502, "Couldn't load the sales figures."],
  ])("KST-02 RED-BEFORE: %s is a failed read: Couldn't load, the kit's words, and Retry reads again", async (_c, res, status, words) => {
    stub.fetchCommerceStats.mockImplementationOnce(answering(res as Answer, status));
    stub.fetchCommerceStats.mockImplementation(answering({ data: statsOf(), error: null }, 200));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toMatch(ZERO);
    expect(strip().getAttribute("data-state")).toBe("failed");
    expect(tileValues()).toEqual(["Couldn't load", "Couldn't load", "Couldn't load", "Couldn't load"]);
    const alert = within(strip()).getByRole("alert");
    expect(alert.textContent).toContain(words);

    fireEvent.click(within(strip()).getByRole("button", { name: /retry/i }));
    await settle();
    expect(stub.fetchCommerceStats).toHaveBeenCalledTimes(2);
    expect(strip().getAttribute("data-state")).toBe("loaded");
    expect(tileValues()[0]).toBe("TTD 400");
  });

  it.each([
    ["by the guard's sentence alone (no status)", undefined],
    ["with the 403 it came with", 403],
  ])("KST-03 RED-BEFORE: a refused stats read %s is the no-access state, never zeros", async (_c, status) => {
    stub.fetchCommerceStats.mockImplementation(answering({ data: null, error: GUARD_SENTENCE }, status));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toMatch(ZERO);
    expect(strip().getAttribute("data-state")).toBe("no-access");
    expect(within(strip()).getByText("No access - ask the owner")).toBeTruthy();
    expect(strip().textContent).toContain("You don't have access to the sales figures in this business.");
    expect(strip().textContent).toContain(GUARD_SENTENCE);
    expect(screen.queryAllByTestId("kpi-value")).toHaveLength(0);
  });

  it("KST-04 RED-BEFORE: BusinessGuard's 403 is a failure, not a missing module", async () => {
    stub.fetchCommerceStats.mockImplementation(answering({ data: null, error: "Unable to verify business access" }, 403));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toMatch(ZERO);
    expect(strip().getAttribute("data-state")).toBe("failed");
    expect(v.text()).not.toContain("No access - ask the owner");
    expect(within(strip()).getByRole("alert").textContent).toContain("Couldn't load the sales figures: Unable to verify business access");
  });

  it("KST-05 RED-BEFORE (marker; control on figures): an answered read draws the server's figures under the loaded marker", async () => {
    stub.fetchCommerceStats.mockImplementation(answering({ data: statsOf(), error: null }, 200));
    const v = renderFigures({ businessId: BIZ, invoices: [partial()] });
    await settle();
    expect(v.text()).toContain("TTD 400");
    expect(v.text()).toContain("TTD 600");
    expect(v.text()).toContain("50%");
    expect(strip().getAttribute("data-state")).toBe("loaded");
    expect(strip().getAttribute("aria-busy")).not.toBe("true");
    expect(tileValues()).toEqual(["TTD 400", "TTD 600", "None", "50%"]);
  });

  it("KST-06 RED-BEFORE: a re-read that fails drops the earlier figures and says so", async () => {
    stub.fetchCommerceStats.mockImplementationOnce(answering({ data: statsOf(), error: null }, 200));
    stub.fetchCommerceStats.mockImplementation(answering({ data: null, error: "Internal server error" }, 500));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    v.rerenderWith({ businessId: BIZ, invoices: [partial()] });
    await settle();
    expect(stub.fetchCommerceStats).toHaveBeenCalledTimes(2);
    expect(v.text()).not.toContain("TTD 400");
    expect(v.text()).not.toContain("TTD 600");
    expect(strip().getAttribute("data-state")).toBe("failed");
    expectNoFigure();
    expect(v.chipText(), "the chip drops the earlier figure too").toBe("");
  });

  it("KST-07 RED-BEFORE (marker): while a re-read is out the last answered figures stay, marked refreshing", async () => {
    stub.fetchCommerceStats.mockImplementationOnce(answering({ data: statsOf(), error: null }, 200));
    stub.fetchCommerceStats.mockImplementation(() => new Promise(() => {}));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    v.rerenderWith({ businessId: BIZ, invoices: [partial()] });
    await settle();
    expect(stub.fetchCommerceStats).toHaveBeenCalledTimes(2);
    expect(v.text()).toContain("TTD 400");
    expect(strip().getAttribute("data-state")).toBe("refreshing");
    expect(strip().getAttribute("aria-busy")).toBe("true");
    expect(tileValues()).toEqual(["TTD 400", "TTD 600", "None", "50%"]);
  });

  it("KST-08 control: an older read's answer that lands after a newer one's is dropped", async () => {
    const first = deferred();
    const second = deferred();
    stub.fetchCommerceStats.mockImplementationOnce(() => first.promise);
    stub.fetchCommerceStats.mockImplementationOnce(() => second.promise);
    const v = renderFigures({ businessId: BIZ });
    await settle();
    v.rerenderWith({ businessId: BIZ, invoices: [partial()] });
    await settle();
    second.resolve({ data: statsOf({ totalRevenue: 700 }), error: null });
    await settle();
    first.resolve({ data: statsOf({ totalRevenue: 400 }), error: null });
    await settle();
    expect(v.text()).toContain("TTD 700");
    expect(v.text()).not.toContain("TTD 400");
  });

  it("KST-09 RED-BEFORE (replaces PO-W09): with no business id the strip says loading, draws no figure and sends no request", async () => {
    // PO-W09's lists: a PENDING 500 with 100 paid, a PARTIALLY_PAID 250 with 50 paid, a malformed total, a DRAFT.
    const lists = [
      invoice("inv_pend_kst", "PENDING", 500, [payment("inv_pend_kst", 100)]),
      invoice("inv_part_kst", "PARTIALLY_PAID", 250, [payment("inv_part_kst", 50)]),
      invoice("inv_nan_kst", "PENDING", undefined as unknown as number),
      invoice("inv_draft_kst", "DRAFT", 900),
    ];
    stub.fetchCommerceStats.mockImplementation(answering({ data: statsOf(), error: null }, 200));
    const v = renderFigures({ businessId: null, invoices: lists });
    await settle();
    expect(v.text()).not.toContain("TTD 600");
    expect(v.text()).not.toMatch(ZERO);
    expect(v.text()).not.toContain("NaN");
    expect(strip().getAttribute("data-state")).toBe("loading");
    expectNoFigure();
    expect(stub.fetchCommerceStats).not.toHaveBeenCalled();
  });

  it("KST-10 RED-BEFORE (replaces the strip's PO-W15 entry): the strip computes no figure from lists", () => {
    const src = readFileSync(resolve(__dirname, "../commerce-kpi-strip.tsx"), "utf8");
    for (const name of ["OWED_STATUSES", "invoiceRemainingOwed", "safeInvoiceAmount"]) {
      expect(src, `the strip must not import ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(src, "the strip must not take an invoices prop").not.toMatch(/\binvoices\s*[?]?\s*:/);
    expect(src, "the strip must not take a quotes prop").not.toMatch(/\bquotes\s*[?]?\s*:/);
    expect(src, "the strip must not declare a private status Set").not.toMatch(/new\s+Set\s*[<(]/);
    expect(src, "the strip must not filter by status").not.toMatch(/\.status\s*===/);
    expect(src, "the strip must not read the stats itself").not.toMatch(/\bfetchCommerceStats\b/);
  });

  it.each([
    ["answered, a deposit-only month (monthlyPaid 400)", answering({ data: statsOf({ monthlyPaid: 400 }), error: null }, 200), "TTD 400 received this month"],
    ["answered, a month of net refunds (monthlyPaid -50)", answering({ data: statsOf({ monthlyPaid: -50 }), error: null }, 200), "TTD 50 net refunds this month"],
    ["pending", () => new Promise(() => {}), null],
    ["failed", answering({ data: null, error: "Internal server error" }, 500), null],
    ["refused", answering({ data: null, error: GUARD_SENTENCE }), null],
  ] as const)("KST-11 RED-BEFORE: the header chip, %s", async (_c, impl, words) => {
    stub.fetchCommerceStats.mockImplementation(impl);
    const v = renderFigures({ businessId: BIZ, invoices: [partial()] });
    await settle();
    expect(v.chipText(), "the chip never says collected").not.toMatch(/collected/i);
    expect(v.chipText()).not.toMatch(ZERO);
    const chip = screen.queryByTestId("commerce-revenue-pulse");
    if (words === null) {
      expect(chip, "no chip without an answer: the strip says the state").toBeNull();
    } else {
      expect(chip?.textContent).toBe(words);
      expect(chip?.textContent).not.toContain("-");
    }
  });

  it("KST-11 RED-BEFORE (words): the chip's tooltip names the calendar month, refunds and the currency, not every invoice", () => {
    const src = readFileSync(resolve(__dirname, "../commerce-header-right.tsx"), "utf8");
    expect(src).not.toMatch(/across all invoices/);
    expect(src).toMatch(/Payments received this calendar month, less refunds, in \$\{/);
    const overview = readFileSync(resolve(__dirname, "../../hooks/use-commerce-overview.ts"), "utf8");
    expect(overview, "the browser's revenuePulse is gone").not.toMatch(/revenuePulse/);
  });

  it("KST-13 RED-BEFORE: readStateLabel says the three states in Expenses' words, and Expenses uses it", () => {
    const label = (kit as unknown as { readStateLabel?: (r: unknown) => string }).readStateLabel;
    expect(typeof label, "failure-kit exports readStateLabel").toBe("function");
    expect(label!({ kind: "loading" })).toBe("…");
    expect(label!({ kind: "failed", message: "x" })).toBe("Couldn't load");
    expect(label!({ kind: "no-access", message: "x" })).toBe("No access");
    const expenses = readFileSync(resolve(__dirname, "../../../expenses/page.tsx"), "utf8");
    expect(expenses).toMatch(/import\s+\{[^}]*\breadStateLabel\b[^}]*\}\s+from\s+["']@\/lib\/failure-kit["']/);
    expect(expenses, "Expenses' private copy of the words is gone").not.toMatch(/"Couldn't load"\s*:\s*"…"/);
  });

  it("KST-14 RED-BEFORE: Overdue shows the server's overdueAmount even with no OVERDUE status (a SENT invoice past due)", async () => {
    stub.fetchCommerceStats.mockImplementation(answering({
      data: statsOf({ overdueAmount: 300, invoiceStatusBreakdown: { SENT: { count: 1, total: 300 } } }), error: null,
    }, 200));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toContain("Overdue—");
    expect(tileValues()[2]).toBe("TTD 300");
  });

  it("KST-15 RED-BEFORE: an OVERDUE count with overdueAmount 0 reads None, never TTD 0", async () => {
    stub.fetchCommerceStats.mockImplementation(answering({
      data: statsOf({ overdueAmount: 0, invoiceStatusBreakdown: { OVERDUE: { count: 1, total: 120 } } }), error: null,
    }, 200));
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toMatch(/OverdueTTD 0/);
    expect(tileValues()[2]).toBe("None");
  });

  it("KST-16 RED-BEFORE: figures are in the answer's currency, not the page's default", async () => {
    stub.fetchCommerceStats.mockImplementation(answering({ data: statsOf({ currency: "USD" }), error: null }, 200));
    // The page's businessCurrency is a default ("TTD") until the business is read; the strip takes no currency at
    // all now, so only the answer's can label the figures.
    const v = renderFigures({ businessId: BIZ });
    await settle();
    expect(v.text()).not.toContain("TTD 400");
    expect(tileValues().slice(0, 2)).toEqual(["USD 400", "USD 600"]);
    expect(v.chipText()).toBe("USD 400 received this month");
  });

  it("KST-17 RED-BEFORE: on a change of business no figure of the other business is shown, and its late answer is dropped", async () => {
    const lateA = deferred();
    const b = deferred();
    stub.fetchCommerceStats.mockImplementationOnce(answering({ data: statsOf({ totalRevenue: 400 }), error: null }, 200));
    stub.fetchCommerceStats.mockImplementationOnce(() => lateA.promise);
    stub.fetchCommerceStats.mockImplementationOnce(() => b.promise);
    const v = renderFigures({ businessId: "biz_kst_a" });
    await settle();
    expect(v.text()).toContain("TTD 400");
    // A re-read for business A goes out, then the page moves to business B before it lands.
    v.rerenderWith({ businessId: "biz_kst_a", invoices: [partial()] });
    v.rerenderWith({ businessId: "biz_kst_b", invoices: [partial()] });
    expect(v.text(), "A's figures under B").not.toContain("TTD 400");
    expect(v.chipText(), "A's received figure under B").toBe("");
    expect(v.text()).not.toMatch(ZERO);
    await settle();
    expect(stub.fetchCommerceStats.mock.calls.at(-1)?.[0]).toBe("biz_kst_b");
    expect(strip().getAttribute("data-state")).toBe("loading");
    expectNoFigure();

    lateA.resolve({ data: statsOf({ totalRevenue: 450 }), error: null });
    await settle();
    expect(v.text(), "A's late answer under B").not.toContain("TTD 450");
    expect(strip().getAttribute("data-state")).toBe("loading");
    expectNoFigure();

    b.resolve({ data: statsOf({ totalRevenue: 900 }), error: null });
    await settle();
    expect(strip().getAttribute("data-state")).toBe("loaded");
    expect(tileValues()[0]).toBe("TTD 900");
  });

  it("KST-19 (build review N1): back to business A while A's new read is out is refreshing, not loaded", async () => {
    const b = deferred();
    const againA = deferred();
    stub.fetchCommerceStats.mockImplementationOnce(answering({ data: statsOf({ totalRevenue: 400 }), error: null }, 200));
    stub.fetchCommerceStats.mockImplementationOnce(() => b.promise);
    stub.fetchCommerceStats.mockImplementationOnce(() => againA.promise);
    const v = renderFigures({ businessId: "biz_kst_a" });
    await settle();
    expect(strip().getAttribute("data-state")).toBe("loaded");
    // A -> B -> A with the same lists, before B answers: a third request (for A) is out.
    v.rerenderWith({ businessId: "biz_kst_b" });
    await settle();
    v.rerenderWith({ businessId: "biz_kst_a" });
    await settle();
    expect(stub.fetchCommerceStats).toHaveBeenCalledTimes(3);
    expect(stub.fetchCommerceStats.mock.calls[2]?.[0]).toBe("biz_kst_a");
    expect(strip().getAttribute("data-state"), "a wait on loaded must not pass while A's read is out").toBe("refreshing");
    expect(strip().getAttribute("aria-busy")).toBe("true");
    expect(tileValues()[0]).toBe("TTD 400");

    b.resolve({ data: statsOf({ totalRevenue: 900 }), error: null });
    await settle();
    expect(v.text(), "B's late answer under A").not.toContain("TTD 900");
    expect(strip().getAttribute("data-state")).toBe("refreshing");

    againA.resolve({ data: statsOf({ totalRevenue: 500 }), error: null });
    await settle();
    expect(strip().getAttribute("data-state")).toBe("loaded");
    expect(tileValues()[0]).toBe("TTD 500");
  });

  it("KST-18 RED-BEFORE: the Snapshot hero can be read on its own (data-testid sales-revenue-hero)", () => {
    render(
      <CommerceOverviewTab
        businessId={BIZ}
        invoices={[partial()]}
        quotes={[]}
        recurring={[]}
        currency="TTD"
        loading={false}
        onNavigate={() => {}}
        onNewItem={() => {}}
      />,
    );
    const hero = screen.getByTestId("sales-revenue-hero");
    expect(hero.textContent).toMatch(/Outstanding Revenue/);
    expect(hero.textContent).toContain("TTD 400 collected");
  });
});
