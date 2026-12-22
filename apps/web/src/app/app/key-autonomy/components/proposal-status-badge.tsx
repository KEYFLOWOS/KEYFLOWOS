"use client";

import type {
  ActionUnderstanding,
  ActionUnderstandingPhase,
  KeyActionProposalStatus,
  KeyActionRiskLevel,
} from "@/lib/api/key-autonomy";

const statusStyles: Record<KeyActionProposalStatus, { label: string; color: string; bg: string }> = {
  PENDING: { label: "Pending", color: "hsl(var(--kf-warning))", bg: "hsl(var(--kf-warning) / 0.1)" },
  APPROVED: { label: "Approved", color: "hsl(var(--kf-accent1))", bg: "hsl(var(--kf-accent1) / 0.1)" },
  REJECTED: { label: "Rejected", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
  EXECUTING: { label: "Executing", color: "hsl(var(--kf-accent2))", bg: "hsl(var(--kf-accent2) / 0.1)" },
  EXECUTED: { label: "Executed", color: "hsl(var(--kf-success))", bg: "hsl(var(--kf-success) / 0.1)" },
  FAILED: { label: "Failed", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
  BLOCKED: { label: "Blocked", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
  CANCELLED: { label: "Cancelled", color: "hsl(var(--kf-muted-foreground))", bg: "hsl(var(--kf-muted) / 0.15)" },
};

/**
 * RR-ACTION-UNDERSTANDING-WEB: phase-specific labels derived from the server's ActionUnderstanding.
 * EXECUTED_UNVERIFIED intentionally avoids claiming confirmation; VERIFIED states "Done and confirmed".
 * AWAITING_CONFIRMATION and AWAITING_APPROVAL carry distinct labels.
 */
export const UNDERSTANDING_PHASE_STYLES: Record<ActionUnderstandingPhase, { label: string; color: string; bg: string }> = {
  AWAITING_CONFIRMATION: { label: "Needs confirmation", color: "hsl(var(--kf-warning))", bg: "hsl(var(--kf-warning) / 0.1)" },
  AWAITING_APPROVAL: { label: "Needs approval", color: "hsl(var(--kf-warning))", bg: "hsl(var(--kf-warning) / 0.1)" },
  DENIED: { label: "Denied", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
  BLOCKED: { label: "Blocked", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
  CLEARED: { label: "Ready to run", color: "hsl(var(--kf-accent1))", bg: "hsl(var(--kf-accent1) / 0.1)" },
  EXECUTING: { label: "Executing", color: "hsl(var(--kf-accent2))", bg: "hsl(var(--kf-accent2) / 0.1)" },
  EXECUTED_UNVERIFIED: { label: "Done, not yet verified", color: "hsl(var(--kf-accent1))", bg: "hsl(var(--kf-accent1) / 0.1)" },
  VERIFIED: { label: "Done and confirmed", color: "hsl(var(--kf-success))", bg: "hsl(var(--kf-success) / 0.1)" },
  FAILED: { label: "Failed", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
  CANCELLED: { label: "Cancelled", color: "hsl(var(--kf-muted-foreground))", bg: "hsl(var(--kf-muted) / 0.15)" },
};

const riskStyles: Record<KeyActionRiskLevel, { label: string; color: string; bg: string }> = {
  LOW: { label: "Low", color: "hsl(var(--kf-muted-foreground))", bg: "hsl(var(--kf-muted) / 0.15)" },
  MEDIUM: { label: "Medium", color: "hsl(var(--kf-accent1))", bg: "hsl(var(--kf-accent1) / 0.1)" },
  HIGH: { label: "High", color: "hsl(var(--kf-warning))", bg: "hsl(var(--kf-warning) / 0.1)" },
  CRITICAL: { label: "Critical", color: "hsl(var(--kf-danger))", bg: "hsl(var(--kf-danger) / 0.1)" },
};

interface ProposalStatusBadgeProps {
  status: KeyActionProposalStatus;
  understanding?: ActionUnderstanding | null;
}

export function ProposalStatusBadge({ status, understanding }: ProposalStatusBadgeProps) {
  const style = (understanding?.phase ? UNDERSTANDING_PHASE_STYLES[understanding.phase] : undefined) ?? statusStyles[status];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium"
      style={{ color: style.color, background: style.bg }}
    >
      {style.label}
    </span>
  );
}

interface ProposalRiskBadgeProps {
  riskLevel: KeyActionRiskLevel;
}

export function ProposalRiskBadge({ riskLevel }: ProposalRiskBadgeProps) {
  const style = riskStyles[riskLevel];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium"
      style={{ color: style.color, background: style.bg }}
    >
      {style.label}
    </span>
  );
}
