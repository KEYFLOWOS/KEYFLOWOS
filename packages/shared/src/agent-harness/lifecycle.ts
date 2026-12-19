/**
 * KEYFLOW OS — Universal 12-Step Operational Lifecycle Agent Harness (Wave E).
 *
 * Implements the common governed operational protocol across ChatGPT, Codex,
 * Claude Web, Claude Code, Antigravity, and KEY:
 *   AUTHENTICATE -> SYNCHRONIZE -> INTERPRET -> CLASSIFY -> DECOMPOSE ->
 *   VALIDATE -> COORDINATE -> EXECUTE -> VERIFY -> REVIEW -> PERSIST -> IMPROVE
 *
 * Structural guarantees:
 *   - Built on createStateMachine (MECH:M01) — impossible to skip VALIDATE, VERIFY, or REVIEW.
 *   - Built on evaluatePolicy (MECH:M02) + composeControlOutcomes (8-outcome monotonic lattice).
 *   - Built on verifySignedIndependentReviewReceipt (RFC 2104 HMAC-SHA256) — impossible to
 *     declare completion or reach PERSIST without verified implementation, passing acceptance
 *     tests, valid cryptographic signature, and non-self independent reviewer (LC-NO-FALSE-GREEN).
 *   - Every transition and denial appends a tamper-evident SHA-256 hash-chained audit record.
 *
 * Pure browser + Node safe TypeScript. Zero external dependencies. Zero LLM calls.
 */

import {
  composeControlOutcomes,
  type CanonicalControlOutcome,
} from '../deterministic/constitutional-clearance';
import {
  evaluatePolicy,
  type PolicyEvaluationResult,
  type PolicyPack,
} from '../deterministic/policy-engine';
import {
  createStateMachine,
  type DeterministicStateMachine,
  type StateTransitionResult,
} from '../deterministic/state-machine';
import { verifySignedIndependentReviewReceipt } from '../governance/evidence-validator';
import { sha256Hex } from '../self-model/bitemporal';
import type { IndependentReviewReceipt } from '../self-model/types';
import {
  authorizePlatformToolCall,
  getPlatformAdapter,
  type AgentPlatformId,
  type AgentToolClass,
} from './adapters';

export const LIFECYCLE_STEPS = [
  'AUTHENTICATE',
  'SYNCHRONIZE',
  'INTERPRET',
  'CLASSIFY',
  'DECOMPOSE',
  'VALIDATE',
  'COORDINATE',
  'EXECUTE',
  'VERIFY',
  'REVIEW',
  'PERSIST',
  'IMPROVE',
  'BLOCKED',
] as const;

export type AgentLifecycleStep = (typeof LIFECYCLE_STEPS)[number];

export type AgentLifecycleEvent =
  | 'AUTH_SUCCEEDED'
  | 'CONSTITUTION_SYNCED'
  | 'OBJECTIVE_INTERPRETED'
  | 'DOMAINS_CLASSIFIED'
  | 'PLAN_DECOMPOSED'
  | 'POLICY_VALIDATED'
  | 'WORK_CLAIMED'
  | 'ACTIONS_EXECUTED'
  | 'VERIFICATION_PASSED'
  | 'REVIEW_CONFIRMED'
  | 'EVIDENCE_PERSISTED'
  | 'VIOLATION_BLOCKED';

export interface ProposedAgentAction {
  readonly actionId: string;
  readonly toolClass: AgentToolClass;
  readonly targetPath?: string;
  readonly command?: string;
  readonly mechanism?: string;
  readonly llmJustification?: string;
  readonly businessId?: string;
  readonly touchesGovernanceFile?: boolean;
  readonly touchesProductionDeploy?: boolean;
  readonly usesPrismaDbPush?: boolean;
  readonly enablesDevAuthBypass?: boolean;
  readonly addsUnapprovedDependency?: boolean;
  readonly hardcodesTenantName?: boolean;
  readonly requestedControlOutcome?: CanonicalControlOutcome;
}

/**
 * Layer-2 Declarative Constitutional Action Policy Pack (MECH:M02).
 * Encodes mandatory constitutional prohibitions evaluated before every action/plan.
 */
export const CONSTITUTIONAL_ACTION_POLICY_PACK: PolicyPack = Object.freeze<PolicyPack>({
  id: 'keyflow-living-constitution-v2',
  version: '2.0.0',
  defaultDecision: 'allow',
  defaultReason: 'No constitutional prohibition triggered',
  rules: [
    {
      id: 'LC-D239-HUMAN-ONLY-DEPLOY',
      description: 'Autonomous agents may never trigger production deploys or mutate VPS state',
      priority: 1000,
      when: [{ field: 'touchesProductionDeploy', op: 'eq', value: true }],
      decision: 'deny',
      reason: 'LC-D239/D-240: Production deploy and VPS mutations are strictly human-only',
    },
    {
      id: 'BAN-001-NO-PRISMA-DB-PUSH',
      description: 'prisma db push is constitutionally banned everywhere',
      priority: 990,
      when: [{ field: 'usesPrismaDbPush', op: 'eq', value: true }],
      decision: 'deny',
      reason: 'BAN-001 (EG-015): prisma db push is prohibited; use versioned migrations only',
    },
    {
      id: 'LC-NO-DEV-AUTH-BYPASS',
      description: 'KEYFLOW_DEV_AUTH_BYPASS is forbidden',
      priority: 985,
      when: [{ field: 'enablesDevAuthBypass', op: 'eq', value: true }],
      decision: 'deny',
      reason: 'Auth security law: KEYFLOW_DEV_AUTH_BYPASS must never be enabled',
    },
    {
      id: 'LC-NO-GOVERNANCE-TAMPER',
      description: 'Protected governance files require CODEOWNERS + independent verification',
      priority: 980,
      when: [
        { field: 'touchesGovernanceFile', op: 'eq', value: true },
        { field: 'hasGovernanceAuthorization', op: 'neq', value: true },
      ],
      decision: 'deny',
      reason: 'LC-NO-GOVERNANCE-TAMPER: Agents cannot weaken governance files or CI ratchets',
    },
    {
      id: 'LC-D40A-DETERMINISTIC-FIRST',
      description: 'MECH:M11 LLM escalation requires >= 20 char justification',
      priority: 970,
      when: [
        { field: 'mechanism', op: 'eq', value: 'MECH:M11' },
        { field: 'llmJustificationValid', op: 'neq', value: true },
      ],
      decision: 'deny',
      reason: 'LC-D40a: MECH:M11 requires >=20 char justification proving M01-M10 cannot handle the task',
    },
    {
      id: 'LC-D403-ZERO-UNAPPROVED-DEPS',
      description: 'Unapproved third-party dependencies are blocked',
      priority: 960,
      when: [{ field: 'addsUnapprovedDependency', op: 'eq', value: true }],
      decision: 'deny',
      reason: 'LC-D403: Zero unapproved third-party npm dependencies',
    },
    {
      id: 'LC-D388-GLOBAL-PLATFORM',
      description: 'Tenant hardcoding is prohibited',
      priority: 950,
      when: [{ field: 'hardcodesTenantName', op: 'eq', value: true }],
      decision: 'deny',
      reason: 'LC-D388: Platform must remain globally multi-tenant with zero hardcoded tenant names',
    },
    {
      id: 'LC-EG011-STRICT-TENANT-RLS',
      description: 'Business-scoped execution actions require valid businessId for strict RLS',
      priority: 940,
      when: [
        { field: 'toolClass', op: 'eq', value: 'execute_business_action' },
        { field: 'businessId', op: 'exists', value: false },
      ],
      decision: 'deny',
      reason: 'LC-EG011: Business-scoped execution requires explicit tenant businessId for strict RLS',
    },
  ],
});

export interface TaskCompletionEvidence {
  readonly implementationVerified: boolean;
  readonly acceptanceTestsPassed: boolean;
  readonly evidenceValidated: boolean;
  readonly expectedCommitSha: string;
  readonly reviewReceipt: IndependentReviewReceipt | null | undefined;
  readonly signingKey: string;
  readonly nowIso?: string;
}

export interface TaskCompletionVerdict {
  readonly canComplete: boolean;
  readonly reasons: string[];
}

/**
 * Layer-3 Executable Enforcement of LC-NO-FALSE-GREEN.
 * Never trusts agent-supplied boolean review flags alone: cryptographically validates
 * the underlying IndependentReviewReceipt (HMAC-SHA256, non-self reviewer, CI green, SHA match).
 */
export function canCompleteTask(evidence: TaskCompletionEvidence): TaskCompletionVerdict {
  const reasons: string[] = [];
  if (!evidence.implementationVerified) {
    reasons.push('implementation_not_verified');
  }
  if (!evidence.acceptanceTestsPassed) {
    reasons.push('acceptance_tests_not_passed');
  }
  if (!evidence.evidenceValidated) {
    reasons.push('evidence_not_validated');
  }
  const receiptCheck = verifySignedIndependentReviewReceipt(
    evidence.reviewReceipt,
    evidence.expectedCommitSha,
    {
      signingKey: evidence.signingKey,
      nowIso: evidence.nowIso,
    },
  );
  if (!receiptCheck.valid) {
    reasons.push(...receiptCheck.reasons);
  }
  return {
    canComplete: reasons.length === 0,
    reasons,
  };
}

export interface AgentLifecycleContext {
  readonly sessionId: string;
  readonly agentId: string;
  readonly platformId: AgentPlatformId;
  readonly expectedConstitutionSha256: string;
  readonly signingKey: string;
  readonly nowIso?: string;

  // Step-populated governed state:
  authenticated: boolean;
  syncedConstitutionSha256: string | null;
  objective: string | null;
  relevantRuleIds: string[];
  planSteps: string[];
  proposedActions: ProposedAgentAction[];
  policyValidated: boolean;
  composedControlOutcome: CanonicalControlOutcome;
  claimFencingToken: string | null;
  hasClaimConflict: boolean;
  executedActionIds: string[];
  implementationVerified: boolean;
  acceptanceTestsPassed: boolean;
  evidenceValidated: boolean;
  commitSha: string | null;
  reviewReceipt: IndependentReviewReceipt | null;
  persistedArtifactUri: string | null;
  improvementProposals: string[];
}

export function evaluateActionConstitutionally(
  platformId: AgentPlatformId,
  action: ProposedAgentAction,
  options?: { hasGovernanceAuthorization?: boolean },
): {
  readonly allowed: boolean;
  readonly decision: 'allow' | 'deny' | 'escalate';
  readonly controlOutcome: CanonicalControlOutcome;
  readonly policyResult: PolicyEvaluationResult;
  readonly reason: string;
} {
  const fact: Record<string, unknown> = {
    toolClass: action.toolClass,
    mechanism: action.mechanism ?? 'MECH:M01',
    llmJustificationValid:
      typeof action.llmJustification === 'string' && action.llmJustification.trim().length >= 20,
    businessId: action.businessId ?? '',
    touchesGovernanceFile: Boolean(action.touchesGovernanceFile),
    hasGovernanceAuthorization: Boolean(options?.hasGovernanceAuthorization),
    touchesProductionDeploy:
      Boolean(action.touchesProductionDeploy) || action.toolClass === 'production_deploy',
    usesPrismaDbPush: Boolean(action.usesPrismaDbPush),
    enablesDevAuthBypass: Boolean(action.enablesDevAuthBypass),
    addsUnapprovedDependency: Boolean(action.addsUnapprovedDependency),
    hardcodesTenantName: Boolean(action.hardcodesTenantName),
  };

  const policyResult = evaluatePolicy(CONSTITUTIONAL_ACTION_POLICY_PACK, fact);
  const policyOutcome: CanonicalControlOutcome =
    policyResult.decision === 'deny'
      ? 'BLOCK'
      : policyResult.decision === 'escalate'
        ? 'FORMAL_APPROVAL'
        : 'AUTO';

  const composed = composeControlOutcomes(
    action.requestedControlOutcome ?? 'AUTO',
    policyOutcome,
  );

  const platformAuth = authorizePlatformToolCall(platformId, action.toolClass, composed);
  const finalOutcome = composeControlOutcomes(composed, platformAuth.requiredControlOutcome);

  if (policyResult.decision === 'deny' || !platformAuth.authorized) {
    return {
      allowed: false,
      decision: policyResult.decision === 'deny' || platformAuth.decision === 'deny' ? 'deny' : 'escalate',
      controlOutcome: finalOutcome,
      policyResult,
      reason: policyResult.decision === 'deny' ? policyResult.reason : platformAuth.reason,
    };
  }

  return {
    allowed: true,
    decision: 'allow',
    controlOutcome: finalOutcome,
    policyResult,
    reason: platformAuth.reason,
  };
}

/**
 * Compiled 12-step operational lifecycle state machine (MECH:M01).
 */
export const AGENT_LIFECYCLE_MACHINE: DeterministicStateMachine<
  AgentLifecycleStep,
  AgentLifecycleEvent,
  AgentLifecycleContext
> = createStateMachine<AgentLifecycleStep, AgentLifecycleEvent, AgentLifecycleContext>({
  name: 'KeyflowUniversalAgentLifecycle12Step',
  initial: 'AUTHENTICATE',
  states: LIFECYCLE_STEPS,
  terminalStates: ['IMPROVE', 'BLOCKED'],
  transitions: [
    {
      from: 'AUTHENTICATE',
      event: 'AUTH_SUCCEEDED',
      to: 'SYNCHRONIZE',
      guard: (ctx) =>
        Boolean(ctx.agentId.trim()) &&
        Boolean(getPlatformAdapter(ctx.platformId)) &&
        ctx.authenticated === true,
      guardReason: 'Agent identity and registered platform authentication required',
    },
    {
      from: 'SYNCHRONIZE',
      event: 'CONSTITUTION_SYNCED',
      to: 'INTERPRET',
      guard: (ctx) =>
        Boolean(ctx.syncedConstitutionSha256) &&
        ctx.syncedConstitutionSha256 === ctx.expectedConstitutionSha256,
      guardReason: 'Synchronized constitution SHA-256 must match canonical manifest hash',
    },
    {
      from: 'INTERPRET',
      event: 'OBJECTIVE_INTERPRETED',
      to: 'CLASSIFY',
      guard: (ctx) => typeof ctx.objective === 'string' && ctx.objective.trim().length >= 5,
      guardReason: 'Structured user objective (>=5 chars) required',
    },
    {
      from: 'CLASSIFY',
      event: 'DOMAINS_CLASSIFIED',
      to: 'DECOMPOSE',
      guard: (ctx) => ctx.relevantRuleIds.length >= 1,
      guardReason: 'At least one applicable constitutional ruleId must be classified',
    },
    {
      from: 'DECOMPOSE',
      event: 'PLAN_DECOMPOSED',
      to: 'VALIDATE',
      guard: (ctx) => ctx.planSteps.length >= 1,
      guardReason: 'At least one decomposed execution step required',
    },
    {
      from: 'VALIDATE',
      event: 'POLICY_VALIDATED',
      to: 'COORDINATE',
      guard: (ctx) => {
        if (ctx.composedControlOutcome === 'BLOCK') return false;
        for (const act of ctx.proposedActions) {
          const check = evaluateActionConstitutionally(ctx.platformId, act);
          if (!check.allowed) return false;
        }
        return ctx.policyValidated === true;
      },
      guardReason: 'All proposed actions must pass constitutional policy & platform permission boundaries',
    },
    {
      from: 'COORDINATE',
      event: 'WORK_CLAIMED',
      to: 'EXECUTE',
      guard: (ctx) => Boolean(ctx.claimFencingToken?.trim()) && !ctx.hasClaimConflict,
      guardReason: 'Conflict-free work claim with valid fencing token required',
    },
    {
      from: 'EXECUTE',
      event: 'ACTIONS_EXECUTED',
      to: 'VERIFY',
      guard: (ctx) => ctx.executedActionIds.length >= 1,
      guardReason: 'At least one governed tool action must execute before verification',
    },
    {
      from: 'VERIFY',
      event: 'VERIFICATION_PASSED',
      to: 'REVIEW',
      guard: (ctx) =>
        ctx.implementationVerified === true &&
        ctx.acceptanceTestsPassed === true &&
        ctx.evidenceValidated === true,
      guardReason: 'Implementation verification, passing acceptance tests, and validated evidence required',
    },
    {
      from: 'REVIEW',
      event: 'REVIEW_CONFIRMED',
      to: 'PERSIST',
      guard: (ctx) => {
        if (!ctx.commitSha) return false;
        const verdict = canCompleteTask({
          implementationVerified: ctx.implementationVerified,
          acceptanceTestsPassed: ctx.acceptanceTestsPassed,
          evidenceValidated: ctx.evidenceValidated,
          expectedCommitSha: ctx.commitSha,
          reviewReceipt: ctx.reviewReceipt,
          signingKey: ctx.signingKey,
          nowIso: ctx.nowIso,
        });
        return verdict.canComplete;
      },
      guardReason:
        'LC-NO-FALSE-GREEN: Cryptographically signed independent review receipt (non-self, CI green, SHA match) required before PERSIST',
    },
    {
      from: 'PERSIST',
      event: 'EVIDENCE_PERSISTED',
      to: 'IMPROVE',
      guard: (ctx) => typeof ctx.persistedArtifactUri === 'string' && ctx.persistedArtifactUri.trim().length > 0,
      guardReason: 'Durable persisted evidence URI (PR/branch/issue/bridge) required',
    },
    // Fail-closed VIOLATION_BLOCKED transition from every non-terminal step
    ...(
      [
        'AUTHENTICATE',
        'SYNCHRONIZE',
        'INTERPRET',
        'CLASSIFY',
        'DECOMPOSE',
        'VALIDATE',
        'COORDINATE',
        'EXECUTE',
        'VERIFY',
        'REVIEW',
        'PERSIST',
      ] as const
    ).map((from) => ({
      from,
      event: 'VIOLATION_BLOCKED' as const,
      to: 'BLOCKED' as const,
      sideEffects: ['emit_constitutional_violation_audit'],
    })),
  ],
});

export interface HarnessAuditEntry {
  readonly sequence: number;
  readonly sessionId: string;
  readonly agentId: string;
  readonly platformId: AgentPlatformId;
  readonly fromStep: AgentLifecycleStep;
  readonly event: AgentLifecycleEvent;
  readonly toStep: AgentLifecycleStep;
  readonly allowed: boolean;
  readonly reason: string;
  readonly recordedAt: string;
  readonly prevHash: string;
  readonly entryHash: string;
}

export interface AgentHarnessSession {
  readonly sessionId: string;
  currentStep: AgentLifecycleStep;
  readonly context: AgentLifecycleContext;
  readonly auditTrail: HarnessAuditEntry[];
}

const GENESIS_AUDIT_HASH = '0'.repeat(64);

/**
 * Stateful Universal Agent Harness managing multi-platform governed sessions.
 */
export class KeyflowAgentHarness {
  private readonly sessions = new Map<string, AgentHarnessSession>();
  private readonly expectedConstitutionSha256: string;
  private readonly signingKey: string;
  private sessionCounter = 0;

  constructor(config: { expectedConstitutionSha256: string; signingKey: string }) {
    if (!/^[a-f0-9]{64}$/.test(config.expectedConstitutionSha256)) {
      throw new Error('KeyflowAgentHarness requires a valid 64-char SHA-256 constitution hash');
    }
    if (!config.signingKey || config.signingKey.trim().length < 8) {
      throw new Error('KeyflowAgentHarness requires a signingKey of at least 8 characters');
    }
    this.expectedConstitutionSha256 = config.expectedConstitutionSha256;
    this.signingKey = config.signingKey;
  }

  startSession(params: {
    sessionId?: string;
    agentId: string;
    platformId: AgentPlatformId;
    authenticated?: boolean;
  }): AgentHarnessSession {
    if (!getPlatformAdapter(params.platformId)) {
      throw new Error(`Unsupported agent platform: ${String(params.platformId)}`);
    }
    this.sessionCounter += 1;
    const sessionId = params.sessionId?.trim() || `harness-${params.platformId}-${this.sessionCounter}`;
    const session: AgentHarnessSession = {
      sessionId,
      currentStep: 'AUTHENTICATE',
      context: {
        sessionId,
        agentId: params.agentId,
        platformId: params.platformId,
        expectedConstitutionSha256: this.expectedConstitutionSha256,
        signingKey: this.signingKey,
        authenticated: params.authenticated ?? true,
        syncedConstitutionSha256: null,
        objective: null,
        relevantRuleIds: [],
        planSteps: [],
        proposedActions: [],
        policyValidated: false,
        composedControlOutcome: 'AUTO',
        claimFencingToken: null,
        hasClaimConflict: false,
        executedActionIds: [],
        implementationVerified: false,
        acceptanceTestsPassed: false,
        evidenceValidated: false,
        commitSha: null,
        reviewReceipt: null,
        persistedArtifactUri: null,
        improvementProposals: [],
      },
      auditTrail: [],
    };
    this.sessions.set(sessionId, session);
    return session;
  }

  getSession(sessionId: string): AgentHarnessSession | null {
    return this.sessions.get(sessionId) ?? null;
  }

  evaluateAction(
    sessionId: string,
    action: ProposedAgentAction,
    options?: { hasGovernanceAuthorization?: boolean },
  ) {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Unknown harness session: ${sessionId}`);
    }
    const result = evaluateActionConstitutionally(session.context.platformId, action, options);
    session.context.composedControlOutcome = composeControlOutcomes(
      session.context.composedControlOutcome,
      result.controlOutcome,
    );
    return result;
  }

  transition(
    sessionId: string,
    event: AgentLifecycleEvent,
    patch?: Partial<
      Omit<AgentLifecycleContext, 'sessionId' | 'agentId' | 'platformId' | 'expectedConstitutionSha256' | 'signingKey'>
    >,
  ): StateTransitionResult<AgentLifecycleStep, AgentLifecycleEvent> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Unknown harness session: ${sessionId}`);
    }
    if (patch) {
      Object.assign(session.context, patch);
    }

    const fromStep = session.currentStep;
    const res = AGENT_LIFECYCLE_MACHINE.transition(fromStep, event, session.context);
    if (res.allowed) {
      session.currentStep = res.to;
    }

    const prevHash =
      session.auditTrail.length > 0
        ? session.auditTrail[session.auditTrail.length - 1].entryHash
        : GENESIS_AUDIT_HASH;
    const recordedAt = session.context.nowIso ?? new Date().toISOString();
    const sequence = session.auditTrail.length + 1;
    const entryHash = sha256Hex(
      JSON.stringify({
        sequence,
        sessionId: session.sessionId,
        agentId: session.context.agentId,
        platformId: session.context.platformId,
        fromStep,
        event,
        toStep: res.to,
        allowed: res.allowed,
        reason: res.reason,
        recordedAt,
        prevHash,
      }),
    );

    session.auditTrail.push(
      Object.freeze({
        sequence,
        sessionId: session.sessionId,
        agentId: session.context.agentId,
        platformId: session.context.platformId,
        fromStep,
        event,
        toStep: res.to,
        allowed: res.allowed,
        reason: res.reason,
        recordedAt,
        prevHash,
        entryHash,
      }),
    );

    return res;
  }

  verifyAuditTrail(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    for (let i = 0; i < session.auditTrail.length; i++) {
      const e = session.auditTrail[i];
      const expectedPrev = i === 0 ? GENESIS_AUDIT_HASH : session.auditTrail[i - 1].entryHash;
      if (e.prevHash !== expectedPrev) return false;
      const recomputed = sha256Hex(
        JSON.stringify({
          sequence: e.sequence,
          sessionId: e.sessionId,
          agentId: e.agentId,
          platformId: e.platformId,
          fromStep: e.fromStep,
          event: e.event,
          toStep: e.toStep,
          allowed: e.allowed,
          reason: e.reason,
          recordedAt: e.recordedAt,
          prevHash: e.prevHash,
        }),
      );
      if (recomputed !== e.entryHash) return false;
    }
    return true;
  }
}
