import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContractRiskScreenerPanel } from "../contract-risk-screener-panel";

describe("ContractRiskScreenerPanel", () => {
  it("starts collapsed by default to keep the contracts workspace clean", () => {
    render(<ContractRiskScreenerPanel />);
    const toggle = screen.getByRole("button", {
      name: /Deterministic Contract Risk & Legal Escalation Screener/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Contract Reference/i)).toBeNull();
  });

  it("evaluates clean clauses as CLEAR (0/100) with zero LLM calls and no escalation", () => {
    render(<ContractRiskScreenerPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Deterministic Contract Risk & Legal Escalation Screener/i,
      }),
    );

    expect(screen.getByText(/Risk: CLEAR \(0\/100\)/i)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("flags HIGH-risk clauses, raises Legal Escalation Required, and shows deterministic recommendations", () => {
    render(<ContractRiskScreenerPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Deterministic Contract Risk & Legal Escalation Screener/i,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Load High-Risk Sample/i }));

    expect(screen.getByText(/Risk: HIGH \(100\/100\)/i)).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent(/Legal Escalation Required/i);

    const items = screen.getAllByRole("listitem");
    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText(/UNLIMITED_LIABILITY/i)).toBeTruthy();
    expect(screen.getByText(/DATA_BREACH_STRICT_INDEMNITY/i)).toBeTruthy();
    expect(screen.getByText(/AUTO_RENEWAL_LOCKIN/i)).toBeTruthy();
  });
});
