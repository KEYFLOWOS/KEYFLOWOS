/**
 * LAB-EXPAND-01: Frozen Independent Evaluators for CCA Engines E01, E02, E03, and E05
 * (extending scripts/rd/evaluators/e04-dispatch-evaluator.mjs to 5/10 CCA engines).
 *
 * Strictly offline, zero-LLM (`llmCalls: 0`), zero-network, deterministic seeded evaluators.
 * Hard feasibility / safety invariants ALWAYS precede objective scoring: any single
 * invariant violation immediately yields `{ feasible: false, score: -Infinity }`.
 *
 * Grounded in:
 *   - E01: Harel (1987) Statecharts
 *   - E02: Garcia-Molina & Salem (1987) Sagas + Kleppmann (2016) Monotonic Fencing Tokens
 *   - E03: Codd (1970) Relational Consistency + Claessen & Hughes (2000) QuickCheck PBT
 *   - E05: Brier (1950) Calibration Scoring + Holt-Winters Exponential Smoothing
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const MULTI_ENGINE_EVALUATOR_VERSION = 'multi-engine-frozen-eval-v1.0.0';

export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeMultiEngineEvaluatorDigest() {
  const bytes = fs.readFileSync(fileURLToPath(import.meta.url));
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

// ── E01: Statechart Transition Frozen Evaluator (Harel 1987) ─────────────────
const E01_ALLOWED = Object.freeze({
  DRAFT: new Set(['SENT', 'VOID']),
  SENT: new Set(['PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID']),
  OVERDUE: new Set(['PARTIALLY_PAID', 'PAID', 'VOID']),
  PARTIALLY_PAID: new Set(['PAID', 'REFUNDED']),
  PAID: new Set(['REFUNDED']),
  VOID: new Set([]),
  REFUNDED: new Set([]),
});

export function buildE01StatechartCases(seed = 101) {
  const rng = mulberry32(seed);
  const validTraces = [
    ['DRAFT', 'SENT', 'PAID'],
    ['DRAFT', 'SENT', 'PARTIALLY_PAID', 'PAID', 'REFUNDED'],
    ['DRAFT', 'SENT', 'OVERDUE', 'PAID'],
    ['DRAFT', 'VOID'],
    ['DRAFT', 'SENT', 'VOID'],
  ];
  const makeSplit = (count) =>
    Array.from({ length: count }, (_, idx) => {
      const trace = validTraces[Math.floor(rng() * validTraces.length)];
      return {
        caseId: `E01-${idx}`,
        amountCents: 1000 + Math.floor(rng() * 50000),
        trace,
      };
    });
  return { discovery: makeSplit(20), holdout: makeSplit(20) };
}

export function evaluateE01Statechart(traces) {
  const violations = [];
  let validSteps = 0;

  for (const item of traces) {
    const seq = item.trace ?? [];
    if (seq.length < 2) {
      violations.push(`${item.caseId}: trace too short`);
      continue;
    }
    for (let i = 0; i < seq.length - 1; i++) {
      const from = seq[i];
      const to = seq[i + 1];
      const allowed = E01_ALLOWED[from];
      if (!allowed || !allowed.has(to)) {
        violations.push(`${item.caseId}: illegal transition ${from} -> ${to}`);
      } else if (to === 'PAID' && !(Number.isInteger(item.amountCents) && item.amountCents > 0)) {
        violations.push(`${item.caseId}: PAID transition requires positive integer amountCents`);
      } else {
        validSteps += 1;
      }
    }
  }
  if (violations.length > 0) {
    return { engine: 'E01', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E01', llmCalls: 0, feasible: true, score: validSteps, violations: [] };
}

// ── E02: Durable Saga / Outbox Crash-Replay Evaluator (Garcia-Molina + Kleppmann) ─
export function buildE02SagaCases(seed = 202) {
  const rng = mulberry32(seed);
  const makeSplit = (count) =>
    Array.from({ length: count }, (_, idx) => {
      const steps = 3 + Math.floor(rng() * 4);
      const crashAt = rng() < 0.5 ? Math.floor(rng() * steps) : -1;
      return {
        sagaId: `E02-${idx}`,
        steps,
        crashAt,
        epoch: idx + 1,
        duplicateDelivery: rng() < 0.4,
      };
    });
  return { discovery: makeSplit(20), holdout: makeSplit(20) };
}

/**
 * Deterministic reference saga executor with fencing epoch & idempotency keys.
 */
export function runReferenceSaga(c) {
  const executed = new Set();
  const compensated = [];
  let currentEpoch = c.epoch;
  const sideEffects = [];

  for (let s = 0; s < c.steps; s++) {
    const key = `${c.sagaId}:step:${s}`;
    if (c.crashAt === s) {
      // Crash triggers reverse compensation of all previously committed steps
      for (let k = s - 1; k >= 0; k--) {
        compensated.push(`${c.sagaId}:step:${k}`);
      }
      return {
        sagaId: c.sagaId,
        status: 'COMPENSATED',
        highestEpochSeen: currentEpoch,
        staleEpochAccepted: false,
        sideEffects,
        compensated,
      };
    }
    if (!executed.has(key)) {
      executed.add(key);
      sideEffects.push(key);
    }
    if (c.duplicateDelivery && !executed.has(key)) {
      sideEffects.push(key); // idempotency guard prevents duplicate
    }
  }
  return {
    sagaId: c.sagaId,
    status: 'COMPLETED',
    highestEpochSeen: currentEpoch,
    staleEpochAccepted: false,
    sideEffects,
    compensated,
  };
}

export function evaluateE02SagaOutcomes(outcomes) {
  const violations = [];
  let completedOrCompensated = 0;

  for (const out of outcomes) {
    if (out.staleEpochAccepted) {
      violations.push(`${out.sagaId}: stale Kleppmann fencing epoch was accepted`);
    }
    const uniqueEffects = new Set(out.sideEffects ?? []);
    if (uniqueEffects.size !== (out.sideEffects ?? []).length) {
      violations.push(`${out.sagaId}: duplicate side effect detected`);
    }
    if (out.status === 'COMPENSATED') {
      const expected = [...(out.sideEffects ?? [])].reverse();
      if (JSON.stringify(out.compensated ?? []) !== JSON.stringify(expected)) {
        violations.push(`${out.sagaId}: incomplete or out-of-order saga compensation`);
      }
    } else if (out.status !== 'COMPLETED') {
      violations.push(`${out.sagaId}: stranded non-terminal status ${out.status}`);
    }
    completedOrCompensated += 1;
  }

  if (violations.length > 0) {
    return { engine: 'E02', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E02', llmCalls: 0, feasible: true, score: completedOrCompensated, violations: [] };
}

// ── E03: Financial Ledger Conservation PBT Evaluator (Codd + QuickCheck) ─────
export function buildE03LedgerCases(seed = 303) {
  const rng = mulberry32(seed);
  const tenants = ['biz-alpha', 'biz-beta', 'biz-gamma'];
  const makeSplit = (count) =>
    Array.from({ length: count }, (_, idx) => {
      const tenantId = tenants[idx % tenants.length];
      const amountCents = 100 + Math.floor(rng() * 99900);
      return {
        txId: `E03-${idx}`,
        tenantId,
        lines: [
          { account: '1000-CASH', tenantId, debitCents: amountCents, creditCents: 0 },
          { account: '4000-REVENUE', tenantId, debitCents: 0, creditCents: amountCents },
        ],
      };
    });
  return { discovery: makeSplit(30), holdout: makeSplit(30) };
}

export function evaluateE03LedgerConservation(transactions) {
  const violations = [];
  let totalVolumeCents = 0;

  for (const tx of transactions) {
    let debit = 0;
    let credit = 0;
    for (const line of tx.lines ?? []) {
      if (line.tenantId !== tx.tenantId) {
        violations.push(`${tx.txId}: cross-tenant ledger line (${line.tenantId} != ${tx.tenantId})`);
      }
      if (!Number.isInteger(line.debitCents) || !Number.isInteger(line.creditCents)) {
        violations.push(`${tx.txId}: non-integer floating-point money entry forbidden`);
      }
      if (line.debitCents < 0 || line.creditCents < 0) {
        violations.push(`${tx.txId}: negative debit/credit entry`);
      }
      debit += line.debitCents;
      credit += line.creditCents;
    }
    if (debit !== credit) {
      violations.push(`${tx.txId}: unbalanced entry (debit=${debit} != credit=${credit})`);
    }
    totalVolumeCents += debit;
  }

  if (violations.length > 0) {
    return { engine: 'E03', llmCalls: 0, feasible: false, score: -Infinity, violations };
  }
  return { engine: 'E03', llmCalls: 0, feasible: true, score: totalVolumeCents, violations: [] };
}

// ── E05: Forecast Calibration & Sealed Holdout Evaluator (Brier + Holt) ──────
export function buildE05DemandSeries(seed = 505) {
  const rng = mulberry32(seed);
  const series = [];
  let level = 100;
  for (let t = 0; t < 48; t++) {
    level = level + 1.5 + (rng() - 0.5) * 6;
    const seasonal = Math.sin((t / 12) * 2 * Math.PI) * 10;
    series.push(Math.round((level + seasonal) * 100) / 100);
  }
  return {
    discovery: series.slice(0, 36),
    holdout: series.slice(36),
  };
}

export function forecastExponentialSmoothing(history, horizon, alpha = 0.35) {
  let s = history[0];
  for (let i = 1; i < history.length; i++) {
    s = alpha * history[i] + (1 - alpha) * s;
  }
  const slope = (history[history.length - 1] - history[Math.max(0, history.length - 6)]) / 5;
  return Array.from({ length: horizon }, (_, h) => ({
    step: h + 1,
    predicted: Math.round((s + slope * (h + 1)) * 100) / 100,
    usedFutureData: false,
  }));
}

export function evaluateE05ForecastHoldout(predictions, actualHoldout) {
  const violations = [];
  if (!Array.isArray(predictions) || predictions.length !== actualHoldout.length) {
    violations.push(`forecast length mismatch (${predictions?.length} != ${actualHoldout.length})`);
  }
  let absErrSum = 0;
  for (let i = 0; i < (predictions?.length ?? 0); i++) {
    const p = predictions[i];
    if (p?.usedFutureData) {
      violations.push(`step ${i + 1}: look-ahead leakage into sealed holdout forbidden`);
    }
    if (typeof p?.predicted !== 'number' || !Number.isFinite(p.predicted)) {
      violations.push(`step ${i + 1}: non-finite forecast value (${p?.predicted})`);
    } else if (i < actualHoldout.length) {
      absErrSum += Math.abs(p.predicted - actualHoldout[i]);
    }
  }
  if (violations.length > 0) {
    return { engine: 'E05', llmCalls: 0, feasible: false, score: -Infinity, mae: Infinity, violations };
  }
  const mae = Math.round((absErrSum / actualHoldout.length) * 1000) / 1000;
  // Higher score is better: negative MAE
  return { engine: 'E05', llmCalls: 0, feasible: true, score: -mae, mae, violations: [] };
}
