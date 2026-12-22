import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import {
  type AntiSplittingDimension,
  type AuthorityEvaluationInput,
  type AuthorityEvaluationResult,
  type AuthorityMatrixPolicy,
  type AuthoritySpendTier,
  type AuthorityViolation,
  createDefaultAuthorityMatrixPolicy,
  type ReservedMatterRule,
} from './authority-matrix.types';

const VALID_DIMENSIONS = new Set<AntiSplittingDimension>(['requester', 'vendor', 'category']);
const STRICT_DECIMAL = /^\d+(?:\.\d+)?$/;
const MONETARY_KEYS = [
  'amount',
  'total',
  'totalAmount',
  'grandTotal',
  'discountAmount',
  'value',
  'threshold',
] as const;
const MAX_ROLLING_WINDOW_ROWS = 2000;

function normalizeId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeKey(value: unknown): string | null {
  const s = normalizeId(value);
  return s ? s.toLowerCase() : null;
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

function extractStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const id = normalizeId(item);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Canonical monetary amount extractor shared across governed evaluation and
 * approval creation. Inspects ALL monetary fields (including `value` and
 * `threshold` used by legacy `ApprovalRequestService.extractAmount`), validates
 * every present key strictly (decimal-only non-negative finite numbers — blocking
 * hex/scientific/negative/NaN), and returns `Math.max(...)` across all present
 * monetary keys so multi-field smuggling (e.g. `{ amount: 0, totalAmount: 999999 }`)
 * can never downgrade a request.
 */
export function extractCanonicalPayloadAmount(
  payload?: Record<string, unknown> | null,
  options?: { strict?: boolean },
): number | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const strict = options?.strict !== false;
  let maxAmount: number | null = null;

  for (const key of MONETARY_KEYS) {
    const raw = payload[key];
    if (raw === undefined || raw === null) continue;

    let parsed = NaN;
    if (typeof raw === 'number') {
      parsed = raw;
    } else if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (STRICT_DECIMAL.test(trimmed)) {
        parsed = Number(trimmed);
      }
    }

    if (!Number.isFinite(parsed) || parsed < 0) {
      if (strict) {
        throw new BadRequestException(`Invalid monetary amount in approval payload field "${key}"`);
      }
      continue;
    }

    if (maxAmount === null || parsed > maxAmount) {
      maxAmount = parsed;
    }
  }

  return maxAmount;
}

function extractPayloadVendor(payload?: Record<string, unknown> | null): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  return (
    normalizeKey(payload.vendorId) ??
    normalizeKey(payload.vendor) ??
    normalizeKey(payload.supplierId) ??
    normalizeKey(payload.supplier)
  );
}

function extractPayloadCategory(payload?: Record<string, unknown> | null): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  return (
    normalizeKey(payload.categoryId) ??
    normalizeKey(payload.expenseCategory) ??
    normalizeKey(payload.category)
  );
}

function extractConflictedUsers(payload?: Record<string, unknown> | null): string[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const merged = new Set<string>([
    ...extractStringArray(payload.conflictedUserIds),
    ...extractStringArray(payload.relatedPartyUserIds),
  ]);
  return [...merged];
}

type PrismaLike = {
  business: {
    findUnique(args: Record<string, unknown>): Promise<{ id: string; metaData?: unknown } | null>;
    update(args: Record<string, unknown>): Promise<unknown>;
  };
  approvalRequest: {
    findMany(args: Record<string, unknown>): Promise<Array<{ id: string; requesterId: string; payload: unknown; status?: string }>>;
  };
  membership?: {
    findMany(args: Record<string, unknown>): Promise<Array<{ userId: string }>>;
  };
};

@Injectable()
export class AuthorityMatrixService {
  private readonly logger = new Logger(AuthorityMatrixService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly emitter: EventEmitter2,
  ) {}

  async getPolicy(businessId: string, tx?: PrismaLike): Promise<AuthorityMatrixPolicy> {
    const db = tx ?? (this.prisma.client as unknown as PrismaLike);
    const business = await db.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    if (
      business.metaData !== null &&
      business.metaData !== undefined &&
      (typeof business.metaData !== 'object' || Array.isArray(business.metaData))
    ) {
      this.logger.error(`Corrupted top-level Business.metaData on business ${businessId}: expected plain object`);
      throw new ServiceUnavailableException(
        'Business metadata is corrupted; governed approvals are halted fail-closed',
      );
    }
    const meta = (business.metaData as Record<string, unknown> | null | undefined) ?? {};
    const stored = meta.authorityMatrix;
    if (stored === undefined || stored === null) {
      return createDefaultAuthorityMatrixPolicy();
    }
    if (typeof stored !== 'object' || Array.isArray(stored)) {
      this.logger.error(`Corrupted authorityMatrix metadata on business ${businessId}: expected object`);
      throw new ServiceUnavailableException(
        'Authority Matrix configuration is corrupted; governed approvals are halted fail-closed',
      );
    }
    return this.parseStoredPolicyOrFailClosed(businessId, stored as Partial<AuthorityMatrixPolicy>);
  }

  async upsertPolicy(
    businessId: string,
    actorId: string,
    policy: AuthorityMatrixPolicy,
  ): Promise<AuthorityMatrixPolicy> {
    const validated = this.validatePolicy(policy);

    await this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }

      if (business.metaData !== null && business.metaData !== undefined && (typeof business.metaData !== 'object' || Array.isArray(business.metaData))) {
        throw new ServiceUnavailableException('Business metadata is corrupted; refusing to overwrite');
      }
      const existingMeta = (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            authorityMatrix: validated,
          } as never,
        },
      });
    });

    this.emitter.emit('governance.authority_matrix.updated', {
      businessId,
      actorId,
      enabled: validated.enabled,
      currency: validated.currency,
      spendTierCount: validated.spendTiers.length,
      reservedMatterCount: validated.reservedMatters.length,
      antiSplittingEnabled: validated.antiSplitting.enabled,
      timestamp: new Date().toISOString(),
    });

    return validated;
  }

  async evaluateRequest(
    businessId: string,
    input: AuthorityEvaluationInput,
    tx?: PrismaLike,
  ): Promise<AuthorityEvaluationResult> {
    const db = tx ?? (this.prisma.client as unknown as PrismaLike);
    const policy = await this.getPolicy(businessId, db);

    // Preserve 100% backward compatibility when Authority Matrix is unconfigured or disabled:
    // never throw on legacy/non-monetary payload fields when policy.enabled is false.
    if (!policy.enabled) {
      const legacyAmount = extractCanonicalPayloadAmount(input.payload, { strict: false });
      return {
        policyEnabled: false,
        allowed: true,
        autoApproveAllowed: true,
        requiredApprovals: 1,
        amount: legacyAmount,
        reasons: [],
        violations: [],
        antiSplitting: {
          triggered: false,
          windowDays: policy.antiSplitting.windowDays,
          priorCount: 0,
          priorTotal: 0,
          projectedTotal: legacyAmount ?? 0,
          cap: null,
          matchedRequestIds: [],
        },
        reservedMatter: {
          matched: false,
          code: null,
          matchedCodes: [],
          requiredApproverIds: [],
          quorumCount: 0,
        },
        recusedUserIds: [],
      };
    }

    const requesterId = normalizeId(input.requesterId);
    if (!requesterId) {
      throw new BadRequestException('requesterId must be a non-empty string');
    }
    if (!Array.isArray(input.steps)) {
      throw new BadRequestException('steps must be an array');
    }
    for (let i = 0; i < input.steps.length; i += 1) {
      const step = input.steps[i];
      if (!step || typeof step !== 'object' || !normalizeId(step.approverId)) {
        throw new BadRequestException(`steps[${i}].approverId must be a non-empty string`);
      }
    }

    const amount = extractCanonicalPayloadAmount(input.payload, { strict: true });
    const amountCents = amount !== null ? toCents(amount) : null;

    const reasons: string[] = [];
    const violations: AuthorityViolation[] = [];
    let autoApproveAllowed = true;
    let requiredApprovals = 1;

    // 1. Default single-signer cap + spend tier rules (tracked per tier individually)
    const matchedTiers = amount !== null ? this.findMatchedSpendTiers(policy, amount) : [];
    if (amount !== null && amountCents !== null) {
      if (
        policy.defaultSingleSignerLimit !== null &&
        amountCents > toCents(policy.defaultSingleSignerLimit)
      ) {
        requiredApprovals = Math.max(requiredApprovals, 2);
        autoApproveAllowed = false;
        reasons.push(
          `Amount ${amount} ${policy.currency} exceeds single-signer limit (${policy.defaultSingleSignerLimit} ${policy.currency})`,
        );
      }

      for (const tier of matchedTiers) {
        requiredApprovals = Math.max(requiredApprovals, tier.requiredApprovals);
        if (tier.requiredApprovals > 1 || (tier.requiredApproverIds && tier.requiredApproverIds.length > 0)) {
          autoApproveAllowed = false;
        }
        reasons.push(
          `Matched spend tier "${tier.label}" requiring ${tier.requiredApprovals} distinct approval(s)`,
        );
      }
    }

    // 2. Cumulative rolling-window anti-splitting check (integer minor-unit arithmetic)
    const antiSplittingResult = {
      triggered: false,
      windowDays: policy.antiSplitting.windowDays,
      priorCount: 0,
      priorTotal: 0,
      projectedTotal: amount ?? 0,
      cap: policy.antiSplitting.enabled ? policy.antiSplitting.maxCumulativeAmount : null,
      matchedRequestIds: [] as string[],
    };

    if (policy.antiSplitting.enabled && amount !== null && amountCents !== null && amountCents > 0) {
      const windowStart = new Date(Date.now() - policy.antiSplitting.windowDays * 86_400_000);
      const priorRows = await db.approvalRequest.findMany({
        where: {
          businessId,
          status: { notIn: ['rejected', 'cancelled'] },
          createdAt: { gte: windowStart },
        },
        select: {
          id: true,
          requesterId: true,
          requestType: true,
          status: true,
          payload: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_ROLLING_WINDOW_ROWS,
      });

      const incomingVendor = extractPayloadVendor(input.payload);
      const incomingCategory = extractPayloadCategory(input.payload);
      const dims = new Set(policy.antiSplitting.matchDimensions);

      let priorCents = 0;
      const matchedIds: string[] = [];

      for (const row of priorRows) {
        if (row.status === 'rejected' || row.status === 'cancelled') continue;
        const rowPayload =
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? (row.payload as Record<string, unknown>)
            : null;

        const priorAmount = extractCanonicalPayloadAmount(rowPayload, { strict: false });
        if (priorAmount === null || priorAmount <= 0) continue;

        const matchesRequester =
          dims.has('requester') && normalizeId(row.requesterId) === requesterId;
        const matchesVendor =
          dims.has('vendor') &&
          incomingVendor !== null &&
          extractPayloadVendor(rowPayload) === incomingVendor;
        const matchesCategory =
          dims.has('category') &&
          incomingCategory !== null &&
          extractPayloadCategory(rowPayload) === incomingCategory;

        if (matchesRequester || matchesVendor || matchesCategory) {
          priorCents += toCents(priorAmount);
          matchedIds.push(row.id);
        }
      }

      const projectedCents = priorCents + amountCents;
      const capCents = toCents(policy.antiSplitting.maxCumulativeAmount);
      antiSplittingResult.priorCount = matchedIds.length;
      antiSplittingResult.priorTotal = fromCents(priorCents);
      antiSplittingResult.projectedTotal = fromCents(projectedCents);
      antiSplittingResult.matchedRequestIds = matchedIds;

      if (projectedCents > capCents) {
        antiSplittingResult.triggered = true;
        requiredApprovals = Math.max(
          requiredApprovals,
          Math.max(2, policy.antiSplitting.escalateRequiredApprovals),
        );
        autoApproveAllowed = false;
        reasons.push(
          `Anti-splitting cap breached: cumulative ${antiSplittingResult.projectedTotal} ${policy.currency} across ${matchedIds.length + 1} request(s) in ${policy.antiSplitting.windowDays}d exceeds ${policy.antiSplitting.maxCumulativeAmount} ${policy.currency}`,
        );
      }
    }

    // 3. Dual-founder / board Reserved Matters (evaluate BOTH requestType AND payload.reservedMatterCode!)
    const matchedMatters = this.findMatchedReservedMatters(policy, input.requestType, input.payload);
    const unionReservedApprovers = [
      ...new Set(matchedMatters.flatMap((m) => m.requiredApproverIds)),
    ];
    const maxReservedQuorum = matchedMatters.reduce((max, m) => Math.max(max, m.quorumCount), 0);
    const reservedMatterResult = {
      matched: matchedMatters.length > 0,
      code: matchedMatters[0]?.code ?? null,
      matchedCodes: matchedMatters.map((m) => m.code),
      requiredApproverIds: unionReservedApprovers,
      quorumCount: maxReservedQuorum,
    };

    for (const matter of matchedMatters) {
      autoApproveAllowed = false;
      requiredApprovals = Math.max(requiredApprovals, matter.quorumCount);
      reasons.push(
        `Reserved matter "${matter.label}" (${matter.code}) requires quorum of ${matter.quorumCount} designated signer(s); auto-approval disabled`,
      );
    }

    // Any multi-approver requirement unconditionally forbids auto-approval
    if (requiredApprovals > 1) {
      autoApproveAllowed = false;
    }

    // 4. Conflict-of-interest recusal, self-approval, and business-membership enforcement
    const conflictedUsers = new Set<string>(extractConflictedUsers(input.payload));
    const recusedSet = new Set<string>();
    if (policy.conflictOfInterest.enforceRecusal && policy.conflictOfInterest.blockRelatedPartyApprovers) {
      for (const uid of conflictedUsers) recusedSet.add(uid);
    }
    if (policy.conflictOfInterest.blockSelfApproval) {
      recusedSet.add(requesterId);
    }

    const normalizedStepApprovers = input.steps
      .map((s) => normalizeId(s.approverId))
      .filter((id): id is string => id !== null);

    // Verify all supplied approvers are live members of businessId (when membership table is available)
    let memberSet: Set<string> | null = null;
    if (db.membership?.findMany && normalizedStepApprovers.length > 0) {
      const uniqueApprovers = [...new Set(normalizedStepApprovers)];
      const rows = await db.membership.findMany({
        where: { businessId, userId: { in: uniqueApprovers } },
        select: { userId: true },
      });
      memberSet = new Set(rows.map((r) => r.userId));
    }

    const eligibleDistinctApprovers = new Set<string>();
    for (const approverId of normalizedStepApprovers) {
      if (memberSet !== null && !memberSet.has(approverId)) {
        violations.push({
          code: 'NON_MEMBER_APPROVER',
          message: `Approver "${approverId}" is not an active member of this business`,
        });
        continue;
      }

      if (policy.conflictOfInterest.blockSelfApproval && approverId === requesterId) {
        violations.push({
          code: 'SELF_APPROVAL_BLOCKED',
          message: `Requester "${requesterId}" cannot approve their own governed request`,
        });
        continue;
      }

      if (
        policy.conflictOfInterest.enforceRecusal &&
        policy.conflictOfInterest.blockRelatedPartyApprovers &&
        conflictedUsers.has(approverId)
      ) {
        violations.push({
          code: 'CONFLICTED_APPROVER_RECUSED',
          message: `Approver "${approverId}" is recused due to a declared conflict of interest / related-party link`,
        });
        continue;
      }

      eligibleDistinctApprovers.add(approverId);
    }

    if (eligibleDistinctApprovers.size < requiredApprovals) {
      violations.push({
        code: 'INSUFFICIENT_DISTINCT_APPROVERS',
        message: `Requires at least ${requiredApprovals} distinct non-conflicted approver(s), but only ${eligibleDistinctApprovers.size} eligible approver(s) were supplied`,
      });
    }

    for (const matter of matchedMatters) {
      if (matter.requiredApproverIds.length > 0) {
        const designatedSet = new Set(matter.requiredApproverIds);
        const qualifiedDesignated = [...eligibleDistinctApprovers].filter((id) => designatedSet.has(id));
        if (qualifiedDesignated.length < matter.quorumCount) {
          violations.push({
            code: 'RESERVED_MATTER_QUORUM_UNMET',
            message: `Reserved matter "${matter.code}" requires ${matter.quorumCount} distinct non-conflicted approver(s) from designated signers (${matter.requiredApproverIds.join(', ')})`,
          });
        }
      }
    }

    for (const tier of matchedTiers) {
      if (tier.requiredApproverIds && tier.requiredApproverIds.length > 0) {
        const designatedSet = new Set(tier.requiredApproverIds);
        const requiredFromTier = Math.min(tier.requiredApprovals, designatedSet.size);
        const qualifiedFromTier = [...eligibleDistinctApprovers].filter((id) => designatedSet.has(id));
        if (qualifiedFromTier.length < requiredFromTier) {
          violations.push({
            code: 'TIER_REQUIRED_APPROVER_MISSING',
            message: `Spend tier "${tier.label}" requires at least ${requiredFromTier} distinct designated approver(s) from (${tier.requiredApproverIds.join(', ')})`,
          });
        }
      }
    }

    return {
      policyEnabled: true,
      allowed: violations.length === 0,
      autoApproveAllowed,
      requiredApprovals,
      amount,
      reasons,
      violations,
      antiSplitting: antiSplittingResult,
      reservedMatter: reservedMatterResult,
      recusedUserIds: [...recusedSet],
    };
  }

  async assertStepDecisionAllowed(
    request: {
      businessId: string;
      requesterId: string;
      requestType: string;
      payload: unknown;
      steps?: Array<{ stepOrder: number; approverId: string; delegatedTo?: string | null; status: string }>;
    },
    actorId: string,
    currentStepOrder?: number,
  ): Promise<void> {
    const policy = await this.getPolicy(request.businessId);
    if (!policy.enabled) return;

    const normalizedActor = normalizeId(actorId);
    const normalizedRequester = normalizeId(request.requesterId);
    if (!normalizedActor) {
      throw new ForbiddenException('Authority Matrix: valid authenticated actor required');
    }

    const payload =
      request.payload && typeof request.payload === 'object' && !Array.isArray(request.payload)
        ? (request.payload as Record<string, unknown>)
        : null;

    if (policy.conflictOfInterest.blockSelfApproval && normalizedActor === normalizedRequester) {
      throw new ForbiddenException('Authority Matrix: requester cannot decide their own governed approval request');
    }

    if (policy.conflictOfInterest.enforceRecusal && policy.conflictOfInterest.blockRelatedPartyApprovers) {
      const conflicted = new Set(extractConflictedUsers(payload));
      if (conflicted.has(normalizedActor)) {
        throw new ForbiddenException(
          `Authority Matrix: user "${normalizedActor}" is recused due to a conflict of interest and cannot decide this request`,
        );
      }
    }

    // Prevent the same actor from deciding multiple steps of a multi-signer chain
    if (Array.isArray(request.steps)) {
      const alreadyApprovedEarlierStep = request.steps.some((s) => {
        if (currentStepOrder !== undefined && s.stepOrder === currentStepOrder) return false;
        if (s.status !== 'approved') return false;
        const effectiveDecider = normalizeId(s.delegatedTo) ?? normalizeId(s.approverId);
        return effectiveDecider === normalizedActor;
      });
      if (alreadyApprovedEarlierStep) {
        throw new ForbiddenException(
          `Authority Matrix: user "${normalizedActor}" already approved an earlier step and cannot double-sign a multi-signer quorum`,
        );
      }
    }
  }

  async assertDelegationAllowed(
    request: {
      businessId: string;
      requesterId: string;
      requestType: string;
      payload: unknown;
      steps: Array<{ stepOrder: number; approverId: string; delegatedTo?: string | null; status: string }>;
    },
    currentStepOrder: number,
    delegatedTo: string,
  ): Promise<void> {
    const policy = await this.getPolicy(request.businessId);
    if (!policy.enabled) return;

    const target = normalizeId(delegatedTo);
    if (!target) {
      throw new BadRequestException('delegatedTo must be a non-empty user ID');
    }

    // Verify delegation target is an active member of businessId (when membership table is available)
    const db = this.prisma.client as unknown as PrismaLike;
    if (db.membership?.findMany) {
      const rows = await db.membership.findMany({
        where: { businessId: request.businessId, userId: { in: [target] } },
        select: { userId: true },
      });
      if (!rows.some((r) => r.userId === target)) {
        throw new ForbiddenException(
          `Authority Matrix: cannot delegate to "${target}" because they are not a member of this business`,
        );
      }
    }

    await this.assertStepDecisionAllowed(request, target, currentStepOrder);

    // Block collapsing a multi-signer quorum into a single individual via delegation!
    const otherSigners = new Set<string>();
    for (const step of request.steps) {
      if (step.stepOrder === currentStepOrder) continue;
      const appId = normalizeId(step.approverId);
      const delId = normalizeId(step.delegatedTo);
      if (appId) otherSigners.add(appId);
      if (delId) otherSigners.add(delId);
    }
    if (otherSigners.has(target)) {
      throw new ForbiddenException(
        `Authority Matrix: cannot delegate to "${target}" because they are already assigned to another step in this multi-signer quorum`,
      );
    }

    const payload =
      request.payload && typeof request.payload === 'object' && !Array.isArray(request.payload)
        ? (request.payload as Record<string, unknown>)
        : null;

    // Enforce every matched reserved matter's designated signers
    const matchedMatters = this.findMatchedReservedMatters(policy, request.requestType, payload);
    for (const matter of matchedMatters) {
      if (matter.requiredApproverIds.length > 0 && !matter.requiredApproverIds.includes(target)) {
        throw new ForbiddenException(
          `Authority Matrix: cannot delegate reserved matter "${matter.code}" outside designated signers`,
        );
      }
    }

    // Enforce every matched spend tier's designated signers (prevents capex delegation laundering)
    const amount = extractCanonicalPayloadAmount(payload, { strict: false });
    if (amount !== null) {
      const matchedTiers = this.findMatchedSpendTiers(policy, amount);
      for (const tier of matchedTiers) {
        if (tier.requiredApproverIds && tier.requiredApproverIds.length > 0) {
          const designatedSet = new Set(tier.requiredApproverIds);
          const requiredFromTier = Math.min(tier.requiredApprovals, designatedSet.size);
          // Count how many distinct designated signers will remain after this delegation
          const projectedSigners = new Set<string>([target]);
          for (const step of request.steps) {
            if (step.stepOrder === currentStepOrder) continue;
            const effective = normalizeId(step.delegatedTo) ?? normalizeId(step.approverId);
            if (effective) projectedSigners.add(effective);
          }
          const qualifiedAfter = [...projectedSigners].filter((id) => designatedSet.has(id));
          if (qualifiedAfter.length < requiredFromTier) {
            throw new ForbiddenException(
              `Authority Matrix: delegation would drop spend tier "${tier.label}" below ${requiredFromTier} designated signer(s)`,
            );
          }
        }
      }
    }
  }

  private findMatchedSpendTiers(
    policy: AuthorityMatrixPolicy,
    amount: number,
  ): AuthoritySpendTier[] {
    const amountCents = toCents(amount);
    return policy.spendTiers.filter((tier) => {
      const aboveMin = amountCents >= toCents(tier.minAmount);
      const belowMax = tier.maxAmount === null || amountCents <= toCents(tier.maxAmount);
      return aboveMin && belowMax;
    });
  }

  private findMatchedReservedMatters(
    policy: AuthorityMatrixPolicy,
    requestType: string,
    payload?: Record<string, unknown> | null,
  ): ReservedMatterRule[] {
    const candidateCodes = new Set<string>();
    const fromPayload = normalizeKey(payload?.reservedMatterCode);
    const fromType = normalizeKey(requestType);
    if (fromPayload) candidateCodes.add(fromPayload);
    if (fromType) candidateCodes.add(fromType);
    if (candidateCodes.size === 0) return [];
    return policy.reservedMatters.filter((m) => {
      const ruleCode = normalizeKey(m.code);
      return ruleCode !== null && candidateCodes.has(ruleCode);
    });
  }

  private validatePolicy(policy: AuthorityMatrixPolicy): AuthorityMatrixPolicy {
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
      throw new BadRequestException('Authority matrix policy payload must be a JSON object');
    }
    const defaults = createDefaultAuthorityMatrixPolicy();
    const currency = normalizeId(policy.currency) ?? 'TTD';
    if (
      policy.defaultSingleSignerLimit !== null &&
      policy.defaultSingleSignerLimit !== undefined &&
      (!Number.isFinite(policy.defaultSingleSignerLimit) || policy.defaultSingleSignerLimit < 0)
    ) {
      throw new BadRequestException('defaultSingleSignerLimit must be null or a non-negative finite number');
    }

    if (policy.spendTiers !== undefined && !Array.isArray(policy.spendTiers)) {
      throw new BadRequestException('spendTiers must be an array');
    }
    const spendTiers = (policy.spendTiers ?? []).map((tier, idx) => {
      if (!tier || typeof tier !== 'object' || Array.isArray(tier)) {
        throw new BadRequestException(`spendTiers[${idx}] must be an object`);
      }
      if (typeof tier.minAmount !== 'number' || !Number.isFinite(tier.minAmount) || tier.minAmount < 0) {
        throw new BadRequestException(`spendTiers[${idx}].minAmount must be a non-negative finite number`);
      }
      const maxAmount = tier.maxAmount === undefined ? null : tier.maxAmount;
      if (maxAmount !== null && (typeof maxAmount !== 'number' || !Number.isFinite(maxAmount) || maxAmount < tier.minAmount)) {
        throw new BadRequestException(`spendTiers[${idx}].maxAmount must be null or >= minAmount`);
      }
      if (!Number.isInteger(tier.requiredApprovals) || tier.requiredApprovals < 1) {
        throw new BadRequestException(`spendTiers[${idx}].requiredApprovals must be an integer >= 1`);
      }
      if (tier.requiredApproverIds !== undefined && !Array.isArray(tier.requiredApproverIds)) {
        throw new BadRequestException(`spendTiers[${idx}].requiredApproverIds must be an array`);
      }
      const requiredApproverIds = tier.requiredApproverIds ? extractStringArray(tier.requiredApproverIds) : undefined;
      return {
        id: normalizeId(tier.id) ?? `tier-${idx + 1}`,
        label: normalizeId(tier.label) ?? `Tier ${idx + 1}`,
        minAmount: tier.minAmount,
        maxAmount,
        requiredApprovals: tier.requiredApprovals,
        ...(requiredApproverIds && requiredApproverIds.length > 0 ? { requiredApproverIds } : {}),
      };
    });

    const anti = policy.antiSplitting ?? defaults.antiSplitting;
    if (!anti || typeof anti !== 'object' || Array.isArray(anti)) {
      throw new BadRequestException('antiSplitting must be an object');
    }
    if (typeof anti.enabled !== 'boolean') {
      throw new BadRequestException('antiSplitting.enabled must be a boolean');
    }
    if (!Number.isInteger(anti.windowDays) || anti.windowDays < 1 || anti.windowDays > 365) {
      throw new BadRequestException('antiSplitting.windowDays must be an integer between 1 and 365');
    }
    if (typeof anti.maxCumulativeAmount !== 'number' || !Number.isFinite(anti.maxCumulativeAmount) || anti.maxCumulativeAmount < 0) {
      throw new BadRequestException('antiSplitting.maxCumulativeAmount must be a non-negative finite number');
    }
    if (anti.enabled && anti.maxCumulativeAmount <= 0) {
      throw new BadRequestException('antiSplitting.maxCumulativeAmount must be > 0 when antiSplitting is enabled');
    }
    if (!Number.isInteger(anti.escalateRequiredApprovals) || anti.escalateRequiredApprovals < 2) {
      throw new BadRequestException('antiSplitting.escalateRequiredApprovals must be an integer >= 2');
    }
    const matchDimensions = (Array.isArray(anti.matchDimensions) ? anti.matchDimensions : []).filter(
      (d): d is AntiSplittingDimension => VALID_DIMENSIONS.has(d),
    );
    if (anti.enabled && matchDimensions.length === 0) {
      throw new BadRequestException('antiSplitting.matchDimensions must include at least one valid dimension');
    }

    if (policy.reservedMatters !== undefined && !Array.isArray(policy.reservedMatters)) {
      throw new BadRequestException('reservedMatters must be an array');
    }
    const reservedMatters = (policy.reservedMatters ?? []).map((matter, idx) => {
      if (!matter || typeof matter !== 'object' || Array.isArray(matter)) {
        throw new BadRequestException(`reservedMatters[${idx}] must be an object`);
      }
      const code = normalizeKey(matter.code);
      if (!code) {
        throw new BadRequestException(`reservedMatters[${idx}].code is required`);
      }
      if (!Number.isInteger(matter.quorumCount) || matter.quorumCount < 2) {
        throw new BadRequestException(
          `reservedMatters[${idx}].quorumCount must be an integer >= 2 for dual/multi-party reserved matters`,
        );
      }
      if (matter.requiredApproverIds !== undefined && !Array.isArray(matter.requiredApproverIds)) {
        throw new BadRequestException(`reservedMatters[${idx}].requiredApproverIds must be an array`);
      }
      const requiredApproverIds = extractStringArray(matter.requiredApproverIds);
      if (requiredApproverIds.length > 0 && requiredApproverIds.length < matter.quorumCount) {
        throw new BadRequestException(
          `reservedMatters[${idx}].requiredApproverIds must contain at least quorumCount (${matter.quorumCount}) distinct user IDs`,
        );
      }
      return {
        code,
        label: normalizeId(matter.label) ?? code,
        quorumCount: matter.quorumCount,
        requiredApproverIds,
        allowAutoApprove: false as const,
      };
    });

    const coi = policy.conflictOfInterest ?? defaults.conflictOfInterest;
    if (!coi || typeof coi !== 'object' || Array.isArray(coi)) {
      throw new BadRequestException('conflictOfInterest must be an object');
    }

    return {
      version: 1,
      enabled: Boolean(policy.enabled),
      currency,
      defaultSingleSignerLimit: policy.defaultSingleSignerLimit ?? null,
      spendTiers,
      antiSplitting: {
        enabled: Boolean(anti.enabled),
        windowDays: anti.windowDays,
        maxCumulativeAmount: anti.maxCumulativeAmount,
        matchDimensions: matchDimensions.length > 0 ? [...new Set(matchDimensions)] : ['requester', 'vendor'],
        escalateRequiredApprovals: anti.escalateRequiredApprovals,
        blockAutoApprove: true,
      },
      reservedMatters,
      conflictOfInterest: {
        enforceRecusal: coi.enforceRecusal !== false,
        blockSelfApproval: coi.blockSelfApproval !== false,
        blockRelatedPartyApprovers: coi.blockRelatedPartyApprovers !== false,
      },
    };
  }

  private parseStoredPolicyOrFailClosed(
    businessId: string,
    stored: Partial<AuthorityMatrixPolicy>,
  ): AuthorityMatrixPolicy {
    const isPlainObj = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);

    if (stored.enabled === false) {
      try {
        const defaults = createDefaultAuthorityMatrixPolicy();
        return this.validatePolicy({
          ...defaults,
          ...stored,
          antiSplitting: isPlainObj(stored.antiSplitting)
            ? { ...defaults.antiSplitting, ...stored.antiSplitting }
            : defaults.antiSplitting,
          conflictOfInterest: isPlainObj(stored.conflictOfInterest)
            ? { ...defaults.conflictOfInterest, ...stored.conflictOfInterest }
            : defaults.conflictOfInterest,
        });
      } catch (__nfErr) { __kfNfLogger.warn(`[authority-matrix.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
        return createDefaultAuthorityMatrixPolicy();
      }
    }

    if (stored.enabled !== true) {
      this.logger.error(
        `Corrupted authorityMatrix policy on business ${businessId} — failing closed: enabled must be boolean`,
      );
      throw new ServiceUnavailableException(
        'Authority Matrix configuration is corrupted; governed approvals are halted fail-closed',
      );
    }

    if (stored.antiSplitting !== undefined && !isPlainObj(stored.antiSplitting)) {
      this.logger.error(
        `Corrupted authorityMatrix policy on business ${businessId} — failing closed: antiSplitting must be a plain object`,
      );
      throw new ServiceUnavailableException(
        'Authority Matrix configuration is corrupted; governed approvals are halted fail-closed',
      );
    }

    if (stored.conflictOfInterest !== undefined && !isPlainObj(stored.conflictOfInterest)) {
      this.logger.error(
        `Corrupted authorityMatrix policy on business ${businessId} — failing closed: conflictOfInterest must be a plain object`,
      );
      throw new ServiceUnavailableException(
        'Authority Matrix configuration is corrupted; governed approvals are halted fail-closed',
      );
    }

    try {
      const defaults = createDefaultAuthorityMatrixPolicy();
      return this.validatePolicy({
        ...defaults,
        ...stored,
        antiSplitting: {
          ...defaults.antiSplitting,
          ...(stored.antiSplitting ?? {}),
        },
        conflictOfInterest: {
          ...defaults.conflictOfInterest,
          ...(stored.conflictOfInterest ?? {}),
        },
      });
    } catch (err: unknown) {
      this.logger.error(
        `Corrupted authorityMatrix policy on business ${businessId} — failing closed: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        'Authority Matrix configuration is corrupted; governed approvals are halted fail-closed',
      );
    }
  }
}
