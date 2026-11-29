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
const SETUP_REL = 'apps/server/test/no-keepalive.setup.ts';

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

  it('[P289-03] server vitest configs wire no-keepalive.setup.ts to disable Node 22 pooled keep-alive ECONNRESET flakes', () => {
    const setupPath = path.join(ROOT, SETUP_REL);
    assert.ok(fs.existsSync(setupPath), `${SETUP_REL} must exist`);
    const setupSrc = fs.readFileSync(setupPath, 'utf8');
    assert.match(setupSrc, /http\.globalAgent\.keepAlive\s*=\s*false/, 'must disable http.globalAgent.keepAlive');
    assert.match(setupSrc, /https\.globalAgent\.keepAlive\s*=\s*false/, 'must disable https.globalAgent.keepAlive');

    for (const cfgRel of ['apps/server/vitest.config.ts', 'apps/server/vitest.integration.config.ts']) {
      const cfgSrc = fs.readFileSync(path.join(ROOT, cfgRel), 'utf8');
      assert.match(cfgSrc, /setupFiles.*no-keepalive\.setup\.ts/s, `${cfgRel} must register test/no-keepalive.setup.ts in setupFiles`);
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
});
