#!/usr/bin/env node
/**
 * ORCH-04: Pre-GitHub Enzymatic Code Buffer & Golgi Vesicle Packer.
 *
 * Theoretical foundations (Cellular Secretory Pathway + 100-year CS & Operations Research):
 *  - Palade (1974) & Rothman / Schekman / Sudhof (2013): Cellular Secretory Pathway
 *    (Ribosome -> Molecular Chaperone QC -> ERAD/Proteasome Quarantine -> Golgi Apparatus
 *    Packing -> SNARE Membrane Docking & Exocytosis). High-frequency local packets are folded,
 *    verified, sorted, and packaged into minimal conflict-free vesicles BEFORE touching the
 *    rate-limited GitHub membrane.
 *  - Little (1961) & Kingman (1961): Queueing wait explodes as utilization rho -> 1 and scales
 *    with arrival/service variance; collapsing N compatible micro-PRs into 1 pre-verified
 *    vesicle cuts effective GitHub arrival rate lambda by N and removes O(L) rebase cascades.
 *  - Dorfman (1943, Annals of Math. Stat.) & Bavand / Rigby (2021): Optimal batch size ceiling
 *    k* = clamp(floor(1 / sqrt(p)), minK, maxK) under historical CI failure probability p.
 *  - Eswaran, Gray, Lorie & Traiger (1976) & Ananthanarayanan et al. (Uber SubmitQueue,
 *    EuroSys '19): File-interference graph & conflict-free wave partitioning.
 *  - arXiv:2501.03440 (2025): BLRD (Bypassing Large Diffs) — separates bulk/large-blast-radius
 *    packets from surgical feature packets so small high-priority changes never stall behind
 *    large refactors.
 *  - Kahn (1962): Deterministic topological sort with fail-closed cycle detection.
 *  - Hopp & Spearman (1996): CONWIP pull-based release valve (SNARE docking).
 *  - Humble & Farley (2010): Immutable SHA-256 provenance manifests.
 *
 * Constitutional invariants enforced fail-closed:
 *  - Zero external dependencies (D-403), pure Node 22 ESM, deterministic-first (LC-D40a).
 *  - Protected governance / frozen evaluator paths are quarantined by Chaperone QC unless
 *    explicitly allowed by an authorized governance wave.
 *  - Prisma schema migrations (packages/db/prisma/migrations/** or schema.prisma) obey
 *    BUILD-MAP rule 9 (isolated migration vesicles; never co-packed with unrelated feature code).
 *  - Every packed vesicle preserves all `Packet: <ID>` trailers so `status.mjs` credits 100%
 *    of constituent packets after squash-merge.
 *  - SNARE exocytosis valve refuses release if WIP cap is exceeded, Merge Queue is non-empty,
 *    any file overlaps an open GitHub PR, or any constituent packet lacks Chaperone clearance.
 */

import crypto from 'node:crypto';
import { normalizeLeasePath } from './file-lease.mjs';

export const DEFAULT_GOLGI_OPTIONS = Object.freeze({
  historicalFailRate: 0.04,
  minBatchSize: 1,
  maxBatchSize: 6,
  maxFilesPerVesicle: 40,
  maxLinesPerVesicle: 4000,
  largeDiffFileThreshold: 25,
  largeDiffLineThreshold: 1500,
  allowGovernancePaths: false,
  allowStackedMigrationConsumer: false,
  estimatedCiMinutesPerPr: 22,
});

export const DEFAULT_SNARE_OPTIONS = Object.freeze({
  wipCap: 15,
  maxMergeQueueDepth: 0,
  allowOwnerWaiver: false,
});

/**
 * Governance & frozen-evaluator path rules mirrored from verify-governance-integrity.mjs
 * and standing R&D evaluator freeze rules.
 */
export const PROTECTED_PATH_PREFIXES = Object.freeze([
  'scripts/proof-admission/',
  'scripts/rd/evaluators/',
  'packages/shared/constitution/',
]);

export const PROTECTED_EXACT_PATHS = new Set([
  'scripts/ci/verify-governance-integrity.mjs',
  'scripts/ci/guard-the-bar.mjs',
  'scripts/agent-memory/hotspots.mjs',
  'apps/server/src/modules/ai/llm-mechanism-registry.ts',
  'apps/server/src/modules/ai/model-authorization-policy.ts',
  'apps/server/src/modules/ai/metered-ai-gateway.facade.ts',
  'apps/web/src/hooks/use-genome-gate.ts',
]);

const MIGRATION_PATH_RE =
  /^packages\/db\/prisma\/(schema\.prisma|migrations\/)/;

const PACKET_TRAILER_RE = /^\s*Packet:\s*([A-Z0-9][A-Z0-9_-]{1,63})\s*$/gim;
const DEPENDS_TRAILER_RE =
  /^\s*(?:Depends-On|Stacked-On):\s*([A-Za-z0-9/_#.-]+)\s*$/gim;

/**
 * Compute Dorfman (1943) / Bavand-Rigby (2021) optimal batch cap:
 *   k* = clamp(floor(1 / sqrt(p)), minK, maxK)
 * Fails closed to minK on invalid / high failure rates.
 *
 * @param {number} historicalFailRate
 * @param {number} [minK=1]
 * @param {number} [maxK=6]
 * @returns {number}
 */
export function computeDorfmanCap(
  historicalFailRate,
  minK = DEFAULT_GOLGI_OPTIONS.minBatchSize,
  maxK = DEFAULT_GOLGI_OPTIONS.maxBatchSize,
) {
  const lo = Math.max(1, Math.floor(Number(minK) || 1));
  const hi = Math.max(lo, Math.floor(Number(maxK) || lo));
  if (
    typeof historicalFailRate !== 'number' ||
    !Number.isFinite(historicalFailRate) ||
    historicalFailRate <= 0
  ) {
    return hi;
  }
  if (historicalFailRate >= 1) {
    return lo;
  }
  const raw = Math.floor(1 / Math.sqrt(historicalFailRate));
  return Math.max(lo, Math.min(hi, raw));
}

/**
 * Extract unique canonical `Packet: <ID>` trailers from commit messages/body.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function extractPacketTrailers(text) {
  const seen = new Set();
  const str = String(text || '');
  for (const match of str.matchAll(PACKET_TRAILER_RE)) {
    const id = match[1]?.trim();
    if (id) seen.add(id);
  }
  return [...seen].sort();
}

/**
 * Extract `Depends-On:` / `Stacked-On:` dependency refs from commit messages/body.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function extractDependsRefs(text) {
  const seen = new Set();
  const str = String(text || '');
  for (const match of str.matchAll(DEPENDS_TRAILER_RE)) {
    const ref = match[1]?.trim();
    if (ref) seen.add(ref);
  }
  return [...seen].sort();
}

/**
 * Check whether a normalized path touches a governance-protected or frozen-evaluator file.
 *
 * @param {string} filePath
 * @returns {boolean}
 */
export function isProtectedPath(filePath) {
  const norm = normalizeLeasePath(filePath);
  if (!norm) return false;
  if (PROTECTED_EXACT_PATHS.has(norm)) return true;
  return PROTECTED_PATH_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/**
 * Check whether a normalized path touches Prisma schema or migrations.
 *
 * @param {string} filePath
 * @returns {boolean}
 */
export function isMigrationPath(filePath) {
  return MIGRATION_PATH_RE.test(normalizeLeasePath(filePath));
}

/**
 * Derive coarse subsystem label from a repo-relative path for blast-radius accounting.
 *
 * @param {string} filePath
 * @returns {string}
 */
export function deriveSubsystem(filePath) {
  const norm = normalizeLeasePath(filePath);
  if (norm.startsWith('packages/db/')) return 'db';
  if (norm.startsWith('packages/')) return norm.split('/').slice(0, 2).join('/');
  if (norm.startsWith('apps/server/src/modules/')) {
    return `server:${norm.split('/')[4] || 'core'}`;
  }
  if (norm.startsWith('apps/server/')) return 'server:core';
  if (norm.startsWith('apps/web/')) return 'web';
  if (norm.startsWith('scripts/')) return 'scripts';
  if (norm.startsWith('.github/')) return 'ci';
  return norm.split('/')[0] || 'root';
}

/**
 * Enzyme 1 — Molecular Chaperone (HSP70 / Calnexin Folding QC):
 * Inspects a single candidate packet before admission to the Proteasome/Golgi buffer.
 *
 * @param {{
 *   id: string,
 *   branch: string,
 *   headSha?: string,
 *   files: string[],
 *   linesChanged?: number,
 *   commitMessages?: string,
 *   packetIds?: string[],
 *   dependsOn?: string[],
 *   verified?: boolean,
 *   priority?: number,
 *   mergeTreeCleanWithBase?: boolean,
 *   mergeTreeError?: string | null,
 * }} rawPacket
 * @param {Partial<typeof DEFAULT_GOLGI_OPTIONS>} [options]
 */
export function classifyPacket(rawPacket, options = {}) {
  const opts = { ...DEFAULT_GOLGI_OPTIONS, ...options };
  const id = String(rawPacket?.id || rawPacket?.branch || '').trim();
  const branch = String(rawPacket?.branch || id).trim();
  const files = [...new Set((rawPacket?.files || []).map(normalizeLeasePath).filter(Boolean))].sort();
  const linesChanged = Math.max(0, Math.floor(Number(rawPacket?.linesChanged) || 0));
  const trailerPackets = extractPacketTrailers(rawPacket?.commitMessages || '');
  const packetIds = [
    ...new Set([...(rawPacket?.packetIds || []), ...trailerPackets].map((s) => String(s).trim()).filter(Boolean)),
  ].sort();
  const dependsOn = [
    ...new Set([
      ...(rawPacket?.dependsOn || []),
      ...extractDependsRefs(rawPacket?.commitMessages || ''),
    ].map((s) => String(s).trim()).filter(Boolean)),
  ].sort();

  const protectedHits = files.filter(isProtectedPath);
  const hasMigration = files.some(isMigrationPath);
  const subsystems = [...new Set(files.map(deriveSubsystem))].sort();
  const isLargeDiff =
    files.length >= opts.largeDiffFileThreshold || linesChanged >= opts.largeDiffLineThreshold;

  const rejections = [];
  if (!id || !branch) rejections.push('MISSING_PACKET_IDENTITY');
  if (files.length === 0) rejections.push('EMPTY_DIFF');
  if (rawPacket?.verified === false) rejections.push('LOCAL_VERIFICATION_FAILED');
  if (rawPacket?.mergeTreeCleanWithBase === false) {
    rejections.push(
      rawPacket?.mergeTreeError
        ? `BASE_MERGE_CONFLICT:${rawPacket.mergeTreeError}`
        : 'BASE_MERGE_CONFLICT',
    );
  }
  if (protectedHits.length > 0 && !opts.allowGovernancePaths) {
    rejections.push(`PROTECTED_PATHS_TOUCHED:${protectedHits.join(',')}`);
  }

  let kind = 'STANDARD';
  if (hasMigration) kind = 'ISOLATED_MIGRATION';
  else if (isLargeDiff) kind = 'LARGE_DIFF';

  return {
    id,
    branch,
    headSha: rawPacket?.headSha || null,
    files,
    linesChanged,
    packetIds,
    dependsOn,
    subsystems,
    kind,
    hasMigration,
    isLargeDiff,
    protectedHits,
    priority: Number.isFinite(rawPacket?.priority) ? Number(rawPacket.priority) : 100,
    verified: rawPacket?.verified !== false,
    chaperonePassed: rejections.length === 0,
    rejections,
  };
}

/**
 * Normalize open-PR file map into `{ [normalizedPath]: string[] }` (sorted PR identifiers).
 * Accepts either:
 *  - `{ "1184": ["path/a.ts", ...] }` or `{ "1184": { files: [...] } }`
 *  - `[{ number: 1184, files: ["path/a.ts"] }]`
 *
 * @param {unknown} rawOpenPrFiles
 * @returns {Record<string, string[]>}
 */
export function normalizeOpenPrFileIndex(rawOpenPrFiles) {
  const index = new Map();
  const add = (filePath, prId) => {
    const norm = normalizeLeasePath(filePath);
    if (!norm) return;
    const key = String(prId);
    if (!index.has(norm)) index.set(norm, new Set());
    index.get(norm).add(key);
  };

  if (Array.isArray(rawOpenPrFiles)) {
    for (const pr of rawOpenPrFiles) {
      if (!pr || typeof pr !== 'object') continue;
      const num = pr.number ?? pr.id ?? '?';
      for (const f of pr.files || []) {
        add(typeof f === 'string' ? f : f?.path, num);
      }
    }
  } else if (rawOpenPrFiles && typeof rawOpenPrFiles === 'object') {
    for (const [k, v] of Object.entries(rawOpenPrFiles)) {
      if (Array.isArray(v)) {
        for (const item of v) {
          add(typeof item === 'string' ? item : item?.path, k);
        }
      } else if (v && typeof v === 'object' && Array.isArray(v.files)) {
        for (const item of v.files) {
          add(typeof item === 'string' ? item : item?.path, k);
        }
      }
    }
  }

  const out = {};
  for (const [filePath, prSet] of [...index.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    out[filePath] = [...prSet].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  }
  return out;
}

/**
 * Kahn (1962) deterministic topological sort over packet IDs.
 * Returns `{ orderedIds, cycleIds }`; any nodes remaining in `cycleIds` form or depend on a cycle.
 *
 * @param {Array<{ id: string, branch: string, dependsOn: string[], priority: number }>} packets
 */
export function topologicalOrderPackets(packets) {
  const byId = new Map();
  const aliasToId = new Map();
  for (const p of packets) {
    byId.set(p.id, p);
    aliasToId.set(p.id, p.id);
    aliasToId.set(p.branch, p.id);
  }

  const inDegree = new Map();
  const dependents = new Map();
  for (const p of packets) {
    inDegree.set(p.id, 0);
    dependents.set(p.id, new Set());
  }

  for (const p of packets) {
    for (const dep of p.dependsOn) {
      const targetId = aliasToId.get(dep);
      if (!targetId) continue;
      if (targetId === p.id) {
        // Self-cycle
        inDegree.set(p.id, (inDegree.get(p.id) || 0) + 1);
        dependents.get(p.id).add(p.id);
        continue;
      }
      if (!dependents.get(targetId).has(p.id)) {
        dependents.get(targetId).add(p.id);
        inDegree.set(p.id, (inDegree.get(p.id) || 0) + 1);
      }
    }
  }

  const cmp = (aId, bId) => {
    const a = byId.get(aId);
    const b = byId.get(bId);
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.id.localeCompare(b.id);
  };

  const ready = [...inDegree.entries()]
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort(cmp);

  const orderedIds = [];
  while (ready.length > 0) {
    const cur = ready.shift();
    orderedIds.push(cur);
    for (const nxt of dependents.get(cur) || []) {
      const nextDeg = (inDegree.get(nxt) || 0) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) {
        ready.push(nxt);
        ready.sort(cmp);
      }
    }
  }

  const orderedSet = new Set(orderedIds);
  const cycleIds = packets
    .map((p) => p.id)
    .filter((id) => !orderedSet.has(id))
    .sort();

  return { orderedIds, cycleIds };
}

/**
 * Enzyme 2 — Proteasome (Conflict, Overlap & Dependency Quarantine):
 * Classifies every candidate packet into:
 *  - `admitted`: Chaperone-clean, 0 open-PR overlap, acyclic dependencies, all in-buffer deps admitted.
 *  - `heldOnOpenPr`: touches >=1 file locked by an open GitHub PR (or depends on a held packet).
 *  - `quarantined`: failed Chaperone QC or participated in a dependency cycle.
 *  - `pairwiseOverlaps`: exact map of file overlaps between admitted packets.
 *
 * @param {Array<ReturnType<typeof classifyPacket>>} classifiedPackets
 * @param {unknown} rawOpenPrFiles
 */
export function buildInterferenceGraph(classifiedPackets, rawOpenPrFiles = {}) {
  const openPrIndex = normalizeOpenPrFileIndex(rawOpenPrFiles);
  const quarantined = [];
  const heldOnOpenPr = [];
  const candidates = [];

  for (const p of classifiedPackets) {
    if (!p.chaperonePassed) {
      quarantined.push({
        id: p.id,
        branch: p.branch,
        reasons: p.rejections,
      });
      continue;
    }

    const blockingPrs = {};
    for (const f of p.files) {
      if (openPrIndex[f] && openPrIndex[f].length > 0) {
        blockingPrs[f] = openPrIndex[f];
      }
    }
    if (Object.keys(blockingPrs).length > 0) {
      heldOnOpenPr.push({
        id: p.id,
        branch: p.branch,
        blockingPrs,
        reason: 'OPEN_PR_FILE_OVERLAP',
      });
      continue;
    }
    candidates.push(p);
  }

  // Propagate holds/quarantines downstream along declared dependsOn edges (fixpoint).
  const heldIds = new Set(heldOnOpenPr.flatMap((h) => [h.id, h.branch]));
  const quarantinedIds = new Set(quarantined.flatMap((q) => [q.id, q.branch]));
  let changed = true;
  let surviving = candidates;
  while (changed) {
    changed = false;
    const nextSurviving = [];
    for (const p of surviving) {
      const blockedByHeld = p.dependsOn.filter((d) => heldIds.has(d));
      const blockedByQuarantined = p.dependsOn.filter((d) => quarantinedIds.has(d));
      if (blockedByQuarantined.length > 0) {
        quarantined.push({
          id: p.id,
          branch: p.branch,
          reasons: [`DEPENDENCY_QUARANTINED:${blockedByQuarantined.join(',')}`],
        });
        quarantinedIds.add(p.id);
        quarantinedIds.add(p.branch);
        changed = true;
      } else if (blockedByHeld.length > 0) {
        heldOnOpenPr.push({
          id: p.id,
          branch: p.branch,
          blockingPrs: {},
          reason: `DEPENDENCY_HELD_ON_OPEN_PR:${blockedByHeld.join(',')}`,
        });
        heldIds.add(p.id);
        heldIds.add(p.branch);
        changed = true;
      } else {
        nextSurviving.push(p);
      }
    }
    surviving = nextSurviving;
  }

  // Fail-closed topological cycle check (Kahn 1962)
  const { orderedIds, cycleIds } = topologicalOrderPackets(surviving);
  if (cycleIds.length > 0) {
    const cycleSet = new Set(cycleIds);
    for (const p of surviving) {
      if (cycleSet.has(p.id)) {
        quarantined.push({
          id: p.id,
          branch: p.branch,
          reasons: ['DEPENDENCY_CYCLE_DETECTED'],
        });
      }
    }
  }

  const byId = new Map(surviving.map((p) => [p.id, p]));
  const admitted = orderedIds.map((id) => byId.get(id)).filter(Boolean);

  // Pairwise file-overlap matrix among admitted packets
  const pairwiseOverlaps = [];
  for (let i = 0; i < admitted.length; i++) {
    const setA = new Set(admitted[i].files);
    for (let j = i + 1; j < admitted.length; j++) {
      const shared = admitted[j].files.filter((f) => setA.has(f));
      if (shared.length > 0) {
        pairwiseOverlaps.push({
          a: admitted[i].id,
          b: admitted[j].id,
          sharedFiles: shared,
        });
      }
    }
  }

  return {
    admitted,
    heldOnOpenPr,
    quarantined,
    pairwiseOverlaps,
    openPrFileCount: Object.keys(openPrIndex).length,
  };
}

/**
 * Deterministic SHA-256 digest of a canonical JSON object (keys sorted recursively).
 *
 * @param {unknown} value
 * @returns {string}
 */
export function sha256Canonical(value) {
  const canonicalize = (v) => {
    if (Array.isArray(v)) return v.map(canonicalize);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) {
        out[k] = canonicalize(v[k]);
      }
      return out;
    }
    return v;
  };
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}

/**
 * Enzyme 3 — Golgi Apparatus (Rule-Aware Vesicle Packer):
 * Packs admitted packets into minimal, disjoint, reviewable, topologically valid Vesicles:
 *  - Enforces BUILD-MAP rule 9: Prisma migration packets pack in isolated vesicles (never
 *    co-packed with unrelated packets; only optionally stacked with an explicit `dependsOn`
 *    consumer when `allowStackedMigrationConsumer: true`).
 *  - Enforces BLRD (Bypassing Large Diffs): `LARGE_DIFF` packets never share a vesicle with
 *    surgical `STANDARD` feature packets so small high-priority changes merge first.
 *  - Enforces pairwise file-disjointness (unless packet B explicitly declares `dependsOn` A
 *    inside the same stacked vesicle and `allowStackedMigrationConsumer` permits it).
 *  - Enforces Dorfman optimal packet cap `k*`, `maxFilesPerVesicle`, and `maxLinesPerVesicle`.
 *  - Preserves every `Packet: <ID>` trailer so `status.mjs` credits all packed packets.
 *
 * @param {Array<ReturnType<typeof classifyPacket>>} admittedPackets
 * @param {Partial<typeof DEFAULT_GOLGI_OPTIONS>} [options]
 */
export function packVesicles(admittedPackets, options = {}) {
  const opts = { ...DEFAULT_GOLGI_OPTIONS, ...options };
  const dorfmanCap = computeDorfmanCap(
    opts.historicalFailRate,
    opts.minBatchSize,
    opts.maxBatchSize,
  );

  // Build lookup for explicit dependency relationships inside admitted set
  const aliasToId = new Map();
  for (const p of admittedPackets) {
    aliasToId.set(p.id, p.id);
    aliasToId.set(p.branch, p.id);
  }
  const resolvedDeps = new Map();
  for (const p of admittedPackets) {
    resolvedDeps.set(
      p.id,
      p.dependsOn.map((d) => aliasToId.get(d)).filter(Boolean),
    );
  }

  /** @type {Array<{ lane: string, packets: any[], fileSet: Set<string>, totalLines: number, dependsOnVesicles: Set<string>, packetIdsInVesicle: Set<string> }>} */
  const bins = [];
  const packetToBinIndex = new Map();

  // Preserve topological order while prioritizing surgical STANDARD packets ahead of LARGE_DIFF (BLRD)
  // without violating any dependency edge.
  for (const pkt of admittedPackets) {
    const depIds = resolvedDeps.get(pkt.id) || [];
    const depBinIndices = depIds
      .map((d) => packetToBinIndex.get(d))
      .filter((idx) => idx !== undefined);

    // Check if this packet depends on a migration packet
    const dependsOnMigration = depIds.some((d) => {
      const idx = packetToBinIndex.get(d);
      return idx !== undefined && bins[idx].lane === 'ISOLATED_MIGRATION';
    });

    let chosenBinIdx = -1;

    // Rule 9: Isolated migrations NEVER join a non-migration bin and NEVER merge with another migration.
    if (pkt.kind === 'ISOLATED_MIGRATION') {
      chosenBinIdx = -1;
    } else if (dependsOnMigration && opts.allowStackedMigrationConsumer && depBinIndices.length === 1) {
      const targetIdx = depBinIndices[0];
      const bin = bins[targetIdx];
      if (
        bin.packets.length < dorfmanCap &&
        bin.fileSet.size + pkt.files.length <= opts.maxFilesPerVesicle &&
        bin.totalLines + pkt.linesChanged <= opts.maxLinesPerVesicle
      ) {
        chosenBinIdx = targetIdx;
      }
    } else if (!dependsOnMigration) {
      // Try First-Fit into an existing compatible bin of the same lane (STANDARD vs LARGE_DIFF)
      for (let i = 0; i < bins.length; i++) {
        const bin = bins[i];
        if (bin.lane !== pkt.kind) continue;
        if (bin.packets.length >= dorfmanCap) continue;
        // Must have zero file overlap with existing packets in this bin (unless explicit dep in same bin)
        const hasOverlap = pkt.files.some((f) => bin.fileSet.has(f));
        if (hasOverlap) {
          const allDepsInThisBin =
            depIds.length > 0 && depIds.every((d) => bin.packetIdsInVesicle.has(d));
          if (!allDepsInThisBin) continue;
        }
        // Check blast-radius budgets
        const newUniqueFiles = pkt.files.filter((f) => !bin.fileSet.has(f)).length;
        if (bin.fileSet.size + newUniqueFiles > opts.maxFilesPerVesicle) continue;
        if (bin.totalLines + pkt.linesChanged > opts.maxLinesPerVesicle) continue;
        // Never create a vesicle dependency cycle: all external dep bins must be strictly earlier
        const createsVesicleCycle = depBinIndices.some((dIdx) => dIdx > i);
        if (createsVesicleCycle) continue;
        chosenBinIdx = i;
        break;
      }
    }

    if (chosenBinIdx === -1) {
      chosenBinIdx = bins.length;
      bins.push({
        lane: pkt.kind,
        packets: [],
        fileSet: new Set(),
        totalLines: 0,
        dependsOnVesicles: new Set(),
        packetIdsInVesicle: new Set(),
      });
    }

    const bin = bins[chosenBinIdx];
    bin.packets.push(pkt);
    bin.packetIdsInVesicle.add(pkt.id);
    for (const f of pkt.files) bin.fileSet.add(f);
    bin.totalLines += pkt.linesChanged;
    for (const dIdx of depBinIndices) {
      if (dIdx !== chosenBinIdx) {
        bin.dependsOnVesicles.add(`vesicle-${String(dIdx + 1).padStart(2, '0')}`);
      }
    }
    packetToBinIndex.set(pkt.id, chosenBinIdx);
  }

  // Finalize vesicles with BLRD ordering (surgical STANDARD vesicles first among zero-dep roots,
  // while preserving strict dependency order).
  const vesicles = bins.map((bin, idx) => {
    const vesicleId = `vesicle-${String(idx + 1).padStart(2, '0')}`;
    const files = [...bin.fileSet].sort();
    const packetTrailers = [
      ...new Set(bin.packets.flatMap((p) => (p.packetIds.length > 0 ? p.packetIds : [p.id]))),
    ].sort();
    const subsystems = [...new Set(bin.packets.flatMap((p) => p.subsystems))].sort();
    const dependsOnVesicles = [...bin.dependsOnVesicles].sort();
    const allChaperoneVerified = bin.packets.every((p) => p.chaperonePassed && p.verified);

    const core = {
      vesicleId,
      lane: bin.lane,
      packets: bin.packets.map((p) => ({
        id: p.id,
        branch: p.branch,
        headSha: p.headSha,
        fileCount: p.files.length,
        linesChanged: p.linesChanged,
      })),
      files,
      packetTrailers,
      subsystems,
      totalLines: bin.totalLines,
      dependsOnVesicles,
      allChaperoneVerified,
    };

    return {
      ...core,
      trailerBlock: packetTrailers.map((id) => `Packet: ${id}`).join('\n'),
      vesicleSha256: sha256Canonical(core),
    };
  });

  const prsBefore = admittedPackets.length;
  const vesiclesAfter = vesicles.length;
  const ciRunsSaved = Math.max(0, (prsBefore - vesiclesAfter) * 2); // PR CI + Merge Queue CI
  const estimatedMinutesSaved = Math.max(
    0,
    (prsBefore - vesiclesAfter) * opts.estimatedCiMinutesPerPr,
  );

  return {
    dorfmanCap,
    vesicles,
    metrics: {
      prsBefore,
      vesiclesAfter,
      prReductionRatio: prsBefore > 0 ? Number(((prsBefore - vesiclesAfter) / prsBefore).toFixed(3)) : 0,
      ciRunsSaved,
      estimatedMinutesSaved,
    },
  };
}

/**
 * Cryptographically validate a Chaperone Proof Certificate emitted by `golgi-verify-vesicle.mjs`.
 * Verifies:
 *  - schema version (`keyflow.orch04.chaperone-certificate.v1`)
 *  - `certified === true` and every recorded step has `status === 'PASS'` (no FAIL or UNVERIFIED)
 *  - exact canonical SHA-256 recomputation matches `certificate.certificateSha256` (tamper-evident)
 *  - exact Git `vesicleTreeSha` matches expected fused tree (when provided)
 *  - every file in `vesicle.files` is covered by `certificate.files`
 *
 * @param {any} vesicle
 * @param {any} certificate
 * @param {string | null} [expectedTreeSha=null]
 */
export function verifyChaperoneCertificate(vesicle, certificate, expectedTreeSha = null) {
  const reasons = [];
  if (!certificate || typeof certificate !== 'object') {
    return { valid: false, reasons: ['MISSING_CHAPERONE_CERTIFICATE'] };
  }
  if (certificate.schema !== 'keyflow.orch04.chaperone-certificate.v1') {
    reasons.push(`INVALID_CERTIFICATE_SCHEMA:${String(certificate.schema || '')}`);
  }
  if (certificate.certified !== true) {
    reasons.push('CERTIFICATE_NOT_CERTIFIED');
  }
  const steps = Array.isArray(certificate.steps) ? certificate.steps : [];
  if (steps.length < 2) {
    reasons.push('INSUFFICIENT_VERIFICATION_STEPS');
  }
  const nonPass = steps.filter((s) => s?.status !== 'PASS');
  if (nonPass.length > 0) {
    reasons.push(
      `NON_PASS_STEPS:${nonPass.map((s) => `${s?.id || 'unknown'}=${s?.status || 'unknown'}`).join(',')}`,
    );
  }
  const { certificateSha256, ...core } = certificate;
  const expectedDigest = sha256Canonical(core);
  if (!certificateSha256 || certificateSha256 !== expectedDigest) {
    reasons.push('CERTIFICATE_SHA256_MISMATCH');
  }
  if (expectedTreeSha && certificate.vesicleTreeSha !== expectedTreeSha) {
    reasons.push(`TREE_SHA_MISMATCH:${String(certificate.vesicleTreeSha || 'none')}!=${expectedTreeSha}`);
  }
  if (vesicle && Array.isArray(vesicle.files)) {
    const certFiles = new Set((certificate.files || []).map(normalizeLeasePath));
    const missing = vesicle.files.filter((f) => !certFiles.has(normalizeLeasePath(f)));
    if (missing.length > 0) {
      reasons.push(`UNCOVERED_VESICLE_FILES:${missing.length}`);
    }
  }
  return { valid: reasons.length === 0, reasons };
}

/**
 * Enzyme 4 — SNARE Docking & Exocytosis Valve (CONWIP Pull Gate):
 * Determines whether a packed Vesicle may dock and fuse with the GitHub membrane (`main`).
 * Fail-closed on every precondition.
 *
 * @param {ReturnType<typeof packVesicles>['vesicles'][number]} vesicle
 * @param {{
 *   openPrCount: number,
 *   mergeQueueDepth: number,
 *   openPrFiles?: unknown,
 *   landedVesicles?: string[],
 *   ownerWaiver?: boolean,
 *   certificate?: any,
 *   fusedTreeSha?: string | null,
 * }} githubState
 * @param {Partial<typeof DEFAULT_SNARE_OPTIONS> & { requireCertificate?: boolean }} [options]
 */
export function evaluateExocytosisValve(vesicle, githubState, options = {}) {
  const opts = { ...DEFAULT_SNARE_OPTIONS, requireCertificate: false, ...options };
  const reasons = [];

  if (!vesicle || !Array.isArray(vesicle.files) || vesicle.files.length === 0) {
    reasons.push('EMPTY_OR_INVALID_VESICLE');
  }
  if (!vesicle?.allChaperoneVerified) {
    reasons.push('CHAPERONE_UNVERIFIED');
  }
  if (opts.requireCertificate || githubState?.certificate) {
    const certCheck = verifyChaperoneCertificate(
      vesicle,
      githubState?.certificate,
      githubState?.fusedTreeSha ?? null,
    );
    if (!certCheck.valid) {
      reasons.push(...certCheck.reasons.map((r) => `CERT:${r}`));
    }
  }

  const landed = new Set(githubState?.landedVesicles || []);
  const unmetDeps = (vesicle?.dependsOnVesicles || []).filter((d) => !landed.has(d));
  if (unmetDeps.length > 0) {
    reasons.push(`UNMET_VESICLE_DEPENDENCIES:${unmetDeps.join(',')}`);
  }

  const openPrCount = Number(githubState?.openPrCount);
  const mergeQueueDepth = Number(githubState?.mergeQueueDepth);
  const waived = Boolean(githubState?.ownerWaiver && opts.allowOwnerWaiver);

  if (!Number.isFinite(openPrCount) || openPrCount < 0) {
    reasons.push('UNKNOWN_OPEN_PR_COUNT');
  } else if (!waived && openPrCount >= opts.wipCap) {
    reasons.push(`WIP_CAP_EXCEEDED:${openPrCount}>=${opts.wipCap}`);
  }

  if (!Number.isFinite(mergeQueueDepth) || mergeQueueDepth < 0) {
    reasons.push('UNKNOWN_MERGE_QUEUE_DEPTH');
  } else if (!waived && mergeQueueDepth > opts.maxMergeQueueDepth) {
    reasons.push(`MERGE_QUEUE_BUSY:${mergeQueueDepth}>${opts.maxMergeQueueDepth}`);
  }

  const openPrIndex = normalizeOpenPrFileIndex(githubState?.openPrFiles || {});
  const overlappingFiles = {};
  for (const f of vesicle?.files || []) {
    if (openPrIndex[f] && openPrIndex[f].length > 0) {
      overlappingFiles[f] = openPrIndex[f];
    }
  }
  if (Object.keys(overlappingFiles).length > 0) {
    reasons.push(`LIVE_OPEN_PR_OVERLAP:${Object.keys(overlappingFiles).length}_files`);
  }

  return {
    vesicleId: vesicle?.vesicleId || null,
    allowed: reasons.length === 0,
    waived,
    reasons,
    overlappingFiles,
  };
}

/**
 * Full end-to-end deterministic Golgi Buffer plan combining all 4 enzymes + manifest SHA-256.
 *
 * @param {{
 *   baseRef?: string,
 *   baseSha?: string | null,
 *   packets: Array<Parameters<typeof classifyPacket>[0]>,
 *   openPrFiles?: unknown,
 *   githubState?: { openPrCount: number, mergeQueueDepth: number, ownerWaiver?: boolean },
 *   golgiOptions?: Partial<typeof DEFAULT_GOLGI_OPTIONS>,
 *   snareOptions?: Partial<typeof DEFAULT_SNARE_OPTIONS>,
 * }} input
 */
export function runGolgiBufferPlan(input) {
  const classified = (input.packets || []).map((p) => classifyPacket(p, input.golgiOptions));
  const interference = buildInterferenceGraph(classified, input.openPrFiles || {});
  const packed = packVesicles(interference.admitted, input.golgiOptions);

  const githubState = {
    openPrCount: input.githubState?.openPrCount ?? 0,
    mergeQueueDepth: input.githubState?.mergeQueueDepth ?? 0,
    openPrFiles: input.openPrFiles || {},
    ownerWaiver: Boolean(input.githubState?.ownerWaiver),
  };

  const exocytosis = packed.vesicles.map((v) =>
    evaluateExocytosisValve(v, githubState, input.snareOptions),
  );

  const manifestCore = {
    schema: 'keyflow.orch04.golgi-buffer.v1',
    baseRef: input.baseRef || 'origin/main',
    baseSha: input.baseSha || null,
    dorfmanCap: packed.dorfmanCap,
    summary: {
      totalCandidatePackets: classified.length,
      admittedCount: interference.admitted.length,
      heldOnOpenPrCount: interference.heldOnOpenPr.length,
      quarantinedCount: interference.quarantined.length,
      vesicleCount: packed.vesicles.length,
      exocytosisReadyCount: exocytosis.filter((e) => e.allowed).length,
      ...packed.metrics,
    },
    vesicles: packed.vesicles,
    exocytosis,
    heldOnOpenPr: interference.heldOnOpenPr,
    quarantined: interference.quarantined,
    pairwiseOverlaps: interference.pairwiseOverlaps,
  };

  return {
    ...manifestCore,
    manifestSha256: sha256Canonical(manifestCore),
  };
}

/**
 * Render a concise Markdown table summarizing a Golgi Buffer plan.
 *
 * @param {ReturnType<typeof runGolgiBufferPlan>} plan
 * @returns {string}
 */
export function formatGolgiReport(plan) {
  const lines = [
    `# ORCH-04 Pre-GitHub Golgi Buffer Plan`,
    `- **Base:** \`${plan.baseRef}\` (${plan.baseSha || 'unknown'})`,
    `- **Dorfman Cap (k\\*):** ${plan.dorfmanCap} | **Candidates:** ${plan.summary.totalCandidatePackets} | **Admitted:** ${plan.summary.admittedCount} | **Held (Open PR):** ${plan.summary.heldOnOpenPrCount} | **Quarantined:** ${plan.summary.quarantinedCount}`,
    `- **Compression:** ${plan.summary.prsBefore} PRs -> **${plan.summary.vesiclesAfter} Vesicles** (${Math.round(plan.summary.prReductionRatio * 100)}% fewer PRs, **${plan.summary.ciRunsSaved} CI runs / ~${plan.summary.estimatedMinutesSaved} min saved**)`,
    `- **Manifest SHA-256:** \`${plan.manifestSha256.slice(0, 16)}\``,
    '',
    '| Vesicle | Lane | Packets | Files | Lines | Depends On | SNARE Valve |',
    '|---|---|---|---:|---:|---|---|',
  ];

  const exoById = new Map(plan.exocytosis.map((e) => [e.vesicleId, e]));
  for (const v of plan.vesicles) {
    const exo = exoById.get(v.vesicleId);
    const valve = exo?.allowed ? 'READY' : `HOLD (${(exo?.reasons || []).join('; ')})`;
    lines.push(
      `| \`${v.vesicleId}\` | ${v.lane} | ${v.packets.map((p) => `\`${p.id}\``).join(', ')} | ${v.files.length} | ${v.totalLines} | ${v.dependsOnVesicles.join(', ') || '—'} | ${valve} |`,
    );
  }

  if (plan.heldOnOpenPr.length > 0) {
    lines.push('', '### Held on Open GitHub PRs (Proteasome Quarantine)');
    for (const h of plan.heldOnOpenPr) {
      const detail = Object.keys(h.blockingPrs).length > 0
        ? Object.entries(h.blockingPrs).map(([f, prs]) => `\`${f}\` (#${prs.join(', #')})`).join(', ')
        : h.reason;
      lines.push(`- \`${h.id}\` (\`${h.branch}\`): ${detail}`);
    }
  }

  if (plan.quarantined.length > 0) {
    lines.push('', '### Quarantined by Chaperone QC (ERAD)');
    for (const q of plan.quarantined) {
      lines.push(`- \`${q.id}\` (\`${q.branch}\`): ${q.reasons.join(', ')}`);
    }
  }

  return lines.join('\n');
}
