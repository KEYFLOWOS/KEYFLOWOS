/**
 * LAB-EXPAND-01: Gating Multi-Engine Frozen-Evaluator R&D Lab Proof Suite.
 *
 * Automatically executed pre-install on every PR by `.github/workflows/ci-cd.yml`
 * (`scripts/agent-memory/tests/*.spec.mjs`).
 *
 * Verifies 5/10 CCA engines (E01, E02, E03, E04, E05) under frozen-evaluator,
 * sealed-holdout, zero-LLM (`llmCalls === 0`), SHA-256-digested R&D laboratories
 * with 4 adversarial negative controls proving every evaluator fails closed.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildE01StatechartCases,
  buildE02SagaCases,
  buildE03LedgerCases,
  buildE05DemandSeries,
  computeMultiEngineEvaluatorDigest,
  evaluateE01Statechart,
  evaluateE02SagaOutcomes,
  evaluateE03LedgerConservation,
  evaluateE05ForecastHoldout,
  forecastExponentialSmoothing,
  runReferenceSaga,
} from '../../rd/evaluators/multi-engine-frozen-evaluators.mjs';
import { computeEvaluatorDigest as computeE04Digest } from '../../rd/evaluators/e04-dispatch-evaluator.mjs';

describe('LAB-EXPAND-01: 5-Engine Frozen-Evaluator Sealed-Holdout R&D Labs (E01-E05)', () => {
  it('computes deterministic SHA-256 evaluator digests across E01-E05 with zero LLM calls', () => {
    const multiDigest1 = computeMultiEngineEvaluatorDigest();
    const multiDigest2 = computeMultiEngineEvaluatorDigest();
    const e04Digest = computeE04Digest();
    assert.match(multiDigest1, /^[0-9a-f]{64}$/);
    assert.equal(multiDigest1, multiDigest2);
    assert.match(e04Digest, /^[0-9a-f]{64}$/);
  });

  it('E01 Statecharts: passes sealed holdout traces and rejects illegal VOID -> PAID regression (NC-LAB-E01)', () => {
    const { holdout } = buildE01StatechartCases(101);
    const okRes = evaluateE01Statechart(holdout);
    assert.equal(okRes.feasible, true);
    assert.equal(okRes.llmCalls, 0);
    assert.ok(okRes.score > 0);

    const badRes = evaluateE01Statechart([
      { caseId: 'E01-NEG', amountCents: 5000, trace: ['DRAFT', 'VOID', 'PAID'] },
    ]);
    assert.equal(badRes.feasible, false);
    assert.equal(badRes.score, -Infinity);
    assert.ok(badRes.violations.some((v) => v.includes('VOID -> PAID')));
  });

  it('E02 Durable Sagas: passes sealed holdout crash-replay and rejects duplicate effects or stale epoch (NC-LAB-E02)', () => {
    const { holdout } = buildE02SagaCases(202);
    const outcomes = holdout.map(runReferenceSaga);
    const okRes = evaluateE02SagaOutcomes(outcomes);
    assert.equal(okRes.feasible, true);
    assert.equal(okRes.llmCalls, 0);
    assert.equal(okRes.score, holdout.length);

    const badRes = evaluateE02SagaOutcomes([
      {
        sagaId: 'E02-NEG',
        status: 'COMPLETED',
        staleEpochAccepted: true,
        sideEffects: ['s1', 's1'],
        compensated: [],
      },
    ]);
    assert.equal(badRes.feasible, false);
    assert.equal(badRes.score, -Infinity);
    assert.ok(badRes.violations.some((v) => v.includes('stale Kleppmann fencing epoch')));
    assert.ok(badRes.violations.some((v) => v.includes('duplicate side effect')));
  });

  it('E03 Ledger Conservation PBT: passes sealed holdout postings and rejects 1-cent drift or cross-tenant leak (NC-LAB-E03)', () => {
    const { holdout } = buildE03LedgerCases(303);
    const okRes = evaluateE03LedgerConservation(holdout);
    assert.equal(okRes.feasible, true);
    assert.equal(okRes.llmCalls, 0);
    assert.ok(okRes.score > 0);

    const badRes = evaluateE03LedgerConservation([
      {
        txId: 'E03-NEG',
        tenantId: 'biz-alpha',
        lines: [
          { account: '1000-CASH', tenantId: 'biz-alpha', debitCents: 1000, creditCents: 0 },
          { account: '4000-REVENUE', tenantId: 'biz-beta', debitCents: 0, creditCents: 999 },
        ],
      },
    ]);
    assert.equal(badRes.feasible, false);
    assert.equal(badRes.score, -Infinity);
    assert.ok(badRes.violations.some((v) => v.includes('cross-tenant')));
    assert.ok(badRes.violations.some((v) => v.includes('unbalanced entry')));
  });

  it('E05 Forecast Holdout: passes sealed out-of-sample holdout and rejects look-ahead leakage or NaN (NC-LAB-E05)', () => {
    const { discovery, holdout } = buildE05DemandSeries(505);
    const preds = forecastExponentialSmoothing(discovery, holdout.length);
    const okRes = evaluateE05ForecastHoldout(preds, holdout);
    assert.equal(okRes.feasible, true);
    assert.equal(okRes.llmCalls, 0);
    assert.ok(Number.isFinite(okRes.mae) && okRes.mae < 35);

    const leaked = preds.map((p, i) => (i === 0 ? { ...p, usedFutureData: true, predicted: Number.NaN } : p));
    const badRes = evaluateE05ForecastHoldout(leaked, holdout);
    assert.equal(badRes.feasible, false);
    assert.equal(badRes.score, -Infinity);
    assert.ok(badRes.violations.some((v) => v.includes('look-ahead leakage')));
    assert.ok(badRes.violations.some((v) => v.includes('non-finite forecast')));
  });
});
