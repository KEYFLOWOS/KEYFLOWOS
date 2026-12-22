/**
 * FU-WEB-MONEY-OVERVIEW-RECS-CRASH: Money > Overview (/app/financial-flow) shows the 90-day cash forecast as the
 * server answers it (GET finance/businesses/:b/cashflow-forecast, CashflowForecastService.forecast,
 * CashflowForecastDto in apps/server/src/modules/finance/cashflow-forecast.service.ts).
 *
 * The page typed that answer as { days, expected, conservative, optimistic, dangerDate, recommendations: string[] },
 * a shape the server never sends: each recommendation is { title, description, impact }, so a tenant with a
 * recommendation (cash going negative, invoices overdue) crashed the page into the error boundary (React: objects
 * are not valid as a React child), and the three scenario figures, absent from the answer, always showed 0.
 *
 *   MOF-01  each recommendation shows its title, description and impact; the page does not crash
 *   MOF-02  Expected, Conservative and Optimistic are each scenario's closing cash (its last point), in the
 *           forecast's currency, and the first danger date is named
 *   MOF-03  a scenario with no points shows no figure, never a made-up 0; no recommendations, no danger: none shown
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/financial-flow",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_mof_1" }));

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

const OVERVIEW = {
  cashBalance: -75,
  cashBasis: "ledger",
  cashCurrency: "TTD",
  otherCurrencyCash: [],
  revenueThisMonth: 0,
  expensesThisMonth: 75,
  netProfitThisMonth: -75,
  outstandingInvoices: 0,
  outstandingInvoiceCount: 0,
  overdueInvoices: 0,
  overdueInvoiceCount: 0,
  billsDue: 0,
  billsDueCount: 0,
  taxReserved: 0,
  currency: "TTD",
};

const SAFE = {
  safeToSpend: 0,
  cashBalance: -75,
  taxReserved: 0,
  billsDueNext30Days: 0,
  payrollReserved: 0,
  debtPaymentsDue: 0,
  operatingBuffer: 0,
  otherReserves: 0,
  currency: "TTD",
};

const point = (date: string, cash: number) => ({ date, cash, inflow: 0, outflow: 0 });

/** The forecast as CashflowForecastService.forecast answers it: every scenario's closing figure differs. */
const FORECAST = {
  generatedAt: "2026-12-05T12:00:00.000Z",
  currency: "TTD",
  horizonDays: 90,
  openingCash: -75,
  otherCurrencyCash: [],
  projectedClosingCash: 1_250,
  lowestProjectedCash: -75,
  dangerDates: [
    { date: "2026-12-05", projectedCash: -75, reason: "Projected cash below zero" },
    { date: "2026-12-06", projectedCash: -75, reason: "Projected cash below zero" },
  ],
  scenarios: {
    expected: [point("2026-12-05", -75), point("2027-03-05", 1_250)],
    conservative: [point("2026-12-05", -75), point("2027-03-05", 870)],
    optimistic: [point("2026-12-05", -75), point("2027-03-05", 1_640)],
  },
  inflows: [],
  outflows: [],
  recommendations: [
    {
      title: "Cash danger detected",
      description: "Your cash may go negative within 90 days. Consider collecting overdue invoices or delaying non-critical expenses.",
      impact: 75,
    },
    {
      title: "Collect overdue invoices",
      description: "Some invoices are overdue and may not pay on time. Proactive collection improves forecast accuracy.",
      impact: 2_400,
    },
  ],
};

function answer(path: string, forecast: unknown) {
  if (path.endsWith("/overview")) return { data: OVERVIEW, error: null };
  if (path.endsWith("/safe-to-spend")) return { data: SAFE, error: null };
  if (path.includes("/cashflow-forecast")) return { data: forecast, error: null };
  return { data: null, error: null };
}

/** The text of an element, each text node apart, whitespace folded (as innerText reads it in a browser). */
function textOf(root: HTMLElement): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** The forecast card: the section its title heads. */
function forecastCard(): HTMLElement {
  const title = screen.getByText("90-Day Cash Forecast");
  let el: HTMLElement | null = title;
  while (el && !el.textContent?.includes("Optimistic")) el = el.parentElement;
  expect(el, "the forecast card").toBeTruthy();
  return el!;
}

async function renderOverview(forecast: unknown) {
  apiGetMock.mockImplementation(async (path: string) => answer(path, forecast));
  const { default: FinancialFlowPage } = await import("../page");
  render(<FinancialFlowPage />);
  await waitFor(() => expect(screen.getByText("90-Day Cash Forecast")).toBeTruthy());
  return forecastCard();
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Money > Overview: the 90-day cash forecast as the server answers it (FU-WEB-MONEY-OVERVIEW-RECS-CRASH)", () => {
  it("MOF-01 each recommendation shows its title, description and impact, and the page does not crash", async () => {
    const card = await renderOverview(FORECAST);
    const text = textOf(card);
    for (const rec of FORECAST.recommendations) {
      expect(within(card).getByText(rec.title)).toBeTruthy();
      expect(text).toContain(rec.description);
    }
    expect(text).toMatch(/Cash danger detected.*TTD 75\b/);
    expect(text).toMatch(/Collect overdue invoices.*TTD 2,400\b/);
  });

  it("MOF-02 Expected, Conservative and Optimistic are each scenario's closing cash; the first danger date is named", async () => {
    // FU-WEB-FORECAST-TEST-TZ: pin locale output to a literal expected date ("12/5/2026")
    // and assert the formatted Date's local calendar parts stay on 2026-12-05 regardless
    // of the runner's timezone or locale (never shifting back to 12/4/2026 behind UTC).
    const origToLocaleDateString = Date.prototype.toLocaleDateString;
    const formattedCalendarParts: Array<{ year: number; month: number; day: number }> = [];
    vi.spyOn(Date.prototype, "toLocaleDateString").mockImplementation(function (this: Date) {
      formattedCalendarParts.push({
        year: this.getFullYear(),
        month: this.getMonth() + 1,
        day: this.getDate(),
      });
      return origToLocaleDateString.call(this, "en-US");
    });

    const card = await renderOverview(FORECAST);
    const text = textOf(card);
    expect(text).toContain("TTD 1,250 Expected");
    expect(text).toContain("TTD 870 Conservative");
    expect(text).toContain("TTD 1,640 Optimistic");
    expect(text).toContain("Danger: 12/5/2026");
    expect(text).not.toContain("Danger: 12/4/2026");
    expect(formattedCalendarParts).toContainEqual({ year: 2026, month: 12, day: 5 });
  });

  it("MOF-03 a scenario with no points shows no figure (never a made-up 0); no recommendations and no danger show none", async () => {
    const card = await renderOverview({
      ...FORECAST,
      dangerDates: [],
      recommendations: [],
      scenarios: { expected: [point("2026-12-05", 300)], conservative: [], optimistic: [point("2026-12-05", 300)] },
    });
    const text = textOf(card);
    expect(text).toContain("TTD 300 Expected");
    expect(text).toContain("— Conservative");
    expect(text).not.toMatch(/TTD 0\b/);
    expect(text).not.toContain("Danger");
    expect(text).not.toContain("Cash danger detected");
  });
});
