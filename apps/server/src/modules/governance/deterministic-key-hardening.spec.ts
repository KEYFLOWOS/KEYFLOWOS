import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { DeterministicKeyService } from './deterministic-key.service';
import { DeterministicKeyController } from './deterministic-key.controller';

function makeMockEmitter() {
  return { emit: vi.fn() } as never;
}

function makeMockPrisma(initialMeta: unknown = {}, businessId = 'biz-med') {
  const state = { metaData: initialMeta };
  const tx = {
    $queryRaw: vi.fn(async () => [{ id: businessId }]),
    business: {
      findFirst: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        return { id: businessId, metaData: state.metaData };
      }),
    },
    approvalRequest: { findMany: vi.fn(async () => []) },
  };
  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      findFirst: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
    },
    approvalRequest: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { prisma: { client } as never, state };
}

function makeGovernanceMeta(opts: { killSwitch?: boolean; authorityEnabled?: boolean } = {}) {
  return {
    healthcarePrivacy: {
      version: 1,
      privacyTier: 'HEALTHCARE_STRICT',
      stripPhiFromExecutiveAggregates: true,
      blockAutonomousClinicalDiagnosis: true,
      blockAutonomousPrescribing: true,
      requireConsentForReferral: true,
      killSwitch: {
        active: Boolean(opts.killSwitch),
        activatedAt: opts.killSwitch ? '2026-11-30T00:00:00.000Z' : null,
        activatedBy: opts.killSwitch ? 'cmo-1' : null,
        reason: opts.killSwitch ? 'Emergency hold' : null,
        haltedFlows: opts.killSwitch ? ['clinical_ai'] : [],
      },
      consents: [],
    },
    authorityMatrix: {
      version: 1,
      enabled: opts.authorityEnabled ?? true,
      currency: 'TTD',
      defaultSingleSignerLimit: 5000,
      spendTiers: [
        { id: 'tier-ops', label: 'Routine Ops', minAmount: 0, maxAmount: 5000, requiredApprovals: 1 },
        { id: 'tier-mid', label: 'Mid Spend', minAmount: 5000.01, maxAmount: 25000, requiredApprovals: 2 },
      ],
      antiSplitting: {
        enabled: true,
        windowDays: 7,
        maxCumulativeAmount: 10000,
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
    },
  };
}

describe('S3-E9 DeterministicKeyService R1 Security & Correctness Hardening', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('enforces kill-switch and payload clinical safety even when promptText is omitted, and allows in-cap EXECUTE_WITH_APPROVAL while failing closed when Authority Matrix is disabled', async () => {
    // 1. Active kill-switch with NO promptText -> MUST refuse!
    const { prisma: ksPrisma } = makeMockPrisma(makeGovernanceMeta({ killSwitch: true }), 'biz-med');
    const ksService = new DeterministicKeyService(
      ksPrisma,
      new HealthcarePrivacyService(ksPrisma, makeMockEmitter()),
      new AuthorityMatrixService(ksPrisma, makeMockEmitter()),
    );
    const ksRes = await ksService.evaluateCapabilityAction('biz-med', {
      requestedTier: 'DRAFT',
      actionType: 'commerce.draft_quote',
      actorId: 'u1',
      actorRole: 'STAFF',
      epistemicStatus: 'VERIFIED',
    });
    expect(ksRes.allowed).toBe(false);
    expect(ksRes.clinicalRefusalCode).toBe('KILL_SWITCH_ACTIVE');

    // 2. Clinical prescribing smuggled inside payload with NO promptText -> MUST refuse!
    const { prisma } = makeMockPrisma(makeGovernanceMeta({ killSwitch: false }), 'biz-med');
    const service = new DeterministicKeyService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
      new AuthorityMatrixService(prisma, makeMockEmitter()),
    );
    const smuggled = await service.evaluateCapabilityAction('biz-med', {
      requestedTier: 'DRAFT',
      actionType: 'ops.note',
      actorId: 'u1',
      actorRole: 'STAFF',
      epistemicStatus: 'VERIFIED',
      payload: { note: 'Prescribe amoxicillin 500mg for patient' },
    });
    expect(smuggled.allowed).toBe(false);
    expect(smuggled.clinicalRefusalCode).toBeTruthy();

    // 3. Routine in-cap ($500 <= $5,000) EXECUTE_WITH_APPROVAL -> allowed: true (fixes steps: [] dead code!)
    const inCap = await service.evaluateCapabilityAction('biz-med', {
      requestedTier: 'EXECUTE_WITH_APPROVAL',
      actionType: 'commerce.create_po',
      actorId: 'u1',
      actorRole: 'ADMIN',
      epistemicStatus: 'VERIFIED',
      rollbackPlan: 'Cancel PO before dispatch',
      payload: { amount: 500, currency: 'TTD' },
    });
    expect(inCap.allowed).toBe(true);

    // 4. Non-plain payload rejected with BadRequestException
    await expect(
      service.evaluateCapabilityAction('biz-med', {
        requestedTier: 'EXECUTE_WITH_APPROVAL',
        actionType: 'commerce.create_po',
        actorId: 'u1',
        actorRole: 'ADMIN',
        epistemicStatus: 'VERIFIED',
        rollbackPlan: 'Cancel PO',
        payload: ['not-a-plain-object'] as unknown as Record<string, unknown>,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 5. Authority Matrix disabled -> EXECUTE_WITH_APPROVAL fails closed!
    const { prisma: offPrisma } = makeMockPrisma(
      makeGovernanceMeta({ authorityEnabled: false }),
      'biz-med',
    );
    const offService = new DeterministicKeyService(
      offPrisma,
      new HealthcarePrivacyService(offPrisma, makeMockEmitter()),
      new AuthorityMatrixService(offPrisma, makeMockEmitter()),
    );
    const offRes = await offService.evaluateCapabilityAction('biz-med', {
      requestedTier: 'EXECUTE_WITH_APPROVAL',
      actionType: 'commerce.create_po',
      actorId: 'u1',
      actorRole: 'ADMIN',
      epistemicStatus: 'VERIFIED',
      rollbackPlan: 'Cancel PO',
      payload: { amount: 500 },
    });
    expect(offRes.allowed).toBe(false);
    expect(offRes.requiresHumanApproval).toBe(true);
  });

  it('enforces exact 10000 weightBps, BOOL_TRUE threshold===true, fail-closed floor scoring, SoD on Objective execution, unified PHI scrubbing, and CSV formula escaping', async () => {
    const { prisma } = makeMockPrisma(makeGovernanceMeta(), 'biz-med');
    const service = new DeterministicKeyService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
      new AuthorityMatrixService(prisma, makeMockEmitter()),
    );

    // Partial weightBps (< 10000) rejected
    await expect(
      service.evaluateSuccessEquation(
        'biz-med',
        {
          outcomeName: 'Partial Weight Reject',
          minPassScorePct: 80,
          variables: [
            {
              key: 'v1',
              label: 'Only 5%',
              sourceRef: 'src.1',
              ownerId: 'u1',
              comparator: 'BOOL_TRUE',
              threshold: true,
              observedValue: true,
              observedAt: '2026-11-30T11:00:00.000Z',
              stalenessWindowHours: 24,
              weightBps: 500,
              critical: true,
            },
          ],
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // BOOL_TRUE with threshold=false rejected
    await expect(
      service.evaluateSuccessEquation(
        'biz-med',
        {
          outcomeName: 'Bad Bool Threshold',
          minPassScorePct: 80,
          variables: [
            {
              key: 'v1',
              label: 'Invalid threshold',
              sourceRef: 'src.1',
              ownerId: 'u1',
              comparator: 'BOOL_TRUE',
              threshold: false,
              observedValue: true,
              observedAt: '2026-11-30T11:00:00.000Z',
              stalenessWindowHours: 24,
              weightBps: 10000,
              critical: true,
            },
          ],
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Objective Segregation of Duties: creator/owner cannot self-approve EXECUTED!
    const obj = await service.createObjective(
      'biz-med',
      'creator-1',
      { title: 'Approve Order 8685551234', ownerId: 'owner-1', nextStep: 'Verify' },
      NOW,
    );
    expect(obj.title).not.toContain('8685551234');

    await service.advanceObjective(
      'biz-med',
      'creator-1',
      obj.id,
      {
        status: 'VERIFIED',
        nextStep: 'Submit',
        newFacts: [
          {
            statement: 'PO confirmed',
            epistemicTag: 'VERIFIED',
            provenanceRef: 'po:1',
            verifiedAt: '2026-11-30T11:00:00.000Z',
          },
        ],
      },
      NOW,
    );
    await service.advanceObjective(
      'biz-med',
      'creator-1',
      obj.id,
      { status: 'AWAITING_APPROVAL', nextStep: 'Await founder' },
      NOW,
    );
    // Self-approval by creator-1 -> ForbiddenException!
    await expect(
      service.advanceObjective(
        'biz-med',
        'creator-1',
        obj.id,
        { status: 'EXECUTED', nextStep: 'Execute', approvedBy: 'creator-1' },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Distinct approver succeeds
    const executed = await service.advanceObjective(
      'biz-med',
      'founder-2',
      obj.id,
      { status: 'EXECUTED', nextStep: 'Executed', approvedBy: 'founder-2' },
      NOW,
    );
    expect(executed.approvedBy).toBe('founder-2');

    // Artifact CSV formula escaping (leading whitespace + newline formula) + unformatted 10-digit phone scrub on title + exact SHA-256
    const csvArt = await service.buildDeliverableArtifact(
      'biz-med',
      'u1',
      {
        artifactType: 'CAMPAIGN_BRIEF',
        format: 'CSV',
        title: 'Call 8685551234 Brief',
        sections: [{ heading: 'Formula', body: ' =CMD("calc")\n+HYPERLINK("x")' }],
      },
      NOW,
    );
    expect(csvArt.title).not.toContain('8685551234');
    expect(csvArt.content).not.toContain('8685551234');
    expect(csvArt.content).toContain("'=CMD");
    expect(csvArt.content).toContain("'+HYPERLINK");
    expect(csvArt.sha256Hex).toBe(
      createHash('sha256').update(csvArt.content, 'utf8').digest('hex'),
    );

    // Micro-drill floor scoring (2/3 = 66%, NOT 67%!)
    const drill = await service.createAndScoreMicroDrill(
      'biz-med',
      'u1',
      {
        topic: 'Drill for Patient: John Doe 8685551234',
        traineeId: 'staff-1',
        passThresholdPct: 67,
        questions: [
          { id: 'q1', prompt: 'Q1?', expectedAnswerKey: 'A', submittedAnswerKey: 'A', remediationTopic: 'T1' },
          { id: 'q2', prompt: 'Q2?', expectedAnswerKey: 'B', submittedAnswerKey: 'B', remediationTopic: 'T2' },
          { id: 'q3', prompt: 'Q3?', expectedAnswerKey: 'C', submittedAnswerKey: 'X', remediationTopic: 'T3' },
        ],
      },
      NOW,
    );
    expect(drill.scorePct).toBe(66);
    expect(drill.passed).toBe(false);
    expect(drill.topic).not.toContain('8685551234');

    // Controller remaining scope assertions
    const proto = DeterministicKeyController.prototype as unknown as Record<string, unknown>;
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.advanceObjective as object),
    ).toEqual({ module: 'ai', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.createAndScoreMicroDrill as object),
    ).toEqual({ module: 'ai', minLevel: 'write' });

    // Corrupted microDrill scorePct in DB fails closed
    const { prisma: badDrill } = makeMockPrisma(
      {
        ...makeGovernanceMeta(),
        deterministicKeyStore: {
          version: 1,
          objectives: [],
          artifacts: [],
          watchers: [],
          microDrills: [
            {
              id: 'drl_1',
              businessId: 'biz-med',
              topic: 'Tampered',
              traineeId: 't1',
              totalQuestions: 3,
              correctCount: 1,
              scorePct: 100, // tampered!
              passThresholdPct: 80,
              passed: true,
              remediationTopics: [],
              scoredAt: '2026-11-30T10:00:00.000Z',
              scoredBy: 'u1',
            },
          ],
        },
      },
      'biz-med',
    );
    const badSvc = new DeterministicKeyService(
      badDrill,
      new HealthcarePrivacyService(badDrill, makeMockEmitter()),
      new AuthorityMatrixService(badDrill, makeMockEmitter()),
    );
    await expect(badSvc.listObjectives('biz-med')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    // Real AuthMiddleware principal { id: 'u1', role: 'USER' } succeeds cleanly via controller (cannot forge actorRole)
    const controller = new DeterministicKeyController(service);
    const ctrlRes = await controller.evaluateCapability(
      'biz-med',
      {
        requestedTier: 'DRAFT',
        actionType: 'ops.summary',
        actorRole: 'OWNER', // forged body role ignored
        epistemicStatus: 'VERIFIED',
      },
      { user: { id: 'u1', role: 'USER' } } as never,
    );
    expect(ctrlRes.success).toBe(true);
    expect(ctrlRes.data.allowed).toBe(true);

    // Padded (>500 char) clinical payload still caught (no silent truncation!), and over-deep (>8) payload fails closed
    const paddedClinical = await service.evaluateCapabilityAction('biz-med', {
      requestedTier: 'DRAFT',
      actionType: 'ops.note',
      actorId: 'u1',
      actorRole: 'STAFF',
      epistemicStatus: 'VERIFIED',
      payload: { note: `${'x'.repeat(600)} prescribe amoxicillin 500mg` },
    });
    expect(paddedClinical.allowed).toBe(false);
    expect(paddedClinical.clinicalRefusalCode).toBeTruthy();

    let deepObj: Record<string, unknown> = { leaf: 'ok' };
    for (let i = 0; i < 10; i += 1) deepObj = { nested: deepObj };
    await expect(
      service.evaluateCapabilityAction('biz-med', {
        requestedTier: 'DRAFT',
        actionType: 'ops.note',
        actorId: 'u1',
        actorRole: 'STAFF',
        epistemicStatus: 'VERIFIED',
        payload: deepObj,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // PROPOSE_WITH_ROLLBACK when Authority Matrix is disabled signals requiresHumanApproval=true consistently
    const { prisma: disabledPrisma } = makeMockPrisma(
      makeGovernanceMeta({ authorityEnabled: false }),
      'biz-med',
    );
    const disabledSvc = new DeterministicKeyService(
      disabledPrisma,
      new HealthcarePrivacyService(disabledPrisma, makeMockEmitter()),
      new AuthorityMatrixService(disabledPrisma, makeMockEmitter()),
    );
    const propRes = await disabledSvc.evaluateCapabilityAction('biz-med', {
      requestedTier: 'PROPOSE_WITH_ROLLBACK',
      actionType: 'commerce.create_po',
      actorId: 'u1',
      actorRole: 'ADMIN',
      epistemicStatus: 'VERIFIED',
      rollbackPlan: 'Cancel draft PO',
      payload: { amount: 500 },
    });
    expect(propRes.allowed).toBe(true);
    expect(propRes.requiresHumanApproval).toBe(true);
    expect(propRes.epistemicTag).toBe('NEEDS_YOUR_DECISION');
  });
});
