import * as crypto from 'node:crypto';
import * as path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import {
  hmacSha256Hex,
  signIndependentReviewReceipt,
  verifySignedIndependentReviewReceipt,
  bindConstitutionalEvidence,
} from '@keyflow/shared';
import { ConstitutionalAuditListenerService } from './constitutional-audit-listener.service';
import { ConstitutionalRuntimeProbeService } from './constitutional-runtime-probe.service';
import { KeySelfModelDiscoveryService } from './key-self-model-discovery.service';
import { KeyGenesisCognitionController } from './key-genesis-cognition.controller';
import { KeySelfModelService } from './key-self-model.service';
import type { PrismaService } from '../../../core/prisma/prisma.service';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');

describe('Executable Living Constitution — Wave D (Cryptographic Evidence, Live Runtime Probes & Strict RLS)', () => {
  it('pure-JS RFC 2104 HMAC-SHA256 matches Node crypto.createHmac bit-for-bit across short and >64-byte keys', () => {
    const vectors: Array<[string, string]> = [
      ['short-key-1234', 'hello constitutional world'],
      ['k'.repeat(96), JSON.stringify({ nested: [1, 2, 3], unicode: 'keyflow-✓-🔐' })],
      ['0123456789abcdef0123456789abcdef', ''],
    ];
    for (const [key, msg] of vectors) {
      const expected = crypto.createHmac('sha256', key).update(msg, 'utf8').digest('hex');
      expect(hmacSha256Hex(key, msg)).toBe(expected);
    }
  });

  it('verifySignedIndependentReviewReceipt accepts signed independent receipt and rejects self-review, forged sig, and stale timestamp', () => {
    const key = 'test-signing-key-2026-super-secret';
    const now = '2026-12-19T00:00:00.000Z';
    const valid = signIndependentReviewReceipt(
      {
        receiptId: 'rcpt-1',
        authorId: 'agent-antigravity',
        reviewerId: 'agent-claude',
        commitSha: 'abc1234',
        verdict: 'CONFIRMED',
        reviewedAt: '2026-12-18T23:00:00.000Z',
        evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/900',
        ciGreen: true,
      },
      key,
    );

    expect(
      verifySignedIndependentReviewReceipt(valid, 'abc1234', { signingKey: key, nowIso: now }).valid,
    ).toBe(true);

    const forged = verifySignedIndependentReviewReceipt(
      { ...valid, signature: 'a'.repeat(64) },
      'abc1234',
      { signingKey: key, nowIso: now },
    );
    expect(forged.valid).toBe(false);
    expect(forged.reasons).toContain('invalid_cryptographic_signature');

    const unsigned = verifySignedIndependentReviewReceipt(
      { ...valid, signature: undefined },
      'abc1234',
      { signingKey: key, nowIso: now },
    );
    expect(unsigned.valid).toBe(false);
    expect(unsigned.reasons).toContain('missing_cryptographic_signature');

    const stale = verifySignedIndependentReviewReceipt(
      signIndependentReviewReceipt(
        { ...valid, reviewedAt: '2026-11-01T00:00:00.000Z' },
        key,
      ),
      'abc1234',
      { signingKey: key, nowIso: now },
    );
    expect(stale.valid).toBe(false);
    expect(stale.reasons).toContain('review_receipt_stale');

    const selfRev = verifySignedIndependentReviewReceipt(
      signIndependentReviewReceipt(
        { ...valid, authorId: 'same-agent', reviewerId: 'SAME-AGENT' },
        key,
      ),
      'abc1234',
      { signingKey: key, nowIso: now },
    );
    expect(selfRev.valid).toBe(false);
    expect(selfRev.reasons).toContain('self_review_prohibited');
  });

  it('ConstitutionalAuditListenerService captures GOVERNANCE_DECISION + ACTION_EXECUTED into a valid SHA-256 hash chain', () => {
    const listener = new ConstitutionalAuditListenerService();
    listener.handleBusinessEventCreated({
      eventType: 'GOVERNANCE_DECISION',
      action: 'approved',
      businessId: 'biz_1',
      actorId: 'user_owner',
      subjectType: 'key_action_proposal',
      subjectId: 'prop_1',
    });
    listener.handleActionExecuted({
      businessId: 'biz_1',
      actorId: 'key_ai',
      subjectId: 'exec_1',
    });
    listener.handleBusinessEventCreated({
      eventType: 'NON_GOVERNANCE_NOISE',
      action: 'ignored',
    });

    const summary = listener.getAuditSummary();
    expect(summary.active).toBe(true);
    expect(summary.totalObserved).toBe(2);
    expect(summary.byEventType.GOVERNANCE_DECISION).toBe(1);
    expect(summary.byEventType.ACTION_EXECUTED).toBe(1);
    expect(summary.hashChainValid).toBe(true);
    expect(listener.getRecentEvents(5)).toHaveLength(2);
  });

  it('runs all 8 live signed constitutional runtime probes against the repository and produces >=90% runtime & formal coverage', () => {
    const listener = new ConstitutionalAuditListenerService();
    const probeService = new ConstitutionalRuntimeProbeService(listener);
    const discovery = new KeySelfModelDiscoveryService(undefined, undefined, probeService);

    const matrix = discovery.discoverConstitutionalMatrix({
      commitSha: 'deadbeef01',
      deployedCommitSha: 'deadbeef01',
      ciVerdictCommitSha: 'deadbeef01',
      ciGreen: true,
      repoRoot: REPO_ROOT,
    });

    expect(matrix.totalClauses).toBe(563);
    expect(matrix.runtimeProbeReceipts).toHaveLength(8);
    expect(matrix.runtimeProbeReceipts?.every((p) => p.status === 'PASS' && p.signatureVerified)).toBe(
      true,
    );
    expect(matrix.countsByTier.RUNTIME_PROBE.VERIFIED).toBeGreaterThanOrEqual(400);
    expect(matrix.driftedRuleIds).toHaveLength(0);
    expect(matrix.mechanismCoverage).toBeDefined();
    expect(matrix.mechanismCoverage!.mechanisms.formalSpecificationPct).toBeGreaterThanOrEqual(90);
    expect(matrix.mechanismCoverage!.mechanisms.codeImplementationPct).toBeGreaterThanOrEqual(90);
    expect(matrix.mechanismCoverage!.mechanisms.ciVerificationPct).toBeGreaterThanOrEqual(90);
    expect(matrix.mechanismCoverage!.mechanisms.runtimeEnforcementPct).toBeGreaterThanOrEqual(90);
    expect(matrix.mechanismCoverage!.mechanisms.agentCompliancePct).toBeGreaterThanOrEqual(90);
    expect(matrix.mechanismCoverage!.mechanisms.independentEvidencePct).toBeGreaterThanOrEqual(90);
    expect(matrix.mechanismCoverage!.humanJudgmentOrDirectiveCount).toBe(127);
  });

  it('negative control: forged runtime probe signature is marked DRIFTED by bindConstitutionalEvidence', () => {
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
        activeCommitSha: 'sha-1',
        deployedCommitSha: 'sha-1',
        ciVerdictCommitSha: 'sha-1',
        ciGreen: true,
        signingKey: 'strict-test-signing-key-9999',
        runtimeProbes: {
          'EG-011': {
            commitSha: 'sha-1',
            status: 'PASS',
            measuredAt: '2026-12-19T00:00:00.000Z',
            probeId: 'probe:forged',
            attestationMethod: 'HMAC_SHA256',
            signature: '0'.repeat(64),
          },
        },
        measuredAt: '2026-12-19T00:00:00.000Z',
      },
    );

    expect(summary.bindings[0].tiers.RUNTIME_PROBE).toBe('DRIFTED');
    expect(summary.driftedRuleIds).toContain('EG-011');
  });

  it('negative control: CognitionController strips caller ciGreen spoofing and blocks unsigned HTTP proposal promotion', async () => {
    const listener = new ConstitutionalAuditListenerService();
    const probeService = new ConstitutionalRuntimeProbeService(listener);
    const discovery = new KeySelfModelDiscoveryService(undefined, undefined, probeService);

    const withStrictTenantRls = vi.fn(async (_biz: string, fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        keySelfModelSnapshot: {
          findFirst: async () => null,
        },
      }),
    );

    const mockPrisma = {
      withStrictTenantRls,
      client: {
        keySelfModelSnapshot: {
          findUnique: async () => ({
            id: 'prop-1',
            scope: 'PLATFORM',
            businessId: null,
            stateKind: 'PROPOSED',
            version: 2,
            commitSha: 'sha-target',
            contentHash: 'h',
            parentHash: null,
            validFrom: new Date(),
            validTo: null,
            recordedAt: new Date(),
            facets: {},
            unavailable: [],
            calibration: { sampleCount: 0, brierScore: null, expectedCalibrationError: null, calibrationDriftDetected: false, autonomyDampingFactor: 1, bins: [] },
            createdBy: 'agent-a',
            verifiedReceipt: null,
            entities: [],
            edges: [],
            claims: [],
          }),
        },
      },
    } as unknown as PrismaService;

    const selfModel = new KeySelfModelService(mockPrisma, discovery, probeService);
    const ctrl = new KeyGenesisCognitionController(
      selfModel,
      undefined,
      undefined,
      probeService,
      listener,
    );

    const superAdminReq = {
      user: { id: 'owner-1', role: 'SUPER_ADMIN', authKind: 'admin' },
      authKind: 'admin',
      query: { ciGreen: 'true', deployedCommitSha: 'spoofed-sha' },
    } as unknown as Request;

    // 1. GET /api/cognition/constitution ignores spoofed ?ciGreen=true query param
    const matrix = await ctrl.getConstitution(superAdminReq);
    expect(matrix.deployedCommitSha).not.toBe('spoofed-sha');

    // 2. POST /api/cognition/self-model/proposals/:id/promote rejects unsigned receipt with 403
    await expect(
      ctrl.promote(superAdminReq, 'prop-1', {
        receiptId: 'r-unsigned',
        authorId: 'agent-a',
        reviewerId: 'agent-b',
        commitSha: 'sha-target',
        verdict: 'CONFIRMED',
        reviewedAt: new Date().toISOString(),
        evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/1',
        ciGreen: true,
      }),
    ).rejects.toThrow(ForbiddenException);

    // 3. TENANT-scoped self-model lookup routes strictly through PrismaService.withStrictTenantRls
    await selfModel.getCurrent('TENANT', 'biz_tenant_99');
    expect(withStrictTenantRls).toHaveBeenCalledWith('biz_tenant_99', expect.any(Function));
  });
});
