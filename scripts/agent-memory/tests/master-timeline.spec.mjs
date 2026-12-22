import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  build,
  renderMd,
  renderPacketMap,
  recordIndex,
  isDeterministicDod,
  READINESS,
  checkMasterTimelineFiles,
  TIMELINE_OUTPUTS,
} from '../master-timeline.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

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

const base = () => ({
  v1Plan: { packets: [] }, v1Status: { packets: [] }, ledger: {}, plan: { packets: [] }, roadmap: {}, records: [],
});
const v1 = (id, extra = {}) => ({ id, title: id, lane: 'web', size: 'S', priority: 'P1', depends_on: [], decisions: [], definition_of_done: '', ...extra });

test('MT-09 an open in-flight row holds its id and every alias it carries; a closed row holds nothing', () => {
  const t2 = build({ ...base(),
    v1Plan: { packets: [v1('RR-A'), v1('RR-B'), v1('RR-C'), v1('RR-D'), v1('RR-E')] },
    ledger: { in_flight: [
      { id: 'P900', stage: 'changes_requested', aliases: ['RR-A', 'RR-B'] },
      { id: 'V1-RR-C', stage: 'claimed' },
      { id: 'P901', stage: 'merged', aliases: ['RR-D'] },
    ] },
  });
  const r = (id) => t2.packets.find((p) => p.id === id).readiness;
  assert.equal(r('RR-A'), READINESS.IN_FLIGHT);
  assert.equal(r('RR-B'), READINESS.IN_FLIGHT);
  assert.equal(r('RR-C'), READINESS.IN_FLIGHT);
  assert.equal(r('RR-D'), READINESS.READY);
  assert.equal(r('RR-E'), READINESS.READY);
  assert.equal(t2.totals.ready, 2);
});

test('MT-10 names that plain objects inherit are not external ids, sizes or phases', () => {
  const t2 = build({ ...base(),
    v1Plan: { packets: [v1('C-1', { depends_on: ['constructor', '__proto__'], size: 'constructor' })] },
    plan: { external_ids: {}, packets: [{ id: 'C-2', title: 'x', phase: 'constructor', lane: 'web', size: 'S', priority: 'P1', kind: 'build', status: 'todo', confidence: 'firm', definition_of_done: '' }] },
  });
  assert.deepEqual(t2.problems.unknown_dependencies, [{ id: 'C-1', unknown: ['constructor', '__proto__'] }]);
  const md = renderMd(t2);
  assert.doesNotMatch(md, /native code|NaN|undefined/);
  assert.deepEqual(t2.problems.unplaced_phase, [{ id: 'C-2', phase: 'constructor' }]);
});

test('MT-11 a phase outside 6 to 8 lands in a named catch-all, is counted there and is reported', () => {
  const t2 = build({ ...base(), plan: { packets: [{ id: 'Z-1', title: 'late', phase: 9, lane: 'web', size: 'S', priority: 'P1', kind: 'build', status: 'todo', confidence: 'firm', definition_of_done: '' }] } });
  assert.equal(t2.packets[0].milestone, 'UNPLACED');
  assert.deepEqual(t2.problems.unplaced_phase, [{ id: 'Z-1', phase: 9 }]);
  const m = t2.milestones.find((x) => x.id === 'UNPLACED');
  assert.equal(m.packets, 1);
  assert.match(renderMd(t2), /\| Z-1 \|/);
  // With every phase placed, the catch-all does not appear.
  assert.equal(t.milestones.some((x) => x.id === 'UNPLACED'), false);
  assert.deepEqual(t.problems.unplaced_phase, []);
});

test('MT-12 a follow-up status the generator does not know is not done, and is reported', () => {
  const t2 = build({ ...base(), ledger: { follow_ups: [
    { id: 'FU-A', title: 'a', lane: 'gate', size: 'XS', priority: 'P2', status: 'blocked', rnd: { state: 'not_needed' } },
    { id: 'FU-B', title: 'b', lane: 'gate', size: 'XS', priority: 'P2', status: 'done', rnd: { state: 'not_needed' } },
  ] } });
  const a = t2.packets.find((p) => p.id === 'FU-A');
  assert.equal(a.status, 'todo');
  assert.notEqual(a.readiness, READINESS.DONE);
  assert.equal(t2.totals.left, 1);
  assert.deepEqual(t2.problems.unknown_statuses, [{ id: 'FU-A', status: 'blocked' }]);
  assert.deepEqual(t.problems.unknown_statuses, []);
});

test('MT-13 table cells escape backslashes and pipes, in titles, ids, lanes and area headings', async () => {
  const { renderPacketMap } = await import('../master-timeline.mjs');
  const t2 = build({ ...base(), v1Plan: { packets: [v1('E|1', { title: 'a \\| b | c\\', lane: 'we|b' })] } });
  const md = renderMd(t2);
  const row = md.split('\n').find((l) => l.includes('E\\|1'));
  assert.ok(row, 'the id is escaped');
  assert.match(row, /a \\\\\\\| b \\\| c\\\\ \|/);
  assert.match(row, /\| we\\\|b \|/);
  // every unescaped pipe in the row is a column separator: 14 columns give 15
  assert.equal(row.replace(/\\[\\|]/g, '').split('|').length - 1, 15);
  const map = renderPacketMap(t2, {});
  assert.match(map, /^## lane: we\\\|b$/m);
});

test('MT-14 ids sort by code point, the same on every machine', () => {
  const t2 = build({ ...base(), v1Plan: { packets: [v1('a-1'), v1('B-1'), v1('A-2')] } });
  assert.deepEqual(t2.packets.map((p) => p.id), ['A-2', 'B-1', 'a-1']);
});

test('MT-15 unlocks_all counts only the packets downstream that are not done', () => {
  const t2 = build({ ...base(),
    v1Plan: { packets: [v1('U-1'), v1('U-2', { depends_on: ['U-1'] }), v1('U-3', { depends_on: ['U-2'] }), v1('U-4', { depends_on: ['U-1'] })] },
    v1Status: { packets: [{ id: 'U-2', status: 'done' }] },
  });
  const u = t2.packets.find((p) => p.id === 'U-1');
  assert.equal(u.unlocks_all, 2); // U-3 (through the done U-2) and U-4
  assert.deepEqual(u.unlocks_direct, ['U-4']);
});

test('MT-16 a record that writes V1-<id> or pkt/V1-<id> names the packet; a longer id still does not', () => {
  const idx = recordIndex([
    { file: 'a.md', text: 'see V1-X-1 for detail' },
    { file: 'b.md', text: 'branch pkt/V1-X-1' },
    { file: 'c.md', text: 'V1-X-1-B and FU-X-1' },
  ], ['X-1']);
  assert.deepEqual(idx.get('X-1'), ['a.md', 'b.md']);
});

test('MT-17 (FU-TIMELINE-CHECK-IN-CI) committed timeline outputs stay current without failing V1-STATUS-only waves', () => {
  // 1) Committed repo outputs are fresh (wave-safe check).
  const live = checkMasterTimelineFiles(REPO_ROOT, { allowV1StatusAhead: true });
  assert.equal(
    live.ok,
    true,
    `MASTER-TIMELINE outputs are stale (${live.staleFiles.join(', ')}): run node scripts/agent-memory/master-timeline.mjs`,
  );

  // 2) Isolated temp fixture proving strict vs V1-STATUS-ahead behavior and negative controls.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-mt17-'));
  try {
    const put = (rel, content) => {
      const abs = path.join(tmp, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    };
    const statusAtSha1 = {
      _generated: { main_sha: '111111111111' },
      packets: v1Status.packets,
    };
    const unlocksDoc = { milestones: [{ id: 'M1', unlocks: ['Core launch'] }] };
    put('docs/reconstruction/V1-PLAN-RECUT.json', JSON.stringify(v1Plan));
    put('docs/reconstruction/handoff/V1-STATUS.json', JSON.stringify(statusAtSha1));
    put('docs/reconstruction/WORK-LEDGER.json', JSON.stringify(ledger));
    put('docs/reconstruction/PROGRAMME-PLAN-001.json', JSON.stringify(plan));
    put('docs/reconstruction/handoff/ROADMAP.json', JSON.stringify(roadmap));
    put('docs/reconstruction/ROADMAP-UNLOCKS.json', JSON.stringify(unlocksDoc));
    put('docs/reconstruction/rnd/RND-X.md', 'covers A-2 and B-10, not B-1x');

    const built = build({ v1Plan, v1Status: statusAtSha1, ledger, plan, roadmap, records });
    put(TIMELINE_OUTPUTS.json, `${JSON.stringify(built, null, 1)}\n`);
    put(TIMELINE_OUTPUTS.md, renderMd(built));
    put(TIMELINE_OUTPUTS.map, renderPacketMap(built, { M1: ['Core launch'] }));

    assert.equal(checkMasterTimelineFiles(tmp, { allowV1StatusAhead: false }).ok, true);
    assert.equal(checkMasterTimelineFiles(tmp, { allowV1StatusAhead: true }).ok, true);

    // Regenerating ONLY V1-STATUS.json onto a newer main_sha fails strict --check but passes wave-safe CI check.
    const statusAtSha2 = {
      _generated: { main_sha: '222222222222' },
      packets: [
        { id: 'A-1', status: 'done', track: 'launch' },
        { id: 'A-2', status: 'todo', track: 'launch' },
        { id: 'A-3', status: 'done', track: 'follow-on' },
      ],
    };
    put('docs/reconstruction/handoff/V1-STATUS.json', JSON.stringify(statusAtSha2));
    assert.equal(checkMasterTimelineFiles(tmp, { allowV1StatusAhead: false }).ok, false);
    const waveSafe = checkMasterTimelineFiles(tmp, { allowV1StatusAhead: true });
    assert.equal(waveSafe.ok, true);
    assert.equal(waveSafe.mode, 'v1-status-ahead');

    // Negative control: mutating WORK-LEDGER.json still FAILS wave-safe check even when V1-STATUS.json moved ahead.
    const mutatedLedger = {
      ...ledger,
      follow_ups: [...ledger.follow_ups, { id: 'FU-NEW', title: 'new', lane: 'gate', size: 'XS', priority: 'P2', status: 'todo', rnd: { state: 'needed' } }],
    };
    put('docs/reconstruction/WORK-LEDGER.json', JSON.stringify(mutatedLedger));
    const ledgerDrift = checkMasterTimelineFiles(tmp, { allowV1StatusAhead: true });
    assert.equal(ledgerDrift.ok, false);
    assert.ok(ledgerDrift.staleFiles.includes(TIMELINE_OUTPUTS.json));

    // Negative control: mutating MASTER-TIMELINE.md alone fails even when inputs match.
    put('docs/reconstruction/WORK-LEDGER.json', JSON.stringify(ledger));
    put(TIMELINE_OUTPUTS.md, '# tampered\n');
    const mdDrift = checkMasterTimelineFiles(tmp, { allowV1StatusAhead: true });
    assert.equal(mdDrift.ok, false);
    assert.deepEqual(mdDrift.staleFiles, [TIMELINE_OUTPUTS.md]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
