/**
 * CI-SPEED-02A: Tests & negative controls for Main Push Guard cryptographic
 * `merge_group` Tree-SHA receipt verification.
 *
 * Pure Node 22 built-ins only (runs before `pnpm install` in ci-cd.yml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyMainPushReceipt } from './verify-main-push-receipt.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GUARD_WF_REL = '.github/workflows/main-push-guard.yml';
const ALERT_WF_REL = '.github/workflows/main-red-alert.yml';
const CI_WF_REL = '.github/workflows/ci-cd.yml';

const HEAD_SHA = 'a'.repeat(40);
const TREE_SHA = 'b'.repeat(40);
const WRONG_TREE_SHA = 'c'.repeat(40);

function makeValidRun(overrides = {}) {
  return {
    id: 50714534555,
    head_sha: HEAD_SHA,
    path: '.github/workflows/ci-cd.yml',
    event: 'merge_group',
    head_branch: 'gh-readonly-queue/main/pr-830-abcdef1234',
    status: 'completed',
    conclusion: 'success',
    html_url: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/50714534555',
    head_commit: { tree_id: TREE_SHA },
    ...overrides,
  };
}

function makeFetch({ runs = [], jobsByRun = {}, commitTree = TREE_SHA, dispatchStatus = 204, calls = [] } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    const method = init.method ?? 'GET';
    calls.push({ url: u, method, body: init.body ? JSON.parse(init.body) : null });

    if (u.includes('/actions/workflows/ci-cd.yml/runs?')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ workflow_runs: runs }) };
    }
    if (u.includes('/git/commits/')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ tree: { sha: commitTree } }) };
    }
    const jobsMatch = /\/actions\/runs\/(\d+)\/jobs/.exec(u);
    if (jobsMatch) {
      const id = Number(jobsMatch[1]);
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ jobs: jobsByRun[id] ?? [] }),
      };
    }
    if (u.endsWith('/actions/workflows/ci-cd.yml/dispatches') && method === 'POST') {
      return { ok: dispatchStatus >= 200 && dispatchStatus < 300, status: dispatchStatus, text: async () => '' };
    }
    throw new Error(`unexpected fetch: ${method} ${u}`);
  };
}

describe('CI-SPEED-02A: Main Push Guard cryptographic merge_group Tree-SHA receipt', () => {
  it('verifies a matching completed merge_group run with green CI verdict and dispatches no fallback', async () => {
    const calls = [];
    const res = await verifyMainPushReceipt(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        headSha: HEAD_SHA,
        headTreeSha: TREE_SHA,
        dispatchOnMiss: true,
      },
      makeFetch({
        calls,
        runs: [makeValidRun()],
        jobsByRun: {
          50714534555: [
            { id: 9001, name: 'Type Check', status: 'completed', conclusion: 'success' },
            { id: 9002, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' },
          ],
        },
      }),
    );

    assert.equal(res.verified, true);
    assert.equal(res.runId, 50714534555);
    assert.equal(res.verdictJobId, 9002);
    assert.equal(res.dispatchedFallback, false);
    assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  });

  it('falls back to /git/commits/<sha> when head_commit.tree_id is absent and verifies exact tree SHA', async () => {
    const runWithoutInlineTree = makeValidRun({ head_commit: null });
    const res = await verifyMainPushReceipt(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        headSha: HEAD_SHA,
        headTreeSha: TREE_SHA,
      },
      makeFetch({
        runs: [runWithoutInlineTree],
        commitTree: TREE_SHA,
        jobsByRun: {
          50714534555: [{ id: 9002, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' }],
        },
      }),
    );
    assert.equal(res.verified, true);
  });

  it('negative controls: rejects forged branch, wrong workflow path, non-merge_group event, mismatched tree SHA, or non-success verdict', async () => {
    const baseJobs = {
      50714534555: [{ id: 9002, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' }],
    };

    const cases = [
      ['forged branch name', makeValidRun({ head_branch: 'feat/gh-readonly-queue/main/spoof' }), baseJobs],
      ['wrong workflow path', makeValidRun({ path: '.github/workflows/other.yml' }), baseJobs],
      ['pull_request event instead of merge_group', makeValidRun({ event: 'pull_request' }), baseJobs],
      ['incomplete run', makeValidRun({ status: 'in_progress', conclusion: null }), baseJobs],
      ['failed run', makeValidRun({ conclusion: 'failure' }), baseJobs],
      ['mismatched tree SHA', makeValidRun({ head_commit: { tree_id: WRONG_TREE_SHA } }), baseJobs],
      ['missing CI verdict job', makeValidRun(), { 50714534555: [{ id: 1, name: 'Type Check', status: 'completed', conclusion: 'success' }] }],
      ['failed CI verdict job', makeValidRun(), { 50714534555: [{ id: 9002, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'failure' }] }],
      ['skipped CI verdict job', makeValidRun(), { 50714534555: [{ id: 9002, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'skipped' }] }],
    ];

    for (const [label, run, jobsByRun] of cases) {
      const res = await verifyMainPushReceipt(
        {
          token: 'tok',
          repository: 'KEYFLOWOS/KEYFLOWOS',
          headSha: HEAD_SHA,
          headTreeSha: TREE_SHA,
          dispatchOnMiss: false,
        },
        makeFetch({ runs: [run], jobsByRun }),
      );
      assert.equal(res.verified, false, `${label} must NOT verify`);
    }
  });

  it('negative control: direct push with no merge_group run fails closed and dispatches fallback full CI on main', async () => {
    const calls = [];
    const res = await verifyMainPushReceipt(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        headSha: HEAD_SHA,
        headTreeSha: TREE_SHA,
        dispatchOnMiss: true,
        fallbackRef: 'main',
      },
      makeFetch({ calls, runs: [] }),
    );
    assert.equal(res.verified, false);
    assert.equal(res.dispatchedFallback, true);
    const dispatch = calls.find((c) => c.method === 'POST' && c.url.endsWith('/actions/workflows/ci-cd.yml/dispatches'));
    assert.ok(dispatch, 'must dispatch fallback ci-cd.yml on main');
    assert.deepEqual(dispatch.body, { ref: 'main' });
  });

  it('negative controls: rejects invalid SHA, traversal repository, or off-origin Link pagination before leaking token', async () => {
    const failFetch = async () => {
      throw new Error('fetch must not be called on invalid inputs');
    };
    await assert.rejects(
      () => verifyMainPushReceipt({ token: 'tok', repository: '../evil', headSha: HEAD_SHA, headTreeSha: TREE_SHA }, failFetch),
      /Invalid repository/,
    );
    await assert.rejects(
      () => verifyMainPushReceipt({ token: 'tok', repository: 'KEYFLOWOS/KEYFLOWOS', headSha: 'not-a-sha', headTreeSha: TREE_SHA }, failFetch),
      /Invalid headSha/,
    );
    await assert.rejects(
      () => verifyMainPushReceipt({ token: 'tok', repository: 'KEYFLOWOS/KEYFLOWOS', headSha: HEAD_SHA, headTreeSha: '1234' }, failFetch),
      /Invalid headTreeSha/,
    );

    const seenUrls = [];
    const evilLinkFetch = async (url) => {
      seenUrls.push(String(url));
      return {
        ok: true,
        status: 200,
        headers: { get: (k) => (k.toLowerCase() === 'link' ? '<https://evil.test/repos/KEYFLOWOS/KEYFLOWOS/runs?page=2>; rel="next"' : null) },
        json: async () => ({ workflow_runs: [] }),
      };
    };
    await assert.rejects(
      () => verifyMainPushReceipt({ token: 'tok', repository: 'KEYFLOWOS/KEYFLOWOS', headSha: HEAD_SHA, headTreeSha: TREE_SHA }, evilLinkFetch),
      /unsafe Link rel="next"/,
    );
    assert.equal(seenUrls.some((u) => u.includes('evil.test')), false);
  });

  it('workflow wiring: main-push-guard.yml, main-red-alert.yml, and ci-cd.yml satisfy fail-closed & runtime-pin invariants', () => {
    const guardWf = fs.readFileSync(path.join(ROOT, GUARD_WF_REL), 'utf8');
    assert.match(guardWf, /name:\s*Main Push Guard/);
    assert.match(guardWf, /node-version-file:\s*\.nvmrc/);
    assert.match(guardWf, /persist-credentials:\s*false/);
    assert.match(guardWf, /cancel-in-progress:\s*false/);
    assert.match(guardWf, /node\s+scripts\/ci\/verify-main-push-receipt\.mjs/);
    assert.doesNotMatch(guardWf, /contents:\s*write/);
    assert.doesNotMatch(guardWf, /pull-requests:\s*write/);
    for (const m of guardWf.matchAll(/^\s*run:\s*(.+)$/gm)) {
      assert.doesNotMatch(m[1], /\$\{\{/, `main-push-guard.yml run line must not interpolate expressions directly: ${m[1]}`);
    }

    const alertWf = fs.readFileSync(path.join(ROOT, ALERT_WF_REL), 'utf8');
    assert.match(alertWf, /CI\/CD Pipeline/);
    assert.match(alertWf, /Main Push Guard/);

    const ciWf = fs.readFileSync(path.join(ROOT, CI_WF_REL), 'utf8');
    assert.match(ciWf, /merge_group:/);
    assert.match(ciWf, /workflow_dispatch:/);
    assert.match(ciWf, /schedule:/);
    assert.match(ciWf, /scripts\/ci\/verify-main-push-receipt\.spec\.mjs/);
  });
});
