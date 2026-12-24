import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FefoUomPanel } from "../fefo-uom-panel";

function addLot(lotNumber: string, qty: string, expiryDate: string) {
  fireEvent.change(screen.getByLabelText(/Lot Number/i), {
    target: { value: lotNumber },
  });
  fireEvent.change(screen.getByLabelText(/Lot Qty/i), {
    target: { value: qty },
  });
  fireEvent.change(screen.getByLabelText(/Expiry Date/i), {
    target: { value: expiryDate },
  });
  fireEvent.click(screen.getByRole("button", { name: /Add Lot/i }));
}

describe("FefoUomPanel", () => {
  it("starts collapsed by default so the suppliers directory stays uncluttered", () => {
    render(<FefoUomPanel />);
    const toggle = screen.getByRole("button", {
      name: /FEFO Lot Allocation, Expiry Scanner & Pack-Unit Converter/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Requested Qty/i)).toBeNull();
  });

  it("allocates non-expired lots in strict FEFO order, skips expired lots, and flags expiry alerts", () => {
    render(<FefoUomPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /FEFO Lot Allocation, Expiry Scanner & Pack-Unit Converter/i,
      }),
    );

    fireEvent.change(screen.getByLabelText(/^SKU$/i), {
      target: { value: "BAT-312-PACK" },
    });
    addLot("L-2025-EXPIRED", "40", "2026-12-01");
    addLot("L-2026-SOON", "15", "2027-01-02");
    addLot("L-2027-FEB", "25", "2027-02-05");
    addLot("L-2028-FRESH", "60", "2028-06-01");

    expect(screen.getByText(/Fulfilled: 30\/30 packs/i)).toBeTruthy();
    expect(screen.getByText(/Skipped Expired Lots: 1/i)).toBeTruthy();

    const allocList = screen.getByRole("list", { name: /FEFO Allocations/i });
    const allocItems = within(allocList).getAllByRole("listitem");
    expect(allocItems.length).toBe(2);
    expect(allocItems[0]).toHaveTextContent(/L-2026-SOON · 15 pack/i);
    expect(allocItems[1]).toHaveTextContent(/L-2027-FEB · 15 pack/i);

    const alertList = screen.getByRole("list", { name: /Lot Expiry Alerts/i });
    const alertItems = within(alertList).getAllByRole("listitem");
    expect(alertItems.length).toBe(3);
    expect(alertItems[0]).toHaveTextContent(/EXPIRED/i);
    expect(alertItems[1]).toHaveTextContent(/CRITICAL/i);
    expect(alertItems[2]).toHaveTextContent(/WARNING/i);
  });

  it("reports shortfall when requested quantity exceeds non-expired stock and converts multi-hop UoMs", () => {
    render(<FefoUomPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /FEFO Lot Allocation, Expiry Scanner & Pack-Unit Converter/i,
      }),
    );

    // Default UoM: 2 case -> 480 unit (2 * 10 * 4 * 6)
    expect(screen.getByText(/2 case = 480 unit/i)).toBeTruthy();
    expect(screen.getByText(/case → box → pack → unit/i)).toBeTruthy();

    addLot("L-2025-EXPIRED", "40", "2026-12-01");
    addLot("L-2026-SOON", "15", "2027-01-02");
    addLot("L-2027-FEB", "25", "2027-02-05");
    addLot("L-2028-FRESH", "60", "2028-06-01");

    // Non-expired stock totals 15 + 25 + 60 = 100 packs (expired 40 is never allocated)
    fireEvent.change(screen.getByLabelText(/Requested Qty/i), {
      target: { value: "120" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Shortfall: 20 packs \(allocated 100\)/i,
    );
  });
});
