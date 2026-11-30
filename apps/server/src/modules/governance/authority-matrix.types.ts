export type AntiSplittingDimension = 'requester' | 'vendor' | 'category';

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
  enabled: boolean;
  currency: string;
  defaultSingleSignerLimit: number | null;
  spendTiers: AuthoritySpendTier[];
  antiSplitting: AntiSplittingPolicy;
  reservedMatters: ReservedMatterRule[];
  conflictOfInterest: ConflictOfInterestPolicy;
}

export type AuthorityViolationCode =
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

export interface AuthorityEvaluationResult {
  policyEnabled: boolean;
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

export function createDefaultAuthorityMatrixPolicy(): AuthorityMatrixPolicy {
  return {
    version: 1,
    enabled: false,
    currency: 'TTD',
    defaultSingleSignerLimit: null,
    spendTiers: [],
    antiSplitting: {
      enabled: false,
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
