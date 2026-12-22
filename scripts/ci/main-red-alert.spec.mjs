import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const WORKFLOW_REL = '.github/workflows/main-red-alert.yml';
const SCRIPT_REL = 'scripts/ci/open-main-red-issue.mjs';
const SETUP_REL = 'apps/server/test/no-keepalive.setup.js';

describe('P289 (FG-MAIN-FLAKES): red main push opens blocking issue & Node 22 keep-alive ECONNRESET eliminated', () => {
  it('[P289-01] main-red-alert.yml triggers on CI/CD Pipeline completed push runs on main with least-privilege permissions and safe env passing', () => {
    const wfPath = path.join(ROOT, WORKFLOW_REL);
    assert.ok(fs.existsSync(wfPath), `${WORKFLOW_REL} must exist`);
    const src = fs.readFileSync(wfPath, 'utf8');

    // Trigger strictly on CI/CD Pipeline workflow_run completion for main
    assert.match(src, /\bworkflow_run:/, 'must trigger on workflow_run');
    assert.match(src, /workflows:\s*\[?\s*["']?CI\/CD Pipeline["']?/, 'must watch CI/CD Pipeline');
    assert.match(src, /types:\s*\[\s*completed\s*\]/, 'must trigger on completed');
    assert.match(src, /branches:\s*\[\s*main\s*\]/, 'must scope to main branch');

    // Guard against non-push, non-main, or successful runs
    assert.match(src, /github\.event\.workflow_run\.event\s*==\s*'push'/, 'must filter to push events');
    assert.match(src, /github\.event\.workflow_run\.head_branch\s*==\s*'main'/, 'must filter to main branch');
    assert.match(src, /github\.event\.workflow_run\.conclusion\s*!=\s*'success'/, 'must trigger on any non-success conclusion');

    // Least privilege: issues: write only (no contents: write or pull-requests: write)
    assert.match(src, /issues:\s*write/, 'must request issues: write');
    assert.doesNotMatch(src, /contents:\s*write/, 'must not request contents: write');
    assert.doesNotMatch(src, /pull-requests:\s*write/, 'must not request pull-requests: write');

    // Must invoke the helper script and never interpolate ${{ ... }} directly in run:
    assert.match(src, /node\s+scripts\/ci\/open-main-red-issue\.mjs/, 'must invoke open-main-red-issue.mjs');
    const runBlocks = [...src.matchAll(/^\s*run:\s*(.+)$/gm)].map((m) => m[1]);
    assert.ok(runBlocks.length >= 1, 'must have a run: step');
    for (const r of runBlocks) {
      assert.doesNotMatch(r, /\$\{\{/, `run line must not interpolate github expressions directly: ${r}`);
    }
  });

  it('[P289-02] open-main-red-issue.mjs opens/deduplicates a blocking main-red issue, skips success/non-main, and fails closed on API errors', async () => {
    const scriptPath = path.join(ROOT, SCRIPT_REL);
    assert.ok(fs.existsSync(scriptPath), `${SCRIPT_REL} must exist`);

    const mod = await import(`file://${scriptPath}`);
    assert.equal(typeof mod.handleMainRedRun, 'function', 'must export handleMainRedRun');

    // 1. Defense-in-depth skip for success / non-push / non-main
    const calls = [];
    const noopFetch = async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => [] };
    };

    const skippedSuccess = await mod.handleMainRedRun(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        eventName: 'push',
        headBranch: 'main',
        headSha: 'abc1234567890',
        runId: '46190390194',
        runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194',
        conclusion: 'success',
      },
      noopFetch,
    );
    assert.equal(skippedSuccess.action, 'skipped');
    assert.equal(calls.length, 0);

    const skippedPr = await mod.handleMainRedRun(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        eventName: 'pull_request',
        headBranch: 'main',
        headSha: 'abc1234567890',
        runId: '46190390194',
        runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194',
        conclusion: 'failure',
      },
      noopFetch,
    );
    assert.equal(skippedPr.action, 'skipped');
    assert.equal(calls.length, 0);

    // 2. Opens a new blocking issue when none is open, including failed job names
    const apiRequests = [];
    const createFetch = async (url, init = {}) => {
      apiRequests.push({ url: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null });
      if (String(url).includes('/actions/runs/46190390194/jobs')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs: [
              { name: 'Run Server Tests (shard 3/4)', conclusion: 'failure', html_url: 'https://example.test/job/1' },
              { name: 'Lint and Typecheck', conclusion: 'success', html_url: 'https://example.test/job/2' },
            ],
          }),
        };
      }
      if (String(url).includes('/issues?') && (init.method ?? 'GET') === 'GET') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (String(url).endsWith('/issues') && init.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ number: 999, html_url: 'https://example.test/issues/999' }) };
      }
      throw new Error(`unexpected fetch: ${init.method ?? 'GET'} ${url}`);
    };

    const created = await mod.handleMainRedRun(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        eventName: 'push',
        headBranch: 'main',
        headSha: 'df9b2b47dc5b2ec43f96b7abb89eee53c0e501cf',
        runId: '46190390194',
        runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194',
        conclusion: 'failure',
      },
      createFetch,
    );
    assert.equal(created.action, 'created');
    assert.equal(created.issueNumber, 999);
    const postReq = apiRequests.find((r) => r.method === 'POST' && r.url.endsWith('/issues'));
    assert.ok(postReq, 'must POST to /issues');
    assert.match(postReq.body.title, /main.*red|blocking/i);
    assert.match(postReq.body.title, /df9b2b47/);
    assert.match(postReq.body.body, /46190390194/);
    assert.match(postReq.body.body, /Run Server Tests \(shard 3\/4\)/);
    assert.ok(Array.isArray(postReq.body.labels) && postReq.body.labels.includes('main-red'));

    // 3. Deduplicates when an open main-red issue already exists (comments instead of opening a duplicate)
    const dedupRequests = [];
    const dedupFetch = async (url, init = {}) => {
      dedupRequests.push({ url: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null });
      if (String(url).includes('/actions/runs/46190390195/jobs')) {
        return { ok: true, status: 200, json: async () => ({ jobs: [] }) };
      }
      if (String(url).includes('/issues?') && (init.method ?? 'GET') === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => [{ number: 999, title: '[main-red] blocking: main push failed @ df9b2b47', state: 'open' }],
        };
      }
      if (String(url).endsWith('/issues/999/comments') && init.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ id: 12345 }) };
      }
      throw new Error(`unexpected fetch: ${init.method ?? 'GET'} ${url}`);
    };

    const commented = await mod.handleMainRedRun(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        eventName: 'push',
        headBranch: 'main',
        headSha: 'af3f6b31c089a290fd57ad62e234764375bed6ac',
        runId: '46190390195',
        runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390195',
        conclusion: 'failure',
      },
      dedupFetch,
    );
    assert.equal(commented.action, 'commented');
    assert.equal(commented.issueNumber, 999);
    assert.equal(dedupRequests.filter((r) => r.method === 'POST' && r.url.endsWith('/issues')).length, 0);

    // 4. Fails closed when GitHub API rejects
    await assert.rejects(
      () =>
        mod.handleMainRedRun(
          {
            token: 'tok',
            repository: 'KEYFLOWOS/KEYFLOWOS',
            eventName: 'push',
            headBranch: 'main',
            headSha: 'df9b2b47dc5b2ec43f96b7abb89eee53c0e501cf',
            runId: '46190390194',
            runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194',
            conclusion: 'failure',
          },
          async () => ({ ok: false, status: 500, text: async () => 'boom', json: async () => ({}) }),
        ),
      /500/,
    );
  });

  it('[P289-03] server vitest configs wire no-keepalive.setup.js to disable Node 22 pooled keep-alive ECONNRESET flakes', () => {
    const setupPath = path.join(ROOT, SETUP_REL);
    assert.ok(fs.existsSync(setupPath), `${SETUP_REL} must exist`);
    const setupSrc = fs.readFileSync(setupPath, 'utf8');
    assert.match(setupSrc, /http\.globalAgent\.keepAlive\s*=\s*false/, 'must disable http.globalAgent.keepAlive');
    assert.match(setupSrc, /https\.globalAgent\.keepAlive\s*=\s*false/, 'must disable https.globalAgent.keepAlive');

    for (const cfgRel of ['apps/server/vitest.config.ts', 'apps/server/vitest.integration.config.ts']) {
      const cfgSrc = fs.readFileSync(path.join(ROOT, cfgRel), 'utf8');
      assert.match(cfgSrc, /setupFiles.*no-keepalive\.setup\.js/s, `${cfgRel} must register test/no-keepalive.setup.js in setupFiles`);
    }
  });

  it('[P289-04] TS-20e does not collide with ISO .900Z timestamps and CFN-X01 preserves distinct createdAt ordering', () => {
    const timelineSrc = fs.readFileSync(path.join(ROOT, 'apps/server/test/timeline-scope.integration.test.ts'), 'utf8');
    assert.doesNotMatch(
      timelineSrc,
      /not\.toMatch\(\/Priv\|900\|/,
      'TS-20e must not assert !/900/ on JSON bodies containing ISO .900Z timestamps',
    );
    const cfnSrc = fs.readFileSync(
      path.join(ROOT, 'apps/server/test/contact-custom-field-names-tenant.integration.test.ts'),
      'utf8',
    );
    assert.match(cfnSrc, /P260 \(FU-CFN-X01-ORDER-FLAKE\)/, 'CFN-X01 distinct createdAt fix from P260 must remain intact');
  });

  it('[P289-05] R1 hardening: rejects unsafe runUrl/runId/conclusion/repo, escapes job Markdown, guards main concurrency, and binds concurrent supertest servers', async () => {
    const mod = await import(`file://${path.join(ROOT, SCRIPT_REL)}`);
    const baseCtx = {
      token: 'tok',
      repository: 'KEYFLOWOS/KEYFLOWOS',
      eventName: 'push',
      headBranch: 'main',
      headSha: 'df9b2b47dc5b2ec43f96b7abb89eee53c0e501cf',
      runId: '46190390194',
      runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194',
      conclusion: 'failure',
    };
    const noopFetch = async () => {
      throw new Error('fetch must not be invoked for invalid inputs');
    };

    // 1. Unsafe runUrl, non-numeric runId, invalid conclusion, and path-traversal repository all fail closed
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, runUrl: 'javascript:alert(1)' }, noopFetch),
      /runUrl/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, runUrl: 'https://evil.test/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194' }, noopFetch),
      /runUrl/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194) [x](https://evil.test' }, noopFetch),
      /runUrl/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, runId: '46190390194/evil' }, noopFetch),
      /runId/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, conclusion: 'failure`)\n## injected' }, noopFetch),
      /conclusion/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, repository: '../evil' }, noopFetch),
      /traversal|invalid repository/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, repository: 'owner/..' }, noopFetch),
      /traversal|invalid repository/,
    );

    // 2. Markdown metacharacters & newlines in job name and non-https job html_url are sanitized
    let postedBody = '';
    const sanitizeFetch = async (url, init = {}) => {
      if (String(url).includes('/jobs')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs: [
              {
                name: 'Evil *job*\n[click](https://evil.test)',
                conclusion: 'failure',
                html_url: 'javascript:alert(1)',
              },
            ],
          }),
        };
      }
      if (String(url).includes('/issues?') && (init.method ?? 'GET') === 'GET') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (String(url).endsWith('/issues') && init.method === 'POST') {
        postedBody = JSON.parse(init.body).body;
        return { ok: true, status: 201, json: async () => ({ number: 1001, html_url: 'https://github.com/KEYFLOWOS/KEYFLOWOS/issues/1001' }) };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };
    await mod.handleMainRedRun(baseCtx, sanitizeFetch);
    assert.doesNotMatch(postedBody, /javascript:/);
    assert.doesNotMatch(postedBody, /(?<!\\)\[click\]\(https:\/\/evil\.test\)/);
    assert.match(postedBody, /\\\[click\\\]\(https:\/\/evil\.test\)/);

    // 3. Workflow concurrency + persist-credentials: false + ci-cd.yml main cancel-in-progress guard
    const alertWf = fs.readFileSync(path.join(ROOT, WORKFLOW_REL), 'utf8');
    assert.match(alertWf, /concurrency:\s*\n\s+group:\s*main-red-alert\s*\n\s+cancel-in-progress:\s*false/);
    assert.match(alertWf, /persist-credentials:\s*false/);

    const ciWf = fs.readFileSync(path.join(ROOT, '.github/workflows/ci-cd.yml'), 'utf8');
    assert.match(ciWf, /cancel-in-progress:\s*\$\{\{\s*github\.ref\s*!=\s*'refs\/heads\/main'\s*\}\}/);

    // 4. Concurrent integration suites bind once on 127.0.0.1:0 AND no-keepalive.setup.js patches supertest.Test.prototype.serverAddress synchronously via srv.listen(0)
    const setupSrc = fs.readFileSync(path.join(ROOT, SETUP_REL), 'utf8');
    assert.match(setupSrc, /TestCtor\.prototype\.serverAddress\s*=/);
    assert.match(setupSrc, /srv\.listen\(0\)/);
    for (const rel of [
      'apps/server/test/booking-concurrency.integration.test.ts',
      'apps/server/test/invoice-status-events.integration.test.ts',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.match(src, /await app\.listen\(0,\s*'127\.0\.0\.1'\)/, `${rel} must bind HTTP server once on loopback`);
    }

    // 5. runUrl custom port / userinfo rejected
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, runUrl: 'https://github.com:8443/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194' }, noopFetch),
      /runUrl/,
    );
    await assert.rejects(
      () => mod.handleMainRedRun({ ...baseCtx, runUrl: 'https://user:pass@github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/46190390194' }, noopFetch),
      /runUrl/,
    );

    // 6. Multi-page Link: rel="next" pagination succeeds on api.github.com/repos/<repo>/issues
    const pageUrls = [];
    const pagedFetch = async (url, init = {}) => {
      const u = String(url);
      pageUrls.push(u);
      if (u.includes('/jobs')) return { ok: true, status: 200, json: async () => ({ jobs: [] }) };
      if (u.includes('/issues?') && !u.includes('page=2')) {
        return {
          ok: true,
          status: 200,
          headers: { get: (k) => (k.toLowerCase() === 'link' ? '<https://api.github.com/repositories/1092078528/issues?state=open&labels=main-red&per_page=100&page=2>; rel="next"' : null) },
          json: async () => [{ number: 500, pull_request: {} }],
        };
      }
      if (u.includes('page=2')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => [{ number: 777, title: '[main-red] existing' }],
        };
      }
      if (u.endsWith('/issues/777/comments') && init.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ id: 99 }) };
      }
      throw new Error(`unexpected fetch: ${u}`);
    };
    const pagedRes = await mod.handleMainRedRun(baseCtx, pagedFetch);
    assert.equal(pagedRes.action, 'commented');
    assert.equal(pagedRes.issueNumber, 777);
    assert.ok(pageUrls.some((u) => u.includes('page=2')), 'must follow valid api.github.com next page');

    // 7. Off-origin or off-path Link: rel="next" fails closed BEFORE sending Bearer token to untrusted URL
    for (const badLink of [
      '<https://evil.test/repos/KEYFLOWOS/KEYFLOWOS/issues?page=2>; rel="next"',
      '<https://api.github.com/repos/OTHER/REPO/issues?page=2>; rel="next"',
    ]) {
      const seenUrls = [];
      const evilLinkFetch = async (url) => {
        const u = String(url);
        seenUrls.push(u);
        if (u.includes('/jobs')) return { ok: true, status: 200, json: async () => ({ jobs: [] }) };
        return {
          ok: true,
          status: 200,
          headers: { get: (k) => (k.toLowerCase() === 'link' ? badLink : null) },
          json: async () => [],
        };
      };
      await assert.rejects(() => mod.handleMainRedRun(baseCtx, evilLinkFetch), /unsafe Link rel="next"/);
      assert.equal(seenUrls.some((u) => u.includes('evil.test') || u.includes('OTHER/REPO')), false);
    }
  });
});

describe('RND-F Packet 1 — PIPELINE-WATCHDOG (FU-L-089 / PIPE-NEW-1) & main-red auto-close', () => {
  const WATCH_REL = 'scripts/ci/pipeline-watch.mjs';
  const WATCH_WF_REL = '.github/workflows/pipeline-watchdog.yml';

  it('[FU-L-089-01] closeMainRedIssueOnGreen comments and closes open main-red issue on green main push', async () => {
    const mod = await import(`file://${path.join(ROOT, SCRIPT_REL)}`);
    assert.equal(typeof mod.closeMainRedIssueOnGreen, 'function');

    const requests = [];
    const closeFetch = async (url, init = {}) => {
      requests.push({ url: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null });
      if (String(url).includes('/issues?') && (init.method ?? 'GET') === 'GET') {
        return { ok: true, status: 200, json: async () => [{ number: 330, title: '[main-red] stale', state: 'open' }] };
      }
      if (String(url).endsWith('/issues/330/comments') && init.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ id: 501 }) };
      }
      if (String(url).endsWith('/issues/330') && init.method === 'PATCH') {
        return { ok: true, status: 200, json: async () => ({ number: 330, state: 'closed' }) };
      }
      throw new Error(`unexpected fetch: ${init.method ?? 'GET'} ${url}`);
    };

    const res = await mod.closeMainRedIssueOnGreen(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        eventName: 'push',
        headBranch: 'main',
        headSha: 'abcdef1234567890',
        runId: '50123456789',
        runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/50123456789',
        conclusion: 'success',
      },
      closeFetch,
    );
    assert.equal(res.action, 'closed');
    assert.equal(res.issueNumber, 330);
    const patch = requests.find((r) => r.method === 'PATCH' && r.url.endsWith('/issues/330'));
    assert.equal(patch?.body?.state, 'closed');

    // Non-success conclusion skips
    const skipped = await mod.closeMainRedIssueOnGreen(
      {
        token: 'tok',
        repository: 'KEYFLOWOS/KEYFLOWOS',
        eventName: 'push',
        headBranch: 'main',
        headSha: 'abcdef1234567890',
        runId: '50123456789',
        runUrl: 'https://github.com/KEYFLOWOS/KEYFLOWOS/actions/runs/50123456789',
        conclusion: 'failure',
      },
      closeFetch,
    );
    assert.equal(skipped.action, 'skipped');
  });

  it('[FU-L-089-02] W1 detects late (15m), missing (45m), self-clear, merge-conflict, skip-ci, awaiting-approval, queued, wrong-app, draft, and ignores old commit dates', async () => {
    const watch = await import(`file://${path.join(ROOT, WATCH_REL)}`);
    const rules = { requiredContexts: ['CI verdict (gating jobs)'] };
    const sha408 = 'ea34f6b234567890abcdef1234567890abcdef12';

    // #408 fixture: first seen 19:00:13, no Actions run at 19:16 -> late; at 19:46 -> missing
    const pr408 = { number: 408, baseRef: 'main', headSha: sha408, draft: false, createdAt: '2026-12-02T19:00:13Z' };
    const at16 = watch.findings({
      now: '2026-12-02T19:16:00Z',
      prs: [pr408],
      checkRuns: { [sha408]: [{ name: 'CI verdict (gating jobs)', app: { id: 99999 }, status: 'completed', conclusion: 'success' }] },
      rules,
      seen: { [sha408]: '2026-12-02T19:00:13Z' },
    });
    assert.equal(at16.findings.length, 1);
    assert.equal(at16.findings[0].kind, 'late');

    const at46 = watch.findings({
      now: '2026-12-02T19:46:00Z',
      prs: [pr408],
      checkRuns: { [sha408]: [] },
      rules,
      seen: { [sha408]: '2026-12-02T19:00:13Z' },
    });
    assert.equal(at46.findings.length, 1);
    assert.equal(at46.findings[0].kind, 'missing');

    // Runs arrive at 19:16:54 -> self-clears to resolved
    const cleared = watch.findings({
      now: '2026-12-02T19:16:54Z',
      prs: [pr408],
      checkRuns: {
        [sha408]: [{ name: 'CI verdict (gating jobs)', app: { id: 15368 }, status: 'in_progress', conclusion: null }],
      },
      rules,
      seen: { [sha408]: '2026-12-02T19:00:13Z' },
    });
    assert.equal(cleared.findings.length, 0);
    assert.equal(cleared.resolved.length, 1);
    assert.match(cleared.resolved[0].message, /resolved: runs arrived after 17 min/);

    // Distinct classifications: merge-conflict, skip-ci, awaiting-approval, queued->late, draft watched, old commit date first seen now does not fire
    const mixed = watch.findings({
      now: '2026-12-02T20:00:00Z',
      prs: [
        { number: 1, baseRef: 'main', headSha: '1111111111111111', mergeableState: 'dirty' },
        { number: 2, baseRef: 'main', headSha: '2222222222222222', headCommitMessage: 'docs: tweak [skip ci]' },
        { number: 3, baseRef: 'main', headSha: '3333333333333333' },
        { number: 4, baseRef: 'main', headSha: '4444444444444444' },
        { number: 5, baseRef: 'main', headSha: '5555555555555555', draft: true },
        { number: 6, baseRef: 'main', headSha: '6666666666666666', commitDate: '2026-11-01T00:00:00Z' },
      ],
      checkRuns: {
        '3333333333333333': [{ name: 'CI verdict (gating jobs)', app: { id: 15368 }, status: 'completed', conclusion: 'action_required' }],
        '4444444444444444': [{ name: 'CI verdict (gating jobs)', app: { id: 15368 }, status: 'queued', conclusion: null }],
      },
      rules,
      seen: {
        '4444444444444444': '2026-12-02T19:30:00Z',
        '5555555555555555': '2026-12-02T19:00:00Z',
      },
    });
    const byPr = Object.fromEntries(mixed.findings.map((f) => [f.prNumber, f.kind]));
    assert.deepEqual(byPr, {
      1: 'merge-conflict',
      2: 'skip-ci',
      3: 'awaiting-approval',
      4: 'late',
      5: 'missing',
    });
    assert.equal(byPr[6], undefined, 'head first seen now must not fire even with an old commitDate');
  });

  it('[FU-L-089-03] W2 stale-main-red, W3 orphan/filtered workflow/code_scanning, W4 advisory-on-main, and clean fixture self-test', async () => {
    const watch = await import(`file://${path.join(ROOT, WATCH_REL)}`);

    const res = watch.findings({
      now: '2026-12-02T20:00:00Z',
      mainRuns: [{ id: 9001, event: 'push', headBranch: 'main', status: 'completed', conclusion: 'success', createdAt: '2026-12-02T19:55:00Z' }],
      issues: [{ number: 330, state: 'open', labels: [{ name: 'main-red' }] }],
      rules: {
        requiredContexts: ['CI verdict (gating jobs)', 'Renamed Ghost Check'],
        codeScanningRequired: true,
        codeScanningRulePresent: false,
        workflows: [
          {
            path: '.github/workflows/ci-cd.yml',
            source: [
              'on:',
              '  pull_request:',
              '    paths:',
              '      - "apps/**"',
              'jobs:',
              '  ci-verdict:',
              '    name: CI verdict (gating jobs)',
            ].join('\n'),
          },
        ],
      },
      audit: [
        { id: 'GHSA-1111', source: 'pnpm audit', severity: 'high', lockfile: 'pnpm-lock.yaml' },
        { id: 'GHSA-1111', source: 'dependabot', severity: 'high', lockfile: 'pnpm-lock.yaml' },
        { id: 'GHSA-2222', source: 'dependabot', severity: 'moderate', lockfile: 'pnpm-lock.yaml' },
      ],
    });

    const kinds = res.findings.map((f) => `${f.rule}:${f.kind}`);
    assert.ok(kinds.includes('W2:stale-main-red'));
    assert.ok(kinds.includes('W3:filtered-required-workflow'));
    assert.ok(kinds.includes('W3:orphan-required-context'));
    assert.ok(res.findings.some((f) => f.rule === 'W3' && f.context === 'code_scanning'));
    assert.equal(res.findings.filter((f) => f.rule === 'W4').length, 1, 'deduplicates by advisory id and ignores moderate');

    // Scanner self-test: clean fixture produces 0 findings
    const clean = watch.findings({
      now: '2026-12-02T20:00:00Z',
      prs: [{ number: 10, baseRef: 'main', headSha: 'aaaaaaaaaaaaaaaa', createdAt: '2026-12-02T19:00:00Z' }],
      checkRuns: {
        aaaaaaaaaaaaaaaa: [{ name: 'CI verdict (gating jobs)', app: { id: 15368 }, status: 'completed', conclusion: 'success' }],
      },
      mainRuns: [{ id: 9001, event: 'push', headBranch: 'main', status: 'completed', conclusion: 'success', createdAt: '2026-12-02T19:55:00Z' }],
      issues: [],
      rules: {
        requiredContexts: ['CI verdict (gating jobs)'],
        codeScanningRequired: true,
        codeScanningRulePresent: true,
        workflows: [
          {
            path: '.github/workflows/ci-cd.yml',
            source: 'on:\n  pull_request:\njobs:\n  ci-verdict:\n    name: CI verdict (gating jobs)\n',
          },
        ],
      },
      audit: [],
    });
    assert.deepEqual(clean.findings, []);

    // Workflow security contract for pipeline-watchdog.yml
    const wfSrc = fs.readFileSync(path.join(ROOT, WATCH_WF_REL), 'utf8');
    assert.match(wfSrc, /cron:\s*["']\*\/15 \* \* \* \*["']/);
    assert.match(wfSrc, /issues:\s*write/);
    assert.doesNotMatch(wfSrc, /contents:\s*write/);
    assert.doesNotMatch(wfSrc, /pull-requests:\s*write/);
    const runLines = [...wfSrc.matchAll(/^\s*run:\s*(.+)$/gm)].map((m) => m[1]);
    assert.ok(runLines.length >= 1);
    for (const r of runLines) assert.doesNotMatch(r, /\$\{\{/);
  });
});
