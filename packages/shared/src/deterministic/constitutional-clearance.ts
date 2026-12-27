/**
 * Living Constitution Wave 2 — Core Deterministic Governance Engines (Zero-AI, MECH:M01/M02/M04).
 *
 * Enforces in deterministic code:
 *   - RULE-C01-LC-020: Hierarchical Parent->Child Plan Clearance (exact capability@version +
 *     canonical material params hash + call budget; scope creep fails closed).
 *   - RULE-C01-LC-021: Canonical 8-Outcome Control Ladder (`AUTO < DIRECT_HUMAN < QUICK_CONFIRM
 *     < EXPLICIT_DELEGATION < FORMAL_APPROVAL < ADMIN_APPROVAL < STEP_UP_AUTH < BLOCK`) with
 *     monotonic supremum composition (never downgrades control).
 *   - RULE-C01-LC-025: Non-Silent Conflict Ledger (conflicts between authoritative values are
 *     explicitly recorded as OPEN until human resolution; silent reconciliation throws).
 *   - RULE-C01-LC-013 & RULE-C01-LC-014: Organization Loop & Nested KEY Causal Loop State
 *     Machines on Engine E01 (structurally impossible to skip `authorize` or `governance`).
 */
import { canonicalJsonFingerprint } from './saga-outbox';
import { createStateMachine } from './state-machine';

// ============================================================================
// RULE-C01-LC-021: Canonical 8-Outcome Control Ladder
// ============================================================================

export const CONTROL_OUTCOMES = [
  'AUTO',
  'DIRECT_HUMAN',
  'QUICK_CONFIRM',
  'EXPLICIT_DELEGATION',
  'FORMAL_APPROVAL',
  'ADMIN_APPROVAL',
  'STEP_UP_AUTH',
  'BLOCK',
] as const;

export type CanonicalControlOutcome = (typeof CONTROL_OUTCOMES)[number];

export const CONTROL_OUTCOME_RANK: Readonly<Record<CanonicalControlOutcome, number>> = {
  AUTO: 0,
  DIRECT_HUMAN: 1,
  QUICK_CONFIRM: 2,
  EXPLICIT_DELEGATION: 3,
  FORMAL_APPROVAL: 4,
  ADMIN_APPROVAL: 5,
  STEP_UP_AUTH: 6,
  BLOCK: 7,
};

/**
 * Lattice supremum over canonical control outcomes: combining multiple authorities,
 * policies, or risk assessments can ONLY escalate strictness, never downgrade it.
 */
const MAX_COMPOSED_OUTCOMES = 64;

export function composeControlOutcomes(
  ...outcomes: readonly CanonicalControlOutcome[]
): CanonicalControlOutcome {
  if (!Array.isArray(outcomes) || outcomes.length === 0) return 'BLOCK';
  const count = Math.min(outcomes.length, MAX_COMPOSED_OUTCOMES);
  const first = outcomes[0];
  if (!Object.prototype.hasOwnProperty.call(CONTROL_OUTCOME_RANK, first)) {
    return 'BLOCK';
  }
  let strictest: CanonicalControlOutcome = first;
  for (let i = 1; i < count; i++) {
    const candidate: CanonicalControlOutcome = outcomes[i];
    if (!Object.prototype.hasOwnProperty.call(CONTROL_OUTCOME_RANK, candidate)) {
      return 'BLOCK';
    }
    if (CONTROL_OUTCOME_RANK[candidate] > CONTROL_OUTCOME_RANK[strictest]) {
      strictest = candidate;
    }
  }
  return strictest;
}

// ============================================================================
// RULE-C01-LC-020: Hierarchical Parent -> Child Plan Clearance
// ============================================================================

export interface ApprovedPlanStepSpec {
  readonly stepId: string;
  readonly capability: string;
  readonly capabilityVersion: string;
  readonly materialParams: Readonly<Record<string, unknown>>;
  readonly maxCalls?: number;
}

export interface SignedPlanStepEnvelope {
  readonly stepId: string;
  readonly capability: string;
  readonly capabilityVersion: string;
  readonly materialParamsHash: string;
  readonly maxCalls: number;
}

export interface SignedPlanClearanceEnvelope {
  readonly planId: string;
  readonly businessId: string;
  readonly approvedByUserId: string;
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly steps: readonly SignedPlanStepEnvelope[];
  readonly planEnvelopeHash: string;
}

export interface ChildActionClearanceProbe {
  readonly businessId: string;
  readonly capability: string;
  readonly capabilityVersion: string;
  readonly materialParams: Readonly<Record<string, unknown>>;
  readonly priorCallCount?: number;
  readonly nowIso?: string;
}

export type HierarchicalClearanceDenialCode =
  | 'ENVELOPE_TAMPERED'
  | 'ENVELOPE_EXPIRED'
  | 'TENANT_MISMATCH'
  | 'CAPABILITY_NOT_IN_PLAN'
  | 'VERSION_MISMATCH'
  | 'PARAMETER_DRIFT_REQUIRES_APPROVAL'
  | 'CALL_BUDGET_EXCEEDED';

export type HierarchicalClearanceVerdict =
  | { readonly cleared: true; readonly matchedStepId: string; readonly materialParamsHash: string }
  | { readonly cleared: false; readonly code: HierarchicalClearanceDenialCode; readonly reason: string };

function computePlanEnvelopeHash(
  planId: string,
  businessId: string,
  approvedByUserId: string,
  issuedAt: string,
  expiresAt: string,
  steps: readonly SignedPlanStepEnvelope[],
): string {
  return canonicalJsonFingerprint({
    planId,
    businessId,
    approvedByUserId,
    issuedAt,
    expiresAt,
    steps,
  });
}

export function signPlanClearanceEnvelope(input: {
  readonly planId: string;
  readonly businessId: string;
  readonly approvedByUserId: string;
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly steps: readonly ApprovedPlanStepSpec[];
}): SignedPlanClearanceEnvelope {
  if (!input.planId.trim() || !input.businessId.trim() || !input.approvedByUserId.trim()) {
    throw new Error('Plan clearance envelope requires non-empty planId, businessId, and approvedByUserId');
  }
  const signedSteps: SignedPlanStepEnvelope[] = input.steps.map((s) => ({
    stepId: s.stepId,
    capability: s.capability,
    capabilityVersion: s.capabilityVersion,
    materialParamsHash: canonicalJsonFingerprint(s.materialParams),
    maxCalls: Math.max(1, Math.trunc(s.maxCalls ?? 1)),
  }));
  const planEnvelopeHash = computePlanEnvelopeHash(
    input.planId,
    input.businessId,
    input.approvedByUserId,
    input.issuedAt,
    input.expiresAt,
    signedSteps,
  );
  return {
    planId: input.planId,
    businessId: input.businessId,
    approvedByUserId: input.approvedByUserId,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt,
    steps: signedSteps,
    planEnvelopeHash,
  };
}

export function verifyChildActionAgainstPlanEnvelope(
  envelope: SignedPlanClearanceEnvelope,
  child: ChildActionClearanceProbe,
): HierarchicalClearanceVerdict {
  const expectedHash = computePlanEnvelopeHash(
    envelope.planId,
    envelope.businessId,
    envelope.approvedByUserId,
    envelope.issuedAt,
    envelope.expiresAt,
    envelope.steps,
  );
  if (expectedHash !== envelope.planEnvelopeHash) {
    return {
      cleared: false,
      code: 'ENVELOPE_TAMPERED',
      reason: 'Parent plan clearance envelope hash mismatch (tampered after approval)',
    };
  }

  const nowMs = Date.parse(child.nowIso ?? new Date().toISOString());
  const expMs = Date.parse(envelope.expiresAt);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    return {
      cleared: false,
      code: 'ENVELOPE_EXPIRED',
      reason: `Parent plan clearance expired at ${envelope.expiresAt}`,
    };
  }

  if (child.businessId !== envelope.businessId) {
    return {
      cleared: false,
      code: 'TENANT_MISMATCH',
      reason: `Child action tenant (${child.businessId}) does not match parent plan tenant (${envelope.businessId})`,
    };
  }

  const byCapability = envelope.steps.filter((s) => s.capability === child.capability);
  if (byCapability.length === 0) {
    return {
      cleared: false,
      code: 'CAPABILITY_NOT_IN_PLAN',
      reason: `Capability "${child.capability}" was not inside the approved parent plan`,
    };
  }

  const byVersion = byCapability.filter((s) => s.capabilityVersion === child.capabilityVersion);
  if (byVersion.length === 0) {
    return {
      cleared: false,
      code: 'VERSION_MISMATCH',
      reason: `Capability "${child.capability}@${child.capabilityVersion}" differs from approved parent plan version`,
    };
  }

  const childParamsHash = canonicalJsonFingerprint(child.materialParams);
  const matched = byVersion.find((s) => s.materialParamsHash === childParamsHash);
  if (!matched) {
    return {
      cleared: false,
      code: 'PARAMETER_DRIFT_REQUIRES_APPROVAL',
      reason: `Material parameters for "${child.capability}" drifted outside approved parent plan envelope`,
    };
  }

  const priorCalls = child.priorCallCount ?? 0;
  if (priorCalls >= matched.maxCalls) {
    return {
      cleared: false,
      code: 'CALL_BUDGET_EXCEEDED',
      reason: `Step "${matched.stepId}" exhausted approved call budget (${priorCalls}/${matched.maxCalls})`,
    };
  }

  return {
    cleared: true,
    matchedStepId: matched.stepId,
    materialParamsHash: childParamsHash,
  };
}

// ============================================================================
// RULE-C01-LC-025: Non-Silent Conflict Ledger
// ============================================================================

export class SilentConflictReconciliationError extends Error {
  readonly code = 'SILENT_CONFLICT_RECONCILIATION_FORBIDDEN' as const;
  readonly conflictId: string;

  constructor(conflictId: string, subjectKey: string) {
    super(
      `RULE-C01-LC-025: Cannot silently overwrite conflicting authoritative value for "${subjectKey}" (conflictId=${conflictId})`,
    );
    this.name = 'SilentConflictReconciliationError';
    this.conflictId = conflictId;
  }
}

export interface AuthoritativeFact {
  readonly businessId: string;
  readonly subjectKey: string;
  readonly value: unknown;
  readonly valueHash: string;
  readonly sourceId: string;
  readonly recordedAt: string;
}

export interface ConflictRecord {
  readonly conflictId: string;
  readonly businessId: string;
  readonly subjectKey: string;
  readonly existing: AuthoritativeFact;
  readonly incoming: AuthoritativeFact;
  readonly status: 'OPEN' | 'RESOLVED_BY_HUMAN';
  readonly resolvedByUserId?: string;
  readonly resolutionReason?: string;
  readonly winningValueHash?: string;
  readonly resolvedAt?: string;
}

export class ConflictLedger {
  private readonly facts = new Map<string, AuthoritativeFact>();
  private readonly conflicts = new Map<string, ConflictRecord>();

  private keyOf(businessId: string, subjectKey: string): string {
    return `${businessId}::${subjectKey}`;
  }

  /**
   * Records a fact. If an existing fact for `(businessId, subjectKey)` holds a different
   * canonical value, NEVER silently reconciles it: records an OPEN ConflictRecord and
   * returns `{ status: 'CONFLICT_RECORDED', conflict }`.
   */
  recordFact(input: {
    readonly businessId: string;
    readonly subjectKey: string;
    readonly value: unknown;
    readonly sourceId: string;
    readonly recordedAt?: string;
  }):
    | { readonly status: 'ACCEPTED'; readonly fact: AuthoritativeFact }
    | { readonly status: 'UNCHANGED'; readonly fact: AuthoritativeFact }
    | { readonly status: 'CONFLICT_RECORDED'; readonly conflict: ConflictRecord } {
    const key = this.keyOf(input.businessId, input.subjectKey);
    const valueHash = canonicalJsonFingerprint(input.value);
    const incoming: AuthoritativeFact = {
      businessId: input.businessId,
      subjectKey: input.subjectKey,
      value: input.value,
      valueHash,
      sourceId: input.sourceId,
      recordedAt: input.recordedAt ?? new Date().toISOString(),
    };

    const existing = this.facts.get(key);
    if (!existing) {
      this.facts.set(key, incoming);
      return { status: 'ACCEPTED', fact: incoming };
    }
    if (existing.valueHash === valueHash) {
      return { status: 'UNCHANGED', fact: existing };
    }

    const conflictId = `cnf_${canonicalJsonFingerprint({ key, a: existing.valueHash, b: valueHash })}`;
    const conflict: ConflictRecord = {
      conflictId,
      businessId: input.businessId,
      subjectKey: input.subjectKey,
      existing,
      incoming,
      status: 'OPEN',
    };
    this.conflicts.set(conflictId, conflict);
    return { status: 'CONFLICT_RECORDED', conflict };
  }

  /** Fails closed if a caller attempts to force-write over an unresolved conflict. */
  assertNoOpenConflict(businessId: string, subjectKey: string): void {
    for (const c of this.conflicts.values()) {
      if (c.businessId === businessId && c.subjectKey === subjectKey && c.status === 'OPEN') {
        throw new SilentConflictReconciliationError(c.conflictId, subjectKey);
      }
    }
  }

  resolveConflictByHuman(input: {
    readonly conflictId: string;
    readonly resolvedByUserId: string;
    readonly resolutionReason: string;
    readonly choose: 'existing' | 'incoming';
    readonly resolvedAt?: string;
  }): ConflictRecord {
    const conflict = this.conflicts.get(input.conflictId);
    if (!conflict) throw new Error(`Conflict not found: ${input.conflictId}`);
    if (!input.resolvedByUserId.trim() || !input.resolutionReason.trim()) {
      throw new Error('Human conflict resolution requires non-empty resolvedByUserId and resolutionReason');
    }
    const winner = input.choose === 'incoming' ? conflict.incoming : conflict.existing;
    this.facts.set(this.keyOf(conflict.businessId, conflict.subjectKey), winner);
    const resolved: ConflictRecord = {
      ...conflict,
      status: 'RESOLVED_BY_HUMAN',
      resolvedByUserId: input.resolvedByUserId,
      resolutionReason: input.resolutionReason,
      winningValueHash: winner.valueHash,
      resolvedAt: input.resolvedAt ?? new Date().toISOString(),
    };
    this.conflicts.set(input.conflictId, resolved);
    return resolved;
  }

  listOpenConflicts(businessId: string): ConflictRecord[] {
    return [...this.conflicts.values()].filter(
      (c) => c.businessId === businessId && c.status === 'OPEN',
    );
  }
}

// ============================================================================
// RULE-C01-LC-013 & RULE-C01-LC-014: Org Loop & Nested KEY Causal Loop FSMs
// ============================================================================

export type OrgLoopStage =
  | 'OBSERVE'
  | 'UNDERSTAND'
  | 'PRIORITIZE'
  | 'DECIDE'
  | 'AUTHORIZE'
  | 'ACT'
  | 'VERIFY'
  | 'LEARN'
  | 'ADAPT';

export type OrgLoopEvent =
  | 'INTERPRET'
  | 'RANK'
  | 'SELECT_PLAN'
  | 'REQUEST_AUTHORIZATION'
  | 'EXECUTE_AUTHORIZED'
  | 'CHECK_OUTCOME'
  | 'EXTRACT_LESSON'
  | 'UPDATE_POLICY'
  | 'START_NEXT_CYCLE';

export interface OrgLoopContext {
  readonly authorized?: boolean;
  readonly outcomeVerified?: boolean;
}

export const ORG_LOOP_MACHINE = createStateMachine<OrgLoopStage, OrgLoopEvent, OrgLoopContext>({
  name: 'ORG_CAUSAL_LOOP',
  initial: 'OBSERVE',
  states: ['OBSERVE', 'UNDERSTAND', 'PRIORITIZE', 'DECIDE', 'AUTHORIZE', 'ACT', 'VERIFY', 'LEARN', 'ADAPT'],
  terminalStates: [],
  transitions: [
    { from: 'OBSERVE', event: 'INTERPRET', to: 'UNDERSTAND' },
    { from: 'UNDERSTAND', event: 'RANK', to: 'PRIORITIZE' },
    { from: 'PRIORITIZE', event: 'SELECT_PLAN', to: 'DECIDE' },
    { from: 'DECIDE', event: 'REQUEST_AUTHORIZATION', to: 'AUTHORIZE' },
    {
      from: 'AUTHORIZE',
      event: 'EXECUTE_AUTHORIZED',
      to: 'ACT',
      guard: (ctx) => ctx.authorized === true,
      guardReason: 'RULE-C01-LC-013: Action requires explicit AUTHORIZE clearance',
    },
    { from: 'ACT', event: 'CHECK_OUTCOME', to: 'VERIFY' },
    {
      from: 'VERIFY',
      event: 'EXTRACT_LESSON',
      to: 'LEARN',
      guard: (ctx) => ctx.outcomeVerified === true,
      guardReason: 'RULE-C01-LC-013: Learning requires verified outcome evidence',
    },
    { from: 'LEARN', event: 'UPDATE_POLICY', to: 'ADAPT' },
    { from: 'ADAPT', event: 'START_NEXT_CYCLE', to: 'OBSERVE' },
  ],
});

export type KeyNestedLoopStage =
  | 'PERCEPTION'
  | 'CONTEXT'
  | 'REASONING'
  | 'GOVERNANCE'
  | 'ACTION'
  | 'OBSERVATION'
  | 'EVIDENCE'
  | 'MEMORY_LEARNING';

export type KeyNestedLoopEvent =
  | 'ASSEMBLE_CONTEXT'
  | 'REASON'
  | 'EVALUATE_GOVERNANCE'
  | 'ADMIT_ACTION'
  | 'OBSERVE_EFFECT'
  | 'RECORD_EVIDENCE'
  | 'CONSOLIDATE_MEMORY'
  | 'NEXT_TURN';

export interface KeyNestedLoopContext {
  readonly governanceCleared?: boolean;
  readonly evidenceRecorded?: boolean;
}

export const KEY_NESTED_LOOP_MACHINE = createStateMachine<
  KeyNestedLoopStage,
  KeyNestedLoopEvent,
  KeyNestedLoopContext
>({
  name: 'KEY_NESTED_CAUSAL_LOOP',
  initial: 'PERCEPTION',
  states: [
    'PERCEPTION',
    'CONTEXT',
    'REASONING',
    'GOVERNANCE',
    'ACTION',
    'OBSERVATION',
    'EVIDENCE',
    'MEMORY_LEARNING',
  ],
  terminalStates: [],
  transitions: [
    { from: 'PERCEPTION', event: 'ASSEMBLE_CONTEXT', to: 'CONTEXT' },
    { from: 'CONTEXT', event: 'REASON', to: 'REASONING' },
    { from: 'REASONING', event: 'EVALUATE_GOVERNANCE', to: 'GOVERNANCE' },
    {
      from: 'GOVERNANCE',
      event: 'ADMIT_ACTION',
      to: 'ACTION',
      guard: (ctx) => ctx.governanceCleared === true,
      guardReason: 'RULE-C01-LC-014: KEY action requires GOVERNANCE clearance (cannot skip governance)',
    },
    { from: 'ACTION', event: 'OBSERVE_EFFECT', to: 'OBSERVATION' },
    { from: 'OBSERVATION', event: 'RECORD_EVIDENCE', to: 'EVIDENCE' },
    {
      from: 'EVIDENCE',
      event: 'CONSOLIDATE_MEMORY',
      to: 'MEMORY_LEARNING',
      guard: (ctx) => ctx.evidenceRecorded === true,
      guardReason: 'RULE-C01-LC-014: Memory learning requires recorded observation evidence',
    },
    { from: 'MEMORY_LEARNING', event: 'NEXT_TURN', to: 'PERCEPTION' },
  ],
});

// ============================================================================
// RULE-C01-LC-019: 6-Field Principal Lineage (Never Collapsed to One Actor)
// ============================================================================

export interface PrincipalLineage {
  readonly requestedBy: string;
  readonly proposedBy: string;
  readonly approvedBy: string | null;
  readonly executedBy: string;
  readonly executedFor: string;
  readonly delegatedBy: string | null;
}

export class PrincipalLineageError extends Error {
  readonly code = 'INVALID_PRINCIPAL_LINEAGE' as const;

  constructor(message: string) {
    super(`RULE-C01-LC-019: ${message}`);
    this.name = 'PrincipalLineageError';
  }
}

export function assertValidPrincipalLineage(
  lineage: Partial<PrincipalLineage> | null | undefined,
  opts?: { readonly requiresApproval?: boolean; readonly requiresDelegation?: boolean },
): PrincipalLineage {
  if (!lineage || typeof lineage !== 'object') {
    throw new PrincipalLineageError('PrincipalLineage record is required (6 distinct actor fields)');
  }
  const requiredNonEmpty: Array<keyof Pick<PrincipalLineage, 'requestedBy' | 'proposedBy' | 'executedBy' | 'executedFor'>> = [
    'requestedBy',
    'proposedBy',
    'executedBy',
    'executedFor',
  ];
  for (const field of requiredNonEmpty) {
    const val = lineage[field];
    if (typeof val !== 'string' || !val.trim()) {
      throw new PrincipalLineageError(`Missing non-empty "${field}" actor in PrincipalLineage`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(lineage, 'approvedBy')) {
    throw new PrincipalLineageError('Explicit "approvedBy" field (string | null) is required');
  }
  if (!Object.prototype.hasOwnProperty.call(lineage, 'delegatedBy')) {
    throw new PrincipalLineageError('Explicit "delegatedBy" field (string | null) is required');
  }
  if (opts?.requiresApproval && (!lineage.approvedBy || !lineage.approvedBy.trim())) {
    throw new PrincipalLineageError('Approval-gated action requires non-empty "approvedBy" principal');
  }
  if (opts?.requiresDelegation && (!lineage.delegatedBy || !lineage.delegatedBy.trim())) {
    throw new PrincipalLineageError('Delegated action requires non-empty "delegatedBy" principal');
  }
  return {
    requestedBy: lineage.requestedBy!.trim(),
    proposedBy: lineage.proposedBy!.trim(),
    approvedBy: lineage.approvedBy ? lineage.approvedBy.trim() : null,
    executedBy: lineage.executedBy!.trim(),
    executedFor: lineage.executedFor!.trim(),
    delegatedBy: lineage.delegatedBy ? lineage.delegatedBy.trim() : null,
  };
}

// ============================================================================
// RULE-C01-LC-016: The Action Law — Strict Ordered 7-Gate Execution Pipeline
// ============================================================================

export const ACTION_LAW_GATES = [
  'tenant_binding',
  'capability_contract',
  'principal_authority',
  'key_autonomy',
  'ethics_gate',
  'control_clearance',
  'atomic_claim',
] as const;

export type ActionLawGate = (typeof ACTION_LAW_GATES)[number];

export interface ActionLawGateChecks {
  readonly tenant_binding: boolean;
  readonly capability_contract: boolean;
  readonly principal_authority: boolean;
  readonly key_autonomy: boolean;
  readonly ethics_gate: boolean;
  readonly control_clearance: boolean;
  readonly atomic_claim: boolean;
}

export type ActionLawVerdict =
  | { readonly admitted: true; readonly passedGates: readonly ActionLawGate[] }
  | { readonly admitted: false; readonly failedGate: ActionLawGate; readonly passedGates: readonly ActionLawGate[]; readonly reason: string };

/**
 * RULE-C01-LC-016: Evaluates all 7 Action Law gates in strict canonical order,
 * failing closed on the very first unmet gate.
 */
export function evaluateActionLawPipeline(checks: ActionLawGateChecks): ActionLawVerdict {
  const passed: ActionLawGate[] = [];
  for (const gate of ACTION_LAW_GATES) {
    if (checks[gate] !== true) {
      return {
        admitted: false,
        failedGate: gate,
        passedGates: passed,
        reason: `RULE-C01-LC-016: Action Law refused at gate "${gate}" after ${passed.length}/${ACTION_LAW_GATES.length} gates`,
      };
    }
    passed.push(gate);
  }
  return { admitted: true, passedGates: passed };
}

// ============================================================================
// RULE-C01-LC-011: Intelligence Before Autonomy — Evidenced Tier Expansion
// ============================================================================

export class AutonomyExpansionDeniedError extends Error {
  readonly code = 'AUTONOMY_EXPANSION_UNVERIFIED' as const;

  constructor(reason: string) {
    super(`RULE-C01-LC-011: ${reason}`);
    this.name = 'AutonomyExpansionDeniedError';
  }
}

export interface AutonomyExpansionEvidence {
  readonly currentTier: number;
  readonly requestedTier: number;
  readonly independentVerifiedRuns: number;
  readonly evalPassRate: number;
  readonly criticalFailureCount: number;
  readonly approvedByHumanUserId: string | null;
  readonly minVerifiedRuns?: number;
  readonly minEvalPassRate?: number;
}

export function assertAutonomyExpansionEvidenced(input: AutonomyExpansionEvidence): void {
  // Maintaining or reducing autonomy is always safe and allowed.
  if (input.requestedTier <= input.currentTier) return;

  const minRuns = input.minVerifiedRuns ?? 20;
  const minPass = input.minEvalPassRate ?? 0.95;

  if (!input.approvedByHumanUserId || !input.approvedByHumanUserId.trim()) {
    throw new AutonomyExpansionDeniedError('Autonomy tier expansion requires explicit human approval');
  }
  if (input.criticalFailureCount > 0) {
    throw new AutonomyExpansionDeniedError(
      `Cannot expand autonomy with ${input.criticalFailureCount} critical failure(s) in verification history`,
    );
  }
  if (input.independentVerifiedRuns < minRuns) {
    throw new AutonomyExpansionDeniedError(
      `Insufficient independent verified runs (${input.independentVerifiedRuns} < ${minRuns})`,
    );
  }
  if (!Number.isFinite(input.evalPassRate) || input.evalPassRate < minPass) {
    throw new AutonomyExpansionDeniedError(
      `Verification pass rate ${input.evalPassRate} is below required floor ${minPass}`,
    );
  }
}
