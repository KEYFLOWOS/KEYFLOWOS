import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CredentialsCommissionPanel } from "../components/credentials-commission-panel";

describe("CredentialsCommissionPanel", () => {
  it("stays collapsed by default to keep /app/settings/team uncluttered", () => {
    render(<CredentialsCommissionPanel />);
    const toggle = screen.getByRole("button", {
      name: /Staff Credentials Gate & Commission Split Evaluator/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText(/Required credential codes/i)).toBeNull();
  });

  it("evaluates staff credential expiry gates and blocks dispatch when a required license is expired or missing", () => {
    render(<CredentialsCommissionPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Staff Credentials Gate & Commission Split Evaluator/i,
      }),
    );

    expect(screen.getByText(/ELIGIBLE FOR DISPATCH/i)).toBeTruthy();
    expect(screen.getByText(/Expiring soon \(≤30d\): CPR_CERT/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Held credential 2 expiry/i), {
      target: { value: "2026-12-01" },
    });
    expect(screen.getByText(/BLOCKED FROM DISPATCH/i)).toBeTruthy();
    expect(screen.getByText(/Missing \/ expired: CPR_CERT/i)).toBeTruthy();
  });

  it("computes penny-exact minor-unit commission splits with zero floating-point drift", () => {
    render(<CredentialsCommissionPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Staff Credentials Gate & Commission Split Evaluator/i,
      }),
    );

    // Default: gross $2500.00 - $150.00 deduction = $2350.00 net * 35% = $822.50 provider / $1527.50 house
    expect(screen.getByText("$2350.00")).toBeTruthy();
    expect(screen.getByText("$822.50")).toBeTruthy();
    expect(screen.getByText("$1527.50")).toBeTruthy();
    expect(screen.getByText(/0¢ drift/i)).toBeTruthy();
  });
});
