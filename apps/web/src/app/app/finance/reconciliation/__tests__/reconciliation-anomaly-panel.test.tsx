import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  ReconciliationAnomalyScreenerPanel,
  type ReconciliationAnomalyBankRow,
} from "../reconciliation-anomaly-panel";

afterEach(() => {
  cleanup();
});

const BANK_ROWS: ReconciliationAnomalyBankRow[] = [
  { id: "b1", date: "2026-12-01T00:00:00.000Z", description: "POS Settlement", amount: 100, reference: "R1", status: "MATCHED" },
  { id: "b2", date: "2026-12-02T00:00:00.000Z", description: "POS Settlement", amount: 105, reference: "R2", status: "MATCHED" },
  { id: "b3", date: "2026-12-03T00:00:00.000Z", description: "POS Settlement", amount: 98, reference: "R3", status: "MATCHED" },
  { id: "b4", date: "2026-12-04T00:00:00.000Z", description: "POS Settlement", amount: 102, reference: "R4", status: "MATCHED" },
  { id: "b5", date: "2026-12-05T00:00:00.000Z", description: "POS Settlement", amount: 101, reference: "R5", status: "MATCHED" },
  { id: "b6", date: "2026-12-06T00:00:00.000Z", description: "POS Settlement", amount: 99, reference: "R6", status: "MATCHED" },
  { id: "b7", date: "2026-12-07T00:00:00.000Z", description: "Wire Transfer Spike", amount: -2500, reference: "W9", status: "UNMATCHED" },
  { id: "b8", date: "2026-12-08T00:00:00.000Z", description: "Bank Fee", amount: -25, reference: null, status: "UNMATCHED" },
  { id: "b9", date: "2026-12-08T00:00:00.000Z", description: "Bank Fee", amount: -25, reference: null, status: "UNMATCHED" },
];

describe("ReconciliationAnomalyScreenerPanel (Engine E05 — Activity 12)", () => {
  it("shows honest minimum-sample guidance when fewer than 3 active bank rows exist", () => {
    render(
      <ReconciliationAnomalyScreenerPanel
        bankTransactions={BANK_ROWS.slice(0, 2)}
        ledgerOpen={[]}
        reconciliations={[]}
        currency="TTD"
      />,
    );

    expect(
      screen.getByText(/Import at least 3 non-ignored bank statement rows/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/No anomalies flagged/i)).toBeInTheDocument();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("flags statistical magnitude outliers and duplicate bank entries deterministically without role=alert", () => {
    const onSelectBankRow = vi.fn();
    render(
      <ReconciliationAnomalyScreenerPanel
        bankTransactions={BANK_ROWS}
        ledgerOpen={[
          { transactionId: "l1", date: "2026-12-07", amount: -2000, description: "Supplier wire" },
        ]}
        reconciliations={[
          {
            id: "rec_1",
            periodStart: "2026-12-01",
            periodEnd: "2026-12-31",
            difference: -50,
            status: "OPEN",
          },
        ]}
        currency="TTD"
        onSelectBankRow={onSelectBankRow}
      />,
    );

    // Flags the -2500 spike as a HIGH magnitude outlier at default 2.0σ
    expect(screen.getByText(/Statistical magnitude outliers \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText("Wire Transfer Spike")).toBeInTheDocument();
    // Flags the duplicate Bank Fee (-25 on 2026-12-08 ×2)
    expect(screen.getByText(/Potential duplicate bank entries \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText("×2")).toBeInTheDocument();
    // Open diff sessions count
    expect(screen.getByText(/Open diff sessions: 1/i)).toBeInTheDocument();
    // Clicking "Select row" selects the unmatched outlier row in the reconciliation workbench
    fireEvent.click(screen.getByRole("button", { name: "Select row" }));
    expect(onSelectBankRow).toHaveBeenCalledWith("b7");
    // H11 E2E invariant: reconciliation page asserts [role=alert] count is 0
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("updates outlier findings interactively when sensitivity threshold changes", () => {
    render(
      <ReconciliationAnomalyScreenerPanel
        bankTransactions={BANK_ROWS}
        ledgerOpen={[]}
        reconciliations={[]}
        currency="TTD"
      />,
    );

    expect(screen.getByText(/Statistical magnitude outliers \(1\)/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Outlier sensitivity/i), {
      target: { value: "3" },
    });
    expect(
      screen.getByText(/fall within 3\.0σ of the account magnitude distribution/i),
    ).toBeInTheDocument();
  });

  it("excludes IGNORED bank rows from anomaly and duplicate calculations", () => {
    const withIgnored: ReconciliationAnomalyBankRow[] = BANK_ROWS.map((row) =>
      row.id === "b7" || row.id === "b9" ? { ...row, status: "IGNORED" } : row,
    );
    render(
      <ReconciliationAnomalyScreenerPanel
        bankTransactions={withIgnored}
        ledgerOpen={[]}
        reconciliations={[]}
        currency="TTD"
      />,
    );

    expect(screen.queryByText("Wire Transfer Spike")).not.toBeInTheDocument();
    expect(screen.queryByText(/Potential duplicate bank entries/i)).not.toBeInTheDocument();
  });
});
