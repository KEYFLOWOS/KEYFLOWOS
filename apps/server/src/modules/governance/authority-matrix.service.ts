import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  type AntiSplittingDimension,
  type AuthorityEvaluationInput,
  type AuthorityEvaluationResult,
  type AuthorityMatrixPolicy,
  type AuthorityViolation,
  DEFAULT_AUTHORITY_MATRIX_POLICY,
  type ReservedMatterRule,
} from './authority-matrix.types';

const VALID_DIMENSIONS = new Set<AntiSplittingDimension>(['requester', 'vendor', 'category']);

function normalizeId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeKey(value: unknown): string | null {
  const s = normalizeId(value);
  return s ? s.toLowerCase() : null;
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

function extractPayloadAmount(payload?: Record<string, unknown> | null): number | null {
  if (!payload || typeof payload !== 'object') return null;
  for (const key of ['amount', 'total', 'totalAmount', 'grandTotal', 'discountAmount'] as const) {
    const raw = payload[key];
    if (raw === undefined || raw === null) continue;
    const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (!Number.isFinite(num) || num < 0) {
      throw new BadRequestException(`Invalid monetary amount in approval payload field "${key}"`);
    }
    return num;
  }
  return null;
}

function extractPayloadVendor(payload?: Record<string, unknown> | null): string | null {
  if (!payload || typeof payload !== 'object') return null;
  return (
    normalizeKey(payload.vendorId) ??
    normalizeKey(payload.vendor) ??
    normalizeKey(payload.supplierId) ??
    normalizeKey(payload.supplier)
  );
}

function extractPayloadCategory(payload?: Record<string, unknown> | null): string | null {
  if (!payload || typeof payload !== 'object') return null;
  return (
    normalizeKey(payload.categoryId) ??
    normalizeKey(payload.expenseCategory) ??
    normalizeKey(payload.category)
  );
}

function extractConflictedUsers(payload?: Record<string, unknown> | null): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const merged = new Set<string>([
    ...extractStringArray(payload.conflictedUserIds),
    ...extractStringArray(payload.relatedPartyUserIds),
  ]);
  return [...merged];
}

function extractReservedMatterCode(
  requestType: string,
  payload?: Record<string, unknown> | null,
): string | null {
  const fromPayload = normalizeKey(payload?.reservedMatterCode);
  if (fromPayload) return fromPayload;
  return normalizeKey(requestType);
}

@Injectable()
export class AuthorityMatrixService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly emitter: EventEmitter2,
  ) {}

  async getPolicy(businessId: string): Promise<AuthorityMatrixPolicy> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    const meta =
      business.metaData && typeof business.metaData === 'object' && !Array.isArray(business.metaData)
        ? (business.metaData as Record<string, unknown>)
        : {};
    const stored = meta.authorityMatrix;
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      return { ...DEFAULT_AUTHORITY_MATRIX_POLICY };
    }
    return this.sanitizeStoredPolicy(stored as Partial<AuthorityMatrixPolicy>);
  }

  async upsertPolicy(
    businessId: string,
    actorId: string,
    policy: AuthorityMatrixPolicy,
  ): Promise<AuthorityMatrixPolicy> {
    const validated = this.validatePolicy(policy);

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const existingMeta =
      business.metaData && typeof business.metaData === 'object' && !Array.isArray(business.metaData)
        ? (business.metaData as Record<string, unknown>)
        : {};

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        metaData: {
          ...existingMeta,
          authorityMatrix: validated,
        } as any,
      },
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
  ): Promise<AuthorityEvaluationResult> {
    const policy = await this.getPolicy(businessId);
    const amount = extractPayloadAmount(input.payload);

    if (!policy.enabled) {
      return {
        policyEnabled: false,
        allowed: true,
        autoApproveAllowed: true,
        requiredApprovals: 1,
        amount,
        reasons: [],
        violations: [],
        antiSplitting: {
          triggered: false,
          windowDays: policy.antiSplitting.windowDays,
          priorCount: 0,
          priorTotal: 0,
          projectedTotal: amount ?? 0,
          cap: null,
          matchedRequestIds: [],
        },
        reservedMatter: {
          matched: false,
          code: null,
          requiredApproverIds: [],
          quorumCount: 0,
        },
        recusedUserIds: [],
      };
    }

    const reasons: string[] = [];
    const violations: AuthorityViolation[] = [];
    let autoApproveAllowed = true;
    let requiredApprovals = 1;
    const tierRequiredApproverIds = new Set<string>();

    // 1. Default single-signer cap + spend tier rules
    if (amount !== null) {
      if (policy.defaultSingleSignerLimit !== null && amount > policy.defaultSingleSignerLimit) {
        requiredApprovals = Math.max(requiredApprovals, 2);
        autoApproveAllowed = false;
        reasons.push(
          `Amount ${amount} ${policy.currency} exceeds single-signer limit (${policy.defaultSingleSignerLimit} ${policy.currency})`,
        );
      }

      for (const tier of policy.spendTiers) {
        const aboveMin = amount >= tier.minAmount;
        const belowMax = tier.maxAmount === null || amount <= tier.maxAmount;
        if (aboveMin && belowMax) {
          requiredApprovals = Math.max(requiredApprovals, tier.requiredApprovals);
          if (tier.requiredApprovals > 1) {
            autoApproveAllowed = false;
          }
          if (tier.requiredApproverIds?.length) {
            for (const uid of tier.requiredApproverIds) tierRequiredApproverIds.add(uid);
          }
          reasons.push(
            `Matched spend tier "${tier.label}" requiring ${tier.requiredApprovals} distinct approval(s)`,
          );
        }
      }
    }

    // 2. Cumulative rolling-window anti-splitting check
    const antiSplittingResult = {
      triggered: false,
      windowDays: policy.antiSplitting.windowDays,
      priorCount: 0,
      priorTotal: 0,
      projectedTotal: amount ?? 0,
      cap: policy.antiSplitting.enabled ? policy.antiSplitting.maxCumulativeAmount : null,
      matchedRequestIds: [] as string[],
    };

    if (policy.antiSplitting.enabled && amount !== null && amount > 0) {
      const windowStart = new Date(Date.now() - policy.antiSplitting.windowDays * 86_400_000);
      const priorRows = await this.prisma.client.approvalRequest.findMany({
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
      });

      const incomingVendor = extractPayloadVendor(input.payload);
      const incomingCategory = extractPayloadCategory(input.payload);
      const dims = new Set(policy.antiSplitting.matchDimensions);

      let priorTotal = 0;
      const matchedIds: string[] = [];

      for (const row of priorRows) {
        if (row.status === 'rejected' || row.status === 'cancelled') continue;
        const rowPayload =
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? (row.payload as Record<string, unknown>)
            : null;

        let priorAmount: number | null = null;
        try {
          priorAmount = extractPayloadAmount(rowPayload);
        } catch {
          priorAmount = null;
        }
        if (priorAmount === null || priorAmount <= 0) continue;

        const matchesRequester = dims.has('requester') && row.requesterId === input.requesterId;
        const matchesVendor =
          dims.has('vendor') &&
          incomingVendor !== null &&
          extractPayloadVendor(rowPayload) === incomingVendor;
        const matchesCategory =
          dims.has('category') &&
          incomingCategory !== null &&
          extractPayloadCategory(rowPayload) === incomingCategory;

        if (matchesRequester || matchesVendor || matchesCategory) {
          priorTotal += priorAmount;
          matchedIds.push(row.id);
        }
      }

      const projectedTotal = priorTotal + amount;
      antiSplittingResult.priorCount = matchedIds.length;
      antiSplittingResult.priorTotal = priorTotal;
      antiSplittingResult.projectedTotal = projectedTotal;
      antiSplittingResult.matchedRequestIds = matchedIds;

      if (projectedTotal > policy.antiSplitting.maxCumulativeAmount) {
        antiSplittingResult.triggered = true;
        requiredApprovals = Math.max(
          requiredApprovals,
          Math.max(2, policy.antiSplitting.escalateRequiredApprovals),
        );
        if (policy.antiSplitting.blockAutoApprove) {
          autoApproveAllowed = false;
        }
        reasons.push(
          `Anti-splitting cap breached: cumulative ${projectedTotal} ${policy.currency} across ${matchedIds.length + 1} request(s) in ${policy.antiSplitting.windowDays}d exceeds ${policy.antiSplitting.maxCumulativeAmount} ${policy.currency}`,
        );
      }
    }

    // 3. Dual-founder / board Reserved Matters
    const matchedMatter = this.findReservedMatter(policy, input.requestType, input.payload);
    const reservedMatterResult = {
      matched: Boolean(matchedMatter),
      code: matchedMatter?.code ?? null,
      requiredApproverIds: matchedMatter ? [...matchedMatter.requiredApproverIds] : [],
      quorumCount: matchedMatter?.quorumCount ?? 0,
    };

    if (matchedMatter) {
      autoApproveAllowed = false;
      requiredApprovals = Math.max(requiredApprovals, matchedMatter.quorumCount);
      reasons.push(
        `Reserved matter "${matchedMatter.label}" (${matchedMatter.code}) requires quorum of ${matchedMatter.quorumCount} designated signer(s); auto-approval disabled`,
      );
    }

    // 4. Conflict-of-interest recusal & self-approval enforcement
    const conflictedUsers = new Set<string>(extractConflictedUsers(input.payload));
    const recusedSet = new Set<string>();
    if (policy.conflictOfInterest.enforceRecusal && policy.conflictOfInterest.blockRelatedPartyApprovers) {
      for (const uid of conflictedUsers) recusedSet.add(uid);
    }
    if (policy.conflictOfInterest.blockSelfApproval) {
      recusedSet.add(input.requesterId);
    }

    const eligibleDistinctApprovers = new Set<string>();
    for (const step of input.steps) {
      const approverId = normalizeId(step.approverId);
      if (!approverId) continue;

      if (policy.conflictOfInterest.blockSelfApproval && approverId === input.requesterId) {
        violations.push({
          code: 'SELF_APPROVAL_BLOCKED',
          message: `Requester "${input.requesterId}" cannot approve their own governed request`,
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

    if (matchedMatter && matchedMatter.requiredApproverIds.length > 0) {
      const designatedSet = new Set(matchedMatter.requiredApproverIds);
      const qualifiedDesignated = [...eligibleDistinctApprovers].filter((id) => designatedSet.has(id));
      if (qualifiedDesignated.length < matchedMatter.quorumCount) {
        violations.push({
          code: 'RESERVED_MATTER_QUORUM_UNMET',
          message: `Reserved matter "${matchedMatter.code}" requires ${matchedMatter.quorumCount} distinct non-conflicted approver(s) from designated signers (${matchedMatter.requiredApproverIds.join(', ')})`,
        });
      }
    }

    if (tierRequiredApproverIds.size > 0) {
      const hasDesignated = [...eligibleDistinctApprovers].some((id) => tierRequiredApproverIds.has(id));
      if (!hasDesignated) {
        violations.push({
          code: 'TIER_REQUIRED_APPROVER_MISSING',
          message: `Spend tier requires at least one designated approver from (${[...tierRequiredApproverIds].join(', ')})`,
        });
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
    },
    actorId: string,
  ): Promise<void> {
    const policy = await this.getPolicy(request.businessId);
    if (!policy.enabled) return;

    const payload =
      request.payload && typeof request.payload === 'object' && !Array.isArray(request.payload)
        ? (request.payload as Record<string, unknown>)
        : null;

    if (policy.conflictOfInterest.blockSelfApproval && actorId === request.requesterId) {
      throw new ForbiddenException('Authority Matrix: requester cannot decide their own governed approval request');
    }

    if (policy.conflictOfInterest.enforceRecusal && policy.conflictOfInterest.blockRelatedPartyApprovers) {
      const conflicted = new Set(extractConflictedUsers(payload));
      if (conflicted.has(actorId)) {
        throw new ForbiddenException(
          `Authority Matrix: user "${actorId}" is recused due to a conflict of interest and cannot decide this request`,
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

    await this.assertStepDecisionAllowed(request, target);

    // Block collapsing a multi-signer quorum into a single individual via delegation!
    const otherSigners = new Set<string>();
    for (const step of request.steps) {
      if (step.stepOrder === currentStepOrder) continue;
      otherSigners.add(step.approverId);
      if (step.delegatedTo) otherSigners.add(step.delegatedTo);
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
    const matter = this.findReservedMatter(policy, request.requestType, payload);
    if (matter && matter.requiredApproverIds.length > 0 && !matter.requiredApproverIds.includes(target)) {
      throw new ForbiddenException(
        `Authority Matrix: cannot delegate reserved matter "${matter.code}" outside designated signers`,
      );
    }
  }

  private findReservedMatter(
    policy: AuthorityMatrixPolicy,
    requestType: string,
    payload?: Record<string, unknown> | null,
  ): ReservedMatterRule | null {
    const code = extractReservedMatterCode(requestType, payload);
    if (!code) return null;
    return policy.reservedMatters.find((m) => normalizeKey(m.code) === code) ?? null;
  }

  private validatePolicy(policy: AuthorityMatrixPolicy): AuthorityMatrixPolicy {
    if (!policy || typeof policy !== 'object') {
      throw new BadRequestException('Authority matrix policy payload is required');
    }
    const currency = normalizeId(policy.currency) ?? 'TTD';
    if (
      policy.defaultSingleSignerLimit !== null &&
      policy.defaultSingleSignerLimit !== undefined &&
      (!Number.isFinite(policy.defaultSingleSignerLimit) || policy.defaultSingleSignerLimit < 0)
    ) {
      throw new BadRequestException('defaultSingleSignerLimit must be null or a non-negative finite number');
    }

    const spendTiers = (Array.isArray(policy.spendTiers) ? policy.spendTiers : []).map((tier, idx) => {
      if (!Number.isFinite(tier.minAmount) || tier.minAmount < 0) {
        throw new BadRequestException(`spendTiers[${idx}].minAmount must be a non-negative finite number`);
      }
      if (tier.maxAmount !== null && (!Number.isFinite(tier.maxAmount) || tier.maxAmount < tier.minAmount)) {
        throw new BadRequestException(`spendTiers[${idx}].maxAmount must be null or >= minAmount`);
      }
      if (!Number.isInteger(tier.requiredApprovals) || tier.requiredApprovals < 1) {
        throw new BadRequestException(`spendTiers[${idx}].requiredApprovals must be an integer >= 1`);
      }
      return {
        id: normalizeId(tier.id) ?? `tier-${idx + 1}`,
        label: normalizeId(tier.label) ?? `Tier ${idx + 1}`,
        minAmount: tier.minAmount,
        maxAmount: tier.maxAmount ?? null,
        requiredApprovals: tier.requiredApprovals,
        ...(tier.allowedRoles ? { allowedRoles: extractStringArray(tier.allowedRoles) } : {}),
        ...(tier.requiredApproverIds ? { requiredApproverIds: extractStringArray(tier.requiredApproverIds) } : {}),
      };
    });

    const anti = policy.antiSplitting ?? DEFAULT_AUTHORITY_MATRIX_POLICY.antiSplitting;
    if (!Number.isInteger(anti.windowDays) || anti.windowDays < 1 || anti.windowDays > 365) {
      throw new BadRequestException('antiSplitting.windowDays must be an integer between 1 and 365');
    }
    if (!Number.isFinite(anti.maxCumulativeAmount) || anti.maxCumulativeAmount < 0) {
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

    const reservedMatters = (Array.isArray(policy.reservedMatters) ? policy.reservedMatters : []).map(
      (matter, idx) => {
        const code = normalizeKey(matter.code);
        if (!code) {
          throw new BadRequestException(`reservedMatters[${idx}].code is required`);
        }
        if (!Number.isInteger(matter.quorumCount) || matter.quorumCount < 2) {
          throw new BadRequestException(
            `reservedMatters[${idx}].quorumCount must be an integer >= 2 for dual/multi-party reserved matters`,
          );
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
      },
    );

    const coi = policy.conflictOfInterest ?? DEFAULT_AUTHORITY_MATRIX_POLICY.conflictOfInterest;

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
        blockAutoApprove: anti.blockAutoApprove !== false,
      },
      reservedMatters,
      conflictOfInterest: {
        enforceRecusal: coi.enforceRecusal !== false,
        blockSelfApproval: coi.blockSelfApproval !== false,
        blockRelatedPartyApprovers: coi.blockRelatedPartyApprovers !== false,
      },
    };
  }

  private sanitizeStoredPolicy(stored: Partial<AuthorityMatrixPolicy>): AuthorityMatrixPolicy {
    try {
      return this.validatePolicy({
        ...DEFAULT_AUTHORITY_MATRIX_POLICY,
        ...stored,
        antiSplitting: {
          ...DEFAULT_AUTHORITY_MATRIX_POLICY.antiSplitting,
          ...(stored.antiSplitting ?? {}),
        },
        conflictOfInterest: {
          ...DEFAULT_AUTHORITY_MATRIX_POLICY.conflictOfInterest,
          ...(stored.conflictOfInterest ?? {}),
        },
      });
    } catch {
      return { ...DEFAULT_AUTHORITY_MATRIX_POLICY };
    }
  }
}
