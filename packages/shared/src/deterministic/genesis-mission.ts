/**
 * KEY GENESIS (KEY-GENESIS-001 / KG-04 & KG-05) — Pure Deterministic
 * Mission Lifecycle Machine (E01), DAG Decomposition, and Deterministic-First
 * Cognitive Mechanism Router (LC-D40a).
 *
 * Zero third-party dependencies. Zero LLM imports. Pure deterministic TS.
 */

import { assertMechanismSelection } from '../constitution';
import { canonicalJsonFingerprint } from './saga-outbox';
import { createStateMachine, type DeterministicStateMachine } from './state-machine';

// ============================================================================
// KG-05: Canonical Execution Control Standard Mission State Machine (E01)
// ============================================================================

export type GenesisPacketState =
  | 'CHARACTERIZING'
  | 'IMPLEMENTING'
  | 'PROVING'
  | 'FIXING_PROOF_FAILURES'
  | 'READY_TO_MERGE'
  | 'MERGED'
  | 'CHECKPOINTED'
  | 'BLOCKED';

export type GenesisPacketEvent =
  | 'START_IMPLEMENTATION'
  | 'SUBMIT_FOR_PROOF'
  | 'PROOF_FAILED'
  | 'RETRY_PROOF'
  | 'MARK_READY_TO_MERGE'
  | 'RECORD_MERGED'
  | 'CHECKPOINT'
  | 'RESUME'
  | 'BLOCK'
  | 'UNBLOCK';

export interface GenesisTransitionContext {
  readonly proofPassed?: boolean;
  readonly independentReviewConfirmed?: boolean;
  readonly hasUnresolvedConflicts?: boolean;
  readonly touchesForbiddenBoundary?: boolean;
  readonly ownerRulingSigned?: boolean;
}

export const GENESIS_MISSION_STATE_MACHINE: DeterministicStateMachine<
  GenesisPacketState,
  GenesisPacketEvent,
  GenesisTransitionContext
> = createStateMachine<GenesisPacketState, GenesisPacketEvent, GenesisTransitionContext>({
  name: 'KEY_GENESIS_MISSION_PACKET',
  initial: 'CHARACTERIZING',
  states: [
    'CHARACTERIZING',
    'IMPLEMENTING',
    'PROVING',
    'FIXING_PROOF_FAILURES',
    'READY_TO_MERGE',
    'MERGED',
    'CHECKPOINTED',
    'BLOCKED',
  ],
  terminalStates: ['MERGED'],
  transitions: [
    {
      from: 'CHARACTERIZING',
      event: 'START_IMPLEMENTATION',
      to: 'IMPLEMENTING',
      guard: (ctx) => !ctx.touchesForbiddenBoundary || Boolean(ctx.ownerRulingSigned),
      guardReason: 'GEN-INV-01: cannot implement forbidden boundary change without owner ruling',
    },
    { from: 'CHARACTERIZING', event: 'BLOCK', to: 'BLOCKED' },
    { from: 'CHARACTERIZING', event: 'CHECKPOINT', to: 'CHECKPOINTED' },
    { from: 'IMPLEMENTING', event: 'SUBMIT_FOR_PROOF', to: 'PROVING' },
    { from: 'IMPLEMENTING', event: 'CHECKPOINT', to: 'CHECKPOINTED' },
    { from: 'IMPLEMENTING', event: 'BLOCK', to: 'BLOCKED' },
    { from: 'PROVING', event: 'PROOF_FAILED', to: 'FIXING_PROOF_FAILURES' },
    {
      from: 'PROVING',
      event: 'MARK_READY_TO_MERGE',
      to: 'READY_TO_MERGE',
      guard: (ctx) =>
        Boolean(ctx.proofPassed) &&
        Boolean(ctx.independentReviewConfirmed) &&
        !ctx.hasUnresolvedConflicts &&
        (!ctx.touchesForbiddenBoundary || Boolean(ctx.ownerRulingSigned)),
      guardReason:
        'GEN-INV-02/03: READY_TO_MERGE requires proofPassed, independentReviewConfirmed, zero conflicts, and boundary compliance',
    },
    { from: 'PROVING', event: 'BLOCK', to: 'BLOCKED' },
    { from: 'FIXING_PROOF_FAILURES', event: 'RETRY_PROOF', to: 'PROVING' },
    { from: 'FIXING_PROOF_FAILURES', event: 'CHECKPOINT', to: 'CHECKPOINTED' },
    { from: 'FIXING_PROOF_FAILURES', event: 'BLOCK', to: 'BLOCKED' },
    {
      from: 'READY_TO_MERGE',
      event: 'RECORD_MERGED',
      to: 'MERGED',
      guard: (ctx) => Boolean(ctx.proofPassed) && Boolean(ctx.independentReviewConfirmed),
      guardReason: 'GEN-INV-02: MERGED requires verified proof and independent review receipt',
    },
    { from: 'READY_TO_MERGE', event: 'BLOCK', to: 'BLOCKED' },
    { from: 'CHECKPOINTED', event: 'RESUME', to: 'IMPLEMENTING' },
    { from: 'BLOCKED', event: 'UNBLOCK', to: 'CHARACTERIZING' },
  ],
});

// ============================================================================
// KG-05: Deterministic Acyclic Packet DAG Decomposition (Kahn Topo Sort)
// ============================================================================

export interface MissionPacketNode {
  readonly packetId: string;
  readonly dependsOn: readonly string[];
}

export interface MissionDecompositionResult {
  readonly valid: boolean;
  readonly orderedPacketIds: string[];
  readonly errors: string[];
}

export function decomposeMissionDag(
  packets: readonly MissionPacketNode[],
): MissionDecompositionResult {
  const errors: string[] = [];
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const pkt of packets) {
    if (!pkt.packetId || !pkt.packetId.trim()) {
      errors.push('packet missing packetId');
      continue;
    }
    if (inDegree.has(pkt.packetId)) {
      errors.push(`duplicate packetId: ${pkt.packetId}`);
      continue;
    }
    inDegree.set(pkt.packetId, 0);
    adj.set(pkt.packetId, []);
  }

  for (const pkt of packets) {
    for (const dep of pkt.dependsOn) {
      if (!inDegree.has(dep)) {
        errors.push(`${pkt.packetId}: unknown dependency ${dep}`);
      } else {
        adj.get(dep)!.push(pkt.packetId);
        inDegree.set(pkt.packetId, (inDegree.get(pkt.packetId) ?? 0) + 1);
      }
    }
  }

  const ready = Array.from(inDegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort();

  const ordered: string[] = [];
  while (ready.length > 0) {
    const cur = ready.shift()!;
    ordered.push(cur);
    for (const next of (adj.get(cur) ?? []).sort()) {
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) {
        ready.push(next);
        ready.sort();
      }
    }
  }

  if (ordered.length !== inDegree.size) {
    errors.push('mission packet DAG contains a dependency cycle');
  }

  return {
    valid: errors.length === 0,
    orderedPacketIds: errors.length === 0 ? ordered : [],
    errors,
  };
}

// ============================================================================
// KG-04: Deterministic-First Cognitive Mechanism Policy & Receipt (LC-D40a)
// ============================================================================

export type GenesisMechanismMode =
  | 'DETERMINISTIC_ONLY'
  | 'DETERMINISTIC_FIRST_LLM_FALLBACK';

export interface GenesisOperationPolicy {
  readonly operationId: string;
  readonly mode: GenesisMechanismMode;
  readonly primaryEngines: readonly string[];
  readonly rationale: string;
}

export const GENESIS_COGNITIVE_OPERATIONS: Readonly<Record<string, GenesisOperationPolicy>> =
  Object.freeze({
    genesis_self_model_discover: {
      operationId: 'genesis_self_model_discover',
      mode: 'DETERMINISTIC_ONLY',
      primaryEngines: ['E07', 'E10'],
      rationale: 'AST/filesystem/registry self-model discovery is strictly deterministic.',
    },
    genesis_blast_radius: {
      operationId: 'genesis_blast_radius',
      mode: 'DETERMINISTIC_ONLY',
      primaryEngines: ['E07'],
      rationale: 'Reverse-dependency blast radius uses deterministic graph traversal.',
    },
    genesis_constitutional_bind: {
      operationId: 'genesis_constitutional_bind',
      mode: 'DETERMINISTIC_ONLY',
      primaryEngines: ['E03', 'E10'],
      rationale: '529-clause constitutional-to-runtime binding is exact policy mapping.',
    },
    genesis_epistemic_reconcile: {
      operationId: 'genesis_epistemic_reconcile',
      mode: 'DETERMINISTIC_ONLY',
      primaryEngines: ['E03', 'E07'],
      rationale: 'Belnap 4-valued epistemic reconciliation is deterministic logic.',
    },
    genesis_verify_gate: {
      operationId: 'genesis_verify_gate',
      mode: 'DETERMINISTIC_ONLY',
      primaryEngines: ['E10'],
      rationale: 'Test, lint, typecheck, and formal Z3 gates never delegate to LLM judgment.',
    },
    genesis_mission_transition: {
      operationId: 'genesis_mission_transition',
      mode: 'DETERMINISTIC_ONLY',
      primaryEngines: ['E01', 'E02'],
      rationale: 'Mission state transitions and fencing token checks are deterministic E01/E02.',
    },
    genesis_root_cause_hypothesis: {
      operationId: 'genesis_root_cause_hypothesis',
      mode: 'DETERMINISTIC_FIRST_LLM_FALLBACK',
      primaryEngines: ['E07', 'E05'],
      rationale: 'Run deterministic blast-radius & rule diagnostics first; escalate to LLM only on unresolved ambiguity.',
    },
    genesis_patch_synthesis: {
      operationId: 'genesis_patch_synthesis',
      mode: 'DETERMINISTIC_FIRST_LLM_FALLBACK',
      primaryEngines: ['E10', 'E01'],
      rationale: 'Apply deterministic code-template or rule repair first; escalate to governed LLM only if deterministic synthesis cannot resolve.',
    },
    genesis_research_extraction: {
      operationId: 'genesis_research_extraction',
      mode: 'DETERMINISTIC_FIRST_LLM_FALLBACK',
      primaryEngines: ['E07', 'E10'],
      rationale: 'Parse structured metadata deterministically first; escalate to LLM only for unstructured literature synthesis.',
    },
  });

export interface GenesisBudgetState {
  readonly escalationsUsed: number;
  readonly maxEscalations: number;
  readonly tokensUsed: number;
  readonly maxTokens: number;
  readonly spendUsdCentsUsed: number;
  readonly maxSpendUsdCents: number;
}

export interface MechanismSelectionReceipt {
  readonly receiptHash: string;
  readonly operationId: string;
  readonly mode: GenesisMechanismMode;
  readonly deterministicAttempted: boolean;
  readonly deterministicResolved: boolean;
  readonly llmEscalated: boolean;
  readonly chosenMechanism: string;
  readonly justification: string | null;
  readonly deniedCode:
    | null
    | 'UNKNOWN_GENESIS_OPERATION'
    | 'DETERMINISTIC_MECHANISM_REQUIRED'
    | 'DETERMINISTIC_PASS_NOT_ATTEMPTED'
    | 'GENESIS_LLM_BUDGET_EXCEEDED'
    | 'INVALID_LLM_JUSTIFICATION';
  readonly recordedAt: string;
}

export function evaluateGenesisMechanismGate(input: {
  readonly operationId: string;
  readonly deterministicAttempted: boolean;
  readonly deterministicResolved: boolean;
  readonly requestLlmEscalation: boolean;
  readonly llmJustification?: string;
  readonly budget?: GenesisBudgetState;
  readonly nowIso?: string;
}): { readonly allowed: boolean; readonly receipt: MechanismSelectionReceipt } {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const policy = GENESIS_COGNITIVE_OPERATIONS[input.operationId];

  const build = (
    allowed: boolean,
    chosenMechanism: string,
    llmEscalated: boolean,
    deniedCode: MechanismSelectionReceipt['deniedCode'],
  ): { readonly allowed: boolean; readonly receipt: MechanismSelectionReceipt } => {
    const core = {
      operationId: input.operationId,
      mode: policy?.mode ?? 'DETERMINISTIC_ONLY',
      deterministicAttempted: input.deterministicAttempted,
      deterministicResolved: input.deterministicResolved,
      llmEscalated,
      chosenMechanism,
      justification: input.llmJustification ?? null,
      deniedCode,
      recordedAt: nowIso,
    };
    return {
      allowed,
      receipt: {
        receiptHash: canonicalJsonFingerprint(core),
        ...core,
      },
    };
  };

  if (!policy) {
    return build(false, 'DENIED', false, 'UNKNOWN_GENESIS_OPERATION');
  }

  // Always prefer deterministic resolution when deterministic pass already succeeded.
  if (input.deterministicAttempted && input.deterministicResolved && !input.requestLlmEscalation) {
    return build(true, policy.primaryEngines.join('+'), false, null);
  }

  if (input.requestLlmEscalation) {
    if (policy.mode === 'DETERMINISTIC_ONLY') {
      return build(false, 'DENIED', false, 'DETERMINISTIC_MECHANISM_REQUIRED');
    }
    if (!input.deterministicAttempted) {
      return build(false, 'DENIED', false, 'DETERMINISTIC_PASS_NOT_ATTEMPTED');
    }
    if (input.deterministicResolved) {
      // Deterministic already resolved it: no LLM call permitted!
      return build(false, 'DENIED', false, 'DETERMINISTIC_MECHANISM_REQUIRED');
    }
    if (input.budget) {
      if (
        input.budget.escalationsUsed >= input.budget.maxEscalations ||
        input.budget.tokensUsed >= input.budget.maxTokens ||
        input.budget.spendUsdCentsUsed >= input.budget.maxSpendUsdCents
      ) {
        return build(false, 'DENIED', false, 'GENESIS_LLM_BUDGET_EXCEEDED');
      }
    }
    try {
      assertMechanismSelection('MECH:M11', input.llmJustification);
    } catch {
      return build(false, 'DENIED', false, 'INVALID_LLM_JUSTIFICATION');
    }
    return build(true, 'MECH:M11_GOVERNED_GATEWAY', true, null);
  }

  if (!input.deterministicAttempted) {
    return build(false, 'DENIED', false, 'DETERMINISTIC_PASS_NOT_ATTEMPTED');
  }

  return build(true, policy.primaryEngines.join('+'), false, null);
}
