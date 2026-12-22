/**
 * Living Constitution Evidence Registry & Anti-Fake-Green Enforcement Gate (Wave 1 -> Wave B v2).
 *
 * Verifies deterministically on every PR / merge_group:
 *   1. `packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json` accounts for
 *      all 563 Living Constitution clauses (v2 schema) with zero duplicate ruleIds,
 *      valid enforceabilityClass & proofDepth fields, and exact summary counts.
 *   2. Every `ENFORCED_IN_CODE` entry MUST cite >= 1 real executable `productionFiles` path
 *      (NEVER JSON/YAML-only paper-green citations), verified exported `symbolAnchors`
 *      present inside those files, and >= 1 non-vacuous `proofSpecFiles` path containing
 *      real test assertions.
 *   3. `POLICY-PACK.json` stays 100% reconciled with `CONSTITUTION-EVIDENCE-REGISTRY.json`
 *      (exact 563 total clauses, 0 unbridged delta, >= 9 mandatory Layer-2 executablePolicies).
 *   4. Locks `UNENFORCED_CODE_LAW` and `PARTIALLY_ENFORCED` permanently at ZERO.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const REGISTRY_PATH = resolve(ROOT, 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json');
const POLICY_PACK_PATH = resolve(ROOT, 'packages/shared/constitution/POLICY-PACK.json');

const VALID_STATUSES = new Set([
  'ENFORCED_IN_CODE',
  'ENFORCED_ON_ORCHESTRATION_PLANE',
  'PARTIALLY_ENFORCED',
  'UNENFORCED_CODE_LAW',
  'DEFERRED_POST_V1',
  'DEFINITION_OR_PROCESS_DIRECTIVE',
  'HUMAN_OR_POLICY_ONLY',
  'SUPERSEDED_OR_WITHDRAWN',
]);

const VALID_ENFORCEABILITY_CLASSES = new Set([
  'deterministic_runtime',
  'deterministic_ci',
  'db_rls',
  'agent_harness',
  'probabilistic_eval',
  'human_judgment',
]);

const VALID_PROOF_DEPTHS = new Set([
  'P1_PRESENCE',
  'P2_STRUCTURAL_AST',
  'P3_BEHAVIORAL_UNIT',
  'P4_INTEGRATION_DB',
  'P5_LIVE_RUNTIME_PROBE',
  'N/A_NON_CODE',
]);

const TEST_ASSERTION_RE = /\b(it|test|describe|assert)\s*\(/;
const EXECUTABLE_OR_SCHEMA_RE = /\.(ts|tsx|js|mjs|sh|py|prisma|sql)$/;

function loadRegistry() {
  return JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
}

function loadPolicyPack() {
  return JSON.parse(readFileSync(POLICY_PACK_PATH, 'utf8'));
}

describe('Living Constitution Evidence Registry & Anti-Fake-Green Gate (563 Clauses v2)', () => {
  it('has valid v2 schema, 563 unique clauses, valid metadata, and exact summary counts', () => {
    const registry = loadRegistry();
    assert.equal(registry.schema, 'keyflowos.constitution.evidence-registry.v1');
    assert.equal(registry.schemaVersion, '2.0.0', 'registry must declare schemaVersion 2.0.0');
    assert.ok(Array.isArray(registry.entries), 'entries must be an array');
    assert.equal(registry.entries.length, 563, 'must account for all 563 extracted clauses');
    assert.equal(registry.totalClauses, registry.entries.length);

    const seen = new Set();
    const actualCounts = {};
    for (const entry of registry.entries) {
      assert.ok(typeof entry.ruleId === 'string' && entry.ruleId.startsWith('RULE-'), `invalid ruleId: ${entry.ruleId}`);
      assert.ok(!seen.has(entry.ruleId), `duplicate ruleId: ${entry.ruleId}`);
      seen.add(entry.ruleId);
      assert.ok(VALID_STATUSES.has(entry.status), `invalid status ${entry.status} on ${entry.ruleId}`);
      assert.ok(
        VALID_ENFORCEABILITY_CLASSES.has(entry.enforceabilityClass),
        `invalid enforceabilityClass ${entry.enforceabilityClass} on ${entry.ruleId}`,
      );
      assert.ok(
        VALID_PROOF_DEPTHS.has(entry.proofDepth),
        `invalid proofDepth ${entry.proofDepth} on ${entry.ruleId}`,
      );
      assert.ok(
        typeof entry.policyRuleId === 'string' && entry.policyRuleId.startsWith('LC-'),
        `missing policyRuleId on ${entry.ruleId}`,
      );
      actualCounts[entry.status] = (actualCounts[entry.status] ?? 0) + 1;
    }

    assert.deepEqual(registry.summary, actualCounts, 'summary counts must exactly match entry statuses');
  });

  it('proves every ENFORCED_IN_CODE clause has executable code/schema files, verified symbolAnchors, zero JSON-only claims, and non-vacuous specs', () => {
    const registry = loadRegistry();
    const fileCache = new Map();
    const readCached = (abs) => {
      let c = fileCache.get(abs);
      if (c === undefined) {
        c = readFileSync(abs, 'utf8');
        fileCache.set(abs, c);
      }
      return c;
    };

    const enforced = registry.entries.filter((e) => e.status === 'ENFORCED_IN_CODE');
    assert.ok(enforced.length >= 348, `ENFORCED_IN_CODE floor violated: ${enforced.length} < 348`);

    const missingProd = [];
    const jsonOnlyPaperGreen = [];
    const missingSpec = [];
    const vacuousSpec = [];
    const brokenAnchors = [];

    for (const entry of enforced) {
      assert.ok(
        Array.isArray(entry.proofSpecFiles) && entry.proofSpecFiles.length >= 1,
        `${entry.ruleId} is ENFORCED_IN_CODE but has no proofSpecFiles`,
      );
      assert.ok(
        Array.isArray(entry.productionFiles) && entry.productionFiles.length >= 1,
        `${entry.ruleId} is ENFORCED_IN_CODE but has no productionFiles (KF-DIS-CONST-001)`,
      );
      assert.notEqual(
        entry.proofDepth,
        'P1_PRESENCE',
        `${entry.ruleId} cannot remain at P1_PRESENCE while claiming ENFORCED_IN_CODE`,
      );

      const hasExecutable = entry.productionFiles.some((p) => EXECUTABLE_OR_SCHEMA_RE.test(p));
      if (!hasExecutable) {
        jsonOnlyPaperGreen.push(`${entry.ruleId}: ${entry.productionFiles.join(', ')}`);
      }

      for (const p of entry.productionFiles) {
        const abs = resolve(ROOT, p);
        if (!existsSync(abs)) missingProd.push(`${entry.ruleId}: ${p}`);
      }

      for (const anchor of entry.symbolAnchors ?? []) {
        const hashIdx = anchor.lastIndexOf('#');
        if (hashIdx <= 0) {
          brokenAnchors.push(`${entry.ruleId}: malformed anchor ${anchor}`);
          continue;
        }
        const rel = anchor.slice(0, hashIdx);
        const sym = anchor.slice(hashIdx + 1);
        const abs = resolve(ROOT, rel);
        if (!existsSync(abs) || !readCached(abs).includes(sym)) {
          brokenAnchors.push(`${entry.ruleId}: symbol ${sym} missing in ${rel}`);
        }
      }

      for (const s of entry.proofSpecFiles) {
        const abs = resolve(ROOT, s);
        if (!existsSync(abs)) {
          missingSpec.push(`${entry.ruleId}: ${s}`);
          continue;
        }
        if (!TEST_ASSERTION_RE.test(readCached(abs))) {
          vacuousSpec.push(`${entry.ruleId}: ${s}`);
        }
      }
    }

    assert.deepEqual(missingProd, [], `Missing productionFiles: ${missingProd.slice(0, 10).join('; ')}`);
    assert.deepEqual(
      jsonOnlyPaperGreen,
      [],
      `JSON/YAML-only paper-green ENFORCED_IN_CODE clauses forbidden: ${jsonOnlyPaperGreen.slice(0, 10).join('; ')}`,
    );
    assert.deepEqual(brokenAnchors, [], `Broken symbolAnchors: ${brokenAnchors.slice(0, 10).join('; ')}`);
    assert.deepEqual(missingSpec, [], `Missing proofSpecFiles: ${missingSpec.slice(0, 10).join('; ')}`);
    assert.deepEqual(vacuousSpec, [], `Vacuous proofSpecFiles without test assertions: ${vacuousSpec.slice(0, 10).join('; ')}`);
  });

  it('keeps POLICY-PACK.json 100% reconciled with CONSTITUTION-EVIDENCE-REGISTRY.json (GAP-005)', () => {
    const registry = loadRegistry();
    const pack = loadPolicyPack();
    assert.equal(pack.schemaVersion, '2.0.0');
    assert.equal(pack.rulesLedgerSummary.totalExtractedClauses, registry.totalClauses);
    assert.equal(pack.rulesLedgerSummary.atlasCoordinationWatermark, 563);
    assert.equal(pack.rulesLedgerSummary.unbridgedDeltaCount, 0);
    assert.deepEqual(pack.rulesLedgerSummary.byStatus, registry.summary);
    assert.ok(Array.isArray(pack.executablePolicies) && pack.executablePolicies.length >= 9);
    const ids = new Set(pack.executablePolicies.map((p) => p.id));
    for (const reqId of [
      'LC-NO-FALSE-GREEN',
      'LC-NO-GOVERNANCE-TAMPER',
      'LC-D40A-DETERMINISTIC-FIRST',
      'LC-EG011-STRICT-TENANT-RLS',
      'LC-D239-HUMAN-ONLY-DEPLOY',
      'LC-LIFECYCLE-12-STEP',
    ]) {
      assert.ok(ids.has(reqId), `POLICY-PACK.json missing mandatory executable policy ${reqId}`);
    }
  });

  it('locks UNENFORCED_CODE_LAW and PARTIALLY_ENFORCED permanently at ZERO (100% active V1 coverage)', () => {
    const registry = loadRegistry();
    const unenforced = registry.entries.filter((e) => e.status === 'UNENFORCED_CODE_LAW');
    assert.equal(
      unenforced.length,
      0,
      `UNENFORCED_CODE_LAW must remain 0, found ${unenforced.length}: ${unenforced.map((e) => e.ruleId).join(', ')}`,
    );
    const partial = registry.entries.filter((e) => e.status === 'PARTIALLY_ENFORCED');
    assert.equal(
      partial.length,
      0,
      `PARTIALLY_ENFORCED must remain 0, found ${partial.length}: ${partial.map((e) => e.ruleId).join(', ')}`,
    );
  });
});
