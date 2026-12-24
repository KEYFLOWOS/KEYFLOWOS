import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatDigestRuleProposalsPanel } from "../chat-digest-rule-proposals-panel";

describe("ChatDigestRuleProposalsPanel", () => {
  it("starts collapsed by default so the inbox brief remains uncluttered", () => {
    render(<ChatDigestRuleProposalsPanel businessId="biz_test" />);
    const toggle = screen.getByRole("button", {
      name: /Organizational Memory: Chat Digest & Business Rule Proposals/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Thread \/ Channel Identifier/i)).toBeNull();
  });

  it("extracts typed decisions and human-gated PROPOSED business rules with 0 LLM calls", () => {
    render(<ChatDigestRuleProposalsPanel businessId="biz_test" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Organizational Memory: Chat Digest & Business Rule Proposals/i,
      }),
    );

    const textarea = screen.getByLabelText(/Chat \/ Meeting Transcript/i);
    fireEvent.change(textarea, {
      target: {
        value: [
          "Owner: Going forward, always require dual approval on every supplier purchase order above $1,000.",
          "OpsLead: Noted — we decided to check stock expiry dates before every weekly dispatch.",
          "Owner: Policy: Never allow PHI or clinical diagnosis notes in supplier emails or order forms.",
          "SalesLead: Just confirming the client received their quote.",
        ].join("\n"),
      },
    });

    const rulesList = screen.getByRole("list", { name: /Proposed Business Rules/i });
    const rules = within(rulesList).getAllByRole("listitem");
    expect(rules.length).toBe(2);
    expect(rules[0]).toHaveTextContent(/PROCUREMENT/i);
    expect(rules[0]).toHaveTextContent(/PROPOSED/i);
    expect(rules[0]).toHaveTextContent(/Human Approval Required/i);
    expect(rules[1]).toHaveTextContent(/COMPLIANCE/i);

    const decisionsList = screen.getByRole("list", { name: /Extracted Decisions/i });
    expect(within(decisionsList).getAllByRole("listitem").length).toBe(3);
  });

  it("clears proposals cleanly when non-decision messages are entered", () => {
    render(<ChatDigestRuleProposalsPanel businessId="biz_test" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Organizational Memory: Chat Digest & Business Rule Proposals/i,
      }),
    );

    const textarea = screen.getByLabelText(/Chat \/ Meeting Transcript/i);
    fireEvent.change(textarea, {
      target: { value: "Alice: Good morning everyone.\nBob: Coffee is ready." },
    });

    expect(screen.queryByRole("list", { name: /Proposed Business Rules/i })).toBeNull();
    expect(screen.queryByRole("list", { name: /Extracted Decisions/i })).toBeNull();
  });
});
