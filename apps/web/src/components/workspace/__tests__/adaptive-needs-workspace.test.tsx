import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AdaptiveNeedsWorkspace } from "../adaptive-needs-workspace";

describe("B04: AdaptiveNeedsWorkspace UI (Self-Adapting End-to-End Surface)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("fields plain-English user needs, activates Non-PHI hearing aid flow, and keeps unrelated capacity dormant", () => {
    render(<AdaptiveNeedsWorkspace />);

    const input = screen.getByTestId("needs-plain-input");
    fireEvent.change(input, {
      target: {
        value:
          "We fit hearing aids, send quotes, order custom ITE devices from suppliers, split bills with insurers, and track 6-month cleaning recalls",
      },
    });
    fireEvent.click(screen.getByTestId("adapt-workspace-btn"));

    expect(screen.getByTestId("non-phi-badge")).toBeTruthy();
    expect(screen.getByTestId("active-step-appointments_recalls")).toBeTruthy();
    expect(screen.getByTestId("active-step-supplier_orders")).toBeTruthy();
    expect(screen.getByTestId("active-step-split_payer_billing")).toBeTruthy();
    // Unneeded salon commissions stay dormant (not cluttering the active board)
    expect(screen.queryByTestId("active-step-staff_commissions")).toBeNull();
  });

  it("allows turning a dormant capability ON in one tap when the user's business expands", () => {
    render(<AdaptiveNeedsWorkspace />);

    fireEvent.click(screen.getByTestId("pack-chip-salon_studio"));
    expect(screen.getByTestId("active-step-staff_commissions")).toBeTruthy();
    expect(screen.queryByTestId("active-step-supplier_orders")).toBeNull();

    // Open Dormant Capacity tray and turn on Supplier Orders
    fireEvent.click(screen.getByTestId("toggle-dormant-btn"));
    expect(screen.getByTestId("dormant-need-supplier_orders")).toBeTruthy();
    fireEvent.click(screen.getByTestId("activate-need-supplier_orders"));

    expect(screen.getByTestId("active-step-supplier_orders")).toBeTruthy();
  });
});
