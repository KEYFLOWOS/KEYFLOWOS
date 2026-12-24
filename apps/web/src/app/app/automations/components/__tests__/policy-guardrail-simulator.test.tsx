import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { PolicyGuardrailSimulator } from "../policy-guardrail-simulator";

describe("PolicyGuardrailSimulator (Engine E03)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, escalates high staff refunds, allows owner refunds, and fails closed on invalid discounts", () => {
    render(<PolicyGuardrailSimulator />);
    expect(screen.queryByTestId("policy-simulator-body")).toBeNull();

    fireEvent.click(screen.getByTestId("policy-simulator-toggle"));
    // Default: STAFF + refund 750 -> ESCALATE
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("escalate");
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("ESCALATE-HIGH-REFUND");

    // Switch role to OWNER -> ALLOW
    fireEvent.change(screen.getByLabelText("Actor role"), { target: { value: "OWNER" } });
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("allow");

    // Negative control: discount > 100% -> DENY even for OWNER
    fireEvent.change(screen.getByLabelText("Commerce operation"), { target: { value: "discount" } });
    fireEvent.change(screen.getByLabelText("Discount percentage"), { target: { value: "120" } });
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("deny");
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("DENY-NEGATIVE-OR-OVER-100");
  });

  it("enforces fail-closed LC-D40a LLM escalation policy for unknown mechanisms and unjustified MECH:M11 calls", () => {
    render(<PolicyGuardrailSimulator />);
    fireEvent.click(screen.getByTestId("policy-simulator-toggle"));
    fireEvent.click(screen.getByRole("tab", { name: /LC-D40a LLM Escalation Gate/i }));

    // Empty justification on MECH:M11 -> deny
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("deny");

    // Unknown mechanism -> fail-closed deny
    fireEvent.change(screen.getByLabelText("Computational mechanism"), {
      target: { value: "MECH:UNKNOWN" },
    });
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("DEFAULT_FAIL_CLOSED");

    // Deterministic MECH:M03 -> allow immediately without LLM justification
    fireEvent.change(screen.getByLabelText("Computational mechanism"), {
      target: { value: "MECH:M03" },
    });
    expect(screen.getByTestId("policy-verdict-box").textContent).toContain("ALLOW-DETERMINISTIC-M01-M10");
  });
});
