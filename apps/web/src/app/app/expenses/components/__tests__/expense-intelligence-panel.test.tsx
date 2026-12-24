import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ExpenseIntelligencePanel } from "../expense-intelligence-panel";

describe("ExpenseIntelligencePanel", () => {
  afterEach(() => {
    cleanup();
  });

  const sampleExpenses = [
    { id: "e1", amount: 100, currency: "TTD", vendor: "Office Supply Co", category: { name: "Supplies" } },
    { id: "e2", amount: 105, currency: "TTD", vendor: "Office Supply Co", category: { name: "Supplies" } },
    { id: "e3", amount: 98, currency: "TTD", vendor: "Courier TT", category: { name: "Delivery" } },
    { id: "e4", amount: 102, currency: "TTD", vendor: "Courier TT", category: { name: "Delivery" } },
    { id: "e5", amount: 101, currency: "TTD", vendor: "Paper Plus", category: { name: "Supplies" } },
    { id: "e6", amount: 99, currency: "TTD", vendor: "Paper Plus", category: { name: "Supplies" } },
    { id: "e7", amount: 2400, currency: "TTD", vendor: "Unusual Equipment Spike", category: { name: "Equipment" } },
  ];

  it("detects live Z-score spend anomalies and runs deterministic seeded Monte Carlo cashflow runway", () => {
    render(<ExpenseIntelligencePanel expenses={sampleExpenses} defaultCurrency="TTD" />);

    // Collapsed by default
    expect(screen.queryByTestId("expense-anomaly-panel")).toBeNull();

    fireEvent.click(screen.getByTestId("expense-intelligence-toggle"));
    const list = screen.getByTestId("anomaly-list");
    expect(list.textContent).toContain("Unusual Equipment Spike");
    expect(list.textContent).toContain("TTD 2,400.00");

    // Switch to seeded Monte Carlo runway simulator
    fireEvent.click(screen.getByRole("tab", { name: /Runway/i }));
    const runway = screen.getByTestId("runway-output");
    expect(runway.textContent).toContain("Seeded Monte Carlo");
    expect(runway.textContent).toContain("TTD");

    // Negative control: invalid horizon fails closed
    fireEvent.change(screen.getByLabelText("Runway horizon months"), { target: { value: "0" } });
    expect(screen.getByTestId("runway-error").textContent).toMatch(/between 1 and 36/i);
  });

  it("deterministically parses receipts and bank transfer slips and fails closed on unparseable text", () => {
    render(<ExpenseIntelligencePanel expenses={sampleExpenses} defaultCurrency="TTD" />);
    fireEvent.click(screen.getByTestId("expense-intelligence-toggle"));
    fireEvent.click(screen.getByRole("tab", { name: /OCR Parse/i }));

    fireEvent.change(screen.getByLabelText("Paste receipt or bank transfer text"), {
      target: {
        value: "RECEIPT #RCP-2026-88\nDate: 2026-12-22\nVAT: TTD 25.00\nGRAND TOTAL: TTD 225.00",
      },
    });
    const out = screen.getByTestId("parsed-doc-output");
    expect(out.textContent).toContain("TTD 225.00");
    expect(out.textContent).toContain("TTD 25.00");
    expect(out.textContent).toContain("Deterministic match");

    // Negative control: unparseable garbage never fabricates amounts
    fireEvent.change(screen.getByLabelText("Paste receipt or bank transfer text"), {
      target: { value: "hello just checking in" },
    });
    expect(screen.getByTestId("parsed-doc-output").textContent).toContain("Not detected");
    expect(screen.getByTestId("parsed-doc-output").textContent).toContain("Manual review required");
  });
});
