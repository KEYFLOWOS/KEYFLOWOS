import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  evaluateQueuePressure,
  selectConflictFreeEnqueueWave,
  triageFailedBatch,
  fetchLiveQueueAndPrSnapshot,
  roundProbabilitiesLargestRemainder,
} from '../../orchestration/autonomous-merge-train.mjs';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

function makeCleanPr(overrides = {}) {
  return {
    id: `PR_node_${overrides.number ?? 100}`,
    number: 100,
    title: 'fix(ci): small deterministic patch',
    state: 'OPEN',
    isDraft: false,
    isInMergeQueue: false,
    mergeStateStatus: 'CLEAN',
    additions: 20,
    deletions: 5,
    createdAt: '2026-12-20T10:00:00Z',
    labels: [],
    files: ['scripts/example/a.mjs'],
    filesTruncated: false,
    unresolvedThreadCount: 0,
    reviewThreadsTruncated: false,
    statusCheckRollup: [{ name: 'ci-verdict', status: 'COMPLETED', conclusion: 'SUCCESS' }],
    checksTruncated: false,
    ...overrides,
  };
}

describe('ORCH-03 Autonomous Merge-Train Orchestrator (Wave 4)', () => {
  it('NC-W4-WIP-BRAKE: Little/Kingman pressure activates WIP brake when rho >= 0.85 or queue >= 80 and rejects invalid inputs', () => {
    const green = evaluateQueuePressure({
      queueLength: 10,
      arrivalRatePerHr: 12,
      batchSize: 6,
      batchCycleMinutes: 18,
      parallelGroups: 2,
    });
    assert.equal(green.pressureLevel, 'GREEN');
    assert.equal(green.queueStable, true);
    assert.equal(green.wipBrakeActive, false);
    assert.equal(green.allowNewAgentPrCreation, true);
    assert.equal(green.effectiveCapacityPerHr, 40);

    const yellow = evaluateQueuePressure({
      queueLength: 45,
      arrivalRatePerHr: 28,
      batchSize: 6,
      batchCycleMinutes: 18,
      parallelGroups: 2,
    });
    assert.equal(yellow.pressureLevel, 'YELLOW');
    assert.equal(yellow.wipBrakeActive, false);
    assert.equal(yellow.recommendedMaxEnqueue, 4);

    const redByQueue = evaluateQueuePressure({
      queueLength: 89,
      arrivalRatePerHr: 10,
      batchSize: 6,
      batchCycleMinutes: 18,
      parallelGroups: 2,
    });
    assert.equal(redByQueue.pressureLevel, 'RED');
    assert.equal(redByQueue.wipBrakeActive, true);
    assert.equal(redByQueue.allowNewAgentPrCreation, false);
    assert.equal(redByQueue.recommendedMaxEnqueue, 2);

    const redByRho = evaluateQueuePressure({
      queueLength: 5,
      arrivalRatePerHr: 36,
      batchSize: 6,
      batchCycleMinutes: 18,
      parallelGroups: 2,
    });
    assert.equal(redByRho.pressureLevel, 'RED');
    assert.equal(redByRho.queueStable, false);
    assert.equal(redByRho.wipBrakeActive, true);

    assert.throws(() => evaluateQueuePressure({ queueLength: -1, arrivalRatePerHr: 5 }), RangeError);
    assert.throws(() => evaluateQueuePressure({ queueLength: 5, arrivalRatePerHr: Number.NaN }), RangeError);
    assert.throws(() => evaluateQueuePressure({ queueLength: 5, arrivalRatePerHr: 5, batchSize: 0 }), RangeError);
  });

  it('NC-W4-OVERLAP-VETO: blocks PRs overlapping active queue files, intra-wave PRs, or truncated file lists', () => {
    const res = selectConflictFreeEnqueueWave({
      activeQueueFiles: ['./apps/server/src/shared.ts'],
      openPrs: [
        makeCleanPr({ number: 201, files: ['apps/server/src/shared.ts'], additions: 5, deletions: 0 }),
        makeCleanPr({ number: 202, files: ['scripts/a.mjs', 'scripts/b.mjs'], additions: 10, deletions: 2 }),
        makeCleanPr({ number: 203, files: ['scripts/b.mjs', 'scripts/c.mjs'], additions: 15, deletions: 2 }),
        makeCleanPr({ number: 204, files: ['scripts/d.mjs'], filesTruncated: true }),
        makeCleanPr({ number: 205, files: ['scripts/e.mjs'], additions: 20, deletions: 0 }),
      ],
    });

    assert.deepEqual(
      res.selectedWave.map((p) => p.number),
      [202, 205],
    );
    assert.deepEqual(
      res.deferredOverlap.map((d) => d.number),
      [201, 203],
    );
    assert.equal(res.deferredOverlap[0].conflicts[0].owner, 'ACTIVE_QUEUE');
    assert.equal(res.deferredOverlap[1].conflicts[0].owner, 'PR#202');
    assert.ok(res.skipped.some((s) => s.number === 204 && s.reason === 'FILES_UNKNOWN_OR_TRUNCATED'));

    const truncatedQueue = selectConflictFreeEnqueueWave({
      activeQueueFiles: ['apps/server/src/shared.ts'],
      activeQueueFilesTruncated: true,
      openPrs: [makeCleanPr({ number: 205, files: ['scripts/e.mjs'] })],
    });
    assert.equal(truncatedQueue.selectedWave.length, 0);
    assert.equal(truncatedQueue.summary.failClosedReason, 'ACTIVE_QUEUE_FILES_TRUNCATED');
  });

  it('NC-W4-HOLD-LABEL & NC-W4-UNRESOLVED-THREAD: fails closed on hold labels, unresolved threads, drafts, and truncated checks', () => {
    const res = selectConflictFreeEnqueueWave({
      openPrs: [
        makeCleanPr({ number: 301, labels: ['hold-for-audit'], files: ['a.mjs'] }),
        makeCleanPr({ number: 302, labels: [{ name: 'Do-Not-Merge' }], files: ['b.mjs'] }),
        makeCleanPr({ number: 303, unresolvedThreadCount: 1, files: ['c.mjs'] }),
        makeCleanPr({ number: 304, reviewThreadsTruncated: true, files: ['d.mjs'] }),
        makeCleanPr({ number: 305, checksTruncated: true, files: ['e.mjs'] }),
        makeCleanPr({
          number: 306,
          statusCheckRollup: [{ name: 'test', status: 'COMPLETED', conclusion: 'FAILURE' }],
          files: ['f.mjs'],
        }),
        makeCleanPr({ number: 307, isDraft: true, files: ['g.mjs'] }),
        makeCleanPr({ number: 308, isInMergeQueue: true, files: ['h.mjs'] }),
        makeCleanPr({ number: 309, files: ['i.mjs'] }),
      ],
    });

    assert.deepEqual(
      res.selectedWave.map((p) => p.number),
      [309],
    );
    const byNum = new Map(res.skipped.map((s) => [s.number, s.reason]));
    assert.equal(byNum.get(301), 'HOLD_LABEL:hold-for-audit');
    assert.equal(byNum.get(302), 'HOLD_LABEL:do-not-merge');
    assert.equal(byNum.get(303), 'UNRESOLVED_REVIEW_THREADS:1');
    assert.equal(byNum.get(304), 'REVIEW_THREADS_TRUNCATED');
    assert.equal(byNum.get(305), 'CHECKS_TRUNCATED');
    assert.match(byNum.get(306), /^CHECK_FAILED:/);
    assert.equal(byNum.get(307), 'DRAFT_PR');
    assert.equal(byNum.get(308), 'ALREADY_IN_MERGE_QUEUE');
  });

  it('NC-W4-BLRD-BYPASS: prioritizes small diffs (<=150 LOC) ahead of older massive diffs to eliminate head-of-line blocking', () => {
    const res = selectConflictFreeEnqueueWave({
      maxWaveSize: 2,
      smallDiffThresholdLoc: 150,
      openPrs: [
        makeCleanPr({
          number: 401,
          additions: 1200,
          deletions: 300,
          createdAt: '2026-12-18T00:00:00Z',
          files: ['big.ts'],
        }),
        makeCleanPr({
          number: 402,
          additions: 40,
          deletions: 10,
          createdAt: '2026-12-21T00:00:00Z',
          files: ['small2.ts'],
        }),
        makeCleanPr({
          number: 403,
          additions: 12,
          deletions: 3,
          createdAt: '2026-12-21T05:00:00Z',
          files: ['small1.ts'],
        }),
      ],
    });

    assert.deepEqual(
      res.selectedWave.map((p) => p.number),
      [403, 402],
    );
    assert.equal(res.selectedWave[0].blrdFastLane, true);
    assert.equal(res.deferredCapacity.length, 1);
    assert.equal(res.deferredCapacity[0].number, 401);
  });

  it('NC-W4-ANTI-FAKE-GREEN: hard-veto defect signatures override infra flake patterns and zero flake posterior (D-331)', () => {
    const poisonedLog = [
      'The runner lost communication with the server.',
      'AssertionError [ERR_ASSERTION]: Expected values to be strictly equal',
    ].join('\n');

    const verdict = triageFailedBatch({
      batchPrs: [
        { number: 501, files: ['apps/server/src/auth.ts'], diffLoc: 25 },
        { number: 502, files: ['apps/web/src/page.tsx'], diffLoc: 40 },
        { number: 503, files: ['scripts/ci/foo.mjs'], diffLoc: 15 },
      ],
      failureLogText: poisonedLog,
      failedFilesOrPaths: ['apps/server/src/auth.ts'],
      attemptsOnSha: 0,
    });

    assert.equal(verdict.retryAllowed, false);
    assert.equal(verdict.logTriage.classification, 'REAL_FAILURE');
    assert.equal(verdict.rawFlakePosterior, 0);
    assert.equal(verdict.flakePosterior, 0);
    assert.equal(verdict.action, 'EVICT_CULPRIT_AND_REQUEUE_REST');
    assert.equal(verdict.culpritPr, 501);
    assert.deepEqual(verdict.requeuePrs, [502, 503]);

    const sum =
      verdict.rankedCulprits.reduce((acc, c) => acc + c.posterior, 0) + verdict.flakePosterior;
    assert.ok(Math.abs(sum - 1) < 1e-9, `posteriors must sum to 1.0000, got ${sum}`);
  });

  it('allows bounded single retry ONLY on pure INFRA_FLAKE with attemptsOnSha=0, then falls back to BatchStop4/bisect when exhausted', () => {
    const pureInfra = 'HTTP 503 Service Unavailable from GitHub Actions cache endpoint';
    const prs = [
      { number: 601, files: ['a.ts'], diffLoc: 20 },
      { number: 602, files: ['b.ts'], diffLoc: 20 },
      { number: 603, files: ['c.ts'], diffLoc: 20 },
    ];

    const first = triageFailedBatch({ batchPrs: prs, failureLogText: pureInfra, attemptsOnSha: 0 });
    assert.equal(first.action, 'BOUNDED_SINGLE_RETRY');
    assert.equal(first.retryAllowed, true);

    const exhausted = triageFailedBatch({ batchPrs: prs, failureLogText: pureInfra, attemptsOnSha: 1 });
    assert.equal(exhausted.retryAllowed, false);
    assert.equal(exhausted.action, 'BATCHSTOP4_SINGLETON_SPLIT');
    assert.deepEqual(exhausted.nextBatches, [[601], [602], [603]]);

    const largeBatch = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, files: [`f${n}.ts`], diffLoc: 20 }));
    const bisected = triageFailedBatch({ batchPrs: largeBatch, failureLogText: 'unknown failure', attemptsOnSha: 0 });
    assert.equal(bisected.action, 'BISECT_HALVE');
    assert.deepEqual(bisected.nextBatches, [
      [1, 2, 3],
      [4, 5, 6],
    ]);

    assert.throws(
      () => triageFailedBatch({ batchPrs: prs, priorFlakeHypothesis: 1 }),
      RangeError,
    );
    assert.throws(
      () => triageFailedBatch({ batchPrs: prs, priorFlakeHypothesis: 0 }),
      RangeError,
    );
  });

  it('fetchLiveQueueAndPrSnapshot fails closed on null mergeQueue and paginates multi-page responses', () => {
    assert.throws(
      () =>
        fetchLiveQueueAndPrSnapshot({
          owner: 'KEYFLOWOS',
          repo: 'KEYFLOWOS',
          graphql: () => ({ repository: { mergeQueue: null } }),
        }),
      /MERGE_QUEUE_UNAVAILABLE/,
    );

    let call = 0;
    const snap = fetchLiveQueueAndPrSnapshot({
      owner: 'KEYFLOWOS',
      repo: 'KEYFLOWOS',
      graphql: (q, vars) => {
        call += 1;
        if (q.includes('mergeQueue')) {
          if (!vars.cursor) {
            return {
              repository: {
                mergeQueue: {
                  entries: {
                    totalCount: 2,
                    pageInfo: { hasNextPage: true, endCursor: 'Q1' },
                    nodes: [
                      { position: 1, state: 'QUEUED', pullRequest: { number: 10, files: { nodes: [{ path: 'q1.ts' }] } } },
                    ],
                  },
                },
              },
            };
          }
          return {
            repository: {
              mergeQueue: {
                entries: {
                  totalCount: 2,
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [
                    { position: 2, state: 'QUEUED', pullRequest: { number: 11, files: { nodes: [{ path: 'q2.ts' }] } } },
                  ],
                },
              },
            },
          };
        }
        return {
          repository: {
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [],
            },
          },
        };
      },
    });
    assert.equal(call, 3);
    assert.equal(snap.totalQueueCount, 2);
    assert.deepEqual(snap.activeQueueFiles, ['q1.ts', 'q2.ts']);
  });

  it('roundProbabilitiesLargestRemainder guarantees exact 1.0000 sum across edge fractions', () => {
    const thirds = roundProbabilitiesLargestRemainder([1 / 3, 1 / 3, 1 / 3]);
    assert.equal(Number(thirds.reduce((a, b) => a + b, 0).toFixed(4)), 1);
  });

  it('NC-W4-WORKFLOW-PINS: orch-03-autonomous-train.yml pins exact .nvmrc Node version and read-only top-level permissions', () => {
    const nvmrc = readFileSync(join(REPO_ROOT, '.nvmrc'), 'utf8').trim();
    const yml = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'orch-03-autonomous-train.yml'), 'utf8');
    assert.ok(yml.includes(`node-version: '${nvmrc}'`), `workflow must pin node-version '${nvmrc}'`);
    assert.match(yml, /^permissions:\n\s+contents: read\n\s+pull-requests: read/m);
    assert.match(yml, /checks: read/);
    assert.match(yml, /pull-requests: write/);
  });
});
