import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildProgrammeStatus, parseBoardRows, renderProgrammeMd, PROGRAMME_PLAN_PATH } from '../programme-status.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const v1Status = {
  _generated: { main_sha: 'abcdef1234567890' },
  packets: [
    { id: 'A', size: 'M', status: 'done', uncertain: false },
    { id: 'B', size: 'S', status: 'done', uncertain: true },
    { id: 'C', size: 'L', status: 'todo', uncertain: false },
  ],
};
const plan = {
  _about: { state: 'DRAFT' },
  open_owner_questions: [{ id: 'Q1' }],
  packets: [
    { id: 'H1-X', phase: 6, size: 'M', status: 'done', kind: 'build', confidence: 'firm' },
    { id: 'S3-Y', phase: 7, size: 'S', status: 'todo', kind: 'decision', confidence: 'firm' },
    { id: 'H2-Z', phase: 8, size: 'M', status: 'todo', kind: 'build', confidence: 'provisional', points_range: [1, 5], board_row: 'P9' },
  ],
};
const board = [
  '| P1 | A (web, S) | claude | merged | x |',
  '| P2 | FU-THING (server, XS, launch) | antigravity | open | x |',
  '| P3 | FU-OTHER | claude | returned (CONFIRMED x2) | x |',
  '| P9 | KEY-CORTEX-ORGAN-CENSUS (server, S) | claude | todo | x |',
  'not a row',
].join('\n');

test('PS-01: a board row is skipped when it is a v1 packet or a programme packet claims it', () => {
  const rows = parseBoardRows(board, { v1Ids: new Set(['A']), claimedRows: new Set(['P9']) });
  assert.deepEqual(rows.map((r) => r.id), ['P2', 'P3']);
  assert.deepEqual(rows[0], { id: 'P2', name: 'FU-THING', size: 'XS', unsized: false, status: 'todo' });
  assert.deepEqual(rows[1], { id: 'P3', name: 'FU-OTHER', size: 'S', unsized: true, status: 'in-progress' });
});

test('PS-02: totals add the parts, by points, and nothing is counted twice', () => {
  const s = buildProgrammeStatus({ v1Status, plan, boardMd: board });
  assert.deepEqual(s.sections.map((x) => [x.key, x.packets, x.points, x.done_points]), [
    ['v1', 3, 6, 3],
    ['board', 2, 1.5, 0],
    ['phase-6', 1, 2, 2],
    ['phase-7', 1, 1, 0],
    ['phase-8', 1, 2, 0],
  ]);
  assert.equal(s.total.packets, 8);
  assert.equal(s.total.points, 12.5);
  assert.equal(s.total.done_points, 5);
  assert.equal(s.total.pct_done_by_points, 40);
});

test('PS-03: proven excludes v1 packets counted done on uncertain evidence', () => {
  const s = buildProgrammeStatus({ v1Status, plan, boardMd: board });
  assert.equal(s.proven.points, 4); // A (2) + H1-X (2); B is uncertain
  assert.equal(s.proven.pct_by_points, 32);
  assert.ok(s.proven.pct_by_points < s.total.pct_done_by_points);
});

test('PS-04: provisional packets widen the range and are counted apart', () => {
  const s = buildProgrammeStatus({ v1Status, plan, boardMd: null });
  assert.equal(s._generated.board_included, false);
  assert.deepEqual(s.post_v1, { packets: 3, firm: 2, provisional: 1, points_nominal: 5, points_range: [4, 8], decisions_open: 1, owner_questions: 1 });
  const md = renderProgrammeMd(s);
  assert.match(md, /Claimed done: .*% of points\. Proven done: .*% of points\./);
  assert.match(md, /The board was not read in this run\./);
});

test('PS-05: the committed plan is well formed: unique ids, known sizes, phases 6 to 8, no dependency cycle', () => {
  const real = JSON.parse(readFileSync(join(root, PROGRAMME_PLAN_PATH), 'utf8'));
  const ids = real.packets.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  const byId = new Map(real.packets.map((p) => [p.id, p]));
  for (const p of real.packets) {
    assert.ok(['XS', 'S', 'M', 'L'].includes(p.size), `${p.id} size`);
    assert.ok([6, 7, 8].includes(p.phase), `${p.id} phase`);
    assert.ok(['firm', 'provisional'].includes(p.confidence), `${p.id} confidence`);
    assert.ok(['todo', 'in-progress', 'done'].includes(p.status), `${p.id} status`);
    assert.ok(p.definition_of_done && p.scope && p.title, `${p.id} text`);
    assert.ok(!p.depends_on.includes(p.id), `${p.id} depends on itself`);
  }
  const state = new Map();
  const visit = (id, trail) => {
    if (!byId.has(id) || state.get(id) === 2) return;
    assert.notEqual(state.get(id), 1, `cycle: ${[...trail, id].join(' > ')}`);
    state.set(id, 1);
    for (const d of byId.get(id).depends_on) visit(d, [...trail, id]);
    state.set(id, 2);
  };
  for (const id of ids) visit(id, []);
});

test('PS-06 (FU-ROADMAP-PROGRAMME-STATUS-CHECK): --check writes nothing and exits 1 when stale or missing, 0 when current', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { execFileSync, spawnSync } = await import('node:child_process');
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'programme-status.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'programme-status-check-'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    mkdirSync(join(dir, 'docs/reconstruction/handoff'), { recursive: true });
    writeFileSync(join(dir, 'docs/reconstruction/handoff/V1-STATUS.json'), JSON.stringify(v1Status));
    writeFileSync(join(dir, 'docs/reconstruction/PROGRAMME-PLAN-001.json'), JSON.stringify(plan));
    const boardPath = join(dir, 'BOARD.md');
    writeFileSync(boardPath, board);

    const jsonPath = join(dir, 'docs/reconstruction/handoff/PROGRAMME-STATUS.json');
    const mdPath = join(dir, 'docs/reconstruction/handoff/PROGRAMME-STATUS.md');

    // Missing files -> exit 1, must NOT create files
    const missing = spawnSync(process.execPath, [script, '--check', '--board', boardPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(missing.status, 1, `missing must exit 1, got ${missing.status}: ${missing.stdout}${missing.stderr}`);
    assert.equal(existsSync(jsonPath), false, '--check must not create PROGRAMME-STATUS.json');
    assert.equal(existsSync(mdPath), false, '--check must not create PROGRAMME-STATUS.md');

    // Generate files -> --check passes with exit 0
    const gen = spawnSync(process.execPath, [script, '--board', boardPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(gen.status, 0, gen.stderr);
    const ok = spawnSync(process.execPath, [script, '--check', '--board', boardPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(ok.status, 0, `current files must pass --check: ${ok.stdout}${ok.stderr}`);

    // Stale MD only -> exit 1, must NOT overwrite stale MD
    const origMd = readFileSync(mdPath, 'utf8');
    writeFileSync(mdPath, 'stale-md\n');
    const staleMd = spawnSync(process.execPath, [script, '--check', '--board', boardPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(staleMd.status, 1, 'stale PROGRAMME-STATUS.md must exit 1');
    assert.equal(readFileSync(mdPath, 'utf8'), 'stale-md\n', '--check must not overwrite stale PROGRAMME-STATUS.md');

    // Stale JSON only -> exit 1, must NOT overwrite stale JSON
    writeFileSync(mdPath, origMd);
    writeFileSync(jsonPath, '{"stale":true}\n');
    const staleJson = spawnSync(process.execPath, [script, '--check', '--board', boardPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(staleJson.status, 1, 'stale PROGRAMME-STATUS.json must exit 1');
    assert.equal(readFileSync(jsonPath, 'utf8'), '{"stale":true}\n', '--check must not overwrite stale PROGRAMME-STATUS.json');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('PS-07 (FU-BOARD-PROGRAMME-STATUS-SOURCE): parses generated BOARD.md Follow-ups table (including CRLF) and skips v1/claimed ids', () => {
  const generatedBoard = [
    '# V1 board (generated from the ledger)',
    '',
    '## Follow-ups',
    '',
    '| Follow-up | Item | Lane | Size | Priority | Status | R&D | Source |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    '| A | Already a v1 packet | web | S | P1 | done | done | M1 |',
    '| P9 | Claimed by phase 8 | server | M | P2 | todo | needed | M2 |',
    '| FU-NEW-1 | Real follow-up todo | server | XS | P1 | todo | done | M3 |',
    '| FU-NEW-2 | Real follow-up in progress | web | M | P2 | in-progress | done | M3 |',
    '| FU-NEW-3 | Real follow-up closed | docs | — | P3 | done | not_needed | M4 |',
    '',
  ].join('\r\n');
  const rows = parseBoardRows(generatedBoard, { v1Ids: new Set(['A']), claimedRows: new Set(['P9']) });
  assert.deepEqual(rows, [
    { id: 'FU-NEW-1', name: 'FU-NEW-1', size: 'XS', unsized: false, status: 'todo' },
    { id: 'FU-NEW-2', name: 'FU-NEW-2', size: 'M', unsized: false, status: 'in-progress' },
    { id: 'FU-NEW-3', name: 'FU-NEW-3', size: 'S', unsized: true, status: 'done' },
  ]);
  const s = buildProgrammeStatus({ v1Status, plan, boardMd: generatedBoard, boardSource: 'docs/reconstruction/handoff/BOARD.md' });
  const boardSec = s.sections.find((x) => x.key === 'board');
  assert.equal(boardSec.packets, 3);
  assert.equal(boardSec.done, 1);
  assert.equal(boardSec.in_progress, 1);
  assert.equal(boardSec.todo, 1);
  assert.equal(boardSec.unsized, 1);
  assert.equal(s._generated.board_source, 'docs/reconstruction/handoff/BOARD.md');
});
