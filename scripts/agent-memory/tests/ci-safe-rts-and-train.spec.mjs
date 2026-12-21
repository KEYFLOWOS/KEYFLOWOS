import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyChangedPaths,
  computeConstructiveCacheKey,
} from '../../ci/safe-rts.mjs';
import {
  packConflictFreeWaves,
  planBatchStop4Bisection,
  computeFacfCulpritPosterior,
} from '../../orchestration/merge-train-planner.mjs';

test('CI-SAFE-RTS-01 & Merge Train Planner (RD-DOSSIER-003)', async (t) => {
  await t.test('NC-RTS-FAIL-CLOSED: merge_group, push, empty diff, shared foundations, and unknown paths ALWAYS force runAll=true', () => {
    assert.equal(classifyChangedPaths(['docs/readme.md'], { eventName: 'merge_group' }).runAll, true);
    assert.equal(classifyChangedPaths(['docs/readme.md'], { eventName: 'push' }).runAll, true);
    assert.equal(classifyChangedPaths([], { eventName: 'pull_request' }).runAll, true);
    assert.equal(classifyChangedPaths(['packages/db/prisma/schema.prisma']).runAll, true);
    assert.equal(classifyChangedPaths(['packages/shared/src/index.ts']).runAll, true);
    assert.equal(classifyChangedPaths(['.github/workflows/ci-cd.yml']).runAll, true);
    assert.equal(classifyChangedPaths(['pnpm-lock.yaml']).runAll, true);
    assert.equal(classifyChangedPaths(['apps/web/pnpm-lock.yaml']).runAll, true);
    assert.equal(classifyChangedPaths(['apps/web/package-lock.json']).runAll, true);
    assert.equal(classifyChangedPaths(['apps/compute-engine/requirements.txt']).runAll, true);
    assert.equal(classifyChangedPaths(['scripts/ci/verify-vitest-shards.mjs']).runAll, true);
    assert.equal(classifyChangedPaths(['brand-new-top-level/foo.ts']).runAll, true);
  });

  await t.test('NC-RTS-PARTITION: scoped PRs activate only impacted lanes while keeping script specs always on', () => {
    const webOnly = classifyChangedPaths(['apps/web/src/app/page.tsx']);
    assert.equal(webOnly.runAll, false);
    assert.equal(webOnly.runWeb, true);
    assert.equal(webOnly.runE2e, true);
    assert.equal(webOnly.runServer, false);
    assert.equal(webOnly.runPython, false);
    assert.equal(webOnly.runScriptSpecs, true);

    const serverOnly = classifyChangedPaths(['apps/server/src/modules/crm/crm.service.ts']);
    assert.equal(serverOnly.runAll, false);
    assert.equal(serverOnly.runServer, true);
    assert.equal(serverOnly.runDast, true);
    assert.equal(serverOnly.runWeb, false);
    assert.equal(serverOnly.runE2e, false);

    const docsOnly = classifyChangedPaths(['architecture/rd-atlas/dossiers/RD-DOSSIER-003-MERGE-QUEUE-SPECULATIVE-CI.json']);
    assert.equal(docsOnly.runAll, false);
    assert.equal(docsOnly.runServer, false);
    assert.equal(docsOnly.runWeb, false);
    assert.equal(docsOnly.runE2e, false);
    assert.equal(docsOnly.runDast, false);
    assert.equal(docsOnly.runScriptSpecs, true);
  });

  await t.test('Constructive cache key is deterministic and invalidates on any input mutation', () => {
    const base = {
      lockHash: 'aaa111',
      schemaHash: 'bbb222',
      tsconfigHash: 'ccc333',
      nodeVersion: '22.23.4',
      lane: 'server-tsc',
    };
    const k1 = computeConstructiveCacheKey(base);
    const k2 = computeConstructiveCacheKey({ ...base });
    const kSchema = computeConstructiveCacheKey({ ...base, schemaHash: 'bbb223' });
    assert.equal(k1, k2);
    assert.notEqual(k1, kSchema);
    assert.throws(() => computeConstructiveCacheKey({ ...base, schemaHash: '' }), TypeError);
  });

  await t.test('NC-SPECULATION-ZERO-OVERLAP: Uber Speculation Graph + BLRD packs disjoint waves and bypasses large diffs', () => {
    const largeFiles = Array.from({ length: 25 }, (_, i) => `apps/server/src/big-${i}.ts`);
    const waves = packConflictFreeWaves(
      [
        { number: 101, files: largeFiles, createdAtMs: 1000 },
        { number: 102, files: ['apps/web/src/a.tsx'], createdAtMs: 2000 },
        { number: 103, files: ['apps/web/src/b.tsx'], createdAtMs: 3000 },
        { number: 104, files: ['apps/web/src/a.tsx'], createdAtMs: 4000 }, // overlaps #102
      ],
      { maxBatchSize: 5, largeDiffThresholdFiles: 15 },
    );

    // BLRD: small non-overlapping PRs #102 and #103 pack into Wave 1 ahead of large #101;
    // #104 overlaps #102 so it MUST be isolated into Wave 2.
    assert.ok(waves[0].prs.includes(102));
    assert.ok(waves[0].prs.includes(103));
    assert.ok(!waves[0].prs.includes(104), 'Overlapping PR #104 must never share a wave with #102');
    assert.equal(waves[0].prs[0], 102, 'Small diff #102 must bypass large diff #101 (BLRD)');
    assert.ok(waves[1].prs.includes(104));
  });

  await t.test('NC-BATCHSTOP4-ISOLATION: bisects >4 in halves and splits <=4 into singletons', () => {
    const eight = planBatchStop4Bisection([1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(eight.action, 'BISECT_HALVES');
    assert.deepEqual(eight.nextBatches, [[1, 2, 3, 4], [5, 6, 7, 8]]);

    const four = planBatchStop4Bisection([1, 2, 3, 4]);
    assert.equal(four.action, 'BATCHSTOP4_SINGLETON_SPLIT');
    assert.deepEqual(four.nextBatches, [[1], [2], [3], [4]]);

    const one = planBatchStop4Bisection([7]);
    assert.equal(one.action, 'ISOLATED_CULPRIT');
    assert.equal(one.culprit, 7);
  });

  await t.test('NC-FACF-NOISY-BISECT: Google FACF posterior validates priors, normalizes to 1.0000, uses unrounded thresholds, and flags flaky noise', () => {
    for (const badPrior of [0, 1, -0.1, 1.5, Number.NaN]) {
      assert.throws(
        () => computeFacfCulpritPosterior({ batchPrNumbers: [1, 2], observations: [], priorFlakeHypothesis: badPrior }),
        RangeError,
      );
    }

    // Deterministic transition at index 2 (PR #503): idx 0,1 pass; idx 2,3 fail
    const real = computeFacfCulpritPosterior({
      batchPrNumbers: [501, 502, 503, 504],
      observations: [
        { index: 0, passed: true },
        { index: 1, passed: true },
        { index: 2, passed: false },
        { index: 3, passed: false },
      ],
    });
    const sumReal = Number(real.posteriors.reduce((a, p) => a + p.probability, 0).toFixed(4));
    assert.equal(sumReal, 1, `Display posteriors must sum to exactly 1.0000 (got ${sumReal})`);
    assert.equal(real.mostLikely.prNumber, 503);
    assert.equal(real.confidentCulprit, true);
    assert.equal(real.confidentFlake, false);

    // Unrounded boundary guard: rawProbability < 0.85 (even if rounding to 0.8500) must NOT set confidentCulprit=true
    const boundary = computeFacfCulpritPosterior({
      batchPrNumbers: [601],
      observations: [],
      priorFlakeHypothesis: 0.15004,
    });
    assert.ok(boundary.mostLikely.rawProbability < 0.85);
    assert.equal(boundary.confidentCulprit, false, 'Must compare unrounded rawProbability against 0.85 threshold');

    // Flaky noise signature: PR #503 failed once then passed 3x on rerun while #504 also passed
    const flaky = computeFacfCulpritPosterior({
      batchPrNumbers: [501, 502, 503, 504],
      observations: [
        { index: 2, passed: false },
        { index: 2, passed: true },
        { index: 2, passed: true },
        { index: 2, passed: true },
        { index: 3, passed: true },
      ],
    });
    assert.equal(flaky.confidentCulprit, false, 'Flaky rerun signature must NOT falsely blame a culprit');
    assert.equal(flaky.mostLikely.key, 'NO_CULPRIT_FLAKE');
    assert.equal(flaky.confidentFlake, true);
  });
});
