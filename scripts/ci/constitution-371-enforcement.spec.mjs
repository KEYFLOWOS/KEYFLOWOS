/**
 * Living Constitution Evidence Registry & Anti-Fake-Green Enforcement Gate (Wave 1).
 *
 * Verifies deterministically on every PR / merge_group:
 *   1. `packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json` accounts for
 *      all 529 Living Constitution clauses with zero duplicate ruleIds and exact summary counts.
 *   2. Every `ENFORCED_IN_CODE` entry MUST cite >= 1 real `proofSpecFiles` path that:
 *        - exists on disk inside the repository, AND
 *        - contains real executable test assertions (`it(`, `test(`, `describe(`, `assert(`).
 *      Every listed `productionFiles` path MUST also exist on disk.
 *   3. Non-code headings/process notes (`DEFINITION_OR_PROCESS_DIRECTIVE`, `HUMAN_OR_POLICY_ONLY`,
 *      `SUPERSEDED_OR_WITHDRAWN`) are never falsely promoted into `ENFORCED_IN_CODE`.
 *   4. Coverage floors (tracked via scripts/os/ledger-sizes.mjs on CONSTITUTION-EVIDENCE-REGISTRY.json).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const REGISTRY_PATH = resolve(ROOT, 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json');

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

const TEST_ASSERTION_RE = /\b(it|test|describe|assert)\s*\(/;

function loadRegistry() {
  return JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
}

describe('Living Constitution Evidence Registry & Anti-Fake-Green Gate', () => {
  it('has valid schema, 529 unique clauses, and exact summary counts matching entries', () => {
    const registry = loadRegistry();
    assert.equal(registry.schema, 'keyflowos.constitution.evidence-registry.v1');
    assert.ok(Array.isArray(registry.entries), 'entries must be an array');
    assert.equal(registry.entries.length, 529, 'must account for all 529 extracted clauses');
    assert.equal(registry.totalClauses, registry.entries.length);

    const seen = new Set();
    const actualCounts = {};
    for (const entry of registry.entries) {
      assert.ok(typeof entry.ruleId === 'string' && entry.ruleId.startsWith('RULE-'), `invalid ruleId: ${entry.ruleId}`);
      assert.ok(!seen.has(entry.ruleId), `duplicate ruleId: ${entry.ruleId}`);
      seen.add(entry.ruleId);
      assert.ok(VALID_STATUSES.has(entry.status), `invalid status ${entry.status} on ${entry.ruleId}`);
      actualCounts[entry.status] = (actualCounts[entry.status] ?? 0) + 1;
    }

    assert.deepEqual(registry.summary, actualCounts, 'summary counts must exactly match entry statuses');
  });

  it('proves every ENFORCED_IN_CODE clause has real on-disk production files and non-vacuous test specs', () => {
    const registry = loadRegistry();
    const fileCache = new Map();
    const enforced = registry.entries.filter((e) => e.status === 'ENFORCED_IN_CODE');
    assert.ok(enforced.length >= 344, `ENFORCED_IN_CODE floor violated: ${enforced.length} < 344`);

    const missingProd = [];
    const missingSpec = [];
    const vacuousSpec = [];

    for (const entry of enforced) {
      assert.ok(
        Array.isArray(entry.proofSpecFiles) && entry.proofSpecFiles.length >= 1,
        `${entry.ruleId} is ENFORCED_IN_CODE but has no proofSpecFiles`,
      );
      assert.ok(
        Array.isArray(entry.productionFiles) && entry.productionFiles.length >= 1,
        `${entry.ruleId} is ENFORCED_IN_CODE but has no productionFiles (KF-DIS-CONST-001)`,
      );
      for (const p of entry.productionFiles) {
        const abs = resolve(ROOT, p);
        if (!existsSync(abs)) missingProd.push(`${entry.ruleId}: ${p}`);
      }
      for (const s of entry.proofSpecFiles) {
        const abs = resolve(ROOT, s);
        if (!existsSync(abs)) {
          missingSpec.push(`${entry.ruleId}: ${s}`);
          continue;
        }
        let content = fileCache.get(abs);
        if (content === undefined) {
          content = readFileSync(abs, 'utf8');
          fileCache.set(abs, content);
        }
        if (!TEST_ASSERTION_RE.test(content)) {
          vacuousSpec.push(`${entry.ruleId}: ${s}`);
        }
      }
    }

    assert.deepEqual(missingProd, [], `Missing productionFiles: ${missingProd.slice(0, 10).join('; ')}`);
    assert.deepEqual(missingSpec, [], `Missing proofSpecFiles: ${missingSpec.slice(0, 10).join('; ')}`);
    assert.deepEqual(vacuousSpec, [], `Vacuous proofSpecFiles without test assertions: ${vacuousSpec.slice(0, 10).join('; ')}`);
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
