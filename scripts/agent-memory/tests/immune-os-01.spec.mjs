import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  IMMUNE_TIERS,
  MAX_AUTO_REPAIR_STRIKES,
  evaluateIncidentToInvariantPr,
  planImmuneRemediation,
  planMonotonicRatchetTightening,
} from '../../ci/immune-os-engine.mjs';
import {
  evaluateRdPrEnforcement,
  parseTierRank,
} from '../../ci/rd-pr-enforcement-gate.mjs';
import {
  evaluateConstitutionEvolution,
  extractAddedPrismaModels,
} from '../../ci/constitution-evolution-gate.mjs';

describe('IMMUNE-OS-01: Closed-Loop MAPE-K Self-Healing & Anti-Regression Engine', () => {
  it('POSITIVE CONTROL: classifies Tier-0 mechanical heal, Tier-1 verify-gated PR, and Tier-2 human fence while forbidding direct pushes and gate weakening', () => {
    const t0 = planImmuneRemediation({ signature: 'SIG-ZOMBIE-RUN', consecutiveFailures: 0 });
    assert.equal(t0.tier, IMMUNE_TIERS.TIER_0_AUTO_HEAL);
    assert.equal(t0.directPushToMain, false);
    assert.equal(t0.allowGateWeakening, false);

    const t1 = planImmuneRemediation({ signature: 'SIG-E2E-5XX', consecutiveFailures: 1 });
    assert.equal(t1.tier, IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR);
    assert.equal(t1.requiresNegativeControlTest, true);
    assert.equal(t1.requiresIndependentReview, true);
    assert.equal(t1.directPushToMain, false);

    const t2 = planImmuneRemediation({ signature: 'SIG-PROD-DEPLOY', consecutiveFailures: 0 });
    assert.equal(t2.tier, IMMUNE_TIERS.TIER_2_HUMAN_FENCE);
    assert.equal(t2.directPushToMain, false);
  });

  it('NEGATIVE CONTROL (arXiv:2611.06863 3-Strike Circuit Breaker): trips to TIER_2_HUMAN_FENCE at 3 consecutive failures and fails closed on unknown signatures', () => {
    const tripped = planImmuneRemediation({
      signature: 'SIG-E2E-5XX',
      consecutiveFailures: MAX_AUTO_REPAIR_STRIKES,
    });
    assert.equal(tripped.tier, IMMUNE_TIERS.TIER_2_HUMAN_FENCE);
    assert.equal(tripped.circuitBreakerTripped, true);
    assert.match(tripped.reason, /3-strike/i);

    const unknown = planImmuneRemediation({ signature: 'SIG-NEVER-SEEN-BEFORE' });
    assert.equal(unknown.tier, IMMUNE_TIERS.TIER_2_HUMAN_FENCE);
    assert.equal(unknown.allowGateWeakening, false);
  });

  it('auto-tightens monotonic ratchets irreversibly when debt drops and fails closed when debt rises', () => {
    const plan = planMonotonicRatchetTightening({
      baselineLedgers: [
        { name: 'hygiene.server_bare_catches', direction: 'shrink', value: 405 },
        { name: 'arch.scc_max_size', direction: 'shrink', value: 48 },
        { name: 'ai.handler_coverage_floor_pct', direction: 'grow', value: 86 },
      ],
      liveLedgers: [
        { name: 'hygiene.server_bare_catches', direction: 'shrink', value: 380 },
        { name: 'arch.scc_max_size', direction: 'shrink', value: 44 },
        { name: 'ai.handler_coverage_floor_pct', direction: 'grow', value: 90 },
      ],
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.regressions.length, 0);
    assert.equal(plan.tightenLocks.length, 3);
    assert.equal(plan.tightenLocks[0].newLockedCeiling, 380);
    assert.equal(plan.tightenLocks[2].newLockedFloor, 90);

    const reg = planMonotonicRatchetTightening({
      baselineLedgers: [{ name: 'arch.scc_max_size', direction: 'shrink', value: 48 }],
      liveLedgers: [{ name: 'arch.scc_max_size', direction: 'shrink', value: 50 }],
    });
    assert.equal(reg.ok, false);
    assert.equal(reg.regressions.length, 1);
  });

  it('Incident-to-Invariant PR rule rejects runtime fix: PRs without tests and accepts fix: PRs with regression specs', () => {
    const rejected = evaluateIncidentToInvariantPr({
      prTitle: 'fix(ai): fix evening sweep query',
      changedFiles: ['apps/server/src/modules/ai/evening-sweep.service.ts'],
    });
    assert.equal(rejected.ok, false);
    assert.match(rejected.reason, /IMMUNE_INCIDENT_TO_INVARIANT_MISSING_TEST/);

    const accepted = evaluateIncidentToInvariantPr({
      prTitle: 'fix(ai): fix evening sweep query',
      changedFiles: [
        'apps/server/src/modules/ai/evening-sweep.service.ts',
        'apps/server/src/modules/ai/b03-daily-autonomy-loops.spec.ts',
      ],
    });
    assert.equal(accepted.ok, true);
  });
});

describe('Owner Ruling #2: Hard R&D >= T5 PR Gate (rd-pr-enforcement-gate.mjs)', () => {
  it('POSITIVE CONTROL: passes non-R&D PRs cleanly and passes R&D PRs backed by a real >= T5 dossier', () => {
    assert.equal(parseTierRank('T6'), 6);
    const nonRd = evaluateRdPrEnforcement({
      prTitle: 'fix(web): button alignment',
      prLabels: ['bug'],
      changedFiles: ['apps/web/src/components/ui/button.tsx'],
    });
    assert.equal(nonRd.ok, true);
    assert.equal(nonRd.triggered, false);

    const validRd = evaluateRdPrEnforcement({
      prTitle: 'feat(ci): R&D merge queue improvement (RD-DOSSIER-003)',
      prLabels: ['rd'],
      changedFiles: ['scripts/inference/router.mjs'],
      availableDossiers: ['architecture/rd-atlas/dossiers/RD-DOSSIER-003-MERGE-QUEUE-SPECULATIVE-CI.json'],
      validateDossierFile: () => ({ ok: true, id: 'RD-DOSSIER-003', tier: 'T6', errors: [] }),
    });
    assert.equal(validRd.ok, true);
    assert.equal(validRd.triggered, true);
  });

  it('NEGATIVE CONTROL: hard-fails R&D PRs without a dossier or with a T2 (< T5) dossier', () => {
    const missing = evaluateRdPrEnforcement({
      prTitle: 'feat(ai): R&D new solver kernel',
      prLabels: ['rd'],
      changedFiles: ['apps/compute-engine/solver.py'],
      availableDossiers: [],
    });
    assert.equal(missing.ok, false);
    assert.match(missing.message, /RD_PR_GATE_NO_DOSSIER/);

    const tooLow = evaluateRdPrEnforcement({
      prTitle: 'feat(rd): update RD-DOSSIER-002',
      prLabels: ['rd'],
      changedFiles: ['architecture/rd-atlas/dossiers/RD-DOSSIER-002-LIVING-CONVERGENCE.json'],
      validateDossierFile: () => ({ ok: true, id: 'RD-DOSSIER-002', tier: 'T2', errors: [] }),
    });
    assert.equal(tooLow.ok, false);
    assert.match(tooLow.message, /RD_PR_GATE_BELOW_T5/);
  });
});

describe('Owner Ruling #2: Living Constitution Evolution Gate (constitution-evolution-gate.mjs)', () => {
  it('POSITIVE CONTROL: passes when net-new module/controller/Prisma model registers governance or enforcement tests', () => {
    assert.deepEqual(extractAddedPrismaModels('+model NewLedgerEntry {\n+  id String @id\n'), ['NewLedgerEntry']);

    const ok = evaluateConstitutionEvolution({
      addedFiles: ['apps/server/src/modules/widgets/widgets.module.ts'],
      changedFiles: ['apps/server/src/modules/widgets/widgets.spec.ts'],
      schemaDiffText: '+model Widget {\n',
    });
    assert.equal(ok.ok, false); // Prisma model requires tenant registration!

    const okWithTenant = evaluateConstitutionEvolution({
      addedFiles: ['apps/server/src/modules/widgets/widgets.module.ts'],
      changedFiles: [
        'apps/server/src/modules/widgets/widgets.spec.ts',
        'packages/db/src/client.ts',
      ],
      schemaDiffText: '+model Widget {\n',
    });
    assert.equal(okWithTenant.ok, true);
  });

  it('NEGATIVE CONTROL: hard-fails net-new module, controller, or Prisma model lacking governance/test registration', () => {
    const unregisteredController = evaluateConstitutionEvolution({
      addedFiles: ['apps/server/src/modules/widgets/widgets.controller.ts'],
      changedFiles: ['apps/server/src/modules/widgets/widgets.controller.ts'],
    });
    assert.equal(unregisteredController.ok, false);
    assert.match(unregisteredController.message, /CONSTITUTION_NEW_SURFACE_UNREGISTERED/);

    const unregisteredModel = evaluateConstitutionEvolution({
      addedFiles: [],
      changedFiles: ['packages/db/prisma/schema.prisma'],
      schemaDiffText: '+model UnscopedSecretTable {\n',
    });
    assert.equal(unregisteredModel.ok, false);
    assert.match(unregisteredModel.message, /CONSTITUTION_NEW_PRISMA_MODEL_UNREGISTERED/);
  });
});
