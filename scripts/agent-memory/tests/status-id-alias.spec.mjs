/**
 * STATUS-ID-ALIAS (RND-STATUS-ID-ALIAS section 5, option B): a plan packet whose work merged under a ledger id reads
 * done through the ledger's explicit `aliases`, with every existing tree, one-side and revert rule unchanged.
 * Option D (a commit inside a wave merge that names no id) is NOT applied: OQ-ALIAS-04 is not ruled.
 *
 *   SIA-01  a commit naming a ledger row whose `aliases` list the plan id counts for it (done, via ledger:<row>).
 *   SIA-01b sibling plan ids on one row never count for each other; the row id counts for each.
 *   SIA-02N a commit that names no id counts for nothing, even inside a wave merge (option D stays off).
 *   SIA-03  an alias commit that touches no file of the packet's write set counts for nothing (tree overlap holds).
 *   SIA-03b a reverted alias commit counts for nothing.
 *   SIA-04  a both-lane packet whose aliased commits touch one side only is code-commit-one-side.
 *   SIA-05  next: the pull lists no longer offer a plan id whose aliased work is merged.
 *   SIA-06  a non-plan token on two ledger rows is ambiguous: buildStatus refuses (fail closed).
 *   SIA-07  the real cases, on the plan and ledger in this tree and the real commit subjects and files from main:
 *           RR-KEY-SAFETY-POLICY (P161, PR #443) reads done; FU-GENOME-SURFACES-REVENUE (P106 server half, PR #256)
 *           reads in-progress with its web half missing, so neither is offered as new work.
 *   SIA-08  without a ledger the status is what it was (the alias route is additive).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStatus } from '../lib.mjs';
import { buildNext } from '../next.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

const pk = (id, extra = {}) => ({ id, step: 3, priority: 'P1', size: 'S', lane: 'server', track: 'launch', depends_on: [], title: id, ...extra });
const plan = (...packets) => ({ packets, validation: { critical_path: [] } });
const row = (id, aliases, stage = 'merged') => ({ id, stage, aliases, party: 'claude', waiting_on: 'claude', lane: 'server', priority: 'P1', evidence: ['x'] });
const ledgerOf = (...rows) => ({ _about: { lane_to_party: { server: 'antigravity', web: 'claude', both: 'claude' }, wip_limits: {} }, in_flight: rows, follow_ups: [], owner_queue: [] });
const c = (n, subject, files, body = '') => ({ sha: String(n).repeat(40).slice(0, 40), date: '2026-12-01T10:00:00Z', subject, body, files });
const build = (p, commits, ledger) => buildStatus({ plan: p, prior: null, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-04T00:00:00Z', baseSha: null, ledger });
const rowOf = (s, id) => s.packets.find((r) => r.id === id);

test('SIA-01: a commit naming the ledger row that aliases the plan id makes it done, via the row', () => {
  const s = build(plan(pk('X-POLICY', { files: ['apps/server/a.ts'] })), [c(1, 'fix(core): P90 R2 — close it', ['apps/server/a.ts'])], ledgerOf(row('P90', ['X-POLICY'])));
  const r = rowOf(s, 'X-POLICY');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.equal(r.derived_from, 'code-commit-subject');
  assert.equal(r.uncertain, true);
  assert.deepEqual(r.via, ['ledger:P90']);
  assert.deepEqual(r.evidence, ['11111111']);
});

test('SIA-01b: sibling plan ids on one row never count for each other; the row id counts for each through its own paths', () => {
  const p = plan(pk('A-ONE', { files: ['apps/server/s.ts', 'apps/server/a.ts'] }), pk('B-TWO', { files: ['apps/server/s.ts', 'apps/server/b.ts'] }));
  const l = ledgerOf(row('P444', ['A-ONE', 'B-TWO']));
  const sib = build(p, [c(1, 'fix(core): A-ONE only', ['apps/server/s.ts'])], l);
  assert.equal(rowOf(sib, 'A-ONE').status, 'done');
  assert.equal(rowOf(sib, 'A-ONE').via, undefined, 'a commit naming the plan id itself needs no via');
  assert.equal(rowOf(sib, 'B-TWO').status, 'todo', 'a commit naming a sibling plan id must not count');
  // Round 2 (review 1, security F2): the shared row id needs a path only that packet holds (SIR-02).
  const both = build(p, [c(2, 'fix(core): P444 R1', ['apps/server/a.ts', 'apps/server/b.ts'])], l);
  assert.equal(rowOf(both, 'A-ONE').status, 'done');
  assert.equal(rowOf(both, 'B-TWO').status, 'done');
});

test('SIA-02N: a commit that names no id counts for nothing without an admitted wave record listing the packet (option D needs the record: status-id-alias-r2)', () => {
  const p = plan(pk('X', { lane: 'web', files: ['apps/web/x.tsx'] }));
  const l = ledgerOf(row('V1-X-WEB-ROW', ['X']));
  const commits = [
    c(3, 'Merge pull request #9 from org/wave/v1-x-web', ['apps/web/x.tsx']),
    c(4, 'fix(web): render it', ['apps/web/x.tsx']),
    c(5, 'test(web): RED for V1-X-WEB-ROW', ['apps/web/x.test.tsx']),
  ];
  const r = rowOf(build(p, commits, l), 'X');
  assert.equal(r.status, 'todo', JSON.stringify(r));
});

test('SIA-03: an alias commit that touches no file of the write set counts for nothing', () => {
  const p = plan(pk('X-POLICY', { files: ['apps/server/a.ts'] }));
  const r = rowOf(build(p, [c(1, 'fix(core): P90 unrelated', ['apps/server/other.ts'])], ledgerOf(row('P90', ['X-POLICY']))), 'X-POLICY');
  assert.equal(r.status, 'todo');
  // An open row's alias counts only through commits on the ref: no commit, nothing done.
  const open = rowOf(build(p, [], ledgerOf(row('P90', ['X-POLICY'], 'fix'))), 'X-POLICY');
  assert.equal(open.status, 'todo');
});

test('SIA-03b: a reverted alias commit counts for nothing', () => {
  const p = plan(pk('X-POLICY', { files: ['apps/server/a.ts'] }));
  const fix = c(1, 'fix(core): P90 R2 — close it', ['apps/server/a.ts']);
  const rev = c(2, 'Revert "fix(core): P90 R2 — close it"', ['apps/server/a.ts'], `This reverts commit ${fix.sha}.`);
  const r = rowOf(build(p, [rev, fix], ledgerOf(row('P90', ['X-POLICY']))), 'X-POLICY');
  assert.equal(r.status, 'todo');
  assert.equal(r.derived_from, 'reverted');
});

test('SIA-04: one-side still applies to aliased commits', () => {
  const p = plan(pk('BOTH', { lane: 'both', files: ['apps/server/b.ts', 'apps/web/b.tsx'] }));
  const r = rowOf(build(p, [c(1, 'fix(core): P70 server half', ['apps/server/b.ts'])], ledgerOf(row('P70', ['BOTH']))), 'BOTH');
  assert.equal(r.status, 'in-progress');
  assert.equal(r.derived_from, 'code-commit-one-side');
  assert.deepEqual(r.missing_sides, ['web']);
  assert.deepEqual(r.via, ['ledger:P70']);
});

test('SIA-05: next no longer offers a plan id whose aliased work is merged (NX-08 untouched)', () => {
  const p = plan(pk('X-POLICY', { files: ['apps/server/a.ts'] }));
  const ledger = ledgerOf(row('P90', ['X-POLICY']));
  const v1Status = build(p, [c(1, 'fix(core): P90 R2', ['apps/server/a.ts'])], ledger);
  const n = buildNext({ ledger, v1Status, plan: { packets: [] } });
  const pulled = Object.values(n.pull).flat().map((x) => x.id);
  assert.equal(pulled.includes('X-POLICY'), false, JSON.stringify(n.pull));
});

test('SIA-06: a non-plan token on two ledger rows is ambiguous, and buildStatus refuses', () => {
  const p = plan(pk('A-ONE', { files: ['apps/server/s.ts'] }), pk('B-TWO', { files: ['apps/server/s.ts'] }));
  const l = ledgerOf(row('P101', ['A-ONE', 'TOKEN']), row('P102', ['B-TWO', 'TOKEN']));
  assert.throws(() => build(p, [], l), /TOKEN/);
});

test('SIA-07: the real cases read from this tree and the real commits on main', () => {
  const realPlan = readJson('docs/reconstruction/V1-PLAN-RECUT.json');
  const realLedger = readJson('docs/reconstruction/WORK-LEDGER.json');
  const real = (sha, subject, files) => ({ sha, date: '2026-12-03T00:00:00Z', subject, body: '', files });
  const kc = 'apps/server/src/modules/key-cortex/';
  const commits = [
    // P161, wave v1-p161, PR #443 (merge 53ad9637b)
    real('4ce9fe83740c04725603b1421c6413cfdcbc14e5', 'fix(key-cortex): P161 R4 — the safety check refuses a non-string text (fail closed) before any string handling', [`${kc}key-cortex-quality.service.ts`]),
    real('ae8d5f647390f1829d3c73e90e5d9146407e1733', 'fix(key-cortex): P161 R3 — high-severity unsafe results never read as clean; invalid rules and class-less findings fail closed', [`${kc}key-cortex-input-safety-policy.ts`]),
    real('86c115ef827ca2433017855e46bd3065d7b29566', 'fix(key-cortex): P161 R2 — unmapped and contradictory safety results fail closed; enforce rules are never masked; withheld stream hides tool calls; decision always logged', [`${kc}key-cortex-input-safety-policy.ts`, `${kc}key-cortex-quality.service.ts`, `${kc}key-cortex-query-pipeline.service.ts`]),
    real('9e0f10a43fc479a6123d0915fd779509b0dd5345', 'feat(key-cortex): P161 FIX — versioned input-safety policy, full rule eval, and fail-closed safety checker (D-343 Option A)', [`${kc}key-cortex-input-safety-policy.ts`, `${kc}key-cortex-quality.service.ts`, `${kc}key-cortex-query-pipeline.service.ts`, `${kc}key-cortex.types.ts`]),
    // P106 server half, wave M31, PR #256; the web half (4cad8222c, PR #445) names no id, so it does not count here.
    real('0ee9b7c188d33ae3a65df1f72608db918987472e', 'fix(genome): close R2 mixed-column confidenceScores and intelligence risk oracles (R2-SEC-01/02, P106)', ['apps/server/src/modules/business-genesis/genome-chat.service.ts']),
    real('13f3825d622eb4ebe63fe973c71007d14ad59b58', 'fix(genome): project finance-derived genome surfaces and composites by revenue scope (P106, Ruling B4, D-100/D-128/D-233/D-234)', ['apps/server/src/modules/blueprint/blueprint.controller.ts']),
    real('4cad8222c745a3a5f89f9de92bb3f7dec4e0fcaf', 'fix(genome): render the withheld genome state on every web surface', ['apps/web/src/app/app/genome/components/genome-hero.tsx', 'apps/web/src/lib/genome-withheld.ts']),
  ];
  const s = buildStatus({ plan: realPlan, prior: null, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-04T00:00:00Z', baseSha: null, ledger: realLedger });
  const key = rowOf(s, 'RR-KEY-SAFETY-POLICY');
  assert.equal(key.status, 'done', JSON.stringify(key));
  assert.equal(key.derived_from, 'code-commit-subject');
  assert.deepEqual(key.via, ['ledger:P161']);
  assert.deepEqual(key.evidence, ['4ce9fe83', 'ae8d5f64', '86c115ef', '9e0f10a4']);

  const genome = rowOf(s, 'FU-GENOME-SURFACES-REVENUE');
  assert.equal(genome.status, 'in-progress', JSON.stringify(genome));
  assert.equal(genome.derived_from, 'code-commit-one-side');
  assert.deepEqual(genome.missing_sides, ['web']);
  assert.deepEqual(genome.via, ['ledger:P106-GENOME-SERVER']);
  assert.deepEqual(genome.evidence, ['0ee9b7c1', '13f3825d']);

  const ready = s.ready.map((r) => r.id);
  assert.equal(ready.includes('RR-KEY-SAFETY-POLICY'), false);
  assert.equal(ready.includes('FU-GENOME-SURFACES-REVENUE'), false);
});

test('SIA-08: without a ledger nothing changes (the alias route is additive)', () => {
  const p = plan(pk('X-POLICY', { files: ['apps/server/a.ts'] }));
  const r = rowOf(build(p, [c(1, 'fix(core): P90 R2', ['apps/server/a.ts'])], null), 'X-POLICY');
  assert.equal(r.status, 'todo');
  assert.equal(r.derived_from, 'no-evidence');
  assert.equal(r.via, undefined);
});

test('SIA-09: the ledger is a status input: a write is refused while the tree and the ref disagree on it', async () => {
  const { execFileSync, spawnSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os');
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-alias-input-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof v === 'string' ? v : `${JSON.stringify(v, null, 1)}\n`);
  };
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    put('docs/reconstruction/V1-PLAN-RECUT.json', { _about: { snapshot: '2026-12-01' }, ...plan(pk('X-POLICY', { files: ['apps/server/a.ts'] })) });
    put('docs/reconstruction/handoff/V1-VERIFICATION.json', { _about: {}, checks: [] });
    put('docs/reconstruction/WORK-LEDGER.json', ledgerOf(row('P90', ['X-POLICY'])));
    git('add', '.');
    git('commit', '-q', '-m', 'chore: init');
    put('apps/server/a.ts', 'export const a = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(core): P90 R2 — close it');
    const script = path.join(here, '..', 'status.mjs');
    // The ledger at the ref is read: X-POLICY is done through P90.
    const ok = spawnSync(process.execPath, [script, '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    const written = JSON.parse(fs.readFileSync(path.join(repo, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8'));
    assert.equal(written.packets.find((r) => r.id === 'X-POLICY').status, 'done');
    // An uncommitted ledger edit: refused, and the ledger is named.
    put('docs/reconstruction/WORK-LEDGER.json', ledgerOf(row('P100', ['X-POLICY'])));
    const r = spawnSync(process.execPath, [script, '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /WORK-LEDGER\.json differs/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
