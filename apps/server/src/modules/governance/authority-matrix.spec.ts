import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AuthorityMatrixService } from './authority-matrix.service';
import { AuthorityMatrixController } from './authority-matrix.controller';
import type { AuthorityMatrixPolicy } from './authority-matrix.types';
import { ApprovalRequestService } from '../approvals/approval-request.service';
import { MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';

function makeMedDomainPolicy(): AuthorityMatrixPolicy {
  return {
    version: 1,
    enabled: true,
    currency: 'TTD',
    defaultSingleSignerLimit: 5000,
    spendTiers: [
      { id: 'tier-ops', label: 'Routine Ops', minAmount: 0, maxAmount: 5000, requiredApprovals: 1 },
      { id: 'tier-mid', label: 'Mid Spend', minAmount: 5000.01, maxAmount: 25000, requiredApprovals: 2 },
      { id: 'tier-capex', label: 'Major Capex', minAmount: 25000.01, maxAmount: null, requiredApprovals: 2, requiredApproverIds: ['founder_a', 'founder_b'] },
    ],
    antiSplitting: {
      enabled: true,
      windowDays: 7,
      maxCumulativeAmount: 10000,
      matchDimensions: ['requester', 'vendor'],
      escalateRequiredApprovals: 2,
      blockAutoApprove: true,
    },
    reservedMatters: [
      {
        code: 'related_party_contract',
        label: 'Related-Party Contract',
        quorumCount: 2,
        requiredApproverIds: ['founder_a', 'founder_b', 'independent_dir'],
      },
      {
        code: 'equity_change',
        label: 'Equity or Debt Facility Change',
        quorumCount: 2,
        requiredApproverIds: ['founder_a', 'founder_b'],
      },
    ],
    conflictOfInterest: {
      enforceRecusal: true,
      blockSelfApproval: true,
      blockRelatedPartyApprovers: true,
    },
  };
}

function makeFakePrisma(policy: AuthorityMatrixPolicy | null, priorRequests: Array<Record<string, unknown>> = []) {
  let savedMeta: Record<string, unknown> = policy ? { existingFlag: true, authorityMatrix: policy } : { existingFlag: true };
  const createdRequests: Array<Record<string, unknown>> = [];
  const stepUpdates: Array<Record<string, unknown>> = [];

  const client: {
    $queryRaw: ReturnType<typeof vi.fn>;
    business: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    approvalRequest: {
      findMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    approvalStep: {
      update: ReturnType<typeof vi.fn>;
    };
    membership?: {
      findMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  } = {
    $queryRaw: vi.fn(async () => [{ id: 'biz_med' }]),
    business: {
      findUnique: vi.fn(async () => ({ id: 'biz_med', metaData: savedMeta })),
      findFirst: vi.fn(async () => ({ id: 'biz_med', metaData: savedMeta })),
      update: vi.fn(async ({ data }: { data: { metaData: Record<string, unknown> } }) => {
        savedMeta = data.metaData;
        return { id: 'biz_med', metaData: savedMeta };
      }),
    },
    approvalRequest: {
      findMany: vi.fn(async () => priorRequests),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = { id: `req_${createdRequests.length + 1}`, ...data, steps: [] };
        createdRequests.push(created);
        return created;
      }),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    approvalStep: {
      update: vi.fn(async (args: Record<string, unknown>) => {
        stepUpdates.push(args);
        return args;
      }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
  };

  return {
    prisma: { client } as never,
    client,
    getSavedMeta: () => savedMeta,
    createdRequests,
    stepUpdates,
  };
}

describe('S2-E4-AUTHORITY-MATRIX-ANTISPLIT (Engine 4)', () => {
  it('stores and validates policy in Business.metaData preserving sibling metadata keys and rejecting invalid/negative caps', async () => {
    const { prisma, getSavedMeta } = makeFakePrisma(null);
    const emitter = { emit: vi.fn() };
    const svc = new AuthorityMatrixService(prisma, emitter as never);

    const policy = makeMedDomainPolicy();
    const saved = await svc.upsertPolicy('biz_med', 'founder_a', policy);
    expect(saved.enabled).toBe(true);
    expect(getSavedMeta().existingFlag).toBe(true);
    expect(getSavedMeta().authorityMatrix).toMatchObject({ version: 1, enabled: true, currency: 'TTD' });
    expect(emitter.emit).toHaveBeenCalledWith(
      'governance.authority_matrix.updated',
      expect.objectContaining({ businessId: 'biz_med', actorId: 'founder_a' }),
    );

    // Negative cap / invalid rolling window must fail closed
    await expect(
      svc.upsertPolicy('biz_med', 'founder_a', {
        ...policy,
        antiSplitting: { ...policy.antiSplitting, maxCumulativeAmount: -100 },
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      svc.upsertPolicy('biz_med', 'founder_a', {
        ...policy,
        antiSplitting: { ...policy.antiSplitting, windowDays: 0 },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('detects cumulative rolling-window anti-splitting across multiple small expenses and blocks single-signer / auto-approve bypass', async () => {
    const prior = [
      {
        id: 'req_prev_1',
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'expense',
        status: 'approved',
        payload: { amount: 4500, vendorId: 'vendor_acme' },
        createdAt: new Date(Date.now() - 2 * 86_400_000),
      },
      {
        id: 'req_prev_2',
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'expense',
        status: 'pending',
        payload: { amount: 4000, vendorId: 'vendor_acme' },
        createdAt: new Date(Date.now() - 1 * 86_400_000),
      },
      // Rejected request must NOT count toward cumulative spend
      {
        id: 'req_prev_rejected',
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'expense',
        status: 'rejected',
        payload: { amount: 9000, vendorId: 'vendor_acme' },
        createdAt: new Date(Date.now() - 1 * 86_400_000),
      },
    ];
    const { prisma } = makeFakePrisma(makeMedDomainPolicy(), prior);
    const emitter = { emit: vi.fn() } as never;
    const matrix = new AuthorityMatrixService(prisma, emitter);
    const approvals = new ApprovalRequestService(prisma, emitter, undefined, matrix);

    // 3rd split request of 3000 -> individual amount (3000) is below 5000 single-signer limit,
    // but 4500 + 4000 + 3000 = 11500 > 10000 cumulative cap!
    const evalSingle = await matrix.evaluateRequest('biz_med', {
      requesterId: 'ops_mgr',
      requestType: 'expense',
      payload: { amount: 3000, vendorId: 'vendor_acme' },
      steps: [{ stepOrder: 1, approverId: 'founder_a' }],
    });
    expect(evalSingle.antiSplitting.triggered).toBe(true);
    expect(evalSingle.antiSplitting.priorTotal).toBe(8500);
    expect(evalSingle.antiSplitting.projectedTotal).toBe(11500);
    expect(evalSingle.antiSplitting.matchedRequestIds).toEqual(['req_prev_1', 'req_prev_2']);
    expect(evalSingle.autoApproveAllowed).toBe(false);
    expect(evalSingle.requiredApprovals).toBe(2);
    expect(evalSingle.allowed).toBe(false);

    // Attempting to submit with only 1 approver (and high client threshold to trigger auto-approve) MUST fail closed!
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'expense',
        title: 'Split invoice #3',
        payload: { amount: 3000, vendorId: 'vendor_acme' },
        threshold: 5000,
        allowAutoApprove: true,
        steps: [{ stepOrder: 1, approverId: 'founder_a' }],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Supplying 2 distinct non-conflicted approvers succeeds as PENDING (never auto-approved!) with audit trail attached
    const created = (await approvals.createRequest({
      businessId: 'biz_med',
      requesterId: 'ops_mgr',
      requestType: 'expense',
      title: 'Split invoice #3 escalated',
      payload: { amount: 3000, vendorId: 'vendor_acme' },
      threshold: 5000,
      allowAutoApprove: true,
      steps: [
        { stepOrder: 1, approverId: 'founder_a' },
        { stepOrder: 2, approverId: 'founder_b' },
      ],
    })) as unknown as { status: string; payload: { _authorityAudit: { antiSplitting: { triggered: boolean } } } };
    expect(created.status).toBe('pending');
    expect(created.payload._authorityAudit.antiSplitting.triggered).toBe(true);
  });

  it('enforces dual-founder reserved-matter quorum and blocks duplicate approver spoofing or auto-approve', async () => {
    const { prisma } = makeFakePrisma(makeMedDomainPolicy());
    const emitter = { emit: vi.fn() } as never;
    const matrix = new AuthorityMatrixService(prisma, emitter);
    const approvals = new ApprovalRequestService(prisma, emitter, undefined, matrix);

    // 1 founder only -> rejected
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'general',
        title: 'Equity issuance',
        payload: { reservedMatterCode: 'equity_change', amount: 100 },
        threshold: 10000,
        allowAutoApprove: true,
        steps: [{ stepOrder: 1, approverId: 'founder_a' }],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Same founder listed twice across 2 steps -> STILL rejected (must be 2 DISTINCT signers!)
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'general',
        title: 'Equity issuance dup',
        payload: { reservedMatterCode: 'equity_change', amount: 100 },
        steps: [
          { stepOrder: 1, approverId: 'founder_a' },
          { stepOrder: 2, approverId: 'founder_a' },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Non-founder approvers -> rejected
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'general',
        title: 'Equity issuance non-founders',
        payload: { reservedMatterCode: 'equity_change', amount: 100 },
        steps: [
          { stepOrder: 1, approverId: 'staff_1' },
          { stepOrder: 2, approverId: 'staff_2' },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Both founders -> succeeds as PENDING (auto-approve blocked!)
    const created = (await approvals.createRequest({
      businessId: 'biz_med',
      requesterId: 'ops_mgr',
      requestType: 'general',
      title: 'Equity issuance approved quorum',
      payload: { reservedMatterCode: 'equity_change', amount: 100 },
      threshold: 10000,
      allowAutoApprove: true,
      steps: [
        { stepOrder: 1, approverId: 'founder_a' },
        { stepOrder: 2, approverId: 'founder_b' },
      ],
    })) as unknown as { status: string; payload: { _authorityAudit: { reservedMatter: { matched: boolean } } } };
    expect(created.status).toBe('pending');
    expect(created.payload._authorityAudit.reservedMatter.matched).toBe(true);
  });

  it('enforces conflict-of-interest recusal and blocks self-approval + delegation laundering to conflicted or duplicate signers', async () => {
    const { prisma, client } = makeFakePrisma(makeMedDomainPolicy());
    const emitter = { emit: vi.fn() } as never;
    const matrix = new AuthorityMatrixService(prisma, emitter);
    const approvals = new ApprovalRequestService(prisma, emitter, undefined, matrix);

    // Self-approval blocked on creation
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'founder_a',
        requestType: 'expense',
        title: 'Reimburse self',
        payload: { amount: 200 },
        steps: [{ stepOrder: 1, approverId: 'founder_a' }],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Conflicted founder on related-party contract cannot serve as approver
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'po',
        title: 'Related party clinic lease',
        payload: {
          amount: 12000,
          reservedMatterCode: 'related_party_contract',
          conflictedUserIds: ['founder_a'],
        },
        steps: [
          { stepOrder: 1, approverId: 'founder_a' },
          { stepOrder: 2, approverId: 'founder_b' },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Non-conflicted quorum (founder_b + independent_dir) is allowed!
    const ok = (await approvals.createRequest({
      businessId: 'biz_med',
      requesterId: 'ops_mgr',
      requestType: 'po',
      title: 'Related party clinic lease recused',
      payload: {
        amount: 12000,
        reservedMatterCode: 'related_party_contract',
        conflictedUserIds: ['founder_a'],
      },
      steps: [
        { stepOrder: 1, approverId: 'founder_b' },
        { stepOrder: 2, approverId: 'independent_dir' },
      ],
    })) as { status: string };
    expect(ok.status).toBe('pending');

    // Runtime delegation laundering blocked: founder_b cannot delegate to conflicted founder_a, requester ops_mgr, or fellow quorum signer independent_dir!
    client.approvalRequest.findFirst.mockResolvedValue({
      id: 'req_rp',
      businessId: 'biz_med',
      requesterId: 'ops_mgr',
      requestType: 'po',
      status: 'pending',
      currentStep: 1,
      payload: {
        amount: 12000,
        reservedMatterCode: 'related_party_contract',
        conflictedUserIds: ['founder_a'],
      },
      steps: [
        { id: 'st_1', stepOrder: 1, approverId: 'founder_b', status: 'pending', delegatedTo: null },
        { id: 'st_2', stepOrder: 2, approverId: 'independent_dir', status: 'pending', delegatedTo: null },
      ],
    });

    await expect(
      approvals.delegateStep({ approvalRequestId: 'req_rp', approverId: 'founder_b', delegatedTo: 'founder_a' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      approvals.delegateStep({ approvalRequestId: 'req_rp', approverId: 'founder_b', delegatedTo: 'ops_mgr' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      approvals.delegateStep({ approvalRequestId: 'req_rp', approverId: 'founder_b', delegatedTo: 'independent_dir' }),
    ).rejects.toThrow(ForbiddenException);

    // Runtime decideStep also blocks conflicted or self-approver if assigned via legacy/direct write
    client.approvalRequest.findFirst.mockResolvedValue({
      id: 'req_tampered',
      businessId: 'biz_med',
      requesterId: 'founder_a',
      requestType: 'expense',
      status: 'pending',
      currentStep: 1,
      payload: { amount: 200, conflictedUserIds: ['founder_a'] },
      steps: [{ id: 'st_t1', stepOrder: 1, approverId: 'founder_a', status: 'pending', delegatedTo: null }],
    });
    await expect(
      approvals.decideStep({ approvalRequestId: 'req_tampered', approverId: 'founder_a', decision: 'approve' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('declares explicit handler-level ModuleScope metadata on every AuthorityMatrixController route', () => {
    const proto = AuthorityMatrixController.prototype;
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getPolicy)).toEqual({
      module: 'operations',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.upsertPolicy)).toEqual({
      module: 'settings',
      minLevel: 'admin',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.evaluate)).toEqual({
      module: 'operations',
      minLevel: 'read',
    });
  });

  it('R1 hardening: fails closed on corrupted policy JSON, preserves disabled backward-compat, blocks monetary smuggling/reserved-matter shadowing/capex delegation laundering/non-members, and fixes floating-point cap boundaries', async () => {
    // 1. Corrupted stored policy fails CLOSED (ServiceUnavailableException), never silently disables enforcement
    const corruptedPrisma = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({
            id: 'biz_corrupt',
            metaData: { authorityMatrix: { enabled: true, antiSplitting: { windowDays: -5 } } },
          })),
        },
      },
    } as never;
    const corruptedMatrix = new AuthorityMatrixService(corruptedPrisma, { emit: vi.fn() } as never);
    await expect(corruptedMatrix.getPolicy('biz_corrupt')).rejects.toThrow(/corrupted|fail-closed/i);

    // 2. Disabled / unconfigured policy keeps backward-compat for legacy negative/non-numeric payloads
    const disabledFake = makeFakePrisma(null);
    const disabledMatrix = new AuthorityMatrixService(disabledFake.prisma, { emit: vi.fn() } as never);
    const disabledEval = await disabledMatrix.evaluateRequest('biz_med', {
      requesterId: 'ops_mgr',
      requestType: 'expense',
      payload: { amount: 'N/A', total: -50 },
      steps: [{ stepOrder: 1, approverId: 'founder_a' }],
    });
    expect(disabledEval.policyEnabled).toBe(false);
    expect(disabledEval.allowed).toBe(true);

    // 3. Monetary smuggling: { value: 50000 } and { amount: 0, totalAmount: 50000 } and hex "0x1388" cannot bypass!
    const activeFake = makeFakePrisma(makeMedDomainPolicy());
    activeFake.client.membership = {
      findMany: vi.fn(async ({ where }: { where: { userId: { in: string[] } } }) =>
        where.userId.in
          .filter((id) => !id.startsWith('external_'))
          .map((userId) => ({ userId })),
      ),
    };
    const matrix = new AuthorityMatrixService(activeFake.prisma, { emit: vi.fn() } as never);
    const approvals = new ApprovalRequestService(activeFake.prisma, { emit: vi.fn() } as never, undefined, matrix);

    // { value: 50000 } triggers Major Capex (needs BOTH founder_a + founder_b; 1 approver or [founder_a, staff_1] rejected!)
    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'expense',
        title: 'Smuggled via value',
        payload: { value: 50000 },
        threshold: 100000,
        allowAutoApprove: true,
        steps: [
          { stepOrder: 1, approverId: 'founder_a' },
          { stepOrder: 2, approverId: 'staff_1' },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);

    // { amount: 0, totalAmount: 50000 } takes Math.max -> triggers Major Capex!
    const smugEval = await matrix.evaluateRequest('biz_med', {
      requesterId: 'ops_mgr',
      requestType: 'expense',
      payload: { amount: 0, totalAmount: 50000 },
      steps: [
        { stepOrder: 1, approverId: 'founder_a' },
        { stepOrder: 2, approverId: 'staff_1' },
      ],
    });
    expect(smugEval.amount).toBe(50000);
    expect(smugEval.allowed).toBe(false);
    expect(smugEval.violations.some((v) => v.code === 'TIER_REQUIRED_APPROVER_MISSING')).toBe(true);

    // Hex string "0x1388" rejected strictly
    await expect(
      matrix.evaluateRequest('biz_med', {
        requesterId: 'ops_mgr',
        requestType: 'expense',
        payload: { amount: '0x1388' },
        steps: [{ stepOrder: 1, approverId: 'founder_a' }],
      }),
    ).rejects.toThrow(BadRequestException);

    // 4. Reserved matter on requestType cannot be bypassed by bogus payload.reservedMatterCode
    const shadowEval = await matrix.evaluateRequest('biz_med', {
      requesterId: 'ops_mgr',
      requestType: 'equity_change',
      payload: { reservedMatterCode: 'harmless_fake_code', amount: 100 },
      steps: [{ stepOrder: 1, approverId: 'founder_a' }],
    });
    expect(shadowEval.reservedMatter.matched).toBe(true);
    expect(shadowEval.reservedMatter.matchedCodes).toContain('equity_change');
    expect(shadowEval.autoApproveAllowed).toBe(false);
    expect(shadowEval.allowed).toBe(false);

    // 5. Non-member approver rejected
    const nonMemberEval = await matrix.evaluateRequest('biz_med', {
      requesterId: 'ops_mgr',
      requestType: 'expense',
      payload: { amount: 100 },
      steps: [{ stepOrder: 1, approverId: 'external_attacker' }],
    });
    expect(nonMemberEval.allowed).toBe(false);
    expect(nonMemberEval.violations.some((v) => v.code === 'NON_MEMBER_APPROVER')).toBe(true);

    // 6. Spend-tier delegation laundering blocked: Major Capex [founder_a, founder_b] cannot delegate founder_a -> staff_1
    activeFake.client.approvalRequest.findFirst.mockResolvedValue({
      id: 'req_capex',
      businessId: 'biz_med',
      requesterId: 'ops_mgr',
      requestType: 'po',
      status: 'pending',
      currentStep: 1,
      payload: { amount: 50000 },
      steps: [
        { id: 's1', stepOrder: 1, approverId: 'founder_a', status: 'pending', delegatedTo: null },
        { id: 's2', stepOrder: 2, approverId: 'founder_b', status: 'pending', delegatedTo: null },
      ],
    });
    await expect(
      approvals.delegateStep({ approvalRequestId: 'req_capex', approverId: 'founder_a', delegatedTo: 'staff_1' }),
    ).rejects.toThrow(ForbiddenException);

    // 7. Valid delegation -> delegatee CAN decide, original delegator CANNOT decide
    activeFake.client.approvalRequest.findFirst.mockResolvedValue({
      id: 'req_del_ok',
      businessId: 'biz_med',
      requesterId: 'ops_mgr',
      requestType: 'expense',
      status: 'pending',
      currentStep: 1,
      payload: { amount: 1000 },
      steps: [{ id: 'sd1', stepOrder: 1, approverId: 'founder_a', status: 'delegated', delegatedTo: 'founder_b' }],
    });
    activeFake.client.approvalRequest.findUnique.mockResolvedValue({
      id: 'req_del_ok',
      businessId: 'biz_med',
      status: 'approved',
      steps: [],
    });
    await expect(
      approvals.decideStep({ approvalRequestId: 'req_del_ok', approverId: 'founder_a', decision: 'approve' }),
    ).rejects.toThrow(BadRequestException);
    const decided = await approvals.decideStep({
      approvalRequestId: 'req_del_ok',
      approverId: 'founder_b',
      decision: 'approve',
    });
    expect(decided?.status).toBe('approved');

    // 8. Floating-point exact boundary (0.1 + 0.2 === 0.3) must NOT false-trigger anti-splitting
    const fpPolicy = makeMedDomainPolicy();
    fpPolicy.antiSplitting.maxCumulativeAmount = 0.3;
    const fpFake = makeFakePrisma(fpPolicy, [
      {
        id: 'req_fp1',
        businessId: 'biz_med',
        requesterId: 'ops_mgr',
        requestType: 'expense',
        status: 'approved',
        payload: { amount: 0.1 },
        createdAt: new Date(),
      },
    ]);
    const fpMatrix = new AuthorityMatrixService(fpFake.prisma, { emit: vi.fn() } as never);
    const fpEval = await fpMatrix.evaluateRequest('biz_med', {
      requesterId: 'ops_mgr',
      requestType: 'expense',
      payload: { amount: 0.2 },
      steps: [{ stepOrder: 1, approverId: 'founder_a' }],
    });
    expect(fpEval.antiSplitting.projectedTotal).toBe(0.3);
    expect(fpEval.antiSplitting.triggered).toBe(false);

    // 9. Controller binds requesterId to authenticated actor (anti-oracle) and rejects malformed array/null bodies with 400
    const controller = new AuthorityMatrixController(matrix);
    await expect(
      controller.upsertPolicy('biz_med', [] as never, { user: { id: 'founder_a' } } as never),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.evaluate('biz_med', null, { user: { id: 'founder_a' } } as never),
    ).rejects.toThrow(BadRequestException);
    const evalSpy = vi.spyOn(matrix, 'evaluateRequest');
    await controller.evaluate(
      'biz_med',
      { requesterId: 'someone_else', requestType: 'expense', payload: { amount: 10 }, steps: [{ stepOrder: 1, approverId: 'founder_b' }] },
      { user: { id: 'actor_self' } } as never,
    );
    expect(evalSpy).toHaveBeenCalledWith(
      'biz_med',
      expect.objectContaining({ requesterId: 'actor_self' }),
    );

    // 10. R2 + Wave M154 fail-closed corruption checks: corrupted top-level Business.metaData, missing/non-boolean enabled, non-boolean antiSplitting.enabled, non-object antiSplitting, non-array requiredApproverIds, and blank/untrimmed requesterId
    for (const rawMetaData of [
      'not-an-object',
      [],
      42,
      { authorityMatrix: {} },
      { authorityMatrix: { enabled: null } },
      { authorityMatrix: { enabled: true, antiSplitting: [] } },
      { authorityMatrix: { enabled: true, antiSplitting: { enabled: null, windowDays: 30, maxCumulativeAmount: 5000, matchDimensions: ['requester'], escalateRequiredApprovals: 2, blockAutoApprove: true } } },
      { authorityMatrix: { enabled: true, conflictOfInterest: 'bad' } },
      { authorityMatrix: { enabled: true, reservedMatters: [{ code: 'eq', label: 'Eq', quorumCount: 2, requiredApproverIds: 'founder_a' }] } },
    ]) {
      const badPrisma = {
        client: {
          business: {
            findUnique: vi.fn(async () => ({ id: 'biz_bad', metaData: rawMetaData })),
          },
        },
      } as never;
      const badMatrix = new AuthorityMatrixService(badPrisma, { emit: vi.fn() } as never);
      await expect(badMatrix.getPolicy('biz_bad')).rejects.toThrow(/corrupted|fail-closed/i);
    }

    await expect(
      approvals.createRequest({
        businessId: 'biz_med',
        requesterId: '   ',
        requestType: 'expense',
        title: 'Blank requester',
        payload: { amount: 10 },
        steps: [{ stepOrder: 1, approverId: 'founder_a' }],
      }),
    ).rejects.toThrow(BadRequestException);

    const trimmedReq = (await approvals.createRequest({
      businessId: 'biz_med',
      requesterId: '  ops_mgr  ',
      requestType: 'expense',
      title: 'Trimmed requester',
      payload: { amount: 10 },
      steps: [{ stepOrder: 1, approverId: '  founder_a  ' }],
    })) as { requesterId: string };
    expect(trimmedReq.requesterId).toBe('ops_mgr');
  });
});
