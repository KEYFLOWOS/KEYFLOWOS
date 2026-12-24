import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ImpactGraphBlastRadiusPanel } from "../impact-graph-blast-radius-panel";

describe("ImpactGraphBlastRadiusPanel", () => {
  it("stays collapsed by default to keep /app/operations clean", () => {
    render(<ImpactGraphBlastRadiusPanel />);
    const toggle = screen.getByRole("button", {
      name: /Operational Blast-Radius & Dependency Graph/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText(/Operational Dependency Edges/i)).toBeNull();
  });

  it("computes deterministic downstream blast radius, shortest path, and detects dependency cycles", () => {
    render(<ImpactGraphBlastRadiusPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Operational Blast-Radius & Dependency Graph/i,
      }),
    );

    expect(screen.getByText(/6 impacted/i)).toBeTruthy();
    expect(
      screen.getByText(
        /^SupplierLeadTime → DeviceInventory → CustomOrderFulfillment → FittingAppointment → InvoiceSettlement → CashRunway$/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/ACYCLIC GRAPH \(8 nodes\)/i)).toBeTruthy();

    // Introduce a circular dependency and confirm fail-closed cycle detection
    fireEvent.change(screen.getByLabelText(/Operational Dependency Edges/i), {
      target: {
        value: "StageA -> StageB : feeds\nStageB -> StageA : deadlocks",
      },
    });
    expect(screen.getByText(/DEPENDENCY CYCLE DETECTED \(2 node\(s\)\)/i)).toBeTruthy();
    expect(screen.getByText(/StageA, StageB/)).toBeTruthy();
  });
});
