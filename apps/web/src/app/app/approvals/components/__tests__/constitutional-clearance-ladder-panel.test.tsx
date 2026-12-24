import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConstitutionalClearanceLadderPanel } from "../constitutional-clearance-ladder-panel";

describe("ConstitutionalClearanceLadderPanel", () => {
  it("starts collapsed by default so approvals stays uncluttered", () => {
    render(<ConstitutionalClearanceLadderPanel />);
    const toggle = screen.getByRole("button", {
      name: /Constitutional Control Ladder & Approval Lifecycle Verifier/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Policy Engine Outcome/i)).toBeNull();
  });

  it("composes the monotonic 8-outcome control supremum without ever downgrading strictness", () => {
    render(<ConstitutionalClearanceLadderPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Constitutional Control Ladder & Approval Lifecycle Verifier/i,
      }),
    );

    // Default: AUTO (0) + FORMAL_APPROVAL (4) + QUICK_CONFIRM (2) -> FORMAL_APPROVAL (4/7)
    expect(
      screen.getByText(/Composed Control Outcome: FORMAL_APPROVAL \(Rank 4\/7\)/i),
    ).toBeTruthy();

    // Escalate compliance to STEP_UP_AUTH (6)
    fireEvent.change(screen.getByLabelText(/Compliance Gate Outcome/i), {
      target: { value: "STEP_UP_AUTH" },
    });
    expect(
      screen.getByText(/Composed Control Outcome: STEP_UP_AUTH \(Rank 6\/7\)/i),
    ).toBeTruthy();

    // Escalate policy to BLOCK (7) -> monotonic supremum locks at BLOCK
    fireEvent.change(screen.getByLabelText(/Policy Engine Outcome/i), {
      target: { value: "BLOCK" },
    });
    expect(screen.getByText(/Composed Control Outcome: BLOCK \(Rank 7\/7\)/i)).toBeTruthy();
  });

  it("enforces APPROVAL_STATE_MACHINE legal transitions, guards, and terminal-state immutability", () => {
    render(<ConstitutionalClearanceLadderPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Constitutional Control Ladder & Approval Lifecycle Verifier/i,
      }),
    );

    // Default: PENDING + APPROVE with authorized non-expired reviewer -> ALLOWED -> APPROVED
    expect(screen.getByText(/ALLOWED: PENDING → APPROVED/i)).toBeTruthy();
    expect(screen.getByText(/outbox:approval\.approved/i)).toBeTruthy();

    // Marking expired fails closed with GUARD_FAILED
    fireEvent.click(screen.getByLabelText(/Approval Expired/i));
    expect(screen.getByRole("alert")).toHaveTextContent(/DENIED \(GUARD_FAILED\)/i);

    // Switching to terminal state EXECUTED fails closed with TERMINAL_STATE
    fireEvent.change(screen.getByLabelText(/Current State/i), {
      target: { value: "EXECUTED" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/DENIED \(TERMINAL_STATE\)/i);
  });
});
