/**
 * U03 — Authoritative Refund & Discount Policy Enforcement Boundary (Engine E03 / CCA-003).
 *
 * Binds `evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, ...)` from `@keyflow/shared` directly
 * inside native Commerce and Payments mutation boundaries using SERVER-LOADED actor roles
 * and approval tiers from PostgreSQL (`Business.ownerId`, `Membership.role`,
 * `Membership.maxApprovalTier`).
 *
 * Security invariants:
 *  - Caller/DTO role claims are NEVER accepted as inputs.
 *  - Lookup errors and unrecognized actors fail CLOSED (`ForbiddenException`).
 *  - KEY system calls evaluate against the human `initiatedBy` member so AI cannot bypass
 *    refund (> 500) or discount (> 20%) ceilings.
 *  - Already-settled external provider webhooks (`allowApiGatewayBookkeeping: true`) are
 *    explicitly carved out so ledger conservation never drops a settled provider refund.
 */
import { ForbiddenException } from '@nestjs/common';
import {
  DISCOUNT_AND_REFUND_POLICY,
  evaluatePolicy,
  type PolicyEvaluationResult,
  type PolicyPack,
} from '@keyflow/shared';
import { KEY_SYSTEM_ACTOR_ID } from '../../core/auth/system-actor';

export interface PolicyAuthorityDbClient {
  business?: {
    findUnique: (args: {
      where: { id: string };
      select: { ownerId: true };
    }) => Promise<{ ownerId: string | null } | null>;
  };
  membership?: {
    findUnique: (args: {
      where: { userId_businessId: { userId: string; businessId: string } };
      select: { role: true; maxApprovalTier: true };
    }) => Promise<{ role: string; maxApprovalTier?: number | null } | null>;
  };
}

export interface AuthoritativeActorFacts {
  readonly actorId: string;
  readonly role: 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER' | 'UNKNOWN';
  readonly maxApprovalTier: number;
}

export interface PolicyAuthorityDecision {
  readonly allowed: true;
  readonly bypassedForSettledProviderWebhook?: boolean;
  readonly policyResult: PolicyEvaluationResult | null;
  readonly actorRole: string;
  readonly approvedViaServerTier?: boolean;
}

function normalizeRole(raw: string | null | undefined): AuthoritativeActorFacts['role'] {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'OWNER' || upper === 'ADMIN' || upper === 'STAFF' || upper === 'VIEWER') {
    return upper;
  }
  return 'UNKNOWN';
}

/**
 * Resolve the actor's authoritative role and server-stored approval tier directly
 * from `Business.ownerId` and `Membership` — never from request body/DTO claims.
 * Fails closed (`ForbiddenException`) if the authority lookup throws.
 */
export async function resolveAuthoritativeActorRole(
  client: PolicyAuthorityDbClient,
  businessId: string,
  actorId: string,
): Promise<AuthoritativeActorFacts> {
  if (!businessId || !actorId) {
    return { actorId: actorId || '', role: 'UNKNOWN', maxApprovalTier: 0 };
  }
  if (!client?.business?.findUnique || !client?.membership?.findUnique) {
    throw new ForbiddenException({
      code: 'POLICY_AUTHORITY_UNAVAILABLE',
      message: 'Unable to verify actor policy authority (fail-closed)',
    });
  }
  try {
    const [business, membership] = await Promise.all([
      client.business.findUnique({
        where: { id: businessId },
        select: { ownerId: true },
      }),
      client.membership.findUnique({
        where: { userId_businessId: { userId: actorId, businessId } },
        select: { role: true, maxApprovalTier: true },
      }),
    ]);
    if (business?.ownerId && business.ownerId === actorId) {
      return {
        actorId,
        role: 'OWNER',
        maxApprovalTier: Math.max(membership?.maxApprovalTier ?? 0, 3),
      };
    }
    if (!membership) {
      return { actorId, role: 'UNKNOWN', maxApprovalTier: 0 };
    }
    return {
      actorId,
      role: normalizeRole(membership.role),
      maxApprovalTier: typeof membership.maxApprovalTier === 'number' ? membership.maxApprovalTier : 0,
    };
  } catch (err: unknown) {
    if (err instanceof ForbiddenException) throw err;
    throw new ForbiddenException({
      code: 'POLICY_AUTHORITY_LOOKUP_FAILED',
      message: 'Unable to verify actor policy authority (fail-closed)',
    });
  }
}

function enforceEvaluationOrThrow(
  result: PolicyEvaluationResult,
  actorFacts: AuthoritativeActorFacts,
  context: { action: 'refund' | 'discount'; businessId: string },
): PolicyAuthorityDecision {
  if (result.decision === 'allow') {
    return {
      allowed: true,
      policyResult: result,
      actorRole: actorFacts.role,
    };
  }
  if (
    result.decision === 'escalate' &&
    result.escalationTier !== null &&
    actorFacts.role !== 'UNKNOWN' &&
    actorFacts.role !== 'VIEWER' &&
    actorFacts.maxApprovalTier >= result.escalationTier
  ) {
    return {
      allowed: true,
      policyResult: result,
      actorRole: actorFacts.role,
      approvedViaServerTier: true,
    };
  }

  throw new ForbiddenException({
    code: result.decision === 'escalate' ? 'POLICY_ESCALATION_REQUIRED' : 'POLICY_DENIED',
    message: result.reason,
    packId: result.packId,
    packVersion: result.packVersion,
    matchedRuleId: result.matchedRuleId,
    escalationTier: result.escalationTier,
    action: context.action,
    businessId: context.businessId,
  });
}

/**
 * Authoritative E03 policy check for refunds (manual and gateway-initiated).
 * Must be called inside the native write boundary BEFORE creating refund rows
 * or instructing an external payment gateway to move funds.
 */
export async function assertRefundAuthorizedByPolicy(
  client: PolicyAuthorityDbClient,
  params: {
    readonly businessId: string;
    readonly actorId?: string | null;
    readonly initiatedBy?: string | null;
    readonly amount: number;
    readonly allowApiGatewayBookkeeping?: boolean;
    readonly policyPack?: PolicyPack;
  },
): Promise<PolicyAuthorityDecision> {
  if (params.allowApiGatewayBookkeeping) {
    return {
      allowed: true,
      bypassedForSettledProviderWebhook: true,
      policyResult: null,
      actorRole: 'PROVIDER_WEBHOOK',
    };
  }

  const pack = params.policyPack ?? DISCOUNT_AND_REFUND_POLICY;
  const effectiveActorId =
    params.actorId === KEY_SYSTEM_ACTOR_ID
      ? (params.initiatedBy ?? null)
      : (params.actorId ?? params.initiatedBy ?? null);

  // If no human actor is attached (e.g. automated system/KEY run with no initiatedBy):
  // fail closed for any high-value refund (> 500) so unattributed automation cannot bypass owner approval.
  if (!effectiveActorId) {
    if (params.actorId === KEY_SYSTEM_ACTOR_ID) {
      const result = evaluatePolicy(pack, {
        action: 'refund',
        amount: params.amount,
        actorRole: 'STAFF',
      });
      return enforceEvaluationOrThrow(
        result,
        { actorId: KEY_SYSTEM_ACTOR_ID, role: 'STAFF', maxApprovalTier: 0 },
        { action: 'refund', businessId: params.businessId },
      );
    }
    const result = evaluatePolicy(pack, {
      action: 'refund',
      amount: params.amount,
      actorRole: 'UNKNOWN',
    });
    return enforceEvaluationOrThrow(
      result,
      { actorId: '', role: 'UNKNOWN', maxApprovalTier: 0 },
      { action: 'refund', businessId: params.businessId },
    );
  }

  const actorFacts = await resolveAuthoritativeActorRole(client, params.businessId, effectiveActorId);
  const result = evaluatePolicy(pack, {
    action: 'refund',
    amount: params.amount,
    actorRole: actorFacts.role,
  });
  return enforceEvaluationOrThrow(result, actorFacts, {
    action: 'refund',
    businessId: params.businessId,
  });
}

/**
 * Authoritative E03 policy check for invoice & quote discounts.
 * Computes effective percentage across both PERCENT and FIXED discount types
 * and enforces the server-loaded actor role ceiling (non-owners > 20% require
 * owner role or server-verified Tier 2+ approval authority).
 */
export async function assertDiscountAuthorizedByPolicy(
  client: PolicyAuthorityDbClient,
  params: {
    readonly businessId: string;
    readonly actorUserId?: string | null;
    readonly discountType?: string | null;
    readonly discountValue?: number | null;
    readonly subtotal: number;
    readonly discountAmount: number;
    readonly policyPack?: PolicyPack;
  },
): Promise<PolicyAuthorityDecision> {
  const pack = params.policyPack ?? DISCOUNT_AND_REFUND_POLICY;
  const rawVal = params.discountValue ?? 0;
  const effectivePct =
    params.discountType === 'FIXED'
      ? params.subtotal > 0
        ? Math.round((params.discountAmount / params.subtotal) * 10000) / 100
        : 0
      : rawVal;

  if (effectivePct === 0 && params.discountAmount === 0) {
    return {
      allowed: true,
      policyResult: null,
      actorRole: 'NONE_REQUIRED',
    };
  }

  // Always enforce structural bounds (< 0 or > 100) via E03 even without actorId.
  if (effectivePct < 0 || effectivePct > 100) {
    const result = evaluatePolicy(pack, {
      action: 'discount',
      discountPct: effectivePct,
      actorRole: 'UNKNOWN',
    });
    return enforceEvaluationOrThrow(
      result,
      { actorId: params.actorUserId ?? '', role: 'UNKNOWN', maxApprovalTier: 0 },
      { action: 'discount', businessId: params.businessId },
    );
  }

  // Discounts within the autonomous policy ceiling (<= 20%) pass for any authenticated actor
  // without incurring an extra DB round-trip.
  if (effectivePct <= 20) {
    const result = evaluatePolicy(pack, {
      action: 'discount',
      discountPct: effectivePct,
      actorRole: 'STAFF',
    });
    return enforceEvaluationOrThrow(
      result,
      { actorId: params.actorUserId ?? '', role: 'STAFF', maxApprovalTier: 0 },
      { action: 'discount', businessId: params.businessId },
    );
  }

  // Discounts > 20% require server-verified OWNER role or Membership.maxApprovalTier >= 2.
  if (!params.actorUserId || params.actorUserId === KEY_SYSTEM_ACTOR_ID) {
    const result = evaluatePolicy(pack, {
      action: 'discount',
      discountPct: effectivePct,
      actorRole: 'STAFF',
    });
    return enforceEvaluationOrThrow(
      result,
      { actorId: params.actorUserId ?? '', role: 'STAFF', maxApprovalTier: 0 },
      { action: 'discount', businessId: params.businessId },
    );
  }

  const actorFacts = await resolveAuthoritativeActorRole(client, params.businessId, params.actorUserId);
  const result = evaluatePolicy(pack, {
    action: 'discount',
    discountPct: effectivePct,
    actorRole: actorFacts.role,
  });
  return enforceEvaluationOrThrow(result, actorFacts, {
    action: 'discount',
    businessId: params.businessId,
  });
}
