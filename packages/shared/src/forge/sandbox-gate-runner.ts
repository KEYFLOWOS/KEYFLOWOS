/**
 * KEYFLOWOS Forge — Layers 3, 4, 5 & 6 Deterministic Sandbox Gate Evaluator,
 * L4-P3 Budget-Capped Repair Controller & Auditable LC-D42 Promotion Receipt Emitter (LC-D59 Phase 2).
 *
 * Pure zero-dependency deterministic enforcement:
 *   - Refuses vacuous or incomplete gate runs (zero false greens)
 *   - Enforces hard L4-P3 repair iteration, token, and USD-cent ceilings
 *   - Refuses to emit an LC-D42 promotion receipt unless every mandatory gate passed
 *   - Always pins production deployment approval to HUMAN_ONLY_D239_D240
 */

import type { ForgeBlueprint, ForgeCompiledPlan } from './blueprint-contract';

export type ForgeMandatoryGateId =
  | 'TSC_STRICT'
  | 'UNIT_AND_NEGATIVE_CONTROLS'
  | 'ARCH_DAG_02_CYCLES'
  | 'D388_TENANT_HARDCODE_CENSUS'
  | 'NO_FABRICATED_SCREENS'
  | 'NON_PHI_CHECK'
  | 'SECRET_SCAN';

export const FORGE_MANDATORY_GATE_IDS: readonly ForgeMandatoryGateId[] = [
  'TSC_STRICT',
  'UNIT_AND_NEGATIVE_CONTROLS',
  'ARCH_DAG_02_CYCLES',
  'D388_TENANT_HARDCODE_CENSUS',
  'NO_FABRICATED_SCREENS',
  'NON_PHI_CHECK',
  'SECRET_SCAN',
] as const;

export interface ForgeGateStepResult {
  gateId: ForgeMandatoryGateId | string;
  passed: boolean;
  exitCode: number;
  durationMs: number;
  diagnostics?: string[];
}

export interface ForgeRepairSpendState {
  iterationsUsed: number;
  tokensUsed: number;
  spendUsdCentsUsed: number;
}

export interface ForgeRepairDecision {
  decision: 'ALLOW_REPAIR' | 'HALT_BUDGET_EXCEEDED';
  code: 'OK' | 'FORGE_BUDGET_EXCEEDED';
  remainingIterations: number;
  remainingTokens: number;
  remainingSpendUsdCents: number;
  reasons: string[];
}

export interface ForgeGateEvaluationResult {
  admitted: boolean;
  status:
    | 'ADMITTED_FOR_LC_D42_MERGE_GATE'
    | 'REJECTED_MISSING_GATE'
    | 'REJECTED_GATE_FAILURE'
    | 'REJECTED_VACUOUS_NEGATIVE_CONTROLS';
  missingGates: ForgeMandatoryGateId[];
  failedGates: string[];
  negativeControlsExecuted: number;
  negativeControlsRequired: number;
}

export interface ForgePromotionReceipt {
  schema: 'keyflowos.forge.promotion-receipt.v1';
  ownerDecision: 'LC-D59';
  moduleName: string;
  tableName: string;
  mode: ForgeBlueprint['mode'];
  complianceMode: ForgeBlueprint['complianceMode'];
  commitSha: string;
  emittedAt: string;
  gatesVerified: ForgeMandatoryGateId[];
  negativeControlsExecuted: number;
  mergeGateAuthority: 'LC-D42';
  productionDeployApproval: 'HUMAN_ONLY_D239_D240';
}

export function evaluateForgeRepairBudget(
  blueprint: ForgeBlueprint,
  spend: ForgeRepairSpendState,
): ForgeRepairDecision {
  const ceil = blueprint.budgetCeiling;
  const reasons: string[] = [];

  const remainingIterations = Math.max(0, ceil.maxRepairIterations - spend.iterationsUsed);
  const remainingTokens = Math.max(0, ceil.maxLlmTokens - spend.tokensUsed);
  const remainingSpendUsdCents = Math.max(0, ceil.maxSpendUsdCents - spend.spendUsdCentsUsed);

  if (spend.iterationsUsed >= ceil.maxRepairIterations) {
    reasons.push(
      `Repair iteration ceiling reached (${spend.iterationsUsed}/${ceil.maxRepairIterations})`,
    );
  }
  if (spend.tokensUsed >= ceil.maxLlmTokens) {
    reasons.push(`LLM token ceiling reached (${spend.tokensUsed}/${ceil.maxLlmTokens})`);
  }
  if (spend.spendUsdCentsUsed >= ceil.maxSpendUsdCents) {
    reasons.push(
      `USD-cent spend ceiling reached (${spend.spendUsdCentsUsed}/${ceil.maxSpendUsdCents} cents)`,
    );
  }

  const exceeded = reasons.length > 0;
  return {
    decision: exceeded ? 'HALT_BUDGET_EXCEEDED' : 'ALLOW_REPAIR',
    code: exceeded ? 'FORGE_BUDGET_EXCEEDED' : 'OK',
    remainingIterations,
    remainingTokens,
    remainingSpendUsdCents,
    reasons,
  };
}

export function evaluateForgeGateRun(
  blueprint: ForgeBlueprint,
  gateResults: readonly ForgeGateStepResult[],
  negativeControlsExecuted: number,
): ForgeGateEvaluationResult {
  const byId = new Map<string, ForgeGateStepResult>();
  for (const r of gateResults) {
    byId.set(r.gateId, r);
  }

  const missingGates: ForgeMandatoryGateId[] = [];
  const failedGates: string[] = [];

  for (const requiredId of FORGE_MANDATORY_GATE_IDS) {
    const found = byId.get(requiredId);
    if (!found) {
      missingGates.push(requiredId);
    } else if (!found.passed || found.exitCode !== 0) {
      failedGates.push(requiredId);
    }
  }

  // Also fail closed if any additional non-mandatory gate explicitly failed.
  for (const r of gateResults) {
    if ((!r.passed || r.exitCode !== 0) && !failedGates.includes(r.gateId)) {
      failedGates.push(r.gateId);
    }
  }

  const requiredNeg = blueprint.acceptanceCriteria.negativeControlCases.length;
  const execNeg = Math.max(0, Math.trunc(negativeControlsExecuted));

  if (missingGates.length > 0) {
    return {
      admitted: false,
      status: 'REJECTED_MISSING_GATE',
      missingGates,
      failedGates,
      negativeControlsExecuted: execNeg,
      negativeControlsRequired: requiredNeg,
    };
  }

  if (failedGates.length > 0) {
    return {
      admitted: false,
      status: 'REJECTED_GATE_FAILURE',
      missingGates,
      failedGates,
      negativeControlsExecuted: execNeg,
      negativeControlsRequired: requiredNeg,
    };
  }

  if (execNeg < requiredNeg || execNeg < 1) {
    return {
      admitted: false,
      status: 'REJECTED_VACUOUS_NEGATIVE_CONTROLS',
      missingGates,
      failedGates,
      negativeControlsExecuted: execNeg,
      negativeControlsRequired: requiredNeg,
    };
  }

  return {
    admitted: true,
    status: 'ADMITTED_FOR_LC_D42_MERGE_GATE',
    missingGates: [],
    failedGates: [],
    negativeControlsExecuted: execNeg,
    negativeControlsRequired: requiredNeg,
  };
}

export function buildForgePromotionReceipt(
  compiled: ForgeCompiledPlan,
  verdict: ForgeGateEvaluationResult,
  commitSha: string,
  now: Date = new Date(),
): ForgePromotionReceipt {
  if (!verdict.admitted) {
    throw new Error(
      `FORGE_PROMOTION_REFUSED: Cannot emit LC-D42 promotion receipt when gate status is ${verdict.status}`,
    );
  }
  if (!/^[a-f0-9]{7,40}$/i.test(commitSha)) {
    throw new Error(`FORGE_PROMOTION_REFUSED: Invalid commitSha "${commitSha}"`);
  }
  return {
    schema: 'keyflowos.forge.promotion-receipt.v1',
    ownerDecision: 'LC-D59',
    moduleName: compiled.blueprint.moduleName,
    tableName: compiled.blueprint.tableName,
    mode: compiled.blueprint.mode,
    complianceMode: compiled.blueprint.complianceMode,
    commitSha,
    emittedAt: now.toISOString(),
    gatesVerified: [...FORGE_MANDATORY_GATE_IDS],
    negativeControlsExecuted: verdict.negativeControlsExecuted,
    mergeGateAuthority: 'LC-D42',
    productionDeployApproval: 'HUMAN_ONLY_D239_D240',
  };
}
