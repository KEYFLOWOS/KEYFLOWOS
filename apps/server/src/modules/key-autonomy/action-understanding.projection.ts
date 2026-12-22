/**
 * RR-ACTION-UNDERSTANDING-SERVER (V1-72) — pure server ActionUnderstanding
 * projection for KeyActionProposal rows.
 *
 * Translates raw status, controlRequirement, failureReason, and boundary
 * outcomeEvidence into a single, honest phase + authority + outcome +
 * reversibility summary so web and API callers never have to guess.
 *
 * Security & honesty invariants (D-100, D-226, D-234, D-238):
 *   - `outcome.verified` is `true` ONLY when `outcomeEvidence.status === 'SUCCEEDED'`.
 *   - `status === 'EXECUTED'` without `outcomeEvidence.status === 'SUCCEEDED'`
 *     projects as `EXECUTED_UNVERIFIED` with `verified: false`.
 *   - Must be computed from the reader-scoped proposal AFTER redaction / result
 *     withholding; when `withholdOutcomeEntity` or `redactMoneyText` is set, no
 *     withheld entity or financial text may appear in `understanding`.
 */

import { structuralTextCarriesMoney } from './proposal-money-tag';

export type ActionUnderstandingPhase =
  | 'AWAITING_CONFIRMATION'
  | 'AWAITING_APPROVAL'
  | 'DENIED'
  | 'BLOCKED'
  | 'CLEARED'
  | 'EXECUTING'
  | 'EXECUTED_UNVERIFIED'
  | 'VERIFIED'
  | 'FAILED'
  | 'CANCELLED';

export type ActionUnderstandingReversibility =
  | 'REVERSIBLE'
  | 'COMPENSATABLE'
  | 'IRREVERSIBLE'
  | 'UNKNOWN';

export interface ActionUnderstandingAuthority {
  requirementKind: string;
  reason: string | null;
}

export interface ActionUnderstandingOutcome {
  verified: boolean;
  entity: Record<string, unknown> | null;
}

export interface ActionUnderstanding {
  phase: ActionUnderstandingPhase;
  authority: ActionUnderstandingAuthority | null;
  blockedReason: string | null;
  outcome: ActionUnderstandingOutcome | null;
  reversibility: ActionUnderstandingReversibility;
}

export interface ActionUnderstandingInput {
  status: string;
  requiresApproval?: boolean | null;
  controlRequirement?: Record<string, unknown> | null;
  failureReason?: string | null;
  outcomeEvidence?: Record<string, unknown> | null;
  reversibility?: ActionUnderstandingReversibility | string | null;
}

export interface ActionUnderstandingOptions {
  /** True when the reader-scoped serializer withheld `executionResult`. */
  withholdOutcomeEntity?: boolean;
  /** True when the reader lacks `revenue:read`; strips any money-bearing text. */
  redactMoneyText?: boolean;
  /** Optional reversibility resolved from tool metadata (RR-TOOL-EFFECT-METADATA). */
  reversibility?: ActionUnderstandingReversibility | null;
}

const VALID_REVERSIBILITY = new Set<ActionUnderstandingReversibility>([
  'REVERSIBLE',
  'COMPENSATABLE',
  'IRREVERSIBLE',
  'UNKNOWN',
]);

function normalizeReversibility(
  candidate?: ActionUnderstandingReversibility | string | null,
): ActionUnderstandingReversibility {
  if (typeof candidate === 'string' && VALID_REVERSIBILITY.has(candidate as ActionUnderstandingReversibility)) {
    return candidate as ActionUnderstandingReversibility;
  }
  return 'UNKNOWN';
}

function safeText(value: unknown, redactMoneyText: boolean): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (redactMoneyText && structuralTextCarriesMoney(trimmed)) return null;
  return trimmed;
}

function extractEntity(
  evidence: Record<string, unknown> | null | undefined,
  withholdOutcomeEntity: boolean,
): Record<string, unknown> | null {
  if (withholdOutcomeEntity || !evidence || typeof evidence !== 'object') return null;
  const entity = evidence.entity;
  if (!entity || typeof entity !== 'object' || Array.isArray(entity)) return null;
  return entity as Record<string, unknown>;
}

function extractAuthority(
  controlRequirement: Record<string, unknown> | null | undefined,
  requiresApproval: boolean | null | undefined,
  redactMoneyText: boolean,
): ActionUnderstandingAuthority | null {
  if (controlRequirement && typeof controlRequirement === 'object') {
    const kind =
      typeof controlRequirement.kind === 'string' && controlRequirement.kind.trim()
        ? controlRequirement.kind.trim()
        : null;
    if (kind) {
      return {
        requirementKind: kind,
        reason: safeText(controlRequirement.reason, redactMoneyText),
      };
    }
  }
  if (requiresApproval) {
    return {
      requirementKind: 'HUMAN_APPROVAL',
      reason: null,
    };
  }
  return null;
}

export function projectActionUnderstanding(
  row: ActionUnderstandingInput,
  options: ActionUnderstandingOptions = {},
): ActionUnderstanding {
  const withholdOutcomeEntity = Boolean(options.withholdOutcomeEntity);
  const redactMoneyText = Boolean(options.redactMoneyText);
  const reversibility = normalizeReversibility(options.reversibility ?? row.reversibility);
  const authority = extractAuthority(row.controlRequirement, row.requiresApproval, redactMoneyText);
  const evidence =
    row.outcomeEvidence && typeof row.outcomeEvidence === 'object' && !Array.isArray(row.outcomeEvidence)
      ? row.outcomeEvidence
      : null;
  const evidenceSucceeded = evidence?.status === 'SUCCEEDED';
  const blockedReason = safeText(row.failureReason, redactMoneyText);

  switch (row.status) {
    case 'PENDING': {
      const kind = authority?.requirementKind;
      let phase: ActionUnderstandingPhase = 'AWAITING_APPROVAL';
      if (kind === 'PRINCIPAL_CONFIRMATION') phase = 'AWAITING_CONFIRMATION';
      else if (kind === 'DENY') phase = 'BLOCKED';
      else if (kind === 'NONE') phase = 'CLEARED';
      return {
        phase,
        authority,
        blockedReason: phase === 'BLOCKED' ? blockedReason ?? authority?.reason ?? null : null,
        outcome: null,
        reversibility,
      };
    }

    case 'APPROVED':
      return {
        phase: 'CLEARED',
        authority,
        blockedReason: null,
        outcome: null,
        reversibility,
      };

    case 'REJECTED':
      return {
        phase: 'DENIED',
        authority,
        blockedReason: null,
        outcome: null,
        reversibility,
      };

    case 'BLOCKED':
      return {
        phase: 'BLOCKED',
        authority,
        blockedReason,
        outcome: null,
        reversibility,
      };

    case 'EXECUTING':
      return {
        phase: 'EXECUTING',
        authority,
        blockedReason: null,
        outcome: null,
        reversibility,
      };

    case 'EXECUTED':
      return {
        phase: evidenceSucceeded ? 'VERIFIED' : 'EXECUTED_UNVERIFIED',
        authority,
        blockedReason: null,
        outcome: {
          verified: evidenceSucceeded,
          entity: extractEntity(evidence, withholdOutcomeEntity),
        },
        reversibility,
      };

    case 'FAILED':
      return {
        phase: 'FAILED',
        authority,
        blockedReason,
        outcome: evidence
          ? {
              verified: false,
              entity: extractEntity(evidence, withholdOutcomeEntity),
            }
          : null,
        reversibility,
      };

    case 'CANCELLED':
    default:
      return {
        phase: 'CANCELLED',
        authority,
        blockedReason: null,
        outcome: null,
        reversibility,
      };
  }
}
