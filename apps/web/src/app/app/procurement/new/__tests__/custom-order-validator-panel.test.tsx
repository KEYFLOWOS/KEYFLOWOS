import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CustomOrderValidatorPanel } from "../custom-order-validator-panel";

function fillValidAcousticOrder() {
  const inputs: Array<[RegExp, string]> = [
    [/Order Reference/i, "ORD-ITE-2026-001"],
    [/Supplier ID/i, "SUP-ACOUSTIC-01"],
    [/Side/i, "BILATERAL"],
    [/Shell Style/i, "ITE"],
    [/Vent Size/i, "1.4"],
    [/Receiver Power Class/i, "MEDIUM-60"],
    [/Shell Color Code/i, "BEIGE-02"],
    [/3D Impression Scan ID/i, "SCAN-3D-98412"],
    [/Warranty Months/i, "24"],
    [/Quoted Unit Price/i, "145000"],
    [/Technical \/ Clinical Sign-Off/i, "spec_actor_01"],
    [/Commercial Sign-Off/i, "mgr_actor_02"],
  ];
  for (const [label, value] of inputs) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

describe("CustomOrderValidatorPanel", () => {
  it("starts collapsed by default to keep procurement uncluttered", () => {
    render(<CustomOrderValidatorPanel />);
    const toggle = screen.getByRole("button", {
      name: /Custom-Order Spec & Dual-Approval Gate/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Industry Order Schema/i)).toBeNull();
  });

  it("blocks incomplete orders, unlocks on complete user input + dual sign-off, and emits formatted spec", () => {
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

    fillValidAcousticOrder();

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
    fillValidAcousticOrder();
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
    expect(screen.getByLabelText(/Design Airflow \(CFM\)/i)).toBeTruthy();
    expect(screen.getByText(/Blocked \(7 fields, 2 approvals, 0 PHI flags\)/i)).toBeTruthy();
  });
});
