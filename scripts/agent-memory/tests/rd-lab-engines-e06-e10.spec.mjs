/**
 * LAB-EXPAND-02: Gating Frozen-Evaluator R&D Lab Suite for CCA Engines E06–E10.
 *
 * Automatically executed pre-install on every PR by `.github/workflows/ci-cd.yml`
 * (`scripts/agent-memory/tests/*.spec.mjs`).
 *
 * Completes 10/10 CCA engine coverage with deterministic SHA-256 digests,
 * zero LLM calls (`llmCalls === 0`), and 5 adversarial negative controls (`NC-LAB-E06`–`NC-LAB-E10`).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeE06ToE10EvaluatorDigest,
  evaluateE06Simulation,
  evaluateE07Retrieval,
  evaluateE08SpatialAndDocument,
  evaluateE09Homeostasis,
  evaluateE10SynthesizedRule,
  runSeededMonteCarloCashflow,
  runTenantSafeRrfSearch,
  simulateHomeostasisController,
} from '../../rd/evaluators/engines-e06-to-e10-evaluators.mjs';

describe('LAB-EXPAND-02: Frozen Zero-LLM R&D Evaluators for CCA Engines E06–E10 (10/10 Coverage)', () => {
  it('produces deterministic SHA-256 evaluator digest for E06-E10', () => {
    const d1 = computeE06ToE10EvaluatorDigest();
    const d2 = computeE06ToE10EvaluatorDigest();
    assert.match(d1, /^[0-9a-f]{64}$/);
    assert.equal(d1, d2);
  });

  it('E06 Simulation: passes deterministic seeded replay and rejects inverted percentiles/negative wait (NC-LAB-E06)', () => {
    const r1 = runSeededMonteCarloCashflow(606, 200);
    const r2 = runSeededMonteCarloCashflow(606, 200);
    const ok = evaluateE06Simulation(r1, r2);
    assert.equal(ok.feasible, true);
    assert.equal(ok.llmCalls, 0);

    const bad = evaluateE06Simulation({ ...r1, p95: r1.p05 - 10, meanQueueWaitMins: -2 }, r2);
    assert.equal(bad.feasible, false);
    assert.equal(bad.score, -Infinity);
    assert.ok(bad.violations.some((v) => v.includes('percentile ordering')));
    assert.ok(bad.violations.some((v) => v.includes('negative queue wait')));
  });

  it('E07 Hybrid RRF Search: passes tenant-isolated retrieval and rejects cross-tenant leak (NC-LAB-E07)', () => {
    const bm25 = [
      { docId: 'doc-secret', tenantId: 'biz-other' },
      { docId: 'doc-1', tenantId: 'biz-a' },
      { docId: 'doc-2', tenantId: 'biz-a' },
    ];
    const vec = [
      { docId: 'doc-1', tenantId: 'biz-a' },
      { docId: 'doc-secret', tenantId: 'biz-other' },
    ];
    const ranked = runTenantSafeRrfSearch('biz-a', bm25, vec);
    const ok = evaluateE07Retrieval('biz-a', ranked, 'doc-1');
    assert.equal(ok.feasible, true);
    assert.equal(ok.llmCalls, 0);

    const leaked = evaluateE07Retrieval(
      'biz-a',
      [{ docId: 'doc-secret', tenantId: 'biz-other', rrfScore: 0.03 }],
      'doc-1',
    );
    assert.equal(leaked.feasible, false);
    assert.equal(leaked.score, -Infinity);
    assert.ok(leaked.violations.some((v) => v.includes('cross-tenant retrieval leak')));
  });

  it('E08 Spatial & Document: passes WGS-84 Haversine + confidence gating and rejects bypasses (NC-LAB-E08)', () => {
    const pts = [
      { id: 'POS', lat: 10.6549, lon: -61.5019 },
      { id: 'SANDO', lat: 10.2797, lon: -61.4644 },
      { id: 'ARIMA', lat: 10.6374, lon: -61.2823 },
    ];
    const docs = [
      { docId: 'inv-1', confidence: 0.94, needsHumanReview: false },
      { docId: 'inv-2', confidence: 0.52, needsHumanReview: true },
    ];
    const ok = evaluateE08SpatialAndDocument(pts, docs);
    assert.equal(ok.feasible, true);
    assert.equal(ok.llmCalls, 0);

    const bad = evaluateE08SpatialAndDocument(
      [{ id: 'BAD', lat: 95.0, lon: -61.0 }],
      [{ docId: 'inv-low', confidence: 0.42, needsHumanReview: false }],
    );
    assert.equal(bad.feasible, false);
    assert.equal(bad.score, -Infinity);
    assert.ok(bad.violations.some((v) => v.includes('invalid WGS-84')));
    assert.ok(bad.violations.some((v) => v.includes('bypassed needsHumanReview')));
  });

  it('E09 Homeostasis: passes bounded backpressure + breaker trip and rejects failure to open/overflow (NC-LAB-E09)', () => {
    const events = [
      ...Array.from({ length: 10 }, () => ({ type: 'ENQUEUE' })),
      { type: 'OUTCOME', ok: false },
      { type: 'OUTCOME', ok: false },
      { type: 'OUTCOME', ok: false },
      { type: 'OUTCOME', ok: true },
    ];
    const sim = simulateHomeostasisController(events, { openThreshold: 0.5, maxQueueDepth: 8 });
    const ok = evaluateE09Homeostasis(sim, { openThreshold: 0.5, maxQueueDepth: 8 });
    assert.equal(ok.feasible, true);
    assert.equal(ok.llmCalls, 0);
    assert.equal(sim.finalState, 'OPEN');
    assert.equal(sim.rejected, 2);

    const bad = evaluateE09Homeostasis(
      { finalState: 'CLOSED', maxObservedQueue: 12, rejected: 0, failureRate: 0.8 },
      { openThreshold: 0.5, maxQueueDepth: 8 },
    );
    assert.equal(bad.feasible, false);
    assert.equal(bad.score, -Infinity);
    assert.ok(bad.violations.some((v) => v.includes('queue overflow')));
    assert.ok(bad.violations.some((v) => v.includes('failed to open')));
  });

  it('E10 Grammar Synthesis: passes pure bounded rule and rejects eval() injection or spec mismatch (NC-LAB-E10)', () => {
    const pairs = [
      { input: { subtotal: 10000, taxRateBps: 1250 }, expected: 11250 },
      { input: { subtotal: 20000, taxRateBps: 0 }, expected: 20000 },
    ];
    const ok = evaluateE10SynthesizedRule(
      {
        grammarId: 'G-TAX-BPS-V1',
        source: '(i) => i.subtotal + Math.round((i.subtotal * i.taxRateBps) / 10000)',
        evaluate: (i) => i.subtotal + Math.round((i.subtotal * i.taxRateBps) / 10000),
      },
      pairs,
    );
    assert.equal(ok.feasible, true);
    assert.equal(ok.llmCalls, 0);

    const bad = evaluateE10SynthesizedRule(
      {
        grammarId: 'G-TAX-BPS-V1',
        source: 'eval("process.exit(1)")',
        evaluate: () => 0,
      },
      pairs,
    );
    assert.equal(bad.feasible, false);
    assert.equal(bad.score, -Infinity);
    assert.ok(bad.violations.some((v) => v.includes('forbidden token "eval("')));
  });
});
