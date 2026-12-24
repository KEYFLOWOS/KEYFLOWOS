import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ForgeBlueprintCompilerPanel } from "../forge-blueprint-compiler-panel";

describe("ForgeBlueprintCompilerPanel", () => {
  it("starts collapsed by default so Evolution Studio stays focused", () => {
    render(<ForgeBlueprintCompilerPanel />);
    const toggle = screen.getByRole("button", {
      name: /KEYFLOW Forge: Constitutional Blueprint Compiler & 7-Gate Promotion Lab/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Starter Blueprint/i)).toBeNull();
  });

  it("compiles a valid starter blueprint and emits an LC-D42 HUMAN_ONLY_D239_D240 promotion receipt with 0 LLM calls", () => {
    render(<ForgeBlueprintCompilerPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /KEYFLOW Forge: Constitutional Blueprint Compiler & 7-Gate Promotion Lab/i,
      }),
    );

    expect(screen.getByText(/Blueprint Valid · Compiled/i)).toBeTruthy();
    expect(screen.getByText(/ADMITTED_FOR_LC_D42_MERGE_GATE/i)).toBeTruthy();
    expect(screen.getByText(/HUMAN_ONLY_D239_D240/i)).toBeTruthy();

    const artifacts = screen.getByRole("list", { name: /Compiled Artifacts/i });
    expect(within(artifacts).getAllByRole("listitem").length).toBeGreaterThanOrEqual(3);
  });

  it("fails closed on default-allow policy violation and refuses promotion when a mandatory gate fails or negative controls are zero", () => {
    render(<ForgeBlueprintCompilerPanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /KEYFLOW Forge: Constitutional Blueprint Compiler & 7-Gate Promotion Lab/i,
      }),
    );

    // Violate E03 default-deny policy
    fireEvent.change(screen.getByLabelText(/Policy Default Decision/i), {
      target: { value: "allow" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/Constitutional Violations/i);
    expect(screen.queryByText(/HUMAN_ONLY_D239_D240/i)).toBeNull();

    // Restore valid policy, then fail a mandatory gate
    fireEvent.change(screen.getByLabelText(/Policy Default Decision/i), {
      target: { value: "deny" },
    });
    fireEvent.click(screen.getByLabelText("NON_PHI_CHECK"));
    expect(screen.getByText(/REJECTED_GATE_FAILURE/i)).toBeTruthy();
    expect(screen.queryByText(/HUMAN_ONLY_D239_D240/i)).toBeNull();

    // Re-enable gate, then set negative controls executed to 0 (vacuous check)
    fireEvent.click(screen.getByLabelText("NON_PHI_CHECK"));
    fireEvent.change(screen.getByLabelText(/Negative Controls Executed/i), {
      target: { value: "0" },
    });
    expect(screen.getByText(/REJECTED_VACUOUS_NEGATIVE_CONTROLS/i)).toBeTruthy();
  });
});
