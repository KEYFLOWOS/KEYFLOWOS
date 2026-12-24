/**
 * SE-08 (Engine 4 — P2): Top-Level E2E Determinism Gate & Negative Controls (NC-VER-06).
 *
 * Auto-executed pre-install by `.github/workflows/ci-cd.yml` via
 * `scripts/agent-memory/tests/*.spec.mjs` (zero third-party deps, LLM_DISABLED=1).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  E2E_DETERMINISM_SCHEMA,
  evaluateE2eDeterminism,
  scanE2eSourceDeterminism,
  scanTopLevelE2eDirectory,
} from '../../ci/e2e-determinism-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('SE-08 (Engine 4 — P2): Top-Level E2E Determinism Gate & Helper Purity', () => {
  it('enforces shrink-only waitForTimeout & skip baselines and zero .only() across all top-level apps/web/e2e/*.spec.ts', () => {
    const baselinePath = path.join(ROOT, 'architecture', 'E2E-DETERMINISM-BASELINE.json');
    assert.equal(fs.existsSync(baselinePath), true, 'architecture/E2E-DETERMINISM-BASELINE.json must exist');
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    assert.equal(baseline.schema, E2E_DETERMINISM_SCHEMA);

    const live = scanTopLevelE2eDirectory(ROOT);
    assert.ok(live.specsScanned >= 50, `expected >= 50 top-level E2E specs scanned, got ${live.specsScanned}`);

    const verdict = evaluateE2eDeterminism(live, baseline);
    assert.equal(
      verdict.ok,
      true,
      `E2E determinism regressions:\n${verdict.violations.map((v) => v.message).join('\n')}`,
    );
  });

  it('verifies deterministic-wait.ts helper library itself contains zero waitForTimeout or setTimeout sleeps', () => {
    const helperPath = path.join(ROOT, 'apps/web/e2e/helpers/deterministic-wait.ts');
    assert.equal(fs.existsSync(helperPath), true, 'apps/web/e2e/helpers/deterministic-wait.ts must exist');
    const raw = fs.readFileSync(helperPath, 'utf8');
    const res = scanE2eSourceDeterminism('apps/web/e2e/helpers/deterministic-wait.ts', raw);
    assert.equal(res.waitForTimeoutCount, 0);
    assert.equal(res.skipCount, 0);
    assert.equal(res.onlyCount, 0);
    assert.doesNotMatch(raw, /\bsetTimeout\s*\(/);
  });

  it('NC-VER-06: injecting waitForTimeout(), skip(), or only() into a synthetic E2E spec fails closed', () => {
    const skipCall = ['test', '.skip("flaky", () => {})'].join('');
    const onlyCall = ['test', '.only("focused", () => {})'].join('');
    const syntheticSrc = `
      test('demo', async ({ page }) => {
        await page.waitForTimeout(500);
      });
      ${skipCall};
      ${onlyCall};
    `;
    const scanned = scanE2eSourceDeterminism('apps/web/e2e/synthetic.spec.ts', syntheticSrc);
    assert.equal(scanned.waitForTimeoutCount, 1);
    assert.equal(scanned.skipCount, 1);
    assert.equal(scanned.onlyCount, 1);

    const verdict = evaluateE2eDeterminism(
      {
        totals: { waitForTimeoutCount: 1, skipCount: 1, onlyCount: 1 },
        perFile: { 'apps/web/e2e/synthetic.spec.ts': scanned },
      },
      {
        totals: { waitForTimeoutCount: 0, skipCount: 0, onlyCount: 0 },
        perFile: {},
      },
    );
    assert.equal(verdict.ok, false);
    assert.ok(verdict.violations.some((v) => v.code === 'E2E_WAIT_FOR_TIMEOUT_GREW'));
    assert.ok(verdict.violations.some((v) => v.code === 'E2E_SKIP_COUNT_GREW'));
    assert.ok(verdict.violations.some((v) => v.code === 'E2E_FORBIDDEN_ONLY'));
  });
});
