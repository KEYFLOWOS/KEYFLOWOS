/**
 * Preload for the auto-merge-admitted.mjs CLI tests (F9). Loaded with
 * `node --import` BEFORE the real CLI, it replaces global fetch.
 *
 * GLOBAL FETCH IS REPLACED: every response is an in-memory fixture. No
 * request is forwarded to the network, an unexpected request throws, and the
 * merge PUT is answered here, so no merge ever leaves this process.
 *
 * KF_SYNTHETIC_GITHUB_FILE  file holding the JSON scenario (see merge-cli.spec.mjs).
 *   A file, not an environment value: Linux caps one environment string at
 *   128 KiB, and a paginated #80 scenario is larger.
 * KF_SYNTHETIC_TRACE   file the request trace is written to on exit
 *
 * The control-room ledger (V1-FU-LEDGER-273) is served per issue:
 *   comments_by_snapshot      issue #80, one list per PR snapshot (the archived issue);
 *   comments_by_issue         { "<n>": [list per snapshot] }, replacing the above for every issue it names;
 *   unreadable_issues         [n]: that issue's comment list answers 500;
 *   comments_by_id            { "<id>": REST comment } for GET /issues/comments/<id>.
 * With no comments_by_issue entry, the active #273 is served empty, as it is
 * before anyone posts authority there. Any other issue throws.
 */
import fs from 'node:fs';

const source = process.env.KF_SYNTHETIC_GITHUB_FILE;
const scenario = source ? JSON.parse(fs.readFileSync(source, 'utf8')) : null;
if (!scenario) throw new Error('KF_SYNTHETIC_GITHUB_FILE is required; refusing to run the CLI without the fixture');

const root = `/repos/${scenario.repo}`;
const trace = [];
let snapshot = -1;

const ok = (data, status = 200) => ({ ok: true, status, statusText: 'OK', json: async () => data, text: async () => JSON.stringify(data) });
const missing = () => ({ ok: false, status: 404, statusText: 'Not Found', json: async () => ({}), text: async () => 'not found' });

/** One page of a list, as the CLI's apiAll() asks for it. */
function page(list, search) {
  const params = new URLSearchParams(search);
  const per = Number(params.get('per_page') || 30);
  const n = Number(params.get('page') || 1);
  return list.slice((n - 1) * per, n * per);
}

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const method = init.method || 'GET';
  const request = { method, path: u.pathname + u.search };
  trace.push(request);
  if (u.protocol !== 'https:' || u.hostname !== 'api.github.com' || !u.pathname.startsWith(root + '/')) {
    throw new Error(`synthetic fixture rejected ${method} ${url}; no network access`);
  }
  const path = u.pathname.slice(root.length);
  if (method === 'GET' && path === `/pulls/${scenario.pr.number}`) {
    snapshot += 1;
    const pr = scenario.pr_by_snapshot?.[snapshot] ?? scenario.pr;
    return ok({
      number: pr.number,
      state: pr.state,
      draft: pr.draft,
      title: 'synthetic',
      head: { sha: pr.head_sha, ref: pr.head_ref },
      base: { sha: pr.base_sha },
    });
  }
  const files = { '/contents/.agent-control/active-packet.yaml': scenario.active, '/contents/.agent-control/claude-return.yaml': scenario.ret };
  if (method === 'GET' && Object.hasOwn(files, path)) {
    return files[path] === null ? missing() : ok({ content: Buffer.from(files[path]).toString('base64') });
  }
  if (method === 'GET' && path.startsWith('/compare/')) {
    const answer = scenario.compare?.[path.slice('/compare/'.length)];
    return answer ? ok(answer) : missing();
  }
  if (method === 'GET' && path === '/actions/runs') return ok({ workflow_runs: scenario.runs });
  if (method === 'GET' && path === `/pulls/${scenario.pr.number}/reviews`) return ok(page(scenario.reviews, u.search));
  if (method === 'GET' && path === `/issues/${scenario.pr.number}/events`) return ok(page(scenario.events, u.search));
  const issueList = method === 'GET' && path.match(/^\/issues\/(\d+)\/comments$/);
  if (issueList) {
    const n = issueList[1];
    if ((scenario.unreadable_issues || []).map(String).includes(n)) {
      return { ok: false, status: 500, statusText: 'Internal Server Error', json: async () => ({}), text: async () => 'synthetic outage' };
    }
    const snapshots = scenario.comments_by_issue?.[n] ?? (n === '80' ? scenario.comments_by_snapshot : n === '273' ? [[]] : null);
    if (!snapshots) throw new Error(`synthetic fixture rejected unexpected ${method} ${u.pathname}; no network access`);
    const comments = snapshots[Math.min(Math.max(snapshot, 0), snapshots.length - 1)];
    return ok(page(comments, u.search));
  }
  const single = method === 'GET' && path.match(/^\/issues\/comments\/(\d+)$/);
  if (single && scenario.comments_by_id && Object.hasOwn(scenario.comments_by_id, single[1])) return ok(scenario.comments_by_id[single[1]]);
  if (single) return missing();
  if (method === 'PUT' && path === `/pulls/${scenario.pr.number}/merge`) {
    request.body = JSON.parse(init.body);
    return ok({ merged: true, sha: 'e'.repeat(40), message: 'SYNTHETIC: answered in-process; no merge was sent' });
  }
  throw new Error(`synthetic fixture rejected unexpected ${method} ${u.pathname}; no network access`);
};

process.on('exit', () => {
  if (process.env.KF_SYNTHETIC_TRACE) fs.writeFileSync(process.env.KF_SYNTHETIC_TRACE, JSON.stringify(trace, null, 2));
});
