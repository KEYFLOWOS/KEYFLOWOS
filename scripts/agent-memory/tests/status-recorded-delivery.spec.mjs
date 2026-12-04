/**
 * STATUS-RECORDED-DELIVERY, part 1 (RND-STATUS-ID-ALIAS pass 2, sections P2.5 and P2.6). Part 1 needs no owner
 * ruling: the MOOT route and guard G-ALIAS-5. Part 2 (the `delivered_by` route, SRD-01 to SRD-04, SRD-06, SRD-08)
 * waits on OQ-ALIAS2-02 and is not here.
 *
 * MOOT route (absorbs FU-STATUS-MOOT-PACKETS). A MOOT check in V1-VERIFICATION.json carries `ruling: "D-nnn"`. It
 * settles a todo packet (done, `<derivation>+moot`, certain, the ruling shown) only when that ruling is a ruled row of
 * BUILD-MAP-001.md section (g) at the ref, and the row names the packet id as a whole token. Anything else throws.
 *
 *   SRD-05   a MOOT check whose ruling row names the packet settles a todo packet; every other shape throws
 *            (no ruling, a ruling absent from the build map, a row that does not name the packet: the D-332 shape,
 *            a question row only, a row outside section (g), a malformed ruling, a ruling on another verdict, no
 *            build map at all).
 *   SRD-05b  existing verdict behaviour is unchanged (MOOT on a commit-named packet, PARTIAL and NOT_FOUND on todo).
 *   SRD-05c  end to end: status.mjs reads the build map at the ref, lists it as an input, and refuses a write while
 *            the working tree's build map differs from the ref's (D-347).
 *   SRD-07   (moot half) the ready list and buildNext no longer offer a moot packet; its dependents become ready.
 *
 * Guard G-ALIAS-5, "named but not counted". A v1 packet that does not read done and has no check in
 * V1-VERIFICATION.json is an error when main's full history holds delivery-strength evidence naming it as a whole
 * token: a first-parent "Merge pull request #N" message (subject or body), a merge commit whose subject contains
 * pkt/V1-<id>, a `test` commit subject, or a fix, feat, refactor, perf, ci or build commit's subject or body. docs and
 * chore mentions do not count. Any check silences it, and so does an entry in V1-VERIFICATION.json's
 * `g_alias_5_acknowledged` list, which may only shrink (registered in scripts/os/ledger-sizes.mjs): an entry
 * that no longer fires is itself an error.
 *
 *   GA5-01  each evidence form fires.
 *   GA5-02  docs, chore, test bodies, a non-first-parent PR merge, a prefix id, and a done packet do not fire.
 *   GA5-03  any check, or an acknowledgement entry, silences it.
 *   GA5-04  a stale or malformed acknowledgement entry is an error.
 *   GA5-05  end to end: status.mjs --guard (and --check) fail on a hit and pass once it is acknowledged; a shallow
 *           clone is refused, not passed.
 *   GA5-06  the real repo: at f57b9667d the rule gives exactly the record's 17 ids; at HEAD the guard passes (on a
 *           shallow clone, as in CI's Type Check job, the guard must refuse instead).
 *   GA5-07  CI runs the guard on full history (FU-STATUS-CHECK-IN-CI): the gate-ledgers job checks out with
 *           fetch-depth: 0 and runs status.mjs --guard --ref HEAD.
 *   GA5-08  the acknowledgement list is registered in ledger-sizes.mjs with direction 'shrink'.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as lib from '../lib.mjs';
import { buildNext } from '../next.mjs';

const { buildStatus } = lib;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..');
const STATUS_SCRIPT = path.join(here, '..', 'status.mjs');
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };

const pk = (id, extra = {}) => ({ id, step: 3, priority: 'P1', size: 'S', lane: 'server', track: 'launch', depends_on: [], title: id, files: [`apps/server/${id.toLowerCase()}.ts`], ...extra });
const plan = (...packets) => ({ packets, validation: { critical_path: [] } });
const sha = (n) => String(n).repeat(40).slice(0, 40);
const c = (n, subject, files, body = '') => ({ sha: sha(n), date: '2026-12-01T10:00:00Z', subject, body, files });
const moot = (id, ruling, extra = {}) => ({ id, verdict: 'MOOT', ...(ruling === undefined ? {} : { ruling }), ...extra });
const ver = (...checks) => ({ _about: {}, checks });
const rowOf = (s, id) => s.packets.find((r) => r.id === id);

/** A build map with an open-decisions table, a rulings table in section (g), and a section (h) after it. */
const BUILD_MAP = [
  '# Build map',
  '',
  '## (f) Coverage ledger',
  '',
  '| D-500 | `S0-X` is moot (outside section (g)). | none |',
  '',
  '## (g) Open decisions for the owner (and ChatGPT where marked)',
  '',
  '| Id | Decision | Gates |',
  '|---|---|---|',
  '| D-401 | **Question.** Is `S0-X` moot? | S0-X |',
  '',
  '### Owner rulings, 2026-12-02',
  '',
  '| Id | Ruling | Effect on the queue |',
  '|---|---|---|',
  '| D-332 | Triage the open Dependabot PRs to merge or close with a reason. | none |',
  '| D-394 | "All recommended." `S0-X` is moot. | S0-X leaves the queue |',
  '| D-395 | `S0-X-2` is moot. | none |',
  '',
  '## (h) Judge dispositions',
  '',
  '| D-600 | `S0-X` is moot (outside section (g)). | none |',
  '',
].join('\n');

const build = (p, { commits = [], verification = null, buildMap = BUILD_MAP, prior = null } = {}) =>
  buildStatus({ plan: p, prior, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-04T00:00:00Z', baseSha: null, verification, buildMap });

// ------------------------------------------------------------------------------------------------ MOOT route

test('SRD-05: a MOOT check citing a section (g) ruling row that names the packet settles a todo packet', () => {
  const s = build(plan(pk('S0-X')), { verification: ver(moot('S0-X', 'D-394')) });
  const r = rowOf(s, 'S0-X');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.equal(r.derived_from, 'no-evidence+moot');
  assert.equal(r.uncertain, false);
  assert.equal(r.ruling, 'D-394');
  // A packet the prior status file recorded todo.
  const prior = { packets: [{ id: 'S0-X', status: 'todo' }] };
  const r2 = rowOf(build(plan(pk('S0-X')), { verification: ver(moot('S0-X', 'D-394')), prior }), 'S0-X');
  assert.equal(r2.status, 'done');
  assert.equal(r2.derived_from, 'prior-status-file+moot');
  assert.equal(r2.ruling, 'D-394');
  // The legend explains every new derivation.
  const legend = s._generated.how_status_is_derived;
  for (const k of ['no-evidence+moot', 'prior-status-file+moot', 'reverted+moot']) assert.ok(legend[k], k);
  assert.ok(s._generated.inputs.some((i) => i.startsWith('docs/reconstruction/BUILD-MAP-001.md')), JSON.stringify(s._generated.inputs));
});

test('SRD-05: every other MOOT or ruling shape throws (fail closed)', () => {
  const p = plan(pk('S0-X'), pk('S0-Y'));
  const cases = [
    ['no ruling', ver(moot('S0-X'))],
    ['a ruling absent from the build map', ver(moot('S0-X', 'D-999'))],
    ['a ruling row that does not name the packet (the D-332 shape)', ver(moot('S0-X', 'D-332'))],
    ['a ruling row that names a longer id only', ver(moot('S0-Y', 'D-395'))],
    ['a question row only, never ruled', ver(moot('S0-X', 'D-401'))],
    ['a row before section (g)', ver(moot('S0-X', 'D-500'))],
    ['a row after section (g)', ver(moot('S0-X', 'D-600'))],
    ['a malformed ruling', ver(moot('S0-X', 'D-394; anything'))],
    ['a ruling that is not a string', ver(moot('S0-X', 394))],
    ['a ruling on a VERIFIED check', ver({ id: 'S0-X', verdict: 'VERIFIED', ruling: 'D-394' })],
    ['a ruling on a NOT_FOUND check', ver({ id: 'S0-X', verdict: 'NOT_FOUND', ruling: 'D-394' })],
    ['later_rows_read with no ruling', ver({ id: 'S0-X', verdict: 'NOT_FOUND', later_rows_read: [] })],
  ];
  for (const [why, v] of cases) assert.throws(() => build(p, { verification: v }), /ruling|MOOT/, why);
  // No build map at all: the ruling cannot be checked, so it is refused.
  assert.throws(() => build(p, { verification: ver(moot('S0-X', 'D-394')), buildMap: null }), /BUILD-MAP|build map/);
  // The ruling is checked even where the packet is not todo (a commit names it): a bad citation is never silent.
  const named = [c(1, 'fix(server): S0-X', ['apps/server/s0-x.ts'])];
  assert.throws(() => build(p, { commits: named, verification: ver(moot('S0-X', 'D-332')) }), /ruling/);
});

test('SRD-05b: existing verdict behaviour is unchanged', () => {
  const p = plan(pk('S0-X'));
  const named = [c(1, 'fix(server): S0-X', ['apps/server/s0-x.ts'])];
  // MOOT on a commit-named packet still settles it, with or without a ruling.
  assert.equal(rowOf(build(p, { commits: named, verification: ver(moot('S0-X')), buildMap: null }), 'S0-X').derived_from, 'code-commit-subject+moot');
  assert.equal(rowOf(build(p, { commits: named, verification: ver(moot('S0-X', 'D-394')) }), 'S0-X').derived_from, 'code-commit-subject+moot');
  // PARTIAL on a todo packet still moves it to in-progress; NOT_FOUND on a todo packet changes nothing.
  assert.equal(rowOf(build(p, { verification: ver({ id: 'S0-X', verdict: 'PARTIAL' }) }), 'S0-X').derived_from, 'no-evidence+partial');
  const nf = rowOf(build(p, { verification: ver({ id: 'S0-X', verdict: 'NOT_FOUND' }) }), 'S0-X');
  assert.equal(nf.status, 'todo');
  assert.equal(nf.derived_from, 'no-evidence');
  // No check, no change; and a todo packet with no check reads as before, build map or not.
  assert.equal(rowOf(build(p, { buildMap: null }), 'S0-X').derived_from, 'no-evidence');
});

test('SRD-07 (moot half): a moot packet leaves the ready list and buildNext; its dependents become ready', () => {
  const p = plan(pk('S0-X'), pk('S0-NEXT', { depends_on: ['S0-X'] }), pk('S0-Z'));
  const before = build(p);
  assert.deepEqual(before.ready.map((r) => r.id).sort(), ['S0-X', 'S0-Z']);
  const s = build(p, { verification: ver(moot('S0-X', 'D-394')) });
  assert.deepEqual(s.ready.map((r) => r.id).sort(), ['S0-NEXT', 'S0-Z']);
  const ledger = { _about: { lane_to_party: { server: 'claude' }, wip_limits: { claude: 9 } }, in_flight: [], follow_ups: [], owner_queue: [] };
  const n = buildNext({ ledger, v1Status: s, plan: { packets: [] } });
  const offered = JSON.stringify(n.pull);
  assert.ok(!offered.includes('"S0-X"'), offered);
  assert.ok(offered.includes('"S0-NEXT"'), offered);
});

/** A git repo with a plan, a verification file and a build map at main. Returns { repo, git, put, commit }. */
function fixtureRepo({ packets, checks = [], acknowledged = undefined, buildMap = BUILD_MAP }) {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-srd-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), text);
  };
  const commit = (msg, rel = null, text = null) => {
    if (rel) put(rel, text ?? `${msg}\n`);
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', msg);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  put(lib.PLAN_PATH, `${JSON.stringify({ _about: { snapshot: '2026-12-01' }, validation: { critical_path: [] }, packets }, null, 1)}\n`);
  put(lib.VERIFICATION_PATH, `${JSON.stringify({ _about: {}, checks, ...(acknowledged ? { g_alias_5_acknowledged: acknowledged } : {}) }, null, 1)}\n`);
  if (buildMap !== null) put(lib.BUILD_MAP_PATH, buildMap);
  commit('chore: init');
  return { repo, git, put, commit };
}
const runStatus = (cwd, args) => spawnSync(process.execPath, [STATUS_SCRIPT, ...args], { cwd, encoding: 'utf8' });

test('SRD-05c: status.mjs reads the build map at the ref and refuses a write while the tree copy differs', () => {
  const f = fixtureRepo({ packets: [pk('S0-X')], checks: [moot('S0-X', 'D-394')] });
  try {
    const r = runStatus(f.repo, ['--ref', 'main']);
    assert.equal(r.status, 0, r.stderr);
    const s = JSON.parse(fs.readFileSync(path.join(f.repo, lib.STATUS_JSON_PATH), 'utf8'));
    const x = s.packets.find((p) => p.id === 'S0-X');
    assert.equal(x.status, 'done', JSON.stringify(x));
    assert.equal(x.derived_from, 'no-evidence+moot');
    // The build map in the working tree drops the ruling: the write is refused (D-347), --stdout still works.
    f.put(lib.BUILD_MAP_PATH, BUILD_MAP.replace('`S0-X` is moot.', 'nothing.'));
    const refused = runStatus(f.repo, ['--ref', 'main']);
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stderr, /BUILD-MAP-001\.md/);
    assert.equal(runStatus(f.repo, ['--ref', 'main', '--stdout']).status, 0);
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ G-ALIAS-5

/** A history entry for namedButNotCounted: newest first, like git log. */
const h = (n, subject, { body = '', parents = 1 } = {}) => ({ sha: sha(n), parents: Array.from({ length: parents }, (_, i) => sha(`${n}${i}`)), subject, body });
const guard = ({ packets, history, firstParent = [], verification = ver(), commits = [] }) => {
  const p = plan(...packets);
  const status = build(p, { commits, verification });
  return lib.namedButNotCounted({ status, verification, history, firstParent: new Set(firstParent.map(sha)) });
};
const hitIds = (g) => g.unacknowledged.map((x) => x.id);

test('GA5-01: each delivery-strength evidence form fires', () => {
  const X = [pk('X-ONE')];
  const forms = [
    ['a first-parent PR merge subject', [h(1, 'Merge pull request #239 from org/X-ONE', { parents: 2 })], [1], 'pr-merge'],
    ['a first-parent PR merge body', [h(1, 'Merge pull request #239 from org/wave/m10', { parents: 2, body: 'P3 (X-ONE)' })], [1], 'pr-merge'],
    ['a merge whose subject holds pkt/V1-<id>, on any parent', [h(1, "Merge remote-tracking branch 'origin/pkt/V1-X-ONE' into wave/m10", { parents: 2 })], [], 'pkt-merge'],
    ['a test subject', [h(1, 'test(server): RED X-ONE contract')], [], 'test'],
    ['a fix subject', [h(1, 'fix(server): X-ONE')], [], 'fix'],
    ['a feat body', [h(1, 'feat(server): something', { body: 'Delivers X-ONE.' })], [], 'feat'],
    ['a ci subject', [h(1, 'ci(merge-queue): X-ONE merge_group')], [], 'ci'],
    ['a build body', [h(1, 'build: bump', { body: 'for X-ONE' })], [], 'build'],
    ['a refactor subject', [h(1, 'refactor: X-ONE')], [], 'refactor'],
    ['a perf subject', [h(1, 'perf: X-ONE')], [], 'perf'],
  ];
  for (const [why, history, firstParent, form] of forms) {
    const g = guard({ packets: X, history, firstParent });
    assert.deepEqual(hitIds(g), ['X-ONE'], why);
    assert.deepEqual(g.unacknowledged[0].evidence, [{ sha: sha(1), form }], why);
  }
});

test('GA5-02: bookkeeping mentions, non-first-parent PR merges, prefix ids and done packets do not fire', () => {
  const X = [pk('X-ONE')];
  const quiet = [
    ['a docs subject and body', [h(1, 'docs: record X-ONE', { body: 'X-ONE waits.' })], []],
    ['a chore subject', [h(1, 'chore(agent-control): X-ONE claim')], []],
    ['a test body only', [h(1, 'test(server): a spec', { body: 'X-ONE' })], []],
    ['a PR merge that is not first-parent', [h(1, 'Merge pull request #5 from org/x', { parents: 2, body: 'X-ONE' })], []],
    ['a non-PR first-parent merge body', [h(1, "Merge branch 'main' into pkt/V1-OTHER", { parents: 2, body: 'X-ONE' })], [1]],
    ['a longer id', [h(1, 'fix(server): X-ONE-2')], []],
    ['a revert', [h(1, 'Revert "fix(server): X-ONE"')], []],
    ['a pkt/V1-<id> subject on a single-parent commit', [h(1, 'pkt/V1-X-ONE notes')], []],
  ];
  for (const [why, history, firstParent] of quiet) assert.deepEqual(hitIds(guard({ packets: X, history, firstParent })), [], why);
  // A packet that reads done is never a hit, whatever names it.
  const done = guard({ packets: X, history: [h(1, 'test(server): RED X-ONE')], commits: [c(2, 'fix(server): X-ONE', ['apps/server/x-one.ts'])] });
  assert.deepEqual(hitIds(done), []);
});

test('GA5-03: any recorded check, or an acknowledgement entry, silences the rule', () => {
  const X = [pk('X-ONE')];
  const history = [h(1, 'test(server): RED X-ONE')];
  for (const verdict of ['NOT_FOUND', 'PARTIAL', 'VERIFIED']) {
    assert.deepEqual(hitIds(guard({ packets: X, history, verification: ver({ id: 'X-ONE', verdict }) })), [], verdict);
  }
  const acked = guard({ packets: X, history, verification: { ...ver(), g_alias_5_acknowledged: [{ id: 'X-ONE', reason: 'named by #239; awaits its recorded check' }] } });
  assert.deepEqual(hitIds(acked), []);
  assert.deepEqual(acked.acknowledged, ['X-ONE']);
  assert.deepEqual(acked.errors, []);
});

test('GA5-04: a stale or malformed acknowledgement entry is an error', () => {
  const X = [pk('X-ONE'), pk('Y-TWO')];
  const history = [h(1, 'test(server): RED X-ONE')];
  const ack = (...list) => ({ ...ver(), g_alias_5_acknowledged: list });
  const reason = 'named by #239; awaits its recorded check';
  const cases = [
    ['an entry that no longer fires', ack({ id: 'X-ONE', reason }, { id: 'Y-TWO', reason }), /Y-TWO/],
    ['an entry that also has a check', { ...ack({ id: 'X-ONE', reason }), checks: [{ id: 'X-ONE', verdict: 'NOT_FOUND' }] }, /X-ONE/],
    ['an entry that is not a plan id', ack({ id: 'X-ONE', reason }, { id: 'NOPE-1', reason }), /NOPE-1/],
    ['an entry with no reason', ack({ id: 'X-ONE' }), /X-ONE/],
    ['a duplicate entry', ack({ id: 'X-ONE', reason }, { id: 'X-ONE', reason }), /X-ONE/],
  ];
  for (const [why, verification, re] of cases) {
    const g = guard({ packets: X, history, verification });
    assert.ok(g.errors.length >= 1, why);
    assert.match(g.errors.join('\n'), re, why);
  }
  // The list must be an array when present.
  assert.ok(guard({ packets: X, history, verification: { ...ver(), g_alias_5_acknowledged: { id: 'X-ONE' } } }).errors.length >= 1);
});

test('GA5-05: status.mjs --guard and --check fail on a hit, pass once acknowledged, and refuse a shallow clone', () => {
  const f = fixtureRepo({ packets: [pk('X-ONE')] });
  const base = path.dirname(f.repo);
  const clones = [];
  try {
    f.git('checkout', '-q', '-b', 'wave/m10');
    f.commit('test(server): a spec', 'apps/server/x.spec.ts', 'x\n');
    f.git('checkout', '-q', 'main');
    f.git('merge', '-q', '--no-ff', '-m', 'Merge pull request #239 from org/wave/m10\n\nP3 (X-ONE)', 'wave/m10');
    const merge = f.git('rev-parse', 'HEAD');
    const r = runStatus(f.repo, ['--guard', '--ref', 'main']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, new RegExp(`X-ONE[^\\n]*pr-merge ${merge.slice(0, 9)}`));
    // --check reports it too (after writing current status files, so only the guard can fail it).
    assert.equal(runStatus(f.repo, ['--ref', 'main']).status, 0);
    const chk = runStatus(f.repo, ['--check', '--ref', 'main']);
    assert.equal(chk.status, 1, chk.stdout + chk.stderr);
    assert.match(chk.stdout + chk.stderr, /G-ALIAS-5/);
    // Acknowledged at the ref: both pass.
    const v = JSON.parse(fs.readFileSync(path.join(f.repo, lib.VERIFICATION_PATH), 'utf8'));
    v.g_alias_5_acknowledged = [{ id: 'X-ONE', reason: 'named by #239; awaits its recorded check' }];
    f.commit('docs: acknowledge', lib.VERIFICATION_PATH, `${JSON.stringify(v, null, 1)}\n`);
    const ok = runStatus(f.repo, ['--guard', '--ref', 'main']);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.equal(runStatus(f.repo, ['--ref', 'main']).status, 0);
    const chk2 = runStatus(f.repo, ['--check', '--ref', 'main']);
    assert.equal(chk2.status, 0, chk2.stdout + chk2.stderr);
    // A shallow clone is refused: a guard over part of history is not a verdict.
    const shallow = path.join(base, `${path.basename(f.repo)}-shallow`);
    clones.push(shallow);
    execFileSync('git', ['clone', '-q', '--depth', '1', pathToFileURL(f.repo).href, shallow], { env });
    const s = runStatus(shallow, ['--guard', '--ref', 'HEAD']);
    assert.equal(s.status, 1, s.stdout + s.stderr);
    assert.match(s.stderr, /shallow/);
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
    for (const d of clones) fs.rmSync(d, { recursive: true, force: true });
  }
});

const isShallow = () => execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8' }).trim() === 'true';
const RECORD_17 = [
  'TOF-CI-PYTHON-HARVESTER', 'TOF-KNOWLEDGE-UPLOAD', 'FU-CORTEX-INSIGHT-CASH-TRUTH', 'FU-CONTACTS-AUDIT-FLAKE', 'FU-HEALTH-MONEY-SCOPE',
  'FU-PRESENCE-REVENUE-SCOPE', 'FU-COA-SEEDER-AND-INPUT', 'RR-JOB-TENANT-CONTEXT', 'RR-INDEX-COVERAGE-REPORT', 'FU-VITEST-DECORATOR-METADATA',
  'FU-NMS-SERVER-METADATA', 'FU-KEY-SEND-INVOICE-PAID-REFUSE', 'FU-CI-MERGE-QUEUE',
  'SWP-STORE-FRAME', 'NAV-B-HIDE', 'GATE-JOURNEY-RUN', 'GATE-SCHEDULER-RUN',
].sort();

test('GA5-06: the real repo: 17 ids at f57b9667d, none unacknowledged at HEAD (a shallow clone refuses)', async () => {
  if (isShallow()) {
    // CI's Type Check job checks out one commit: the guard must refuse there, never pass. The full-history run is
    // the gate-ledgers job (GA5-07).
    const r = runStatus(root, ['--guard', '--ref', 'HEAD']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /shallow/);
    return;
  }
  const { guardAt } = await import('../status.mjs');
  const at = guardAt(root, 'f57b9667d');
  assert.deepEqual(at.unacknowledged.map((x) => x.id).sort(), RECORD_17);
  // The four cross-reference false positives fire only from commit bodies.
  const byId = new Map(at.unacknowledged.map((x) => [x.id, x.evidence]));
  for (const [id, shas] of [['SWP-STORE-FRAME', ['602a1f063']], ['NAV-B-HIDE', ['1c4870d5d', '254b16a34']], ['GATE-JOURNEY-RUN', ['02e498e8c']], ['GATE-SCHEDULER-RUN', ['d5219fe6a']]]) {
    assert.deepEqual(byId.get(id).map((e) => e.sha.slice(0, 9)).sort(), shas, id);
  }
  // S0-SEC-LANE-DEPLOY is not hit: its only mention is a non-first-parent merge body.
  assert.ok(!byId.has('S0-SEC-LANE-DEPLOY'));
  const now = guardAt(root, 'HEAD');
  assert.deepEqual(now.unacknowledged, [], JSON.stringify(now.unacknowledged));
  assert.deepEqual(now.errors, []);
});

test('GA5-07: CI runs the guard on full history (gate-ledgers job, fetch-depth: 0)', () => {
  const wf = fs.readFileSync(path.join(root, '.github/workflows/ci-cd.yml'), 'utf8');
  const start = wf.indexOf('\n  gate-ledgers:\n');
  assert.ok(start > 0, 'gate-ledgers job');
  const rest = wf.slice(start + 1);
  const end = rest.search(/\n {2}[a-z][a-z0-9-]*:\n/);
  const job = end > 0 ? rest.slice(0, end) : rest;
  assert.match(job, /fetch-depth: 0/);
  assert.match(job, /^\s+run: node scripts\/agent-memory\/status\.mjs --guard --ref HEAD\s*$/m);
  // The real-repo pin (GA5-06) needs full history too: the Type Check job's shallow checkout only proves the refusal.
  assert.match(job, /^\s+run: node --test scripts\/agent-memory\/tests\/status-recorded-delivery\.spec\.mjs\s*$/m);
});

test('GA5-08: the acknowledgement list is registered in ledger-sizes.mjs and may only shrink', async () => {
  const { LEDGERS } = await import('../../os/ledger-sizes.mjs');
  const entry = LEDGERS.find((l) => l.file === lib.VERIFICATION_PATH && l.property === 'g_alias_5_acknowledged');
  assert.ok(entry, 'registered');
  assert.equal(entry.kind, 'json-array');
  assert.equal(entry.direction, 'shrink');
});

test('GA5-09: a commit message holding record or field separator bytes cannot hide a commit from the guard', async () => {
  const { historyWithParents } = await import('../git.mjs');
  const f = fixtureRepo({ packets: [pk('X-ONE')] });
  try {
    fs.writeFileSync(path.join(f.repo, 'msg.txt'), `fix: thing\n\nbody \x1e${'d'.repeat(40)}\x1f\x1fdocs: fake\x1fdelivers X-ONE\n`);
    f.git('commit', '-q', '--allow-empty', '-F', 'msg.txt');
    const top = f.git('rev-parse', 'HEAD');
    const hist = historyWithParents(f.repo, 'main');
    assert.equal(hist.length, Number(f.git('rev-list', '--count', 'main')));
    assert.ok(hist.every((c) => /^[0-9a-f]{40}$/.test(c.sha)));
    assert.equal(hist[0].sha, top);
    assert.equal(hist[0].subject, 'fix: thing');
    assert.match(hist[0].body, /delivers X-ONE/);
    const r = runStatus(f.repo, ['--guard', '--ref', 'main']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`X-ONE[^\\n]*fix ${top.slice(0, 9)}`));
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ orchestrator review, 4d7faadc2

/** Section (g) with the given ruled rows under "### Owner rulings". */
const mapWith = (...rows) =>
  ['## (g) Open decisions for the owner (and ChatGPT where marked)', '', '### Owner rulings, 2026-12-02', '', '| Id | Ruling | Effect on the queue |', '|---|---|---|', ...rows, '', '## (h) Judge dispositions', ''].join('\n');

test('SRD-05d (F1): the ruling row must rule the packet moot in the sentence that names it, not merely name it', () => {
  const p = plan(pk('S0-X'), pk('S0-A'));
  const ok = (row, id = 'S0-X') => rowOf(build(p, { verification: ver(moot(id, 'D-700')), buildMap: mapWith(row) }), id);
  assert.equal(ok('| D-700 | "All recommended." `S0-X` is moot. | none |').status, 'done');
  assert.equal(ok('| D-700 | `S0-A` and `S0-X` are moot. | none |').status, 'done');
  assert.equal(ok('| D-700 | S0-X is moot; S0-A stays. | none |').status, 'done');
  assert.equal(ok('| D-700 | Earlier text. S0-A, `S0-X` and S0-B are moot. | none |').status, 'done');
  const refused = [
    ['the D-172 shape: a row that orders the packet built', '| D-700 | The redeploy gate waits for S0-X and SWEEP-RERUN-S2. | S0-X |'],
    ['moot elsewhere in the row, another sentence', '| D-700 | S0-X ships first. S0-A is moot. | none |'],
    ['moot in another cell', '| D-700 | S0-X ships first | S0-A is moot |'],
    ['a negation', '| D-700 | S0-X is not moot. | none |'],
    ['a negation, no longer', '| D-700 | S0-X is no longer moot. | none |'],
    ['a question sentence', '| D-700 | Is S0-X moot? Answered: build it. | none |'],
    // Security re-review of b113e8d2: only the exact form "<ids> is|are moot." counts, so no wording slips through.
    ...[
      "`S0-X` isn't moot.",
      '`S0-X` is not yet moot.',
      '`S0-X` is non-moot.',
      '`S0-X` is not, in fact, moot.',
      '`S0-X` is hardly moot.',
      '`S0-X` should not be treated as moot.',
      'Whether `S0-X` is moot is deferred.',
      '`S0-X` will be moot after S0-A ships.',
      '`S0-X` is moot only if D-9 passes.',
      'Owner asked "is `S0-X` moot" - answer: no, build it.',
      'Build `S0-X` (the moot question in D-5 is closed).',
      '`S0-X` and S0-A: S0-A is moot, S0-X is built.',
      '`S0-X` is moot-court material.',
      'Ruled: S0-X is moot.',
      '`S0-X` is Moot.',
      // Security re-review of 6cfe4046: a capitalised word is not an id, a quoted sentence is not a ruling.
      'If S0-A lands, S0-X stays. Otherwise, S0-X is moot.',
      'Arguably, S0-X is moot.',
      'No, S0-X is moot.',
      'Codex proposed this. "S0-X is moot." Rejected.',
      "Codex proposed this. 'S0-X is moot.' Rejected.",
      'False, S0-X is moot.',
      'We reject the claim that, e.g. `S0-X` is moot.',
      'We reject the claim that, i.e. `S0-X` is moot.',
      'WITHDRAWN by D-500. "`S0-X` is moot."',
      'WITHDRAWN by D-500. `S0-X` is moot.',
      '\u201c`S0-X` is moot.\u201d Rejected.',
    ].map((t) => [t, `| D-700 | ${t} | none |`]),
    // Security re-review of 52663f20: markdown strike, emphasis or HTML wrappers close a sentence, not open a ruling.
    ...['~~Old view. S0-X is moot.~~ Now needed.', '<del>Old view. S0-X is moot.</del>', '*Proposal. S0-X is moot.* Rejected.', '_Draft. S0-X is moot._'].map((t) => [t, `| D-700 | ${t} | none |`]),
    // A qualifier in the effect cell belongs to the same ruling.
    ['a condition in the effect cell', '| D-700 | S0-X is moot | only if S0-A ships |'],
  ];
  for (const [why, row] of refused) assert.throws(() => build(p, { verification: ver(moot('S0-X', 'D-700')), buildMap: mapWith(row) }), /moot/, why);
});

test('SRD-05f: a ruling that another section (g) row withdraws, supersedes or reverses cannot be cited', () => {
  const p = plan(pk('S0-X'));
  const v = ver(moot('S0-X', 'D-700'));
  const row = '| D-700 | `S0-X` is moot. | none |';
  for (const later of ['D-700 is withdrawn.', 'The owner withdraws D-700.', 'D-700 is superseded by D-720.', 'Reverses D-700: build it.', 'D-700 is revoked.', 'D-700 is rescinded.', 'This overturns D-700.', 'D-700 is replaced.']) {
    assert.throws(() => build(p, { verification: v, buildMap: mapWith(row, `| D-720 | ${later} | none |`) }), /D-720/, later);
  }
  // Security review of bd7e53fc: no word list is complete, so every later ruled row that cites the ruling or names
  // the packet must be listed in the check's later_rows_read, exactly. An unlisted one stops the check.
  for (const later of ['D-700 no longer applies.', 'D-700 is lifted.', 'Ignore D-700.', 'D-700 falls away.', 'S0-X is needed after all.', 'As D-700 ruled, the queue moves on.']) {
    assert.throws(() => build(p, { verification: v, buildMap: mapWith(row, `| D-720 | ${later} | none |`) }), /D-720/, later);
  }
  // Listed, a later row that only cites the ruling (as D-397 and D-399 cite D-394) does not undo it.
  const cites = mapWith(row, '| D-720 | As D-700 ruled, the queue moves on. | none |');
  assert.equal(rowOf(build(p, { verification: ver(moot('S0-X', 'D-700', { later_rows_read: ['D-720'] })), buildMap: cites }), 'S0-X').status, 'done');
  // The list must match exactly: a missing, extra or earlier row, or a malformed list, stops it.
  for (const bad of [[], ['D-720', 'D-721'], ['D-699', 'D-720'], 'D-720', [720]]) {
    assert.throws(() => build(p, { verification: ver(moot('S0-X', 'D-700', { later_rows_read: bad })), buildMap: cites }), /later_rows_read/, JSON.stringify(bad));
  }
  // A listed row that withdraws the ruling still stops it.
  assert.throws(() => build(p, { verification: ver(moot('S0-X', 'D-700', { later_rows_read: ['D-720'] })), buildMap: mapWith(row, '| D-720 | D-700 is withdrawn. | none |') }), /D-720/);
  // A cited id with two ruled rows is ambiguous.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith(row, '| D-700 | D-700 is withdrawn. | none |') }), /D-700/);
  // The heading must be a dated "Owner rulings, YYYY-MM-DD" heading.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith(row).replace('### Owner rulings, 2026-12-02', '### Owner rulings proposed (not ruled)') }), /section \(g\)/);
});

test('SRD-05d (F1): the real build map: D-394 rules S0-SEC-LANE-DEPLOY moot, D-172 does not', () => {
  const real = fs.readFileSync(path.join(root, lib.BUILD_MAP_PATH), 'utf8');
  const rulings = lib.sectionGRulings(real);
  const check = (ruling, extra = {}) => lib.mootRulingError({ id: 'S0-SEC-LANE-DEPLOY', verdict: 'MOOT', ruling, ...extra }, rulings);
  // D-397 and D-399 cite D-394 later: the check must list them, and then it passes.
  assert.equal(check('D-394', { later_rows_read: ['D-397', 'D-399'] }), null);
  assert.match(String(check('D-394')), /D-397.*D-399|later_rows_read/);
  assert.match(String(check('D-172', { later_rows_read: [] })), /moot|later_rows_read/);
  // Only D-394 holds a sentence that rules any plan packet moot.
  const planIds = readPlanIds();
  const mootable = [];
  for (const r of rulings) for (const id of planIds) if (lib.rowRulesMoot(`${r.text} | ${r.effect}`, id)) mootable.push(`${r.id}:${id}`);
  assert.deepEqual([...new Set(mootable)].sort(), ['D-394:S0-SEC-LANE-DEPLOY']);
});
const readPlanIds = () => JSON.parse(fs.readFileSync(path.join(root, lib.PLAN_PATH), 'utf8')).packets.map((x) => x.id);

test('SRD-05e (F2): section (g) is the exact heading outside fenced blocks, and rows count only under "### Owner rulings"', () => {
  const p = plan(pk('S0-X'));
  const v = ver(moot('S0-X', 'D-700'));
  const row = '| D-700 | `S0-X` is moot. | none |';
  // A fenced "## (g)" before the real section does not open it: the row above the real heading is outside (g).
  const fenced = ['```', '## (g) Open decisions for the owner (and ChatGPT where marked)', '```', '', row, '', mapWith()].join('\n');
  assert.throws(() => build(p, { verification: v, buildMap: fenced }), /section \(g\)/);
  // A fenced "## (h)" inside (g) does not close it.
  const fencedClose = mapWith('| D-1 | x | y |').replace('| D-1 | x | y |', ['```', '## (h) not a heading', '```', row].join('\n'));
  assert.equal(rowOf(build(p, { verification: v, buildMap: fencedClose }), 'S0-X').status, 'done');
  // A fenced table row inside (g) is not a ruling.
  const fencedRow = mapWith('```', row, '```');
  assert.throws(() => build(p, { verification: v, buildMap: fencedRow }), /section \(g\)/);
  // A heading that only starts like (g) is not it.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith(row).replace('## (g) Open decisions for the owner (and ChatGPT where marked)', '## (g) Open decisions, a draft') }), /section \(g\)/);
  // Security re-review of b113e8d2: only the first exact (g) heading opens the section; a heading of any level that
  // is not "Owner rulings" ends the ruled rows; a level-1 heading closes (g); rows inside an HTML comment do not count.
  assert.throws(() => build(p, { verification: v, buildMap: [mapWith(), '## (g) Open decisions for the owner (and ChatGPT where marked)', '### Owner rulings, again', row, ''].join('\n') }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('#### Questions', row) }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('# Appendix', row) }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('<!--', row, '-->') }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith(`<!-- ${row} -->`) }), /section \(g\)/);
  assert.equal(rowOf(build(p, { verification: v, buildMap: mapWith('<!-- a note -->', row) }), 'S0-X').status, 'done');
  // A fence closes only on a bare marker at least as long as the opener (CommonMark): rows inside stay fenced.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('````', '```', row, '````') }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('```', '```yaml', row, '```') }), /section \(g\)/);
  // Security re-review of 6cfe4046: comments are scanned in order on a line; an indented (up to 3 spaces) heading
  // closes (g); a closing fence indented 4 or more spaces does not close the fence.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('<!-- a --> <!-- b', row, '-->') }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('<!--', 'end --> <!-- again', row, '-->') }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('   ## (h) Judge dispositions', row) }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('```', '    ```', row, '```') }), /section \(g\)/);
  // Correctness re-review of 6cfe4046: a bare "##" and a setext heading close (g) too.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('##', row) }), /section \(g\)/);
  assert.throws(() => build(p, { verification: v, buildMap: mapWith('Appendix', '---', row) }), /section \(g\)/);
  // A thematic break after a blank line is not a heading.
  assert.equal(rowOf(build(p, { verification: v, buildMap: mapWith('', '---', '', row) }), 'S0-X').status, 'done');
  // A row under another ### heading in (g) is not a ruling.
  assert.throws(() => build(p, { verification: v, buildMap: mapWith(row).replace('### Owner rulings, 2026-12-02', '### Notes') }), /section \(g\)/);
});

test('GA5-10 (F5): guardAt refuses a shallow clone itself, not only through the CLI', async () => {
  const { guardAt } = await import('../status.mjs');
  const f = fixtureRepo({ packets: [pk('X-ONE')] });
  const shallow = `${f.repo}-shallow`;
  try {
    f.commit('docs: two');
    execFileSync('git', ['clone', '-q', '--depth', '1', pathToFileURL(f.repo).href, shallow], { env });
    assert.throws(() => guardAt(shallow, 'HEAD'), /shallow/);
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
    fs.rmSync(shallow, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ orchestrator review, correctness addendum

test('GA5-11 (M1): a PR merge message counts only for merges before the per-file wave record cutoff', () => {
  const X = [pk('X-ONE')];
  const history = [h(1, 'Merge pull request #500 from org/wave/late', { parents: 2, body: 'X-ONE' }), h(2, 'Merge pull request #200 from org/wave/early', { parents: 2, body: 'X-ONE' })];
  const p = plan(...X);
  const status = build(p);
  const run = (prMergeEligible) => lib.namedButNotCounted({ status, verification: ver(), history, firstParent: new Set([sha(1), sha(2)]), prMergeEligible });
  // Only the early merge is eligible: the late one (a title PR CI never sees) does not fire.
  assert.deepEqual(run(new Set([sha(2)])).unacknowledged[0].evidence, [{ sha: sha(2), form: 'pr-merge' }]);
  assert.deepEqual(run(new Set()).unacknowledged, []);
  // No eligibility set: every first-parent PR merge counts (the stricter reading).
  assert.equal(run(undefined).unacknowledged[0].evidence.length, 2);
  // Other forms are unaffected by the cutoff.
  const t = lib.namedButNotCounted({ status, verification: ver(), history: [h(3, 'test(server): RED X-ONE')], firstParent: new Set(), prMergeEligible: new Set() });
  assert.deepEqual(hitIds(t), ['X-ONE']);
});

test('GA5-12 (M1): the cutoff is the first-parent merge that first brought a per-file wave record (PR #419, M212)', async () => {
  const { PR_MERGE_CUTOFF } = await import('../status.mjs');
  assert.equal(PR_MERGE_CUTOFF, '1e7df39159519aaf987682dc1c2d0aafc9b49800');
  if (isShallow()) return; // GA5-06 already proves the refusal there; the history checks below need full history.
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
  assert.match(git('log', '-1', '--format=%s', PR_MERGE_CUTOFF), /^Merge pull request #419 from \S+\/wave\/v1-wave-m212$/);
  // Its first parent holds no wave record; its second parent does.
  assert.equal(git('ls-tree', '--name-only', `${PR_MERGE_CUTOFF}^1`, '--', '.agent-control/waves/'), '');
  assert.notEqual(git('ls-tree', '--name-only', `${PR_MERGE_CUTOFF}^2`, '--', '.agent-control/waves/'), '');
});

test('GA5-13 (M1): guardAt applies the cutoff: a PR merge from the cutoff on is not evidence, one before it is', async () => {
  const { guardAt } = await import('../status.mjs');
  const f = fixtureRepo({ packets: [pk('X-ONE')] });
  const prMerge = (n) => {
    f.git('checkout', '-q', '-b', `wave/w${n}`);
    f.commit(`chore: work ${n}`);
    f.git('checkout', '-q', 'main');
    f.git('merge', '-q', '--no-ff', '-m', `Merge pull request #${n} from org/wave/w${n}\n\nX-ONE`, `wave/w${n}`);
    return f.git('rev-parse', 'HEAD');
  };
  try {
    const early = prMerge(1);
    const cutoff = prMerge(2);
    const late = prMerge(3);
    const shas = (g) => g.unacknowledged.flatMap((x) => x.evidence.map((e) => e.sha));
    assert.deepEqual(shas(guardAt(f.repo, 'main', null, { cutoff })), [early]);
    // A cutoff this history does not hold: every PR merge counts (stricter).
    assert.deepEqual(shas(guardAt(f.repo, 'main', null, { cutoff: 'e'.repeat(40) })).sort(), [early, cutoff, late].sort());
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
  }
});
