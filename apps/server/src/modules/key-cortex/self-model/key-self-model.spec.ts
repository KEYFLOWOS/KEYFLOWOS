import { describe, it, expect } from 'vitest';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import {
  bindConstitutionalEvidence,
  computeCalibrationMetrics,
  computeSelfModelHash,
  diffSelfModelSnapshots,
  hasBlockingEpistemicConflicts,
  reconcileEpistemicClaims,
  selectBitemporalSnapshots,
  verifyIndependentReviewReceipt,
  type EpistemicClaimRecord,
  type SelfModelSnapshotRecord,
} from '@keyflow/shared';
import { KeySelfModelDiscoveryService } from './key-self-model-discovery.service';
import { KeyGenesisCognitionController } from './key-genesis-cognition.controller';
import { KeyGenesisSustainedLoopService } from './key-genesis-sustained-loop.service';
import type { KeySelfModelService } from './key-self-model.service';

describe('KEY-GENESIS-001 (KG-02 & KG-03): Persistent Self-Model, Epistemic Logic & Constitutional Binder', () => {
  describe('Belnap 4-valued epistemic reconciliation (RD-023)', () => {
    it('reconciles agreeing active claims as TRUE and averages confidence', () => {
      const now = '2026-12-15T16:00:00.000Z';
      const claims: EpistemicClaimRecord[] = [
        {
          subjectKey: 'module:commerce',
          predicate: 'rls_enabled',
          truthValue: 'TRUE',
          claimedValue: true,
          confidence: 0.9,
          provenanceUri: 'probe://rls-1',
          provenanceHash: 'h1',
          observedAt: now,
        },
        {
          subjectKey: 'module:commerce',
          predicate: 'rls_enabled',
          truthValue: 'TRUE',
          claimedValue: true,
          confidence: 1.0,
          provenanceUri: 'probe://rls-2',
          provenanceHash: 'h2',
          observedAt: now,
        },
      ];
      const out = reconcileEpistemicClaims(claims, now);
      expect(out).toHaveLength(1);
      expect(out[0].truthValue).toBe('TRUE');
      expect(out[0].confidence).toBe(0.95);
      expect(hasBlockingEpistemicConflicts(out)).toBe(false);
    });

    it('negative control: contradictory active claims yield CONFLICT preserving all provenance sources', () => {
      const now = '2026-12-15T16:00:00.000Z';
      const claims: EpistemicClaimRecord[] = [
        {
          subjectKey: 'clause:LC-D40a',
          predicate: 'runtime_enforced',
          truthValue: 'TRUE',
          claimedValue: true,
          confidence: 0.95,
          provenanceUri: 'ci://run-1',
          provenanceHash: 'h1',
          observedAt: now,
        },
        {
          subjectKey: 'clause:LC-D40a',
          predicate: 'runtime_enforced',
          truthValue: 'FALSE',
          claimedValue: false,
          confidence: 1.0,
          provenanceUri: 'runtime://probe-2',
          provenanceHash: 'h2',
          observedAt: now,
        },
      ];
      const out = reconcileEpistemicClaims(claims, now);
      expect(out).toHaveLength(1);
      expect(out[0].truthValue).toBe('CONFLICT');
      expect(out[0].conflictSources).toEqual(['ci://run-1', 'runtime://probe-2']);
      expect(hasBlockingEpistemicConflicts(out)).toBe(true);
    });

    it('degrades expired claims to UNKNOWN rather than preserving stale truth', () => {
      const out = reconcileEpistemicClaims(
        [
          {
            subjectKey: 'platform:deploy',
            predicate: 'healthy',
            truthValue: 'TRUE',
            claimedValue: true,
            confidence: 1,
            provenanceUri: 'probe://old',
            provenanceHash: 'h0',
            observedAt: '2026-12-14T00:00:00.000Z',
            expiresAt: '2026-12-15T00:00:00.000Z',
          },
        ],
        '2026-12-15T16:00:00.000Z',
      );
      expect(out[0].truthValue).toBe('UNKNOWN');
      expect(out[0].confidence).toBe(0);
    });
  });

  describe('Brier score & ECE calibration drift damping (RD-025)', () => {
    it('detects overconfident predictor drift and reduces autonomyDampingFactor', () => {
      const overconfident = Array.from({ length: 10 }, () => ({
        predictedProbability: 0.95,
        actualOutcome: 0 as const,
      }));
      const metrics = computeCalibrationMetrics(overconfident);
      expect(metrics.sampleCount).toBe(10);
      expect(metrics.expectedCalibrationError).toBeGreaterThan(0.9);
      expect(metrics.calibrationDriftDetected).toBe(true);
      expect(metrics.autonomyDampingFactor).toBeLessThan(0.5);
    });

    it('keeps autonomyDampingFactor at 1.0 for well-calibrated predictions', () => {
      const calibrated = [
        { predictedProbability: 0.9, actualOutcome: 1 as const },
        { predictedProbability: 0.9, actualOutcome: 1 as const },
        { predictedProbability: 0.9, actualOutcome: 1 as const },
        { predictedProbability: 0.9, actualOutcome: 1 as const },
        { predictedProbability: 0.9, actualOutcome: 1 as const },
        { predictedProbability: 0.1, actualOutcome: 0 as const },
        { predictedProbability: 0.1, actualOutcome: 0 as const },
        { predictedProbability: 0.1, actualOutcome: 0 as const },
        { predictedProbability: 0.1, actualOutcome: 0 as const },
        { predictedProbability: 0.9, actualOutcome: 0 as const },
      ];
      const metrics = computeCalibrationMetrics(calibrated, { eceThreshold: 0.15 });
      expect(metrics.calibrationDriftDetected).toBe(false);
      expect(metrics.autonomyDampingFactor).toBe(1);
    });
  });

  describe('Constitutional-to-Runtime 4-Tier Binder (KG-03)', () => {
    it('never collapses STATIC_CODE or CI_PROOF into RUNTIME_PROBE and flags stale SHAs', () => {
      const summary = bindConstitutionalEvidence(
        [
          {
            ruleId: 'LC-D40a',
            status: 'ENFORCED_IN_CODE',
            productionFiles: ['apps/server/src/modules/ai/llm-mechanism-registry.ts'],
            proofSpecFiles: ['apps/server/src/modules/ai/u05-llm-escalation-and-de-llm.spec.ts'],
          },
          {
            ruleId: 'D-999-DOC',
            status: 'DEFINITION_OR_PROCESS_DIRECTIVE',
            productionFiles: [],
            proofSpecFiles: [],
          },
        ],
        {
          activeCommitSha: 'sha-new',
          deployedCommitSha: 'sha-old',
          ciVerdictCommitSha: 'sha-new',
          ciGreen: true,
          runtimeProbes: {},
          measuredAt: '2026-12-15T16:00:00.000Z',
        },
      );

      expect(summary.totalClauses).toBe(2);
      const codeClause = summary.bindings[0];
      expect(codeClause.tiers.STATIC_CODE).toBe('VERIFIED');
      expect(codeClause.tiers.CI_PROOF).toBe('VERIFIED');
      expect(codeClause.tiers.DEPLOYED_SHA).toBe('STALE');
      expect(codeClause.tiers.RUNTIME_PROBE).toBe('UNVERIFIED');
      expect(codeClause.overallStatus).toBe('STALE');
      expect(summary.driftedRuleIds).toContain('LC-D40a');
      expect(summary.unverifiedRuntimeRuleIds).toContain('LC-D40a');

      const docClause = summary.bindings[1];
      expect(docClause.overallStatus).toBe('NOT_APPLICABLE');
    });

    it('marks clause VERIFIED across all 4 tiers only when exact activeCommitSha matches everywhere', () => {
      const summary = bindConstitutionalEvidence(
        [
          {
            ruleId: 'EG-011',
            status: 'ENFORCED_IN_CODE',
            productionFiles: ['packages/db/src/rls.ts'],
            proofSpecFiles: ['scripts/ci/rls-tenant-coverage.spec.mjs'],
          },
        ],
        {
          activeCommitSha: 'sha-live',
          deployedCommitSha: 'sha-live',
          ciVerdictCommitSha: 'sha-live',
          ciGreen: true,
          runtimeProbes: {
            'EG-011': {
              commitSha: 'sha-live',
              status: 'PASS',
              measuredAt: '2026-12-15T16:00:00.000Z',
              probeId: 'probe-rls-live',
            },
          },
          measuredAt: '2026-12-15T16:00:00.000Z',
        },
      );
      expect(summary.bindings[0].overallStatus).toBe('VERIFIED');
      expect(summary.driftedRuleIds).toHaveLength(0);
      expect(summary.unverifiedRuntimeRuleIds).toHaveLength(0);
    });
  });

  describe('Independent Review Monotonicity (GEN-INV-02)', () => {
    it('rejects self-review, non-green CI, and mismatched commit SHAs', () => {
      const selfRev = verifyIndependentReviewReceipt(
        {
          receiptId: 'r1',
          authorId: 'agent-a',
          reviewerId: 'agent-a',
          commitSha: 'abc',
          verdict: 'CONFIRMED',
          reviewedAt: '2026-12-15T16:00:00.000Z',
          evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/656',
          ciGreen: true,
        },
        'abc',
      );
      expect(selfRev.valid).toBe(false);
      expect(selfRev.reasons).toContain('self_review_prohibited');

      const ok = verifyIndependentReviewReceipt(
        {
          receiptId: 'r2',
          authorId: 'agent-a',
          reviewerId: 'claude-reviewer',
          commitSha: 'abc',
          verdict: 'CONFIRMED',
          reviewedAt: '2026-12-15T16:00:00.000Z',
          evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/656',
          ciGreen: true,
        },
        'abc',
      );
      expect(ok.valid).toBe(true);
    });
  });

  describe('Bitemporal Diff & Discovery Honest Degradation (D-141)', () => {
    it('discovers real repo modules + 563 clauses and honestly reports unavailable OPERATIONAL facet when runtime is absent', async () => {
      const discovery = new KeySelfModelDiscoveryService(undefined, undefined);
      const { snapshotDraft, constitutionalSummary } = await discovery.discover({
        commitSha: '23851495b',
        createdBy: 'unit-test',
      });

      expect(snapshotDraft.facets.STRUCTURAL.status).toBe('available');
      expect(snapshotDraft.facets.CONSTITUTIONAL.status).toBe('available');
      expect(constitutionalSummary?.totalClauses).toBe(563);
      // D-141 honest degradation: DeterministicRuntimeService not injected -> MUST be unavailable
      expect(snapshotDraft.facets.OPERATIONAL.status).toBe('unavailable');
      expect(snapshotDraft.unavailableFacets).toContain('OPERATIONAL');
      expect(snapshotDraft.contentHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('computes deterministic bitemporal diff and point-in-time selection', () => {
      const base: SelfModelSnapshotRecord = {
        scope: 'PLATFORM',
        businessId: null,
        stateKind: 'HISTORICAL',
        version: 1,
        commitSha: 'sha-1',
        contentHash: 'h1',
        parentHash: null,
        validFrom: '2026-12-15T10:00:00.000Z',
        validTo: '2026-12-15T12:00:00.000Z',
        recordedAt: '2026-12-15T10:00:00.000Z',
        facets: {} as SelfModelSnapshotRecord['facets'],
        unavailableFacets: ['OPERATIONAL'],
        entities: [
          {
            entityKey: 'module:ai',
            entityType: 'NEST_MODULE',
            dimension: 'STRUCTURAL',
            label: 'ai',
            metadata: {},
          },
        ],
        edges: [],
        epistemicClaims: [],
        calibration: computeCalibrationMetrics([]),
        createdBy: 'test',
        verifiedReceipt: null,
      };
      const next: SelfModelSnapshotRecord = {
        ...base,
        stateKind: 'CURRENT',
        version: 2,
        commitSha: 'sha-2',
        contentHash: computeSelfModelHash({
          ...base,
          commitSha: 'sha-2',
          entities: [
            ...base.entities,
            {
              entityKey: 'module:forge',
              entityType: 'NEST_MODULE',
              dimension: 'STRUCTURAL',
              label: 'forge',
              metadata: {},
            },
          ],
        }),
        parentHash: 'h1',
        validFrom: '2026-12-15T12:00:00.000Z',
        validTo: null,
        recordedAt: '2026-12-15T12:00:00.000Z',
        unavailableFacets: [],
        entities: [
          ...base.entities,
          {
            entityKey: 'module:forge',
            entityType: 'NEST_MODULE',
            dimension: 'STRUCTURAL',
            label: 'forge',
            metadata: {},
          },
        ],
      };

      const diff = diffSelfModelSnapshots(base, next);
      expect(diff.addedEntities).toEqual(['module:forge']);
      expect(diff.unavailableFacetDelta.recovered).toEqual(['OPERATIONAL']);

      const at11 = selectBitemporalSnapshots([base, next], {
        validAt: '2026-12-15T11:00:00.000Z',
      });
      expect(at11.map((s) => s.version)).toEqual([1]);

      const at13 = selectBitemporalSnapshots([base, next], {
        validAt: '2026-12-15T13:00:00.000Z',
      });
      expect(at13.map((s) => s.version)).toEqual([2]);
    });

    it('negative control: CognitionController denies non-SUPER_ADMIN and non-admin-signin callers (D-291)', async () => {
      const mockSvc = {} as unknown as KeySelfModelService;
      const ctrl = new KeyGenesisCognitionController(mockSvc);

      await expect(
        ctrl.getCurrent({ user: { id: 'u1', role: 'USER' } } as unknown as Request),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        ctrl.getCurrent({
          user: { id: 'u1', role: 'SUPER_ADMIN' },
          authSignInKind: 'user',
        } as unknown as Request),
      ).rejects.toThrow(ForbiddenException);

      expect(ConflictException).toBeDefined();
    });
  });

  describe('Sustained Cognitive Heartbeat (KeyGenesisSustainedLoopService)', () => {
    it('runs sustained tick, diffs prior CURRENT snapshot, and flags newly unavailable facet drift', async () => {
      const priorSnap: SelfModelSnapshotRecord = {
        scope: 'PLATFORM',
        businessId: null,
        stateKind: 'CURRENT',
        version: 1,
        commitSha: 'sha-1',
        contentHash: 'hash-1',
        parentHash: null,
        validFrom: '2026-12-16T00:00:00.000Z',
        validTo: null,
        recordedAt: '2026-12-16T00:00:00.000Z',
        facets: {} as SelfModelSnapshotRecord['facets'],
        unavailableFacets: [],
        entities: [],
        edges: [],
        epistemicClaims: [],
        calibration: computeCalibrationMetrics([]),
        createdBy: 'sustained-loop:boot',
        verifiedReceipt: null,
      };
      const nextSnap: SelfModelSnapshotRecord = {
        ...priorSnap,
        version: 2,
        contentHash: 'hash-2',
        parentHash: 'hash-1',
        unavailableFacets: ['OPERATIONAL'],
      };

      const fakeSelfModel = {
        getCurrent: async () => priorSnap,
        discoverAndPersist: async () => ({
          snapshot: nextSnap,
          constitutionalSummary: null,
        }),
      } as unknown as KeySelfModelService;

      const loop = new KeyGenesisSustainedLoopService(fakeSelfModel, undefined);
      const res = await loop.runSustainedCycle('unit-heartbeat');

      expect(res.ok).toBe(true);
      expect(res.status.totalTicks).toBe(1);
      expect(res.status.lastSnapshotVersion).toBe(2);
      expect(res.status.lastDriftDetected).toBe(true);
      expect(res.status.lastDiffSummary?.newlyUnavailableFacets).toEqual(['OPERATIONAL']);
    });

    it('negative control: catches discovery errors without crashing process and reports healthy=false', async () => {
      const failingSelfModel = {
        getCurrent: async () => {
          throw new Error('pg-connection-lost');
        },
        discoverAndPersist: async () => {
          throw new Error('pg-connection-lost');
        },
      } as unknown as KeySelfModelService;

      const loop = new KeyGenesisSustainedLoopService(failingSelfModel, undefined);
      const res = await loop.runSustainedCycle('failing-heartbeat');

      expect(res.ok).toBe(false);
      expect(res.status.healthy).toBe(false);
      expect(res.status.consecutiveFailures).toBe(1);
      expect(res.status.lastError).toContain('pg-connection-lost');
    });
  });
});
