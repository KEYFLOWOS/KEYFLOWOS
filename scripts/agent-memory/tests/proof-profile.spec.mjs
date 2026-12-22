import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseYaml } from '../../agent-control/lib/yaml.mjs';
import {
  parseRulings,
  buildBundle,
  selectProofProfiles,
  PROOF_PROFILES_PATH,
} from '../lib.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SHA = 'b'.repeat(40);

const REAL_PROFILES = parseYaml(readFileSync(resolve(REPO_ROOT, PROOF_PROFILES_PATH), 'utf8'));

const BASE_RULINGS = parseRulings(
  [
    '### Owner rulings, 2026-11-22',
    '| D-103 | External sends require durable idempotency. (`extsend`) | comms |',
    '| D-222 | Standing owner directive. (`v1standing`) | all |',
    '| D-234 | Sales-derived performance data is finance by default. (`salesfinance`) | genome |',
  ].join('\n'),
);

function mkPacket(id, overrides = {}) {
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
    decisions: [],
    scope: 'scope',
    definition_of_done: `Packet ${id} canonical DoD`,
    ...overrides,
  };
}

function runBundle(packet, extra = {}) {
  return buildBundle({
    plan: { packets: [packet], r0_register: [], fixture_prefix_table: [] },
    packetId: packet.id,
    rulings: BASE_RULINGS,
    statusById: { [packet.id]: 'todo' },
    fileExists: () => true,
    mainSha: SHA,
    statusSource: 'test',
    proofProfiles: REAL_PROFILES,
    ...extra,
  });
}

test('RR-BUNDLE-PROOF-PROFILE: packet citing D-234 gets TENANT_AUTHORITY_DATA_BOUNDARY fastest_falsification and matched_by', () => {
  const pkt = mkPacket('TENANT-1', { decisions: ['D-234'] });
  const b = runBundle(pkt);
  assert.equal(b.health.status, 'VALID');
  assert.equal(b.proof_context.authority_class, 'RESEARCH_ONLY');
  assert.ok(b.proof_context.profiles.some((p) => p.id === 'TENANT_AUTHORITY_DATA_BOUNDARY'));
  assert.ok(b.proof_context.matched_by.includes('tenant-ruling'));
  assert.ok(b.proof_context.fastest_falsification.includes('attempt one cross-tenant mutation'));
  assert.ok(b.proof_context.reachability_checks.length > 0);
  assert.equal(b.proof_context.semantic_proofs[0], pkt.definition_of_done);
});

test('RR-BUNDLE-PROOF-PROFILE: lane gate packet gets CONTROL_AUTHORITY_STATE', () => {
  const pkt = mkPacket('GATE-1', { lane: 'gate', files: ['scripts/ci/check.mjs'] });
  const b = runBundle(pkt);
  assert.equal(b.health.status, 'VALID');
  assert.ok(b.proof_context.profiles.some((p) => p.id === 'CONTROL_AUTHORITY_STATE'));
  assert.ok(b.proof_context.matched_by.includes('gate-lane'));
  assert.ok(b.proof_context.fastest_falsification.includes('characterize one malformed-authority fail-closed case'));
  assert.equal(b.proof_context.semantic_proofs[0], pkt.definition_of_done);
});

test('RR-BUNDLE-PROOF-PROFILE: D-103 or external-effect write set gets EXTERNAL_EFFECT_CERTAINTY', () => {
  const pkt = mkPacket('EXT-1', {
    files: ['apps/server/src/modules/notifications/sender.service.ts'],
  });
  const sel = selectProofProfiles(pkt, REAL_PROFILES);
  assert.ok(sel.matched.some((m) => m.id === 'EXTERNAL_EFFECT_CERTAINTY'));
  assert.ok(sel.matched_by.includes('external-effect-write-set'));
});

test('RR-BUNDLE-PROOF-PROFILE: docs packet with no matching signal gets profiles [] plus unknowns row and stays VALID', () => {
  const pkt = mkPacket('DOCS-1', { lane: 'docs', files: ['docs/development/notes.md'], decisions: [] });
  const b = runBundle(pkt);
  assert.equal(b.health.status, 'VALID');
  assert.deepEqual(b.proof_context.profiles, []);
  assert.deepEqual(b.proof_context.fastest_falsification, []);
  assert.ok(
    b.unresolved.unknowns.some((u) => u.claim === 'no proof profile matched' && u.source === PROOF_PROFILES_PATH),
    'expected visible unknowns row when no proof profile matched',
  );
  assert.equal(b.proof_context.semantic_proofs[0], pkt.definition_of_done);
});

test('RR-BUNDLE-PROOF-PROFILE: missing or malformed PROOF-PROFILES.yaml degrades health', () => {
  const pkt = mkPacket('MAL-1', { decisions: ['D-234'] });
  const errBundle = runBundle(pkt, {
    proofProfiles: null,
    proofProfilesError: `${PROOF_PROFILES_PATH} failed to parse`,
  });
  assert.equal(errBundle.health.status, 'DEGRADED');
  assert.ok(errBundle.health.reasons.some((r) => r.includes('failed to parse')));

  const badShapeBundle = runBundle(pkt, { proofProfiles: { schema_version: 1 } });
  assert.equal(badShapeBundle.health.status, 'DEGRADED');
  assert.ok(badShapeBundle.health.reasons.some((r) => r.includes('malformed')));
});

test('RR-BUNDLE-PROOF-PROFILE CLI: bundle.mjs MEM-TEMPORAL-SCOPE shows tenant profile and is byte-identical', () => {
  const run = () =>
    execFileSync('node', ['scripts/agent-memory/bundle.mjs', 'MEM-TEMPORAL-SCOPE', '--ref', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  const md1 = run();
  const md2 = run();
  assert.equal(md1, md2);
  assert.match(md1, /TENANT_AUTHORITY_DATA_BOUNDARY/);
  assert.match(md1, /attempt one cross-tenant mutation/);
});
