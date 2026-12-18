// ARCH-DAG-02 (LC-D56): Shrink-only circular module SCC, bidirectional pair,
// and forwardRef() architectural fitness ratchet over apps/server/src/modules/.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeTarjanSccs,
  scanNestModulesGraph,
  summarizeModuleAdjacency,
} from './module-dag-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const BASELINE_PATH = resolve(HERE, 'module-dag-baseline.json');

describe('ARCH-DAG-02: NestJS module circular SCC & forwardRef shrink-only ratchet', () => {
  it('enforces shrink-only ceilings on maxSccSize, cyclicModuleCount, bidirectionalPairs, and forwardRefCount', () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
    const live = scanNestModulesGraph(REPO_ROOT);

    assert.ok(live.moduleCount >= 50, `Expected >= 50 NestJS modules scanned, got ${live.moduleCount}`);
    assert.ok(live.totalFiles >= 500, `Expected >= 500 non-test TS files scanned, got ${live.totalFiles}`);

    assert.ok(
      live.maxSccSize <= baseline.maxSccSize,
      `Circular module SCC grew: live=${live.maxSccSize} > baseline=${baseline.maxSccSize}. ` +
        `Break the new cycle instead of raising the baseline (LC-D56 / ARCH-DAG-02).`,
    );
    assert.ok(
      live.cyclicModuleCount <= baseline.cyclicModuleCount,
      `Cyclic module count grew: live=${live.cyclicModuleCount} > baseline=${baseline.cyclicModuleCount}.`,
    );
    assert.ok(
      live.bidirectionalPairCount <= baseline.bidirectionalPairs,
      `Bidirectional module pairs grew: live=${live.bidirectionalPairCount} > baseline=${baseline.bidirectionalPairs}.`,
    );
    assert.ok(
      live.forwardRefCount <= baseline.forwardRefCount,
      `forwardRef() count grew: live=${live.forwardRefCount} > baseline=${baseline.forwardRefCount}.`,
    );
    if (typeof baseline.lakosCcd === 'number') {
      assert.ok(
        live.lakosCcd <= baseline.lakosCcd,
        `Lakos Cumulative Component Dependency (CCD) grew: live=${live.lakosCcd} > baseline=${baseline.lakosCcd}.`,
      );
    }
    if (typeof baseline.circularityIndex === 'number') {
      assert.ok(
        live.circularityIndex <= baseline.circularityIndex,
        `CDFD cycle-edge circularityIndex grew: live=${live.circularityIndex} > baseline=${baseline.circularityIndex}.`,
      );
    }
  });

  it('negative control: Tarjan SCC, Lakos CCD/NCCD, and CDFD circularity fail closed on synthetic cycles', () => {
    const dag = summarizeModuleAdjacency({
      core: [],
      crm: ['core'],
      commerce: ['crm', 'core'],
    });
    assert.equal(dag.maxSccSize, 0);
    assert.equal(dag.cyclicModuleCount, 0);
    assert.equal(dag.bidirectionalPairCount, 0);
    assert.equal(dag.cyclicEdgeCount, 0);
    assert.equal(dag.circularityIndex, 0);
    assert.equal(dag.lakosCcd, 6);
    assert.equal(dag.lakosNccd, 1.2);

    const cyclic = summarizeModuleAdjacency({
      alpha: ['beta'],
      beta: ['alpha', 'gamma'],
      gamma: ['alpha'],
      leaf: ['gamma'],
    });
    assert.equal(cyclic.maxSccSize, 3);
    assert.equal(cyclic.cyclicModuleCount, 3);
    assert.equal(cyclic.bidirectionalPairCount, 1);
    assert.equal(cyclic.cyclicEdgeCount, 4);
    assert.equal(cyclic.circularityIndex, 0.8);
    assert.equal(cyclic.lakosCcd, 13);
    assert.ok(cyclic.lakosNccd > dag.lakosNccd);
    assert.deepEqual(cyclic.bidirectionalPairs, [['alpha', 'beta']]);
    assert.deepEqual(computeTarjanSccs(cyclic.adjacency)[0], ['alpha', 'beta', 'gamma']);
  });
});
