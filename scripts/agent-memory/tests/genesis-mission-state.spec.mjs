import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MISSION_PATH = path.join(ROOT, 'architecture', 'genesis', 'MISSION-STATE.json');
const GRAPH_BASELINE_PATH = path.join(ROOT, 'architecture', 'genesis', 'system-graph-baseline.json');
const AUDIT_PATH = path.join(ROOT, 'architecture', 'genesis', 'ARCHITECTURE-AUDIT.md');
const SOURCE_REGISTER_PATH = path.join(ROOT, 'architecture', 'rd-atlas', 'source-register.json');

const VALID_STATES = new Set([
  'CHARACTERIZING',
  'IMPLEMENTING',
  'PROVING',
  'FIXING_PROOF_FAILURES',
  'READY_TO_MERGE',
  'MERGED',
  'CHECKPOINTED',
  'BLOCKED',
]);

const TERMINAL_VERIFIED_STATES = new Set(['READY_TO_MERGE', 'MERGED']);

export function validateMissionState(mission) {
  const errors = [];

  if (!mission || typeof mission !== 'object') {
    return { ok: false, errors: ['mission payload must be an object'] };
  }
  if (mission.schema !== 'keyflowos.genesis.mission-state.v1') {
    errors.push(`unexpected schema: ${mission.schema}`);
  }
  if (mission.missionId !== 'KEY-GENESIS-001') {
    errors.push(`unexpected missionId: ${mission.missionId}`);
  }

  const forbidden = Array.isArray(mission.forbiddenBoundaryPaths) ? mission.forbiddenBoundaryPaths : [];
  if (forbidden.length === 0) {
    errors.push('forbiddenBoundaryPaths must be non-empty');
  }

  if (!Array.isArray(mission.packets) || mission.packets.length === 0) {
    errors.push('packets must be a non-empty array');
    return { ok: false, errors };
  }

  const byId = new Map();
  for (const pkt of mission.packets) {
    if (!pkt?.packetId || typeof pkt.packetId !== 'string') {
      errors.push('packet missing string packetId');
      continue;
    }
    if (byId.has(pkt.packetId)) {
      errors.push(`duplicate packetId: ${pkt.packetId}`);
    }
    byId.set(pkt.packetId, pkt);

    if (!VALID_STATES.has(pkt.state)) {
      errors.push(`${pkt.packetId}: invalid state "${pkt.state}"`);
    }
    if (!Number.isInteger(pkt.fencingToken) || pkt.fencingToken < 1) {
      errors.push(`${pkt.packetId}: fencingToken must be a positive integer`);
    }
    if (!Number.isInteger(pkt.revision) || pkt.revision < 1) {
      errors.push(`${pkt.packetId}: revision must be a positive integer`);
    }

    // Hard boundary check: no packet writeScope may overlap forbiddenBoundaryPaths
    const writeScope = Array.isArray(pkt.writeScope) ? pkt.writeScope : [];
    for (const target of writeScope) {
      for (const banned of forbidden) {
        if (target === banned || target.startsWith(banned) || banned.startsWith(target)) {
          errors.push(`${pkt.packetId}: writeScope "${target}" violates forbidden boundary "${banned}"`);
        }
      }
    }

    // Independent verification gate: terminal states require proofEvidence + distinct reviewer
    if (TERMINAL_VERIFIED_STATES.has(pkt.state)) {
      if (!Array.isArray(pkt.proofEvidence) || pkt.proofEvidence.length === 0) {
        errors.push(`${pkt.packetId}: state "${pkt.state}" requires non-empty proofEvidence`);
      }
      const receipt = pkt.independentReviewReceipt;
      if (!receipt || typeof receipt !== 'object') {
        errors.push(`${pkt.packetId}: state "${pkt.state}" requires independentReviewReceipt`);
      } else {
        if (!receipt.reviewerId || !receipt.authorId) {
          errors.push(`${pkt.packetId}: independentReviewReceipt missing reviewerId/authorId`);
        } else if (receipt.reviewerId === receipt.authorId) {
          errors.push(`${pkt.packetId}: self-review prohibited (reviewerId === authorId)`);
        }
        if (receipt.verdict !== 'CONFIRMED') {
          errors.push(`${pkt.packetId}: independentReviewReceipt verdict must be CONFIRMED`);
        }
      }
    }
  }

  // Dependency existence & cycle check (Kahn's algorithm)
  const inDegree = new Map();
  const adj = new Map();
  for (const id of byId.keys()) {
    inDegree.set(id, 0);
    adj.set(id, []);
  }
  for (const pkt of mission.packets) {
    const deps = Array.isArray(pkt.dependsOn) ? pkt.dependsOn : [];
    for (const dep of deps) {
      if (!byId.has(dep)) {
        errors.push(`${pkt.packetId}: unknown dependency "${dep}"`);
      } else {
        adj.get(dep).push(pkt.packetId);
        inDegree.set(pkt.packetId, (inDegree.get(pkt.packetId) ?? 0) + 1);
      }
    }
  }

  const queue = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift();
    visited++;
    for (const next of adj.get(cur) ?? []) {
      const nextDeg = inDegree.get(next) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }
  if (visited !== byId.size) {
    errors.push('packet dependency graph contains a cycle');
  }

  return { ok: errors.length === 0, errors };
}

describe('KEY-GENESIS-001 mission ledger, baseline graph & 12-domain research integrity', () => {
  it('validates architecture/genesis/MISSION-STATE.json schema, acyclic DAG, and boundary guards', () => {
    assert.ok(fs.existsSync(MISSION_PATH), 'MISSION-STATE.json must exist');
    assert.ok(fs.existsSync(AUDIT_PATH), 'ARCHITECTURE-AUDIT.md must exist');
    assert.ok(fs.existsSync(GRAPH_BASELINE_PATH), 'system-graph-baseline.json must exist');

    const mission = JSON.parse(fs.readFileSync(MISSION_PATH, 'utf8'));
    const res = validateMissionState(mission);
    assert.equal(res.ok, true, `Mission validation failed: ${res.errors.join('; ')}`);
    assert.equal(mission.packets.length, 8, 'Expected KG-01 through KG-08');

    const graph = JSON.parse(fs.readFileSync(GRAPH_BASELINE_PATH, 'utf8'));
    assert.equal(graph.schema, 'keyflowos.system-graph.v1');
    assert.ok(graph.moduleCount >= 100, `Expected >= 100 discovered NestJS modules, got ${graph.moduleCount}`);
  });

  it('verifies all 12 KEY-GENESIS-001 research domains (RD-016..RD-027) exist in source-register.json', () => {
    const register = JSON.parse(fs.readFileSync(SOURCE_REGISTER_PATH, 'utf8'));
    const ids = new Set(register.sources.map((s) => s.id));
    for (let n = 16; n <= 27; n++) {
      const id = `RD-0${n}`;
      assert.ok(ids.has(id), `Missing required cognitive research record ${id}`);
    }
  });

  it('negative control: rejects cyclic packet dependencies', () => {
    const base = JSON.parse(fs.readFileSync(MISSION_PATH, 'utf8'));
    const mutated = structuredClone(base);
    mutated.packets[0].dependsOn = ['KG-08'];
    const res = validateMissionState(mutated);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('cycle')));
  });

  it('negative control: rejects self-review or unverified terminal packet claims', () => {
    const base = JSON.parse(fs.readFileSync(MISSION_PATH, 'utf8'));

    const missingProof = structuredClone(base);
    missingProof.packets[0].state = 'MERGED';
    const r1 = validateMissionState(missingProof);
    assert.equal(r1.ok, false);
    assert.ok(r1.errors.some((e) => e.includes('requires non-empty proofEvidence')));

    const selfReviewed = structuredClone(base);
    selfReviewed.packets[0].state = 'READY_TO_MERGE';
    selfReviewed.packets[0].proofEvidence = ['vitest-pass'];
    selfReviewed.packets[0].independentReviewReceipt = {
      authorId: 'antigravity-worker',
      reviewerId: 'antigravity-worker',
      verdict: 'CONFIRMED',
    };
    const r2 = validateMissionState(selfReviewed);
    assert.equal(r2.ok, false);
    assert.ok(r2.errors.some((e) => e.includes('self-review prohibited')));
  });

  it('negative control: rejects writeScope touching forbidden governance boundaries', () => {
    const base = JSON.parse(fs.readFileSync(MISSION_PATH, 'utf8'));
    const boundaryBreach = structuredClone(base);
    boundaryBreach.packets[0].writeScope.push('.github/workflows/ci-cd.yml');
    const res = validateMissionState(boundaryBreach);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('violates forbidden boundary')));
  });
});
