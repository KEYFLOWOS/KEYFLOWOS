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
