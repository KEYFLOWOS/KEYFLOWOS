/**
 * FU-MONEY-TILES-REFUSED-ZERO + FU-WEB-FORECAST-IMPACT-LABEL:
 *  - On a refused or failed overview read, Cash Balance, Overdue, and Net Profit (MTD)
 *    show "—" / "Not available" instead of a made-up "TTD 0".
 *  - journey-text.ts amountAfter returns null for unavailable tiles instead of stealing
 *    the next tile's figure (PR #431 correctness m2).
 *  - Cashflow forecast recommendations label their impact ("Estimated impact: TTD ...").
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

vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_mtr_1" }));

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

const FORECAST = {
  generatedAt: "2026-12-05T12:00:00.000Z",
  currency: "TTD",
  horizonDays: 90,
  openingCash: 350,
  otherCurrencyCash: [],
  projectedClosingCash: 1_250,
  lowestProjectedCash: 200,
  dangerDates: [],
  scenarios: {
    expected: [{ date: "2026-12-05", cash: 350, inflow: 0, outflow: 0 }],
    conservative: [{ date: "2026-12-05", cash: 250, inflow: 0, outflow: 0 }],
    optimistic: [{ date: "2026-12-05", cash: 450, inflow: 0, outflow: 0 }],
  },
  inflows: [],
  outflows: [],
  recommendations: [
    {
      title: "Collect overdue invoices",
      description: "Proactive collection improves cash position.",
      impact: 2_400,
    },
  ],
};

function pageText(root: HTMLElement): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function tile(label: string): HTMLElement {
  const card = screen
    .getAllByText(label)
    .map((el) => el.closest(".kf-card-metric") as HTMLElement | null)
    .find((el): el is HTMLElement => el !== null);
  expect(card, `metric card ${label}`).toBeTruthy();
  return card!;
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe("FU-MONEY-TILES-REFUSED-ZERO & FU-WEB-FORECAST-IMPACT-LABEL", () => {
  it("[MTR-01] refused overview shows em-dash and Not available on Cash Balance, Overdue, and Net Profit (MTD), never TTD 0", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.endsWith("/overview")) {
        return { data: null, error: "Insufficient permissions: revenue requires read access", status: 403 };
      }
      if (path.endsWith("/safe-to-spend")) return { data: SAFE, error: null };
      if (path.includes("/cashflow-forecast")) return { data: FORECAST, error: null };
      return { data: null, error: null };
    });

    const { default: FinancialFlowPage } = await import("../page");
    const { container } = render(<FinancialFlowPage />);
    await waitFor(() => expect(screen.getByText("Safe-to-Spend Breakdown")).toBeTruthy());

    for (const label of ["Cash Balance", "Owed to you", "You owe", "Overdue", "Net Profit (MTD)"]) {
      const card = tile(label);
      expect(card.textContent, `${label} must not show a fabricated 0`).not.toMatch(/\d/);
      expect(card.textContent).toContain("—");
      expect(card.textContent).toContain("Not available");
    }

    // m2: journeys reader does not steal a later tile's figure across unavailable tiles
    const text = pageText(container);
    expect(amountAfter(text, /\bcash(?: balance| on hand)?\b/i)).toBeNull();
    expect(amountAfter(text, /owed to you|money owed|receivable/i)).toBeNull();
    expect(amountAfter(text, /you owe|bills (?:due|to pay)|payable/i)).toBeNull();
    expect(amountAfter(text, /(?:this month'?s )?(?:net )?profit/i)).toBeNull();
    expect(amountAfter(text, /safe.to.spend/i)).toBe(SAFE.safeToSpend);
  });

  it("[MTR-02] amountAfter returns null when a label is followed by an em-dash placeholder right before another labeled figure", () => {
    const sample = "Cash Balance — Not available Safe to Spend TTD 75 Overdue — Net Profit (MTD) TTD 200";
    expect(amountAfter(sample, /\bcash balance\b/i)).toBeNull();
    expect(amountAfter(sample, /\boverdue\b/i)).toBeNull();
    expect(amountAfter(sample, /safe to spend/i)).toBe(75);
    expect(amountAfter(sample, /net profit/i)).toBe(200);
  });

  it("[MTR-03] forecast recommendation labels its impact amount with Estimated impact", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.endsWith("/overview")) {
        return {
          data: {
            cashBalance: 350,
            cashBasis: "ledger",
            cashCurrency: "TTD",
            otherCurrencyCash: [],
            revenueThisMonth: 500,
            expensesThisMonth: 150,
            netProfitThisMonth: 350,
            outstandingInvoices: 0,
            outstandingInvoiceCount: 0,
            overdueInvoices: 0,
            overdueInvoiceCount: 0,
            billsDue: 0,
            billsDueCount: 0,
            taxReserved: 0,
            currency: "TTD",
          },
          error: null,
        };
      }
      if (path.endsWith("/safe-to-spend")) return { data: SAFE, error: null };
      if (path.includes("/cashflow-forecast")) return { data: FORECAST, error: null };
      return { data: null, error: null };
    });

    const { default: FinancialFlowPage } = await import("../page");
    render(<FinancialFlowPage />);
    await waitFor(() => expect(screen.getByText("90-Day Cash Forecast")).toBeTruthy());
    expect(screen.getByText(/Estimated impact:\s*TTD 2,400/)).toBeTruthy();
  });
});
