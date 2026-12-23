import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { PnlHealthScorecard } from "../pnl-health-scorecard";

describe("PnlHealthScorecard (Engine E05 deterministic health)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, scores strong P&L transparently, and withholds score on empty period", () => {
    const { rerender } = render(
      <PnlHealthScorecard
        metrics={{
          revenueTotal: 100000,
          revenueOutstanding: 5000,
          overdueCount: 0,
          expensesTotal: 40000,
          profitMarginPct: 60,
        }}
      />,
    );

    expect(screen.queryByTestId("pnl-health-body")).toBeNull();
    fireEvent.click(screen.getByTestId("pnl-health-toggle"));

    const scoreBox = screen.getByTestId("pnl-health-score");
    expect(scoreBox.textContent).toContain("STRONG");
    expect(scoreBox.textContent).toContain("Profit Margin");
    expect(scoreBox.textContent).toContain("35% weight");

    // Empty period must withhold score rather than fabricating a number
    rerender(
      <PnlHealthScorecard
        metrics={{
          revenueTotal: 0,
          revenueOutstanding: 0,
          overdueCount: 0,
          expensesTotal: 0,
          profitMarginPct: 0,
        }}
      />,
    );
    expect(screen.getByTestId("pnl-health-empty").textContent).toMatch(/withheld/i);
  });

  it("classifies loss-making overdue business as CRITICAL", () => {
    render(
      <PnlHealthScorecard
        metrics={{
          revenueTotal: 5000,
          revenueOutstanding: 45000,
          overdueCount: 10,
          expensesTotal: 25000,
          profitMarginPct: -400,
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("pnl-health-toggle"));
    expect(screen.getByTestId("pnl-health-score").textContent).toContain("CRITICAL");
  });
});
