#!/usr/bin/env node
/**
 * ORCH-N-STREAM-01: Unbounded N-Stream Conflict-Free Orchestration Coordinator.
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 *
 * Ingests ANY number of concurrent streams (AI chats, devices, MCP connectors, webhooks,
 * voice rooms, CI workers, GitHub PRs) and guarantees:
 *  1. Fail-closed Constitutional Admission (BAN-001, BAN-004, D-239, D-403, LC-NO-FALSE-GREEN).
 *  2. Deterministic Conflict-Graph Coloring (Welsh-Powell) over file paths & hub-file magnets,
 *     partitioning N streams into strictly non-conflicting parallel waves (0 intra-wave overlaps).
 *  3. Conflict-Free Per-Stream NDJSON Sharding (`<stream>--<actor>.ndjson`) so concurrent Git
 *     branches never collide on a shared event log.
 *  4. Order-Independent Merkle-CRDT Convergence (`foldStreamEvents`) + Stale-Stream Catch-Up
 *     via `CausalDeltaBundle`.
 */

import {
  buildStreamEvent,
  evaluateStreamCoherence,
  foldStreamEvents,
  isValidStreamId,
} from '../ci/convergence-lib.mjs';
import { shardFileNameForEvent } from '../ci/converge-living-truth.mjs';
import { normalizeLeasePath, pruneExpiredLeases } from './file-lease.mjs';

export const HUB_FILE_MAGNETS = Object.freeze([
  '.github/workflows/ci-cd.yml',
  'apps/server/src/modules/ai/ai.module.ts',
  'packages/db/prisma/schema.prisma',
  'architecture/ORGANISM-DNA.json',
  'architecture/MISTAKE-AND-DRIFT-LEDGER.json',
  'apps/web/src/lib/client.ts',
]);

function normalizePaths(paths) {
  return [...new Set((paths || []).map(normalizeLeasePath).filter(Boolean))].sort();
}

/**
 * Admits, filters, and partitions N concurrent stream requests into strictly
 * conflict-free parallel execution waves using deterministic Welsh-Powell graph coloring.
 *
 * @param {Array<object>} requests
 * @param {{
 *   constitutionSha256: string,
 *   currentEpochSha256: string,
 *   prohibitedSynonyms?: string[],
 *   existingLeases?: Array<object>,
 *   maxParallelPerWave?: number,
 *   nowMs?: number
 * }} ctx
 */
export function orchestrateNStreams(requests, ctx) {
  const nowMs = Number.isFinite(ctx?.nowMs) ? Math.floor(ctx.nowMs) : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const maxParallelPerWave = Math.max(1, Math.floor(ctx?.maxParallelPerWave ?? 6));
  const activeLeases = pruneExpiredLeases(ctx?.existingLeases || [], nowIso).active;
  const hubSet = new Set(HUB_FILE_MAGNETS.map(normalizeLeasePath));

  const rejectedInvalidStream = [];
  const rejectedHardBans = [];
  const quarantinedTruth = [];
  const heldForRebase = [];
  const admitted = [];

  for (const req of requests || []) {
    if (!isValidStreamId(req?.sourceStream)) {
      rejectedInvalidStream.push({
        sourceStream: String(req?.sourceStream ?? ''),
        actorId: String(req?.actorId ?? ''),
        verdict: 'REJECTED_INVALID_STREAM',
        reason: 'Stream ID must match a canonical core stream or <namespace>:<slug> contract',
      });
      continue;
    }

    const normalizedPaths = normalizePaths(req.affectedPaths);
    const event = buildStreamEvent(
      {
        ...req,
        affectedPaths: normalizedPaths,
      },
      nowMs,
    );

    const decision = evaluateStreamCoherence(event, {
      constitutionSha256: ctx.constitutionSha256,
      currentEpochSha256: ctx.currentEpochSha256,
      prohibitedSynonyms: ctx.prohibitedSynonyms ?? [],
      activeLeases: activeLeases.map((l) => ({
        leaseId: l.leaseId,
        ownerStream: l.lane,
        actorId: l.branch,
        paths: l.files || l.paths || [],
      })),
    });

    if (decision.verdict === 'REJECTED_HARD_BAN') {
      rejectedHardBans.push({ event, decision });
      continue;
    }
    if (decision.verdict === 'QUARANTINED_TRUTH_INFLATION') {
      quarantinedTruth.push({ event, decision });
      continue;
    }
    if (decision.verdict === 'NEEDS_REBASE_ON_EPOCH') {
      heldForRebase.push({ event, decision });
      continue;
    }

    const touchedHubs = normalizedPaths.filter((p) => hubSet.has(p));
    admitted.push({
      event,
      decision,
      paths: normalizedPaths,
      pathSet: new Set(normalizedPaths),
      touchedHubs,
      shardFile: shardFileNameForEvent(event.sourceStream, event.actorId),
      blockedByExistingLease: decision.verdict === 'SEAM_COLLISION_HOLD',
    });
  }

  // Build conflict adjacency list among admitted items (shared file path OR shared hub magnet)
  const n = admitted.length;
  const degrees = new Array(n).fill(0);
  let conflictsPrevented = 0;

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      let overlaps = false;
      for (const p of admitted[i].paths) {
        if (admitted[j].pathSet.has(p)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) {
        degrees[i] += 1;
        degrees[j] += 1;
        conflictsPrevented += 1;
      }
    }
  }

  // Deterministic Welsh-Powell ordering: existing-lease holds last, then highest conflict degree, then eventId
  const order = admitted
    .map((_, idx) => idx)
    .sort((a, b) => {
      if (admitted[a].blockedByExistingLease !== admitted[b].blockedByExistingLease) {
        return admitted[a].blockedByExistingLease ? 1 : -1;
      }
      if (degrees[b] !== degrees[a]) return degrees[b] - degrees[a];
      return admitted[a].event.eventId.localeCompare(admitted[b].event.eventId);
    });

  // Partition into strictly disjoint parallel waves honoring maxParallelPerWave
  const waves = [];
  for (const idx of order) {
    const item = admitted[idx];
    let placed = false;
    // Items colliding with already-active external leases cannot start in Wave 1 (start >= Wave 2)
    const minWaveIdx = item.blockedByExistingLease ? 1 : 0;

    for (let w = minWaveIdx; w < waves.length; w += 1) {
      const wave = waves[w];
      if (wave.items.length >= maxParallelPerWave) continue;
      let clashes = false;
      for (const p of item.paths) {
        if (wave.claimedPaths.has(p)) {
          clashes = true;
          break;
        }
      }
      if (!clashes) {
        wave.items.push(item);
        for (const p of item.paths) wave.claimedPaths.add(p);
        placed = true;
        break;
      }
    }

    if (!placed) {
      while (waves.length < minWaveIdx) {
        waves.push({ waveNumber: waves.length + 1, items: [], claimedPaths: new Set() });
      }
      const claimedPaths = new Set(item.paths);
      waves.push({
        waveNumber: waves.length + 1,
        items: [item],
        claimedPaths,
      });
    }
  }

  // Fold all admitted events through the Commutative + Associative + Idempotent Merkle-CRDT reducer
  const folded = foldStreamEvents(
    admitted.map((a) => a.event),
    {
      constitutionSha256: ctx.constitutionSha256,
      currentEpochSha256: ctx.currentEpochSha256,
      prohibitedSynonyms: ctx.prohibitedSynonyms ?? [],
      externalLeases: [],
    },
  );

  // Verify mathematical zero-conflict guarantee inside every wave
  let intraWaveOverlaps = 0;
  const serializedWaves = waves
    .filter((w) => w.items.length > 0)
    .map((w, idx) => {
      const seen = new Set();
      for (const it of w.items) {
        for (const p of it.paths) {
          if (seen.has(p)) intraWaveOverlaps += 1;
          seen.add(p);
        }
      }
      return {
        waveNumber: idx + 1,
        streamCount: w.items.length,
        claimedFileCount: w.claimedPaths.size,
        streams: w.items.map((it) => ({
          eventId: it.event.eventId,
          sourceStream: it.event.sourceStream,
          actorId: it.event.actorId,
          kind: it.event.kind,
          shardFile: it.shardFile,
          paths: it.paths,
          touchedHubs: it.touchedHubs,
        })),
      };
    });

  return {
    schema: 'keyflowos.orchestration.n-stream-plan.v1',
    totalSubmitted: (requests || []).length,
    admittedCount: admitted.length,
    waveCount: serializedWaves.length,
    maxParallelPerWave,
    conflictsPrevented,
    intraWaveOverlaps,
    merkleRoot: folded.merkleRoot,
    uniqueShardFiles: new Set(admitted.map((a) => a.shardFile)).size,
    waves: serializedWaves,
    heldForRebase: heldForRebase.map((x) => ({
      sourceStream: x.event.sourceStream,
      actorId: x.event.actorId,
      deltaHint: x.decision.deltaHint,
    })),
    rejectedHardBans: rejectedHardBans.map((x) => ({
      sourceStream: x.event.sourceStream,
      ruleId: x.decision.ruleId,
      reason: x.decision.reason,
    })),
    quarantinedTruth: quarantinedTruth.map((x) => ({
      sourceStream: x.event.sourceStream,
      ruleId: x.decision.ruleId,
      reason: x.decision.reason,
    })),
    rejectedInvalidStream,
  };
}
