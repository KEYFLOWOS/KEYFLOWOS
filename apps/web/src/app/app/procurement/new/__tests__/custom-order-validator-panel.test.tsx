import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CustomOrderValidatorPanel } from "../custom-order-validator-panel";

describe("CustomOrderValidatorPanel", () => {
  it("starts collapsed by default to keep procurement uncluttered", () => {
    render(<CustomOrderValidatorPanel />);
    const toggle = screen.getByRole("button", {
      name: /Custom-Order Spec & Dual-Approval Gate/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Industry Order Schema/i)).toBeNull();
  });

  it("blocks incomplete orders, unlocks on valid sample + dual sign-off, and emits formatted spec", () => {
    const onApplySpec = vi.fn();
    render(<CustomOrderValidatorPanel onApplySpec={onApplySpec} />);

    fireEvent.click(
      screen.getByRole("button", { name: /Custom-Order Spec & Dual-Approval Gate/i }),
    );

    expect(screen.getByText(/Blocked \(10 fields, 2 approvals, 0 PHI flags\)/i)).toBeTruthy();
    const insertBtn = screen.getByRole("button", {
      name: /Insert Validated Spec into Request/i,
    });
    expect(insertBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Load Valid Sample/i }));

    expect(screen.getByText(/Ready for supplier submission/i)).toBeTruthy();
    expect(insertBtn).not.toBeDisabled();

    fireEvent.click(insertBtn);
    expect(onApplySpec).toHaveBeenCalledTimes(1);
    const summary = onApplySpec.mock.calls[0][0] as string;
    expect(summary).toContain("custom_acoustic_device");
    expect(summary).toContain("ORD-ITE-2026-001");
    expect(summary).toContain("spec_actor_01");
  });

  it("fails closed when PHI enters a NON_PHI_PRACTICE order note and supports switching global industry schemas", () => {
    render(<CustomOrderValidatorPanel onApplySpec={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Custom-Order Spec & Dual-Approval Gate/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Load Valid Sample/i }));
    expect(screen.getByText(/Ready for supplier submission/i)).toBeTruthy();

    const noteInput = screen.getByLabelText(/Order Note/i);
    fireEvent.change(noteInput, {
      target: { value: "Patient audiogram diagnosis shows sensorineural hearing loss" },
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Fail-Closed Non-PHI Violation Detected/i,
    );
    expect(
      screen.getByRole("button", { name: /Insert Validated Spec into Request/i }),
    ).toBeDisabled();

    const schemaSelect = screen.getByLabelText(/Industry Order Schema/i);
    fireEvent.change(schemaSelect, { target: { value: "hvac_fabrication_order" } });
    fireEvent.click(screen.getByRole("button", { name: /Load Valid Sample/i }));
    expect(screen.getByText(/Ready for supplier submission/i)).toBeTruthy();
  });
});
