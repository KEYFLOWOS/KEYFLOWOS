/**
 * Wave D1 — Canonical LC-D40a / U05-R1 Deterministic-First Execution & Escalation Helper.
 *
 * Implements `arXiv:2609.35833` (Neurosymbolic Routing Before Inference) and
 * `U05-R1-AUD-01` (`model-authorization-policy.ts`):
 *  1. Executes a real deterministic solver FIRST (`0` LLM calls when resolved).
 *  2. ONLY when the deterministic solver genuinely returns `resolved: false`
 *     with a valid outcome (`insufficient | ambiguous | unstructured_input | failed`),
 *     constructs a SHA-256 `inputDigest`-bound `EscalationEvidence` carrying a real
 *     runtime `DeterministicAttemptAttestation` and invokes `llmFallback(evidence)`.
 *
 * Lives under `core/ai/` per ARCH-DAG-02 (zero cross-module edges, zero external deps).
 */
import {
  computeInputDigest,
  type DeterministicAttemptAttestation,
  type EscalationEvidence,
} from './model-authorization-policy';
import type { CanonicalOperationId, EscalationReasonCode } from './llm-mechanism-registry';

export type DeterministicOutcomeCode = DeterministicAttemptAttestation['outcome'];

export type DeterministicSolveResult<T> =
  | {
      readonly resolved: true;
      readonly value: T;
      readonly engine: string;
      readonly summary: string;
    }
  | {
      readonly resolved: false;
      readonly engine: string;
      readonly outcome: DeterministicOutcomeCode;
      readonly summary: string;
      readonly partialValue?: T;
    };

export interface DeterministicFirstExecutionResult<T> {
  readonly source: 'deterministic' | 'llm_fallback';
  readonly value: T;
  readonly engine: string;
  readonly escalationEvidence?: EscalationEvidence;
}

export interface DeterministicFirstParams<T> {
  readonly operationId: CanonicalOperationId;
  readonly enginesEvaluated: readonly string[];
  readonly reasonCode: EscalationReasonCode;
  readonly inputPayload: unknown;
  readonly deterministicSolve: () => Promise<DeterministicSolveResult<T>> | DeterministicSolveResult<T>;
  readonly llmFallback: (evidence: EscalationEvidence, partialValue?: T) => Promise<T>;
}

/**
 * Execute deterministic logic first (`0` LLM tokens if resolved), falling back to LLM
 * ONLY with genuine, SHA-256 input-bound runtime `DeterministicAttemptAttestation`.
 */
export async function runDeterministicFirstWithFallback<T>(
  params: DeterministicFirstParams<T>,
): Promise<DeterministicFirstExecutionResult<T>> {
  const executedAtMs = Date.now();
  const det = await params.deterministicSolve();
  if (det.resolved) {
    return {
      source: 'deterministic',
      value: det.value,
      engine: det.engine,
    };
  }

  const normalizedSummary =
    det.summary.trim().length >= 20
      ? det.summary.trim()
      : `Deterministic engine ${det.engine} returned ${det.outcome} for ${params.operationId}; escalating to bounded LLM synthesis.`;

  const evidence: EscalationEvidence = {
    reasonCode: params.reasonCode,
    enginesEvaluated:
      params.enginesEvaluated.length > 0 ? params.enginesEvaluated : [det.engine],
    rationale: normalizedSummary,
    inputDigest: computeInputDigest(params.inputPayload),
    deterministicAttempted: true,
    deterministicAttempt: {
      engine: det.engine,
      outcome: det.outcome,
      executedAtMs,
      summary: det.summary.slice(0, 240),
    },
  };

  const value = await params.llmFallback(evidence, det.partialValue);
  return {
    source: 'llm_fallback',
    value,
    engine: det.engine,
    escalationEvidence: evidence,
  };
}

export interface DeterministicGenomeFactCandidate {
  section: string;
  domain: string;
  field?: string;
  value?: unknown;
  confidence?: number;
  reason?: string;
}

/**
 * Deterministic pre-pass for `genome_extraction` (`E07` pattern/entity extractor).
 * Extracts unambiguous, explicit structured business facts (currency, team headcount,
 * operating country/city, pricing amount) with zero LLM calls. Returns `resolved: false`
 * when the turn contains nuanced narrative requiring bounded LLM extraction.
 */
export function extractDeterministicGenomeCandidates(
  userText: string,
): DeterministicSolveResult<DeterministicGenomeFactCandidate[]> {
  const text = (userText ?? '').trim();
  const found: DeterministicGenomeFactCandidate[] = [];

  const currencyMatch = text.match(
    /\b(?:we\s+(?:charge|bill|price|operate)\s+in|our\s+currency\s+is)\s+(TTD|USD|EUR|GBP|CAD|JMD|BBD|XCD|GYD)\b/i,
  );
  if (currencyMatch?.[1]) {
    found.push({
      section: 'FINANCIAL',
      domain: 'currency',
      field: 'primaryCurrency',
      value: currencyMatch[1].toUpperCase(),
      confidence: 0.92,
      reason: 'User explicitly stated primary operating currency',
    });
  }

  const teamMatch = text.match(
    /\b(?:we\s+have|team\s+of|staff\s+of)\s+(\d{1,4})\s+(?:people|employees|staff|team\s+members|technicians|therapists)\b/i,
  );
  if (teamMatch?.[1]) {
    found.push({
      section: 'OPERATIONS_DELIVERY',
      domain: 'team',
      field: 'headcount',
      value: Number(teamMatch[1]),
      confidence: 0.88,
      reason: 'User explicitly stated team headcount',
    });
  }

  const locationMatch = text.match(
    /\b(?:we\s+are\s+based\s+in|located\s+in|operating\s+out\s+of)\s+([A-Z][a-zA-Z&\s-]{2,40})(?:[.,;]|$)/,
  );
  if (locationMatch?.[1]) {
    found.push({
      section: 'CUSTOMER_MARKET',
      domain: 'geography',
      field: 'primaryLocation',
      value: locationMatch[1].trim(),
      confidence: 0.86,
      reason: 'User explicitly stated primary operating location',
    });
  }

  // Short explicit fact-only messages (<= 140 chars) with deterministic hits resolve at 0 LLM cost.
  if (found.length > 0 && text.length <= 140) {
    return {
      resolved: true,
      value: found,
      engine: 'E07',
      summary: `Extracted ${found.length} explicit structured genome fact(s) deterministically without LLM.`,
    };
  }

  return {
    resolved: false,
    engine: 'E07',
    outcome: 'unstructured_input',
    partialValue: found,
    summary: `Deterministic pattern extractor E07 found ${found.length} explicit structured fact(s); freeform narrative requires bounded semantic extraction.`,
  };
}

export interface DeterministicFailureAnalysis {
  readonly diagnosis: string;
  readonly severity: 'low' | 'medium' | 'high';
  readonly recommendedAction: 'retry' | 'replan' | 'skip' | 'escalate' | 'none';
  readonly correctionCategory: string;
  readonly learnedPattern: string;
}

/**
 * Deterministic error-taxonomy pre-pass for `feedback_loop` (`E09` homeostasis classifier).
 * Classifies known deterministic failure modes (401/403 auth, 404 missing record, 429 rate
 * limit, network timeout, validation error) at 0 LLM cost; escalates only novel/ambiguous faults.
 */
export function analyzeDeterministicToolFailure(
  toolName: string,
  errorMessage?: string,
): DeterministicSolveResult<DeterministicFailureAnalysis> {
  const err = (errorMessage ?? '').trim();
  const lower = err.toLowerCase();

  if (!err) {
    return {
      resolved: false,
      engine: 'E09',
      outcome: 'ambiguous',
      summary: `Tool ${toolName} failed with empty error payload; escalating to bounded LLM diagnosis.`,
    };
  }

  if (/\b(401|403|forbidden|unauthorized|permission|scope)\b/.test(lower)) {
    return {
      resolved: true,
      engine: 'E09',
      summary: `Classified ${toolName} failure deterministically as authorization/scope denial.`,
      value: {
        diagnosis: `Authorization or permission boundary denied ${toolName}: ${err.slice(0, 180)}`,
        severity: 'high',
        recommendedAction: 'escalate',
        correctionCategory: 'permission_boundary',
        learnedPattern: `Verify caller authority and required module scope before invoking ${toolName}.`,
      },
    };
  }

  if (/\b(404|not found|does not exist|no such)\b/.test(lower)) {
    return {
      resolved: true,
      engine: 'E09',
      summary: `Classified ${toolName} failure deterministically as missing target resource.`,
      value: {
        diagnosis: `Target entity was not found during ${toolName}: ${err.slice(0, 180)}`,
        severity: 'medium',
        recommendedAction: 'replan',
        correctionCategory: 'missing_entity',
        learnedPattern: `Look up and verify entity existence before calling ${toolName}.`,
      },
    };
  }

  if (/\b(429|rate limit|too many requests|timeout|timed out|etimedout|econnreset)\b/.test(lower)) {
    return {
      resolved: true,
      engine: 'E09',
      summary: `Classified ${toolName} failure deterministically as transient rate-limit or timeout.`,
      value: {
        diagnosis: `Transient rate limit or network timeout on ${toolName}: ${err.slice(0, 180)}`,
        severity: 'low',
        recommendedAction: 'retry',
        correctionCategory: 'transient_backoff',
        learnedPattern: `Apply bounded backoff before retrying transient failures on ${toolName}.`,
      },
    };
  }

  if (/\b(400|validation|invalid|required field|must be a|schema)\b/.test(lower)) {
    return {
      resolved: true,
      engine: 'E09',
      summary: `Classified ${toolName} failure deterministically as input validation error.`,
      value: {
        diagnosis: `Invalid input payload supplied to ${toolName}: ${err.slice(0, 180)}`,
        severity: 'medium',
        recommendedAction: 'replan',
        correctionCategory: 'input_validation',
        learnedPattern: `Validate required fields and types against tool schema before calling ${toolName}.`,
      },
    };
  }

  return {
    resolved: false,
    engine: 'E09',
    outcome: 'ambiguous',
    summary: `Deterministic error classifier E09 could not categorize novel ${toolName} failure; escalating to bounded LLM analysis.`,
  };
}
