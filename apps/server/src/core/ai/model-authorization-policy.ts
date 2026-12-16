/**
 * U05-R1 / LC-D40a — Unified Fail-Closed Model Authorization Policy Engine.
 *
 * Single unavoidable policy decision point governing ALL model invocations across
 * KEYFLOW OS and KEY:
 *   - Gateway entry points: complete(), streamComplete(), completeMetered()
 *   - Tracked usage entry points: callAi(), trackAndComplete(), trackAndStream()
 *   - Specialized modality doors: vision, embeddings, speech TTS/STT, ElevenLabs,
 *     OpenAI Realtime WebSocket bridge, LiveKit voice-agent dispatch, and
 *     diagnostics provider probes.
 *
 * Every authorized dispatch receives a private-Symbol-sealed, frozen
 * `ModelAuthorizationGrant` bound to (businessId, actorId, actorAuthority,
 * operationId, modality, inputDigest, budgetDecision). Transport/provider dispatch
 * functions verify this grant before EVERY attempt (including retries and fallbacks),
 * and constitutional denials are never caught for retry or provider fallback.
 */
import { createHash, randomUUID } from 'node:crypto';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { assertMechanismSelection } from '@keyflow/shared';
import {
  allModelEgressDisabled,
  embeddingsModelsDisabled,
  keyDisabled,
  llmDisabled,
  speechModelsDisabled,
  visionModelsDisabled,
} from '../config/env';
import {
  type ActorAuthorityLevel,
  type AuthorizationEntryPoint,
  type CanonicalOperationId,
  type EscalationReasonCode,
  type ModelModality,
  type OperationMechanismEntry,
  lookupCanonicalOperation,
} from './llm-mechanism-registry';

/** Unexported private seal preventing external/attacker forgery of authorization grants. */
const MODEL_AUTH_GRANT_SEAL: unique symbol = Symbol('KEYFLOW_U05_R1_MODEL_AUTH_GRANT_SEAL');
/** Unexported private seal for server-side trusted operation bindings. */
const TRUSTED_OPERATION_SEAL: unique symbol = Symbol('KEYFLOW_U05_R1_TRUSTED_OP_SEAL');

export const POLICY_VERSION = 'U05-R1-v1' as const;

export type ModelDenialCode =
  | 'OPERATION_ID_REQUIRED'
  | 'OPERATION_NOT_REGISTERED'
  | 'OPERATION_IDENTITY_MISMATCH'
  | 'DETERMINISTIC_MECHANISM_REQUIRED'
  | 'MODALITY_POLICY_MISMATCH'
  | 'ENTRYPOINT_NOT_PERMITTED'
  | 'TENANT_IDENTITY_REQUIRED'
  | 'TENANT_IDENTITY_MISMATCH'
  | 'ACTOR_AUTHORITY_INSUFFICIENT'
  | 'ESCALATION_EVIDENCE_INVALID'
  | 'AI_BUDGET_OR_CREDITS_DENIED'
  | 'AUTHORIZATION_GRANT_INVALID'
  | 'AUTHORIZATION_GRANT_REPLAY_MISMATCH'
  | 'LLM_DISABLED'
  | 'ALL_MODEL_EGRESS_DISABLED'
  | 'MODALITY_DISABLED'
  | 'KEY_DISABLED';

export interface DeterministicAttemptAttestation {
  readonly engine: string;
  readonly outcome: 'insufficient' | 'ambiguous' | 'unstructured_input' | 'failed';
  readonly executedAtMs: number;
  readonly summary?: string;
}

export interface EscalationEvidence {
  readonly reasonCode: EscalationReasonCode;
  readonly enginesEvaluated: readonly string[];
  readonly rationale: string;
  readonly inputDigest: string;
  readonly deterministicAttempted?: boolean;
  readonly deterministicAttempt?: DeterministicAttemptAttestation;
}

export interface BudgetEvaluationInput {
  readonly creditsAllowed?: boolean;
  readonly creditsUsed?: number;
  readonly creditsLimit?: number;
  readonly creditsNeeded?: number;
  readonly monthlySpendUsd?: number;
  readonly hardCapUsd?: number;
  readonly enforceHardCap?: boolean;
}

export interface TrustedOperationBinding {
  readonly [TRUSTED_OPERATION_SEAL]: true;
  readonly operationId: CanonicalOperationId;
  readonly entry: OperationMechanismEntry;
}

export interface ModelAuthorizationRequest {
  readonly operationId: CanonicalOperationId | string;
  /** Optional untrusted caller-supplied operationId to verify no override mismatch occurred. */
  readonly callerSuppliedOperationId?: string | null;
  readonly trustedBinding?: TrustedOperationBinding;
  readonly entryPoint: AuthorizationEntryPoint;
  readonly expectedModality?: ModelModality;
  readonly businessId?: string | null;
  /** Optional request-level businessId to verify exact tenant binding. */
  readonly requestBusinessId?: string | null;
  readonly actorId?: string | null;
  readonly actorAuthority?: ActorAuthorityLevel;
  /** Raw serialized payload (messages, prompt, text, etc.) used to compute canonical SHA-256 inputDigest. */
  readonly inputPayload: unknown;
  /** Explicit machine-verifiable escalation evidence (required when entry.requiresEscalationEvidence is true). */
  readonly escalationEvidence?: EscalationEvidence | null;
  /** Optional legacy justification text checked when provided. */
  readonly llmJustification?: string;
  readonly budget?: BudgetEvaluationInput;
}

export interface ModelAuthorizationGrant {
  readonly [MODEL_AUTH_GRANT_SEAL]: true;
  readonly decisionId: string;
  readonly policyVersion: typeof POLICY_VERSION;
  readonly allowed: true;
  readonly operationId: CanonicalOperationId;
  readonly modality: ModelModality;
  readonly mode: OperationMechanismEntry['mode'];
  readonly entryPoint: AuthorizationEntryPoint;
  readonly businessId: string | null;
  readonly actorId: string;
  readonly actorAuthority: ActorAuthorityLevel;
  readonly inputDigest: string;
  readonly escalationEvidenceHash: string | null;
  readonly budgetBound: boolean;
  readonly decidedAt: string;
}

export interface ModalityPolicyRule {
  readonly modality: ModelModality;
  readonly requiresTenant: boolean;
  readonly blockedByKeyDisabled: boolean;
  readonly blockedByLlmDisabled: boolean;
  readonly blockedByAllModelEgressDisabled: boolean;
  readonly isModalityDisabled: () => boolean;
  readonly modalityDisabledEnvVar: string | null;
}

/** Distinct per-modality governance policy table (U05-R1 Step 9 & Step 10). */
export const MODALITY_POLICIES: Readonly<Record<ModelModality, ModalityPolicyRule>> = Object.freeze({
  llm: Object.freeze({
    modality: 'llm',
    requiresTenant: true,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: true,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => false,
    modalityDisabledEnvVar: null,
  }),
  realtime_voice: Object.freeze({
    modality: 'realtime_voice',
    requiresTenant: true,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: true,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => speechModelsDisabled(),
    modalityDisabledEnvVar: 'SPEECH_MODELS_DISABLED',
  }),
  vision: Object.freeze({
    modality: 'vision',
    requiresTenant: true,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: false,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => visionModelsDisabled(),
    modalityDisabledEnvVar: 'VISION_MODELS_DISABLED',
  }),
  embeddings: Object.freeze({
    modality: 'embeddings',
    requiresTenant: true,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: false,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => embeddingsModelsDisabled(),
    modalityDisabledEnvVar: 'EMBEDDINGS_DISABLED',
  }),
  speech_tts: Object.freeze({
    modality: 'speech_tts',
    requiresTenant: true,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: false,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => speechModelsDisabled(),
    modalityDisabledEnvVar: 'SPEECH_MODELS_DISABLED',
  }),
  speech_stt: Object.freeze({
    modality: 'speech_stt',
    requiresTenant: true,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: false,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => speechModelsDisabled(),
    modalityDisabledEnvVar: 'SPEECH_MODELS_DISABLED',
  }),
  diagnostics_probe: Object.freeze({
    modality: 'diagnostics_probe',
    requiresTenant: false,
    blockedByKeyDisabled: true,
    blockedByLlmDisabled: false,
    blockedByAllModelEgressDisabled: true,
    isModalityDisabled: () => false,
    modalityDisabledEnvVar: null,
  }),
});

export class ModelAuthorizationDeniedException extends ForbiddenException {
  readonly isConstitutionalDenial = true as const;
  readonly denialCode: ModelDenialCode;
  readonly operationId?: string;
  readonly modality?: ModelModality;

  constructor(
    denialCode: ModelDenialCode,
    message: string,
    extra: Record<string, unknown> = {},
  ) {
    super({
      code: denialCode,
      isConstitutionalDenial: true,
      policyVersion: POLICY_VERSION,
      message,
      ...extra,
    });
    this.name = 'ModelAuthorizationDeniedException';
    this.denialCode = denialCode;
    this.operationId = typeof extra.operationId === 'string' ? extra.operationId : undefined;
    this.modality = typeof extra.modality === 'string' ? (extra.modality as ModelModality) : undefined;
  }
}

export class ModelEgressDisabledException extends ServiceUnavailableException {
  readonly isConstitutionalDenial = true as const;
  readonly denialCode: ModelDenialCode;
  readonly modality?: ModelModality;

  constructor(
    denialCode: ModelDenialCode,
    message: string,
    extra: Record<string, unknown> = {},
  ) {
    super({
      code: denialCode === 'KEY_DISABLED' ? 'provider_not_configured' : denialCode,
      ...(denialCode === 'KEY_DISABLED' ? { reason: 'key_disabled', service: 'ai', error: 'Service Unavailable' } : {}),
      isConstitutionalDenial: true,
      policyVersion: POLICY_VERSION,
      message,
      ...extra,
    });
    this.name = 'ModelEgressDisabledException';
    this.denialCode = denialCode;
    this.modality = typeof extra.modality === 'string' ? (extra.modality as ModelModality) : undefined;
  }
}

/**
 * Identifies any constitutional authorization or egress-policy denial so retry
 * loops and provider fallback chains NEVER swallow or fall back past a denial.
 */
export function isConstitutionalPolicyDenial(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as Record<string, unknown>;
  if (rec.isConstitutionalDenial === true) return true;
  if (err instanceof ModelAuthorizationDeniedException || err instanceof ModelEgressDisabledException) {
    return true;
  }
  if (err instanceof ForbiddenException || err instanceof ServiceUnavailableException) {
    const body = typeof (err as { getResponse?: () => unknown }).getResponse === 'function'
      ? (err as { getResponse: () => unknown }).getResponse()
      : null;
    if (body && typeof body === 'object') {
      const b = body as Record<string, unknown>;
      if (b.isConstitutionalDenial === true) return true;
      const code = String(b.code ?? b.error ?? '');
      if (
        code === 'DETERMINISTIC_MECHANISM_REQUIRED' ||
        code === 'OPERATION_ID_REQUIRED' ||
        code === 'OPERATION_NOT_REGISTERED' ||
        code === 'OPERATION_IDENTITY_MISMATCH' ||
        code === 'MODALITY_POLICY_MISMATCH' ||
        code === 'ENTRYPOINT_NOT_PERMITTED' ||
        code === 'TENANT_IDENTITY_REQUIRED' ||
        code === 'TENANT_IDENTITY_MISMATCH' ||
        code === 'ACTOR_AUTHORITY_INSUFFICIENT' ||
        code === 'ESCALATION_EVIDENCE_INVALID' ||
        code === 'AI_BUDGET_OR_CREDITS_DENIED' ||
        code === 'AI_BUDGET_CAP_EXCEEDED' ||
        code === 'AI_CREDITS_EXHAUSTED' ||
        code === 'LLM_DISABLED' ||
        code === 'ALL_MODEL_EGRESS_DISABLED' ||
        code === 'MODALITY_DISABLED' ||
        b.reason === 'key_disabled'
      ) {
        return true;
      }
    }
  }
  return false;
}

/** Stable deterministic canonical serialization for SHA-256 inputDigest calculation. */
function canonicalizeForDigest(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[max-depth]';
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Buffer.isBuffer(value)) {
    return { __type: 'Buffer', byteLength: value.byteLength, sha256: createHash('sha256').update(value).digest('hex') };
  }
  if (value instanceof Uint8Array) {
    return { __type: 'Uint8Array', byteLength: value.byteLength, sha256: createHash('sha256').update(value).digest('hex') };
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForDigest(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined && typeof v !== 'function') {
        out[k] = canonicalizeForDigest(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function computeInputDigest(payload: unknown): string {
  const serialized = JSON.stringify(canonicalizeForDigest(payload));
  return createHash('sha256').update(serialized ?? 'null', 'utf8').digest('hex');
}

/**
 * Binds an operationId to its immutable server-side registry definition using
 * an unexportable private symbol seal.
 */
export function bindTrustedOperation(operationId: CanonicalOperationId): TrustedOperationBinding {
  const entry = lookupCanonicalOperation(operationId);
  if (!entry) {
    throw new ModelAuthorizationDeniedException(
      'OPERATION_NOT_REGISTERED',
      `LC-D40a: Cannot bind unregistered operation "${String(operationId)}".`,
      { operationId: String(operationId) },
    );
  }
  return Object.freeze({
    [TRUSTED_OPERATION_SEAL]: true as const,
    operationId: entry.operationId as CanonicalOperationId,
    entry,
  });
}

const VALID_ENGINE_CODE_RE = /^(?:E(?:0[1-9]|10)|M(?:0[1-9]|1[0-2]))$/;
const BANNED_GENERIC_RATIONALE_PATTERNS: readonly RegExp[] = [
  /^(?:llm|ai)\s+(?:required|needed|only|used|fallback)\.?$/i,
  /^(?:default|generic|standard|auto)\s+(?:llm\s+)?(?:justification|rationale|reason)\.?$/i,
  /^general\s+purpose(?:\s+ai|\s+llm)?\.?$/i,
  /^use\s+(?:llm|ai|model)\s+for\s+this\s+task\.?$/i,
  /^(.)\1{9,}$/,
];

const VALID_ESCALATION_REASONS = new Set<EscalationReasonCode>([
  'unstructured_natural_language',
  'creative_generation',
  'semantic_classification',
  'multimodal_extraction',
  'tool_orchestration',
  'deterministic_insufficient',
]);

const VALID_DETERMINISTIC_ATTEMPT_OUTCOMES = new Set([
  'insufficient',
  'ambiguous',
  'unstructured_input',
  'failed',
]);

export interface CreateEscalationEvidenceOptions {
  readonly detail?: string;
  readonly deterministicAttempt?: DeterministicAttemptAttestation;
}

/**
 * Builds server-side, operation-specific, input-digest-bound escalation evidence
 * from the trusted canonical registry entry (never generic boilerplate).
 *
 * U05-R1-AUD-01: NEVER statically stamps `deterministicAttempted: true` from registry
 * metadata alone. For `DETERMINISTIC_FIRST_LLM_FALLBACK` operations, callers must supply
 * a real runtime `deterministicAttempt` attestation recording the engine and outcome.
 */
export function createTrustedEscalationEvidence(
  operationId: CanonicalOperationId,
  inputPayload: unknown,
  detailOrOptions?: string | CreateEscalationEvidenceOptions,
): EscalationEvidence {
  const entry = lookupCanonicalOperation(operationId);
  if (!entry) {
    throw new ModelAuthorizationDeniedException(
      'OPERATION_NOT_REGISTERED',
      `LC-D40a: Cannot build escalation evidence for unregistered operation "${String(operationId)}".`,
      { operationId: String(operationId) },
    );
  }
  const opts: CreateEscalationEvidenceOptions =
    typeof detailOrOptions === 'string'
      ? { detail: detailOrOptions }
      : (detailOrOptions ?? {});
  const inputDigest = computeInputDigest(inputPayload);
  const enginesEvaluated = entry.primaryEngines.length > 0 ? entry.primaryEngines : ['E01', 'E03'];
  const rationale = opts.detail && opts.detail.trim().length >= 20 ? opts.detail.trim() : entry.rationale;
  const deterministicAttempt = opts.deterministicAttempt
    ? Object.freeze({ ...opts.deterministicAttempt })
    : undefined;
  return Object.freeze({
    reasonCode: entry.defaultEscalationReason ?? 'deterministic_insufficient',
    enginesEvaluated: Object.freeze([...enginesEvaluated]),
    rationale,
    inputDigest,
    deterministicAttempted: Boolean(deterministicAttempt),
    ...(deterministicAttempt ? { deterministicAttempt } : {}),
  });
}

/**
 * Resolves escalation evidence at an application entry door without ever auto-fabricating
 * evidence for `DETERMINISTIC_FIRST_LLM_FALLBACK` operations or replacing tampered caller evidence.
 */
export function resolveEscalationEvidenceForDoor(
  operationId: CanonicalOperationId,
  inputPayload: unknown,
  supplied: EscalationEvidence | null | undefined,
  detail?: string,
): EscalationEvidence | undefined {
  if (supplied !== undefined && supplied !== null) {
    return supplied;
  }
  const entry = lookupCanonicalOperation(operationId);
  if (!entry) return undefined;
  // U05-R1-AUD-01: Never auto-fabricate evidence for DETERMINISTIC_FIRST_LLM_FALLBACK
  // or DETERMINISTIC_ONLY operations — caller must explicitly supply runtime-attested evidence.
  if (entry.mode === 'DETERMINISTIC_FIRST_LLM_FALLBACK' || entry.mode === 'DETERMINISTIC_ONLY') {
    return undefined;
  }
  return createTrustedEscalationEvidence(operationId, inputPayload, detail);
}

/**
 * Re-binds an ALREADY-VERIFIED EscalationEvidence to a server-transformed payload
 * (e.g. after server-side quality directive injection in AiUsageService.callAi).
 * Requires a valid sealed `ModelAuthorizationGrant` whose inputDigest matches the
 * verified evidence — so it can NEVER rescue tampered or missing caller evidence.
 */
export function rebindVerifiedEscalationEvidence(
  verifiedGrant: ModelAuthorizationGrant,
  verifiedEvidence: EscalationEvidence,
  transformedPayload: unknown,
): EscalationEvidence {
  if (
    !verifiedGrant ||
    typeof verifiedGrant !== 'object' ||
    (verifiedGrant as unknown as Record<symbol, unknown>)[MODEL_AUTH_GRANT_SEAL] !== true ||
    verifiedGrant.allowed !== true
  ) {
    throw new ModelAuthorizationDeniedException(
      'AUTHORIZATION_GRANT_INVALID',
      'LC-D40a: Cannot rebind escalation evidence without a valid sealed pre-transformation grant.',
    );
  }
  if (!verifiedEvidence || verifiedEvidence.inputDigest !== verifiedGrant.inputDigest) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      'LC-D40a: Cannot rebind escalation evidence whose digest does not match the verified pre-transformation grant.',
      { operationId: verifiedGrant.operationId, modality: verifiedGrant.modality },
    );
  }
  return Object.freeze({
    ...verifiedEvidence,
    inputDigest: computeInputDigest(transformedPayload),
  });
}

export function validateEscalationEvidence(
  entry: OperationMechanismEntry,
  evidence: EscalationEvidence | null | undefined,
  expectedInputDigest: string,
): string | null {
  if (!entry.requiresEscalationEvidence) return null;

  if (!evidence || typeof evidence !== 'object') {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      `LC-D40a: Operation "${entry.operationId}" requires machine-verifiable escalationEvidence bound to inputDigest.`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  if (!VALID_ESCALATION_REASONS.has(evidence.reasonCode)) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      `LC-D40a: Invalid escalation reasonCode "${String(evidence.reasonCode)}" for "${entry.operationId}".`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  if (
    !Array.isArray(evidence.enginesEvaluated) ||
    evidence.enginesEvaluated.length === 0 ||
    !evidence.enginesEvaluated.every((code) => typeof code === 'string' && VALID_ENGINE_CODE_RE.test(code))
  ) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      `LC-D40a: Operation "${entry.operationId}" escalationEvidence.enginesEvaluated must list valid E01-E10/M01-M12 codes.`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  // U05-R1-AUD-01: DETERMINISTIC_FIRST_LLM_FALLBACK requires runtime deterministic-attempt
  // attestation (engine code, valid outcome, finite timestamp), not static registry stamping.
  if (entry.mode === 'DETERMINISTIC_FIRST_LLM_FALLBACK') {
    const attempt = evidence.deterministicAttempt;
    if (
      evidence.deterministicAttempted !== true ||
      !attempt ||
      typeof attempt !== 'object' ||
      typeof attempt.engine !== 'string' ||
      !VALID_ENGINE_CODE_RE.test(attempt.engine) ||
      !VALID_DETERMINISTIC_ATTEMPT_OUTCOMES.has(attempt.outcome) ||
      typeof attempt.executedAtMs !== 'number' ||
      !Number.isFinite(attempt.executedAtMs) ||
      attempt.executedAtMs <= 0
    ) {
      throw new ModelAuthorizationDeniedException(
        'ESCALATION_EVIDENCE_INVALID',
        `LC-D40a: Operation "${entry.operationId}" (DETERMINISTIC_FIRST_LLM_FALLBACK) requires runtime deterministicAttempt attestation proving a deterministic engine executed prior to LLM fallback.`,
        { operationId: entry.operationId, modality: entry.modality },
      );
    }
  }

  const rationale = typeof evidence.rationale === 'string' ? evidence.rationale.trim() : '';
  if (rationale.length < 20) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      `LC-D40a: Operation "${entry.operationId}" escalationEvidence.rationale must be >= 20 non-whitespace characters.`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  // Reject low-entropy or banned generic boilerplate justifications
  const uniqueChars = new Set(rationale.toLowerCase().replace(/\s+/g, '')).size;
  if (uniqueChars < 6 || BANNED_GENERIC_RATIONALE_PATTERNS.some((pat) => pat.test(rationale))) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      `LC-D40a: Generic or low-entropy escalation rationale rejected for "${entry.operationId}".`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  if (typeof evidence.inputDigest !== 'string' || evidence.inputDigest !== expectedInputDigest) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      `LC-D40a: Escalation evidence inputDigest mismatch for "${entry.operationId}" (evidence is not bound to current payload).`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  // Also enforce canonical shared LC-D40a assertion
  try {
    assertMechanismSelection('MECH:M11', rationale);
  } catch (err) {
    throw new ModelAuthorizationDeniedException(
      'ESCALATION_EVIDENCE_INVALID',
      err instanceof Error ? err.message : String(err),
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  return createHash('sha256')
    .update(JSON.stringify([evidence.reasonCode, evidence.enginesEvaluated, rationale, evidence.inputDigest]))
    .digest('hex');
}

const AUTHORITY_RANK: Readonly<Record<ActorAuthorityLevel, number>> = Object.freeze({
  tenant_member: 1,
  system_scheduler: 2,
  tenant_owner: 3,
  platform_operator: 4,
});

function hasSufficientAuthority(
  actual: ActorAuthorityLevel,
  required: ActorAuthorityLevel,
): boolean {
  if (required === 'platform_operator') {
    return actual === 'platform_operator';
  }
  return AUTHORITY_RANK[actual] >= AUTHORITY_RANK[required];
}

function assertModalityKillSwitches(entry: OperationMechanismEntry): void {
  const policy = MODALITY_POLICIES[entry.modality];

  if (policy.blockedByKeyDisabled && keyDisabled()) {
    throw new ModelEgressDisabledException(
      'KEY_DISABLED',
      'No AI providers available: KEY is switched off on this server (KEY_DISABLED)',
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  if (policy.blockedByAllModelEgressDisabled && allModelEgressDisabled()) {
    throw new ModelEgressDisabledException(
      'ALL_MODEL_EGRESS_DISABLED',
      `All outbound model egress is disabled (ALL_MODEL_EGRESS_DISABLED=1) for deterministic acceptance isolation; refused "${entry.operationId}" (${entry.modality}).`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  if (policy.blockedByLlmDisabled && llmDisabled()) {
    throw new ModelEgressDisabledException(
      'LLM_DISABLED',
      `Outbound LLM dispatch is disabled (LLM_DISABLED=1); refused "${entry.operationId}" (${entry.modality}). Deterministic engines remain active.`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  if (policy.isModalityDisabled()) {
    throw new ModelEgressDisabledException(
      'MODALITY_DISABLED',
      `Model modality "${entry.modality}" is disabled (${policy.modalityDisabledEnvVar}=1); refused "${entry.operationId}".`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }
}

/**
 * Single authoritative fail-closed authorization gate for ALL model invocations.
 * Evaluates in strict security order:
 *   1. Operation identity presence, canonical registration (default-deny), anti-override binding.
 *   2. Unconditional DETERMINISTIC_ONLY prohibition (before credits/flags!).
 *   3. Modality & entry-point allowlist enforcement.
 *   4. Kill switches (KEY_DISABLED, ALL_MODEL_EGRESS_DISABLED, LLM_DISABLED, per-modality switches).
 *   5. Tenant identity & actor authority binding.
 *   6. Machine-verifiable EscalationEvidence bound to SHA-256 inputDigest.
 *   7. Budget / credit binding (never substituting for mechanism authorization).
 *   8. Mint private-symbol-sealed immutable ModelAuthorizationGrant.
 */
export function authorizeModelInvocation(ctx: ModelAuthorizationRequest): ModelAuthorizationGrant {
  // 1. Validate trusted binding if supplied
  if (ctx.trustedBinding !== undefined) {
    if (
      !ctx.trustedBinding ||
      typeof ctx.trustedBinding !== 'object' ||
      (ctx.trustedBinding as unknown as Record<symbol, unknown>)[TRUSTED_OPERATION_SEAL] !== true
    ) {
      throw new ModelAuthorizationDeniedException(
        'AUTHORIZATION_GRANT_INVALID',
        'LC-D40a: Forged or unsealed TrustedOperationBinding rejected.',
      );
    }
    if (ctx.trustedBinding.operationId !== ctx.operationId) {
      throw new ModelAuthorizationDeniedException(
        'OPERATION_IDENTITY_MISMATCH',
        `LC-D40a: Operation identity mismatch between trusted binding "${ctx.trustedBinding.operationId}" and request "${String(ctx.operationId)}".`,
        { operationId: String(ctx.operationId) },
      );
    }
  }

  // 2. Mandatory operationId (no defaults, no empty strings)
  if (typeof ctx.operationId !== 'string' || ctx.operationId.trim().length === 0) {
    throw new ModelAuthorizationDeniedException(
      'OPERATION_ID_REQUIRED',
      'LC-D40a: Model invocation requires a registered canonical operationId (missing or empty operationId denied fail-closed).',
    );
  }

  // 3. Reject caller-controlled identity overrides
  if (
    ctx.callerSuppliedOperationId !== undefined &&
    ctx.callerSuppliedOperationId !== null &&
    ctx.callerSuppliedOperationId !== ctx.operationId
  ) {
    throw new ModelAuthorizationDeniedException(
      'OPERATION_IDENTITY_MISMATCH',
      `LC-D40a: Caller-supplied operationId "${ctx.callerSuppliedOperationId}" attempted to override server-bound operation "${ctx.operationId}".`,
      { operationId: ctx.operationId, callerSuppliedOperationId: ctx.callerSuppliedOperationId },
    );
  }

  // 4. Default-deny canonical registry lookup (prototype-pollution safe)
  const entry = lookupCanonicalOperation(ctx.operationId);
  if (!entry) {
    throw new ModelAuthorizationDeniedException(
      'OPERATION_NOT_REGISTERED',
      `LC-D40a: Operation "${ctx.operationId}" is not registered in MODEL_OPERATION_REGISTRY (default-deny).`,
      { operationId: ctx.operationId },
    );
  }

  // 5. Unconditional DETERMINISTIC_ONLY refusal — checked BEFORE credits or flags!
  if (entry.mode === 'DETERMINISTIC_ONLY') {
    throw new ModelAuthorizationDeniedException(
      'DETERMINISTIC_MECHANISM_REQUIRED',
      `LC-D40a: Operation "${entry.operationId}" is DETERMINISTIC_ONLY (use ${entry.primaryEngines.join('/')}); model invocation is unconditionally prohibited.`,
      {
        operationId: entry.operationId,
        modality: entry.modality,
        primaryEngines: entry.primaryEngines,
        rationale: entry.rationale,
      },
    );
  }

  // 6. Distinct modality & entry-point policy enforcement
  if (ctx.expectedModality && entry.modality !== ctx.expectedModality) {
    throw new ModelAuthorizationDeniedException(
      'MODALITY_POLICY_MISMATCH',
      `LC-D40a: Operation "${entry.operationId}" has modality "${entry.modality}", cannot execute under "${ctx.expectedModality}" policy.`,
      { operationId: entry.operationId, modality: entry.modality, expectedModality: ctx.expectedModality },
    );
  }

  if (!entry.allowedEntryPoints.includes(ctx.entryPoint)) {
    throw new ModelAuthorizationDeniedException(
      'ENTRYPOINT_NOT_PERMITTED',
      `LC-D40a: Entry point "${ctx.entryPoint}" is not permitted for operation "${entry.operationId}" (allowed: ${entry.allowedEntryPoints.join(', ')}).`,
      { operationId: entry.operationId, modality: entry.modality, entryPoint: ctx.entryPoint },
    );
  }

  // 7. Modality kill-switch enforcement (KEY_DISABLED, ALL_MODEL_EGRESS_DISABLED, LLM_DISABLED, per-modality)
  assertModalityKillSwitches(entry);

  // 8. Tenant identity binding
  const modalityPolicy = MODALITY_POLICIES[entry.modality];
  const businessId = typeof ctx.businessId === 'string' && ctx.businessId.trim().length > 0
    ? ctx.businessId.trim()
    : null;
  if (modalityPolicy.requiresTenant && !businessId) {
    throw new ModelAuthorizationDeniedException(
      'TENANT_IDENTITY_REQUIRED',
      `LC-D40a: Tenant-scoped operation "${entry.operationId}" requires a non-empty businessId.`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }
  if (
    ctx.requestBusinessId !== undefined &&
    ctx.requestBusinessId !== null &&
    businessId !== null &&
    ctx.requestBusinessId.trim() !== businessId
  ) {
    throw new ModelAuthorizationDeniedException(
      'TENANT_IDENTITY_MISMATCH',
      `LC-D40a: Tenant mismatch between authorized businessId "${businessId}" and request businessId "${ctx.requestBusinessId}".`,
      { operationId: entry.operationId, modality: entry.modality },
    );
  }

  // 9. Actor authority binding
  const actorAuthority: ActorAuthorityLevel = ctx.actorAuthority ?? 'tenant_member';
  if (!hasSufficientAuthority(actorAuthority, entry.requiredActorAuthority)) {
    throw new ModelAuthorizationDeniedException(
      'ACTOR_AUTHORITY_INSUFFICIENT',
      `LC-D40a: Actor authority "${actorAuthority}" is insufficient for "${entry.operationId}" (requires "${entry.requiredActorAuthority}").`,
      { operationId: entry.operationId, modality: entry.modality, actorAuthority, required: entry.requiredActorAuthority },
    );
  }
  const actorId =
    typeof ctx.actorId === 'string' && ctx.actorId.trim().length > 0
      ? ctx.actorId.trim()
      : actorAuthority === 'system_scheduler'
        ? 'system:scheduler'
        : actorAuthority === 'platform_operator'
          ? 'system:platform_operator'
          : 'system:tenant_context';

  // 10. Input digest & machine-verifiable escalation evidence binding
  const inputDigest = computeInputDigest(ctx.inputPayload);
  if (ctx.llmJustification !== undefined) {
    try {
      assertMechanismSelection('MECH:M11', ctx.llmJustification);
    } catch (err) {
      throw new ModelAuthorizationDeniedException(
        'ESCALATION_EVIDENCE_INVALID',
        err instanceof Error ? err.message : String(err),
        { operationId: entry.operationId, modality: entry.modality },
      );
    }
  }
  const escalationEvidenceHash = validateEscalationEvidence(entry, ctx.escalationEvidence, inputDigest);

  // 11. Budget / credit binding (evaluated AFTER mechanism eligibility — never substitutes for it)
  let budgetBound = false;
  if (ctx.budget) {
    budgetBound = true;
    if (ctx.budget.creditsAllowed === false) {
      throw new ModelAuthorizationDeniedException(
        'AI_BUDGET_OR_CREDITS_DENIED',
        `AI credit quota exhausted (${ctx.budget.creditsUsed ?? 0}/${ctx.budget.creditsLimit ?? 0}) for operation "${entry.operationId}".`,
        {
          operationId: entry.operationId,
          modality: entry.modality,
          error: 'AI_CREDITS_EXHAUSTED',
          used: ctx.budget.creditsUsed,
          limit: ctx.budget.creditsLimit,
        },
      );
    }
    if (
      ctx.budget.enforceHardCap !== false &&
      typeof ctx.budget.hardCapUsd === 'number' &&
      typeof ctx.budget.monthlySpendUsd === 'number' &&
      ctx.budget.hardCapUsd > 0 &&
      ctx.budget.monthlySpendUsd >= ctx.budget.hardCapUsd
    ) {
      throw new ModelAuthorizationDeniedException(
        'AI_BUDGET_OR_CREDITS_DENIED',
        `Monthly AI budget hard cap reached ($${ctx.budget.monthlySpendUsd.toFixed(2)} / $${ctx.budget.hardCapUsd.toFixed(2)}) for "${entry.operationId}".`,
        {
          operationId: entry.operationId,
          modality: entry.modality,
          error: 'AI_BUDGET_CAP_EXCEEDED',
        },
      );
    }
  }

  return Object.freeze({
    [MODEL_AUTH_GRANT_SEAL]: true as const,
    decisionId: randomUUID(),
    policyVersion: POLICY_VERSION,
    allowed: true as const,
    operationId: entry.operationId as CanonicalOperationId,
    modality: entry.modality,
    mode: entry.mode,
    entryPoint: ctx.entryPoint,
    businessId,
    actorId,
    actorAuthority,
    inputDigest,
    escalationEvidenceHash,
    budgetBound,
    decidedAt: new Date().toISOString(),
  });
}

/**
 * Verifies an unforgeable ModelAuthorizationGrant immediately before EVERY
 * provider attempt (including retries and fallbacks), defending against grant
 * forgery, cross-tenant replay, cross-operation replay, payload substitution,
 * and mid-flight kill-switch activation.
 */
export function verifyAuthorizationGrant(
  grant: ModelAuthorizationGrant | null | undefined,
  expected: {
    readonly operationId: string;
    readonly businessId: string | null;
    readonly inputDigest: string;
    readonly modality?: ModelModality;
  },
): void {
  if (
    !grant ||
    typeof grant !== 'object' ||
    (grant as unknown as Record<symbol, unknown>)[MODEL_AUTH_GRANT_SEAL] !== true ||
    grant.allowed !== true
  ) {
    throw new ModelAuthorizationDeniedException(
      'AUTHORIZATION_GRANT_INVALID',
      'LC-D40a: Provider dispatch attempted without a valid sealed ModelAuthorizationGrant.',
      { operationId: expected.operationId },
    );
  }

  if (
    grant.operationId !== expected.operationId ||
    grant.businessId !== expected.businessId ||
    grant.inputDigest !== expected.inputDigest ||
    (expected.modality && grant.modality !== expected.modality)
  ) {
    throw new ModelAuthorizationDeniedException(
      'AUTHORIZATION_GRANT_REPLAY_MISMATCH',
      `LC-D40a: ModelAuthorizationGrant binding mismatch (grant=${grant.operationId}/${grant.businessId}/${grant.modality}, dispatch=${expected.operationId}/${expected.businessId}/${expected.modality ?? grant.modality}).`,
      { operationId: expected.operationId, modality: grant.modality },
    );
  }

  const entry = lookupCanonicalOperation(grant.operationId);
  if (!entry || entry.mode === 'DETERMINISTIC_ONLY') {
    throw new ModelAuthorizationDeniedException(
      'DETERMINISTIC_MECHANISM_REQUIRED',
      `LC-D40a: Operation "${grant.operationId}" is not eligible for model dispatch.`,
      { operationId: grant.operationId },
    );
  }

  // Re-verify live kill switches before every retry / fallback attempt
  assertModalityKillSwitches(entry);
}

// ---------------------------------------------------------------------------
// Runtime Provider Egress Telemetry (observed at real transport call boundary)
// ---------------------------------------------------------------------------

export interface ProviderEgressEvent {
  readonly timestamp: string;
  readonly provider: string;
  readonly modality: ModelModality;
  readonly operationId: string;
  readonly businessId: string | null;
  readonly outcome: 'attempt' | 'success' | 'error';
  readonly decisionId: string;
}

const egressEvents: ProviderEgressEvent[] = [];
let totalProviderAttempts = 0;
let totalProviderSuccesses = 0;

export function recordModelProviderAttempt(
  grant: ModelAuthorizationGrant,
  provider: string,
): void {
  totalProviderAttempts += 1;
  egressEvents.push({
    timestamp: new Date().toISOString(),
    provider,
    modality: grant.modality,
    operationId: grant.operationId,
    businessId: grant.businessId,
    outcome: 'attempt',
    decisionId: grant.decisionId,
  });
  if (egressEvents.length > 500) egressEvents.shift();
}

export function recordModelProviderSuccess(
  grant: ModelAuthorizationGrant,
  provider: string,
): void {
  totalProviderSuccesses += 1;
  egressEvents.push({
    timestamp: new Date().toISOString(),
    provider,
    modality: grant.modality,
    operationId: grant.operationId,
    businessId: grant.businessId,
    outcome: 'success',
    decisionId: grant.decisionId,
  });
  if (egressEvents.length > 500) egressEvents.shift();
}

export function getModelEgressSnapshot(): {
  readonly totalAttempts: number;
  readonly totalSuccesses: number;
  readonly recentEvents: readonly ProviderEgressEvent[];
} {
  return {
    totalAttempts: totalProviderAttempts,
    totalSuccesses: totalProviderSuccesses,
    recentEvents: [...egressEvents],
  };
}

export function resetModelEgressSnapshot(): void {
  totalProviderAttempts = 0;
  totalProviderSuccesses = 0;
  egressEvents.length = 0;
}
