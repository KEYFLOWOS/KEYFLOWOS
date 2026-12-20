/**
 * FU-WEB-INTEL-PANEL-DAY-SHIFT: month grouping in FinancialIntelligencePanel
 * must not shift the 1st of a month into the previous month in time zones
 * behind UTC (e.g. America/Port_of_Spain, America/Los_Angeles).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

const apiGetMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiGet: apiGetMock }));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_intel_tz" }));

import {
  FinancialIntelligencePanel,
  forecastMonthLabel,
} from "../financial-intelligence-panel";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FU-WEB-INTEL-PANEL-DAY-SHIFT: UTC-safe forecast month labels", () => {
  it("maps 1st-of-month ISO dates to their own calendar month without shifting backward", () => {
    expect(forecastMonthLabel("2026-01-01")).toBe("Jan");
    expect(forecastMonthLabel("2026-04-01")).toBe("Apr");
    expect(forecastMonthLabel("2026-04-01T00:00:00.000Z")).toBe("Apr");
    expect(forecastMonthLabel("2026-10-01")).toBe("Oct");
  });

  it("groups 1st-of-month forecast points under their own months when rendered", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.includes("cashflow-forecast")) {
        return {
          data: {
            currency: "TTD",
            scenarios: {
              expected: [
                { date: "2026-04-01", cash: 12000 },
                { date: "2026-05-01", cash: 14000 },
                { date: "2026-06-01", cash: 16000 },
              ],
              conservative: [
                { date: "2026-04-01", cash: 10000 },
                { date: "2026-05-01", cash: 11000 },
                { date: "2026-06-01", cash: 12000 },
              ],
              optimistic: [
                { date: "2026-04-01", cash: 15000 },
                { date: "2026-05-01", cash: 17000 },
                { date: "2026-06-01", cash: 19000 },
              ],
            },
            dangerDates: [],
          },
        };
      }
      if (path.includes("intelligence/insight")) {
        return { data: { headline: "Cash steady", body: "Positive runway.", source: "rules" } };
      }
      if (path.includes("expense-breakdown")) {
        return { data: { items: [] } };
      }
      if (path.includes("/overview")) {
        return {
          data: {
            cashBalance: 12000,
            revenueThisMonth: 5000,
            expensesThisMonth: 2000,
            netProfitThisMonth: 3000,
            currency: "TTD",
          },
        };
      }
      return { data: null };
    });

    render(<FinancialIntelligencePanel />);

    await waitFor(() => {
      expect(screen.getByText("Apr")).toBeTruthy();
    });
    expect(screen.getByText("May")).toBeTruthy();
    expect(screen.getByText("Jun")).toBeTruthy();
    expect(screen.queryByText("Mar")).toBeNull();
  });
});
