/**
 * CC-01: Constitutional Continuous Convergence Engine (CCCE) — Core & Adversarial Proof Suite.
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 *
 * Proves:
 *  - NC-CONV-01: 1,000-permutation SEC property test (Idempotency, Commutativity, Associativity)
 *  - NC-CONV-02: Clamped HLC immunity against +10 year future-clock skew
 *  - NC-CONV-03: BAN-004 fail-closed block on agent self-ratification / auto-promotion
 *  - NC-CONV-04: Hard-ban & prohibited-synonym rejection (BAN-001, D-239, D-403, LIB-01907)
 *  - NC-CONV-05: LC-NO-FALSE-GREEN truth-inflation quarantine (PROVEN/T5 without valid receipts)
 *  - NC-CONV-06: Stale-epoch CausalDeltaBundle & pre-code Seam Collision Hold (ORCH-01)
 *  - Live CONVERGENCE-EPOCH.json SHA-256 & rating integrity (EFI=100%, CAS=100%, SCI=0, SSL=0)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CONVERGENCE_EPOCH_SCHEMA,
  HLC_MAX_FUTURE_SKEW_MS,
  buildStreamEvent,
  canonicalJson,
  clampHlc,
  computeConvergenceRatings,
  computeDeltaSince,
  evaluateStreamCoherence,
  foldStreamEvents,
  sha256,
} from '../../ci/convergence-lib.mjs';
import {
  REPO_ROOT,
  compileConvergenceEpoch,
} from '../../ci/converge-living-truth.mjs';

const BASE_TIME = 1_798_145_700_000;
const MOCK_CONST_SHA = 'a'.repeat(64);
const MOCK_EPOCH_SHA = 'b'.repeat(64);

function seededShuffle(items, seed) {
  const arr = [...items];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

describe('CC-01 — Constitutional Continuous Convergence Engine (CCCE) Core & Negative Controls', () => {
  const baseCtx = {
    constitutionSha256: MOCK_CONST_SHA,
    currentEpochSha256: MOCK_EPOCH_SHA,
    prohibitedSynonyms: ['BeliefVersion', 'FactRevision', 'TruthRevision'],
    externalLeases: [],
  };

  it('NC-CONV-01: proves Idempotency, Commutativity & Associativity across 1,000 randomized shard permutations', () => {
    const events = [
      buildStreamEvent(
        {
          sourceStream: 'antigravity',
          actorId: 'antigravity-server-lane',
          hlc: { wallMs: BASE_TIME + 10, logical: 0, nodeId: 'ag-1' },
          baseConstitutionSha256: MOCK_CONST_SHA,
          baseEpochSha256: MOCK_EPOCH_SHA,
          kind: 'SEAM_LEASE',
          truthClass: 'IMPLEMENTED',
          evidenceTier: 'T3',
          affectedDomains: ['convergence'],
          affectedPaths: ['scripts/ci/convergence-lib.mjs'],
          payload: { leaseId: 'lease-cc-01', action: 'acquire' },
        },
        BASE_TIME,
      ),
      buildStreamEvent(
        {
          sourceStream: 'claude-code',
          actorId: 'claude-worker-1',
          hlc: { wallMs: BASE_TIME + 20, logical: 0, nodeId: 'cc-1' },
          baseConstitutionSha256: MOCK_CONST_SHA,
          baseEpochSha256: MOCK_EPOCH_SHA,
          kind: 'CODE_PACKET',
          truthClass: 'PROVEN',
          evidenceTier: 'T5',
          affectedDomains: ['billing'],
          affectedPaths: ['apps/server/src/modules/billing/plans.ts'],
          evidenceRefs: ['commit:2407dc798', 'spec:scripts/ci/constitutional-compiler.spec.mjs'],
          payload: { packetId: 'P-101' },
        },
        BASE_TIME,
      ),
      buildStreamEvent(
        {
          sourceStream: 'chatgpt',
          actorId: 'chatgpt-strategy',
          hlc: { wallMs: BASE_TIME + 30, logical: 0, nodeId: 'gpt-1' },
          baseConstitutionSha256: MOCK_CONST_SHA,
          baseEpochSha256: MOCK_EPOCH_SHA,
          kind: 'D_RULING_PROPOSAL',
          truthClass: 'PROPOSED',
          evidenceTier: 'T1',
          affectedDomains: ['governance'],
          payload: { proposalId: 'D-499', summary: 'Formalize convergence cadence' },
        },
        BASE_TIME,
      ),
      buildStreamEvent(
        {
          sourceStream: 'issue-273',
          actorId: 'SaCH-PRO',
          hlc: { wallMs: BASE_TIME + 40, logical: 0, nodeId: 'owner-1' },
          baseConstitutionSha256: MOCK_CONST_SHA,
          baseEpochSha256: MOCK_EPOCH_SHA,
          kind: 'HUMAN_RATIFICATION',
          truthClass: 'PROVEN',
          evidenceTier: 'T5',
          affectedDomains: ['governance'],
          evidenceRefs: ['pr:#1175'],
          payload: { proposalId: 'D-499', summary: 'Owner approved D-499' },
        },
        BASE_TIME,
      ),
      buildStreamEvent(
        {
          sourceStream: 'gdrive',
          actorId: 'drive-sync',
          hlc: { wallMs: BASE_TIME + 50, logical: 0, nodeId: 'drv-1' },
          baseConstitutionSha256: MOCK_CONST_SHA,
          baseEpochSha256: MOCK_EPOCH_SHA,
          kind: 'RD_FINDING',
          truthClass: 'PROPOSED',
          evidenceTier: 'T2',
          affectedDomains: ['rd-atlas'],
          payload: { dossierId: 'RD-DOSSIER-010' },
        },
        BASE_TIME,
      ),
    ];

    const baseline = foldStreamEvents(events, baseCtx);
    assert.equal(baseline.totalUniqueEvents, 5);
    assert.equal(baseline.proposals.length, 1);
    assert.equal(baseline.proposals[0].status, 'HUMAN_RATIFIED');
    assert.equal(baseline.proposals[0].ratifiedBy, 'SaCH-PRO');

    // Idempotency: duplicating all events yields identical merkleRoot
    const duplicated = foldStreamEvents([...events, ...events, events[0], events[3]], baseCtx);
    assert.equal(duplicated.merkleRoot, baseline.merkleRoot);
    assert.equal(duplicated.totalUniqueEvents, baseline.totalUniqueEvents);

    // Commutativity & Associativity across 1,000 randomized permutations
    for (let trial = 1; trial <= 1000; trial += 1) {
      const shuffled = seededShuffle(events, trial * 7919);
      const res = foldStreamEvents(shuffled, baseCtx);
      assert.equal(
        res.merkleRoot,
        baseline.merkleRoot,
        `SEC commutativity violation on permutation trial #${trial}`,
      );
    }
  });

  it('NC-CONV-02: clamps +10 year malicious/skewed HLC timestamps to nowMs + 60,000ms', () => {
    const tenYearsMs = 10 * 365 * 24 * 60 * 60 * 1000;
    const skewed = clampHlc(
      { wallMs: BASE_TIME + tenYearsMs, logical: 99, nodeId: 'rogue-clock' },
      { wallMs: BASE_TIME, logical: 1, nodeId: 'local' },
      BASE_TIME,
    );
    assert.equal(skewed.wasClamped, true);
    assert.equal(skewed.hlc.wallMs, BASE_TIME + HLC_MAX_FUTURE_SKEW_MS);

    const built = buildStreamEvent(
      {
        sourceStream: 'chatgpt',
        actorId: 'mobile-chat',
        hlc: { wallMs: BASE_TIME + tenYearsMs, logical: 0, nodeId: 'phone' },
        kind: 'RD_FINDING',
        payload: { note: 'skewed clock test' },
      },
      BASE_TIME,
    );
    assert.equal(built.hlcClamped, true);
    assert.equal(built.hlc.wallMs, BASE_TIME + HLC_MAX_FUTURE_SKEW_MS);
  });

  it('NC-CONV-03: blocks agent self-ratification and clause auto-promotion under BAN-004', () => {
    const spoofedRatification = buildStreamEvent(
      {
        sourceStream: 'antigravity',
        actorId: 'antigravity-agent',
        baseConstitutionSha256: MOCK_CONST_SHA,
        kind: 'HUMAN_RATIFICATION',
        truthClass: 'PROVEN',
        evidenceTier: 'T5',
        evidenceRefs: ['commit:2407dc798'],
        payload: { proposalId: 'D-999' },
      },
      BASE_TIME,
    );
    const d1 = evaluateStreamCoherence(spoofedRatification, baseCtx);
    assert.equal(d1.verdict, 'REJECTED_HARD_BAN');
    assert.equal(d1.ruleId, 'BAN-004');

    const autoPromoteAttempt = buildStreamEvent(
      {
        sourceStream: 'claude-code',
        actorId: 'claude-worker',
        baseConstitutionSha256: MOCK_CONST_SHA,
        kind: 'CLAUSE_PROPOSAL',
        truthClass: 'PROPOSED',
        evidenceTier: 'T2',
        payload: { proposalId: 'LC-FAKE-01', autoPromote: true, targetStatus: 'ENFORCED_IN_CODE' },
      },
      BASE_TIME,
    );
    const d2 = evaluateStreamCoherence(autoPromoteAttempt, baseCtx);
    assert.equal(d2.verdict, 'REJECTED_HARD_BAN');
    assert.equal(d2.ruleId, 'BAN-004');
  });

  it('NC-CONV-04: rejects BAN-001, D-239 prod deploy, D-403 unapproved dep, and prohibited synonyms', () => {
    const vectors = [
      {
        payload: { cmd: ['npx', 'prisma', 'db', 'push', '--force-reset'].join(' ') },
        expectedRule: 'BAN-001',
      },
      {
        payload: { cmd: 'gh workflow run deploy-production.yml' },
        expectedRule: 'LC-D239-PROD-DEPLOY',
      },
      {
        payload: { cmd: 'pnpm add rogue-package' },
        expectedRule: 'LC-D403-UNAPPROVED-DEP',
      },
      {
        payload: { schemaName: 'BeliefVersion' },
        expectedRule: 'LIB-01907-PROHIBITED-SYNONYM',
      },
    ];

    for (const v of vectors) {
      const ev = buildStreamEvent(
        {
          sourceStream: 'codex',
          actorId: 'codex-cli',
          baseConstitutionSha256: MOCK_CONST_SHA,
          kind: 'CODE_PACKET',
          truthClass: 'IMPLEMENTED',
          evidenceTier: 'T3',
          payload: v.payload,
        },
        BASE_TIME,
      );
      const res = evaluateStreamCoherence(ev, baseCtx);
      assert.equal(res.verdict, 'REJECTED_HARD_BAN', `Expected hard ban for ${v.expectedRule}`);
      assert.equal(res.ruleId, v.expectedRule);
    }
  });

  it('NC-CONV-05: quarantines unproven PROVEN / >=T4 claims under LC-NO-FALSE-GREEN', () => {
    const inflated = buildStreamEvent(
      {
        sourceStream: 'claude-web',
        actorId: 'web-chat',
        baseConstitutionSha256: MOCK_CONST_SHA,
        kind: 'BURNDOWN_DELTA',
        truthClass: 'PROVEN',
        evidenceTier: 'T5',
        evidenceRefs: [],
        payload: { claim: 'Everything is 100% done' },
      },
      BASE_TIME,
    );
    const res = evaluateStreamCoherence(inflated, baseCtx);
    assert.equal(res.verdict, 'QUARANTINED_TRUTH_INFLATION');
    assert.equal(res.ruleId, 'LC-NO-FALSE-GREEN');

    const folded = foldStreamEvents([inflated], baseCtx);
    assert.equal(folded.convergedEventIds.length, 0);
    assert.equal(folded.quarantinedTruth.length, 1);
  });

  it('NC-CONV-06: detects stale-epoch drift (with CausalDeltaBundle) and pre-code seam collisions', () => {
    const staleEvent = buildStreamEvent(
      {
        sourceStream: 'chatgpt',
        actorId: 'chatgpt-mobile',
        baseConstitutionSha256: 'f'.repeat(64),
        baseEpochSha256: '0'.repeat(64),
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        payload: { note: 'old session' },
      },
      BASE_TIME,
    );
    const staleDecision = evaluateStreamCoherence(staleEvent, baseCtx);
    assert.equal(staleDecision.verdict, 'NEEDS_REBASE_ON_EPOCH');
    assert.equal(staleDecision.deltaHint.expectedConstitutionSha256, MOCK_CONST_SHA);

    const collidingEvent = buildStreamEvent(
      {
        sourceStream: 'claude-code',
        actorId: 'worker-b',
        baseConstitutionSha256: MOCK_CONST_SHA,
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        affectedPaths: ['apps/server/src/modules/billing/plans.ts'],
        payload: { packet: 'P-202' },
      },
      BASE_TIME,
    );
    const collisionDecision = evaluateStreamCoherence(collidingEvent, {
      ...baseCtx,
      activeLeases: [
        {
          leaseId: 'lease-worker-a',
          ownerStream: 'antigravity',
          actorId: 'worker-a',
          paths: ['apps/server/src/modules/billing/plans.ts'],
        },
      ],
    });
    assert.equal(collisionDecision.verdict, 'SEAM_COLLISION_HOLD');
    assert.deepEqual(collisionDecision.collidingPaths, ['apps/server/src/modules/billing/plans.ts']);
  });

  it('verifies live CONVERGENCE-EPOCH.json, ratings (EFI/CAS/SCI/SSL), and CausalDeltaBundle computation', () => {
    const live = compileConvergenceEpoch(REPO_ROOT);
    assert.equal(live.schema, CONVERGENCE_EPOCH_SCHEMA);
    assert.match(live.epochSha256, /^[a-f0-9]{64}$/);
    assert.equal(live.constitution.projectionDriftCount, 0);
    assert.equal(live.constitution.unmappedOwnerRulings, 0);
    assert.equal(live.constitution.paperGreenViolations, 0);
    assert.equal(live.ratings.constitutionalAlignmentScorePct, 100);
    assert.equal(live.ratings.epochFreshnessIndexPct, 100);
    assert.equal(live.ratings.seamContentionIndex, 0);
    assert.equal(live.ratings.surfaceSyncLagEpochs, 0);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'architecture', 'CONVERGENCE-EPOCH.json'), 'utf8'),
    );
    assert.equal(persisted.schema, CONVERGENCE_EPOCH_SCHEMA);
    assert.match(persisted.epochSha256, /^[a-f0-9]{64}$/);
    const { epochSha256: persistedSha, ratings: _r, ...persistedCore } = persisted;
    assert.equal(
      sha256(canonicalJson(persistedCore)),
      persistedSha,
      'CONVERGENCE-EPOCH.json epochSha256 must match canonical payload (tamper check)',
    );

    const sameDelta = computeDeltaSince(live, live.epochSha256, []);
    assert.equal(sameDelta.upToDate, true);
    assert.equal(sameDelta.newEventsCount, 0);

    const staleDelta = computeDeltaSince(live, '0'.repeat(64), []);
    assert.equal(staleDelta.upToDate, false);
    assert.equal(staleDelta.toEpochSha256, live.epochSha256);

    const degraded = computeConvergenceRatings({
      currentEpochSha256: live.epochSha256,
      surfaces: [
        { id: 'main', epochSha256: live.epochSha256, epochsBehind: 0 },
        { id: 'drive', epochSha256: 'stale', epochsBehind: 2 },
      ],
      unmappedOwnerRulings: 1,
      paperGreenViolations: 0,
      projectionDriftCount: 0,
      activeStreamCount: 4,
      collidingStreamCount: 1,
    });
    assert.equal(degraded.epochFreshnessIndexPct, 50);
    assert.equal(degraded.constitutionalAlignmentScorePct, 85);
    assert.equal(degraded.seamContentionIndex, 0.25);
    assert.equal(degraded.surfaceSyncLagEpochs, 2);

    assert.ok(fs.existsSync(path.join(REPO_ROOT, 'architecture', 'CONVERGENCE-EPOCH.json')));
  });
});
