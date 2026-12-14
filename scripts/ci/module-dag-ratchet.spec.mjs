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
  });

  it('negative control: Tarjan SCC and bidirectional detector fail closed on synthetic cycles', () => {
    const dag = summarizeModuleAdjacency({
      core: [],
      crm: ['core'],
      commerce: ['crm', 'core'],
    });
    assert.equal(dag.maxSccSize, 0);
    assert.equal(dag.cyclicModuleCount, 0);
    assert.equal(dag.bidirectionalPairCount, 0);

    const cyclic = summarizeModuleAdjacency({
      alpha: ['beta'],
      beta: ['alpha', 'gamma'],
      gamma: ['alpha'],
      leaf: ['gamma'],
    });
    assert.equal(cyclic.maxSccSize, 3);
    assert.equal(cyclic.cyclicModuleCount, 3);
    assert.equal(cyclic.bidirectionalPairCount, 1);
    assert.deepEqual(cyclic.bidirectionalPairs, [['alpha', 'beta']]);
    assert.deepEqual(computeTarjanSccs(cyclic.adjacency)[0], ['alpha', 'beta', 'gamma']);
  });
});
