import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PLAN_PATH = path.resolve(process.cwd(), 'docs/reconstruction/V2-BETA-CONVERGENCE-PLAN.json');

const REQUIRED_STAGES = ['STAGE_1_SECURITY_AND_SWEEP', 'STAGE_2_CORE_BETA_ENGINES', 'STAGE_3_DEEP_GOVERNANCE_AND_AI', 'STAGE_4_SCALE_AND_JARVIS'];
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

    // Every packet must belong to a declared stage, have unique id, non-empty acceptance criteria,
    // valid dependencies, and explicit lane ownership.
    const stageIds = new Set(plan.stages.map((s) => s.id));
    const engineIds = new Set(plan.engines.map((e) => e.id));
    const packetIds = new Set();
    for (const pkt of plan.packets) {
      assert.ok(pkt.id && typeof pkt.id === 'string', 'packet id required');
      assert.ok(!packetIds.has(pkt.id), `duplicate packet id: ${pkt.id}`);
      packetIds.add(pkt.id);
      assert.ok(stageIds.has(pkt.stage), `packet ${pkt.id} references unknown stage ${pkt.stage}`);
      assert.ok(['antigravity', 'claude', 'shared'].includes(pkt.lane), `packet ${pkt.id} invalid lane ${pkt.lane}`);
      assert.ok(Array.isArray(pkt.definition_of_done) && pkt.definition_of_done.length > 0, `packet ${pkt.id} needs definition_of_done`);
      for (const eng of pkt.engines ?? []) {
        assert.ok(engineIds.has(eng), `packet ${pkt.id} references unknown engine ${eng}`);
      }
    }
    for (const pkt of plan.packets) {
      for (const dep of pkt.depends_on ?? []) {
        assert.ok(packetIds.has(dep), `packet ${pkt.id} depends_on unknown packet ${dep}`);
      }
    }

    // Explicit owner holds must be recorded so no agent silently executes private D-24 items.
    const holdIds = new Set(plan.owner_holds.map((h) => h.id));
    assert.ok(holdIds.has('AC-01-AC-02-D24'), 'must record private D-24 hold');
    assert.ok(holdIds.has('IA-012-KEY-ACTION-BOUNDARY'), 'must record IA-012 hold pending D-24');

    // Every beta business must enforce strict tenant isolation.
    for (const biz of plan.beta_businesses) {
      assert.equal(biz.strict_tenant_isolation, true);
    }
    assert.equal(plan.engineering_laws.proof_level_required, 6);
    assert.equal(plan.engineering_laws.non_negotiable_distinctions.length, 12);
    assert.equal(plan.engineering_laws.key_identity_scopes.length, 8);
  });
});
