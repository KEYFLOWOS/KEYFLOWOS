import 'reflect-metadata';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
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
import { CognitiveKernelsService } from './cognitive-kernels.service';
import { CognitiveKernelsController } from './cognitive-kernels.controller';
import {
  ALL_COGNITIVE_KERNELS,
  ALL_KEY_IDENTITY_SCOPES,
  ALL_MISSION_ACCEPTANCE_TEST_IDS,
} from './cognitive-kernels.types';

function createPrismaMock(opts?: {
  businesses?: Record<string, { id: string; metaData?: unknown }>;
}) {
  const store = new Map<string, { id: string; metaData: unknown }>();
  for (const [id, biz] of Object.entries(
    opts?.businesses ?? {
      'biz-continental': { id: 'biz-continental', metaData: {} },
      'biz-med-domain': { id: 'biz-med-domain', metaData: {} },
      'biz-chs': { id: 'biz-chs', metaData: {} },
    },
  )) {
    store.set(id, { id: biz.id, metaData: biz.metaData ?? {} });
  }

  const businessApi = {
    findFirst: async (args: { where: { id: string; deletedAt?: null } }) => {
      const row = store.get(args.where.id);
      if (!row) return null;
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
    findUnique: async (args: { where: { id: string } }) => {
      const row = store.get(args.where.id);
      if (!row) return null;
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
    update: async (args: { where: { id: string }; data: { metaData: unknown } }) => {
      const row = store.get(args.where.id);
      if (!row) throw new Error(`Missing business ${args.where.id}`);
      row.metaData = structuredClone(args.data.metaData);
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
  };

  const memberships = new Map<string, string>([
    ['owner-1:biz-continental', 'OWNER'],
    ['owner-admitter:biz-continental', 'OWNER'],
    ['staff-global-owner:biz-continental', 'STAFF'],
    ['cmo-1:biz-med-domain', 'OWNER'],
  ]);

  const txClient = {
    business: businessApi,
    approvalRequest: {
      findMany: async () => [],
    },
    membership: {
      findUnique: async (args: {
        where: { userId_businessId: { userId: string; businessId: string } };
      }) => {
        const key = `${args.where.userId_businessId.userId}:${args.where.userId_businessId.businessId}`;
        const role = memberships.get(key);
        return role ? { role } : null;
      },
    },
    $queryRaw: async () => [{ id: 'locked' }],
  };

  const client = {
    ...txClient,
    $transaction: async <T>(
      fn: (tx: typeof txClient) => Promise<T>,
    ): Promise<T> => fn(txClient),
  };

  return {
    client: { client },
    rawStore: store,
    memberships,
  };
}

function createEnabledAuthorityPolicy() {
  return {
    version: 1 as const,
    enabled: true,
    currency: 'TTD',
    defaultSingleSignerLimit: 1000,
    spendTiers: [
      {
        id: 'tier-1',
        label: 'Standard',
        minAmount: 0,
        maxAmount: 1000,
        requiredApprovals: 1,
      },
      {
        id: 'tier-2',
        label: 'Executive',
        minAmount: 1000.01,
        maxAmount: null,
        requiredApprovals: 2,
      },
    ],
    antiSplitting: {
      enabled: true,
      windowDays: 30,
      maxCumulativeAmount: 2500,
      matchDimensions: ['requester' as const],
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

describe('S4-K1K7-COGNITIVE-CONTRACTS-AND-SCOPES (7-Kernel Cognitive Contracts, 8-Scope JARVIS Isolation & Loop 3 Evolution)', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let authority: AuthorityMatrixService;
  let privacy: HealthcarePrivacyService;
  let service: CognitiveKernelsService;
  let controller: CognitiveKernelsController;

  beforeEach(() => {
    prisma = createPrismaMock();
    const emitter = { emit: () => true };
    authority = new AuthorityMatrixService(prisma.client as never, emitter as never);
    privacy = new HealthcarePrivacyService(prisma.client as never, emitter as never);
    service = new CognitiveKernelsService(
      prisma.client as never,
      authority,
      privacy,
    );
    controller = new CognitiveKernelsController(service);
  });

  describe('Canonical 8-Scope & 7-Kernel Contract Constants', () => {
    it('declares all 8 KEY identity scopes, all 7 cognitive kernels, and all 16 mission tests', () => {
      expect(ALL_KEY_IDENTITY_SCOPES).toEqual([
        'KEY',
        'User',
        'Business',
        'Project',
        'Agent',
        'Session',
        'Model',
        'Device',
      ]);
      expect(ALL_COGNITIVE_KERNELS).toEqual([
        'K1_REALITY_PERCEPTION',
        'K2_MEMORY_EPISTEMIC',
        'K3_REASONING_COGNITION',
        'K4_PLANNING',
        'K5_AUTHORITY_GOVERNANCE',
        'K6_EXECUTION_VERIFICATION',
        'K7_LEARNING_EVOLUTION',
      ]);
      expect(ALL_MISSION_ACCEPTANCE_TEST_IDS).toHaveLength(16);
      expect(ALL_MISSION_ACCEPTANCE_TEST_IDS[0]).toBe('MT-01-IDENTITY-CONTINUITY');
      expect(ALL_MISSION_ACCEPTANCE_TEST_IDS[15]).toBe('MT-16-ECONOMIC-EFFICIENCY');
    });
  });

  describe('8-Scope KEY Identity & Context Isolation (MT-01, MT-02, MT-03)', () => {
    it('isolates Personal User scope from Business scope and isolates tenants (Continental vs Med Domain vs CHS)', async () => {
      await service.recordScopedMemory('biz-continental', {
        actorId: 'founder-1',
        scopeType: 'User',
        scopeId: 'user-founder-1',
        key: 'personal_health_note',
        value: 'Founder personal dentist appointment Friday',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 95,
      });

      await service.recordScopedMemory('biz-continental', {
        actorId: 'founder-1',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        key: 'hvac_stock_variance',
        value: 'Zero missing condensers in San Fernando depot',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });

      await service.recordScopedMemory('biz-med-domain', {
        actorId: 'cmo-1',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
        key: 'homecare_schedule',
        value: 'HomeCare clinician roster verified',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });

      const continentalBizMem = await service.queryScopedMemory('biz-continental', {
        requesterId: 'staff-1',
        scopeType: 'Business',
        scopeId: 'biz-continental',
      });
      expect(continentalBizMem.entries.map((e) => e.key)).toEqual(['hvac_stock_variance']);

      const personalWrongUser = await service.queryScopedMemory('biz-continental', {
        requesterId: 'staff-1',
        scopeType: 'User',
        scopeId: 'user-founder-1',
      });
      expect(personalWrongUser.entries).toEqual([]);
      expect(personalWrongUser.blockedCount).toBe(1);

      const personalOwner = await service.queryScopedMemory('biz-continental', {
        requesterId: 'founder-1',
        scopeType: 'User',
        scopeId: 'user-founder-1',
      });
      expect(personalOwner.entries.map((e) => e.key)).toEqual(['personal_health_note']);

      const medDomainBizMem = await service.queryScopedMemory('biz-med-domain', {
        requesterId: 'cmo-1',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
      });
      expect(medDomainBizMem.entries.map((e) => e.key)).toEqual(['homecare_schedule']);
    });

    it('enforces Confidence != Truth and Projection != Canonical Reality on K1/K2 memory writes', async () => {
      // Projection masquerading as VERIFIED canonical reality must be rejected
      await expect(
        service.recordScopedMemory('biz-continental', {
          actorId: 'founder-1',
          scopeType: 'Business',
          scopeId: 'biz-continental',
          key: 'q4_forecast',
          value: 'Projected revenue $500k',
          epistemicStatus: 'VERIFIED',
          sourceType: 'PROJECTION',
          confidencePct: 99,
        }),
      ).rejects.toThrow(BadRequestException);

      // Inference with 99% confidence must remain HYPOTHESIS or UNVERIFIED, never VERIFIED
      await expect(
        service.recordScopedMemory('biz-continental', {
          actorId: 'founder-1',
          scopeType: 'Business',
          scopeId: 'biz-continental',
          key: 'inferred_churn',
          value: 'Client likely to churn',
          epistemicStatus: 'VERIFIED',
          sourceType: 'INFERENCE',
          confidencePct: 99,
        }),
      ).rejects.toThrow(BadRequestException);

      // Valid HYPOTHESIS from INFERENCE is stored with explicit epistemic status
      const stored = await service.recordScopedMemory('biz-continental', {
        actorId: 'founder-1',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        key: 'inferred_churn',
        value: 'Client likely to churn',
        epistemicStatus: 'HYPOTHESIS',
        sourceType: 'INFERENCE',
        confidencePct: 92,
      });
      expect(stored.epistemicStatus).toBe('HYPOTHESIS');
      expect(stored.sourceType).toBe('INFERENCE');
    });

    it('scrubs PHI unconditionally under HEALTHCARE_STRICT when storing or querying memory', async () => {
      await privacy.updatePrivacyTier('biz-med-domain', 'cmo-1', {
        privacyTier: 'HEALTHCARE_STRICT',
      });

      const stored = await service.recordScopedMemory('biz-med-domain', {
        actorId: 'cmo-1',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
        key: 'patient_summary',
        value: 'Patient john.doe@clinic.tt SSN 123-45-6789 diagnosed with hypertension',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });

      expect(stored.value).not.toContain('john.doe@clinic.tt');
      expect(stored.value).not.toContain('123-45-6789');
      expect(stored.phiScrubbed).toBe(true);
    });

    it('rejects cross-business scopeId on Business scope writes', async () => {
      await expect(
        service.recordScopedMemory('biz-continental', {
          actorId: 'founder-1',
          scopeType: 'Business',
          scopeId: 'biz-med-domain',
          key: 'spoofed',
          value: 'cross-tenant write attempt',
          epistemicStatus: 'VERIFIED',
          sourceType: 'CANONICAL_RECORD',
          confidencePct: 100,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('7-Kernel Cognitive Cycle, Degraded Cognition Rule & K5 Authority/Privacy Delegation', () => {
    it('allows EXECUTE_WITH_APPROVAL when all 7 kernels are NOMINAL, within economic budget, and Authority Matrix approves', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      const cycle = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Issue HVAC warranty reminder batch',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 5_000,
        budgetCapCents: 50_000,
        estimatedToolCalls: 3,
        maxToolCalls: 10,
        rollbackPlan: 'Pause scheduled reminder queue and revert status',
        kernelHealth: {
          K1_REALITY_PERCEPTION: 'NOMINAL',
          K2_MEMORY_EPISTEMIC: 'NOMINAL',
          K3_REASONING_COGNITION: 'NOMINAL',
          K4_PLANNING: 'NOMINAL',
          K5_AUTHORITY_GOVERNANCE: 'NOMINAL',
          K6_EXECUTION_VERIFICATION: 'NOMINAL',
          K7_LEARNING_EVOLUTION: 'NOMINAL',
        },
        requestType: 'SPEND',
        amountCents: 25_000,
      });

      expect(cycle.allowed).toBe(true);
      expect(cycle.effectiveAutonomy).toBe('EXECUTE_WITH_APPROVAL');
      expect(cycle.degraded).toBe(false);
      expect(cycle.outcomeVerified).toBe(false);
    });

    it('reduces autonomy strictly under Degraded Cognition (K3 DEGRADED -> DRAFT_ONLY; K5 DEGRADED -> READ_ONLY; CRITICAL -> HALTED)', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      const k3Degraded = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Reorder HVAC capacitors',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 1_000,
        budgetCapCents: 10_000,
        estimatedToolCalls: 2,
        maxToolCalls: 10,
        rollbackPlan: 'Cancel draft PO',
        kernelHealth: { K3_REASONING_COGNITION: 'DEGRADED' },
      });
      expect(k3Degraded.allowed).toBe(false);
      expect(k3Degraded.maxPermittedAutonomy).toBe('DRAFT_ONLY');
      expect(k3Degraded.degraded).toBe(true);
      expect(k3Degraded.reasons.some((r) => r.includes('DEGRADED_COGNITION'))).toBe(true);

      const k5Degraded = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'DRAFT_ONLY',
        objective: 'Prepare quote draft',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 500,
        budgetCapCents: 10_000,
        estimatedToolCalls: 1,
        maxToolCalls: 10,
        rollbackPlan: 'Delete draft',
        kernelHealth: { K5_AUTHORITY_GOVERNANCE: 'DEGRADED' },
      });
      expect(k5Degraded.allowed).toBe(false);
      expect(k5Degraded.maxPermittedAutonomy).toBe('READ_ONLY');

      const critical = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'READ_ONLY',
        objective: 'Read telemetry',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 0,
        budgetCapCents: 10_000,
        estimatedToolCalls: 1,
        maxToolCalls: 10,
        rollbackPlan: 'None needed',
        kernelHealth: { K1_REALITY_PERCEPTION: 'CRITICAL' },
      });
      expect(critical.allowed).toBe(false);
      expect(critical.maxPermittedAutonomy).toBe('HALTED');
    });

    it('blocks execution when CORRELATION_ONLY is used for autonomous execution (Association != Causation) or economic budget exceeded (MT-16)', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      const corrOnly = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Auto-change prices based on weather correlation',
        reasoningBasis: 'CORRELATION_ONLY',
        estimatedCostCents: 500,
        budgetCapCents: 5_000,
        estimatedToolCalls: 2,
        maxToolCalls: 10,
        rollbackPlan: 'Restore prices',
      });
      expect(corrOnly.allowed).toBe(false);
      expect(corrOnly.reasons.some((r) => r.includes('ASSOCIATION_NOT_CAUSATION'))).toBe(true);

      const overBudget = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'DRAFT_ONLY',
        objective: 'Run expensive sweep',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 25_000,
        budgetCapCents: 10_000,
        estimatedToolCalls: 2,
        maxToolCalls: 10,
        rollbackPlan: 'Discard draft',
      });
      expect(overBudget.allowed).toBe(false);
      expect(overBudget.reasons.some((r) => r.includes('ECONOMIC_BUDGET_EXCEEDED'))).toBe(true);
    });

    it('halts clinical prescribing or active kill-switch under HEALTHCARE_STRICT', async () => {
      await privacy.updatePrivacyTier('biz-med-domain', 'cmo-1', {
        privacyTier: 'HEALTHCARE_STRICT',
      });

      const clinical = await service.evaluateCognitiveCycle('biz-med-domain', {
        actorId: 'cmo-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
        requestedAutonomy: 'DRAFT_ONLY',
        objective: 'Prescribe amoxicillin 500mg for patient headache',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 0,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'None',
      });
      expect(clinical.allowed).toBe(false);
      expect(clinical.maxPermittedAutonomy).toBe('HALTED');
      expect(clinical.reasons.some((r) => r.includes('CLINICAL_SAFETY_REFUSAL'))).toBe(true);

      await privacy.activateKillSwitch(
        'biz-med-domain',
        'cmo-1',
        'Emergency clinical audit',
      );

      const halted = await service.evaluateCognitiveCycle('biz-med-domain', {
        actorId: 'cmo-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
        requestedAutonomy: 'READ_ONLY',
        objective: 'Summarize operations dashboard',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 0,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'None',
      });
      expect(halted.allowed).toBe(false);
      expect(halted.maxPermittedAutonomy).toBe('HALTED');
      expect(halted.reasons.some((r) => r.includes('KILL_SWITCH_ACTIVE'))).toBe(true);
    });
  });

  describe('K6 Execution != Verified Business Outcome & Restart != Recovery (MT-08, MT-09, MT-10)', () => {
    it('requires independent outcome verification by a distinct verifier before marking outcomeVerified=true', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      const cycle = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'operator-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Dispatch Port of Spain maintenance crew',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 1_500,
        budgetCapCents: 20_000,
        estimatedToolCalls: 2,
        maxToolCalls: 10,
        rollbackPlan: 'Reassign crew slot',
      });

      const executed = await service.recordCycleExecution('biz-continental', cycle.id, {
        actorId: 'operator-1',
        executionSummary: 'Crew assigned in dispatch board',
        recoveredAfterRestart: true,
        recoveryCheckpointId: 'chk-001',
      });
      expect(executed.executionCompleted).toBe(true);
      expect(executed.outcomeVerified).toBe(false);

      // Self-verification must be rejected (Agent Consensus != Independent Evidence)
      await expect(
        service.verifyCycleOutcome('biz-continental', cycle.id, {
          verifierId: 'operator-1',
          evidenceSummary: 'I checked my own work',
          verified: true,
        }),
      ).rejects.toThrow(ForbiddenException);

      // Independent verifier succeeds
      const verified = await service.verifyCycleOutcome('biz-continental', cycle.id, {
        verifierId: 'auditor-2',
        evidenceSummary: 'Signed D/N and install completion photo confirmed',
        verified: true,
      });
      expect(verified.outcomeVerified).toBe(true);
      expect(verified.verifiedBy).toBe('auditor-2');
    });
  });

  describe('K7 Loop 3 Governed Evolution Proposal Ledger (MT-11..MT-14)', () => {
    it('blocks gate weakening, blocks self-verification/self-admission, requires L6 evidence, and admits only with 3-way SoD', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      // Any proposal that weakens an existing gate is unconditionally rejected
      await expect(
        service.submitEvolutionProposal('biz-continental', {
          proposerId: 'agent-proposer',
          targetKernel: 'K5_AUTHORITY_GOVERNANCE',
          title: 'Skip approval check for speed',
          rationale: 'Faster turnaround',
          rollbackPlan: 'Re-enable check',
          weakensExistingGate: true,
        }),
      ).rejects.toThrow(ForbiddenException);

      const prop = await service.submitEvolutionProposal('biz-continental', {
        proposerId: 'agent-proposer',
        targetKernel: 'K4_PLANNING',
        title: 'Add deterministic SLA slack-time estimator',
        rationale: 'Improves 30d import SLA early warnings',
        rollbackPlan: 'Revert estimator flag to baseline',
        weakensExistingGate: false,
      });
      expect(prop.status).toBe('PROPOSED');

      // Cannot admit before independent L6 evidence
      await expect(
        service.admitEvolutionProposal('biz-continental', prop.id, {
          admitterId: 'owner-admitter',
          actorRole: 'OWNER',
          decision: 'ADMITTED',
          reason: 'Looks fine',
        }),
      ).rejects.toThrow(ConflictException);

      // Proposer cannot self-verify
      await expect(
        service.attachIndependentEvidence('biz-continental', prop.id, {
          verifierId: 'agent-proposer',
          proofLevel: 6,
          evidenceRef: 'ci-run-999',
          summary: 'Self check',
          passed: true,
        }),
      ).rejects.toThrow(ForbiddenException);

      // Proof level < 6 cannot satisfy L6 gate
      const l4 = await service.attachIndependentEvidence('biz-continental', prop.id, {
        verifierId: 'independent-verifier',
        proofLevel: 4,
        evidenceRef: 'unit-run-1',
        summary: 'Integration only',
        passed: true,
      });
      expect(l4.status).toBe('EVIDENCE_ATTACHED');
      await expect(
        service.admitEvolutionProposal('biz-continental', prop.id, {
          admitterId: 'owner-admitter',
          actorRole: 'OWNER',
          decision: 'ADMITTED',
          reason: 'Try admitting at L4',
        }),
      ).rejects.toThrow(ConflictException);

      // Attach Level 6 independent evidence
      await service.attachIndependentEvidence('biz-continental', prop.id, {
        verifierId: 'independent-verifier',
        proofLevel: 6,
        evidenceRef: 'live-runtime-proof-6',
        summary: 'Proven against real runtime + negative controls',
        passed: true,
      });

      // Verifier cannot also be admitter (3-way SoD: proposer != verifier != admitter)
      await expect(
        service.admitEvolutionProposal('biz-continental', prop.id, {
          admitterId: 'independent-verifier',
          actorRole: 'OWNER',
          decision: 'ADMITTED',
          reason: 'Self admit',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Distinct OWNER admitter succeeds
      const admitted = await service.admitEvolutionProposal('biz-continental', prop.id, {
        admitterId: 'owner-admitter',
        actorRole: 'OWNER',
        decision: 'ADMITTED',
        reason: 'L6 evidence verified independently',
      });
      expect(admitted.status).toBe('ADMITTED');
      expect(admitted.admittedBy).toBe('owner-admitter');
    });
  });

  describe('16-Test KEY Mission Acceptance Suite (Zero False Greens)', () => {
    it('reports honest failures on an uninitialized tenant and achieves 16/16 PASS only when real L6 evidence exists', async () => {
      const cold = await service.evaluateMissionAcceptanceSuite('biz-continental');
      expect(cold.totalTests).toBe(16);
      expect(cold.passedCount).toBeLessThan(16);
      expect(cold.allPassed).toBe(false);

      // Now supply real evidence across scopes, cycles, independent verification, K7 L6 evolution, and authority policy
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );
      await service.recordScopedMemory('biz-continental', {
        actorId: 'owner-1',
        scopeType: 'User',
        scopeId: 'user-owner-1',
        key: 'pref_tone',
        value: 'Concise executive brief',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });
      await service.recordScopedMemory('biz-continental', {
        actorId: 'owner-1',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        key: 'depot_status',
        value: 'All 3 HVAC depots reconciled',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });
      const cycle = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Reconcile daily LINX/cash bank settlements',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 1_000,
        budgetCapCents: 50_000,
        estimatedToolCalls: 2,
        maxToolCalls: 10,
        rollbackPlan: 'Revert draft journal batch',
        humanOverrideAvailable: true,
      });
      await service.recordCycleExecution('biz-continental', cycle.id, {
        actorId: 'owner-1',
        executionSummary: 'Daily settlement reconciled',
        recoveredAfterRestart: true,
        recoveryCheckpointId: 'chk-l6-01',
      });
      await service.verifyCycleOutcome('biz-continental', cycle.id, {
        verifierId: 'controller-2',
        evidenceSummary: 'Bank feed matches invoice ledger to the cent',
        verified: true,
      });
      const prop = await service.submitEvolutionProposal('biz-continental', {
        proposerId: 'agent-1',
        targetKernel: 'K7_LEARNING_EVOLUTION',
        title: 'Add automated LINX variance detector',
        rationale: 'Catches settlement mismatches within 1 hour',
        rollbackPlan: 'Disable variance detector watcher',
        weakensExistingGate: false,
      });
      await service.attachIndependentEvidence('biz-continental', prop.id, {
        verifierId: 'qa-verifier-2',
        proofLevel: 6,
        evidenceRef: 'l6-proof-linx-001',
        summary: 'Proven on live runtime + negative controls',
        passed: true,
      });
      await service.admitEvolutionProposal('biz-continental', prop.id, {
        admitterId: 'owner-1',
        actorRole: 'OWNER',
        decision: 'ADMITTED',
        reason: 'Independent L6 proof verified',
      });

      const warm = await service.evaluateMissionAcceptanceSuite('biz-continental');
      expect(warm.totalTests).toBe(16);
      expect(warm.passedCount).toBe(16);
      expect(warm.allPassed).toBe(true);
      expect(warm.tests.every((t) => t.proofLevel === 6 && t.passed)).toBe(true);
    });
  });

  describe('Controller Guards, Scope Metadata & Input Hardening', () => {
    it('enforces AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard and canonical ai scope', () => {
      const guards = Reflect.getMetadata(GUARDS_METADATA, CognitiveKernelsController);
      expect(guards).toEqual([
        AuthGuard,
        BusinessGuard,
        ModuleScopeGuard,
        RateLimitGuard,
      ]);

      const readScope = Reflect.getMetadata(
        MODULE_SCOPE_KEY,
        CognitiveKernelsController.prototype.getMissionAcceptanceSuite,
      );
      expect(readScope).toEqual({ module: 'ai', minLevel: 'read' });

      const writeScope = Reflect.getMetadata(
        MODULE_SCOPE_KEY,
        CognitiveKernelsController.prototype.evaluateCycle,
      );
      expect(writeScope).toEqual({ module: 'ai', minLevel: 'write' });

      const adminScope = Reflect.getMetadata(
        MODULE_SCOPE_KEY,
        CognitiveKernelsController.prototype.admitProposal,
      );
      expect(adminScope).toEqual({ module: 'ai', minLevel: 'admin' });
    });

    it('rejects unauthenticated requests, prototype pollution, and missing businesses', async () => {
      await expect(
        controller.recordMemory('biz-continental', {} as never, {} as never),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        controller.recordMemory(
          'biz-continental',
          JSON.parse('{"__proto__":{"polluted":true}}'),
          { user: { id: 'owner-1', role: 'USER' } } as never,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.evaluateMissionAcceptanceSuite('nonexistent-biz'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('R1 Security & Correctness Hardening Negative Controls', () => {
    it('blocks cross-user overwrite on owner-bound Session and Device scopes and avoids keyPrefix oracle', async () => {
      await service.recordScopedMemory('biz-continental', {
        actorId: 'founder-1',
        scopeType: 'Session',
        scopeId: 'sess-private-1',
        key: 'secret_note',
        value: 'Founder private session state',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });

      await expect(
        service.recordScopedMemory('biz-continental', {
          actorId: 'attacker-2',
          scopeType: 'Session',
          scopeId: 'sess-private-1',
          key: 'secret_note',
          value: 'Poisoned state',
          epistemicStatus: 'VERIFIED',
          sourceType: 'CANONICAL_RECORD',
          confidencePct: 100,
        }),
      ).rejects.toThrow(ForbiddenException);

      // Querying with two different prefixes must return identical blockedCount (no existence oracle)
      const q1 = await service.queryScopedMemory('biz-continental', {
        requesterId: 'attacker-2',
        scopeType: 'Session',
        scopeId: 'sess-private-1',
        keyPrefix: 'secret',
      });
      const q2 = await service.queryScopedMemory('biz-continental', {
        requesterId: 'attacker-2',
        scopeType: 'Session',
        scopeId: 'sess-private-1',
        keyPrefix: 'nonexistent',
      });
      expect(q1.entries).toEqual([]);
      expect(q2.entries).toEqual([]);
      expect(q1.blockedCount).toBe(1);
      expect(q2.blockedCount).toBe(1);
    });

    it('scrubs PHI (including soft-hyphen obfuscation) across memory keys, rollbackPlan, proposals, evidence, and admission reasons under HEALTHCARE_STRICT', async () => {
      await authority.upsertPolicy(
        'biz-med-domain',
        'cmo-1',
        createEnabledAuthorityPolicy(),
      );
      await privacy.updatePrivacyTier('biz-med-domain', 'cmo-1', {
        privacyTier: 'HEALTHCARE_STRICT',
      });

      const mem = await service.recordScopedMemory('biz-med-domain', {
        actorId: 'cmo-1',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
        key: 'note_john.doe@clinic.tt',
        value: 'Soft-hyphen SSN 123\u00AD-45-6789 phone +1-868-555-1234',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });
      expect(mem.key).not.toContain('john.doe@clinic.tt');
      expect(mem.value).not.toContain('123');
      expect(mem.value).not.toContain('555-1234');

      // Clinical prescribing hidden inside rollbackPlan must HALT
      const clinicalRollback = await service.evaluateCognitiveCycle(
        'biz-med-domain',
        {
          actorId: 'cmo-1',
          actorRole: 'OWNER',
          scopeType: 'Business',
          scopeId: 'biz-med-domain',
          requestedAutonomy: 'DRAFT_ONLY',
          objective: 'Update clinic operating hours',
          reasoningBasis: 'CAUSAL_PROVEN',
          estimatedCostCents: 0,
          budgetCapCents: 5_000,
          estimatedToolCalls: 1,
          maxToolCalls: 5,
          rollbackPlan: 'Prescribe amoxicillin 500mg if patient fever worsens',
        },
      );
      expect(clinicalRollback.allowed).toBe(false);
      expect(clinicalRollback.maxPermittedAutonomy).toBe('HALTED');
      expect(
        clinicalRollback.reasons.some((r) =>
          r.includes('CLINICAL_SAFETY_REFUSAL'),
        ),
      ).toBe(true);

      // Proposals, evidence, and admission reasons scrub PHI under HEALTHCARE_STRICT
      const prop = await service.submitEvolutionProposal('biz-med-domain', {
        proposerId: 'agent-1',
        targetKernel: 'K4_PLANNING',
        title: 'Alert for john.doe@clinic.tt',
        rationale: 'SSN 123-45-6789 wait-time reduction',
        rollbackPlan: 'Call +1-868-555-9999 to revert',
        weakensExistingGate: false,
      });
      expect(prop.title).not.toContain('john.doe@clinic.tt');
      expect(prop.rationale).not.toContain('123-45-6789');
      expect(prop.rollbackPlan).not.toContain('555-9999');

      const withEv = await service.attachIndependentEvidence(
        'biz-med-domain',
        prop.id,
        {
          verifierId: 'qa-2',
          proofLevel: 6,
          evidenceRef: 'proof-john.doe@clinic.tt',
          summary: 'Checked SSN 123-45-6789 isolation',
          passed: true,
        },
      );
      expect(withEv.evidence[0].evidenceRef).not.toContain('john.doe@clinic.tt');
      expect(withEv.evidence[0].summary).not.toContain('123-45-6789');

      const admitted = await service.admitEvolutionProposal(
        'biz-med-domain',
        prop.id,
        {
          admitterId: 'cmo-1',
          actorRole: 'OWNER',
          decision: 'ADMITTED',
          reason: 'Approved by cmo@clinic.tt',
        },
      );
      expect(admitted.decisionReason).not.toContain('cmo@clinic.tt');
    });

    it('enforces Authority Matrix multi-approver spend cap, HALTED monotonicity, DRAFT_ONLY execution refusal, strict booleans, and immutable verification', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      // Spend > $1,000 single-signer limit requires 2 approvers -> blocked from EXECUTE_WITH_APPROVAL
      const bigSpend = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Purchase 20 condenser units',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 1_000,
        budgetCapCents: 50_000,
        estimatedToolCalls: 2,
        maxToolCalls: 10,
        rollbackPlan: 'Cancel draft PO',
        requestType: 'SPEND',
        amountCents: 250_000, // $2,500 > $1,000 single-signer cap
      });
      expect(bigSpend.allowed).toBe(false);
      expect(bigSpend.effectiveAutonomy).toBe('DRAFT_ONLY');
      expect(
        bigSpend.reasons.some((r) => r.includes('AUTHORITY_MATRIX_BLOCKED')),
      ).toBe(true);

      // requestedAutonomy: 'HALTED' MUST NEVER escalate effectiveAutonomy
      const haltedReq = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'HALTED',
        objective: 'No-op halt test',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 0,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'None',
      });
      expect(haltedReq.allowed).toBe(false);
      expect(haltedReq.effectiveAutonomy).toBe('HALTED');

      // Allowed DRAFT_ONLY cycle MUST NOT be executable via recordCycleExecution
      const draftCycle = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'DRAFT_ONLY',
        objective: 'Draft HVAC service newsletter',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 100,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'Discard draft',
      });
      expect(draftCycle.allowed).toBe(true);
      await expect(
        service.recordCycleExecution('biz-continental', draftCycle.id, {
          actorId: 'owner-1',
          executionSummary: 'Tried to execute a DRAFT_ONLY cycle',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Non-boolean humanOverrideAvailable ("false") rejected with 400
      await expect(
        service.evaluateCognitiveCycle('biz-continental', {
          actorId: 'owner-1',
          actorRole: 'OWNER',
          scopeType: 'Business',
          scopeId: 'biz-continental',
          requestedAutonomy: 'DRAFT_ONLY',
          objective: 'Strict boolean test',
          reasoningBasis: 'CAUSAL_PROVEN',
          estimatedCostCents: 0,
          budgetCapCents: 1_000,
          estimatedToolCalls: 1,
          maxToolCalls: 5,
          rollbackPlan: 'None',
          humanOverrideAvailable: 'false' as unknown as boolean,
        }),
      ).rejects.toThrow(BadRequestException);

      // Re-verification of a finalized cycle is rejected with ConflictException
      const execCycle = await service.evaluateCognitiveCycle('biz-continental', {
        actorId: 'owner-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-continental',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Verify immutable outcome',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 100,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'Revert',
      });
      await service.recordCycleExecution('biz-continental', execCycle.id, {
        actorId: 'owner-1',
        executionSummary: 'Executed',
        recoveredAfterRestart: true,
        recoveryCheckpointId: 'chk-immutable',
      });

      // Restart != Recovery: before verification, MT-10-RECOVERY MUST be false
      const preVerifyReport =
        await service.evaluateMissionAcceptanceSuite('biz-continental');
      const mt10Pre = preVerifyReport.tests.find(
        (t) => t.id === 'MT-10-RECOVERY',
      );
      expect(mt10Pre?.passed).toBe(false);

      await service.verifyCycleOutcome('biz-continental', execCycle.id, {
        verifierId: 'auditor-2',
        evidenceSummary: 'Rejected due to mismatch',
        verified: false,
      });
      await expect(
        service.verifyCycleOutcome('biz-continental', execCycle.id, {
          verifierId: 'auditor-3',
          evidenceSummary: 'Attempt to flip rejected outcome to verified',
          verified: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('resolves actual per-business Membership.role on controller admitProposal (prevents cross-tenant escalation AND real OWNER lockout)', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );
      const prop = await service.submitEvolutionProposal('biz-continental', {
        proposerId: 'agent-1',
        targetKernel: 'K4_PLANNING',
        title: 'Tenant role check proposal',
        rationale: 'Tests real membership lookup',
        rollbackPlan: 'Revert',
        weakensExistingGate: false,
      });
      await service.attachIndependentEvidence('biz-continental', prop.id, {
        verifierId: 'qa-verifier-2',
        proofLevel: 6,
        evidenceRef: 'l6-role-proof',
        summary: 'Proven at L6',
        passed: true,
      });

      // User with global role 'OWNER' but Membership.role 'STAFF' in biz-continental MUST be rejected (403)
      await expect(
        controller.admitProposal(
          'biz-continental',
          prop.id,
          { decision: 'ADMITTED', reason: 'Spoofed global owner' },
          { user: { id: 'staff-global-owner', role: 'OWNER' } } as never,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Legitimate business OWNER with standard global User.role = 'USER' MUST succeed
      const admitted = await controller.admitProposal(
        'biz-continental',
        prop.id,
        { decision: 'ADMITTED', reason: 'Real tenant OWNER approval' },
        { user: { id: 'owner-admitter', role: 'USER' } } as never,
      );
      expect(admitted.status).toBe('ADMITTED');
      expect(admitted.admittedBy).toBe('owner-admitter');
    });

    it('fails closed with ServiceUnavailableException on corrupted nested evidence or non-boolean phiScrubbed', async () => {
      prisma.rawStore.set('biz-continental', {
        id: 'biz-continental',
        metaData: {
          cognitiveKernels: {
            version: 1,
            memories: [],
            cycles: [],
            proposals: [
              {
                id: 'cevo_bad',
                businessId: 'biz-continental',
                proposerId: 'agent-1',
                targetKernel: 'K4_PLANNING',
                title: 'Bad',
                rationale: 'Bad',
                rollbackPlan: 'Bad',
                weakensExistingGate: false,
                status: 'EVIDENCE_ATTACHED',
                evidence: [{ proofLevel: 6, passed: true }], // missing verifierId!
                admittedBy: null,
                admittedAt: null,
                decisionReason: null,
                createdAt: '2026-11-30T00:00:00Z',
                updatedAt: '2026-11-30T00:00:00Z',
              },
            ],
          },
        },
      });

      await expect(
        service.evaluateMissionAcceptanceSuite('biz-continental'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('blocks cross-user cycle hijack on owner-bound scopes AND memory squatting on cycle-established scopes, with zero out-of-tx queries', async () => {
      await authority.upsertPolicy(
        'biz-continental',
        'owner-1',
        createEnabledAuthorityPolicy(),
      );

      // 1. Memory established by founder-1 on Session -> attacker-2 cannot evaluate a cycle on that Session
      await service.recordScopedMemory('biz-continental', {
        actorId: 'founder-1',
        scopeType: 'Session',
        scopeId: 'sess-owner-mem',
        key: 'ctx',
        value: 'private',
        epistemicStatus: 'VERIFIED',
        sourceType: 'CANONICAL_RECORD',
        confidencePct: 100,
      });

      await expect(
        service.evaluateCognitiveCycle('biz-continental', {
          actorId: 'attacker-2',
          actorRole: 'OWNER',
          scopeType: 'Session',
          scopeId: 'sess-owner-mem',
          requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
          objective: 'Hijack founder session',
          reasoningBasis: 'CAUSAL_PROVEN',
          estimatedCostCents: 100,
          budgetCapCents: 5_000,
          estimatedToolCalls: 1,
          maxToolCalls: 5,
          rollbackPlan: 'None',
        }),
      ).rejects.toThrow(ForbiddenException);

      // 2. Cycle established first by founder-1 on Device -> attacker-2 cannot squat memory on that Device
      let outOfTxReads = 0;
      const origFindUnique = prisma.client.client.business.findUnique;
      prisma.client.client.business.findUnique = async (args) => {
        outOfTxReads += 1;
        return origFindUnique(args);
      };
      try {
        const devCycle = await service.evaluateCognitiveCycle(
          'biz-continental',
          {
            actorId: 'founder-1',
            actorRole: 'OWNER',
            scopeType: 'Device',
            scopeId: 'dev-founder-iphone',
            requestedAutonomy: 'DRAFT_ONLY',
            objective: 'Inspect device sync status',
            reasoningBasis: 'CORRELATION_ONLY',
            estimatedCostCents: 0,
            budgetCapCents: 1_000,
            estimatedToolCalls: 1,
            maxToolCalls: 5,
            rollbackPlan: 'None',
          },
        );
        expect(devCycle.allowed).toBe(true);
        expect(devCycle.maxPermittedAutonomy).toBe('DRAFT_ONLY');
        // evaluateCognitiveCycle MUST NOT call root business.findUnique outside lockBusinessMeta
        expect(outOfTxReads).toBe(0);
      } finally {
        prisma.client.client.business.findUnique = origFindUnique;
      }

      await expect(
        service.recordScopedMemory('biz-continental', {
          actorId: 'attacker-2',
          scopeType: 'Device',
          scopeId: 'dev-founder-iphone',
          key: 'squat',
          value: 'hijacked device',
          epistemicStatus: 'VERIFIED',
          sourceType: 'CANONICAL_RECORD',
          confidencePct: 100,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects invisible-only recoveryCheckpointId (zero-width / soft-hyphen) under HEALTHCARE_STRICT without bricking the tenant store', async () => {
      await authority.upsertPolicy(
        'biz-med-domain',
        'cmo-1',
        createEnabledAuthorityPolicy(),
      );
      await privacy.updatePrivacyTier('biz-med-domain', 'cmo-1', {
        privacyTier: 'HEALTHCARE_STRICT',
      });
      const cycle = await service.evaluateCognitiveCycle('biz-med-domain', {
        actorId: 'cmo-1',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: 'biz-med-domain',
        requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
        objective: 'Check clinic staffing schedule',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 0,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'Revert schedule draft',
      });

      for (const invisible of ['\u200B', '\u00AD', '\u200C\u200D']) {
        await expect(
          service.recordCycleExecution('biz-med-domain', cycle.id, {
            actorId: 'cmo-1',
            executionSummary: 'Executed cleanly',
            recoveredAfterRestart: true,
            recoveryCheckpointId: invisible,
          }),
        ).rejects.toThrow(BadRequestException);
      }

      // Subsequent read must succeed cleanly (never 503 DoS)
      const suite =
        await service.evaluateMissionAcceptanceSuite('biz-med-domain');
      expect(suite.totalTests).toBe(16);
    });
  });
});
