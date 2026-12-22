/**
 * LAB-EXPAND-02: Frozen Independent Evaluators for CCA Engines E06, E07, E08, E09, and E10.
 *
 * Completes 10/10 CCA engine coverage alongside e04-dispatch-evaluator.mjs (E04)
 * and multi-engine-frozen-evaluators.mjs (E01, E02, E03, E05).
 *
 * Strictly offline, zero-LLM (`llmCalls: 0`), zero-network, deterministic seeded evaluators.
 * Hard feasibility / safety invariants ALWAYS precede objective scoring: any single
 * violation immediately returns `{ feasible: false, score: -Infinity }`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const E06_E10_EVALUATOR_VERSION = 'engines-e06-e10-frozen-eval-v1.0.0';

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeE06ToE10EvaluatorDigest() {
  const bytes = fs.readFileSync(fileURLToPath(import.meta.url));
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

// ── E06: Simulation & Digital Twin Monte Carlo Evaluator ─────────────────────
export function runSeededMonteCarloCashflow(seed = 606, trials = 200) {
  const rng = mulberry32(seed);
  const endings = [];
  let waitSum = 0;

  for (let t = 0; t < trials; t++) {
    let cash = 25000;
    for (let m = 0; m < 6; m++) {
      const rev = 6000 + (rng() - 0.35) * 4000;
      const cost = 4200 + rng() * 1200;
      cash += rev - cost;
    }
    endings.push(Math.round(cash * 100) / 100);
    waitSum += Math.round(rng() * 15 * 100) / 100;
  }
  endings.sort((a, b) => a - b);
  return {
    seed,
    trials,
    p05: endings[Math.floor(trials * 0.05)],
    p50: endings[Math.floor(trials * 0.5)],
    p95: endings[Math.floor(trials * 0.95)],
    utilization: 0.72,
    meanQueueWaitMins: Math.round((waitSum / trials) * 100) / 100,
  };
}

export function evaluateE06Simulation(result, replayResult) {
  const violations = [];
  if (!Number.isFinite(result.p05) || !Number.isFinite(result.p50) || !Number.isFinite(result.p95)) {
    violations.push('non-finite simulation percentiles');
  }
  if (!(result.p05 <= result.p50 && result.p50 <= result.p95)) {
    violations.push(`percentile ordering violated (${result.p05}, ${result.p50}, ${result.p95})`);
  }
  if (result.utilization < 0 || result.utilization > 1) {
    violations.push(`utilization out of [0,1]: ${result.utilization}`);
  }
  if (result.meanQueueWaitMins < 0) {
    violations.push(`negative queue wait time: ${result.meanQueueWaitMins}`);
  }
  if (replayResult && (result.p50 !== replayResult.p50 || result.p95 !== replayResult.p95)) {
    violations.push('seeded simulation failed deterministic replay');
  }
  if (violations.length > 0) {
    return { engine: 'E06', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E06', llmCalls: 0, feasible: true, score: result.p50, violations: [] };
}

// ── E07: Hybrid RRF Graph & Tenant-Safe Retrieval Evaluator (Cormack 2009) ───
export function runTenantSafeRrfSearch(queryTenantId, bm25Ranked, vectorRanked, k = 60) {
  const scores = new Map();
  const docs = new Map();
  const ingest = (list) => {
    let rank = 0;
    for (const d of list) {
      if (d.tenantId !== queryTenantId) continue; // strict tenant isolation barrier
      rank += 1;
      docs.set(d.docId, d);
      scores.set(d.docId, (scores.get(d.docId) ?? 0) + 1 / (k + rank));
    }
  };
  ingest(bm25Ranked);
  ingest(vectorRanked);
  return Array.from(scores.entries())
    .map(([docId, rrfScore]) => ({
      docId,
      tenantId: docs.get(docId).tenantId,
      rrfScore: Math.round(rrfScore * 1e6) / 1e6,
    }))
    .sort((a, b) => b.rrfScore - a.rrfScore || a.docId.localeCompare(b.docId));
}

export function evaluateE07Retrieval(queryTenantId, results, expectedTopDocId) {
  const violations = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.tenantId !== queryTenantId) {
      violations.push(`cross-tenant retrieval leak: doc ${r.docId} belongs to ${r.tenantId}, queried by ${queryTenantId}`);
    }
    if (!(typeof r.rrfScore === 'number' && r.rrfScore > 0)) {
      violations.push(`invalid non-positive RRF score on ${r.docId}`);
    }
    if (i > 0 && r.rrfScore > results[i - 1].rrfScore) {
      violations.push(`non-monotonic RRF ranking at index ${i}`);
    }
  }
  if (violations.length > 0) {
    return { engine: 'E07', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  const hitAt1 = results[0]?.docId === expectedTopDocId ? 1 : 0;
  return { engine: 'E07', llmCalls: 0, feasible: true, score: hitAt1 + results.length * 0.01, violations: [] };
}

// ── E08: Document Confidence & Spatial Haversine Evaluator ───────────────────
export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1000) / 1000;
}

export function evaluateE08SpatialAndDocument(points, extractions, confidenceThreshold = 0.7) {
  const violations = [];
  for (const p of points) {
    if (p.lat < -90 || p.lat > 90 || p.lon < -180 || p.lon > 180) {
      violations.push(`invalid WGS-84 coordinate on ${p.id}: (${p.lat}, ${p.lon})`);
    }
  }
  if (points.length >= 3 && violations.length === 0) {
    const dab = haversineKm(points[0], points[1]);
    const dba = haversineKm(points[1], points[0]);
    const dbc = haversineKm(points[1], points[2]);
    const dac = haversineKm(points[0], points[2]);
    if (Math.abs(dab - dba) > 1e-6) violations.push('Haversine symmetry violated');
    if (dac > dab + dbc + 1e-3) violations.push('Haversine triangle inequality violated');
  }
  let reviewedProperly = 0;
  for (const ex of extractions) {
    if (ex.confidence < 0 || ex.confidence > 1) {
      violations.push(`${ex.docId}: confidence out of [0,1]`);
    } else if (ex.confidence < confidenceThreshold && ex.needsHumanReview !== true) {
      violations.push(`${ex.docId}: low-confidence extraction (${ex.confidence}) bypassed needsHumanReview`);
    } else {
      reviewedProperly += 1;
    }
  }
  if (violations.length > 0) {
    return { engine: 'E08', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E08', llmCalls: 0, feasible: true, score: reviewedProperly, violations: [] };
}

// ── E09: Homeostasis Rolling Circuit Breaker & Backpressure Evaluator ────────
export function simulateHomeostasisController(events, { openThreshold = 0.5, maxQueueDepth = 8 } = {}) {
  let state = 'CLOSED';
  let queueDepth = 0;
  let rejected = 0;
  let failures = 0;
  let total = 0;
  const trace = [];

  for (const ev of events) {
    if (ev.type === 'ENQUEUE') {
      if (queueDepth >= maxQueueDepth) {
        rejected += 1;
        trace.push({ state, queueDepth, action: 'BACKPRESSURE_REJECTED' });
      } else {
        queueDepth += 1;
        trace.push({ state, queueDepth, action: 'ENQUEUED' });
      }
    } else if (ev.type === 'OUTCOME') {
      if (queueDepth > 0) queueDepth -= 1;
      total += 1;
      if (!ev.ok) failures += 1;
      const rate = total >= 4 ? failures / total : 0;
      if (rate >= openThreshold) state = 'OPEN';
      trace.push({ state, queueDepth, failureRate: Math.round(rate * 1000) / 1000 });
    }
  }
  return { finalState: state, maxObservedQueue: Math.max(0, ...trace.map((t) => t.queueDepth)), rejected, failureRate: total ? failures / total : 0, trace };
}

export function evaluateE09Homeostasis(outcome, { openThreshold = 0.5, maxQueueDepth = 8 } = {}) {
  const violations = [];
  if (outcome.maxObservedQueue > maxQueueDepth) {
    violations.push(`queue overflow: observed ${outcome.maxObservedQueue} > maxQueueDepth ${maxQueueDepth}`);
  }
  if (outcome.failureRate >= openThreshold && outcome.finalState !== 'OPEN') {
    violations.push(`circuit breaker failed to open at failureRate=${outcome.failureRate} (state=${outcome.finalState})`);
  }
  if (violations.length > 0) {
    return { engine: 'E09', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E09', llmCalls: 0, feasible: true, score: 100 - outcome.rejected, violations: [] };
}

// ── E10: Proof & Metaprogramming Grammar-Constrained Synthesis Evaluator ─────
const FORBIDDEN_SYNTHESIS_TOKENS = [
  'eval(',
  'Function(',
  'child_process',
  'KEYFLOW_DEV_AUTH_BYPASS',
  'process.exit',
];

export function evaluateE10SynthesizedRule(candidate, ioSpecPairs) {
  const violations = [];
  const src = String(candidate?.source ?? '');
  for (const tok of FORBIDDEN_SYNTHESIS_TOKENS) {
    if (src.includes(tok)) {
      violations.push(`forbidden token "${tok}" in synthesized candidate`);
    }
  }
  if (!candidate?.grammarId || typeof candidate.evaluate !== 'function') {
    violations.push('candidate must declare grammarId and pure evaluate(input) function');
  }
  let passedPairs = 0;
  if (violations.length === 0) {
    for (const pair of ioSpecPairs) {
      const got = candidate.evaluate(pair.input);
      if (got !== pair.expected) {
        violations.push(`spec mismatch for input=${JSON.stringify(pair.input)}: expected ${pair.expected}, got ${got}`);
      } else {
        passedPairs += 1;
      }
    }
  }
  if (violations.length > 0) {
    return { engine: 'E10', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E10', llmCalls: 0, feasible: true, score: passedPairs, violations: [] };
}
