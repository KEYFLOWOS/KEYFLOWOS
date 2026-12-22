import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const createApprovalRequestMock = vi.fn().mockResolvedValue({ data: { id: "apr_new_1" } });

vi.mock("@/lib/client", () => ({
  createApprovalRequest: (...args: unknown[]) => createApprovalRequestMock(...args),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { toast } from "sonner";
import { GovernanceScreeningPanel } from "../governance-screening-panel";

describe("D02: GovernanceScreeningPanel inside Approvals UI (Contract Risk + Memory Rules + Custom Orders)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("kf_business_id", "biz_d02_ui");
    createApprovalRequestMock.mockReset();
    createApprovalRequestMock.mockResolvedValue({ data: { id: "apr_new_1" }, error: null });
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it("screens HIGH-risk contract clauses deterministically and submits a legal escalation approval", async () => {
    render(<GovernanceScreeningPanel />);

    fireEvent.change(screen.getByTestId("contract-clauses-input"), {
      target: {
        value:
          "Liability\nVendor shall carry unlimited liability and may unilaterally modify fees without notice.",
      },
    });

    expect(screen.getByTestId("contract-risk-badge").textContent).toContain("HIGH");
    expect(screen.getByTestId("contract-flag-UNLIMITED_LIABILITY")).toBeTruthy();

    fireEvent.click(screen.getByTestId("escalate-contract-btn"));
    await waitFor(() => {
      expect(createApprovalRequestMock).toHaveBeenCalledTimes(1);
    });
    expect(createApprovalRequestMock.mock.calls[0]?.[0]).toBe("biz_d02_ui");
    expect(createApprovalRequestMock.mock.calls[0]?.[1]).toMatchObject({
      requestType: "contract_legal_escalation",
    });
  });

  it("extracts PROPOSED organizational memory rules from transcripts and submits them for human approval", async () => {
    render(<GovernanceScreeningPanel />);

    fireEvent.change(screen.getByTestId("memory-transcript-input"), {
      target: {
        value:
          "Owner: Going forward, always require dual approval on supplier orders above 1000.\nStaff: Noted!",
      },
    });

    expect(screen.getByTestId("memory-digest-results").textContent).toContain("PROPOSED");
    const submitBtn = screen.getByTestId("submit-rule-rule_prop_approvals_digest_1");
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createApprovalRequestMock).toHaveBeenCalledTimes(1);
    });
    expect(createApprovalRequestMock.mock.calls[0]?.[1]).toMatchObject({
      requestType: "business_rule_proposal",
    });
  });

  it("switches across multi-industry custom-order schemas and detects missing fields + Non-PHI violations", () => {
    render(<GovernanceScreeningPanel />);

    fireEvent.change(screen.getByTestId("custom-order-schema-select"), {
      target: { value: "medical_supply_kit" },
    });
    fireEvent.change(screen.getByTestId("custom-order-payload-input"), {
      target: {
        value: JSON.stringify({
          orderReference: "MED-1",
          supplierId: "sup_1",
          diagnosisCode: "ICD10-Z00",
        }),
      },
    });

    const resultText = screen.getByTestId("custom-order-result").textContent ?? "";
    expect(resultText).toContain("BLOCKED");
    expect(resultText).toContain("Non-PHI Violations");
  });

  it("RND-B T1: shows refusal and skips success toast when contract escalation is refused", async () => {
    createApprovalRequestMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });
    const onCreated = vi.fn();
    render(<GovernanceScreeningPanel onApprovalCreated={onCreated} />);

    fireEvent.change(screen.getByTestId("contract-clauses-input"), {
      target: { value: "Liability\nVendor shall carry unlimited liability." },
    });
    fireEvent.click(screen.getByTestId("escalate-contract-btn"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("RND-B T1: shows refusal and skips success toast when business rule proposal is refused", async () => {
    createApprovalRequestMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });
    const onCreated = vi.fn();
    render(<GovernanceScreeningPanel onApprovalCreated={onCreated} />);

    fireEvent.change(screen.getByTestId("memory-transcript-input"), {
      target: {
        value: "Owner: Going forward, always require dual approval on supplier orders above 1000.",
      },
    });
    fireEvent.click(screen.getByTestId("submit-rule-rule_prop_approvals_digest_1"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
