/**
 * RR-ACTION-UNDERSTANDING-WEB (step 5, follow-on, web; D-261, D-262, D-17, D-70, D-72, D-238):
 * Pins that ProposalCard, ProposalStatusBadge, and Today's Needs-you rows render KEY proposals
 * directly from the server-projected ActionUnderstanding contract without misattributing
 * boundary blocks to KEY Genome readiness or over-claiming unverified outcomes.
 */
import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ActionUnderstanding, KeyActionProposal } from "@/lib/api/key-autonomy";
import { ProposalCard } from "../proposal-card";
import { ProposalStatusBadge } from "../proposal-status-badge";
import { TodayBlocks } from "@/app/app/command-center/today/today-blocks";
import type { TodayAggregate } from "@/lib/api/today";

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => <div {...rest}>{children}</div>,
  },
}));

vi.mock("@/lib/api/key-autonomy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/key-autonomy")>();
  return {
    ...actual,
    approveKeyActionProposal: vi.fn(),
    rejectKeyActionProposal: vi.fn(),
    executeKeyActionProposal: vi.fn(),
    cancelKeyActionProposal: vi.fn(),
  };
});

vi.mock("@/components/install-app-step", () => ({
  InstallAppStep: () => null,
}));

vi.mock("@/components/key/paste-message-box", () => ({
  DraftReminder: () => null,
}));

function buildProposal(overrides: Partial<KeyActionProposal> = {}): KeyActionProposal {
  return {
    id: "prop-1",
    businessId: "biz-1",
    sourceType: "EXECUTIVE_MODE",
    title: "Send invoice reminder",
    summary: "Follow up on open invoice #104",
    rationale: "Invoice is 7 days past due.",
    evidence: ["Invoice #104 past due"],
    actionType: "CREATE_TASK",
    payload: { title: "Follow up" },
    riskLevel: "MEDIUM",
    status: "PENDING",
    requiresApproval: true,
    createdAt: "2026-12-19T12:00:00.000Z",
    updatedAt: "2026-12-19T12:00:00.000Z",
    ...overrides,
  };
}

function buildTodayAggregate(understanding?: ActionUnderstanding | null): TodayAggregate {
  return {
    businessId: "biz-1",
    generatedAt: "2026-12-19T12:00:00.000Z",
    timezone: "America/Port_of_Spain",
    needsYou: {
      totalCount: 1,
      hasMore: false,
      items: [
        {
          id: "ny-1",
          kind: "KEY_PROPOSAL",
          sourceId: "prop-1",
          title: "Send quote follow-up",
          summary: "Draft ready for customer",
          contactId: null,
          customerName: null,
          createdAt: "2026-12-19T12:00:00.000Z",
          href: "/app/approvals",
          actions: [
            { label: "Approve", actionType: "APPROVE", method: "POST", endpoint: "/ai/businesses/biz-1/proposals/prop-1/approve" },
          ],
          ...(understanding !== undefined ? { understanding } : {}),
        },
      ],
    },
    today: {
      bookings: [],
      invoices: [],
      acceptedQuotes: [],
      tasks: [],
      orders: [],
      reminders: [],
      counts: { bookings: 0, invoices: 0, acceptedQuotes: 0, tasks: 0, orders: 0, reminders: 0, total: 0 },
    },
    pulseStatus: "RESTRICTED",
    pulse: null,
    getSetUp: {
      complete: true,
      steps: [],
    },
  };
}

afterEach(() => {
  cleanup();
});

describe("RR-ACTION-UNDERSTANDING-WEB — ProposalCard & ProposalStatusBadge", () => {
  it("renders understanding.blockedReason on a BLOCKED proposal with no Genome readiness copy", () => {
    const proposal = buildProposal({
      status: "BLOCKED",
      requiresApproval: false,
      understanding: {
        phase: "BLOCKED",
        authority: null,
        blockedReason: "The requesting user has no authority in this business",
        outcome: null,
        reversibility: "REVERSIBLE",
      },
    });

    const { container } = render(
      <ProposalCard businessId="biz-1" proposal={proposal} onUpdated={() => {}} />,
    );

    expect(screen.getByText("The requesting user has no authority in this business")).toBeTruthy();
    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(container.textContent).not.toMatch(/KEY Genome readiness/i);
    expect(container.textContent).not.toMatch(/Blocked by Genome/i);
  });

  it("EXECUTED_UNVERIFIED never renders 'confirmed', while VERIFIED renders 'Done and confirmed'", () => {
    const unverified = buildProposal({
      status: "EXECUTED",
      requiresApproval: false,
      understanding: {
        phase: "EXECUTED_UNVERIFIED",
        authority: null,
        blockedReason: null,
        outcome: { verified: false, entity: null },
        reversibility: "COMPENSATABLE",
      },
    });

    const { container, rerender } = render(
      <ProposalCard businessId="biz-1" proposal={unverified} onUpdated={() => {}} />,
    );

    expect(screen.getByText("Done, not yet verified")).toBeTruthy();
    expect(container.textContent).not.toMatch(/confirmed/i);

    const verified = buildProposal({
      status: "EXECUTED",
      requiresApproval: false,
      understanding: {
        phase: "VERIFIED",
        authority: null,
        blockedReason: null,
        outcome: { verified: true, entity: { id: "task-1" } },
        reversibility: "COMPENSATABLE",
      },
    });

    rerender(<ProposalCard businessId="biz-1" proposal={verified} onUpdated={() => {}} />);
    expect(screen.getByText("Done and confirmed")).toBeTruthy();
    expect(container.textContent).toMatch(/confirmed/i);
  });

  it("renders distinct labels for AWAITING_CONFIRMATION vs AWAITING_APPROVAL while keeping manual Approve/Reject controls", () => {
    const confirmationProposal = buildProposal({
      status: "PENDING",
      requiresApproval: true,
      understanding: {
        phase: "AWAITING_CONFIRMATION",
        authority: { requirementKind: "CONFIRMATION", reason: "Please confirm before sending." },
        blockedReason: null,
        outcome: null,
        reversibility: "IRREVERSIBLE",
      },
    });

    const { rerender } = render(
      <ProposalCard businessId="biz-1" proposal={confirmationProposal} onUpdated={() => {}} />,
    );

    const confirmLabel = screen.getByText("Needs confirmation").textContent;
    expect(screen.getByText("Please confirm before sending.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();

    const approvalProposal = buildProposal({
      status: "PENDING",
      requiresApproval: true,
      understanding: {
        phase: "AWAITING_APPROVAL",
        authority: { requirementKind: "OWNER_APPROVAL", reason: "Owner approval required." },
        blockedReason: null,
        outcome: null,
        reversibility: "IRREVERSIBLE",
      },
    });

    rerender(<ProposalCard businessId="biz-1" proposal={approvalProposal} onUpdated={() => {}} />);

    const approvalLabel = screen.getByText("Needs approval").textContent;
    expect(approvalLabel).not.toBe(confirmLabel);
    expect(screen.getByText("Owner approval required.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
  });

  it("negative control: absent understanding (older server) falls back to status without claiming verification", () => {
    const legacyExecuted = buildProposal({
      status: "EXECUTED",
      requiresApproval: false,
      understanding: undefined,
    });

    const { container } = render(
      <ProposalCard businessId="biz-1" proposal={legacyExecuted} onUpdated={() => {}} />,
    );

    expect(screen.getByText("Executed")).toBeTruthy();
    expect(container.textContent).not.toMatch(/confirmed/i);
    expect(container.textContent).not.toMatch(/verified/i);

    cleanup();
    const { container: blockedBadge } = render(<ProposalStatusBadge status="BLOCKED" />);
    expect(blockedBadge.textContent).toBe("Blocked");
    expect(blockedBadge.textContent).not.toMatch(/Genome/i);
  });

  it("Today Needs-you renders ActionUnderstanding phase and blockedReason, and hides KEY items when keyDisabled", () => {
    const data = buildTodayAggregate({
      phase: "BLOCKED",
      authority: null,
      blockedReason: "Policy blocked external dispatch",
      outcome: null,
      reversibility: "IRREVERSIBLE",
    });

    const { rerender } = render(
      <TodayBlocks data={data} businessId="biz-1" loading={false} error={null} keyDisabled={false} onRefresh={() => {}} />,
    );

    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(screen.getByText("Policy blocked external dispatch")).toBeTruthy();

    rerender(<TodayBlocks data={data} businessId="biz-1" loading={false} error={null} keyDisabled={true} onRefresh={() => {}} />);
    expect(screen.queryByText("Policy blocked external dispatch")).toBeNull();
    expect(screen.queryByText("Send quote follow-up")).toBeNull();
  });
});
