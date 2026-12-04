import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, renderMd, recordIndex, isDeterministicDod, READINESS } from '../master-timeline.mjs';

const v1Plan = { packets: [
  { id: 'A-1', title: 'a', lane: 'web', size: 'S', priority: 'P1', kind: 'new', depends_on: [], decisions: ['D-1'], definition_of_done: 'Tests first with a recorded RED on the base' },
  { id: 'A-2', title: 'b', lane: 'server', size: 'M', priority: 'P0', kind: 'new', depends_on: ['A-1'], decisions: [], definition_of_done: 'Tests first with a recorded RED' },
  { id: 'A-3', title: 'c', lane: 'web', size: 'S', priority: 'P2', kind: 'new', depends_on: [], decisions: [], definition_of_done: 'done' },
] };
const v1Status = { packets: [
  { id: 'A-1', status: 'todo', track: 'launch' },
  { id: 'A-2', status: 'todo', track: 'launch' },
  { id: 'A-3', status: 'done', track: 'follow-on' },
] };
const ledger = {
  in_flight: [],
  follow_ups: [{ id: 'FU-1', title: 'f', lane: 'gate', size: 'XS', priority: 'P2', status: 'todo', rnd: { state: 'needed' } }],
  owner_queue: [{ id: 'OQ-1', status: 'open', blocking: ['B-2'] }],
};
const plan = { external_ids: { 'EXT-1': { status: 'open' } }, packets: [
  { id: 'B-1', title: 'p', phase: 6, lane: 'server', size: 'L', priority: 'P1', kind: 'build', depends_on: ['A-2'], decisions: [], confidence: 'firm', status: 'todo', definition_of_done: 'RED: x. GREEN: y.', existing_state: 'gap' },
  { id: 'B-2', title: 'q', phase: 7, lane: 'web', size: 'S', priority: 'P1', kind: 'build', depends_on: [], decisions: [], confidence: 'firm', status: 'todo', definition_of_done: 'RED: x. GREEN: y.', existing_state: 'gap' },
  { id: 'B-3', title: 'r', phase: 8, lane: 'web', size: 'S', priority: 'P1', kind: 'design', depends_on: ['EXT-1'], decisions: [], confidence: 'provisional', status: 'todo', definition_of_done: 'RED: x. GREEN: y.', existing_state: 'gap' },
] };
const roadmap = { milestones: [{ id: 'M1', name: 'Launch', window: { earliest: '2026-12-09', latest: '2026-12-17' } }] };
const records = [{ file: 'docs/reconstruction/rnd/RND-X.md', text: 'covers A-2 and B-10, not B-1x' }];
const t = build({ v1Plan, v1Status, ledger, plan, roadmap, records });
const get = (id) => t.packets.find((p) => p.id === id);

test('MT-01 every packet of every source appears once, by milestone, unfinished before done', () => {
  assert.deepEqual(t.packets.map((p) => p.id), ['A-1', 'A-2', 'FU-1', 'A-3', 'B-1', 'B-2', 'B-3']);
  assert.deepEqual(t.packets.map((p) => p.milestone), ['M1', 'M1', 'M2', 'M2', 'M3', 'M4', 'M5']);
  assert.equal(t.totals.packets, 7);
  assert.equal(t.totals.left, 6);
});

test('MT-02 wave is the longest chain of unfinished packets ahead', () => {
  assert.equal(get('A-1').wave, 0);
  assert.equal(get('A-2').wave, 1);
  assert.equal(get('B-1').wave, 2);
  assert.equal(get('A-3').wave, null);
});

test('MT-03 readiness: deps, owner answer, provisional, external id open, ready', () => {
  assert.equal(get('A-1').readiness, READINESS.READY);
  assert.equal(get('A-2').readiness, READINESS.DEPS);
  assert.equal(get('B-2').readiness, READINESS.OWNER);
  assert.equal(get('B-3').readiness, READINESS.DESIGN);
  assert.equal(get('FU-1').readiness, READINESS.DESIGN);
  assert.equal(get('A-3').readiness, READINESS.DONE);
  assert.deepEqual(get('B-3').unmet_deps, ['EXT-1']);
});

test('MT-04 records match whole ids only', () => {
  assert.deepEqual(get('A-2').records, ['docs/reconstruction/rnd/RND-X.md']);
  assert.deepEqual(get('B-1').records, []);
  const idx = recordIndex([{ file: 'f', text: 'X-1-B' }], ['X-1']);
  assert.deepEqual(idx.get('X-1'), []);
});

test('MT-05 test-first definition of done', () => {
  assert.equal(isDeterministicDod('RED: a. GREEN: b.'), true);
  assert.equal(isDeterministicDod('Tests first with a recorded RED on the base'), true);
  assert.equal(isDeterministicDod('done when merged'), false);
  assert.equal(get('A-3').deterministic_dod, false);
});

test('MT-06 unknown dependencies and cycles are reported', () => {
  const t2 = build({ v1Plan: { packets: [
    { id: 'C-1', title: 'x', lane: 'web', size: 'S', priority: 'P1', depends_on: ['C-2', 'NOPE'], decisions: [], definition_of_done: '' },
    { id: 'C-2', title: 'y', lane: 'web', size: 'S', priority: 'P1', depends_on: ['C-1'], decisions: [], definition_of_done: '' },
  ] }, v1Status: { packets: [] }, ledger: {}, plan: { packets: [] }, roadmap: {}, records: [] });
  assert.deepEqual(t2.problems.unknown_dependencies, [{ id: 'C-1', unknown: ['NOPE'] }]);
  assert.equal(t2.problems.dependency_cycles.length, 1);
});

test('MT-07 the rendering is deterministic and lists every packet', () => {
  const md = renderMd(t);
  assert.equal(md, renderMd(build({ v1Plan, v1Status, ledger, plan, roadmap, records })));
  for (const p of t.packets) assert.match(md, new RegExp(`\\| ${p.id} \\|`));
  assert.match(md, /2026-12-09 to 2026-12-17/);
});

test('MT-08 code areas come from paths only, and unlocks count everything downstream', async () => {
  const { codeAreas, unlocks, renderPacketMap } = await import('../master-timeline.mjs');
  assert.deepEqual(codeAreas({ files: ['apps/web/src/app/app/store/x.tsx', 'apps/server/src/modules/crm/a.ts', 'a prose note', 'packages/db/prisma/schema.prisma', '.github/workflows/ci.yml'], engines: ['E1'], kernels: [] }),
    ['CI and scripts', 'engine: E1', 'package: db', 'server: crm', 'web: /app/store']);
  assert.deepEqual(codeAreas({ files: [], engines: [], kernels: [], lane: 'docs' }), ['lane: docs']);
  const u = unlocks([{ id: 'X', depends_on: [] }, { id: 'Y', depends_on: ['X'] }, { id: 'Z', depends_on: ['Y'] }]);
  assert.deepEqual(u.dependents.get('X'), ['Y']);
  assert.equal(u.all.get('X'), 2);
  assert.equal(u.all.get('Z'), 0);
  assert.equal(get('A-1').unlocks_all, 2);
  const map = renderPacketMap(t, { M1: ['A business runs its day'] });
  assert.match(map, /A business runs its day/);
  for (const p of t.packets) assert.match(map, new RegExp(`\\| ${p.id} \\|`));
});
