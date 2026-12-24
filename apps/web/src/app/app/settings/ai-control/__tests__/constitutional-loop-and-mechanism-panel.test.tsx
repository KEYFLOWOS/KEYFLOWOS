import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConstitutionalLoopAndMechanismPanel } from "../constitutional-loop-and-mechanism-panel";

describe("ConstitutionalLoopAndMechanismPanel", () => {
  it("starts collapsed by default so AI control settings stay uncluttered", () => {
    render(<ConstitutionalLoopAndMechanismPanel businessId="biz_test" />);
    const toggle = screen.getByRole("button", {
      name: /Constitutional Loop Hash Verifier \(D-380\) & Deterministic Mechanism Gate \(LC-D40a\)/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Loop ID/i)).toBeNull();
  });

  it("enforces RULE-D-380 settings-hash drift invalidation and revocation fail-closed", () => {
    render(<ConstitutionalLoopAndMechanismPanel businessId="biz_test" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Constitutional Loop Hash Verifier \(D-380\) & Deterministic Mechanism Gate \(LC-D40a\)/i,
      }),
    );

    // Before capturing approval envelope -> APPROVAL_MISSING
    expect(screen.getByRole("alert")).toHaveTextContent(/APPROVAL_MISSING/i);

    // Capture approval envelope -> valid
    fireEvent.click(screen.getByRole("button", { name: /Capture Approval Envelope/i }));
    expect(screen.getByText(/LOOP_APPROVAL_VALID/i)).toBeTruthy();

    // Mutate cadence after approval -> APPROVAL_INVALIDATED_SETTINGS_DRIFT
    fireEvent.change(screen.getByLabelText(/Cadence \(minutes\)/i), {
      target: { value: "15" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/APPROVAL_INVALIDATED_SETTINGS_DRIFT/i);

    // Restore cadence and revoke -> APPROVAL_REVOKED
    fireEvent.change(screen.getByLabelText(/Cadence \(minutes\)/i), {
      target: { value: "60" },
    });
    expect(screen.getByText(/LOOP_APPROVAL_VALID/i)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Revoke Approval Envelope/i));
    expect(screen.getByRole("alert")).toHaveTextContent(/APPROVAL_REVOKED/i);
  });

  it("enforces LC-D40a deterministic-only refusal when LLM escalation is requested", () => {
    render(<ConstitutionalLoopAndMechanismPanel businessId="biz_test" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Constitutional Loop Hash Verifier \(D-380\) & Deterministic Mechanism Gate \(LC-D40a\)/i,
      }),
    );

    // Select a DETERMINISTIC_ONLY operation and request LLM escalation -> DENIED
    fireEvent.change(screen.getByLabelText(/Registered Operation/i), {
      target: { value: "genesis_verify_gate" },
    });
    fireEvent.click(screen.getByLabelText(/Request LLM Escalation/i));
    expect(screen.getByText(/DENIED \(DETERMINISTIC_MECHANISM_REQUIRED\)/i)).toBeTruthy();
  });
});
