/**
 * KEY GENESIS (KG-03) — Constitutional-to-Runtime Evidence Binder.
 *
 * Maps every clause in CONSTITUTION-EVIDENCE-REGISTRY.json across four
 * strictly non-collapsible evidence tiers:
 *   1. STATIC_CODE   — production source files linked in registry
 *   2. CI_PROOF      — proof spec files + green CI verdict on activeCommitSha
 *   3. DEPLOYED_SHA  — live deployed commit SHA matches activeCommitSha
 *   4. RUNTIME_PROBE — explicit runtime probe receipt matching activeCommitSha
 *
 * Anti-Fake-Green Law:
 *   - A merged PR or green CI verdict NEVER upgrades RUNTIME_PROBE to VERIFIED.
 *   - A receipt from an older commit SHA is marked STALE / DRIFTED, never VERIFIED.
 */

import {
  computeConstitutionalMechanismScores,
  verifySignedRuntimeProbeReceipt,
} from '../governance/evidence-validator';
import type {
  ConstitutionClauseInput,
  ConstitutionalBindingSummary,
  ConstitutionalClauseBinding,
  ConstitutionalTierStatus,
  RuntimeEvidenceContext,
} from './types';

const NON_CODE_STATUSES = new Set([
  'DEFINITION_OR_PROCESS_DIRECTIVE',
  'HUMAN_OR_POLICY_ONLY',
  'DEFERRED_POST_V1',
  'SUPERSEDED_OR_WITHDRAWN',
]);

function emptyTierCounts(): Record<ConstitutionalTierStatus, number> {
  return {
    VERIFIED: 0,
    STALE: 0,
    UNVERIFIED: 0,
    DRIFTED: 0,
    NOT_APPLICABLE: 0,
  };
}

export function bindConstitutionalEvidence(
  clauses: readonly ConstitutionClauseInput[],
  ctx: RuntimeEvidenceContext,
): ConstitutionalBindingSummary {
  const countsByTier = {
    STATIC_CODE: emptyTierCounts(),
    CI_PROOF: emptyTierCounts(),
    DEPLOYED_SHA: emptyTierCounts(),
    RUNTIME_PROBE: emptyTierCounts(),
  };

  const driftedRuleIds: string[] = [];
  const unverifiedRuntimeRuleIds: string[] = [];
  const bindings: ConstitutionalClauseBinding[] = [];

  for (const clause of clauses) {
    const prodCount = Array.isArray(clause.productionFiles) ? clause.productionFiles.length : 0;
    const proofCount = Array.isArray(clause.proofSpecFiles) ? clause.proofSpecFiles.length : 0;
    const isNonCode = NON_CODE_STATUSES.has(clause.status);

    let staticTier: ConstitutionalTierStatus;
    let ciTier: ConstitutionalTierStatus;
    let deployTier: ConstitutionalTierStatus;
    let runtimeTier: ConstitutionalTierStatus;
    let driftReason: string | null = null;

    if (isNonCode) {
      staticTier = 'NOT_APPLICABLE';
      ciTier = 'NOT_APPLICABLE';
      deployTier = 'NOT_APPLICABLE';
      runtimeTier = 'NOT_APPLICABLE';
    } else {
      // Tier 1: Static code linkage
      staticTier = prodCount > 0 ? 'VERIFIED' : 'UNVERIFIED';

      // Tier 2: CI proof on exact activeCommitSha
      if (proofCount === 0) {
        ciTier = 'UNVERIFIED';
      } else if (!ctx.ciVerdictCommitSha) {
        ciTier = 'UNVERIFIED';
      } else if (ctx.ciVerdictCommitSha !== ctx.activeCommitSha) {
        ciTier = 'STALE';
        driftReason = `CI verdict SHA ${ctx.ciVerdictCommitSha} != active ${ctx.activeCommitSha}`;
      } else {
        ciTier = ctx.ciGreen ? 'VERIFIED' : 'DRIFTED';
        if (!ctx.ciGreen) {
          driftReason = `CI verdict failed on ${ctx.activeCommitSha}`;
        }
      }

      // Tier 3: Deployed SHA match
      if (!ctx.deployedCommitSha) {
        deployTier = 'UNVERIFIED';
      } else if (ctx.deployedCommitSha === ctx.activeCommitSha) {
        deployTier = 'VERIFIED';
      } else {
        deployTier = 'STALE';
        driftReason =
          driftReason ??
          `Deployed SHA ${ctx.deployedCommitSha} != active ${ctx.activeCommitSha}`;
      }

      // Tier 4: Live runtime probe receipt matching exact activeCommitSha (+ HMAC signature check when key present)
      const probe = ctx.runtimeProbes[clause.ruleId];
      if (!probe) {
        runtimeTier = 'UNVERIFIED';
      } else if (probe.commitSha !== ctx.activeCommitSha) {
        runtimeTier = 'STALE';
        driftReason =
          driftReason ??
          `Runtime probe ${probe.probeId} SHA ${probe.commitSha} != active ${ctx.activeCommitSha}`;
      } else if (probe.status !== 'PASS') {
        runtimeTier = 'DRIFTED';
        driftReason = `Runtime probe ${probe.probeId} FAILED on ${ctx.activeCommitSha}`;
      } else if (ctx.signingKey) {
        const sigCheck = verifySignedRuntimeProbeReceipt(probe, ctx.activeCommitSha, {
          signingKey: ctx.signingKey,
          nowIso: ctx.measuredAt,
        });
        if (sigCheck.valid) {
          runtimeTier = 'VERIFIED';
        } else {
          runtimeTier = 'DRIFTED';
          driftReason = `Runtime probe ${probe.probeId} signature invalid (${sigCheck.reasons.join(', ')})`;
        }
      } else {
        runtimeTier = 'VERIFIED';
      }
    }

    countsByTier.STATIC_CODE[staticTier]++;
    countsByTier.CI_PROOF[ciTier]++;
    countsByTier.DEPLOYED_SHA[deployTier]++;
    countsByTier.RUNTIME_PROBE[runtimeTier]++;

    const allTiers = [staticTier, ciTier, deployTier, runtimeTier];
    let overallStatus: ConstitutionalTierStatus;
    if (isNonCode) {
      overallStatus = 'NOT_APPLICABLE';
    } else if (allTiers.includes('DRIFTED')) {
      overallStatus = 'DRIFTED';
      driftedRuleIds.push(clause.ruleId);
    } else if (allTiers.includes('STALE')) {
      overallStatus = 'STALE';
      driftedRuleIds.push(clause.ruleId);
    } else if (allTiers.every((t) => t === 'VERIFIED')) {
      overallStatus = 'VERIFIED';
    } else {
      overallStatus = 'UNVERIFIED';
    }

    if (!isNonCode && runtimeTier !== 'VERIFIED') {
      unverifiedRuntimeRuleIds.push(clause.ruleId);
    }

    bindings.push({
      ruleId: clause.ruleId,
      registryStatus: clause.status,
      mechanism: clause.mechanism ?? null,
      plane: clause.plane ?? null,
      tiers: {
        STATIC_CODE: staticTier,
        CI_PROOF: ciTier,
        DEPLOYED_SHA: deployTier,
        RUNTIME_PROBE: runtimeTier,
      },
      overallStatus,
      productionFileCount: prodCount,
      proofSpecCount: proofCount,
      driftReason,
    });
  }

  const baseSummary: ConstitutionalBindingSummary = {
    totalClauses: clauses.length,
    activeCommitSha: ctx.activeCommitSha,
    deployedCommitSha: ctx.deployedCommitSha,
    measuredAt: ctx.measuredAt,
    countsByTier,
    driftedRuleIds,
    unverifiedRuntimeRuleIds,
    bindings,
  };

  baseSummary.mechanismCoverage = computeConstitutionalMechanismScores(baseSummary, clauses, {
    compiledManifestVerified: ctx.compiledManifestVerified,
    agentCompliancePct: ctx.agentCompliancePct,
  });

  return baseSummary;
}
