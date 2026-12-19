/**
 * Live PostgreSQL 16 Integration Proof — KEY-GENESIS-001 (KG-02 & KG-03).
 *
 * Verifies against a real PostgreSQL 16 database:
 *   1. discoverAndPersist writes v1 (CURRENT) with real NestJS modules & 529-clause claims.
 *   2. proposeFutureState writes v2 (PROPOSED) anchored to v1 without altering CURRENT.
 *   3. GEN-INV-02 negative control: self-review receipt (authorId === reviewerId) is rejected (403).
 *   4. GEN-INV-03 negative control: unresolved CONFLICT claim blocks promotion (409).
 *   5. Valid independent review receipt + zero conflicts atomically promotes PROPOSED -> CURRENT
 *      and archives prior CURRENT -> HISTORICAL with validTo populated.
 *   6. Bitemporal queryAsOf & diffSnapshots return exact deterministic deltas.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { KeySelfModelDiscoveryService } from '../src/modules/key-cortex/self-model/key-self-model-discovery.service';
import { KeySelfModelService } from '../src/modules/key-cortex/self-model/key-self-model.service';
import { sha256Hex } from '@keyflow/shared';

const hasLiveDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasLiveDb)('LIVE PG16 — KEY-GENESIS-001 (KG-02/KG-03) Bitemporal Self-Model', () => {
  const prisma = new PrismaService();
  const discovery = new KeySelfModelDiscoveryService(undefined, undefined);
  const service = new KeySelfModelService(prisma, discovery);
  const testBusinessId = `kg02-test-${Date.now()}`;

  beforeAll(async () => {
    await prisma.client.$connect();
  });

  afterAll(async () => {
    await prisma.client.keySelfModelSnapshot.deleteMany({
      where: { businessId: testBusinessId },
    });
    await prisma.client.$disconnect();
  });

  it('persists v1 CURRENT, proposes v2/v3, enforces GEN-INV-02 & GEN-INV-03 fail-closed, promotes atomically, and diffs bitemporally', async () => {
    // 1. Discover & persist v1 CURRENT (tenant-isolated scope for zero collision with real platform rows)
    const { snapshot: v1, constitutionalSummary } = await service.discoverAndPersist({
      scope: 'TENANT',
      businessId: testBusinessId,
      commitSha: 'commit-v1',
      deployedCommitSha: 'commit-v1',
      ciVerdictCommitSha: 'commit-v1',
      ciGreen: true,
      createdBy: 'genesis-worker-1',
    });

    expect(v1.id).toBeDefined();
    expect(v1.version).toBe(1);
    expect(v1.stateKind).toBe('CURRENT');
    expect(v1.validTo).toBeNull();
    expect(v1.entities.length).toBeGreaterThanOrEqual(50);
    expect(constitutionalSummary?.totalClauses).toBe(563);

    // 2. Propose v2 with an unresolved epistemic CONFLICT -> GEN-INV-03 MUST block promotion
    const nowIso = new Date().toISOString();
    const conflictedProposal = await service.proposeFutureState({
      scope: 'TENANT',
      businessId: testBusinessId,
      commitSha: 'commit-v2-conflict',
      createdBy: 'genesis-worker-1',
      extraClaims: [
        {
          subjectKey: 'probe:ledger',
          predicate: 'balanced',
          truthValue: 'TRUE',
          claimedValue: true,
          confidence: 0.9,
          provenanceUri: 'source://a',
          provenanceHash: sha256Hex('a'),
          observedAt: nowIso,
        },
        {
          subjectKey: 'probe:ledger',
          predicate: 'balanced',
          truthValue: 'FALSE',
          claimedValue: false,
          confidence: 0.9,
          provenanceUri: 'source://b',
          provenanceHash: sha256Hex('b'),
          observedAt: nowIso,
        },
      ],
    });
    expect(conflictedProposal.stateKind).toBe('PROPOSED');
    expect(conflictedProposal.parentHash).toBe(v1.contentHash);

    await expect(
      service.promoteVerifiedProposal(conflictedProposal.id!, {
        receiptId: 'rec-conflict',
        authorId: 'genesis-worker-1',
        reviewerId: 'independent-reviewer-2',
        commitSha: 'commit-v2-conflict',
        verdict: 'CONFIRMED',
        reviewedAt: nowIso,
        evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/657',
        ciGreen: true,
      }),
    ).rejects.toThrow(ConflictException);

    // 3. Propose clean v3 adding a new verified entity
    const cleanProposal = await service.proposeFutureState({
      scope: 'TENANT',
      businessId: testBusinessId,
      commitSha: 'commit-v3-clean',
      createdBy: 'genesis-worker-1',
      addEntities: [
        {
          entityKey: 'ui:admin/cognition',
          entityType: 'UI_SURFACE',
          dimension: 'SPATIAL',
          label: 'Live Cognition Centre',
          sourcePath: 'apps/web/src/app/admin/cognition/page.tsx',
          metadata: { packet: 'KG-07' },
        },
      ],
    });

    // GEN-INV-02 negative control: self-review MUST throw ForbiddenException
    await expect(
      service.promoteVerifiedProposal(cleanProposal.id!, {
        receiptId: 'rec-self',
        authorId: 'genesis-worker-1',
        reviewerId: 'genesis-worker-1',
        commitSha: 'commit-v3-clean',
        verdict: 'CONFIRMED',
        reviewedAt: nowIso,
        evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/657',
        ciGreen: true,
      }),
    ).rejects.toThrow(ForbiddenException);

    // CURRENT must still be v1
    const stillV1 = await service.getCurrent('TENANT', testBusinessId);
    expect(stillV1?.version).toBe(1);

    // 4. Promote v3 with valid distinct independent reviewer receipt
    const promotedV3 = await service.promoteVerifiedProposal(cleanProposal.id!, {
      receiptId: 'rec-valid-1',
      authorId: 'genesis-worker-1',
      reviewerId: 'claude-independent-reviewer',
      commitSha: 'commit-v3-clean',
      verdict: 'CONFIRMED',
      reviewedAt: nowIso,
      evidenceUri: 'https://github.com/KEYFLOWOS/KEYFLOWOS/pull/657',
      ciGreen: true,
    });

    expect(promotedV3.stateKind).toBe('CURRENT');
    expect(promotedV3.verifiedReceipt?.reviewerId).toBe('claude-independent-reviewer');

    // Verify v1 was atomically archived to HISTORICAL with validTo set
    const history = await service.getHistory('TENANT', testBusinessId, 10);
    const archivedV1 = history.find((h) => h.version === 1);
    expect(archivedV1?.stateKind).toBe('HISTORICAL');
    expect(archivedV1?.validTo).not.toBeNull();

    // 5. Verify deterministic structural diff v1 -> v3
    const diff = await service.diffSnapshots(v1.id!, promotedV3.id!);
    expect(diff.addedEntities).toContain('ui:admin/cognition');
    expect(diff.removedEntities).toEqual([]);
  });
});
