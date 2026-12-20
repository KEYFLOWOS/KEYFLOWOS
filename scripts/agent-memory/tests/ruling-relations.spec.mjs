import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseRulings, rulingRelations, buildBundle, renderBundleMd } from '../lib.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SHA = 'a'.repeat(40);

const FIXTURE_MAP = [
  '### Owner rulings, 2026-11-22',
  '| D-100 | No money signals at all. (`nomoney`) | all |',
  '| D-128 | Genome financial metrics need revenue:read. (`genomefin`) | genome |',
  '| D-222 | Standing owner directive. (`v1standing`) | all |',
  '| D-226 | Memberless turn sees action, status and risk level only. (`memberless`) | memory |',
  '| D-233 | Reading of D-100 and D-128: consistent. D-128 already gates financial metrics. (`financedna`) | genome |',
  '| D-234 | Reading of D-100 and D-128: consistent, and D-128 is widened: this adds sales-derived rows. (`salesfinance`) | genome |',
  '| D-238 | It refines D-226 and D-234 and rewrites neither. (`proposalsight`) | proposals |',
  '| D-239 | Supersedes, for wave PRs only, D-222\'s owner-merge clause. (`wavemerge`) | process |',
  '| D-141 | Open-PR tie-off. (`tieoff`) | Resolves D-32 and the placement ruling. |',
  '| D-32 | Control-plane PRs. (`cp`) | process |',
].join('\n');

function mkPlan(packet) {
  return { packets: [packet], r0_register: [], fixture_prefix_table: [] };
}

function mkPacket(id, decisions) {
  return {
    id,
    title: `Packet ${id}`,
    kind: 'fix',
    step: 3,
    lane: 'server',
    size: 'S',
    priority: 'P1',
    depends_on: [],
    files: ['apps/server/src/example.ts'],
    decisions,
    scope: 'scope',
    definition_of_done: 'dod',
  };
}

test('RR-BUNDLE-RULING-CONFLICTS: supersedes edge on D-222 from D-239 and authority.current names D-239', () => {
  const rulings = parseRulings(FIXTURE_MAP);
  const b = buildBundle({
    plan: mkPlan(mkPacket('PKT-1', ['D-222'])),
    packetId: 'PKT-1',
    rulings,
    statusById: { 'PKT-1': 'todo' },
    fileExists: () => true,
    mainSha: SHA,
    statusSource: 'test',
  });
  assert.ok(b);
  assert.match(b.authority.current.source, /D-239/);
  const edge = b.authority.conflicts.find((c) => c.ruling === 'D-222' && c.by === 'D-239');
  assert.ok(edge, 'expected D-239 supersedes D-222 conflict');
  assert.equal(edge.relation, 'supersedes');
  assert.equal(edge.cited, false);
  assert.equal(b.health.status, 'DEGRADED');
  assert.ok(b.unresolved.contradictions.some((c) => c.by === 'D-239' && c.ruling === 'D-222'));
});

test('RR-BUNDLE-RULING-CONFLICTS: uncited widening ruling (D-234 widens D-128) degrades health and names D-234', () => {
  const rulings = parseRulings(FIXTURE_MAP);
  const b = buildBundle({
    plan: mkPlan(mkPacket('PKT-2', ['D-100', 'D-128', 'D-233'])),
    packetId: 'PKT-2',
    rulings,
    statusById: { 'PKT-2': 'todo' },
    fileExists: () => true,
    mainSha: SHA,
    statusSource: 'test',
  });
  assert.equal(b.health.status, 'DEGRADED');
  assert.ok(b.health.reasons.some((r) => r.includes('D-234') && r.includes('D-128')));
  assert.ok(b.authority.conflicts.some((c) => c.ruling === 'D-128' && c.by === 'D-234' && c.relation === 'widens' && c.cited === false));
  const md = renderBundleMd(b);
  assert.match(md, /D-234 widens D-128/);
});

test('RR-BUNDLE-RULING-CONFLICTS: packet citing both D-226 and D-238 lists refines with cited:true and stays VALID', () => {
  const rulings = parseRulings(FIXTURE_MAP);
  const b = buildBundle({
    plan: mkPlan(mkPacket('PKT-3', ['D-226', 'D-234', 'D-238'])),
    packetId: 'PKT-3',
    rulings,
    statusById: { 'PKT-3': 'todo' },
    fileExists: () => true,
    mainSha: SHA,
    statusSource: 'test',
  });
  const refines = b.authority.conflicts.find((c) => c.ruling === 'D-226' && c.by === 'D-238' && c.relation === 'refines');
  assert.ok(refines, 'expected D-238 refines D-226');
  assert.equal(refines.cited, true);
  assert.equal(b.health.status, 'VALID');
  assert.deepEqual(b.unresolved.contradictions, []);
});

test('RR-BUNDLE-RULING-CONFLICTS: resolves edge is listed only and does not degrade health', () => {
  const rulings = parseRulings(FIXTURE_MAP);
  const b = buildBundle({
    plan: mkPlan(mkPacket('PKT-4', ['D-32'])),
    packetId: 'PKT-4',
    rulings,
    statusById: { 'PKT-4': 'todo' },
    fileExists: () => true,
    mainSha: SHA,
    statusSource: 'test',
  });
  const res = b.authority.conflicts.find((c) => c.ruling === 'D-32' && c.by === 'D-141' && c.relation === 'resolves');
  assert.ok(res);
  assert.equal(res.cited, false);
  assert.equal(b.health.status, 'VALID');
});

test('RR-BUNDLE-RULING-CONFLICTS negative control: plain mentions without relation verb yield no edge', () => {
  const rulings = parseRulings(FIXTURE_MAP);
  const fromD233 = rulingRelations(rulings).filter((e) => e.from === 'D-233');
  assert.deepEqual(fromD233, []);
});

test('RR-BUNDLE-RULING-CONFLICTS CLI: bundle.mjs FU-KEY-CHAT-GENOME-MONEY-SIGHT names D-234 and is byte-identical', () => {
  const run = () =>
    execFileSync('node', ['scripts/agent-memory/bundle.mjs', 'FU-KEY-CHAT-GENOME-MONEY-SIGHT', '--json', '--ref', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  const out1 = run();
  const out2 = run();
  assert.equal(out1, out2);
  const parsed = JSON.parse(out1);
  assert.ok(
    parsed.authority.conflicts.some((c) => c.by === 'D-234' && c.ruling === 'D-128'),
    'expected real bundle for FU-KEY-CHAT-GENOME-MONEY-SIGHT to report D-234 on D-128',
  );
  assert.equal(parsed.health.status, 'DEGRADED');
});
