/**
 * SE-05 (Engine 3 — P1): Anti-Monolith & Acyclic Module DAG Prevention Gate & Negative Controls.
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
  CYCLE_CUT_PLAN_SCHEMA,
  MONOLITH_BASELINE_SCHEMA,
  evaluateLayerBoundariesFromSources,
  evaluateMonolithLock,
  evaluateRepoLayerBoundaries,
  scanAllCodeLineCounts,
  solveMfasCycleCuts,
} from '../../ci/anti-monolith-dag-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('SE-05 (Engine 3 — P1): Anti-Monolith, Layer Boundary & MFAS Cycle-Cut Gate', () => {
  it('enforces zero Clean Architecture layer boundary violations across shared, db, and core/ports', () => {
    const violations = evaluateRepoLayerBoundaries(ROOT);
    assert.deepEqual(
      violations,
      [],
      `Layer boundary violations detected:\n${JSON.stringify(violations, null, 2)}`,
    );
  });

  it('enforces <= 500 LOC cap on new files and strict shrink-only lock on MONOLITH-LINE-BASELINES.json', () => {
    const baselinePath = path.join(ROOT, 'architecture', 'MONOLITH-LINE-BASELINES.json');
    assert.equal(fs.existsSync(baselinePath), true, 'architecture/MONOLITH-LINE-BASELINES.json must exist');
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    assert.equal(baseline.schema, MONOLITH_BASELINE_SCHEMA);
    assert.equal(baseline.threshold, 500);

    const liveCounts = scanAllCodeLineCounts(ROOT);
    const lock = evaluateMonolithLock(liveCounts, baseline.files, baseline.threshold);
    assert.equal(
      lock.ok,
      true,
      `Monolith lock violations:\n${lock.violations.map((v) => v.message).join('\n')}`,
    );
  });

  it('verifies SCC-CYCLE-CUT-PLAN.json solves the live NestJS SCC down to a 0-cycle DAG', () => {
    const planPath = path.join(ROOT, 'architecture', 'SCC-CYCLE-CUT-PLAN.json');
    assert.equal(fs.existsSync(planPath), true, 'architecture/SCC-CYCLE-CUT-PLAN.json must exist');
    const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
    assert.equal(plan.schema, CYCLE_CUT_PLAN_SCHEMA);
    assert.equal(plan.mfasPlan.isAcyclicDag, true, 'MFAS plan must achieve 0-cycle DAG');
    assert.equal(plan.mfasPlan.resultingMaxSccSize, 0);
    assert.ok(plan.mfasPlan.totalCutsRequired >= 1);
  });

  it('NC-DAG-01: newly added 501-line TS file fails closed (NEW_FILE_EXCEEDS_500_LOC)', () => {
    const lock = evaluateMonolithLock(
      { 'apps/server/src/modules/crm/new-god-file.service.ts': 501 },
      {},
      500,
    );
    assert.equal(lock.ok, false);
    assert.equal(lock.violations.length, 1);
    assert.equal(lock.violations[0].code, 'NEW_FILE_EXCEEDS_500_LOC');
  });

  it('NC-DAG-02: existing baseline monolith growing by +5 lines fails closed (MONOLITH_GREW)', () => {
    const lock = evaluateMonolithLock(
      { 'apps/server/src/modules/commerce/commerce.service.ts': 7141 },
      { 'apps/server/src/modules/commerce/commerce.service.ts': 7136 },
      500,
    );
    assert.equal(lock.ok, false);
    assert.equal(lock.violations.length, 1);
    assert.equal(lock.violations[0].code, 'MONOLITH_GREW');
    assert.equal(lock.violations[0].delta, 5);
  });

  it('NC-DAG-03: illegal upward layer imports in shared or core/ports fail closed (LAYER_BOUNDARY_VIOLATION)', () => {
    const synthetic = new Map([
      ['packages/shared/src/bad.ts', "import { PrismaService } from '@keyflow/db';\n"],
      ['apps/server/src/core/ports/bad.port.ts', "import { CrmService } from '../../modules/crm/crm.service';\n"],
    ]);
    const violations = evaluateLayerBoundariesFromSources(synthetic);
    assert.equal(violations.length, 2);
    assert.ok(violations.every((v) => v.code === 'LAYER_BOUNDARY_VIOLATION'));
  });

  it('NC-DAG-04: MFAS solver computes minimal cut set yielding 0 cycles on a tangled 5-node cyclic graph', () => {
    const adjacency = {
      a: ['b', 'c'],
      b: ['c', 'd'],
      c: ['a'],
      d: ['e'],
      e: ['d', 'b'],
    };
    const weights = {
      'c->a': 1,
      'e->b': 1,
      'e->d': 1,
      'a->b': 10,
      'b->c': 10,
      'b->d': 10,
      'd->e': 10,
    };
    const plan = solveMfasCycleCuts(adjacency, weights);
    assert.equal(plan.isAcyclicDag, true);
    assert.equal(plan.resultingMaxSccSize, 0);
    assert.ok(plan.totalCutsRequired <= 3, `expected <= 3 cuts, got ${plan.totalCutsRequired}`);
  });
});
