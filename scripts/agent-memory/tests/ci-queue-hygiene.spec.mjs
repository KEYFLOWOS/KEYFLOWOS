import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractMergeQueuePage,
  findSupersededMergeGroupRuns,
  findTipShaMismatches,
  computeDorfmanBatchPlan,
  planQueueHygieneActions,
} from '../../orchestration/merge-queue-hygiene.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

test('CI-QUEUE-HYGIENE-01: Zombie Reaper, Tip-SHA Drift Guard, and Dorfman Batch Math', async (t) => {
  await t.test('NC-MQ-ZOMBIE-PROTECT: protects ALL live queue entries (including pos >= 3) and reaps only dead superseded main runs', () => {
    const activeQueueEntries = [
      {
        position: 1,
        baseCommit: { oid: '6b50cc4fe602d93af5608f3b6e12b499bf928d06' },
        headCommit: { oid: 'd8016c094d44e3b5440571ac70dee4495a7d6710' },
        pullRequest: { number: 783, headRefOid: 'fa36e255a' },
      },
      {
        position: 2,
        baseCommit: { oid: 'd8016c094d44e3b5440571ac70dee4495a7d6710' },
        headCommit: { oid: 'f74d7e1f97f982cd961c978181ffdb2489070fde' },
        pullRequest: { number: 875, headRefOid: '52d585896' },
      },
      {
        position: 3,
        baseCommit: { oid: 'f74d7e1f97f982cd961c978181ffdb2489070fde' },
        headCommit: { oid: 'deadbeef00000000000000000000000000000003' },
        pullRequest: { number: 878, headRefOid: '7514fb550' },
      },
    ];

    const workflowRuns = [
      // Active pos=1 (MUST BE PROTECTED)
      {
        id: 1001,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'in_progress',
        head_sha: 'd8016c094d44e3b5440571ac70dee4495a7d6710',
        head_branch: 'gh-readonly-queue/main/pr-783-6b50cc4fe602d93af5608f3b6e12b499bf928d06',
      },
      // Active pos=2 matched by branch key (MUST BE PROTECTED)
      {
        id: 1002,
        name: 'DAST (Native)',
        event: 'merge_group',
        status: 'queued',
        head_sha: 'unknown',
        head_branch: 'gh-readonly-queue/main/pr-875-d8016c094d44e3b5440571ac70dee4495a7d6710',
      },
      // Active pos=3 (MUST ALSO BE PROTECTED — never sliced off by concurrency)
      {
        id: 1003,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'in_progress',
        head_sha: 'deadbeef00000000000000000000000000000003',
        head_branch: 'gh-readonly-queue/main/pr-878-f74d7e1f97f982cd961c978181ffdb2489070fde',
      },
      // Dead superseded run for old pr-878 on main (MUST BE REAPED)
      {
        id: 2001,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'queued',
        head_sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        head_branch: 'gh-readonly-queue/main/pr-878-97c73b4ff149993fe0399ef2d599478e00e96444',
      },
      // Duplicate run ID in list (MUST BE DEDUPLICATED)
      {
        id: 2001,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'queued',
        head_sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        head_branch: 'gh-readonly-queue/main/pr-878-97c73b4ff149993fe0399ef2d599478e00e96444',
      },
      // Non-main base branch queue run (MUST NOT BE REAPED)
      {
        id: 2005,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'queued',
        head_sha: 'dddddddddddddddddddddddddddddddddddddddd',
        head_branch: 'gh-readonly-queue/release/pr-900-97c73b4ff149993fe0399ef2d599478e00e96444',
      },
      // Unrecognized branch name on merge_group (MUST NOT BE REAPED)
      {
        id: 2006,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'queued',
        head_sha: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
        head_branch: 'custom-queue-branch-format',
      },
      // Completed old run (MUST NOT BE REAPED)
      {
        id: 2002,
        name: 'CI/CD Pipeline',
        event: 'merge_group',
        status: 'completed',
        head_sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        head_branch: 'gh-readonly-queue/main/pr-874-cb70208a4d06260e543885bc95652b94ab63f408',
      },
      // Non-merge_group pull_request run (MUST NOT BE REAPED)
      {
        id: 3001,
        name: 'CI/CD Pipeline',
        event: 'pull_request',
        status: 'queued',
        head_sha: 'cccccccccccccccccccccccccccccccccccccccc',
        head_branch: 'feat/some-pr',
      },
    ];

    const reaped = findSupersededMergeGroupRuns({
      activeQueueEntries,
      workflowRuns,
      targetBranch: 'main',
    });
    assert.deepEqual(
      reaped.map((r) => r.id),
      [2001],
      'Only dead superseded main merge_group runs outside ALL active queue entries may be reaped',
    );
  });

  await t.test('NC-MQ-NULL-FAIL-CLOSED: extractMergeQueuePage throws when mergeQueue is null or malformed', () => {
    assert.throws(
      () => extractMergeQueuePage({ data: { repository: { mergeQueue: null } } }),
      /MERGE_QUEUE_UNAVAILABLE/,
    );
    assert.throws(() => extractMergeQueuePage({}), /MERGE_QUEUE_UNAVAILABLE/);

    const valid = extractMergeQueuePage({
      data: {
        repository: {
          mergeQueue: {
            entries: {
              pageInfo: { hasNextPage: true, endCursor: 'CUR_1' },
              nodes: [
                {
                  id: 'MQE_1',
                  position: 1,
                  headCommit: { oid: 'abc1234', parents: { nodes: [{ oid: 'p1' }, { oid: 'p2' }] } },
                  pullRequest: { id: 'PR_1', number: 1, headRefOid: 'p2' },
                },
              ],
            },
          },
        },
      },
    });
    assert.equal(valid.nodes.length, 1);
    assert.equal(valid.hasNextPage, true);
    assert.equal(valid.endCursor, 'CUR_1');
    assert.equal(valid.nodes[0].headCommit.parents.length, 2);
  });

  await t.test('NC-TIP-SHA-DRIFT: detects exact #782 MERGE_GROUP_TIP_SHA_MISMATCH and spares matching entries', () => {
    const mismatches = findTipShaMismatches({
      queueEntries: [
        {
          id: 'MQE_783',
          position: 1,
          headCommit: {
            oid: 'd8016c094',
            parents: [{ oid: '6b50cc4fe' }, { oid: 'fa36e255a' }],
          },
          pullRequest: { id: 'PR_783', number: 783, headRefOid: 'fa36e255a' },
        },
        {
          id: 'MQE_782',
          position: 2,
          headCommit: {
            oid: 'f74d7e1f9',
            parents: [{ oid: 'd8016c094' }, { oid: '4fae99507fb7d97f3c5535ac28fba4b1eeb46d13' }],
          },
          pullRequest: {
            id: 'PR_782',
            number: 782,
            headRefOid: 'e8a4227c3a964ff3f7179f59fb4ff14addec388d',
          },
        },
      ],
    });

    assert.equal(mismatches.length, 1);
    assert.equal(mismatches[0].prNumber, 782);
    assert.equal(mismatches[0].reason, 'MERGE_GROUP_TIP_SHA_MISMATCH');
  });

  await t.test('NC-DORFMAN-BOUNDS: validates Dorfman batch sizing, p>=0.40 fallback, and invalid input fail-closed', () => {
    const lowFail = computeDorfmanBatchPlan({ failureRate: 0.03, arrivalRatePerHr: 10, suiteMinutes: 30 });
    assert.equal(lowFail.optimalBatchSize, 5);
    assert.ok(lowFail.speedupVsAllGreen > 3.0, 'Expected >3x throughput gain at p=0.03');

    const veryLowFail = computeDorfmanBatchPlan({ failureRate: 0.005, arrivalRatePerHr: 10, suiteMinutes: 30 });
    assert.equal(veryLowFail.optimalBatchSize, 10, 'Batch size must clamp to maxBatch=10');

    const highFail = computeDorfmanBatchPlan({ failureRate: 0.45, arrivalRatePerHr: 10, suiteMinutes: 30 });
    assert.equal(highFail.optimalBatchSize, 1, 'Batching must fall back to 1 when p >= 0.40 (Beheshtian et al.)');

    assert.throws(() => computeDorfmanBatchPlan({ failureRate: 0 }), RangeError);
    assert.throws(() => computeDorfmanBatchPlan({ failureRate: 1 }), RangeError);
    assert.throws(() => computeDorfmanBatchPlan({ failureRate: -0.1 }), RangeError);
  });

  await t.test('planQueueHygieneActions combines reaper, drift detector, and Dorfman plan deterministically', () => {
    const stablePlan = planQueueHygieneActions({
      activeQueueEntries: [],
      workflowRuns: [],
      targetBranch: 'main',
      failureRate: 0.04,
      arrivalRatePerHr: 6,
      suiteMinutes: 20,
    });
    assert.equal(stablePlan.supersededRuns.length, 0);
    assert.equal(stablePlan.tipShaMismatches.length, 0);
    assert.equal(stablePlan.dorfmanPlan.optimalBatchSize, 5);
    assert.equal(stablePlan.dorfmanPlan.queueStable, true);

    const overloadedPlan = planQueueHygieneActions({
      activeQueueEntries: [],
      workflowRuns: [],
      targetBranch: 'main',
      failureRate: 0.04,
      arrivalRatePerHr: 12,
      suiteMinutes: 20,
    });
    assert.equal(overloadedPlan.dorfmanPlan.queueStable, false);
  });

  await t.test('NC-WORKFLOW-LEAST-PRIVILEGE: orch-02-queue-keeper.yml wires proofs, exact .nvmrc Node pin, checks: read, and read-only PR job', () => {
    const nvmrc = fs.readFileSync(path.join(REPO_ROOT, '.nvmrc'), 'utf8').trim();
    const yml = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/orch-02-queue-keeper.yml'), 'utf8');
    assert.ok(yml.includes(`node-version: '${nvmrc}'`), `Workflow must pin exact .nvmrc Node version ${nvmrc}`);
    assert.ok(yml.includes('scripts/agent-memory/tests/ci-queue-hygiene.spec.mjs'), 'Workflow must run ci-queue-hygiene.spec.mjs');
    assert.ok(yml.includes('scripts/orchestration/merge-queue-hygiene.mjs'), 'Workflow must invoke merge-queue-hygiene.mjs');
    assert.ok(yml.includes('checks: read'), 'Scheduled hygiene job must grant checks: read for statusCheckRollup');
    assert.match(yml, /permissions:\s*\n\s*contents:\s*read\s*\n\s*pull-requests:\s*read/, 'Top-level workflow permissions must stay read-only');
  });
});
