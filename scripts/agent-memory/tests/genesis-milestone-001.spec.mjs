import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runMilestone001Proof } from '../../genesis/milestone-001-proof.mjs';

describe('KEY-GENESIS-001 (KG-08 / Initial Milestone): Reproducible end-to-end isolated improvement cycle', () => {
  it('completes discovery -> constitutional locate -> deterministic-first gate -> worktree RED->GREEN -> review negative controls -> persistent bitemporal self-model closure', () => {
    const proof = runMilestone001Proof();

    assert.equal(proof.schema, 'keyflowos.genesis.milestone-001.v1');
    assert.equal(proof.status, 'COMPLETED_AND_VERIFIED_IN_ISOLATION');

    // Stage 2: Discovery & real 529-clause constitution lookup
    assert.equal(proof.discoveredDeficiency.constitutionTotalClausesInspected, 529);
    assert.notEqual(proof.discoveredDeficiency.redExitCode, 0);
    assert.match(proof.discoveredDeficiency.redOutputSha256, /^[a-f0-9]{64}$/);

    // Stage 3: Deterministic-first gate avoided unnecessary LLM escalation
    assert.equal(proof.mechanismDecision.deterministicAttempted, true);
    assert.equal(proof.mechanismDecision.deterministicResolved, true);
    assert.equal(proof.mechanismDecision.llmEscalated, false);
    assert.equal(
      proof.mechanismDecision.negativeControlDeterministicOnlyBlocked,
      'DETERMINISTIC_MECHANISM_REQUIRED',
    );

    // Stage 5: Real isolated RED -> GREEN proof with zero boundary breaches
    assert.equal(proof.isolatedVerification.greenExitCode, 0);
    assert.equal(proof.isolatedVerification.forbiddenBoundaryBreaches, 0);
    assert.match(proof.isolatedVerification.diffSha256, /^[a-f0-9]{64}$/);
    assert.equal(proof.draftPrArtifact.draft, true);
    assert.equal(proof.draftPrArtifact.autoMerge, false);
    assert.equal(proof.draftPrArtifact.productionMutation, false);

    // Stage 6: GEN-INV-02 negative controls blocked unverified and self-reviewed promotions
    assert.equal(proof.negativeControls.missingReceiptBlocked, 'INDEPENDENT_REVIEW_REQUIRED');
    assert.equal(proof.negativeControls.selfReviewBlocked, 'SELF_REVIEW_PROHIBITED');

    // Stage 7: Persistent bitemporal closure (v1 HISTORICAL -> v2 CURRENT with distinct reviewer)
    assert.equal(proof.persistentSelfModelClosure.v1State, 'HISTORICAL');
    assert.equal(proof.persistentSelfModelClosure.v1ValidToClosed, true);
    assert.equal(proof.persistentSelfModelClosure.v2State, 'CURRENT');
    assert.equal(proof.persistentSelfModelClosure.v2ParentHashMatchesV1, true);
    assert.equal(proof.persistentSelfModelClosure.v2ReviewerId, 'independent-reviewer-claude');
  });
});
