import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MonteCarloRunwayPanel } from "../monte-carlo-runway-panel";

describe("MonteCarloRunwayPanel", () => {
  it("starts collapsed by default to keep the general ledger uncluttered", () => {
    render(<MonteCarloRunwayPanel />);
    const toggle = screen.getByRole("button", {
      name: /E06 Monte Carlo Cashflow Runway Simulator/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Starting Cash/i)).toBeNull();
  });

  it("runs deterministic seeded P10-P90 Monte Carlo runway simulation with 0 LLM calls", () => {
    render(<MonteCarloRunwayPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /E06 Monte Carlo Cashflow Runway Simulator/i }),
    );

    expect(screen.getByText(/P10 \(Downside\)/i)).toBeTruthy();
    expect(screen.getByText(/P50 \(Median\)/i)).toBeTruthy();
    expect(screen.getByText(/P90 \(Upside\)/i)).toBeTruthy();
    expect(screen.getByText(/Seed: 20261213 .* 0 LLM calls/i)).toBeTruthy();

    const trajectory = screen.getByRole("list", {
      name: /Monthly Median Cash Trajectory/i,
    });
    expect(within(trajectory).getAllByRole("listitem").length).toBe(6);
  });

  it("raises a high cash-crunch alert and non-zero safety buffer when expenses outpace cash", () => {
    render(<MonteCarloRunwayPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: /E06 Monte Carlo Cashflow Runway Simulator/i }),
    );

    fireEvent.change(screen.getByLabelText(/Starting Cash/i), { target: { value: "5000" } });
    fireEvent.change(screen.getByLabelText(/Monthly Revenue/i), { target: { value: "4000" } });
    fireEvent.change(screen.getByLabelText(/Monthly Expenses/i), { target: { value: "10000" } });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/Cash-Crunch Risk: 100\.0%/i);
    expect(screen.getByText(/Recommended Safety Buffer:/i)).not.toHaveTextContent("0.00");
  });
});
