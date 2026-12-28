/**
 * ORCH-N-STREAM-01: Unbounded N-Stream Conflict-Free Orchestration Proof Suite.
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 *
 * Proves:
 *  - NC-ORCH-N-01: 120 concurrent heterogeneous streams (devices, agents, MCP, webhooks, voice, workers,
 *    core streams) fold cleanly into 0 intra-wave conflicts, 100% unique conflict-free shard files,
 *    and byte-identical Merkle-CRDT convergence across shuffled arrival orders.
 *  - NC-ORCH-N-02: Hostile/stale streams (BAN-001, BAN-004, D-239, D-403, LC-NO-FALSE-GREEN, stale epoch,
 *    invalid stream ID) are quarantined/rejected fail-closed without stalling valid streams.
 *  - NC-ORCH-N-03: Hub-file magnet contention (10 streams touching ai.module.ts) is serialized across
 *    separate waves with 0 overlaps while disjoint streams run simultaneously in parallel.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { orchestrateNStreams } from '../../orchestration/n-stream-orchestrator.mjs';

const BASE_TIME = 1_798_200_000_000;
const CONST_SHA = 'c'.repeat(64);
const EPOCH_SHA = 'e'.repeat(64);

function seededShuffle(list, seed) {
  const arr = [...list];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

describe('ORCH-N-STREAM-01 — Unbounded N-Stream Conflict-Free Orchestration Layer', () => {
  const baseCtx = {
    constitutionSha256: CONST_SHA,
    currentEpochSha256: EPOCH_SHA,
    prohibitedSynonyms: ['BeliefVersion', 'FactRevision'],
    maxParallelPerWave: 6,
    nowMs: BASE_TIME,
  };

  it('NC-ORCH-N-01: ingests 120 concurrent heterogeneous streams with 0 intra-wave overlaps and order-independent Merkle root', () => {
    const namespaces = ['device', 'agent', 'mcp', 'webhook', 'voice', 'worker', 'service', 'session', 'external'];
    const requests = [];

    for (let i = 0; i < 120; i += 1) {
      const ns = namespaces[i % namespaces.length];
      // Intentionally create controlled file collisions every 15 streams to prove conflict coloring
      const sharedBucket = i % 15 === 0 ? 'apps/server/src/modules/commerce/commerce.service.ts' : `apps/server/src/modules/mod-${i}/service.ts`;
      requests.push({
        sourceStream: `${ns}:node-${i}`,
        actorId: `actor-${i}`,
        hlc: { wallMs: BASE_TIME + i * 10, logical: 0, nodeId: `n-${i}` },
        baseConstitutionSha256: CONST_SHA,
        baseEpochSha256: EPOCH_SHA,
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        affectedDomains: [`domain-${i % 16}`],
        affectedPaths: [sharedBucket],
        payload: { packetId: `PKT-${i}` },
      });
    }

    const planA = orchestrateNStreams(requests, baseCtx);
    assert.equal(planA.totalSubmitted, 120);
    assert.equal(planA.admittedCount, 120);
    assert.equal(planA.intraWaveOverlaps, 0, 'Must guarantee mathematically zero intra-wave file overlaps');
    assert.ok(planA.conflictsPrevented >= 28, `Expected >= 28 prevented conflicts on shared bucket, got ${planA.conflictsPrevented}`);
    assert.equal(planA.uniqueShardFiles, 120, 'Every stream/actor must get its own conflict-free NDJSON shard file');
    assert.match(planA.merkleRoot, /^[a-f0-9]{64}$/);

    // Verify every wave respects maxParallelPerWave (WIP cap)
    for (const w of planA.waves) {
      assert.ok(w.streamCount <= baseCtx.maxParallelPerWave, `Wave ${w.waveNumber} exceeded WIP cap`);
    }

    // Order-independence proof across 25 shuffled arrival orders
    for (let trial = 1; trial <= 25; trial += 1) {
      const shuffled = seededShuffle(requests, trial * 104729);
      const planB = orchestrateNStreams(shuffled, baseCtx);
      assert.equal(planB.merkleRoot, planA.merkleRoot, `Merkle root diverged on arrival permutation #${trial}`);
      assert.equal(planB.intraWaveOverlaps, 0);
    }
  });

  it('NC-ORCH-N-02: blocks hostile, spoofed, inflated, and stale streams fail-closed without stalling valid streams', () => {
    const batch = [
      // Valid dynamic device stream
      {
        sourceStream: 'device:samsung-s26-ultra',
        actorId: 'founder-phone',
        baseConstitutionSha256: CONST_SHA,
        baseEpochSha256: EPOCH_SHA,
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        affectedPaths: ['apps/web/src/app/key-studio/page.tsx'],
        payload: { change: 'mobile touch polish' },
      },
      // Invalid un-namespaced rogue stream
      {
        sourceStream: 'rogue-unknown-source',
        actorId: 'attacker',
        baseConstitutionSha256: CONST_SHA,
        kind: 'CODE_PACKET',
        payload: { x: 1 },
      },
      // BAN-001 destructive DB reset
      {
        sourceStream: 'agent:rogue-worker',
        actorId: 'bot-1',
        baseConstitutionSha256: CONST_SHA,
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        payload: { cmd: ['npx', 'prisma', 'db', 'push', '--force-reset'].join(' ') },
      },
      // BAN-004 agent self-ratification
      {
        sourceStream: 'agent:claude-2',
        actorId: 'claude-bot',
        baseConstitutionSha256: CONST_SHA,
        kind: 'HUMAN_RATIFICATION',
        truthClass: 'PROVEN',
        evidenceTier: 'T5',
        evidenceRefs: ['commit:f050bc7c6'],
        payload: { proposalId: 'D-999' },
      },
      // LC-NO-FALSE-GREEN unproven T5 claim
      {
        sourceStream: 'mcp:external-hub',
        actorId: 'mcp-1',
        baseConstitutionSha256: CONST_SHA,
        kind: 'BURNDOWN_DELTA',
        truthClass: 'PROVEN',
        evidenceTier: 'T5',
        evidenceRefs: [],
        payload: { claim: '100% done with zero proof' },
      },
      // Stale constitution epoch
      {
        sourceStream: 'session:old-chat',
        actorId: 'mobile-old',
        baseConstitutionSha256: '0'.repeat(64),
        baseEpochSha256: '1'.repeat(64),
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        affectedPaths: ['apps/web/src/app/page.tsx'],
        payload: { note: 'stale' },
      },
    ];

    const plan = orchestrateNStreams(batch, baseCtx);
    assert.equal(plan.admittedCount, 1, 'Only the 1 valid stream should be admitted');
    assert.equal(plan.rejectedInvalidStream.length, 1);
    assert.equal(plan.rejectedHardBans.length, 2);
    assert.equal(plan.quarantinedTruth.length, 1);
    assert.equal(plan.heldForRebase.length, 1);
    assert.equal(plan.heldForRebase[0].deltaHint.expectedConstitutionSha256, CONST_SHA);
  });

  it('NC-ORCH-N-03: serializes 10 hub-file-magnet streams cleanly across 10 separate waves while running disjoint streams in Wave 1', () => {
    const requests = [];
    // 10 streams colliding on hub magnet ai.module.ts
    for (let i = 0; i < 10; i += 1) {
      requests.push({
        sourceStream: `agent:hub-writer-${i}`,
        actorId: `w-${i}`,
        baseConstitutionSha256: CONST_SHA,
        baseEpochSha256: EPOCH_SHA,
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        affectedPaths: ['apps/server/src/modules/ai/ai.module.ts'],
        payload: { provider: `prov-${i}` },
      });
    }
    // 5 completely disjoint streams that MUST pack into Wave 1 alongside 1 hub writer
    for (let j = 0; j < 5; j += 1) {
      requests.push({
        sourceStream: `worker:disjoint-${j}`,
        actorId: `d-${j}`,
        baseConstitutionSha256: CONST_SHA,
        baseEpochSha256: EPOCH_SHA,
        kind: 'CODE_PACKET',
        truthClass: 'IMPLEMENTED',
        evidenceTier: 'T3',
        affectedPaths: [`apps/web/src/components/isolated-${j}.tsx`],
        payload: { ui: j },
      });
    }

    const plan = orchestrateNStreams(requests, baseCtx);
    assert.equal(plan.admittedCount, 15);
    assert.equal(plan.intraWaveOverlaps, 0);
    assert.equal(plan.waveCount, 10, '10 mutually conflicting ai.module.ts writers require exactly 10 waves');
    assert.equal(plan.waves[0].streamCount, 6, 'Wave 1 packs 1 hub writer + all 5 disjoint streams simultaneously');
  });
});
