/**
 * HB-PLAN-TRUTH (RND-C packet 1; FU-L-078, FU-L-053 c and d). Immutable RED pins.
 *
 * Rule A4 (status.mjs write path), on a planted fixture, never the live counts:
 *   PT-01  the verification file is absent at the ref and the working tree records a PARTIAL verdict: status.mjs
 *          warns, refuses to write, names both sides and the fix, and the packet is not counted done on disk.
 *   PT-02  the file exists at the ref but differs from the working tree's: refused the same way.
 *   PT-03  the plan differs between the ref and the working tree: refused.
 *   PT-04  --stdout and --check are not refused (CI on main is unaffected), but the absent file is still warned.
 *   PT-05  tree and ref agree: the write goes ahead, the PARTIAL verdict moves the packet to in-progress, no warning.
 *
 * Rule A5 (every depends_on resolves), next.mjs:
 *   PT-06  an external id recorded done with evidence satisfies a dependency; one recorded open holds the packet
 *          without calling it a plan error; an id in neither plan nor the map is still a plan error.
 *   PT-07  external id records are validated: status done or open, done needs evidence.
 *   PT-08  on the committed files, H1-BETA-AI-OFF-PROOF and H1-BETA-ROLLBACK-RUNBOOK are not unresolvable (their
 *          dependencies V1-KEY-OFF-NAV and V1-FU-DEPLOY-ON-APPROVAL are merged on main), and no dependency of any
 *          PROGRAMME-PLAN-001 packet is unknown.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as nextMod from '../next.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..');
const STATUS_SCRIPT = path.join(here, '..', 'status.mjs');
const PLAN = 'docs/reconstruction/V1-PLAN-RECUT.json';
const VERIFICATION = 'docs/reconstruction/handoff/V1-VERIFICATION.json';
const STATUS_JSON = 'docs/reconstruction/handoff/V1-STATUS.json';
const STATUS_MD = 'docs/reconstruction/handoff/V1-STATUS.md';

const fixturePlan = (extra = []) => ({
  _about: { snapshot: '2026-12-01' },
  validation: { critical_path: [] },
  packets: [
    {
      id: 'FIX-A', title: 'fixture packet', kind: 'new', step: 3, lane: 'server', size: 'S', priority: 'P1', track: 'launch',
      depends_on: [], files: ['apps/server/src/a.ts'], decisions: [], scope: 's', definition_of_done: 'd', journeys: [], bugs: [],
    },
    ...extra,
  ],
});
const partial = { _about: {}, checks: [{ id: 'FIX-A', verdict: 'PARTIAL', checked_at_main: 'x', checked_on: '2026-12-02', batch: 1, missing: 'half', note: 'fixture' }] };
const verified = { _about: {}, checks: [{ id: 'FIX-A', verdict: 'VERIFIED', checked_at_main: 'x', checked_on: '2026-12-02', batch: 1, missing: null, note: 'fixture' }] };

/**
 * A temporary repo whose `main` holds the plan and a fix commit naming FIX-A (so main alone counts it done,
 * uncertain), with `atRef` written at main and `inTree` written over it uncommitted.
 */
function fixtureRepo({ atRef = {}, inTree = {} }) {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-plan-truth-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, value) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof value === 'string' ? value : `${JSON.stringify(value, null, 1)}\n`);
  };
  git('init', '-q', '-b', 'main');
  put(PLAN, fixturePlan());
  fs.mkdirSync(path.join(repo, 'docs/reconstruction/handoff'), { recursive: true });
  put('docs/reconstruction/handoff/.keep', '');
  for (const [rel, v] of Object.entries(atRef)) put(rel, v);
  git('add', '.');
  git('commit', '-q', '-m', 'chore: init');
  put('apps/server/src/a.ts', 'export const a = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'fix(server): FIX-A server half');
  for (const [rel, v] of Object.entries(inTree)) put(rel, v);
  return repo;
}

const runStatus = (repo, args) => spawnSync(process.execPath, [STATUS_SCRIPT, ...args], { cwd: repo, encoding: 'utf8' });
const cleanup = (repo) => fs.rmSync(repo, { recursive: true, force: true });

test('PT-01: verification absent at the ref, PARTIAL in the tree: warn, refuse to write, name both sides and the fix', () => {
  const repo = fixtureRepo({ inTree: { [VERIFICATION]: partial } });
  try {
    const r = runStatus(repo, ['--ref', 'main']);
    assert.match(r.stderr, /V1-VERIFICATION\.json is absent at main/, 'a missing verification file must be warned on stderr');
    assert.notEqual(r.status, 0, 'the write must be refused');
    assert.match(r.stderr, /refus/i);
    assert.match(r.stderr, /working tree/);
    assert.match(r.stderr, /docs\/reconstruction\/handoff\/V1-VERIFICATION\.json/);
    assert.match(r.stderr, /main \([0-9a-f]{8}\)/, 'the error names the ref and its commit');
    assert.match(r.stderr, /--ref HEAD/);
    assert.match(r.stderr, /D-347/);
    assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), false, 'no status file may be written');
    assert.equal(fs.existsSync(path.join(repo, STATUS_MD)), false);
  } finally {
    cleanup(repo);
  }
});

test('PT-02: verification at the ref differs from the tree: refuse to write', () => {
  const repo = fixtureRepo({ atRef: { [VERIFICATION]: verified }, inTree: { [VERIFICATION]: partial } });
  try {
    const r = runStatus(repo, ['--ref', 'main']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /V1-VERIFICATION\.json differs/);
    assert.doesNotMatch(r.stderr, /is absent at/);
    assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), false);
  } finally {
    cleanup(repo);
  }
});

test('PT-03: the plan differs between the ref and the tree: refuse to write', () => {
  const repo = fixtureRepo({
    atRef: { [VERIFICATION]: partial },
    inTree: { [PLAN]: fixturePlan([{ ...fixturePlan().packets[0], id: 'FIX-B', files: ['apps/server/src/b.ts'] }]) },
  });
  try {
    const r = runStatus(repo, ['--ref', 'main']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /V1-PLAN-RECUT\.json differs/);
    assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), false);
  } finally {
    cleanup(repo);
  }
});

test('PT-04: --stdout and --check are never refused, and the absent file is still warned', () => {
  const repo = fixtureRepo({ inTree: { [VERIFICATION]: partial } });
  try {
    const out = runStatus(repo, ['--ref', 'main', '--stdout']);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /FIX-A/);
    assert.match(out.stderr, /V1-VERIFICATION\.json is absent at main/);
    assert.doesNotMatch(out.stderr, /refus/i);
    const check = runStatus(repo, ['--ref', 'main', '--check']);
    assert.match(check.stdout, /V1-STATUS is (current|STALE)/);
    assert.doesNotMatch(check.stderr, /refus/i);
    assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), false);
  } finally {
    cleanup(repo);
  }
});

test('PT-05: tree and ref agree: the write goes ahead and the PARTIAL verdict is counted', () => {
  const repo = fixtureRepo({ atRef: { [VERIFICATION]: partial } });
  try {
    const r = runStatus(repo, ['--ref', 'main']);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /absent|differs|refus/i);
    const status = JSON.parse(fs.readFileSync(path.join(repo, STATUS_JSON), 'utf8'));
    const row = status.packets.find((p) => p.id === 'FIX-A');
    assert.equal(row.status, 'in-progress');
    assert.equal(row.derived_from, 'code-commit-subject+partial');
  } finally {
    cleanup(repo);
  }
});

const v1Status = { _generated: { main_sha: 'abc' }, packets: [{ id: 'V-DONE', status: 'done' }], ready: [] };
const ledger = { _about: { lane_to_party: { web: 'claude' } }, in_flight: [], follow_ups: [], owner_queue: [] };
const g = (id, depends_on) => ({ id, status: 'todo', confidence: 'firm', kind: 'build', lane: 'web', priority: 'P1', phase: 6, depends_on });

test('PT-06: an external id done with evidence satisfies a dependency; an open one holds; an unknown one is a plan error', () => {
  const plan = {
    external_ids: {
      'EXT-DONE': { status: 'done', what: 'merged elsewhere', evidence: ['abc1234 (PR #1)'] },
      'EXT-OPEN': { status: 'open', what: 'tracked elsewhere, not built' },
    },
    packets: [g('G-10', ['V-DONE', 'EXT-DONE']), g('G-11', ['EXT-OPEN']), g('G-12', ['NOWHERE-9'])],
  };
  const n = nextMod.buildNext({ ledger, v1Status, plan });
  assert.deepEqual(n.unresolvable, [{ id: 'G-12', unknown_deps: ['NOWHERE-9'] }]);
  assert.ok(n.pull.claude.some((x) => x.id === 'G-10'), 'a dependency recorded done elsewhere is met');
  assert.ok(!n.pull.claude.some((x) => x.id === 'G-11'), 'a dependency recorded open holds the packet');
});

test('PT-07: external id records are validated', () => {
  assert.equal(typeof nextMod.externalIdErrors, 'function', 'next.mjs exports externalIdErrors');
  assert.deepEqual(nextMod.externalIdErrors({ external_ids: { A: { status: 'done', evidence: ['x'] }, B: { status: 'open' } }, packets: [] }), []);
  const errs = nextMod.externalIdErrors({ external_ids: { A: { status: 'done', evidence: [] }, B: { status: 'maybe' }, C: { status: 'open' } }, packets: [{ id: 'C' }] });
  assert.ok(errs.some((e) => e.includes('A: done with no evidence')));
  assert.ok(errs.some((e) => e.includes('B: unknown status "maybe"')));
  assert.ok(errs.some((e) => e.includes('C: is a plan packet')));
});

test('PT-08: on the committed files no PROGRAMME-PLAN-001 dependency is unknown; the two beta packets are not held', () => {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const pp = read('docs/reconstruction/PROGRAMME-PLAN-001.json');
  const v1 = read('docs/reconstruction/handoff/V1-STATUS.json');
  const n = nextMod.buildNext({ ledger: read('docs/reconstruction/WORK-LEDGER.json'), v1Status: v1, plan: pp });
  const held = n.unresolvable.map((u) => u.id);
  assert.ok(!held.includes('H1-BETA-AI-OFF-PROOF'), 'H1-BETA-AI-OFF-PROOF is held by V1-KEY-OFF-NAV, merged on main');
  assert.ok(!held.includes('H1-BETA-ROLLBACK-RUNBOOK'), 'H1-BETA-ROLLBACK-RUNBOOK is held by V1-FU-DEPLOY-ON-APPROVAL, merged on main');
  // Rule A5 over every packet, not only the firm todo ones next.mjs offers.
  const known = new Set([...v1.packets.map((p) => p.id), ...pp.packets.map((p) => p.id), ...Object.keys(pp.external_ids ?? {})]);
  const unknown = pp.packets.flatMap((p) => (p.depends_on ?? []).filter((d) => !known.has(d)).map((d) => `${p.id} -> ${d}`));
  assert.deepEqual(unknown, []);
  assert.deepEqual(nextMod.externalIdErrors?.(pp) ?? ['externalIdErrors missing'], []);
  for (const id of ['V1-AR-ACCESS-1', 'V1-AR-ACCESS-2a', 'V1-AR-ACCESS-2b', 'V1-KEY-OFF-NAV', 'V1-FU-DEPLOY-ON-APPROVAL']) {
    assert.equal(pp.external_ids[id].status, 'done', id);
    assert.match(pp.external_ids[id].evidence.join(' '), /PR #\d+/, `${id} cites its merge`);
  }
});
