/**
 * STATUS-ID-ALIAS round 5: review 3 (security) findings.
 *
 *   SIN-04  (F1) the wave route skips a commit whose subject names any id-shaped token that does not resolve to the
 *           packet (a follow-up id, a non-plan row, a P-number): D-404 counts commits that name NO id.
 *   SSG-01  (F2) generate() itself warns on stderr on a shallow clone, so bundle.mjs and any other caller is not silent.
 *   SIR-05  (F3) an alias token that is a common word (RED, WEB, FIX, ...) is refused.
 *   SWR-01  (F4) the wave record is read as it was merged (at the merge's second parent): a later edit of the record
 *           on main that lists another packet counts for nothing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };

test('SIN-04: a wave commit naming an id that does not resolve to the packet does not count for it', () => {
  const p = plan(pk('X', { files: ['apps/web/x.tsx'] }));
  for (const subject of ['fix(web): FU-L-099 tidy shared page', 'fix(web): P999 R2 something', 'fix(web): V1-OTHER-ROW tidy']) {
    const s = build(p, [c(1, subject, ['apps/web/x.tsx'])], { waves: [{ name: 'w', packets: ['X', 'FU-L-099'], commits: [sha(1)] }] });
    assert.equal(rowOf(s, 'X').status, 'todo', subject);
  }
  // Control: an id that resolves to X (its own alias) and a subject naming no id still count.
  const ledger = ledgerOf(row('V1-X-ROW', ['X']));
  for (const subject of ['fix(web): render it (V1-X-ROW)', 'fix(web): render it']) {
    const s = build(p, [c(1, subject, ['apps/web/x.tsx'])], { ledger, waves: [{ name: 'w', packets: ['V1-X-ROW'], commits: [sha(1)] }] });
    assert.equal(rowOf(s, 'X').status, 'done', subject);
  }
});

test('SIR-05: an alias token that is a common word is refused', () => {
  const p = plan(pk('X', { files: ['apps/web/x.tsx'] }));
  for (const bad of ['RED', 'WEB', 'FIX', 'FEAT', 'WIP', 'TEST', 'DOCS', 'GREEN']) {
    assert.throws(() => build(p, [], { ledger: ledgerOf(row('ROW-1', ['X', bad])) }), /alias token/, bad);
  }
  assert.doesNotThrow(() => build(p, [], { ledger: ledgerOf(row('KTDH', ['X'])) }));
});

function repoWithWave(mutate) {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-wave-r5-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof v === 'string' ? v : `${JSON.stringify(v, null, 1)}\n`);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  put('docs/reconstruction/V1-PLAN-RECUT.json', { _about: { snapshot: '2026-12-01' }, ...plan(pk('X', { files: ['apps/web/x.tsx'] }), pk('OTHER', { files: ['apps/web/o.tsx'] })) });
  put('docs/reconstruction/handoff/V1-VERIFICATION.json', { _about: {}, checks: [] });
  git('add', '.');
  git('commit', '-q', '-m', 'chore: init');
  git('checkout', '-q', '-b', 'wave/v1-w');
  put('apps/web/x.tsx', 'export const x = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'fix(web): render it');
  const reviewed = git('rev-parse', 'HEAD');
  const rec = (packet) => `wave_branch: "wave/v1-w"\nreviewed_head: "${reviewed}"\ncontrol_room_issue: 273\npackets:\n  - "${packet}"\n`;
  put('.agent-control/waves/v1-w.yaml', rec('OTHER'));
  git('add', '.');
  git('commit', '-q', '-m', 'chore(agent-control): wave record v1-w');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'Merge pull request #9 from org/wave/v1-w', 'wave/v1-w');
  mutate({ git, put, rec });
  return repo;
}

test('SWR-01: a record edited on main after its merge is read as merged', () => {
  const repo = repoWithWave(({ git, put, rec }) => {
    put('.agent-control/waves/v1-w.yaml', rec('X'));
    git('add', '.');
    git('commit', '-q', '-m', 'chore: retarget the record');
  });
  try {
    const r = spawnSync(process.execPath, [path.join(here, '..', 'status.mjs'), '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const s = JSON.parse(fs.readFileSync(path.join(repo, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8'));
    assert.equal(s.packets.find((p) => p.id === 'X').status, 'todo', 'the merged record listed OTHER, not X');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('SSG-01: generate() warns on stderr on a shallow clone (bundle.mjs and other callers are not silent)', () => {
  const base = fs.mkdtempSync(path.join(tmpdir(), 'kf-shallow-gen-'));
  const origin = repoWithWave(() => {});
  try {
    const clone = path.join(base, 'clone');
    execFileSync('git', ['clone', '-q', '--depth', '1', pathToFileURL(origin).href, clone], { env });
    const statusUrl = pathToFileURL(path.join(here, '..', 'status.mjs')).href;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(statusUrl)}); m.generate(process.cwd(), 'HEAD');`], { cwd: clone, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /warning: .*shallow/i);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
    fs.rmSync(origin, { recursive: true, force: true });
  }
});
