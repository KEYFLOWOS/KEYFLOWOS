import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PLAN_PATH = path.join(REPO_ROOT, 'docs/reconstruction/V2-BETA-CONVERGENCE-PLAN.json');

const REQUIRED_STAGES = [
  'STAGE_1_SECURITY_AND_SWEEP',
  'STAGE_2_CORE_BETA_ENGINES',
  'STAGE_3_DEEP_GOVERNANCE_AND_AI',
  'STAGE_4_SCALE_AND_JARVIS',
];
const REQUIRED_BETA_BUSINESSES = ['continental-hvac', 'med-domain', 'caribbean-hearing-solutions'];
const REQUIRED_ENGINES = [
  'E1-CHAINED-COMMERCE',
  'E2-SERIALIZED-WARRANTY',
  'E3-FIELD-DISPATCH',
  'E4-AUTHORITY-MATRIX',
  'E5-BOARD-PACK',
  'E6-COMPLIANCE-REGISTERS',
  'E7-PRIVACY-RBAC-RAG',
  'E8-RELATIONSHIP-CRM',
  'E9-DETERMINISTIC-KEY',
  'E10-SOCIAL-CREATIVE-CONNECTOR-HUB',
  'E11-MEETING-SECRETARY',
  'E12-JOURNEY-MAPS-REGISTRY',
];
const REQUIRED_MISSION_TESTS = [
  'MT-01-IDENTITY-CONTINUITY',
  'MT-02-DURABLE-MEMORY',
  'MT-03-CONTEXT-ISOLATION',
  'MT-04-REALITY-UNDERSTANDING',
  'MT-05-COGNITION',
  'MT-06-PLANNING',
  'MT-07-AUTHORITY',
  'MT-08-EXECUTION',
  'MT-09-OUTCOME-VERIFICATION',
  'MT-10-RECOVERY',
  'MT-11-LEARNING',
  'MT-12-COLLECTIVE-INTELLIGENCE',
  'MT-13-CAPABILITY-EXPANSION',
  'MT-14-CONTINUOUS-RD',
  'MT-15-HUMAN-AGENCY',
  'MT-16-ECONOMIC-EFFICIENCY',
];

describe('V2-BETA-CONVERGENCE-PLAN.json integrity', () => {
  it('exists, parses cleanly, and declares all 4 stages, 3 beta businesses, 12 engines, 16 KEY mission tests, and owner holds', () => {
    assert.ok(fs.existsSync(PLAN_PATH), `Missing ${PLAN_PATH}`);
    const plan = JSON.parse(fs.readFileSync(PLAN_PATH, 'utf8'));

    assert.equal(plan.schema_version, '1.0.0');
    assert.equal(plan.owner_approval.control_room_issue, 273);
    assert.equal(plan.owner_approval.comment_id, 7267860888);
    assert.equal(plan.owner_approval.claude_ack_comment_id, 7268556922);
    assert.equal(plan.owner_approval.antigravity_ack_comment_id, 7268635922);
    assert.equal(plan.owner_approval.p400_option_a_comment_id, 7266138070);
    assert.equal(plan.owner_approval.ruling, 'YES+YES');

    assert.deepEqual(
      plan.stages.map((s) => s.id),
      REQUIRED_STAGES,
    );
    assert.deepEqual(
      plan.beta_businesses.map((b) => b.id),
      REQUIRED_BETA_BUSINESSES,
    );
    assert.deepEqual(
      plan.engines.map((e) => e.id),
      REQUIRED_ENGINES,
    );
    assert.deepEqual(
      plan.key_mission_acceptance_suite.map((t) => t.id),
      REQUIRED_MISSION_TESTS,
    );
    for (const test of plan.key_mission_acceptance_suite) {
      assert.equal(test.proof_level, 6, `mission test ${test.id} must require proof_level 6`);
    }

    const stageIds = new Set(plan.stages.map((s) => s.id));
    const bizIds = new Set(plan.beta_businesses.map((b) => b.id));
    const engineIds = new Set(plan.engines.map((e) => e.id));

    // Cross-section integrity: horizons -> stages, engines -> stages/businesses, businesses -> engines (symmetric).
    for (const horizon of plan.horizons) {
      for (const sid of horizon.stages) {
        assert.ok(stageIds.has(sid), `horizon ${horizon.id} references unknown stage ${sid}`);
      }
    }
    const bizToEngines = new Map(plan.beta_businesses.map((b) => [b.id, new Set(b.required_engines)]));
    const engineToBiz = new Map();
    for (const eng of plan.engines) {
      assert.ok(stageIds.has(eng.stage), `engine ${eng.id} references unknown stage ${eng.stage}`);
      engineToBiz.set(eng.id, new Set(eng.businesses));
      for (const bid of eng.businesses) {
        assert.ok(bizIds.has(bid), `engine ${eng.id} references unknown business ${bid}`);
        assert.ok(
          bizToEngines.get(bid)?.has(eng.id),
          `asymmetric mapping: ${eng.id}.businesses names ${bid}, but ${bid}.required_engines omits ${eng.id}`,
        );
      }
    }
    for (const biz of plan.beta_businesses) {
      assert.equal(biz.strict_tenant_isolation, true);
      if (biz.id === 'med-domain' || biz.id === 'caribbean-hearing-solutions') {
        assert.equal(biz.privacy_tier, 'HEALTHCARE_STRICT', `${biz.id} must use HEALTHCARE_STRICT`);
      }
      for (const eid of biz.required_engines) {
        assert.ok(engineIds.has(eid), `business ${biz.id} references unknown engine ${eid}`);
        assert.ok(
          engineToBiz.get(eid)?.has(biz.id),
          `asymmetric mapping: ${biz.id} requires ${eid}, but ${eid}.businesses omits ${biz.id}`,
        );
      }
    }

    // Packet integrity + acyclic dependency graph (DFS).
    const packetById = new Map();
    for (const pkt of plan.packets) {
      assert.ok(pkt.id && typeof pkt.id === 'string', 'packet id required');
      assert.ok(!packetById.has(pkt.id), `duplicate packet id: ${pkt.id}`);
      packetById.set(pkt.id, pkt);
      assert.ok(stageIds.has(pkt.stage), `packet ${pkt.id} references unknown stage ${pkt.stage}`);
      assert.ok(['antigravity', 'claude', 'shared'].includes(pkt.lane), `packet ${pkt.id} invalid lane ${pkt.lane}`);
      assert.ok(
        Array.isArray(pkt.definition_of_done) && pkt.definition_of_done.length > 0,
        `packet ${pkt.id} needs definition_of_done`,
      );
      for (const eng of pkt.engines ?? []) {
        assert.ok(engineIds.has(eng), `packet ${pkt.id} references unknown engine ${eng}`);
      }
    }
    for (const pkt of plan.packets) {
      for (const dep of pkt.depends_on ?? []) {
        assert.ok(packetById.has(dep), `packet ${pkt.id} depends_on unknown packet ${dep}`);
        assert.notEqual(dep, pkt.id, `packet ${pkt.id} cannot depend on itself`);
      }
    }
    const visitState = new Map(); // 0=unvisited, 1=visiting, 2=done
    const checkCycle = (id) => {
      if (visitState.get(id) === 1) assert.fail(`dependency cycle detected involving packet ${id}`);
      if (visitState.get(id) === 2) return;
      visitState.set(id, 1);
      for (const dep of packetById.get(id).depends_on ?? []) checkCycle(dep);
      visitState.set(id, 2);
    };
    for (const id of packetById.keys()) checkCycle(id);

    // Explicit owner holds must be recorded so no agent silently executes private D-24 items.
    const holdIds = new Set(plan.owner_holds.map((h) => h.id));
    assert.ok(holdIds.has('AC-01-AC-02-D24'), 'must record private D-24 hold');
    assert.ok(holdIds.has('IA-012-KEY-ACTION-BOUNDARY'), 'must record IA-012 hold pending D-24');

    // Engineering laws and wave limits.
    assert.equal(plan.engineering_laws.proof_level_required, 6);
    assert.equal(plan.engineering_laws.non_negotiable_distinctions.length, 12);
    assert.equal(plan.engineering_laws.key_identity_scopes.length, 8);
    assert.equal(plan.engineering_laws.wave_limits.max_files_per_pr, 50);
    assert.equal(plan.engineering_laws.wave_limits.max_commits_per_pr, 25);
    assert.equal(plan.engineering_laws.wave_limits.dual_independent_reviews_required, true);
    assert.equal(plan.engineering_laws.wave_limits.single_active_mq_wave, true);
  });
});
