/**
 * STATUS-ID-ALIAS round 3: review 2 findings on option D.
 *
 *   SIW-01  (security F1) a wave whose record lists two plan packets directly: a commit touching only a path both
 *           write sets hold counts for neither through the wave route; a path only one holds counts for that one.
 *   SIW-02  (security F1) the same when the record lists two single-plan ledger rows that alias the two packets.
 *   SIW-03  (security F2) a record whose wave_branch is not wave/<file name> counts for nothing (via would lie).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStatus } from '../lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pk = (id, extra = {}) => ({ id, step: 3, priority: 'P1', size: 'S', lane: 'web', track: 'launch', depends_on: [], title: id, ...extra });
const plan = (...packets) => ({ packets, validation: { critical_path: [] } });
const row = (id, aliases) => ({ id, stage: 'merged', aliases, party: 'claude', waiting_on: 'claude', lane: 'web', priority: 'P1', evidence: ['x'] });
const ledgerOf = (...rows) => ({ _about: {}, in_flight: rows, follow_ups: [], owner_queue: [] });
const sha = (n) => String(n).repeat(40).slice(0, 40);
const c = (n, subject, files) => ({ sha: sha(n), date: '2026-12-01T10:00:00Z', subject, body: '', files });
const build = (p, commits, { ledger = null, waves = null } = {}) =>
  buildStatus({ plan: p, prior: null, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-04T00:00:00Z', baseSha: null, ledger, waves });
const rowOf = (s, id) => s.packets.find((r) => r.id === id);
const AB = () => plan(pk('RR-A', { files: ['apps/web/shared.tsx', 'apps/web/a.tsx'] }), pk('RR-B', { files: ['apps/web/shared.tsx', 'apps/web/b.tsx'] }));

test('SIW-01: a wave listing two plan packets directly: a shared path counts for neither, an own path for its owner', () => {
  const waves = [{ name: 'v1-ab', packets: ['RR-A', 'RR-B'], commits: [sha(1), sha(2)] }];
  const shared = build(AB(), [c(1, 'fix(web): render the shared header', ['apps/web/shared.tsx'])], { waves });
  assert.equal(rowOf(shared, 'RR-A').status, 'todo');
  assert.equal(rowOf(shared, 'RR-B').status, 'todo');
  const own = build(AB(), [c(2, 'fix(web): render A', ['apps/web/shared.tsx', 'apps/web/a.tsx'])], { waves });
  assert.equal(rowOf(own, 'RR-A').status, 'done');
  assert.equal(rowOf(own, 'RR-B').status, 'todo');
});

test('SIW-02: the same when the record lists two single-plan ledger rows aliasing the two packets', () => {
  const ledger = ledgerOf(row('P901', ['RR-A']), row('P902', ['RR-B']));
  const waves = [{ name: 'v1-ab', packets: ['P901', 'P902'], commits: [sha(1)] }];
  const s = build(AB(), [c(1, 'fix(web): render the shared header', ['apps/web/shared.tsx'])], { ledger, waves });
  assert.equal(rowOf(s, 'RR-A').status, 'todo');
  assert.equal(rowOf(s, 'RR-B').status, 'todo');
});

test('SIW-03: a record whose wave_branch is not wave/<file name> counts for nothing', () => {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-wave-name-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof v === 'string' ? v : `${JSON.stringify(v, null, 1)}\n`);
  };
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    put('docs/reconstruction/V1-PLAN-RECUT.json', { _about: { snapshot: '2026-12-01' }, ...plan(pk('X', { files: ['apps/web/x.tsx'] })) });
    put('docs/reconstruction/handoff/V1-VERIFICATION.json', { _about: {}, checks: [] });
    git('add', '.');
    git('commit', '-q', '-m', 'chore: init');
    git('checkout', '-q', '-b', 'wave/v1-x');
    put('apps/web/x.tsx', 'export const x = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(web): render it');
    const reviewed = git('rev-parse', 'HEAD');
    // The record is filed under another wave's name.
    put('.agent-control/waves/v1-other.yaml', `wave_branch: "wave/v1-x"\nreviewed_head: "${reviewed}"\ncontrol_room_issue: 273\npackets:\n  - "X"\n`);
    git('add', '.');
    git('commit', '-q', '-m', 'chore(agent-control): wave record');
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Merge pull request #8 from org/wave/v1-x', 'wave/v1-x');
    const r = spawnSync(process.execPath, [path.join(here, '..', 'status.mjs'), '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const s = JSON.parse(fs.readFileSync(path.join(repo, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8'));
    assert.equal(s.packets.find((p) => p.id === 'X').status, 'todo');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
