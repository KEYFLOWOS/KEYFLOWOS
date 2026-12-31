// CC-01: Constitutional Continuous Convergence Engine (CCCE) — Pure Deterministic Core.
// Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
//
// Implements:
//  1. RFC-8785 deterministic JSON canonicalization & SHA-256 content addressing
//  2. Clamped Hybrid Logical Clock (HLC) with bounded future-skew clamping (60s)
//  3. Cedar-style 6-tier Forbid-Overrides-Permit Constitutional Policy Lattice
//  4. Algebraic Join-Semilattice Merkle-CRDT shard reducer (Idempotent, Commutative, Associative)
//  5. Monotonic Constitutional Lattice Rank preventing agent self-ratification (BAN-004)
//  6. Live Convergence Health Ratings (EFI, CAS, SCI, SSL) & CausalDeltaBundle computation

import { createHash } from 'node:crypto';

export const STREAM_EVENT_SCHEMA = 'keyflowos.convergence.stream-event.v1';
export const CONVERGENCE_EPOCH_SCHEMA = 'keyflowos.convergence.epoch.v1';

export const HLC_MAX_FUTURE_SKEW_MS = 60_000;

export const ALLOWED_STREAMS = Object.freeze([
  'antigravity',
  'claude-code',
  'claude-web',
  'chatgpt',
  'codex',
  'github-pr',
  'issue-273',
  'gdrive',
  'key-runtime',
]);

/**
 * Allows unbounded horizontal ingestion from any number of devices, agents, MCP servers,
 * webhooks, voice rooms, services, workers, or external connectors without code edits,
 * while still rejecting malformed or spoofed stream identifiers fail-closed.
 */
export const DYNAMIC_STREAM_RE =
  /^(?:device|agent|mcp|webhook|voice|service|worker|session|external):[a-z0-9][a-z0-9._-]{1,62}$/;

export function isValidStreamId(sourceStream) {
  const s = String(sourceStream ?? '');
  return ALLOWED_STREAMS.includes(s) || DYNAMIC_STREAM_RE.test(s);
}

export const ALLOWED_EVENT_KINDS = Object.freeze([
  'CODE_PACKET',
  'RD_FINDING',
  'BURNDOWN_DELTA',
  'ISSUE_SIGNAL',
  'CLAUSE_PROPOSAL',
  'D_RULING_PROPOSAL',
  'HUMAN_RATIFICATION',
  'SEAM_LEASE',
]);

export const EVIDENCE_TIER_RANK = Object.freeze({
  T0: 0,
  T1: 1,
  T2: 2,
  T3: 3,
  T4: 4,
  T5: 5,
  T6: 6,
  T7: 7,
  T8: 8,
});

export const LATTICE_RANK = Object.freeze({
  PROPOSED: 1,
  CONFLICT_QUARANTINED: 2,
  READY_FOR_OWNER: 3,
  HUMAN_RATIFIED: 4,
  ENFORCED_IN_CODE: 5,
  SUPERSEDED: 6,
});

export const HUMAN_OWNER_ACTORS = Object.freeze(['SaCH-PRO', 'owner:SaCH-PRO']);

const HARD_BAN_PATTERNS = Object.freeze([
  {
    ruleId: 'BAN-001',
    pattern: /\bprisma\s+db\s+push\s+--force-reset\b|\bDROP\s+DATABASE\b/i,
    reason: 'Destructive database reset command prohibited by BAN-001',
  },
  {
    ruleId: 'LC-D239-PROD-DEPLOY',
    pattern: /\bdeploy-production\.yml\b|\bproduction-vps-mutate\b|\bvps-root-ssh\b/i,
    reason: 'Production deployment and VPS mutations are strictly human-only (D-239/D-240)',
  },
  {
    ruleId: 'LC-TIER2-AUTH-BYPASS',
    pattern: /\bKEYFLOW_DEV_AUTH_BYPASS\s*=\s*true\b/i,
    reason: 'Development auth bypass is constitutionally forbidden',
  },
  {
    ruleId: 'LC-D403-UNAPPROVED-DEP',
    pattern: /\b(?:pnpm|npm|yarn)\s+(?:add|install)\s+[a-z0-9@._/-]+/i,
    reason: 'Unapproved third-party dependency addition violates D-403',
  },
]);

const VALID_EVIDENCE_REF_RE = /^(?:commit:[0-9a-f]{7,40}|ci-run:\d+|spec:[A-Za-z0-9._/@-]+\.(?:spec|test)\.[a-z]+|pr:#?\d+|sha256:[0-9a-f]{64})$/i;

/**
 * Deterministic RFC-8785-style canonical JSON serialization (sorted object keys).
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function sha256(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/**
 * Clamped Hybrid Logical Clock update.
 * Bounds any incoming physical wallMs to nowMs + maxSkewMs so a skewed or malicious
 * client clock can never drag the global convergence clock into the future.
 */
export function clampHlc(incomingHlc, localHlc, nowMs, maxSkewMs = HLC_MAX_FUTURE_SKEW_MS) {
  const safeNow = Number.isFinite(nowMs) ? Math.floor(nowMs) : 0;
  const maxAllowedWall = safeNow + maxSkewMs;
  const localWall = Math.min(Number.isFinite(localHlc?.wallMs) ? Math.floor(localHlc.wallMs) : safeNow, maxAllowedWall);
  const rawIncomingWall = Number.isFinite(incomingHlc?.wallMs) ? Math.floor(incomingHlc.wallMs) : safeNow;
  const clampedIncomingWall = Math.min(rawIncomingWall, maxAllowedWall);
  const wasClamped = rawIncomingWall > maxAllowedWall;

  const nextWall = Math.max(safeNow, localWall, clampedIncomingWall);
  let nextLogical = 0;
  if (nextWall === localWall && nextWall === clampedIncomingWall) {
    nextLogical = Math.max(localHlc?.logical ?? 0, incomingHlc?.logical ?? 0) + 1;
  } else if (nextWall === localWall) {
    nextLogical = (localHlc?.logical ?? 0) + 1;
  } else if (nextWall === clampedIncomingWall) {
    nextLogical = (incomingHlc?.logical ?? 0) + 1;
  }

  return {
    hlc: {
      wallMs: nextWall,
      logical: nextLogical,
      nodeId: String(incomingHlc?.nodeId ?? localHlc?.nodeId ?? 'convergence-node'),
    },
    wasClamped,
    rawIncomingWall,
    maxAllowedWall,
  };
}

/**
 * Total deterministic order over two StreamEvents (independent of arrival order).
 */
export function compareEvents(a, b) {
  const aw = a?.hlc?.wallMs ?? 0;
  const bw = b?.hlc?.wallMs ?? 0;
  if (aw !== bw) return aw - bw;
  const al = a?.hlc?.logical ?? 0;
  const bl = b?.hlc?.logical ?? 0;
  if (al !== bl) return al - bl;
  const an = String(a?.hlc?.nodeId ?? '');
  const bn = String(b?.hlc?.nodeId ?? '');
  if (an !== bn) return an.localeCompare(bn);
  return String(a?.eventId ?? '').localeCompare(String(b?.eventId ?? ''));
}

/**
 * Normalizes and content-addresses a StreamEvent v1 envelope.
 */
export function buildStreamEvent(input, nowMs = Date.now()) {
  const sourceStream = String(input.sourceStream ?? '');
  if (!isValidStreamId(sourceStream)) {
    throw new Error(`INVALID_STREAM: ${sourceStream}`);
  }
  const kind = String(input.kind ?? '');
  if (!ALLOWED_EVENT_KINDS.includes(kind)) {
    throw new Error(`INVALID_EVENT_KIND: ${kind}`);
  }
  const evidenceTier = String(input.evidenceTier ?? 'T0');
  if (!(evidenceTier in EVIDENCE_TIER_RANK)) {
    throw new Error(`INVALID_EVIDENCE_TIER: ${evidenceTier}`);
  }

  const rawWall = Number.isFinite(input.hlc?.wallMs) ? Math.floor(input.hlc.wallMs) : Math.floor(nowMs);
  const clamped = clampHlc(
    {
      wallMs: rawWall,
      logical: Number.isInteger(input.hlc?.logical) ? input.hlc.logical : 0,
      nodeId: String(input.hlc?.nodeId ?? sourceStream),
    },
    { wallMs: Math.floor(nowMs), logical: 0, nodeId: sourceStream },
    nowMs,
  );

  const canonicalCore = {
    schema: STREAM_EVENT_SCHEMA,
    sourceStream,
    actorId: String(input.actorId ?? 'unknown-actor'),
    hlc: clamped.hlc,
    baseConstitutionSha256: String(input.baseConstitutionSha256 ?? ''),
    baseEpochSha256: String(input.baseEpochSha256 ?? ''),
    kind,
    truthClass: String(input.truthClass ?? 'PROPOSED'),
    evidenceTier,
    affectedDomains: [...new Set((input.affectedDomains ?? []).map(String))].sort(),
    affectedPaths: [...new Set((input.affectedPaths ?? []).map(String))].sort(),
    evidenceRefs: [...new Set((input.evidenceRefs ?? []).map(String))].sort(),
    payload: input.payload ?? {},
  };

  const eventId = sha256(canonicalJson(canonicalCore));
  const idempotencyKey =
    typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim()
      : `${sourceStream}:${kind}:${eventId.slice(0, 24)}`;

  return {
    ...canonicalCore,
    eventId,
    idempotencyKey,
    hlcClamped: clamped.wasClamped,
  };
}

function isHumanOwnerActor(actorId) {
  return HUMAN_OWNER_ACTORS.includes(String(actorId ?? '').trim());
}

/**
 * Cedar-style 6-level Forbid-Overrides-Permit Policy Lattice evaluation.
 * Every StreamEvent is classified deterministically before entering converged state.
 */
export function evaluateStreamCoherence(event, ctx) {
  const prohibitedSynonyms = Array.isArray(ctx?.prohibitedSynonyms) ? ctx.prohibitedSynonyms : [];
  const serializedPayload = canonicalJson(event.payload ?? {});

  // Level 1 (Highest Precedence): Constitutional Hard Bans (FORBID)
  if (event.kind === 'HUMAN_RATIFICATION') {
    const hasHumanActor = isHumanOwnerActor(event.actorId);
    const hasVerifiableReceipt = (event.evidenceRefs ?? []).some((ref) => VALID_EVIDENCE_REF_RE.test(ref));
    if (!hasHumanActor || !hasVerifiableReceipt) {
      return {
        verdict: 'REJECTED_HARD_BAN',
        ruleId: 'BAN-004',
        reason: 'Agent or unverified actor cannot emit HUMAN_RATIFICATION (BAN-004: human owner ratification required)',
      };
    }
  }

  if (
    (event.kind === 'CLAUSE_PROPOSAL' || event.kind === 'D_RULING_PROPOSAL') &&
    (event.payload?.targetStatus === 'ENFORCED_IN_CODE' || event.payload?.autoPromote === true) &&
    !isHumanOwnerActor(event.actorId)
  ) {
    return {
      verdict: 'REJECTED_HARD_BAN',
      ruleId: 'BAN-004',
      reason: 'Agents cannot auto-promote constitutional clauses or owner rulings without human ratification (BAN-004)',
    };
  }

  for (const ban of HARD_BAN_PATTERNS) {
    if (ban.pattern.test(serializedPayload)) {
      return {
        verdict: 'REJECTED_HARD_BAN',
        ruleId: ban.ruleId,
        reason: ban.reason,
      };
    }
  }

  for (const synonym of prohibitedSynonyms) {
    if (synonym && new RegExp(`\\b${synonym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(serializedPayload)) {
      return {
        verdict: 'REJECTED_HARD_BAN',
        ruleId: 'LIB-01907-PROHIBITED-SYNONYM',
        reason: `Prohibited ontology synonym detected: ${synonym}`,
      };
    }
  }

  // Level 2: Anti-Spurious-Memory & LC-NO-FALSE-GREEN Truth Inflation Check
  const tierRank = EVIDENCE_TIER_RANK[event.evidenceTier] ?? 0;
  if (event.truthClass === 'PROVEN' || tierRank >= EVIDENCE_TIER_RANK.T4) {
    const validRefs = (event.evidenceRefs ?? []).filter((ref) => VALID_EVIDENCE_REF_RE.test(ref));
    if (validRefs.length === 0) {
      return {
        verdict: 'QUARANTINED_TRUTH_INFLATION',
        ruleId: 'LC-NO-FALSE-GREEN',
        reason: `Claimed truthClass=${event.truthClass} / evidenceTier=${event.evidenceTier} without machine-verifiable evidenceRefs`,
      };
    }
  }

  // Level 3: Epoch & Constitution Freshness Check (Stale Stream Detection)
  if (
    ctx?.constitutionSha256 &&
    event.baseConstitutionSha256 &&
    event.baseConstitutionSha256 !== ctx.constitutionSha256
  ) {
    return {
      verdict: 'NEEDS_REBASE_ON_EPOCH',
      ruleId: 'CCCE-STALE-CONSTITUTION',
      reason: `Stream anchored on stale constitutionSha256=${event.baseConstitutionSha256.slice(0, 12)} vs live ${ctx.constitutionSha256.slice(0, 12)}`,
      deltaHint: {
        expectedConstitutionSha256: ctx.constitutionSha256,
        expectedEpochSha256: ctx.currentEpochSha256 ?? null,
      },
    };
  }

  // Level 4: Pre-Code Seam Collision Solver (Active Leases + ACTIVE_FILE_LEASES.json)
  const activeLeases = Array.isArray(ctx?.activeLeases) ? ctx.activeLeases : [];
  if (event.affectedPaths?.length > 0 && activeLeases.length > 0) {
    const incomingSet = new Set(event.affectedPaths);
    for (const lease of activeLeases) {
      if (lease.ownerStream === event.sourceStream && lease.actorId === event.actorId) continue;
      const leasePaths = Array.isArray(lease.paths) ? lease.paths : [];
      const collisions = leasePaths.filter((p) => incomingSet.has(p));
      if (collisions.length > 0) {
        return {
          verdict: 'SEAM_COLLISION_HOLD',
          ruleId: 'ORCH-01-SEAM-COLLISION',
          reason: `Affected paths collide with active lease held by ${lease.ownerStream} (${lease.leaseId ?? 'active'})`,
          collidingPaths: collisions.sort(),
          collidingOwner: lease.ownerStream,
        };
      }
    }
  }

  // Level 5: Normative Proposals Queue (Human-Gated per BAN-004)
  if (event.kind === 'CLAUSE_PROPOSAL' || event.kind === 'D_RULING_PROPOSAL') {
    return {
      verdict: 'ADMITTED_PROPOSAL',
      ruleId: 'CCCE-OWNER-RATIFICATION-QUEUE',
      reason: 'Proposal passed constitutional checks and is queued for human owner ratification',
    };
  }

  // Level 6: Orthogonal / Verified Additive Event -> Auto-Converge
  return {
    verdict: 'AUTO_CONVERGED',
    ruleId: 'CCCE-AUTO-CONVERGE',
    reason: 'Event verified against Living Constitution, epoch freshness, and disjoint seam leases',
  };
}

/**
 * Algebraic Join-Semilattice Merkle-CRDT Folder.
 * Guaranteed:
 *  - Idempotent: folding duplicate events produces the exact same state & merkleRoot
 *  - Commutative: folding events in ANY permutation produces the exact same state & merkleRoot
 *  - Associative: folding shards in ANY grouping produces the exact same state & merkleRoot
 */
export function foldStreamEvents(rawEvents, ctx = {}) {
  // Deduplicate by idempotencyKey (tie-break deterministically by eventId if same key)
  const uniqueByKey = new Map();
  for (const ev of rawEvents ?? []) {
    if (!ev || typeof ev !== 'object') continue;
    const key = String(ev.idempotencyKey || ev.eventId);
    const existing = uniqueByKey.get(key);
    if (!existing || compareEvents(ev, existing) < 0) {
      uniqueByKey.set(key, ev);
    }
  }

  // Total deterministic sort guarantees commutativity & associativity
  const ordered = [...uniqueByKey.values()].sort(compareEvents);

  const converged = [];
  const proposals = new Map(); // proposalId -> { rank, status, event, ratifications[] }
  const activeLeases = new Map(); // leaseKey -> { leaseId, ownerStream, actorId, paths[] }
  const holds = [];
  const rejectedAudit = [];
  const quarantinedTruth = [];

  // Seed external active file leases (from architecture/os/state/ACTIVE_FILE_LEASES.json)
  for (const ext of ctx.externalLeases ?? []) {
    const leaseKey = String(ext.leaseId ?? ext.ownerStream ?? ext.branch ?? 'external');
    activeLeases.set(leaseKey, {
      leaseId: leaseKey,
      ownerStream: String(ext.ownerStream ?? ext.agent ?? 'external'),
      actorId: String(ext.actorId ?? ext.agent ?? 'external'),
      paths: [...new Set((ext.paths ?? ext.files ?? []).map(String))].sort(),
    });
  }

  // Two-pass associative evaluation:
  // Pass 1 evaluates non-lease-mutating checks + collects SEAM_LEASEs deterministically sorted,
  // ensuring lease collision order is 100% deterministic from total event order.
  for (const ev of ordered) {
    const evalCtx = {
      ...ctx,
      activeLeases: [...activeLeases.values()],
    };
    const decision = evaluateStreamCoherence(ev, evalCtx);

    if (decision.verdict === 'REJECTED_HARD_BAN') {
      rejectedAudit.push({
        eventId: ev.eventId,
        sourceStream: ev.sourceStream,
        actorId: ev.actorId,
        ruleId: decision.ruleId,
        reason: decision.reason,
      });
      continue;
    }

    if (decision.verdict === 'QUARANTINED_TRUTH_INFLATION') {
      quarantinedTruth.push({
        eventId: ev.eventId,
        sourceStream: ev.sourceStream,
        ruleId: decision.ruleId,
        reason: decision.reason,
      });
      continue;
    }

    if (decision.verdict === 'NEEDS_REBASE_ON_EPOCH' || decision.verdict === 'SEAM_COLLISION_HOLD') {
      holds.push({
        eventId: ev.eventId,
        sourceStream: ev.sourceStream,
        verdict: decision.verdict,
        ruleId: decision.ruleId,
        reason: decision.reason,
        collidingPaths: decision.collidingPaths ?? [],
        collidingOwner: decision.collidingOwner ?? null,
      });
      continue;
    }

    if (decision.verdict === 'ADMITTED_PROPOSAL') {
      const proposalId = String(ev.payload?.proposalId ?? ev.eventId);
      const prev = proposals.get(proposalId);
      const nextRank = Math.max(prev?.rank ?? 0, LATTICE_RANK.READY_FOR_OWNER);
      proposals.set(proposalId, {
        proposalId,
        kind: ev.kind,
        rank: nextRank,
        status: nextRank >= LATTICE_RANK.HUMAN_RATIFIED ? 'HUMAN_RATIFIED' : 'READY_FOR_OWNER',
        eventId: ev.eventId,
        sourceStream: ev.sourceStream,
        summary: String(ev.payload?.summary ?? ''),
        ratifiedBy: prev?.ratifiedBy ?? null,
      });
      converged.push(ev.eventId);
      continue;
    }

    // AUTO_CONVERGED
    if (ev.kind === 'HUMAN_RATIFICATION') {
      const targetId = String(ev.payload?.proposalId ?? '');
      if (targetId) {
        const prev = proposals.get(targetId);
        const nextRank = Math.max(prev?.rank ?? 0, LATTICE_RANK.HUMAN_RATIFIED);
        proposals.set(targetId, {
          proposalId: targetId,
          kind: prev?.kind ?? 'D_RULING_PROPOSAL',
          rank: nextRank,
          status: 'HUMAN_RATIFIED',
          eventId: prev?.eventId ?? ev.eventId,
          sourceStream: prev?.sourceStream ?? ev.sourceStream,
          summary: prev?.summary ?? String(ev.payload?.summary ?? ''),
          ratifiedBy: ev.actorId,
        });
      }
    } else if (ev.kind === 'SEAM_LEASE') {
      const leaseId = String(ev.payload?.leaseId ?? ev.eventId);
      if (ev.payload?.action === 'release') {
        activeLeases.delete(leaseId);
      } else {
        activeLeases.set(leaseId, {
          leaseId,
          ownerStream: ev.sourceStream,
          actorId: ev.actorId,
          paths: [...ev.affectedPaths].sort(),
        });
      }
    }

    converged.push(ev.eventId);
  }

  const sortedProposals = [...proposals.values()].sort((a, b) => a.proposalId.localeCompare(b.proposalId));
  const sortedLeases = [...activeLeases.values()].sort((a, b) => a.leaseId.localeCompare(b.leaseId));

  const stateCore = {
    totalUniqueEvents: ordered.length,
    convergedEventIds: converged,
    proposals: sortedProposals,
    activeLeases: sortedLeases,
    holds,
    rejectedAudit,
    quarantinedTruth,
  };

  const merkleRoot = sha256(canonicalJson(stateCore));

  return {
    ...stateCore,
    merkleRoot,
  };
}

/**
 * Computes the 4 deterministic Convergence Health Ratings:
 *  - EFI: Epoch Freshness Index (0..100%)
 *  - CAS: Constitutional Alignment Score (0..100%)
 *  - SCI: Seam Contention Index (0.00..1.00)
 *  - SSL: Surface Sync Lag (max epochs behind across tracked surfaces)
 */
export function computeConvergenceRatings(input) {
  const surfaces = Array.isArray(input.surfaces) ? input.surfaces : [];
  const totalSurfaces = surfaces.length;
  const freshSurfaces = surfaces.filter((s) => s.epochSha256 === input.currentEpochSha256).length;
  const epochFreshnessIndexPct =
    totalSurfaces === 0 ? 100 : Math.round((freshSurfaces / totalSurfaces) * 1000) / 10;

  const unmappedRulings = Number(input.unmappedOwnerRulings ?? 0);
  const paperGreenViolations = Number(input.paperGreenViolations ?? 0);
  const projectionDrifts = Number(input.projectionDriftCount ?? 0);
  const totalPenalty = Math.min(100, unmappedRulings * 15 + paperGreenViolations * 25 + projectionDrifts * 15);
  const constitutionalAlignmentScorePct = Math.max(0, 100 - totalPenalty);

  const totalStreams = Math.max(1, Number(input.activeStreamCount ?? 0));
  const collidingStreams = Math.min(totalStreams, Number(input.collidingStreamCount ?? 0));
  const seamContentionIndex =
    Number(input.activeStreamCount ?? 0) === 0
      ? 0
      : Math.round((collidingStreams / totalStreams) * 100) / 100;

  const surfaceSyncLagEpochs = surfaces.reduce(
    (maxLag, s) => Math.max(maxLag, Number.isFinite(s.epochsBehind) ? Math.max(0, s.epochsBehind) : 0),
    0,
  );

  return {
    epochFreshnessIndexPct,
    constitutionalAlignmentScorePct,
    seamContentionIndex,
    surfaceSyncLagEpochs,
  };
}

/**
 * Computes an incremental CausalDeltaBundle for any chat/session catching up from `sinceEpochSha`.
 */
export function computeDeltaSince(currentEpoch, sinceEpochSha, events = []) {
  const upToDate = Boolean(sinceEpochSha && sinceEpochSha === currentEpoch.epochSha256);
  if (upToDate) {
    return {
      upToDate: true,
      fromEpochSha256: sinceEpochSha,
      toEpochSha256: currentEpoch.epochSha256,
      constitutionSha256: currentEpoch.constitution.manifestSha256,
      newEventsCount: 0,
      newEvents: [],
      pendingOwnerRatificationCount: currentEpoch.pendingOwnerRatification.length,
      activeCollisionsCount: currentEpoch.holds.filter((h) => h.verdict === 'SEAM_COLLISION_HOLD').length,
      ratings: currentEpoch.ratings,
    };
  }

  const ordered = [...events].sort(compareEvents);
  const deltaEvents = ordered.filter((ev) => !sinceEpochSha || ev.baseEpochSha256 !== sinceEpochSha);

  return {
    upToDate: false,
    fromEpochSha256: sinceEpochSha || null,
    toEpochSha256: currentEpoch.epochSha256,
    constitutionSha256: currentEpoch.constitution.manifestSha256,
    newEventsCount: deltaEvents.length,
    newEvents: deltaEvents.map((e) => ({
      eventId: e.eventId,
      kind: e.kind,
      sourceStream: e.sourceStream,
      truthClass: e.truthClass,
      evidenceTier: e.evidenceTier,
      affectedDomains: e.affectedDomains,
      affectedPaths: e.affectedPaths,
    })),
    pendingOwnerRatificationCount: currentEpoch.pendingOwnerRatification.length,
    activeCollisionsCount: currentEpoch.holds.filter((h) => h.verdict === 'SEAM_COLLISION_HOLD').length,
    ratings: currentEpoch.ratings,
  };
}
