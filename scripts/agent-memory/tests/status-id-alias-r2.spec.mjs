/**
 * STATUS-ID-ALIAS round 2: option D (ruled in by D-404, OQ-ALIAS-04 default) and the round-1 review findings.
 *
 * Option D: a fix or feat commit that names no id counts for plan packet X when it is one of the REVIEWED commits of
 * an admitted wave merge (merge^1..reviewed_head of "Merge pull request #N from <owner>/<wave_branch>") whose wave
 * record lists X or a ledger alias of X, and it touches a product path in X's path-form write set. A wave record
 * with `kind: docs` (OQ-ALIAS-02) counts for nothing. Every other rule still applies.
 *
 *   SID-01  a reviewed wave commit naming no id, touching X's write-set path, counts (via wave:<record>).
 *   SID-02  negative control: a reviewed wave commit that touches no write-set path does NOT count.
 *   SID-03  a packet whose write set is prose only gets nothing from the wave route.
 *   SID-04  a wave whose record lists neither X nor an alias of X counts for nothing.
 *   SID-05  a `kind: docs` wave record counts for nothing.
 *   SID-06  test, chore and revert commits, and a commit touching only a test file of the write set, do not count.
 *   SID-07  end to end in a git repo: status.mjs finds the merge, counts reviewed commits only (a commit after
 *           reviewed_head on the wave branch does not count), and reads the records at the ref.
 *   SID-08  the real case: FU-GENOME-SURFACES-REVENUE reads done through P106 and wave v1-genome-web (4cad8222c).
 *   SID-09  the real case FU-VITEST-DECORATOR-METADATA (PR #239, wave M10, before per-file wave records) stays todo:
 *           its fix e3741f5eb names no id and no wave record lists it. Pinned so the gap is visible, not silent.
 *   SIR-01  (review 1, security F1) an alias token that is not an id (lower case, "fix", too short) is refused.
 *   SIR-02  (review 1, security F2) on a row naming two plan ids, the row's shared tokens count for X only through a
 *           write-set path that no sibling's write set holds.
 *   SIR-03  (review 1, correctness F3) a duplicated token on rows that alias no plan id does not stop the status.
 *   SIR-04  (review 1, security F4) an unexpected answer from rev-parse --is-shallow-repository fails closed.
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
const root = path.join(here, '..', '..', '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

const pk = (id, extra = {}) => ({ id, step: 3, priority: 'P1', size: 'S', lane: 'web', track: 'launch', depends_on: [], title: id, ...extra });
const plan = (...packets) => ({ packets, validation: { critical_path: [] } });
const row = (id, aliases, stage = 'merged') => ({ id, stage, aliases, party: 'claude', waiting_on: 'claude', lane: 'web', priority: 'P1', evidence: ['x'] });
const ledgerOf = (...rows) => ({ _about: {}, in_flight: rows, follow_ups: [], owner_queue: [] });
const sha = (n) => String(n).repeat(40).slice(0, 40);
const c = (n, subject, files, body = '') => ({ sha: sha(n), date: '2026-12-01T10:00:00Z', subject, body, files });
const wave = (name, packets, shas, extra = {}) => ({ name, packets, commits: shas.map(sha), ...extra });
const build = (p, commits, { ledger = null, waves = null } = {}) =>
  buildStatus({ plan: p, prior: null, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-04T00:00:00Z', baseSha: null, ledger, waves });
const rowOf = (s, id) => s.packets.find((r) => r.id === id);

const X = () => plan(pk('X', { files: ['apps/web/x.tsx'] }));
const xLedger = () => ledgerOf(row('V1-X-WEB-ROW', ['X']));

test('SID-01: a reviewed wave commit naming no id counts through the wave record (resolved via the ledger alias)', () => {
  const s = build(X(), [c(4, 'fix(web): render it', ['apps/web/x.tsx'])], { ledger: xLedger(), waves: [wave('v1-x-web', ['V1-X-WEB-ROW'], [4])] });
  const r = rowOf(s, 'X');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.equal(r.derived_from, 'code-commit-subject');
  assert.deepEqual(r.via, ['wave:v1-x-web']);
  assert.deepEqual(r.evidence, ['44444444']);
  // The record may list the plan id itself.
  const direct = rowOf(build(X(), [c(4, 'fix(web): render it', ['apps/web/x.tsx'])], { waves: [wave('v1-x', ['X'], [4])] }), 'X');
  assert.equal(direct.status, 'done');
  assert.deepEqual(direct.via, ['wave:v1-x']);
});

test('SID-02: negative control: a reviewed wave commit that touches no write-set path does not count', () => {
  const s = build(X(), [c(4, 'fix(web): something else', ['apps/web/other.tsx'])], { ledger: xLedger(), waves: [wave('v1-x-web', ['V1-X-WEB-ROW'], [4])] });
  assert.equal(rowOf(s, 'X').status, 'todo');
});

test('SID-03: a prose-only write set gets nothing from the wave route', () => {
  const p = plan(pk('X', { files: ['apps/web genome hub (the hero and panels)'] }));
  const s = build(p, [c(4, 'fix(web): render it', ['apps/web/x.tsx'])], { waves: [wave('v1-x', ['X'], [4])] });
  assert.equal(rowOf(s, 'X').status, 'todo');
});

test('SID-04: a wave whose record lists neither the plan id nor an alias of it counts for nothing', () => {
  const s = build(X(), [c(4, 'fix(web): render it', ['apps/web/x.tsx'])], { ledger: xLedger(), waves: [wave('v1-y', ['V1-Y'], [4])] });
  assert.equal(rowOf(s, 'X').status, 'todo');
});

test('SID-05: a docs wave (kind: docs) counts for nothing', () => {
  const s = build(X(), [c(4, 'fix(web): render it', ['apps/web/x.tsx'])], { waves: [wave('v1-docs-p40', ['X'], [4], { kind: 'docs' })] });
  assert.equal(rowOf(s, 'X').status, 'todo');
});

test('SID-06: test, chore and revert commits, and a commit touching only a write-set test file, do not count', () => {
  const p = plan(pk('X', { files: ['apps/web/x.tsx', 'apps/web/x.test.tsx'] }));
  const w = [wave('v1-x', ['X'], [4, 5, 6, 7])];
  const commits = [
    c(4, 'test(web): RED for it', ['apps/web/x.tsx']),
    c(5, 'chore(web): tidy', ['apps/web/x.tsx']),
    c(6, 'Revert "fix(web): render it"', ['apps/web/x.tsx']),
    c(7, 'fix(web): only the test', ['apps/web/x.test.tsx']),
  ];
  assert.equal(rowOf(build(p, commits, { waves: w }), 'X').status, 'todo');
});

test('SID-07: end to end: status.mjs counts the reviewed commits of an admitted wave merge, read at the ref', () => {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-wave-route-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof v === 'string' ? v : `${JSON.stringify(v, null, 1)}\n`);
  };
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    put('docs/reconstruction/V1-PLAN-RECUT.json', { _about: { snapshot: '2026-12-01' }, ...plan(pk('X', { files: ['apps/web/x.tsx'] }), pk('Z', { files: ['apps/web/z.tsx'] })) });
    put('docs/reconstruction/handoff/V1-VERIFICATION.json', { _about: {}, checks: [] });
    put('docs/reconstruction/WORK-LEDGER.json', xLedger());
    git('add', '.');
    git('commit', '-q', '-m', 'chore: init');
    git('checkout', '-q', '-b', 'wave/v1-x-web');
    put('apps/web/x.tsx', 'export const x = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(web): render it');
    const reviewed = git('rev-parse', 'HEAD');
    // After the reviewed head: an unreviewed fix that touches Z's write set must not count for Z.
    put('apps/web/z.tsx', 'export const z = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(web): late change');
    put('.agent-control/waves/v1-x-web.yaml', `wave_branch: "wave/v1-x-web"\nreviewed_head: "${reviewed}"\ncontrol_room_issue: 273\npackets:\n  - "V1-X-WEB-ROW"\n  - "Z"\n`);
    git('add', '.');
    git('commit', '-q', '-m', 'chore(agent-control): wave record v1-x-web');
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Merge pull request #7 from org/wave/v1-x-web', 'wave/v1-x-web');
    const r = spawnSync(process.execPath, [path.join(here, '..', 'status.mjs'), '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const s = JSON.parse(fs.readFileSync(path.join(repo, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8'));
    const x = s.packets.find((p) => p.id === 'X');
    assert.equal(x.status, 'done', JSON.stringify(x));
    assert.deepEqual(x.via, ['wave:v1-x-web']);
    assert.equal(s.packets.find((p) => p.id === 'Z').status, 'todo', 'a commit after reviewed_head is not reviewed work');
    assert.ok(s._generated.inputs.some((i) => i.startsWith('.agent-control/waves/')), JSON.stringify(s._generated.inputs));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

const realCommits = () => {
  const real = (s, subject, files) => ({ sha: s, date: '2026-12-03T00:00:00Z', subject, body: '', files });
  return [
    real('4cad8222c745a3a5f89f9de92bb3f7dec4e0fcaf', 'fix(genome): render the withheld genome state on every web surface', ['apps/web/src/app/app/genome/components/genome-hero.tsx', 'apps/web/src/lib/genome-withheld.ts']),
    real('0ee9b7c188d33ae3a65df1f72608db918987472e', 'fix(genome): close R2 mixed-column confidenceScores and intelligence risk oracles (R2-SEC-01/02, P106)', ['apps/server/src/modules/business-genesis/genome-chat.service.ts']),
    real('e3741f5eb17356ee8bf4bdf8137f6b25caaa8206', 'fix(server): vitest emits decorator metadata via unplugin-swc in every config', ['apps/server/package.json', 'apps/server/vitest.config.ts', 'apps/server/vitest.unit.config.ts', 'pnpm-lock.yaml']),
    real('b30b42262aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', "Merge remote-tracking branch 'origin/pkt/V1-FU-VITEST-DECORATOR-METADATA' into wave/v1-wave-m10", ['apps/server/vitest.config.ts']),
  ];
};
const realWaves = () => [{ name: 'v1-genome-web', packets: ['V1-GENOME-SURFACES-REVENUE'], commits: ['4cad8222c745a3a5f89f9de92bb3f7dec4e0fcaf'] }];
const realBuild = () =>
  buildStatus({
    plan: readJson('docs/reconstruction/V1-PLAN-RECUT.json'),
    prior: null,
    commits: realCommits(),
    branches: null,
    mainSha: 'f'.repeat(40),
    mainDate: '2026-12-04T00:00:00Z',
    baseSha: null,
    ledger: readJson('docs/reconstruction/WORK-LEDGER.json'),
    waves: realWaves(),
  });

test('SID-08: FU-GENOME-SURFACES-REVENUE reads done: server half through P106, web half through wave v1-genome-web', () => {
  const r = rowOf(realBuild(), 'FU-GENOME-SURFACES-REVENUE');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.equal(r.derived_from, 'code-commit-subject');
  assert.deepEqual(r.via, ['ledger:P106-GENOME-SERVER', 'wave:v1-genome-web']);
  assert.deepEqual(r.evidence, ['4cad8222', '0ee9b7c1']);
});

test('SID-09: FU-VITEST-DECORATOR-METADATA (wave M10, no per-file record, fix names no id) stays todo', () => {
  const r = rowOf(realBuild(), 'FU-VITEST-DECORATOR-METADATA');
  assert.equal(r.status, 'todo', JSON.stringify(r));
  assert.equal(r.derived_from, 'no-evidence');
});

test('SIR-01: an alias token that is not an id shape is refused', () => {
  const p = plan(pk('X', { files: ['apps/web/x.tsx'] }));
  for (const bad of ['fix', 'feat', 'x-policy', 'P1', 'A B', 'P9.*']) {
    assert.throws(() => build(p, [], { ledger: ledgerOf(row('ROW-1', ['X', bad])) }), /alias token/, bad);
  }
  // A row that aliases no plan id is not checked: its tokens never reach a packet.
  assert.doesNotThrow(() => build(p, [], { ledger: ledgerOf(row('DEPLOY-dd6fdb05a', [])) }));
});

test('SIR-02: on a two-plan row the shared tokens count only through a path no sibling holds', () => {
  const p = plan(pk('A-ONE', { lane: 'server', files: ['apps/server/shared.ts', 'apps/server/a.ts'] }), pk('B-TWO', { lane: 'server', files: ['apps/server/shared.ts', 'apps/server/b.ts'] }));
  const l = ledgerOf(row('P444', ['A-ONE', 'B-TWO']));
  const shared = build(p, [c(1, 'fix(core): P444 R2', ['apps/server/shared.ts'])], { ledger: l });
  assert.equal(rowOf(shared, 'A-ONE').status, 'todo', 'a shared file cannot tell the siblings apart');
  assert.equal(rowOf(shared, 'B-TWO').status, 'todo');
  const own = build(p, [c(2, 'fix(core): P444 R3', ['apps/server/shared.ts', 'apps/server/a.ts'])], { ledger: l });
  assert.equal(rowOf(own, 'A-ONE').status, 'done');
  assert.equal(rowOf(own, 'B-TWO').status, 'todo');
  // The same holds for a wave record listing the row id.
  const viaWave = build(p, [c(3, 'fix(core): tidy', ['apps/server/shared.ts'])], { ledger: l, waves: [wave('v1-p444', ['P444'], [3])] });
  assert.equal(rowOf(viaWave, 'A-ONE').status, 'todo');
  assert.equal(rowOf(viaWave, 'B-TWO').status, 'todo');
});

test('SIR-03: a token duplicated on rows that alias no plan id does not stop the status', () => {
  const p = plan(pk('X', { files: ['apps/web/x.tsx'] }));
  assert.doesNotThrow(() => build(p, [], { ledger: ledgerOf(row('ROW-1', ['FU-L-999']), row('ROW-2', ['FU-L-999'])) }));
  // On a row that aliases a plan id it is still ambiguous.
  assert.throws(() => build(p, [], { ledger: ledgerOf(row('ROW-1', ['X', 'FU-L-999']), row('ROW-2', ['FU-L-999'])) }), /FU-L-999/);
});

test('SIR-04: an unexpected answer about shallowness fails closed', async () => {
  const { parseShallowAnswer } = await import('../git.mjs');
  assert.equal(typeof parseShallowAnswer, 'function');
  assert.equal(parseShallowAnswer('true\n'), true);
  assert.equal(parseShallowAnswer('false\n'), false);
  assert.throws(() => parseShallowAnswer('--is-shallow-repository\n'), /shallow/);
});
