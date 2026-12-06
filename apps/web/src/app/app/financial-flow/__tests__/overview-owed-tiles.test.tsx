/**
 * MONEY-OVERVIEW-OWED (FU-L-060; JOURNEYS-RED-ROOT-CAUSE-2026-12-02 cluster C5; RND-A-ACCESS-SIGHT): Money > Overview
 * (/app/financial-flow) shows "Owed to you" and "You owe" from the same server answer the Today Pulse reads
 * (GET finance/businesses/:b/overview: outstandingInvoices and billsDue, today.service.ts loadPulse), so the Pulse and
 * the Overview agree (TODAY-AGGREGATE: Pulse "equal to Money > Overview").
 *
 * The page is read as journeys H1 and I4 read it: main's text with each element's text apart, and the first amount
 * after a label (journey-text.ts amountAfter, the journeys' own reader, with their labels).
 *
 *   MOO-01  Owed to you and You owe show the overview's outstandingInvoices and billsDue, with their counts, and the
 *           journeys' readers find those figures (not the safe-to-spend breakdown's "Bills Due (30d)", read later)
 *   MOO-02  the five Pulse figures (cash, owed to you, you owe, profit, safe to spend) all read from the Overview
 *   MOO-03  a refused overview read (no revenue read, D-57) shows no figure for either tile: never a made-up 0
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { amountAfter } from "../../../../../e2e/journeys/journey-text";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/financial-flow",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_moo_1" }));

const apiGetMock = vi.fn();
vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGetMock(...args),
  apiPost: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/lib/api/finance", () => ({
  fetchReserveBuckets: vi.fn(async () => ({ data: { items: [] }, error: null })),
  createReserveBucket: vi.fn(),
  deleteReserveBucket: vi.fn(),
}));
vi.mock("@/lib/api/flow-signal", () => ({
  fetchRoleFlowQueue: vi.fn(async () => ({ data: { items: [] }, error: null })),
  resolveFlowSignal: vi.fn(),
}));

/** The labels journeys H1 and I4 read the Overview with (h-money.spec.ts, i-today.spec.ts). */
const LABELS = {
  cash: /\bcash(?: balance| on hand)?\b/i,
  owedToYou: /owed to you|money owed|receivable/i,
  youOwe: /you owe|bills (?:due|to pay)|payable/i,
  profit: /(?:this month'?s )?(?:net )?profit/i,
  safeToSpend: /safe.to.spend/i,
};

/**
 * The overview as the server answers it (FinanceOverview). Every figure differs, and the safe-to-spend breakdown's
 * bills (billsDueNext30Days) differ from the overview's billsDue, so a figure read from the wrong place shows.
 */
const OVERVIEW = {
  cashBalance: 350,
  cashBasis: "ledger",
  cashCurrency: "TTD",
  otherCurrencyCash: [],
  revenueThisMonth: 500,
  expensesThisMonth: 150,
  netProfitThisMonth: 350.5,
  outstandingInvoices: 1_500,
  outstandingInvoiceCount: 2,
  overdueInvoices: 0,
  overdueInvoiceCount: 0,
  billsDue: 250,
  billsDueCount: 1,
  taxReserved: 0,
  currency: "TTD",
};

const SAFE = {
  safeToSpend: 75,
  cashBalance: 350,
  taxReserved: 0,
  billsDueNext30Days: 125,
  payrollReserved: 0,
  debtPaymentsDue: 0,
  operatingBuffer: 150,
  otherReserves: 0,
  currency: "TTD",
};

const REFUSED = { data: null, error: "Insufficient permissions: revenue requires read access (you have none)", status: 403 };

function answer(path: string, overview: { data: unknown; error: string | null; status?: number }) {
  if (path.endsWith("/overview")) return overview;
  if (path.endsWith("/safe-to-spend")) return { data: SAFE, error: null };
  if (path.includes("/cashflow-forecast")) {
    return { data: { generatedAt: "2026-12-05T00:00:00.000Z", currency: "TTD", horizonDays: 90, openingCash: 1, otherCurrencyCash: [], projectedClosingCash: 1, lowestProjectedCash: 1, dangerDates: [], scenarios: { expected: [{ date: "2026-12-05", cash: 1, inflow: 0, outflow: 0 }], conservative: [{ date: "2026-12-05", cash: 1, inflow: 0, outflow: 0 }], optimistic: [{ date: "2026-12-05", cash: 1, inflow: 0, outflow: 0 }] }, inflows: [], outflows: [], recommendations: [] }, error: null };
  }
  return { data: null, error: null };
}

/** The page's text as innerText gives it in a browser: each text node apart, whitespace folded. */
function pageText(root: HTMLElement): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** The metric card a label heads (MetricCard: the label, then the value, then its line). */
function tile(label: string): HTMLElement {
  const card = screen.getByText(label).closest(".kf-card-metric") as HTMLElement | null;
  expect(card, `a metric card labelled ${label}`).toBeTruthy();
  return card!;
}

async function renderOverview(overview: { data: unknown; error: string | null; status?: number }) {
  apiGetMock.mockImplementation(async (path: string) => answer(path, overview));
  const { default: FinancialFlowPage } = await import("../page");
  const view = render(<FinancialFlowPage />);
  await waitFor(() => expect(screen.getByText("Safe-to-Spend Breakdown")).toBeTruthy());
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe("Money > Overview: Owed to you and You owe (MONEY-OVERVIEW-OWED)", () => {
  it("MOO-01 shows the overview's outstandingInvoices and billsDue, with their counts, where the journeys read them", async () => {
    const { container } = await renderOverview({ data: OVERVIEW, error: null });

    expect(pageText(tile("Owed to you"))).toBe("Owed to you TTD 1,500 2 invoices");
    expect(pageText(tile("You owe"))).toBe("You owe TTD 250 1 bill");

    const text = pageText(container);
    expect(amountAfter(text, LABELS.owedToYou), "H1/I4 'owed to you' on the Overview").toBe(1_500);
    // Not the breakdown's "Bills Due (30d)" (125): the overview's billsDue, as the Pulse's 'you owe'.
    expect(amountAfter(text, LABELS.youOwe), "H1/I4 'you owe' on the Overview").toBe(250);
  });

  it("MOO-02 the five Pulse figures all read from the Overview, each the server's", async () => {
    const { container } = await renderOverview({ data: OVERVIEW, error: null });
    const text = pageText(container);
    const shown = Object.fromEntries(Object.entries(LABELS).map(([k, re]) => [k, amountAfter(text, re)]));
    expect(shown).toEqual({
      cash: OVERVIEW.cashBalance,
      owedToYou: OVERVIEW.outstandingInvoices,
      youOwe: OVERVIEW.billsDue,
      profit: OVERVIEW.netProfitThisMonth,
      safeToSpend: SAFE.safeToSpend,
    });
  });

  it("MOO-03 a refused overview read shows no figure for either tile, never a made-up 0", async () => {
    await renderOverview(REFUSED);
    await waitFor(() => expect(screen.getByText(/Some data failed to load: .*Overview/)).toBeTruthy());

    for (const label of ["Owed to you", "You owe"]) {
      const card = tile(label);
      expect(card.textContent, `${label} holds no amount`).not.toMatch(/\d/);
      expect(card.textContent).toMatch(/Not available/);
    }
  });
});
