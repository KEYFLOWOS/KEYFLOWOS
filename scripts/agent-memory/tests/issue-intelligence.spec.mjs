/**
 * SE-03 (Engine 2 — P1): Autonomous Issue Materiality, Predictive Risk & Ratchet Slack Gate.
 *
 * Auto-executed pre-install by `.github/workflows/ci-cd.yml` via
 * `scripts/agent-memory/tests/*.spec.mjs` (zero third-party deps, LLM_DISABLED=1).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  EXPOSURE_WEIGHTS,
  ISSUE_INTELLIGENCE_SCHEMA,
  RECURRENCE_WEIGHTS,
  SEVERITY_WEIGHTS,
  compileIssueIntelligence,
  computePredictiveRiskForFile,
  detectRatchetSlack,
  normalizeSystemIssue,
  summarizeParetoMateriality,
} from '../../ci/issue-intelligence-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('SE-03 (Engine 2 — P1): Issue Materiality RPN, Predictive Risk & Ratchet Slack', () => {
  let liveReport;

  before(() => {
    liveReport = compileIssueIntelligence(ROOT, { topN: 25 });
  });

  it('compiles live ISSUE-INTELLIGENCE-LEDGER with honest Pareto materiality, hotspots, and slack findings', () => {
    assert.equal(liveReport.schema, ISSUE_INTELLIGENCE_SCHEMA);
    assert.ok(liveReport.allIssueCount >= 20, 'expected >= 20 tracked non-zero issue categories');
    assert.ok(liveReport.paretoMateriality.totalItemCount > 0);
    assert.ok(liveReport.paretoMateriality.totalRiskPoints > 0);
    assert.ok(
      liveReport.paretoMateriality.materialRiskPct > liveReport.paretoMateriality.materialCountPct,
      'Pareto concentration must hold: material P0+P1 risk % should exceed its raw item count %',
    );
    assert.ok(liveReport.predictedHotspots.length >= 10, 'expected >= 10 predicted runtime hotspot files');

    const ledgerPath = path.join(ROOT, 'architecture', 'ISSUE-INTELLIGENCE-LEDGER.json');
    assert.equal(fs.existsSync(ledgerPath), true, 'architecture/ISSUE-INTELLIGENCE-LEDGER.json must exist');
    const persisted = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    assert.equal(persisted.schema, ISSUE_INTELLIGENCE_SCHEMA);
    assert.ok(persisted.paretoMateriality.totalRiskPoints > 0);
    assert.ok(Array.isArray(persisted.predictedHotspots) && persisted.predictedHotspots.length >= 10);
  });

  it('NC-IMM-01: swallowed catch on a payment/commerce mutating path classifies as P0_CRITICAL or P1_MATERIAL', () => {
    const issue = normalizeSystemIssue({
      id: 'SYN-PAYMENT-SWALLOWED-CATCH',
      category: 'error-handling',
      target: 'apps/server/src/modules/payments/payments.service.ts',
      count: 1,
      severityWeight: SEVERITY_WEIGHTS.RUNTIME_CRASH_SWALLOWED_ROUTE,
      blastRadiusFactor: 4,
      runtimeExposure: EXPOSURE_WEIGHTS.PUBLIC_PAYMENT_OR_ACTIVE_ERROR,
      recurrenceRate: RECURRENCE_WEIGHTS.STATIC_ONLY,
    });
    assert.ok(issue.unitRpn >= 400, `expected RPN >= 400, got ${issue.unitRpn}`);
    assert.ok(
      issue.bucket === 'P0_CRITICAL' || issue.bucket === 'P1_MATERIAL',
      `expected P0/P1 bucket, got ${issue.bucket}`,
    );
  });

  it('NC-IMM-02: unused variable in a .spec.ts file classifies as P3_NOISE (zero alert fatigue)', () => {
    const noise = normalizeSystemIssue({
      id: 'SYN-SPEC-UNUSED-VAR',
      category: 'test-hygiene',
      target: 'apps/server/src/modules/crm/crm.service.spec.ts',
      count: 1,
      severityWeight: SEVERITY_WEIGHTS.HYGIENE_STYLE_TEST,
      blastRadiusFactor: 1,
      runtimeExposure: EXPOSURE_WEIGHTS.TEST_OR_DEV,
      recurrenceRate: RECURRENCE_WEIGHTS.STATIC_ONLY,
    });
    assert.ok(noise.unitRpn < 80, `expected RPN < 80, got ${noise.unitRpn}`);
    assert.equal(noise.bucket, 'P3_NOISE');

    // Pareto check across mixed batch: 1 critical issue outweighs 20 noise warnings
    const critical = normalizeSystemIssue({
      id: 'SYN-TENANT-LEAK',
      count: 1,
      severityWeight: SEVERITY_WEIGHTS.SECURITY_TENANT_MONEY,
      blastRadiusFactor: 6,
      runtimeExposure: EXPOSURE_WEIGHTS.PUBLIC_PAYMENT_OR_ACTIVE_ERROR,
      recurrenceRate: RECURRENCE_WEIGHTS.ACTIVE_RUNTIME,
    });
    const batchNoise = normalizeSystemIssue({
      id: 'SYN-TEST-NOISE',
      count: 20,
      severityWeight: SEVERITY_WEIGHTS.HYGIENE_STYLE_TEST,
      blastRadiusFactor: 1,
      runtimeExposure: EXPOSURE_WEIGHTS.TEST_OR_DEV,
      recurrenceRate: RECURRENCE_WEIGHTS.STATIC_ONLY,
    });
    const pareto = summarizeParetoMateriality([critical, batchNoise]);
    assert.ok(pareto.materialCountPct < 10, `expected material count < 10%, got ${pareto.materialCountPct}%`);
    assert.ok(pareto.materialRiskPct > 90, `expected material risk > 90%, got ${pareto.materialRiskPct}%`);
  });

  it('NC-IMM-03: high-churn high-fix-density >1,000L cyclic file outranks a clean low-churn leaf file', () => {
    const dangerous = computePredictiveRiskForFile({
      lineCount: 2400,
      commits: 12,
      churn: 4800,
      fixCommits: 10,
      inCyclicScc: true,
      forwardRefs: 4,
      explicitAnyCount: 35,
      swallowedCatchCount: 3,
      coChangePartners: 8,
      hasSiblingSpec: false,
    });
    const cleanLeaf = computePredictiveRiskForFile({
      lineCount: 140,
      commits: 2,
      churn: 40,
      fixCommits: 0,
      inCyclicScc: false,
      forwardRefs: 0,
      explicitAnyCount: 0,
      swallowedCatchCount: 0,
      coChangePartners: 0,
      hasSiblingSpec: true,
    });
    assert.ok(dangerous.score >= 650, `expected CRITICAL_HOTSPOT >= 650, got ${dangerous.score}`);
    assert.equal(dangerous.riskBand, 'CRITICAL_HOTSPOT');
    assert.ok(cleanLeaf.score < 100, `expected LOW < 100, got ${cleanLeaf.score}`);
    assert.equal(cleanLeaf.riskBand, 'LOW');
  });

  it('NC-IMM-04: ratchet slack detector flags >=5% slack and stays silent on exact-fit ratchets', () => {
    const findings = detectRatchetSlack([
      { name: 'arch.scc_max_size', ceiling: 48, live: 39 },
      { name: 'lint.web_max_warnings', ceiling: 26, live: 26 },
      { name: 'tiny.slack', ceiling: 100, live: 98 },
    ]);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].name, 'arch.scc_max_size');
    assert.equal(findings[0].slack, 9);
    assert.equal(findings[0].slackPct, 18.8);
    assert.equal(findings[0].action, 'TIGHTEN_RECOMMENDED');
  });
});
