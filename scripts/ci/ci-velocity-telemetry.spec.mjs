/**
 * CI-SPEED-02E: Tests & negative controls for CI velocity telemetry, Graham LPT
 * EMA timings rebalancer, Wald SPRT flake detector, and read-only nightly workflow.
 *
 * Pure Node 22 built-ins only (runs before `pnpm install` in ci-cd.yml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeShardSkew,
  extractVitestTimings,
  median,
  waldSprtFlakeTest,
} from './ci-velocity-telemetry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WF_REL = '.github/workflows/ci-velocity-telemetry.yml';

describe('CI-SPEED-02E: Self-compounding CI velocity telemetry & Wald SPRT flake radar', () => {
  it('extracts per-file median durations, applies EMA smoothing, and flags slow specs >= 15s', () => {
    const reports = [
      {
        testResults: [
          { name: '/repo/apps/server/test/fast.spec.ts', startTime: 1000, endTime: 2200 },
          { name: '/repo/apps/server/test/slow.integration.test.ts', startTime: 1000, endTime: 21_000 },
        ],
      },
      {
        testResults: [
          { name: '/repo/apps/web/src/ui.test.tsx', startTime: 5000, endTime: 9000 },
          { name: '/repo/apps/web/src/bad.test.tsx', startTime: 9000, endTime: 4000 }, // invalid negative duration ignored
        ],
      },
    ];

    const res = extractVitestTimings(reports, {
      repoRoot: '/repo',
      existingFiles: { 'apps/server/test/fast.spec.ts': 2000 },
      alpha: 0.4,
      slowSpecMs: 15_000,
    });

    // 0.4 * 1200 + 0.6 * 2000 = 480 + 1200 = 1680
    assert.equal(res.files['apps/server/test/fast.spec.ts'], 1680);
    assert.equal(res.files['apps/server/test/slow.integration.test.ts'], 20_000);
    assert.equal(res.files['apps/web/src/ui.test.tsx'], 4000);
    assert.equal('apps/web/src/bad.test.tsx' in res.files, false);
    assert.deepEqual(res.slowSpecs, [{ file: 'apps/server/test/slow.integration.test.ts', durationMs: 20_000 }]);
  });

  it('computes shard makespan skew and flags imbalance > 1.15x', () => {
    const balanced = computeShardSkew([100_000, 105_000, 98_000, 102_000]);
    assert.equal(balanced.needsRebalance, false);
    assert.ok(balanced.skewRatio <= 1.15);

    const skewed = computeShardSkew([667_000, 410_000, 390_000, 385_000]);
    assert.equal(skewed.needsRebalance, true);
    assert.ok(skewed.skewRatio > 1.4);
  });

  it('Wald SPRT classifies healthy, flaky, and uncertain suites and fails closed on invalid parameters', () => {
    // 0 failures in 60 runs => strong evidence for H0 (healthy)
    const healthy = waldSprtFlakeTest({ trials: 60, failures: 0 });
    assert.equal(healthy.verdict, 'HEALTHY');
    assert.ok(healthy.llr <= healthy.lowerBound);

    // 5 failures in 20 runs => strong evidence for H1 (flaky)
    const flaky = waldSprtFlakeTest({ trials: 20, failures: 5 });
    assert.equal(flaky.verdict, 'FLAKY');
    assert.ok(flaky.llr >= flaky.upperBound);

    // 0 failures in 5 runs => not enough evidence yet
    const undecided = waldSprtFlakeTest({ trials: 5, failures: 0 });
    assert.equal(undecided.verdict, 'CONTINUE');

    // Negative controls: invalid inputs must throw
    assert.throws(() => waldSprtFlakeTest({ trials: -1, failures: 0 }), /Invalid trials/);
    assert.throws(() => waldSprtFlakeTest({ trials: 5, failures: 6 }), /Invalid failures/);
    assert.throws(() => waldSprtFlakeTest({ trials: 5, failures: 0, p0: 0.2, p1: 0.1 }), /Invalid SPRT hypotheses/);
    assert.equal(median([10, 30, 20]), 20);
    assert.equal(median([10, 20, 30, 40]), 25);
  });

  it('nightly ci-velocity-telemetry.yml is strictly read-only, pins .nvmrc, and never mutates main directly', () => {
    const wf = fs.readFileSync(path.join(ROOT, WF_REL), 'utf8');
    assert.match(wf, /name:\s*CI Velocity Telemetry/);
    assert.match(wf, /schedule:/);
    assert.match(wf, /node-version-file:\s*\.nvmrc/);
    assert.match(wf, /persist-credentials:\s*false/);
    assert.match(wf, /node\s+scripts\/ci\/ci-velocity-telemetry\.mjs/);
    assert.doesNotMatch(wf, /contents:\s*write/);
    assert.doesNotMatch(wf, /pull-requests:\s*write/);
    assert.doesNotMatch(wf, /\bgit\s+push\b/);
  });
});
