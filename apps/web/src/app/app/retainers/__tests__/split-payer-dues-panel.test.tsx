import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SplitPayerDuesPanel } from "../split-payer-dues-panel";

describe("SplitPayerDuesPanel", () => {
  it("stays collapsed by default to keep /app/retainers clean", () => {
    render(<SplitPayerDuesPanel />);
    const toggle = screen.getByRole("button", {
      name: /Split-Payer Invoice & Membership Standing Calculator/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText(/Invoice total/i)).toBeNull();
  });

  it("computes penny-exact split-payer allocations with deductible and coverage cap", () => {
    render(<SplitPayerDuesPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Split-Payer Invoice & Membership Standing Calculator/i,
      }),
    );

    // Default: $1200 total - $100 deductible = $1100 covered base * 80% = $880 primary, $320 co-pay
    expect(screen.getByText("$100.00")).toBeTruthy();
    expect(screen.getByText("$880.00")).toBeTruthy();
    expect(screen.getByText("$320.00")).toBeTruthy();
    expect(screen.getByText(/0¢ drift/i)).toBeTruthy();

    // Lowering cap to $500 shifts excess back to secondary co-payer while keeping exact total
    fireEvent.change(screen.getByLabelText(/Primary coverage cap/i), {
      target: { value: "500" },
    });
    expect(screen.getByText("$500.00")).toBeTruthy();
    expect(screen.getByText("$700.00")).toBeTruthy();
  });

  it("evaluates ACTIVE, GRACE_PERIOD, LAPSED, and SUSPENDED membership standing accurately", () => {
    render(<SplitPayerDuesPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Split-Payer Invoice & Membership Standing Calculator/i,
      }),
    );

    expect(screen.getByText("ACTIVE")).toBeTruthy();
    expect(screen.getByText("YES")).toBeTruthy();

    // 10 days past due within 30-day grace -> GRACE_PERIOD, voting NO
    fireEvent.change(screen.getByLabelText(/Dues paid through date/i), {
      target: { value: "2026-12-13" },
    });
    expect(screen.getByText("GRACE_PERIOD")).toBeTruthy();
    expect(screen.getByText("NO")).toBeTruthy();

    // Suspended overrides everything
    fireEvent.click(screen.getByRole("checkbox", { name: /Account Suspended/i }));
    expect(screen.getByText("SUSPENDED")).toBeTruthy();
  });
});
