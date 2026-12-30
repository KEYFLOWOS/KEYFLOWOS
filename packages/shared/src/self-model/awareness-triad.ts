/**
 * KEYFLOWOS Wave 9 — Unified Code Self-Awareness, Spatial-Awareness & Temporal-Awareness Engine.
 *
 * Pure zero-dependency TypeScript (browser + Node + NestJS safe, zero LLM calls, LC-D40a).
 * Implements gold-standard algorithms from peer-reviewed literature (clean-room, D-403 compliant):
 *   1. Hybrid Logical Clocks (Kulkarni et al., OPODIS 2014) + W3C Trace Context Level 1 (`traceparent`)
 *   2. Behavioral Git Temporal Coupling & Churn x Complexity Hotspots (Tornhill, *Your Code as a Crime Scene*)
 *   3. Spatial K-Hop Structural+Temporal Blast-Radius & Layer Fitness Functions (Ford et al. / Yamaguchi CPG)
 *   4. Unified Evidence-Backed Awareness Triad Scorecard (Self / Spatial / Temporal, zero fake greens)
 */

import { sha256Hex } from './bitemporal';

/* ─────────────────────────── 1. Hybrid Logical Clocks (HLC) & W3C Trace Context ─────────────────────────── */

export interface HlcTimestamp {
  readonly physicalMs: number;
  readonly logicalCounter: number;
  readonly nodeId: string;
}

export interface W3cTraceContext {
  readonly version: '00';
  readonly traceId: string; // 32 lower hex chars
  readonly spanId: string; // 16 lower hex chars
  readonly flags: string; // 2 hex chars, e.g. '01'
  readonly traceparent: string;
}

const HLC_NODE_RE = /^[A-Za-z0-9._-]{1,48}$/;

function sanitizeNodeId(nodeId: string): string {
  const clean = (nodeId || 'node-0').trim().slice(0, 48);
  return HLC_NODE_RE.test(clean) ? clean : 'node-0';
}

export function createHlc(nodeId: string, initialPhysicalMs = Date.now()): HlcTimestamp {
  return {
    physicalMs: Math.max(0, Math.floor(initialPhysicalMs)),
    logicalCounter: 0,
    nodeId: sanitizeNodeId(nodeId),
  };
}

/**
 * Local causal tick: strictly monotonic even if wall-clock NTP jumps backwards.
 */
export function tickHlc(prev: HlcTimestamp, wallNowMs = Date.now()): HlcTimestamp {
  const wall = Math.max(0, Math.floor(wallNowMs));
  if (wall > prev.physicalMs) {
    return { physicalMs: wall, logicalCounter: 0, nodeId: prev.nodeId };
  }
  return {
    physicalMs: prev.physicalMs,
    logicalCounter: prev.logicalCounter + 1,
    nodeId: prev.nodeId,
  };
}

/**
 * Merges a remote HLC timestamp into the local node clock, guaranteeing
 * `local' > prev` and `local' > remote` (happens-before causality).
 * Fails closed (throws) when remote clock exceeds `maxDriftMs` ahead of wall clock.
 */
export function receiveHlc(
  local: HlcTimestamp,
  remote: HlcTimestamp,
  wallNowMs = Date.now(),
  maxDriftMs = 60_000,
): HlcTimestamp {
  const wall = Math.max(0, Math.floor(wallNowMs));
  if (remote.physicalMs - wall > maxDriftMs) {
    throw new Error(
      `HLC drift guard rejected remote clock (${remote.physicalMs - wall}ms > ${maxDriftMs}ms max drift)`,
    );
  }
  const maxPhys = Math.max(local.physicalMs, remote.physicalMs, wall);
  let nextCounter = 0;
  if (maxPhys === local.physicalMs && maxPhys === remote.physicalMs) {
    nextCounter = Math.max(local.logicalCounter, remote.logicalCounter) + 1;
  } else if (maxPhys === local.physicalMs) {
    nextCounter = local.logicalCounter + 1;
  } else if (maxPhys === remote.physicalMs) {
    nextCounter = remote.logicalCounter + 1;
  }
  return {
    physicalMs: maxPhys,
    logicalCounter: nextCounter,
    nodeId: local.nodeId,
  };
}

export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): -1 | 0 | 1 {
  if (a.physicalMs !== b.physicalMs) return a.physicalMs < b.physicalMs ? -1 : 1;
  if (a.logicalCounter !== b.logicalCounter) return a.logicalCounter < b.logicalCounter ? -1 : 1;
  if (a.nodeId !== b.nodeId) return a.nodeId < b.nodeId ? -1 : 1;
  return 0;
}

export function formatHlc(ts: HlcTimestamp): string {
  const phys = String(Math.max(0, Math.floor(ts.physicalMs))).padStart(15, '0');
  const cnt = Math.max(0, Math.floor(ts.logicalCounter)).toString(16).padStart(4, '0');
  return `${phys}-${cnt}-${ts.nodeId}`;
}

export function parseHlc(raw: string): HlcTimestamp | null {
  const m = /^(\d{1,16})-([0-9a-fA-F]{1,8})-([A-Za-z0-9._-]{1,48})$/.exec(raw.trim());
  if (!m) return null;
  const physicalMs = Number(m[1]);
  const logicalCounter = parseInt(m[2], 16);
  if (!Number.isSafeInteger(physicalMs) || !Number.isSafeInteger(logicalCounter)) return null;
  return { physicalMs, logicalCounter, nodeId: m[3] };
}

export function createW3cTraceparent(traceSeed: string, spanSeed = 'root', sampled = true): W3cTraceContext {
  const traceHash = sha256Hex(`trace:${traceSeed}`);
  const spanHash = sha256Hex(`span:${traceSeed}:${spanSeed}`);
  const traceId = traceHash.slice(0, 32);
  const spanId = spanHash.slice(0, 16);
  const flags = sampled ? '01' : '00';
  return {
    version: '00',
    traceId,
    spanId,
    flags,
    traceparent: `00-${traceId}-${spanId}-${flags}`,
  };
}

export function parseW3cTraceparent(header: string): W3cTraceContext | null {
  const m = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(header.trim().toLowerCase());
  if (!m) return null;
  if (/^0+$/.test(m[1]) || /^0+$/.test(m[2])) return null;
  return {
    version: '00',
    traceId: m[1],
    spanId: m[2],
    flags: m[3],
    traceparent: `00-${m[1]}-${m[2]}-${m[3]}`,
  };
}

/* ─────────────────────────── 2. Behavioral Temporal Coupling & Hotspots (Tornhill) ─────────────────────────── */

export interface GitCommitTouch {
  readonly sha: string;
  readonly author: string;
  readonly timestampIso: string;
  readonly files: readonly string[];
}

export interface StructuralFileEdge {
  readonly from: string;
  readonly to: string;
}

export interface TemporalCouplingPair {
  readonly fileA: string;
  readonly fileB: string;
  readonly coChanges: number;
  readonly changesA: number;
  readonly changesB: number;
  readonly couplingRatio: number; // 0..1
  readonly hiddenCoupling: boolean; // true when co-changed without any structural import edge
}

export interface ChurnComplexityHotspot {
  readonly path: string;
  readonly lines: number;
  readonly churnCommits: number;
  readonly distinctAuthors: number;
  readonly topAuthorShare: number; // 0..1
  readonly busFactorRisk: boolean;
  readonly hotspotScore: number;
}

/**
 * Mines git commit history for temporal co-change coupling.
 * Automatically filters bulk formatting/lockfile commits (> maxFilesPerCommit).
 */
export function computeTemporalCoupling(
  commits: readonly GitCommitTouch[],
  structuralEdges: readonly StructuralFileEdge[] = [],
  options?: {
    minCoChanges?: number;
    minCouplingRatio?: number;
    maxFilesPerCommit?: number;
    limit?: number;
  },
): TemporalCouplingPair[] {
  const minCoChanges = Math.max(2, options?.minCoChanges ?? 3);
  const minCouplingRatio = Math.max(0.1, Math.min(1, options?.minCouplingRatio ?? 0.4));
  const maxFilesPerCommit = Math.max(2, options?.maxFilesPerCommit ?? 40);
  const limit = Math.max(1, options?.limit ?? 50);

  const structuralSet = new Set<string>();
  for (const e of structuralEdges) {
    structuralSet.add(`${e.from}::${e.to}`);
    structuralSet.add(`${e.to}::${e.from}`);
  }

  const fileCounts = new Map<string, number>();
  const pairCounts = new Map<string, { fileA: string; fileB: string; count: number }>();

  for (const c of commits) {
    const uniqueFiles = Array.from(new Set(c.files.map((f) => f.trim()).filter(Boolean))).sort();
    if (uniqueFiles.length < 2 || uniqueFiles.length > maxFilesPerCommit) continue;

    for (const f of uniqueFiles) {
      fileCounts.set(f, (fileCounts.get(f) ?? 0) + 1);
    }

    for (let i = 0; i < uniqueFiles.length; i++) {
      for (let j = i + 1; j < uniqueFiles.length; j++) {
        const a = uniqueFiles[i];
        const b = uniqueFiles[j];
        const key = `${a}::${b}`;
        const existing = pairCounts.get(key);
        if (existing) existing.count += 1;
        else pairCounts.set(key, { fileA: a, fileB: b, count: 1 });
      }
    }
  }

  const results: TemporalCouplingPair[] = [];
  for (const entry of pairCounts.values()) {
    if (entry.count < minCoChanges) continue;
    const changesA = fileCounts.get(entry.fileA) ?? entry.count;
    const changesB = fileCounts.get(entry.fileB) ?? entry.count;
    const denom = Math.max(1, Math.min(changesA, changesB));
    const couplingRatio = Math.round((entry.count / denom) * 1000) / 1000;
    if (couplingRatio < minCouplingRatio) continue;
    const hiddenCoupling = !structuralSet.has(`${entry.fileA}::${entry.fileB}`);
    results.push({
      fileA: entry.fileA,
      fileB: entry.fileB,
      coChanges: entry.count,
      changesA,
      changesB,
      couplingRatio,
      hiddenCoupling,
    });
  }

  results.sort(
    (x, y) =>
      Number(y.hiddenCoupling) - Number(x.hiddenCoupling) ||
      y.coChanges - x.coChanges ||
      y.couplingRatio - x.couplingRatio ||
      x.fileA.localeCompare(y.fileA),
  );

  return results.slice(0, limit);
}

/**
 * Computes Tornhill Churn x Complexity Hotspots and Bus-Factor author concentration.
 */
export function computeChurnComplexityHotspots(
  fileLineMap: ReadonlyMap<string, number>,
  commits: readonly GitCommitTouch[],
  limit = 25,
): ChurnComplexityHotspot[] {
  const churn = new Map<string, number>();
  const authorsByFile = new Map<string, Map<string, number>>();

  for (const c of commits) {
    const author = (c.author || 'unknown').trim().toLowerCase();
    for (const rawFile of new Set(c.files)) {
      const f = rawFile.trim();
      if (!f) continue;
      churn.set(f, (churn.get(f) ?? 0) + 1);
      let aMap = authorsByFile.get(f);
      if (!aMap) {
        aMap = new Map<string, number>();
        authorsByFile.set(f, aMap);
      }
      aMap.set(author, (aMap.get(author) ?? 0) + 1);
    }
  }

  const out: ChurnComplexityHotspot[] = [];
  for (const [filePath, count] of churn.entries()) {
    const lines = fileLineMap.get(filePath) ?? 0;
    if (lines <= 0) continue;
    const aMap = authorsByFile.get(filePath) ?? new Map<string, number>();
    let topCount = 0;
    for (const v of aMap.values()) {
      if (v > topCount) topCount = v;
    }
    const topAuthorShare = count > 0 ? Math.round((topCount / count) * 1000) / 1000 : 1;
    const hotspotScore = Math.round(count * Math.log2(Math.max(2, lines)) * 100) / 100;
    out.push({
      path: filePath,
      lines,
      churnCommits: count,
      distinctAuthors: aMap.size,
      topAuthorShare,
      busFactorRisk: count >= 5 && topAuthorShare >= 0.85,
      hotspotScore,
    });
  }

  out.sort((a, b) => b.hotspotScore - a.hotspotScore || a.path.localeCompare(b.path));
  return out.slice(0, Math.max(1, limit));
}

/* ─────────────────────────── 3. Spatial Blast-Radius & Layer Fitness Functions ─────────────────────────── */

export interface TemporalSpatialBlastRadiusResult {
  readonly targetPaths: string[];
  readonly maxHops: number;
  readonly directDependents: string[];
  readonly transitiveDependents: string[];
  readonly hiddenTemporalPeers: string[];
  readonly impactedConstitutionClauses: string[];
  readonly totalImpactedFiles: number;
  readonly riskTier: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

/**
 * Computes exact K-hop reverse-dependent blast radius combining structural import edges,
 * hidden temporal co-change peers, and bound Constitution clause IDs.
 */
export function computeTemporalSpatialBlastRadius(
  targetPaths: readonly string[],
  structuralEdges: readonly StructuralFileEdge[],
  temporalCouplings: readonly TemporalCouplingPair[],
  clauseBindings: ReadonlyMap<string, readonly string[]> = new Map(),
  maxHops = 3,
): TemporalSpatialBlastRadiusResult {
  const targets = Array.from(new Set(targetPaths.map((t) => t.trim()).filter(Boolean))).sort();
  const targetSet = new Set(targets);

  // Reverse adjacency: if A imports B (`from: A, to: B`), changing B impacts A
  const reverseAdj = new Map<string, string[]>();
  for (const e of structuralEdges) {
    let list = reverseAdj.get(e.to);
    if (!list) {
      list = [];
      reverseAdj.set(e.to, list);
    }
    list.push(e.from);
  }

  const visited = new Set<string>(targets);
  const direct = new Set<string>();
  const transitive = new Set<string>();
  const queue: Array<{ path: string; hop: number }> = targets.map((p) => ({ path: p, hop: 0 }));

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.hop >= maxHops) continue;
    const dependents = reverseAdj.get(curr.path) ?? [];
    for (const dep of dependents) {
      if (visited.has(dep)) continue;
      visited.add(dep);
      if (curr.hop === 0) direct.add(dep);
      else transitive.add(dep);
      queue.push({ path: dep, hop: curr.hop + 1 });
    }
  }

  // Hidden temporal peers (1-hop co-change files not already structurally linked)
  const temporalPeers = new Set<string>();
  for (const pair of temporalCouplings) {
    if (!pair.hiddenCoupling) continue;
    if (targetSet.has(pair.fileA) && !visited.has(pair.fileB)) temporalPeers.add(pair.fileB);
    if (targetSet.has(pair.fileB) && !visited.has(pair.fileA)) temporalPeers.add(pair.fileA);
  }

  const clauseSet = new Set<string>();
  for (const p of [...targets, ...direct, ...transitive, ...temporalPeers]) {
    const clauses = clauseBindings.get(p);
    if (!clauses) continue;
    for (const cid of clauses) clauseSet.add(cid);
  }

  const totalImpactedFiles = direct.size + transitive.size + temporalPeers.size;
  let riskTier: TemporalSpatialBlastRadiusResult['riskTier'] = 'LOW';
  if (totalImpactedFiles >= 25 || clauseSet.size >= 10) riskTier = 'CRITICAL';
  else if (totalImpactedFiles >= 10 || clauseSet.size >= 4) riskTier = 'HIGH';
  else if (totalImpactedFiles >= 3 || temporalPeers.size >= 1 || clauseSet.size >= 1) riskTier = 'MEDIUM';

  return {
    targetPaths: targets,
    maxHops,
    directDependents: Array.from(direct).sort(),
    transitiveDependents: Array.from(transitive).sort(),
    hiddenTemporalPeers: Array.from(temporalPeers).sort(),
    impactedConstitutionClauses: Array.from(clauseSet).sort(),
    totalImpactedFiles,
    riskTier,
  };
}

export interface LayerFitnessViolation {
  readonly ruleId: 'SHARED_NO_APP_IMPORT' | 'WEB_NO_SERVER_IMPORT' | 'SERVER_NO_WEB_IMPORT' | 'CORE_NO_MODULE_IMPORT';
  readonly from: string;
  readonly to: string;
  readonly reason: string;
}

export interface LayerFitnessReport {
  readonly edgesChecked: number;
  readonly violationCount: number;
  readonly passed: boolean;
  readonly violations: LayerFitnessViolation[];
}

/**
 * Evolutionary Architecture Layer-Boundary Fitness Function (Ford, Parsons & Kua).
 */
export function evaluateArchitecturalLayerFitness(edges: readonly StructuralFileEdge[]): LayerFitnessReport {
  const violations: LayerFitnessViolation[] = [];

  for (const e of edges) {
    const from = e.from.replace(/\\/g, '/');
    const to = e.to.replace(/\\/g, '/');

    if (from.startsWith('packages/shared/') && to.startsWith('apps/')) {
      violations.push({
        ruleId: 'SHARED_NO_APP_IMPORT',
        from,
        to,
        reason: 'packages/shared must remain app-agnostic and never import from apps/*',
      });
    } else if (from.startsWith('apps/web/') && to.startsWith('apps/server/')) {
      violations.push({
        ruleId: 'WEB_NO_SERVER_IMPORT',
        from,
        to,
        reason: 'apps/web must communicate via HTTP/API contracts and never import apps/server internals',
      });
    } else if (from.startsWith('apps/server/') && to.startsWith('apps/web/')) {
      violations.push({
        ruleId: 'SERVER_NO_WEB_IMPORT',
        from,
        to,
        reason: 'apps/server must remain headless and never import apps/web UI code',
      });
    } else if (
      from.startsWith('apps/server/src/core/') &&
      to.startsWith('apps/server/src/modules/') &&
      !from.includes('.spec.')
    ) {
      violations.push({
        ruleId: 'CORE_NO_MODULE_IMPORT',
        from,
        to,
        reason: 'apps/server/src/core infrastructure must not depend upward on domain modules',
      });
    }
  }

  return {
    edgesChecked: edges.length,
    violationCount: violations.length,
    passed: violations.length === 0,
    violations,
  };
}

/* ─────────────────────────── 4. Unified Evidence-Backed Awareness Triad Scorecard ─────────────────────────── */

export interface AwarenessTriadSignals {
  readonly hasBitemporalSelfModel: boolean;
  readonly hasConstitutionalRuntimeProbes: boolean;
  readonly hasOrganismDnaImmuneGate: boolean;
  readonly hasCycloneDxSbom: boolean;
  readonly hasSpatialTopologyManifest: boolean;
  readonly has3dSpatialOrganism: boolean;
  readonly hasBlastRadiusAnalyzer: boolean;
  readonly hasLayerFitnessGuard: boolean;
  readonly hasHlcCausalOrdering: boolean;
  readonly hasW3cTraceContext: boolean;
  readonly hasTemporalCouplingAnalysis: boolean;
  readonly hasMonotonicHeartbeatLedgers: boolean;
}

export interface AwarenessTriadScorecard {
  readonly selfAwarenessPct: number;
  readonly spatialAwarenessPct: number;
  readonly temporalAwarenessPct: number;
  readonly overallPct: number;
  readonly missingCapabilities: string[];
}

export function evaluateAwarenessTriadScorecard(signals: AwarenessTriadSignals): AwarenessTriadScorecard {
  const selfChecks: Array<[string, boolean]> = [
    ['bitemporal_self_model', signals.hasBitemporalSelfModel],
    ['constitutional_runtime_probes', signals.hasConstitutionalRuntimeProbes],
    ['organism_dna_immune_gate', signals.hasOrganismDnaImmuneGate],
    ['cyclonedx_sbom_inventory', signals.hasCycloneDxSbom],
  ];
  const spatialChecks: Array<[string, boolean]> = [
    ['spatial_topology_manifest', signals.hasSpatialTopologyManifest],
    ['3d_spatial_code_organism', signals.has3dSpatialOrganism],
    ['k_hop_blast_radius_analyzer', signals.hasBlastRadiusAnalyzer],
    ['architectural_layer_fitness_guard', signals.hasLayerFitnessGuard],
  ];
  const temporalChecks: Array<[string, boolean]> = [
    ['hlc_causal_ordering', signals.hasHlcCausalOrdering],
    ['w3c_trace_context_lineage', signals.hasW3cTraceContext],
    ['git_temporal_coupling_and_hotspots', signals.hasTemporalCouplingAnalysis],
    ['monotonic_heartbeat_ledgers', signals.hasMonotonicHeartbeatLedgers],
  ];

  const pct = (arr: Array<[string, boolean]>) =>
    Math.round((arr.filter(([, ok]) => ok).length / arr.length) * 100);

  const selfAwarenessPct = pct(selfChecks);
  const spatialAwarenessPct = pct(spatialChecks);
  const temporalAwarenessPct = pct(temporalChecks);
  const overallPct = Math.round((selfAwarenessPct + spatialAwarenessPct + temporalAwarenessPct) / 3);
  const missingCapabilities = [...selfChecks, ...spatialChecks, ...temporalChecks]
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

  return {
    selfAwarenessPct,
    spatialAwarenessPct,
    temporalAwarenessPct,
    overallPct,
    missingCapabilities,
  };
}
