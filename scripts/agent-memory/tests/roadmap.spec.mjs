import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { isoWeek, weekStart, weeklyPoints, speed, buildRoadmap, renderRoadmapMd } from '../roadmap.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('RM-01: ISO weeks and their Mondays round-trip, across a year end', () => {
  assert.equal(isoWeek('2026-12-02'), '2026-W49');
  assert.equal(isoWeek('2027-01-01'), '2026-W53');
  assert.equal(weekStart('2026-W49'), '2026-11-30');
  assert.equal(isoWeek(weekStart('2027-W01')), '2027-W01');
});

test('RM-02: only compacted v1 packet commits count, each packet once, by size', () => {
  const sizes = new Map([['A', 'M'], ['B', 'S']]);
  const w = weeklyPoints([
    '2026-11-24 fix(x): pkt/V1-A (compacted)',
    '2026-11-24 test(x): RED for pkt/V1-A (compacted)',
    '2026-11-25 fix(x): pkt/V1-B (compacted)',
    '2026-11-25 docs: pkt/V1-B (compacted)',
    '2026-11-26 fix(x): pkt/V1-UNKNOWN (compacted)',
  ], sizes);
  assert.deepEqual(w, [{ week: '2026-W48', points: 3 }]);
});

test('RM-03: a stalled week counts as zero and lowers the low speed', () => {
  const s = speed([{ week: '2026-W47', points: 20 }, { week: '2026-W48', points: 100 }], '2026-W50');
  assert.equal(s.high, 100);
  assert.equal(s.low, 30); // (20 + 100 + 0 + 0) / 4
});

test('RM-04: the committed inputs build a roadmap whose milestones are ordered and whose windows never go backwards', () => {
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const r = buildRoadmap({
    v1Status: read('docs/reconstruction/handoff/V1-STATUS.json'),
    plan: read('docs/reconstruction/PROGRAMME-PLAN-001.json'),
    ledger: read('docs/reconstruction/WORK-LEDGER.json'),
    unlocks: read('docs/reconstruction/ROADMAP-UNLOCKS.json'),
    weeks: [{ week: '2026-W48', points: 50 }],
    today: '2026-12-02',
  });
  assert.deepEqual(r.milestones.map((m) => m.id), ['M0', 'M1', 'M2', 'M3', 'M4', 'M5']);
  let last = '';
  for (const m of r.milestones) {
    assert.ok(m.unlocks.length > 0, `${m.id} unlocks`);
    if (m.window) { assert.ok(m.window.earliest <= m.window.latest); assert.ok(m.window.latest >= last); last = m.window.latest; }
  }
  assert.match(renderRoadmapMd(r), /## Timeline/);
});

const committed = () => {
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  return buildRoadmap({
    v1Status: read('docs/reconstruction/handoff/V1-STATUS.json'),
    plan: read('docs/reconstruction/PROGRAMME-PLAN-001.json'),
    ledger: read('docs/reconstruction/WORK-LEDGER.json'),
    unlocks: read('docs/reconstruction/ROADMAP-UNLOCKS.json'),
    weeks: [{ week: '2026-W48', points: 50 }],
    today: '2026-12-02',
  });
};

test('RM-05: K1 to K7 carry the names of KEY\'s seven cognitive kernels (D-365), not the business kernels', () => {
  const names = {
    K1: 'Self, constitution and authority',
    K2: 'Reality and epistemic integrity',
    K3: 'Memory, world model and time',
    K4: 'Cognition',
    K5: 'Executive, judgment and specialization',
    K6: 'Agency, execution and coordination',
    K7: 'Adaptation, viability and learning',
  };
  const seen = committed().milestones.flatMap((m) => m.kernels ?? []);
  assert.ok(seen.length > 0, 'the plan names kernels');
  for (const k of seen) assert.equal(k.name, names[k.id], k.id);
});

test('RM-06: the launch gate names the launch journeys A to F and H to J (D-263), not A to L', () => {
  const m1 = committed().milestones.find((m) => m.id === 'M1');
  const gate = m1.unlocks.find((u) => /four-part gate/.test(u));
  assert.ok(gate, 'M1 names the four-part gate');
  assert.match(gate, /launch journeys A to F and H to J/);
  assert.doesNotMatch(gate, /A to L/);
});
