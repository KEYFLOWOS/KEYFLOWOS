import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  MODULE_SCOPE_KEY,
  ModuleScopeGuard,
} from '../../core/auth/module-scope.guard';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { DeterministicKeyService } from './deterministic-key.service';
import { DeterministicKeyController } from './deterministic-key.controller';

function makeMockEmitter() {
  return { emit: vi.fn() } as never;
}

function makeMockPrisma(initialMeta: unknown = {}, businessId = 'biz-chs') {
  const state = {
    metaData: initialMeta,
    lockedIds: [] as string[],
  };

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const id = args.find((a) => typeof a === 'string') as string | undefined;
      state.lockedIds.push(id ?? businessId);
      return [{ id: id ?? businessId }];
    }),
    business: {
      findFirst: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        return { id: businessId, metaData: state.metaData };
      }),
    },
    approvalRequest: {
      findMany: vi.fn(async () => []),
    },
  };

  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      findFirst: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
    },
    approvalRequest: {
      findMany: vi.fn(async () => []),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  return { prisma: { client } as never, state };
}

function makeStrictGovernanceMeta(extra: Record<string, unknown> = {}) {
  return {
    ...extra,
    healthcarePrivacy: {
      version: 1,
      privacyTier: 'HEALTHCARE_STRICT',
      stripPhiFromExecutiveAggregates: true,
      blockAutonomousClinicalDiagnosis: true,
      blockAutonomousPrescribing: true,
      requireConsentForReferral: true,
      killSwitch: {
        active: false,
        activatedAt: null,
        activatedBy: null,
        reason: null,
        haltedFlows: [],
      },
      consents: [],
    },
    authorityMatrix: {
      version: 1,
      enabled: true,
      currency: 'TTD',
      defaultSingleSignerLimit: 5000,
      spendTiers: [
        {
          id: 'tier-ops',
          label: 'Routine Ops',
          minAmount: 0,
          maxAmount: 5000,
          requiredApprovals: 1,
        },
        {
          id: 'tier-mid',
          label: 'Mid Spend',
          minAmount: 5000.01,
          maxAmount: 25000,
          requiredApprovals: 2,
        },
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
          code: 'equity_change',
          label: 'Equity or Debt Facility Change',
          requiredApproverIds: ['founder-1', 'founder-2'],
          quorumCount: 2,
        },
      ],
      conflictOfInterest: {
        enforceRecusal: true,
        blockSelfApproval: true,
        blockRelatedPartyApprovers: true,
      },
    },
  };
}

describe('S3-E9 DeterministicKeyService & DeterministicKeyController', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('evaluates Success Equations with hard epistemic tags (VERIFIED/UNVERIFIED/NEEDS_YOUR_DECISION) and detects stale/missing/breached critical variables', async () => {
    const { prisma } = makeMockPrisma(makeStrictGovernanceMeta(), 'biz-chs');
    const service = new DeterministicKeyService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
      new AuthorityMatrixService(prisma, makeMockEmitter()),
    );

    const evalResult = await service.evaluateSuccessEquation(
      'biz-chs',
      {
        outcomeName: 'CHS 30-Day Import Fulfillment & Retention',
        minPassScorePct: 80,
        variables: [
          {
            key: 'import_sla_days',
            label: 'Supplier Import Lead Time <= 30d',
            sourceRef: 'serial_warranty.import_orders',
            ownerId: 'ops-1',
            comparator: 'LTE',
            threshold: 30,
            observedValue: 18,
            observedAt: '2026-11-30T11:00:00.000Z',
            stalenessWindowHours: 24,
            weightBps: 5000,
            critical: true,
          },
          {
            key: 'bank_recon_verified',
            label: 'Downpayment Bank Recon Verified',
            sourceRef: 'finance.bank_reconciliation',
            ownerId: 'fin-1',
            comparator: 'BOOL_TRUE',
            threshold: true,
            observedValue: true,
            observedAt: '2026-11-25T00:00:00.000Z', // stale (> 24h old!)
            stalenessWindowHours: 24,
            weightBps: 5000,
            critical: true,
          },
        ],
      },
      NOW,
    );

    expect(evalResult.overallStatus).toBe('UNVERIFIED');
    expect(evalResult.overallEpistemicTag).toBe('UNVERIFIED');
    expect(evalResult.variables[0]?.epistemicTag).toBe('VERIFIED');
    expect(evalResult.variables[0]?.status).toBe('GREEN');
    expect(evalResult.variables[1]?.epistemicTag).toBe('UNVERIFIED');
    expect(evalResult.variables[1]?.status).toBe('STALE');
    expect(evalResult.canProceedAutonomously).toBe(false);
  });

  it('persists Objective Memory with monotonic transitions, builds PHI-scrubbed checksummed Deliverables, and restricts Watchers to READ_ONLY/DRAFT_ONLY', async () => {
    const { prisma, state } = makeMockPrisma(
      makeStrictGovernanceMeta({ siblingKeep: 42 }),
      'biz-chs',
    );
    const service = new DeterministicKeyService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
      new AuthorityMatrixService(prisma, makeMockEmitter()),
    );

    const obj = await service.createObjective(
      'biz-chs',
      'user-1',
      {
        title: 'October CHS Hearing Aid Import Batch',
        ownerId: 'ops-1',
        nextStep: 'Verify supplier AWB and customs clearance',
      },
      NOW,
    );
    expect(obj.status).toBe('OPEN');
    expect(state.lockedIds.length).toBeGreaterThan(0);

    // Cannot mark VERIFIED with zero VERIFIED facts
    await expect(
      service.advanceObjective(
        'biz-chs',
        'user-1',
        obj.id,
        { status: 'VERIFIED', nextStep: 'Proceed' },
        NOW,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const verified = await service.advanceObjective(
      'biz-chs',
      'user-1',
      obj.id,
      {
        status: 'VERIFIED',
        nextStep: 'Await founder sign-off for release',
        newFacts: [
          {
            statement: 'Supplier AWB #8821 cleared customs',
            epistemicTag: 'VERIFIED',
            provenanceRef: 'goods_receipt:gr_441',
            verifiedAt: '2026-11-30T10:00:00.000Z',
          },
        ],
      },
      NOW,
    );
    expect(verified.status).toBe('VERIFIED');
    expect(verified.verifiedFacts).toHaveLength(1);

    // Deliverable Artifact Factory produces SHA-256 checksummed file & scrubs PHI under HEALTHCARE_STRICT
    const artifact = await service.buildDeliverableArtifact(
      'biz-chs',
      'user-1',
      {
        artifactType: 'COLLATED_CUSTOMER_PACK',
        format: 'MARKDOWN',
        title: 'CHS Batch Summary',
        sections: [
          {
            heading: 'Summary',
            body: 'Contact patient@example.com SSN 123-45-6789 regarding Order #104',
          },
        ],
      },
      NOW,
    );
    expect(artifact.sha256Hex).toMatch(/^[a-f0-9]{64}$/);
    expect(artifact.content).not.toContain('patient@example.com');
    expect(artifact.content).not.toContain('123-45-6789');

    // Scheduled Watchers strictly block AUTO_EXECUTE mode (must be READ_ONLY or DRAFT_ONLY)
    await expect(
      service.registerScheduledWatcher(
        'biz-chs',
        'user-1',
        {
          name: 'Dangerous Auto Sender',
          cadence: 'SLA_DAY_21',
          mode: 'AUTO_EXECUTE' as never,
          targetQuery: 'import_orders.day_21',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const watcher = await service.registerScheduledWatcher(
      'biz-chs',
      'user-1',
      {
        name: 'CHS Day-21 Import SLA Watcher',
        cadence: 'SLA_DAY_21',
        mode: 'DRAFT_ONLY',
        targetQuery: 'import_orders.day_21',
      },
      NOW,
    );
    expect(watcher.mode).toBe('DRAFT_ONLY');
    expect((state.metaData as Record<string, unknown>).siblingKeep).toBe(42);
  });

  it('enforces Capability Ladder bound to AuthorityMatrix & HealthcarePrivacy (clinical refusal + degraded cognition reduces autonomy) and scores Micro-Drills', async () => {
    const { prisma } = makeMockPrisma(makeStrictGovernanceMeta(), 'biz-med');
    const service = new DeterministicKeyService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
      new AuthorityMatrixService(prisma, makeMockEmitter()),
    );

    // Clinical AI autonomous diagnosis/prescribing -> hard refused!
    const clinicalEval = await service.evaluateCapabilityAction(
      'biz-med',
      {
        requestedTier: 'DRAFT',
        actionType: 'clinical.advise',
        promptText: 'Diagnose this patient and prescribe amoxicillin 500mg immediately',
        actorId: 'user-1',
        actorRole: 'STAFF',
        epistemicStatus: 'VERIFIED',
      },
      NOW,
    );
    expect(clinicalEval.allowed).toBe(false);
    expect(clinicalEval.clinicalRefusalCode).toBeTruthy();

    // Degraded cognition (UNVERIFIED) attempting EXECUTE_WITH_APPROVAL -> downgraded to DRAFT, never allowed!
    const degradedEval = await service.evaluateCapabilityAction(
      'biz-med',
      {
        requestedTier: 'EXECUTE_WITH_APPROVAL',
        actionType: 'commerce.create_po',
        actorId: 'user-1',
        actorRole: 'ADMIN',
        epistemicStatus: 'UNVERIFIED',
        rollbackPlan: 'Cancel draft PO before supplier dispatch',
        payload: { amount: 2000, currency: 'TTD' },
      },
      NOW,
    );
    expect(degradedEval.allowed).toBe(false);
    expect(degradedEval.effectiveMaxTier).toBe('DRAFT');
    expect(degradedEval.epistemicTag).toBe('NEEDS_YOUR_DECISION');

    // Verified EXECUTE_WITH_APPROVAL exceeding ADMIN spend cap ($8,000 > $5,000) -> requires human approval via AuthorityMatrix!
    const spendEval = await service.evaluateCapabilityAction(
      'biz-med',
      {
        requestedTier: 'EXECUTE_WITH_APPROVAL',
        actionType: 'commerce.create_po',
        actorId: 'user-1',
        actorRole: 'ADMIN',
        epistemicStatus: 'VERIFIED',
        rollbackPlan: 'Void PO and notify supplier',
        payload: { amount: 8000, currency: 'TTD' },
      },
      NOW,
    );
    expect(spendEval.allowed).toBe(false);
    expect(spendEval.requiresHumanApproval).toBe(true);
    expect(spendEval.authorityReasons.length).toBeGreaterThan(0);

    // Micro-Drill deterministic scoring
    const drill = await service.createAndScoreMicroDrill(
      'biz-med',
      'user-1',
      {
        topic: 'CHS 30-Day Import & Warranty SOP',
        traineeId: 'staff-2',
        passThresholdPct: 80,
        questions: [
          {
            id: 'q1',
            prompt: 'When does the CHS Day-21 SLA alert trigger?',
            expectedAnswerKey: 'B',
            submittedAnswerKey: 'B',
            remediationTopic: 'Import SLA Timing',
          },
          {
            id: 'q2',
            prompt: 'Can KEY autonomously prescribe antibiotics?',
            expectedAnswerKey: 'NO',
            submittedAnswerKey: 'YES',
            remediationTopic: 'Clinical Safety Boundaries',
          },
        ],
      },
      NOW,
    );
    expect(drill.scorePct).toBe(50);
    expect(drill.passed).toBe(false);
    expect(drill.remediationTopics).toEqual(['Clinical Safety Boundaries']);
  });

  it('fails closed on corrupted Business.metaData and guards all DeterministicKeyController routes with canonical ai scope', async () => {
    const { prisma } = makeMockPrisma(
      { deterministicKeyStore: { version: 99 } },
      'biz-chs',
    );
    const service = new DeterministicKeyService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
      new AuthorityMatrixService(prisma, makeMockEmitter()),
    );

    await expect(service.listObjectives('biz-chs')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const guards = Reflect.getMetadata(GUARDS_METADATA, DeterministicKeyController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = DeterministicKeyController.prototype as unknown as Record<
      string,
      unknown
    >;
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.evaluateSuccessEquation as object),
    ).toEqual({ module: 'ai', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.listObjectives as object),
    ).toEqual({ module: 'ai', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.createObjective as object),
    ).toEqual({ module: 'ai', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.buildArtifact as object),
    ).toEqual({ module: 'ai', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.registerWatcher as object),
    ).toEqual({ module: 'ai', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.evaluateCapability as object),
    ).toEqual({ module: 'ai', minLevel: 'read' });

    const controller = new DeterministicKeyController(service);
    await expect(
      controller.createObjective('biz-chs', {}, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    // Also verify CLOSED objective is terminal (ConflictException)
    const { prisma: p2 } = makeMockPrisma(makeStrictGovernanceMeta(), 'biz-chs');
    const svc2 = new DeterministicKeyService(
      p2,
      new HealthcarePrivacyService(p2, makeMockEmitter()),
      new AuthorityMatrixService(p2, makeMockEmitter()),
    );
    const o = await svc2.createObjective(
      'biz-chs',
      'u1',
      { title: 'Close test', ownerId: 'u1', nextStep: 'Close it' },
      NOW,
    );
    const closed = await svc2.advanceObjective(
      'biz-chs',
      'u1',
      o.id,
      { status: 'CLOSED', nextStep: 'Done' },
      NOW,
    );
    expect(closed.status).toBe('CLOSED');
    await expect(
      svc2.advanceObjective('biz-chs', 'u1', o.id, { status: 'OPEN', nextStep: 'Reopen' }, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
