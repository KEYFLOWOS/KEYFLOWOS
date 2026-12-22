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
 *
 * FU-G-ALIAS-5-PENDING-WAVE (RND-G-ALIAS-5-PENDING-WAVE). A wave's record counts its commits only once the wave's merge
 * is on the ref's first-parent line, so at the wave's own PR head the guard fired on the wave's own RED test. The guard
 * now leaves out the commits an unmerged wave will deliver (reviewed_head minus the base line) for the packets its
 * record lists. The status is not changed, and everything else still fires.
 *
 *   GA5-14  a pending wave: the guard passes at the wave branch head and at the pull request's merge commit
 *           ("Merge <head> into <base>"); the status still reads the packet todo; the CLI says what it left out.
 *   GA5-15  negative controls, each still fires: evidence after reviewed_head, a packet the record does not list, a
 *           reviewed_head that is not an ancestor of the ref (or not a full sha, or off the first-parent line), a
 *           record with no usable fields, a file name that disagrees with wave_branch, a docs wave.
 *   GA5-16  abuse: a record cannot excuse history the base line holds (a reviewed_head on old main, old evidence under
 *           a new reviewed_head, the base of a pull request's merge commit), and main is never excused (a stale
 *           unmerged record whose commits a PR merge brought, or a ref that is origin/main itself).
 *   GA5-17  once the wave is merged nothing changes: the merged record decides (done through the wave route, or the
 *           guard fires on main, the wave's own RED test included).
 *   GA5-18  namedButNotCounted leaves out exactly the listed (packet, commit) pairs and reports them.
 *
 * Hardening after the two reviews of 81cf258dc (security N2, N4, N5, N6; correctness N2). The fixtures of GA5-14 to
 * GA5-17 now carry refs/remotes/origin/main at the wave's fork point, as a CI clone does.
 *
 *   GA5-19  the base is always base line: parent 1 of "Merge <head> into <base>", with or without origin/main, and
 *           origin/main at a branch head. Evidence pushed straight to the base tip fires in both shapes; what a
 *           merged-in newer main brought fires under a stale origin/main; a wave fast-forwarded onto main fires
 *           when a later pull request is checked.
 *   GA5-20  at the pull request merge commit, reviewed_head must be on the first-parent line of the head.
 *   GA5-21  a record the base line already holds, unchanged, excuses nothing (a squash-merged wave, and a later
 *           branch built on its old reviewed_head).
 *   GA5-22  a branch head in a clone without origin/main excuses nothing: the base cannot be known there. The pull
 *           request merge commit still works without it.
 *   GA5-23  a git error stops the guard; it is never read as "no pending commits".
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
  // D-397, D-399 and D-412 cite D-394 later: the check must list them, and then it passes.
  assert.equal(check('D-394', { later_rows_read: ['D-397', 'D-399', 'D-412'] }), null);
  assert.match(String(check('D-394')), /D-397.*D-399|later_rows_read/);
  assert.match(String(check('D-172', { later_rows_read: [] })), /moot|later_rows_read/);
  // Only D-394 and D-413 hold sentences that rule any plan packet moot.
  const planIds = readPlanIds();
  const mootable = [];
  for (const r of rulings) for (const id of planIds) if (lib.rowRulesMoot(`${r.text} | ${r.effect}`, id)) mootable.push(`${r.id}:${id}`);
  assert.deepEqual([...new Set(mootable)].sort(), ['D-394:S0-SEC-LANE-DEPLOY', 'D-413:S0-DEPENDABOT-FREEZE']);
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

// ------------------------------------------------------------------------------------------------ FU-G-ALIAS-5-PENDING-WAVE

const REC = (name = 'v1-w') => `.agent-control/waves/${name}.yaml`;
const recText = ({ branch = 'wave/v1-w', reviewed, packets = ['X-ONE'], kind = null }) =>
  [`wave_branch: "${branch}"`, `reviewed_head: "${reviewed}"`, 'control_room_issue: 273', ...(kind ? [`kind: "${kind}"`] : []), 'packets:', ...packets.map((p) => `  - "${p}"`), ''].join('\n');

/**
 * main holds one PR merge (optionally of a wave whose RED test names X-ONE: old history). wave/v1-w is cut from it and
 * holds a RED test naming X-ONE and a fix that names no id. `record(opts)` commits the wave's record on top.
 */
function pendingFixture({ oldEvidence = false, fixTouches = 'apps/server/x-one.ts', originMain = true, directPush = false } = {}) {
  const f = fixtureRepo({ packets: [pk('X-ONE'), pk('Y-TWO')] });
  f.git('checkout', '-q', '-b', 'wave/v1-old');
  const old = f.commit(oldEvidence ? 'test(server): RED X-ONE, an old proof' : 'chore: old work', 'apps/server/old.spec.ts');
  f.git('checkout', '-q', 'main');
  f.git('merge', '-q', '--no-ff', '-m', 'Merge pull request #1 from org/wave/v1-old', 'wave/v1-old');
  // Optionally a RED test committed straight onto main, under no PR merge.
  const pushed = directPush ? f.commit('test(server): RED X-ONE, pushed straight to main', 'apps/server/pushed.spec.ts') : null;
  const base = f.git('rev-parse', 'HEAD');
  // A CI clone knows origin/main: here it is the wave's fork point. `originMain: false` is a clone without it.
  if (originMain) f.git('update-ref', 'refs/remotes/origin/main', base);
  f.git('checkout', '-q', '-b', 'wave/v1-w');
  const red = f.commit('test(server): RED X-ONE', 'apps/server/x-one.spec.ts');
  const fix = f.commit('fix(server): the thing works', fixTouches);
  const record = (opts = {}) => f.commit('wave: record at the reviewed head', REC(opts.name), recText({ reviewed: fix, ...opts }));
  /** The commit GitHub builds for a pull request: "Merge <head> into <base>", first parent the base. */
  const prMergeCommit = (branch = 'wave/v1-w') => {
    const head = f.git('rev-parse', branch);
    f.git('checkout', '-q', '--detach', 'main');
    f.git('merge', '-q', '--no-ff', '-m', `Merge ${head} into ${f.git('rev-parse', 'main')}`, head);
    return f.git('rev-parse', 'HEAD');
  };
  /** The admitted merge on main. */
  const admit = (title = 'Merge pull request #2 from org/wave/v1-w') => {
    f.git('checkout', '-q', 'main');
    f.git('merge', '-q', '--no-ff', '-m', title, 'wave/v1-w');
    return f.git('rev-parse', 'HEAD');
  };
  return { ...f, old, base, pushed, red, fix, record, prMergeCommit, admit };
}
const evidenceOf = (g, id = 'X-ONE') => (g.unacknowledged.find((x) => x.id === id)?.evidence ?? []).map((e) => e.sha);
const rm = (f) => fs.rmSync(f.repo, { recursive: true, force: true });

test('GA5-14: a pending wave is not a hit at its branch head or at the pull request merge commit; the status is unchanged', async () => {
  const { guardAt, generate } = await import('../status.mjs');
  const f = pendingFixture();
  try {
    // Before the record exists the wave's own RED test fires (today's behaviour, kept).
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), [f.red]);
    f.record();
    const g = guardAt(f.repo, 'wave/v1-w');
    assert.deepEqual(g.unacknowledged, [], JSON.stringify(g.unacknowledged));
    assert.deepEqual(g.errors, []);
    assert.deepEqual(g.pending, [{ id: 'X-ONE', wave: 'v1-w', evidence: [{ sha: f.red, form: 'test' }] }]);
    // The excuse is the guard's only: the status at the wave head still reads the packet todo.
    const row = generate(f.repo, 'wave/v1-w').packets.find((r) => r.id === 'X-ONE');
    assert.equal(row.status, 'todo', JSON.stringify(row));
    // The CLI passes and says what it left out.
    const cli = runStatus(f.repo, ['--guard', '--ref', 'wave/v1-w']);
    assert.equal(cli.status, 0, cli.stdout + cli.stderr);
    assert.match(cli.stdout, new RegExp(`X-ONE[^\\n]*test ${f.red.slice(0, 9)}[^\\n]*v1-w`));
    assert.match(cli.stdout, /G-ALIAS-5 passes/);
    // The pull request's merge commit, as CI checks it out: first parent the base, second the wave head.
    const pr = f.prMergeCommit();
    const g2 = guardAt(f.repo, pr);
    assert.deepEqual(g2.unacknowledged, [], JSON.stringify(g2.unacknowledged));
    assert.deepEqual(g2.pending.map((x) => x.id), ['X-ONE']);
    assert.equal(generate(f.repo, pr).packets.find((r) => r.id === 'X-ONE').status, 'todo');
  } finally {
    rm(f);
  }
});

test('GA5-15: negative controls: everything outside the pending wave still fires', async () => {
  const { guardAt } = await import('../status.mjs');
  const each = (why, arrange, expected) => {
    const f = pendingFixture();
    try {
      const want = expected(f, arrange(f));
      assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')).sort(), want.sort(), why);
    } finally {
      rm(f);
    }
  };
  // A commit after reviewed_head was not reviewed: it fires, and only it.
  each('evidence after reviewed_head', (f) => {
    f.record();
    return f.commit('test(server): RED X-ONE again, after the review', 'apps/server/late.spec.ts');
  }, (f, late) => [late]);
  each('a packet the record does not list', (f) => f.record({ packets: ['Y-TWO'] }), (f) => [f.red]);
  each('a listed id that only resembles the packet (V1- form)', (f) => f.record({ packets: ['V1-X-ONE'] }), (f) => [f.red]);
  each('a reviewed_head that is not an ancestor of the ref', (f) => {
    f.git('checkout', '-q', '-b', 'side', 'main');
    const side = f.commit('chore: elsewhere');
    f.git('checkout', '-q', 'wave/v1-w');
    f.record({ reviewed: side });
  }, (f) => [f.red]);
  each('a reviewed_head that is not a commit of this repo', (f) => f.record({ reviewed: 'a'.repeat(40) }), (f) => [f.red]);
  each('a reviewed_head that is not a full sha', (f) => f.record({ reviewed: f.fix.slice(0, 12) }), (f) => [f.red]);
  each('a reviewed_head off the first-parent line (merged in from a side branch)', (f) => {
    f.git('checkout', '-q', '-b', 'side', 'main');
    const side = f.commit('test(server): RED X-ONE on a side branch', 'apps/server/side.spec.ts');
    f.git('checkout', '-q', 'wave/v1-w');
    f.git('merge', '-q', '--no-ff', '-m', "Merge branch 'side' into wave/v1-w", 'side');
    f.record({ reviewed: side });
    return side;
  }, (f, side) => [f.red, side]);
  each('a record with no reviewed_head and no packets', (f) => f.commit('wave: record', REC(), 'wave_branch: "wave/v1-w"\ncontrol_room_issue: 273\n'), (f) => [f.red]);
  each('packets that is not a list', (f) => f.commit('wave: record', REC(), `wave_branch: "wave/v1-w"\nreviewed_head: "${f.fix}"\npackets: "X-ONE"\n`), (f) => [f.red]);
  each('a file name that disagrees with wave_branch', (f) => f.record({ name: 'v1-other' }), (f) => [f.red]);
  each('a wave_branch that disagrees with the file name', (f) => f.record({ branch: 'wave/v1-other' }), (f) => [f.red]);
  each('a docs wave', (f) => f.record({ kind: 'docs' }), (f) => [f.red]);
  // A record that does not parse stops the script, as before: never a pass.
  const f = pendingFixture();
  try {
    f.commit('wave: record', REC(), 'wave_branch: [unclosed\n\t- x: {a: 1}\n');
    const r = runStatus(f.repo, ['--guard', '--ref', 'wave/v1-w']);
    assert.notEqual(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /G-ALIAS-5 passes/);
  } finally {
    rm(f);
  }
});

test('GA5-16: a record cannot excuse what the base line holds, and main is never excused', async () => {
  const { guardAt } = await import('../status.mjs');
  // Old evidence on main under a new, honest reviewed_head: the old commit fires, the wave's own does not.
  let f = pendingFixture({ oldEvidence: true });
  try {
    f.record();
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), [f.old]);
    // The same at the pull request's merge commit: its first parent is the base line.
    assert.deepEqual(evidenceOf(guardAt(f.repo, f.prMergeCommit())), [f.old]);
  } finally {
    rm(f);
  }
  // reviewed_head pointing at old main (the base merge itself, or the old commit under it) excuses nothing.
  for (const pick of ['base', 'old']) {
    f = pendingFixture({ oldEvidence: true });
    try {
      f.record({ reviewed: f[pick] });
      assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')).sort(), [f.old, f.red].sort(), pick);
    } finally {
      rm(f);
    }
  }
  // Main, with a stale record: the wave reached main through a PR merge under another name, so no admitted merge of
  // wave/v1-w exists and the record stays unmerged. Its reviewed_head is an ancestor of main. Nothing is excused.
  f = pendingFixture({ fixTouches: 'apps/server/unrelated.ts' });
  try {
    f.record();
    f.admit('Merge pull request #2 from org/renamed-branch');
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'main')), [f.red]);
    // And at a later branch cut from that main.
    f.git('checkout', '-q', '-b', 'wave/v1-next');
    f.commit('chore: next');
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-next')), [f.red]);
  } finally {
    rm(f);
  }
  // A merge that is not the pull request's merge commit (any other title) is not a pending shape: nothing is excused.
  f = pendingFixture();
  try {
    f.record();
    const local = f.admit("Merge branch 'wave/v1-w'");
    assert.deepEqual(evidenceOf(guardAt(f.repo, local)), [f.red]);
  } finally {
    rm(f);
  }
  // At a branch head the base is origin/main: a ref that is origin/main itself (main, however the wave reached it)
  // has nothing above its base, so nothing is excused.
  f = pendingFixture();
  try {
    f.record();
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), []);
    f.git('update-ref', 'refs/remotes/origin/main', f.git('rev-parse', 'wave/v1-w'));
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), [f.red]);
    // origin/main at the fork point (the usual case) takes nothing away from the pending wave.
    f.git('update-ref', 'refs/remotes/origin/main', f.base);
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), []);
  } finally {
    rm(f);
  }
});

test('GA5-17: once the wave is merged the merged record decides, as before', async () => {
  const { guardAt, generate } = await import('../status.mjs');
  // The fix touches the packet's write set: after the admitted merge the packet reads done through the wave route.
  let f = pendingFixture();
  try {
    f.record();
    f.admit();
    const row = generate(f.repo, 'main').packets.find((r) => r.id === 'X-ONE');
    assert.equal(row.status, 'done', JSON.stringify(row));
    const g = guardAt(f.repo, 'main');
    assert.deepEqual(g.unacknowledged, []);
    assert.deepEqual(g.pending, []);
  } finally {
    rm(f);
  }
  // The fix touches nothing of the packet: it does not read done, and main fires on the wave's RED test. No excuse
  // survives the merge.
  f = pendingFixture({ fixTouches: 'apps/server/unrelated.ts' });
  try {
    f.record();
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), []);
    f.admit();
    const g = guardAt(f.repo, 'main');
    assert.deepEqual(evidenceOf(g), [f.red]);
    assert.deepEqual(g.pending, []);
  } finally {
    rm(f);
  }
});

test('GA5-18: namedButNotCounted leaves out exactly the listed (packet, commit) pairs of a pending wave', () => {
  const packets = [pk('X-ONE'), pk('Y-TWO')];
  const status = build(plan(...packets));
  const history = [h(3, 'fix(server): later', { body: 'X-ONE' }), h(2, 'test(server): RED X-ONE and Y-TWO'), h(1, 'test(server): RED X-ONE, old')];
  const run = (pendingWaves) => lib.namedButNotCounted({ status, verification: ver(), history, firstParent: new Set(), pendingWaves });
  const ev = (g, id) => (g.unacknowledged.find((x) => x.id === id)?.evidence ?? []).map((e) => e.sha);
  // No pending wave (omitted, null or empty): as before.
  for (const none of [undefined, null, []]) {
    assert.deepEqual(ev(run(none), 'X-ONE'), [sha(3), sha(2), sha(1)]);
    assert.deepEqual(run(none).pending, []);
  }
  const g = run([{ name: 'v1-w', packets: ['X-ONE'], commits: [sha(2), sha(3)] }]);
  // X-ONE: commits 2 and 3 are left out, commit 1 (outside the wave) still fires. Y-TWO is not listed: commit 2 fires.
  assert.deepEqual(ev(g, 'X-ONE'), [sha(1)]);
  assert.deepEqual(ev(g, 'Y-TWO'), [sha(2)]);
  assert.deepEqual(g.pending, [{ id: 'X-ONE', wave: 'v1-w', evidence: [{ sha: sha(3), form: 'fix' }, { sha: sha(2), form: 'test' }] }]);
  // Every commit of a listed packet inside the wave: no hit at all.
  assert.deepEqual(hitIds(run([{ name: 'v1-w', packets: ['X-ONE', 'Y-TWO'], commits: [sha(1), sha(2), sha(3)] }])), []);
  // A docs wave, a wave with no commits, and an id that is not a plan packet excuse nothing.
  assert.deepEqual(ev(run([{ name: 'v1-d', kind: 'docs', packets: ['X-ONE'], commits: [sha(1), sha(2), sha(3)] }]), 'X-ONE').length, 3);
  assert.deepEqual(ev(run([{ name: 'v1-w', packets: ['X-ONE'], commits: [] }]), 'X-ONE').length, 3);
  assert.deepEqual(ev(run([{ name: 'v1-w', packets: ['V1-X-ONE', 'X-ONE-2'], commits: [sha(1), sha(2), sha(3)] }]), 'X-ONE').length, 3);
  // An acknowledgement entry whose only evidence is pending no longer fires, so it is stale (the list only shrinks).
  const acked = lib.namedButNotCounted({
    status,
    verification: { ...ver(), g_alias_5_acknowledged: [{ id: 'Y-TWO', reason: 'r' }] },
    history,
    firstParent: new Set(),
    pendingWaves: [{ name: 'v1-w', packets: ['Y-TWO'], commits: [sha(2)] }],
  });
  assert.match(acked.errors.join('\n'), /Y-TWO/);
});

// ------------------------------------------------------------------------------------------------ hardening after review of 81cf258dc

test('GA5-19: the base of the change is always base line, in both shapes', async () => {
  const { guardAt } = await import('../status.mjs');
  // Evidence pushed straight to the base tip, under no PR merge, in a clone without origin/main: only parent 1 of the
  // pull request merge commit makes it base line. It fires; the wave's own RED test does not.
  let f = pendingFixture({ directPush: true, originMain: false });
  try {
    f.record();
    assert.deepEqual(evidenceOf(guardAt(f.repo, f.prMergeCommit())), [f.pushed]);
  } finally {
    rm(f);
  }
  // The same evidence seen from the wave's branch head: there origin/main is the base, and it alone covers the commit.
  f = pendingFixture({ directPush: true });
  try {
    f.record();
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), [f.pushed]);
  } finally {
    rm(f);
  }
  // A branch head whose origin/main is stale: the wave merged a newer main before its reviewed_head. What that main
  // brought is under a "Merge pull request" commit, which is base line whatever origin/main says.
  f = pendingFixture();
  try {
    f.git('checkout', '-q', '-b', 'wave/v1-new', 'main');
    const other = f.commit('test(server): RED X-ONE, from another wave', 'apps/server/other.spec.ts');
    f.git('checkout', '-q', 'main');
    f.git('merge', '-q', '--no-ff', '-m', 'Merge pull request #3 from org/wave/v1-new', 'wave/v1-new');
    f.git('checkout', '-q', 'wave/v1-w');
    f.git('merge', '-q', '--no-ff', '-m', "Merge branch 'main' into wave/v1-w", 'main');
    const reviewed = f.commit('fix(server): after the merge of main', 'apps/server/x-one.ts', 'again\n');
    f.record({ reviewed });
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'wave/v1-w')), [other]);
  } finally {
    rm(f);
  }
  // A wave fast-forwarded onto main (no merge commit). A later pull request is checked in a clone without origin/main:
  // reviewed_head is on the tip's first-parent line, through parent 1. The base still excuses nothing.
  f = pendingFixture({ originMain: false });
  try {
    f.record();
    f.git('checkout', '-q', 'main');
    f.git('merge', '-q', '--ff-only', 'wave/v1-w');
    f.git('checkout', '-q', '-b', 'later');
    f.commit('chore: later work');
    assert.deepEqual(evidenceOf(guardAt(f.repo, f.prMergeCommit('later'))), [f.red]);
  } finally {
    rm(f);
  }
});

test('GA5-20: at the pull request merge commit reviewed_head must be on the first-parent line of the head', async () => {
  const { guardAt } = await import('../status.mjs');
  const f = pendingFixture();
  try {
    f.git('checkout', '-q', '-b', 'side', 'main');
    const side = f.commit('test(server): RED X-ONE on a side branch', 'apps/server/side.spec.ts');
    f.git('checkout', '-q', 'wave/v1-w');
    f.git('merge', '-q', '--no-ff', '-m', "Merge branch 'side' into wave/v1-w", 'side');
    f.record({ reviewed: side });
    assert.deepEqual(evidenceOf(guardAt(f.repo, f.prMergeCommit())).sort(), [f.red, side].sort());
  } finally {
    rm(f);
  }
});

test('GA5-21: a record the base line already holds excuses nothing in a later change', async () => {
  const { guardAt } = await import('../status.mjs');
  // The wave is squash-merged: its record sits on main, no admitted merge exists, and reviewed_head is not in main.
  const squashed = () => {
    const f = pendingFixture();
    f.record();
    f.git('checkout', '-q', 'main');
    f.git('merge', '-q', '--squash', 'wave/v1-w');
    f.commit('chore: wave v1-w, squashed (#2)');
    f.git('update-ref', 'refs/remotes/origin/main', f.git('rev-parse', 'main'));
    // A later branch built on the old reviewed_head brings the wave's RED test back.
    f.git('checkout', '-q', '-b', 'later', f.fix);
    f.commit('chore: later work');
    return f;
  };
  // At the later change's pull request merge commit: the record is the base's own copy.
  let f = squashed();
  try {
    assert.deepEqual(evidenceOf(guardAt(f.repo, f.prMergeCommit('later'))), [f.red]);
  } finally {
    rm(f);
  }
  // At the later branch's head, once it has merged main (and so holds the record): the same.
  f = squashed();
  try {
    f.git('merge', '-q', '--no-ff', '-m', "Merge branch 'main' into later", 'main');
    assert.deepEqual(evidenceOf(guardAt(f.repo, 'later')), [f.red]);
  } finally {
    rm(f);
  }
});

test('GA5-22: a branch head in a clone without origin/main excuses nothing; the pull request merge commit still works', async () => {
  const { guardAt } = await import('../status.mjs');
  const f = pendingFixture({ originMain: false });
  try {
    f.record();
    const g = guardAt(f.repo, 'wave/v1-w');
    assert.deepEqual(evidenceOf(g), [f.red]);
    assert.deepEqual(g.pending, []);
    // Parent 1 is the base there, so no other ref is needed.
    const g2 = guardAt(f.repo, f.prMergeCommit());
    assert.deepEqual(g2.unacknowledged, [], JSON.stringify(g2.unacknowledged));
    assert.deepEqual(g2.pending.map((x) => x.id), ['X-ONE']);
  } finally {
    rm(f);
  }
});

test('GA5-23: a git error stops the guard instead of reading as "nothing pending"', async () => {
  const { pendingWaveCommits } = await import('../git.mjs');
  // A directory that is not a repository: every git call fails.
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'kf-srd-nogit-'));
  try {
    assert.throws(() => pendingWaveCommits(dir, 'a'.repeat(40), [{ sha: 'b'.repeat(40), subject: 'x' }], []));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------ STATUS-RECORDED-DELIVERY part 2 (D-412, OQ-ALIAS2-02)

const mergeInfo = (n, { onFirstParent = true, parentCount = 2, subject = 'Merge pull request #1 from org/w', body = '', rangeShas = [] } = {}) => [
  sha(n),
  { sha: sha(n), exists: true, onFirstParent, parentCount, subject, body, rangeShas: rangeShas.map((x) => (x.length === 40 ? x : sha(x))) },
];
const buildWithDeliveries = (p, { commits = [], verification = null, recordedMerges = null, ledger = null, buildMap = BUILD_MAP, prior = null } = {}) =>
  buildStatus({ plan: p, prior, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-17T00:00:00Z', baseSha: null, verification, ledger, buildMap, recordedMerges });

test('SRD-01: gate packet delivered by a ci: commit via recorded delivered_by reads done (recorded-delivery+verified)', () => {
  const p = plan(pk('X-GATE', { lane: 'gate', files: ['.github/workflows/ci.yml'] }));
  const commit = c(2, 'ci(x): add merge_group (P38)', ['.github/workflows/ci.yml']);
  const merges = new Map([mergeInfo(1, { subject: 'Merge pull request #241 from KEYFLOWOS/wave/m12', rangeShas: [2] })]);
  const check = { id: 'X-GATE', verdict: 'VERIFIED', delivered_by: [{ pr: 241, merge: sha(1), commits: [sha(2)] }] };
  const s = buildWithDeliveries(p, { commits: [commit], verification: ver(check), recordedMerges: merges });
  const r = rowOf(s, 'X-GATE');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.equal(r.derived_from, 'recorded-delivery+verified');
  assert.equal(r.uncertain, false);
  assert.deepEqual(r.via, ['recorded:V1-VERIFICATION']);
  assert.deepEqual(r.evidence, [sha(2).slice(0, 8)]);
  assert.ok(s._generated.how_status_is_derived['recorded-delivery+verified']);
});

test('SRD-02: FU-VITEST shape (fix commit naming no id in subject, id in body) reads done via delivered_by', () => {
  const p = plan(pk('FU-VITEST-X', { lane: 'gate', files: ['apps/server/vitest.config.ts'] }));
  const commit = c(2, 'fix(server): vitest emits decorator metadata', ['apps/server/vitest.config.ts'], 'Delivers FU-VITEST-X.');
  const merges = new Map([mergeInfo(1, { subject: 'Merge pull request #239 from KEYFLOWOS/wave/m10', rangeShas: [2] })]);
  const check = { id: 'FU-VITEST-X', verdict: 'VERIFIED', delivered_by: [{ pr: 239, merge: sha(1), commits: [sha(2)] }] };
  const r = rowOf(buildWithDeliveries(p, { commits: [commit], verification: ver(check), recordedMerges: merges }), 'FU-VITEST-X');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.equal(r.derived_from, 'recorded-delivery+verified');
  assert.deepEqual(r.via, ['recorded:V1-VERIFICATION']);
});

test('SRD-03: docs: commit is allowed for docs-only packet and rejected for non-docs packet; test: allowed for tests-only only', () => {
  const docsPkt = pk('DOC-X', { lane: 'docs', files: ['docs/x.md'] });
  const codePkt = pk('CODE-X', { lane: 'server', files: ['apps/server/x.ts', 'docs/x.md'] });
  const testPkt = pk('TEST-X', { lane: 'gate', files: ['apps/server/src/x.spec.ts'] });
  const docCommit = c(2, 'docs: record rulings', ['docs/x.md']);
  const testCommit = c(3, 'test(server): verify compiled metadata', ['apps/server/src/x.spec.ts']);
  const merges = new Map([mergeInfo(1, { rangeShas: [2, 3] })]);

  const okDoc = rowOf(
    buildWithDeliveries(plan(docsPkt), { commits: [docCommit], verification: ver({ id: 'DOC-X', verdict: 'VERIFIED', delivered_by: [{ pr: 408, merge: sha(1), commits: [sha(2)] }] }), recordedMerges: merges }),
    'DOC-X',
  );
  assert.equal(okDoc.status, 'done');
  assert.equal(okDoc.derived_from, 'recorded-delivery+verified');

  assert.throws(
    () => buildWithDeliveries(plan(codePkt), { commits: [docCommit], verification: ver({ id: 'CODE-X', verdict: 'VERIFIED', delivered_by: [{ pr: 408, merge: sha(1), commits: [sha(2)] }] }), recordedMerges: merges }),
    /disallowed type "docs"/,
  );

  const okTest = rowOf(
    buildWithDeliveries(plan(testPkt), { commits: [testCommit], verification: ver({ id: 'TEST-X', verdict: 'VERIFIED', delivered_by: [{ pr: 298, merge: sha(1), commits: [sha(3)] }] }), recordedMerges: merges }),
    'TEST-X',
  );
  assert.equal(okTest.status, 'done');
  assert.equal(okTest.derived_from, 'recorded-delivery+verified');

  assert.throws(
    () => buildWithDeliveries(plan(codePkt), { commits: [testCommit], verification: ver({ id: 'CODE-X', verdict: 'VERIFIED', delivered_by: [{ pr: 298, merge: sha(1), commits: [sha(3)] }] }), recordedMerges: merges }),
    /disallowed type "test"/,
  );
});

test('SRD-04: every invalid delivered_by guard throws (fail closed)', () => {
  const p = plan(pk('X-ONE', { files: ['apps/server/x.ts'] }), pk('Y-TWO', { files: ['apps/server/y.ts'] }));
  const goodCommit = c(2, 'fix(server): implement x', ['apps/server/x.ts']);
  const revCommit = c(9, 'Revert "fix(server): implement x"', ['apps/server/x.ts'], `This reverts commit ${sha(2)}.`);
  const wrongPath = c(3, 'fix(server): touch elsewhere', ['apps/server/other.ts']);
  const siblingSubj = c(4, 'fix(server): Y-TWO work', ['apps/server/x.ts']);
  const choreCommit = c(5, 'chore: tidy x', ['apps/server/x.ts']);
  const squashCommit = c(6, 'fix(server): squashed x', ['apps/server/x.ts']);

  const merges = new Map([
    mergeInfo(1, { rangeShas: [2, 3, 4, 5] }),
    mergeInfo(7, { onFirstParent: false, rangeShas: [2] }),
    mergeInfo(6, { parentCount: 1, subject: 'fix(server): squashed x', rangeShas: [6] }),
  ]);

  const cases = [
    ['commit outside merge^1..merge^2', [goodCommit], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(6)] }] }), /outside/],
    ['merge not on first parent', [goodCommit], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(7), commits: [sha(2)] }] }), /first-parent/],
    ['single-parent merge listing another commit', [goodCommit, squashCommit], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(6), commits: [sha(2)] }] }), /single-parent/],
    ['reverted commit', [revCommit, goodCommit], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(2)] }] }), /reverted/],
    ['commit touching no own path', [wrongPath], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(3)] }] }), /no own path/],
    ['commit naming sibling plan id', [siblingSubj], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(4)] }] }), /another plan id/],
    ['commit of type chore', [choreCommit], ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(5)] }] }), /disallowed type "chore"/],
    ['delivered_by on PARTIAL verdict', [goodCommit], ver({ id: 'X-ONE', verdict: 'PARTIAL', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(2)] }] }), /VERIFIED/],
    ['delivered_by on NOT_FOUND verdict', [goodCommit], ver({ id: 'X-ONE', verdict: 'NOT_FOUND', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(2)] }] }), /VERIFIED/],
    ['delivered_by on MOOT verdict', [goodCommit], ver({ id: 'X-ONE', verdict: 'MOOT', ruling: 'D-394', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(2)] }] }), /VERIFIED/],
  ];
  for (const [why, commits, verification, re] of cases) {
    assert.throws(() => buildWithDeliveries(p, { commits, verification, recordedMerges: merges }), re, why);
  }
  // Single-parent squash commit listing [merge] succeeds.
  const okSquash = rowOf(
    buildWithDeliveries(p, { commits: [squashCommit], verification: ver({ id: 'X-ONE', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(6), commits: [sha(6)] }] }), recordedMerges: merges }),
    'X-ONE',
  );
  assert.equal(okSquash.status, 'done');
  assert.equal(okSquash.derived_from, 'recorded-delivery+verified');
});

test('SRD-07 (recorded-delivery half): a recorded-delivery packet leaves ready and buildNext; its dependents become ready', () => {
  const p = plan(pk('X-REC', { files: ['apps/server/x.ts'] }), pk('X-NEXT', { depends_on: ['X-REC'] }));
  const commit = c(2, 'fix(server): x', ['apps/server/x.ts']);
  const merges = new Map([mergeInfo(1, { rangeShas: [2] })]);
  const s = buildWithDeliveries(p, { commits: [commit], verification: ver({ id: 'X-REC', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(2)] }] }), recordedMerges: merges });
  assert.deepEqual(s.ready.map((r) => r.id), ['X-NEXT']);
  const ledger = { _about: { lane_to_party: { server: 'claude' }, wip_limits: { claude: 9 } }, in_flight: [], follow_ups: [], owner_queue: [] };
  const n = buildNext({ ledger, v1Status: s, plan: { packets: [] } });
  const offered = JSON.stringify(n.pull);
  assert.ok(!offered.includes('"X-REC"'), offered);
  assert.ok(offered.includes('"X-NEXT"'), offered);
});

test('SRD-08: shared path passes when merge message names only X, throws when it names both X and Y, and passes real-repo commits', async () => {
  const p = plan(pk('X-SH', { files: ['apps/server/shared.ts'] }), pk('Y-SH', { files: ['apps/server/shared.ts'] }));
  const commit = c(2, 'fix(server): update shared', ['apps/server/shared.ts']);
  const check = ver({ id: 'X-SH', verdict: 'VERIFIED', delivered_by: [{ pr: 1, merge: sha(1), commits: [sha(2)] }] });

  const onlyX = new Map([mergeInfo(1, { subject: 'Merge pull request #1 from org/w', body: 'X-SH', rangeShas: [2] })]);
  assert.equal(rowOf(buildWithDeliveries(p, { commits: [commit], verification: check, recordedMerges: onlyX }), 'X-SH').status, 'done');

  const bothXY = new Map([mergeInfo(1, { subject: 'Merge pull request #1 from org/w', body: 'X-SH and Y-SH', rangeShas: [2] })]);
  assert.throws(() => buildWithDeliveries(p, { commits: [commit], verification: check, recordedMerges: bothXY }), /no own path/);

  // Real-repo half: e3741f5eb (#239), a217a9caf (#241), and 5e1404f2e (#408) pass the sibling & path rules.
  if (isShallow()) return;
  const { readDeliveredMerges, commitsByShas } = await import('../git.mjs');
  const fullPlan = JSON.parse(fs.readFileSync(path.join(root, lib.PLAN_PATH), 'utf8'));
  const fullLedger = JSON.parse(fs.readFileSync(path.join(root, lib.LEDGER_PATH), 'utf8'));
  const rev = (s) => execFileSync('git', ['rev-parse', s], { cwd: root, encoding: 'utf8' }).trim();
  const realChecks = [
    { id: 'FU-VITEST-DECORATOR-METADATA', verdict: 'VERIFIED', delivered_by: [{ pr: 239, merge: rev('45d302ef6'), commits: [rev('e3741f5eb')] }] },
    { id: 'FU-CI-MERGE-QUEUE', verdict: 'VERIFIED', delivered_by: [{ pr: 241, merge: rev('8dbcb03cb'), commits: [rev('a217a9caf')] }] },
    { id: 'RR-OWNER-RULINGS-RECORD', verdict: 'VERIFIED', delivered_by: [{ pr: 408, merge: rev('1be773a82'), commits: [rev('5e1404f2e')] }] },
  ];
  const mergeShas = realChecks.flatMap((x) => x.delivered_by.map((d) => d.merge));
  const commitShas = realChecks.flatMap((x) => x.delivered_by.flatMap((d) => d.commits));
  const realMerges = readDeliveredMerges(root, 'HEAD', mergeShas);
  const realCommits = commitsByShas(root, commitShas);
  const res = buildStatus({
    plan: fullPlan,
    prior: null,
    commits: realCommits,
    branches: null,
    mainSha: rev('HEAD'),
    mainDate: '2026-12-17T00:00:00Z',
    baseSha: null,
    verification: { _about: {}, checks: realChecks },
    ledger: fullLedger,
    recordedMerges: realMerges,
  });
  for (const id of ['FU-VITEST-DECORATOR-METADATA', 'FU-CI-MERGE-QUEUE', 'RR-OWNER-RULINGS-RECORD']) {
    const row = rowOf(res, id);
    assert.equal(row.status, 'done', `${id}: ${JSON.stringify(row)}`);
    assert.ok(row.via?.includes('recorded:V1-VERIFICATION'), `${id}: ${JSON.stringify(row)}`);
  }
});

test('SRD-06: the real repo at HEAD resolves all 7 delivered_by packets as done via recorded:V1-VERIFICATION with 0 g_alias_5_acknowledged', async () => {
  if (isShallow()) return;
  const { generate } = await import('../status.mjs');
  const s = generate(root, 'HEAD', { shallowChecked: true });
  const expectedRecorded = [
    'FU-VITEST-DECORATOR-METADATA',
    'FU-CI-MERGE-QUEUE',
    'RR-OWNER-RULINGS-RECORD',
    'TOF-CI-PYTHON-HARVESTER',
    'FU-NMS-SERVER-METADATA',
    'RR-INDEX-COVERAGE-REPORT',
    'FU-PRESENCE-REVENUE-SCOPE',
  ];
  for (const id of expectedRecorded) {
    const row = rowOf(s, id);
    assert.equal(row.status, 'done', `${id}: ${JSON.stringify(row)}`);
    assert.equal(row.uncertain, false, `${id}: ${JSON.stringify(row)}`);
    assert.ok(row.via?.includes('recorded:V1-VERIFICATION'), `${id}: ${JSON.stringify(row)}`);
  }
  const v = JSON.parse(fs.readFileSync(path.join(root, lib.VERIFICATION_PATH), 'utf8'));
  assert.deepEqual(v.g_alias_5_acknowledged, []);
});


