export type AntiSplittingDimension = 'requester' | 'vendor' | 'category';

export type AuthorityPolicyState = 'DRAFT' | 'CONFIRMED' | 'ACTIVE';
export type AuthorityPolicyEffectiveState = 'UNCONFIGURED' | AuthorityPolicyState;

export const AI_APPROVER_REFUSAL_MESSAGE = "KEY can't approve. A person must decide.";
export const SELF_APPROVAL_REFUSAL_MESSAGE = "You can't approve something you asked for.";

const NON_HUMAN_EXACT_IDS = new Set([
  'key_ai',
  'key-ai',
  'key',
  'system',
  'ai',
  'bot',
  'assistant',
  'autopilot',
  'auto',
]);

const NON_HUMAN_PREFIXES = [
  'key_ai:',
  'key-ai:',
  'system:',
  'system_',
  'ai:',
  'ai_',
  'bot:',
  'bot_',
];

/**
 * FU-ATLAS-HUMAN-APPROVAL-NOT-HUMAN / E4 sites 19 & 20: returns true for any
 * AI, automation, or system actor identifier. Such identities may propose an
 * approval request for human review, but may NEVER be named as a step approver,
 * receive a delegated step, decide a step, or trigger threshold auto-approval
 * regardless of Authority Matrix policy state.
 */
export function isNonHumanApprovalActorId(actorId: string | null | undefined): boolean {
  if (typeof actorId !== 'string') return false;
  const normalized = actorId.trim().toLowerCase();
  if (!normalized) return false;
  if (NON_HUMAN_EXACT_IDS.has(normalized)) return true;
  return NON_HUMAN_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export interface AuthoritySpendTier {
  id: string;
  label: string;
  minAmount: number;
  maxAmount: number | null;
  requiredApprovals: number;
  requiredApproverIds?: string[];
}

export interface AntiSplittingPolicy {
  enabled: boolean;
  windowDays: number;
  maxCumulativeAmount: number;
  matchDimensions: AntiSplittingDimension[];
  escalateRequiredApprovals: number;
  blockAutoApprove: boolean;
}

export interface ReservedMatterRule {
  code: string;
  label: string;
  quorumCount: number;
  requiredApproverIds: string[];
  allowAutoApprove?: false;
}

export interface ConflictOfInterestPolicy {
  enforceRecusal: boolean;
  blockSelfApproval: boolean;
  blockRelatedPartyApprovers: boolean;
}

export interface AuthorityMatrixPolicy {
  version: 1;
  state?: AuthorityPolicyState;
  policyVersion?: number;
  policyVersionId?: string | null;
  confirmedAt?: string | null;
  confirmedByUserId?: string | null;
  effectiveFrom?: string | null;
  approvedBy?: string[];
  authorityGrantOptOut?: boolean;
  enabled: boolean;
  currency: string;
  defaultSingleSignerLimit: number | null;
  spendTiers: AuthoritySpendTier[];
  antiSplitting: AntiSplittingPolicy;
  reservedMatters: ReservedMatterRule[];
  conflictOfInterest: ConflictOfInterestPolicy;
}

export interface ConfirmAuthorityPolicyInput {
  /** When false, confirms policy without activating enforcement yet (state = CONFIRMED, enabled = false). Defaults to true (ACTIVE). */
  activate?: boolean;
  /** Optional ISO timestamp for when the confirmed policy becomes effective. Defaults to now. */
  effectiveFrom?: string;
  /** Explicit opt-out from D-414 / OQ-E4-04 automatic `authority.grant` reserved matter injection on multi-owner/admin businesses. */
  optOutAuthorityGrant?: boolean;
}

export type AuthorityViolationCode =
  | 'AI_APPROVER_BLOCKED'
  | 'SELF_APPROVAL_BLOCKED'
  | 'CONFLICTED_APPROVER_RECUSED'
  | 'NON_MEMBER_APPROVER'
  | 'INSUFFICIENT_DISTINCT_APPROVERS'
  | 'RESERVED_MATTER_QUORUM_UNMET'
  | 'TIER_REQUIRED_APPROVER_MISSING'
  | 'DELEGATION_TO_EXISTING_SIGNER_BLOCKED'
  | 'DELEGATION_OUTSIDE_RESERVED_QUORUM';

export interface AuthorityViolation {
  code: AuthorityViolationCode;
  message: string;
}

export interface AuthorityEvaluationInput {
  requesterId: string;
  requestType: string;
  payload?: Record<string, unknown>;
  steps: Array<{ stepOrder: number; approverId: string }>;
}

export interface AuthorityEvaluationOptions {
  approvalRequestId?: string | null;
  recordDecision?: boolean;
}

export interface AuthorityEvaluationResult {
  policyEnabled: boolean;
  policyState: AuthorityPolicyEffectiveState;
  policyVersionNumber: number;
  policyVersionId: string | null;
  decisionId: string | null;
  allowed: boolean;
  autoApproveAllowed: boolean;
  requiredApprovals: number;
  amount: number | null;
  reasons: string[];
  violations: AuthorityViolation[];
  antiSplitting: {
    triggered: boolean;
    windowDays: number;
    priorCount: number;
    priorTotal: number;
    projectedTotal: number;
    cap: number | null;
    matchedRequestIds: string[];
  };
  reservedMatter: {
    matched: boolean;
    code: string | null;
    matchedCodes: string[];
    requiredApproverIds: string[];
    quorumCount: number;
  };
  recusedUserIds: string[];
}

export function createDefaultAuthorityMatrixPolicy(currency = 'USD'): AuthorityMatrixPolicy {
  const normalizedCurrency =
    typeof currency === 'string' && currency.trim().length > 0 ? currency.trim().toUpperCase() : 'USD';
  return {
    version: 1,
    state: 'DRAFT',
    policyVersion: 0,
    policyVersionId: null,
    confirmedAt: null,
    confirmedByUserId: null,
    effectiveFrom: null,
    approvedBy: [],
    enabled: false,
    currency: normalizedCurrency,
    defaultSingleSignerLimit: null,
    spendTiers: [],
    antiSplitting: {
      enabled: true,
      windowDays: 7,
      maxCumulativeAmount: 0,
      matchDimensions: ['requester', 'vendor'],
      escalateRequiredApprovals: 2,
      blockAutoApprove: true,
    },
    reservedMatters: [],
    conflictOfInterest: {
      enforceRecusal: true,
      blockSelfApproval: true,
      blockRelatedPartyApprovers: true,
    },
  };
}
