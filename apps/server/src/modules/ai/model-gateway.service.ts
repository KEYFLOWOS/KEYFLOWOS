import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger, Inject, Optional, ServiceUnavailableException, HttpException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'crypto';
import OpenAI from 'openai';
import {
  AiContractViolationError,
  validateOutputContract,
  type ContractType,
  type ContractViolationAttempt,
} from './ai-output-contracts';
import { LLMCostService, priceFor, costStatusFor, computeTokenCost, type CostStatus } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';
import {
  traceGatewayAttemptError,
  traceGatewayAttemptUsage,
  type GatewayTraceMeta,
} from './model-gateway-trace.helper';
import { FederatedInferenceAdapter } from './federated-inference.adapter';
import {
  buildFederatedFabricStatus, buildFederatedFabricStatusLive, callOllamaWithToolsRetry,
  dispatchViaFederatedAdapter, isFederatedAdapterConfigured, normalizeOllamaV1BaseUrl,
  promoteOllamaIfPreferred, resolveDefaultOllamaModel, resolveOllamaModelForDispatch,
  streamOllamaWithToolsRetry, streamViaFederatedAdapter,
} from './federated-gateway-bridge';
import {
  type GatewayResponseFormat,
  type GatewayOutputStrategy,
  type GatewayContentParseState,
  prepareProviderResponseFormat,
  finalizeResponseFormatOutput,
} from './response-format';
export type { GatewayResponseFormat, GatewayOutputStrategy, GatewayContentParseState };

/**
 * RR-PROMPT-CACHE-PREFIX: Anthropic's prompt caching requires >= 1,024 tokens
 * (~4,096 characters) per cacheable block; shorter system prompts are sent as
 * plain strings without a `cache_control` breakpoint.
 */
export const ANTHROPIC_CACHE_MIN_CHARS = 4096;
import {
  classifyProviderFailure,
  failureCountsTowardCircuit,
  failureIsRetryable,
  ProviderHttpError,
  type ProviderFailureClass,
} from './provider-failure-class';
import { allModelEgressDisabled, keyDisabled, llmDisabled } from '../../core/config/env';
import {
  MODEL_LIFECYCLE_CATALOG,
  MODEL_LIFECYCLE_CATALOG_TOKEN,
  isModelRetired,
  type ModelLifecycleEntry,
} from './model-lifecycle-catalog';
import { assertMechanismSelection } from '@keyflow/shared';
import {
  type ActorAuthorityLevel,
  type CanonicalOperationId,
  authorizeModelInvocation,
  bindTrustedOperation,
  computeInputDigest,
  isConstitutionalPolicyDenial,
  recordModelProviderAttempt,
  recordModelProviderSuccess,
  resolveEscalationEvidenceForDoor,
  verifyAuthorizationGrant,
  type EscalationEvidence,
  type ModelAuthorizationGrant,
  type TrustedOperationBinding,
} from './llm-mechanism-registry';
import {
  MeteredAiGatewayFacade,
  type AiCreditMeterPort,
  type MeteredLlmInvocation,
  type MeteredLlmResult,
} from './metered-ai-gateway.facade';

export type AiProvider =
  | 'openai'
  | 'anthropic'
  | 'xai'
  | 'kimi'
  | 'google'
  | 'native'
  | 'ollama'
  | 'openrouter'
  /** @deprecated Alias resolved to 'openrouter' (when OPENROUTER_API_KEY is set) else 'ollama' (RR-OPENSOURCE-PROVIDER-SPLIT). */
  | 'opensource';

export type TaskCategory =
  | 'extraction'
  | 'classification'
  | 'reasoning'
  | 'emotion-analysis'
  | 'creative'
  | 'code'
  | 'forecasting'
  | 'content-generation'
  | 'summarization'
  | 'analysis'
  | 'tool-calling'
  | 'general';

export type AiMode = 'balanced' | 'premium' | 'fast';

import {
  closeJsonSchemaObject,
  getToolByName,
  toProviderToolSchema,
} from './flow-tool-registry';

export interface GatewayToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface GatewayToolDefinition {
  type: 'function';
  function: {
    name: string;
    description?: string;
    strict?: boolean;
    parameters?: Record<string, unknown>;
  };
}

export interface GatewayMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content:
    | string
    | Array<{
        type: string;
        text?: string;
        image_url?: { url: string; detail?: string };
      }>
    | null;
  tool_calls?: GatewayToolCall[];
  tool_call_id?: string;
}

export interface GatewayRequest {
  businessId: string;
  taskCategory: TaskCategory;
  messages: GatewayMessage[];
  tools?: GatewayToolDefinition[];
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };
  maxTokens?: number;
  temperature?: number;
  providerOverride?: AiProvider;
  modelOverride?: string;
  /** @deprecated Use modelOverride */
  model?: string;
  /** RR-RESPONSE-FORMAT-HONEST: structured response format contract (text | json_object | json_schema). */
  responseFormat?: GatewayResponseFormat;
  /** U05-R1 / LC-D40a: Mandatory canonical operation identifier registered in MODEL_OPERATION_REGISTRY. */
  operationId: CanonicalOperationId;
  /** U05-R1: Machine-verifiable escalation evidence bound to inputDigest. */
  escalationEvidence?: EscalationEvidence;
  /** U05-R1: Unforgeable server-side trusted operation binding. */
  trustedBinding?: TrustedOperationBinding;
  /** U05-R1: Pre-authorized sealed grant from MeteredAiGatewayFacade / AiUsageService. */
  authorizationGrant?: ModelAuthorizationGrant;
  /** U05-R1: Authenticated actor identity and authority level bound into the authorization decision. */
  actorId?: string;
  actorAuthority?: ActorAuthorityLevel;
  /** LC-D40a: Optional explicit deterministic-first escalation justification (>= 20 chars). */
  llmJustification?: string;
  expectedContract?: ContractType;
  /** RR-AI-TRACE-ATTEMPTS-CORRELATION: caller correlation id propagated to Langfuse spans as key.correlation_id. */
  correlationId?: string;
  /** RR-AI-TRACE-ATTEMPTS-CORRELATION: optional session id propagated to Langfuse spans as langfuse.session.id. */
  sessionId?: string;
}

export interface ContractValidationResult {
  valid: boolean;
  errors: string[];
  contractType: ContractType;
}

/**
 * RR-STRUCTURED-PARSE-INVALID-STATE: what complete() knows about the output it
 * returns. 'valid': the expected contract held on the answer returned;
 * 'valid_after_fallback': it held, but only after at least one candidate's
 * answer violated it (that answer was paid for and is recorded as 'invalid');
 * 'unchecked': the request named no contract. An invalid answer is never
 * returned: it is recorded and the next candidate runs, or
 * AiContractViolationError is thrown.
 */
export type GatewayOutputState = 'valid' | 'valid_after_fallback' | 'unchecked';

export interface GatewayResponse {
  content: string | null;
  toolCalls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  provider: AiProvider;
  model: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    /** Cached prompt input tokens served from provider prompt cache (OpenAI cached_tokens / Anthropic cache_read_input_tokens). */
    cachedPromptTokens?: number;
    /** Prompt tokens written into provider prompt cache (Anthropic cache_creation_input_tokens). */
    cacheWriteTokens?: number;
    estimatedCost: number;
    /** How estimatedCost was priced: from the table, or at the fallback rate for an unknown model (RR-UNKNOWN-COST-NOT-ZERO). */
    costStatus?: CostStatus;
  };
  latencyMs: number;
  fallbackUsed: boolean;
  fallbackProvider?: AiProvider;
  contractValidation?: ContractValidationResult;
  outputState?: GatewayOutputState;
  /** RR-RESPONSE-FORMAT-HONEST: provider strategy used to satisfy request.responseFormat. */
  outputStrategy?: GatewayOutputStrategy;
  /** RR-RESPONSE-FORMAT-HONEST: JSON parse status on json_object / json_schema responses. */
  contentParse?: GatewayContentParseState;
}

/**
 * RR-STREAM-ERROR-NO-EFFECTS review SEC-A: a provider stream that reported an
 * error part-way, or ended before its end marker. `providerErrorType` is the
 * provider's error type only (e.g. overloaded_error), never its message.
 */
class ProviderStreamError extends Error {
  readonly providerErrorType: string;
  constructor(providerErrorType: unknown, detail: string) {
    const type =
      typeof providerErrorType === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(providerErrorType)
        ? providerErrorType
        : 'unknown_error';
    super(`${detail} (${type})`);
    this.name = 'ProviderStreamError';
    this.providerErrorType = type;
  }
}

export interface StreamChunk {
  type: 'content_delta' | 'tool_call_delta' | 'usage' | 'done' | 'error';
  content?: string;
  toolCall?: {
    index: number;
    id?: string;
    name?: string;
    argumentsDelta?: string;
  };
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedPromptTokens?: number;
    cacheWriteTokens?: number;
    estimatedCost: number;
    costStatus?: CostStatus;
  };
  provider?: AiProvider;
  model?: string;
  fallbackUsed?: boolean;
  fallbackProvider?: AiProvider;
  error?: string;
  /** On an error chunk emitted because no provider could be dispatched to (R0-07) or hard AI budget cap was reached (L4-P3). */
  code?: AiUnavailableCode | 'ai_budget_cap_exceeded';
  /** V1-24: on the error chunk of a dispatch refused because KEY_DISABLED is set. */
  reason?: AiDisabledReason;
}

/**
 * Why AI dispatch was refused before any provider was called (R0-07). AI is an
 * optional service: with nothing to dispatch to, complete() throws a 503 whose
 * body carries one of these codes and `service: 'ai'`, which the global filter
 * renders as { statusCode: 503, code, message, details: { service: 'ai' } }.
 *
 *   provider_not_configured  no candidate provider has a key (env or BYOK) or URL, or
 *                            KEY is switched off on this server (KEY_DISABLED, V1-24);
 *                            the second case also carries reason 'key_disabled'
 *   provider_unavailable     candidates are configured but the circuit of every credential
 *                            dispatch would use (platform env key or the business's BYOK key)
 *                            is open
 *
 * A provider that was called and failed is neither: its own error propagates.
 */
export type AiUnavailableCode = 'provider_not_configured' | 'provider_unavailable';

/**
 * V1-24-KEY-KILL-SWITCHES (D-17): the reason a KEY_DISABLED refusal carries
 * beside code provider_not_configured. The code is deliberately the existing
 * one: every consumer of the R0-07 503 (the web's no-retry list, the voice and
 * cortex controllers that pass the code through) already treats it as "nothing
 * to dispatch to on this deployment", which is what an operator's off switch
 * means; the reason (rendered under `details` by the global filter) and the
 * message say why.
 */
export type AiDisabledReason = 'key_disabled';

/**
 * V1-24 review (SEC-V124-1, V124-CR-1): what KEY_DISABLED does NOT stop yet.
 * The paths that reach an AI provider without the gateway, each with the file
 * that holds it. scheduler-kill-switch.spec.ts pins this list against a census
 * of direct provider calls in apps/server/src: a new direct path that ignores
 * the switch fails there, and a path that reads keyDisabled() must leave this
 * list (and the boot line).
 *
 * V1-24b-KEY-OFF-SWITCH-COVERAGE: EMPTY. Every direct path now reads the
 * switch before it builds a provider client: KEY voice speak/listen and KEY
 * document embeddings (key-cortex-voice / key-cortex-document), the
 * embedding, vision and audio helpers (ai-usage.service.ts), the phone
 * realtime bridge, ElevenLabs text-to-speech, and the diagnostics OpenAI key
 * check.
 *
 * V1-24b review (SEC-V124b-2): and the indirect path. A LiveKit KEY voice
 * session (livekit.service.ts) dispatches the KEY voice agent, which streams
 * the member's audio to OpenAI Realtime from another process; it is refused
 * before any room, dispatch or token. That worker (apps/voice-agent) reads
 * KEY_DISABLED from its own environment and rejects every job while it is set.
 */
export const KEY_DISABLED_NOT_COVERED: ReadonlyArray<{ file: string; path: string }> = [];

/**
 * V1-24 (D-17), V1-24b: the refusal of an AI call made while KEY_DISABLED is
 * set, for the gateway and for every path that calls a provider directly. The
 * R0-07 structured 503 with code provider_not_configured (see AiDisabledReason
 * for why the code is reused) and reason 'key_disabled'; the message keeps the
 * 'No AI providers available' prefix for log readers.
 */
export function keyDisabledRefusal(): ServiceUnavailableException {
  const code: AiUnavailableCode = 'provider_not_configured';
  const reason: AiDisabledReason = 'key_disabled';
  const message = 'No AI providers available: KEY is switched off on this server (KEY_DISABLED)';
  return new ServiceUnavailableException({ code, reason, service: 'ai', message, error: 'Service Unavailable' });
}

/** The boot warning KEY_DISABLED produces: what it stops, and anything it does not stop yet. */
export function keyDisabledBootLine(): string {
  const stops =
    'KEY_DISABLED is set: KEY is switched off on this server. Every model-gateway dispatch answers 503 and reaches no AI provider, ' +
    'and the KEY cortex crons do not run. The direct provider paths (KEY voice speak/listen, the embedding, vision and audio helpers, ' +
    'KEY document embeddings, the phone realtime bridge, ElevenLabs text-to-speech, the diagnostics OpenAI check) refuse before they build a client, ' +
    'and a LiveKit KEY voice session is refused before any room, agent dispatch or join token. ' +
    'The KEY voice agent worker (apps/voice-agent, OpenAI Realtime) is a separate process: it rejects every job only while KEY_DISABLED is set ' +
    'in its own environment (the repo-root .env it loads at start), so set it there too.';
  if (KEY_DISABLED_NOT_COVERED.length === 0) return stops;
  return (
    stops +
    ' NOT covered yet (they call their provider directly whenever its key is configured; ' +
    'unset AI_INTEGRATIONS_OPENAI_API_KEY, OPENAI_API_KEY and ELEVENLABS_API_KEY to stop them): ' +
    KEY_DISABLED_NOT_COVERED.map((p) => p.path).join('; ')
  );
}

export interface ProviderHealth {
  provider: AiProvider;
  available: boolean;
  configured: boolean;
  circuitOpen: boolean;
  avgLatencyMs: number;
  errorRate: number;
  lastErrorAt: Date | null;
  totalCalls: number;
  totalErrors: number;
  /**
   * Class of the most recent failure recorded on the platform credential of this
   * provider (RR-GATEWAY-TYPED-FAILURES). Informational and additive: it is not
   * cleared by a later success, and a failure on a business's own (BYOK) key never
   * sets it, since this health is read by every business of the platform.
   */
  lastFailureClass: ProviderFailureClass | null;
}

export interface ModelStrategy {
  primary: { provider: AiProvider; model: string };
  fallbacks: Array<{ provider: AiProvider; model: string }>;
}

export interface BudgetCaps {
  monthlyOverall?: number;
  monthlyOpenai?: number;
  monthlyAnthropic?: number;
  monthlyXai?: number;
  monthlyKimi?: number;
  /**
   * L4-P3 (LC-D56): Fail closed with HTTP 402 (AI_BUDGET_CAP_EXCEEDED) when all
   * candidate providers exceed their configured monthly caps. Defaults to `true`.
   * Set explicitly to `false` only if a business intentionally opts into
   * advisory-only degraded routing past its configured cap.
   */
  enforceHardCap?: boolean;
}

export interface ProviderBudgetStatus {
  provider: AiProvider;
  budgetCap: number | null;
  spent: number;
  remaining: number | null;
  utilizationPct: number | null;
  isOverBudget: boolean;
  isNearLimit: boolean;
}

export interface BudgetStatus {
  overall: { budgetCap: number | null; spent: number; remaining: number | null; utilizationPct: number | null; isOverBudget: boolean; isNearLimit: boolean };
  byProvider: ProviderBudgetStatus[];
  /** Calls this month whose cost is an estimate at the fallback rate because the model has no price (RR-UNKNOWN-COST-NOT-ZERO). */
  unpricedCalls: number;
  periodStart: Date;
  periodEnd: Date;
}

export interface AiPreferences {
  aiMode: AiMode;
  /**
   * The provider this business would rather KEY used.
   *
   * A PREFERENCE, not a pin. If the chosen provider has no key configured, or
   * its circuit breaker is open, routing falls through the normal chain exactly
   * as if nothing had been chosen — a business that picks a provider it has not
   * supplied a key for gets a working assistant, not an error.
   *
   * Left unset, routing behaves exactly as before.
   */
  preferredProvider?: AiProvider;
  preferredWritingStyle?: string;
  byokOpenai?: string;
  byokAnthropic?: string;
  byokXai?: string;
  byokKimi?: string;
  byokGoogle?: string;
  byokNative?: string;
  budgetCaps?: BudgetCaps;
}

/**
 * The model to use when a business has PREFERRED a provider that the routing
 * table does not list for this task.
 *
 * A preference must not become a hard failure, so it needs a model that the
 * provider definitely serves. These are the general-purpose choice for each —
 * not necessarily the cheapest or the strongest, but the one least likely to be
 * wrong for arbitrary work.
 *
 * A provider absent from this map simply cannot be promoted, and routing falls
 * through to the normal chain.
 */
/**
 * Providers a business may choose between.
 *
 * 'opensource' and 'native' are deliberately excluded: they are infrastructure
 * routes (OpenRouter / Ollama / a self-hosted endpoint) configured by operators
 * rather than products a business picks, and neither has a per-business BYOK
 * field to make the choice meaningful.
 *
 * Being listed here does NOT mean the provider is usable — that depends on a key
 * being configured, which isProviderAvailable checks at routing time. Today only
 * OpenAI is reliably configured; the rest are selectable and simply fall through
 * until someone supplies a key.
 */
export const SELECTABLE_PROVIDERS: AiProvider[] = ['openai', 'anthropic', 'google', 'xai', 'kimi'];

/**
 * Every provider the gateway can dispatch to, selectable or not.
 *
 * Metrics, circuit breakers and health all derive from this ONE list, because
 * they used to be three separate literals and adding `google` updated none of
 * them. The consequences were not cosmetic: `providerMetrics.get('google')` and
 * `circuitBreakers.get('google')` both returned undefined, every recorder guards
 * with `if (metrics)` / `if (circuit)`, so a failing Gemini endpoint recorded no
 * errors and its breaker could never open — isCircuitOpen returns false for a
 * provider it has no state for. A dead endpoint would have been retried on every
 * request, indefinitely, with the fallback chain paying for it each time.
 *
 * `native` and `opensource` are dispatch targets that are not user-selectable,
 * which is the whole reason this cannot simply BE SELECTABLE_PROVIDERS.
 */
export const ALL_PROVIDERS: AiProvider[] = [...SELECTABLE_PROVIDERS, 'native', 'ollama', 'openrouter'];

const PROVIDER_DEFAULT_MODEL: Partial<Record<AiProvider, string>> = {
  openai: 'gpt-4o',
  anthropic: 'claude-3-5-sonnet-20241022',
  xai: 'grok-2',
  kimi: 'moonshot-v1-32k',
  google: 'gemini-2.0-flash',
};

const DEFAULT_PREFERENCES: AiPreferences = {
  aiMode: 'balanced',
};

const BUDGET_NEAR_LIMIT_THRESHOLD = 0.85;

// The price table and priceFor live in llm-cost.service.ts (RR-UNKNOWN-COST-NOT-ZERO):
// one table, imported above, never a zero for an unknown model.

const DEFAULT_ROUTING_TABLE: Record<AiMode, Record<TaskCategory, ModelStrategy>> = {
  balanced: {
    extraction: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-haiku-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    classification: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-haiku-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    reasoning: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    'content-generation': {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    summarization: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-haiku-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    'tool-calling': {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    analysis: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-haiku-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    'emotion-analysis': {
      primary: { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
      fallbacks: [
        { provider: 'openai', model: 'gpt-4o' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    creative: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    code: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    forecasting: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    general: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
  },
  premium: {
    extraction: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    classification: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    reasoning: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    'content-generation': {
      primary: { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
      fallbacks: [
        { provider: 'openai', model: 'gpt-4o' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    summarization: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    'tool-calling': {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    analysis: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    'emotion-analysis': {
      primary: { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
      fallbacks: [
        { provider: 'openai', model: 'gpt-4o' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    creative: {
      primary: { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
      fallbacks: [
        { provider: 'openai', model: 'gpt-4o' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    code: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    forecasting: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
    general: {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'kimi', model: 'moonshot-v1-32k' },
      ],
    },
  },
  fast: {
    extraction: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    classification: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    reasoning: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    'content-generation': {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    summarization: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    'tool-calling': {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    analysis: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    'emotion-analysis': {
      primary: { provider: 'anthropic', model: 'claude-3-5-haiku-20241022' },
      fallbacks: [
        { provider: 'openai', model: 'gpt-4o-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    creative: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    code: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    forecasting: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
    general: {
      primary: { provider: 'openai', model: 'gpt-4o-mini' },
      fallbacks: [
        { provider: 'xai', model: 'grok-2-mini' },
        { provider: 'kimi', model: 'moonshot-v1-8k' },
      ],
    },
  },
};

interface ProviderMetrics {
  totalCalls: number;
  totalErrors: number;
  latencies: number[];
  lastErrorAt: Date | null;
  lastFailureClass: ProviderFailureClass | null;
}

interface CircuitBreakerState {
  failures: number;
  lastFailureAt: Date | null;
  openUntil: Date | null;
}

@Injectable()
export class ModelGatewayService {
  private readonly logger = new Logger(ModelGatewayService.name);

  private readonly openai: OpenAI;
  private readonly providerClients = new Map<AiProvider, { configured: boolean }>();
  private readonly providerMetrics = new Map<AiProvider, ProviderMetrics>();
  /** Circuits of the platform's env keys, one per provider. */
  private readonly circuitBreakers = new Map<AiProvider, CircuitBreakerState>();
  /**
   * Circuits of business-supplied (BYOK) keys, one per credential (R0-07 review
   * ST-1). A circuit belongs to the credential that failed: a business that
   * saves a revoked or junk key opens only that key's circuit, so it can never
   * make the platform key - or another business's key - look unavailable, and a
   * failing platform key does not stop a business whose own key works. Keyed by
   * provider and a SHA-256 digest of the key, never the key itself. An entry is
   * dropped on success and when its cooldown expires; the map is capped.
   */
  private readonly byokCircuitBreakers = new Map<string, CircuitBreakerState>();
  private readonly preferencesCache = new Map<string, { data: AiPreferences; expiresAt: number }>();
  private readonly encryptionKey: Buffer;
  private readonly byokEncryptionAvailable: boolean;
  private routingTable: Record<AiMode, Record<TaskCategory, ModelStrategy>>;
  private routingTableLoaded = false;
  private readonly lifecycleCatalog: readonly ModelLifecycleEntry[];

  private static readonly PREFERENCES_TTL_MS = 120_000;
  private static readonly MAX_RETRIES = 2;
  private static readonly RETRY_DELAY_MS = 500;
  private static readonly CIRCUIT_BREAKER_FAILURE_THRESHOLD = 3;
  private static readonly CIRCUIT_BREAKER_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes
  private static readonly MAX_BYOK_CIRCUITS = 10_000;
  private static readonly ENCRYPTION_ALGORITHM = 'aes-256-gcm';
  /** V1-24: whether this process has logged the KEY_DISABLED boot line. */
  private static keyDisabledAnnounced = false;

  /** RR-OPENSOURCE-PROVIDER-SPLIT: warn at most once per gateway instance when deprecated 'opensource' alias is resolved. */
  private opensourceAliasWarned = false;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    private readonly llmCost: LLMCostService,
    private readonly langfuse: LangfuseService,
    @Optional() @Inject(MODEL_LIFECYCLE_CATALOG_TOKEN) lifecycleCatalog?: readonly ModelLifecycleEntry[],
    @Optional() @Inject(FederatedInferenceAdapter) private readonly federatedAdapter?: FederatedInferenceAdapter,
  ) {
    this.lifecycleCatalog = lifecycleCatalog ?? MODEL_LIFECYCLE_CATALOG;
    // A MISSING KEY MUST NOT TAKE THE WHOLE SERVER DOWN.
    //
    // The OpenAI SDK throws from its own constructor when apiKey is undefined.
    // Because this runs in a Nest constructor, that throw is not "AI features
    // are unavailable" — it is UndefinedDependencyException at boot and no
    // route is ever mapped. Rotate the key wrong, or deploy to an environment
    // that has not been given it, and the entire API is down.
    //
    // That contradicts everything around it. BYOK below warns and sets a flag;
    // `providerClients` twenty lines down records `configured: !!<each key>`
    // for all six providers precisely so an absent one degrades. Only this line
    // was fatal.
    //
    // Found by app-module-boots.integration.test.ts on the first CI run that
    // ever executed it (run 31319406645): 3303 of 3306 tests passed and the
    // server still would not start. Nothing else in the suite could have said
    // so — every AI test mocks this gateway.
    //
    // The sentinel keeps construction total. It should never reach a request:
    // `configured` is false, so dispatch skips the provider. If something ever
    // bypasses that check the call fails with OpenAI's own 401, which is a
    // recoverable request error rather than a dead process.
    if (keyDisabled() && !ModelGatewayService.keyDisabledAnnounced) {
      // V1-24 (D-17): one boot line per process (the module graph builds more
      // than one gateway), so an operator (and the Release 0 journey) can see the
      // switch reached the server. Dispatch reads the switch per call. The line
      // names the direct provider paths the switch does not cover yet.
      ModelGatewayService.keyDisabledAnnounced = true;
      this.logger.warn(keyDisabledBootLine());
    }
    const openaiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    if (!openaiKey) {
      this.logger.warn(
        'AI_INTEGRATIONS_OPENAI_API_KEY not set — the OpenAI provider will report unconfigured and be skipped during dispatch',
      );
    }
    this.openai = new OpenAI({
      apiKey: openaiKey ?? 'openai-api-key-not-configured',
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });

    this.routingTable = structuredClone(DEFAULT_ROUTING_TABLE);

    const encSecret = process.env.BYOK_ENCRYPTION_SECRET;
    this.byokEncryptionAvailable = !!encSecret;
    if (!encSecret) {
      this.logger.warn('BYOK_ENCRYPTION_SECRET not set — BYOK key storage will be unavailable');
    }
    this.encryptionKey = encSecret
      ? scryptSync(encSecret, 'keyflowos-byok-salt', 32)
      : randomBytes(32);

    this.providerClients.set('openai', {
      configured: !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
    });
    this.providerClients.set('anthropic', {
      configured: !!process.env.ANTHROPIC_API_KEY,
    });
    this.providerClients.set('xai', {
      configured: !!process.env.XAI_API_KEY,
    });
    this.providerClients.set('google', {
      configured: !!(process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY),
    });
    this.providerClients.set('kimi', {
      configured: !!process.env.KIMI_API_KEY,
    });
    this.providerClients.set('native', {
      configured: !!process.env.NATIVE_AI_API_KEY,
    });
    this.providerClients.set('ollama', {
      configured: !!process.env.OLLAMA_BASE_URL || isFederatedAdapterConfigured(this.federatedAdapter),
    });
    this.providerClients.set('openrouter', {
      configured: !!process.env.OPENROUTER_API_KEY,
    });

    for (const provider of ALL_PROVIDERS) {
      this.providerMetrics.set(provider, {
        totalCalls: 0,
        totalErrors: 0,
        latencies: [],
        lastErrorAt: null,
        lastFailureClass: null,
      });
      this.circuitBreakers.set(provider, {
        failures: 0,
        lastFailureAt: null,
        openUntil: null,
      });
    }
  }

  private validateContract(
    rawContent: string,
    contractType: ContractType,
  ): ContractValidationResult {
    try {
      const parsed = JSON.parse(rawContent);
      const validation = validateOutputContract(parsed, contractType);
      if (!validation.valid) {
        this.logger.warn(
          `Output contract [${contractType}] validation failed: ${validation.errors.join(', ')}`,
        );
      }
      return { ...validation, contractType };
    } catch (__nfErr) { logNonFatalError('model-gateway.service', __nfErr);
      return {
        valid: false,
        errors: ['Response is not valid JSON'],
        contractType,
      };
    }
  }

  private encryptSecret(plaintext: string): string {
    const iv = randomBytes(16);
    const cipher = createCipheriv(ModelGatewayService.ENCRYPTION_ALGORITHM, this.encryptionKey, iv);
    let encrypted = cipher.update(plaintext, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  }

  private decryptSecret(ciphertext: string): string {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) return '';
    const [ivHex, authTagHex, encryptedHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = createDecipheriv(ModelGatewayService.ENCRYPTION_ALGORITHM, this.encryptionKey, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  /**
   * Centralized LC-D40a / EG-013 / EG-014 / U05-R1 metered LLM invocation door.
   * Enforces canonical operation identity, pre-credit mechanism authorization,
   * machine-verifiable escalation evidence, and credit quota binding via
   * `MeteredAiGatewayFacade` + unified `authorizeModelInvocation`.
   */
  async completeMetered(
    input: MeteredLlmInvocation<GatewayRequest>,
    creditMeter: AiCreditMeterPort,
  ): Promise<MeteredLlmResult<GatewayResponse>> {
    assertMechanismSelection('MECH:M11', input.llmJustification);
    const trustedBinding = bindTrustedOperation(input.operationId);
    const escalationEvidence = resolveEscalationEvidenceForDoor(
      input.operationId,
      input.request?.messages ?? input.request,
      input.escalationEvidence,
      input.llmJustification,
    );
    const facade = new MeteredAiGatewayFacade<GatewayRequest, GatewayResponse>(
      {
        complete: (req, authorizationGrant) =>
          this.complete({
            ...req,
            operationId: input.operationId,
            trustedBinding,
            escalationEvidence,
            authorizationGrant,
            actorId: input.actorId ?? req.actorId,
            actorAuthority: input.actorAuthority ?? req.actorAuthority,
            llmJustification: input.llmJustification,
          }),
      },
      creditMeter,
    );
    return facade.invoke({ ...input, escalationEvidence });
  }

  async complete(request: GatewayRequest): Promise<GatewayResponse> {
    // V1-24 (D-17): KEY_DISABLED refuses before anything is read or called.
    if (keyDisabled()) throw this.keyDisabledRefusal();

    // U05-R1 Steps 4-11: Unified fail-closed authorization policy (default-deny,
    // DETERMINISTIC_ONLY ban, LLM_DISABLED, ALL_MODEL_EGRESS_DISABLED, modality
    // policy, tenant/actor/operation/inputDigest/evidence binding).
    const inputDigest = computeInputDigest(request.messages);
    const grant = request.authorizationGrant
      ? (() => {
          verifyAuthorizationGrant(request.authorizationGrant, {
            operationId: request.operationId,
            businessId: request.businessId,
            inputDigest,
          });
          return request.authorizationGrant;
        })()
      : authorizeModelInvocation({
          operationId: request.operationId,
          trustedBinding: request.trustedBinding,
          entryPoint: 'gateway.complete',
          businessId: request.businessId,
          actorId: request.actorId,
          actorAuthority: request.actorAuthority,
          inputPayload: request.messages,
          escalationEvidence: request.escalationEvidence,
          llmJustification: request.llmJustification,
        });

    if (!this.routingTableLoaded) {
      await this.loadRoutingConfig();
    }

    const preferences = await this.getPreferences(request.businessId);
    const mode = preferences.aiMode;
    const strategy = this.resolveStrategy(request, mode, preferences);
    const rawCandidates = [strategy.primary, ...strategy.fallbacks];
    const { candidates, primaryDroppedAsRetired, allRetired } =
      this.filterRetiredCandidates(rawCandidates, request);

    if (allRetired) {
      throw this.noProviderAvailable(rawCandidates, preferences, { allRetired: true });
    }

    const budgetCaps = preferences.budgetCaps;
    let spendByProvider: Record<string, number> | undefined;
    let totalSpend: number | undefined;

    if (budgetCaps && this.hasBudgetCaps(budgetCaps)) {
      const spendData = await this.getCurrentMonthSpend(request.businessId);
      spendByProvider = spendData.byProvider;
      totalSpend = spendData.total;
    }

    const budgetFilteredCandidates = this.filterCandidatesByBudget(
      candidates, budgetCaps, spendByProvider, totalSpend,
    );

    let lastError: Error | null = null;
    let fallbackUsed = false;
    let fallbackProvider: AiProvider | undefined;
    let budgetDegraded = false;
    // RR-STRUCTURED-PARSE-INVALID-STATE: every candidate whose answer violated
    // the expected contract. Each was paid for and is costed as 'invalid'; if
    // nothing valid follows, the caller gets them all in one typed 502.
    const violations: ContractViolationAttempt[] = [];

    const effectiveCandidates = budgetFilteredCandidates.length > 0
      ? budgetFilteredCandidates
      : candidates;

    if (budgetFilteredCandidates.length === 0 && candidates.length > 0) {
      if (budgetCaps && this.hasBudgetCaps(budgetCaps) && budgetCaps.enforceHardCap !== false) {
        const capRefusal = this.budgetCapExceeded(request.businessId, budgetCaps, totalSpend);
        traceGatewayAttemptError(this.langfuse, {
          request, provider: candidates[0].provider, model: candidates[0].model, source: 'complete',
          fallbackUsed: false, latencyMs: 0, errorCode: 'AI_BUDGET_CAP_EXCEEDED',
          errorMessage: 'Monthly AI budget cap exceeded',
        });
        throw capRefusal;
      }
      this.logger.warn(
        `All providers over budget for business ${request.businessId}, allowing request with degraded routing (enforceHardCap=false)`,
      );
      budgetDegraded = true;
    }

    const traceId = randomBytes(16).toString('hex');
    let attemptIndex = 0;

    for (let i = 0; i < effectiveCandidates.length; i++) {
      const candidate = effectiveCandidates[i];

      if (!this.isProviderAvailable(candidate.provider, preferences)) {
        continue;
      }

      if (i > 0 || primaryDroppedAsRetired || (budgetDegraded && candidate !== candidates[0])) {
        fallbackUsed = true;
        fallbackProvider = candidate.provider;
        this.logger.warn(
          `Falling back to ${candidate.provider}/${candidate.model} for ${request.taskCategory} (business: ${request.businessId})`,
        );
      }

      const currentAttempt = attemptIndex++;
      const attemptStartMs = Date.now();
      try {
        const result = await this.executeWithRetries(
          request,
          candidate.provider,
          candidate.model,
          preferences,
          grant,
          inputDigest,
        );

        const response: GatewayResponse = {
          ...result,
          fallbackUsed,
          fallbackProvider,
        };

        if (request.expectedContract) {
          const contentToValidate = response.toolCalls?.length
            ? response.toolCalls[0]?.function?.arguments
            : response.content;

          // Empty output is a violation too: a request that named a contract
          // never returns nothing as success.
          response.contractValidation = contentToValidate
            ? this.validateContract(contentToValidate, request.expectedContract)
            : { valid: false, errors: ['Response is empty'], contractType: request.expectedContract };

          if (!response.contractValidation.valid) {
            const errors = response.contractValidation.errors;
            this.logger.error(
              `Contract [${request.expectedContract}] enforcement failed for ${request.taskCategory} (${candidate.provider}/${response.model}): ${errors.join('; ')}`,
            );
            // The call was made and paid for: record it as invalid before moving on.
            this.recordCostFromResponse(request, response, {
              outputState: 'invalid',
              contractErrors: errors,
              traceId,
              attemptIndex: currentAttempt,
              outcome: 'contract_violation',
            }).catch(
              (err: unknown) => {
                this.logger.warn(`Failed to record LLM cost: ${err instanceof Error ? err.message : String(err)}`);
              },
            );
            // A violation is the model's answer, not the provider's health: it never counts toward a circuit,
            // and the call was already counted by recordProviderSuccess inside executeWithRetries.
            this.recordContractViolation(candidate.provider, preferences);
            violations.push({ provider: candidate.provider, model: response.model, errors });
            continue;
          }
          response.outputState = violations.length > 0 ? 'valid_after_fallback' : 'valid';
        } else {
          response.outputState = 'unchecked';
        }

        this.recordCostFromResponse(request, response, {
          outputState: response.outputState,
          traceId,
          attemptIndex: currentAttempt,
          outcome: 'ok',
        }).catch((err: unknown) => {
          this.logger.warn(`Failed to record LLM cost: ${err instanceof Error ? err.message : String(err)}`);
        });

        return response;
      } catch (err: any) {
        // U05-R1 Step 12: NEVER fall back to another provider after a constitutional policy denial.
        if (isConstitutionalPolicyDenial(err)) {
          throw err;
        }
        lastError = err as Error;
        const failureClass = classifyProviderFailure(err);
        traceGatewayAttemptError(this.langfuse, {
          request, provider: candidate.provider, model: candidate.model, source: 'complete',
          fallbackUsed, latencyMs: Date.now() - attemptStartMs, errorCode: failureClass,
          traceId, attemptIndex: currentAttempt,
        });
        this.logger.error(
          `Provider ${candidate.provider}/${candidate.model} failed: ${lastError.message}`,
        );
      }
    }

    if (violations.length > 0 && request.expectedContract) {
      // Nothing valid came back and at least one candidate answered badly: a
      // typed 502, not the last provider's error, so the caller can tell a
      // model that answered wrongly from a provider that did not answer.
      // The detail names the other candidate's failure class only: the body is
      // client-facing, and a provider's message can carry hosts, response
      // bodies or key fragments (the full text is in the error log above).
      throw new AiContractViolationError(
        request.expectedContract,
        violations,
        lastError ? `another candidate failed with a provider error (${classifyProviderFailure(lastError)})` : undefined,
      );
    }
    const finalError = lastError || this.noProviderAvailable(rawCandidates, preferences);
    const primary = candidates[0] ?? rawCandidates[0];
    if (primary && attemptIndex === 0) {
      traceGatewayAttemptError(this.langfuse, {
        request, provider: primary.provider, model: primary.model, source: 'complete',
        fallbackUsed, latencyMs: 0, errorCode: finalError.name || 'LLM_DISPATCH_FAILED',
        errorMessage: (finalError.message || 'LLM dispatch failed').slice(0, 200),
        traceId, attemptIndex: 0,
      });
    }
    throw finalError;
  }

  /**
   * L4-P3 (LC-D56): Fail-closed HTTP 402 admission refusal when a business's
   * configured monthly AI budget cap is reached and no under-budget provider
   * remains. Thrown before any provider SDK call is made.
   */
  private budgetCapExceeded(
    businessId: string,
    budgetCaps: BudgetCaps,
    totalSpend?: number,
  ): HttpException {
    const spent = Number.isFinite(totalSpend) ? Number(totalSpend!.toFixed(4)) : null;
    const cap = budgetCaps.monthlyOverall ?? null;
    const message =
      cap !== null && spent !== null
        ? `AI monthly budget cap ($${cap}) exceeded (spent: $${spent.toFixed(4)}). Increase your budget cap in Settings -> AI to continue.`
        : 'AI monthly provider budget cap exceeded for all available providers. Increase your budget cap in Settings -> AI to continue.';
    this.logger.warn(`L4-P3 hard budget cap refusal for business ${businessId}: ${message}`);
    return new HttpException(
      {
        statusCode: 402,
        code: 'AI_BUDGET_CAP_EXCEEDED',
        service: 'ai',
        message,
        totalSpend: spent,
        monthlyOverall: cap,
        error: 'Payment Required',
      },
      402,
    );
  }

  /**
   * The structured 503 for a dispatch that found nothing to call (R0-07). The
   * message keeps its old prefix, 'No AI providers available', for log readers.
   */
  private noProviderAvailable(
    candidates: Array<{ provider: AiProvider }>,
    preferences: AiPreferences,
    options: { allRetired?: boolean } = {},
  ): ServiceUnavailableException {
    const code: AiUnavailableCode =
      options.allRetired || candidates.some((c) => this.isProviderConfigured(c.provider, preferences))
        ? 'provider_unavailable'
        : 'provider_not_configured';
    const message = options.allRetired
      ? 'No AI providers available: every candidate model is retired'
      : code === 'provider_not_configured'
        ? 'No AI providers available: no AI provider is configured for this deployment or business'
        : 'No AI providers available: every configured AI provider is temporarily unavailable';
    return new ServiceUnavailableException({ code, service: 'ai', message, error: 'Service Unavailable' });
  }

  /**
   * V1-24 (D-17): the refusal of a dispatch made while KEY_DISABLED is set. The
   * R0-07 structured 503 with code provider_not_configured (see AiDisabledReason
   * for why the code is reused) and reason 'key_disabled'; the message keeps the
   * 'No AI providers available' prefix for log readers.
   */
  private keyDisabledRefusal(): ServiceUnavailableException {
    return keyDisabledRefusal();
  }

  private async recordCostFromResponse(
    request: GatewayRequest,
    response: GatewayResponse,
    outcome: { outputState: GatewayOutputState | 'invalid'; contractErrors?: string[] } & GatewayTraceMeta = {
      outputState: 'unchecked',
    },
  ): Promise<void> {
    // Trace FIRST, then cost. recordCost() awaits a DB write that can reject
    // (e.g. a database outage) — and that is precisely when we most want the
    // trace. Emitting it before the await means a cost-write failure, caught by
    // this method's outer .catch, can never swallow the trace with it.
    traceGatewayAttemptUsage(this.langfuse, {
      request, provider: response.provider, model: response.model, source: 'complete',
      fallbackUsed: response.fallbackUsed, latencyMs: response.latencyMs,
      promptTokens: response.usage.promptTokens, completionTokens: response.usage.completionTokens,
      totalTokens: response.usage.totalTokens, totalCost: response.usage.estimatedCost,
      traceId: outcome.traceId, attemptIndex: outcome.attemptIndex,
      outcome: outcome.outcome ?? (outcome.outputState === 'invalid' ? 'contract_violation' : 'ok'),
      outputStrategy: response.outputStrategy ?? null,
    });

    const respCosts = computeTokenCost(response.model, {
      promptTokens: response.usage.promptTokens,
      completionTokens: response.usage.completionTokens,
      cachedPromptTokens: response.usage.cachedPromptTokens,
      cacheWriteTokens: response.usage.cacheWriteTokens,
    });

    await this.llmCost.recordCost({
      businessId: request.businessId,
      sessionId: null,
      provider: response.provider,
      model: response.model,
      taskCategory: request.taskCategory,
      promptTokens: response.usage.promptTokens,
      completionTokens: response.usage.completionTokens,
      totalTokens: response.usage.totalTokens,
      inputCost: respCosts.inputCost,
      outputCost: respCosts.outputCost,
      totalCost: response.usage.estimatedCost,
      latencyMs: response.latencyMs,
      fallbackUsed: response.fallbackUsed,
      metadata: {
        contractType: request.expectedContract,
        outputState: outcome.outputState,
        ...(typeof response.usage.cachedPromptTokens === 'number'
          ? { cachedPromptTokens: response.usage.cachedPromptTokens }
          : {}),
        ...(typeof response.usage.cacheWriteTokens === 'number'
          ? { cacheWriteTokens: response.usage.cacheWriteTokens }
          : {}),
        ...(response.outputStrategy ? { outputStrategy: response.outputStrategy } : {}),
        ...(response.contentParse ? { contentParse: response.contentParse } : {}),
        ...(outcome.contractErrors ? { contractErrors: outcome.contractErrors } : {}),
      },
    });
  }

  private async recordCostFromStream(
    request: GatewayRequest,
    provider: AiProvider,
    model: string,
    usage: NonNullable<StreamChunk['usage']>,
    latencyMs: number,
    fallbackUsed: boolean,
    traceMeta?: GatewayTraceMeta,
  ): Promise<void> {
    // Trace before the cost write, for the same reason as the buffered path: a
    // recordCost() rejection must not take the trace down with it.
    traceGatewayAttemptUsage(this.langfuse, {
      request, provider, model, source: 'stream', fallbackUsed, latencyMs,
      promptTokens: usage.promptTokens, completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens, totalCost: usage.estimatedCost,
      traceId: traceMeta?.traceId, attemptIndex: traceMeta?.attemptIndex, outcome: traceMeta?.outcome ?? 'ok',
    });

    const streamCosts = computeTokenCost(model, {
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      cachedPromptTokens: usage.cachedPromptTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
    });

    await this.llmCost.recordCost({
      businessId: request.businessId,
      sessionId: null,
      provider,
      model,
      taskCategory: request.taskCategory,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      inputCost: streamCosts.inputCost,
      outputCost: streamCosts.outputCost,
      totalCost: usage.estimatedCost,
      latencyMs,
      fallbackUsed,
      metadata: {
        source: 'stream',
        contractType: request.expectedContract,
        ...(typeof usage.cachedPromptTokens === 'number'
          ? { cachedPromptTokens: usage.cachedPromptTokens }
          : {}),
        ...(typeof usage.cacheWriteTokens === 'number'
          ? { cacheWriteTokens: usage.cacheWriteTokens }
          : {}),
      },
    });
  }

  async *streamComplete(request: GatewayRequest): AsyncGenerator<StreamChunk> {
    // V1-24 (D-17): the same refusal complete() throws, as one error chunk, before
    // anything is read or called. AiUsageService.trackAndStream writes no usage
    // row for a stream that ends on a coded refusal chunk (V1-24b, SEC-V124-2).
    if (keyDisabled()) {
      const refusal = this.keyDisabledRefusal();
      const body = refusal.getResponse() as { code: AiUnavailableCode; reason: AiDisabledReason };
      yield { type: 'error', error: refusal.message, code: body.code, reason: body.reason };
      return;
    }

    // U05-R1 Steps 4-11: Enforce the EXACT SAME unified fail-closed authorization
    // policy on streaming completions (default-deny, DETERMINISTIC_ONLY ban,
    // LLM_DISABLED, ALL_MODEL_EGRESS_DISABLED, modality/entrypoint allowlist,
    // tenant/actor/operation/inputDigest/evidence binding).
    const inputDigest = computeInputDigest(request.messages);
    const grant = request.authorizationGrant
      ? (() => {
          verifyAuthorizationGrant(request.authorizationGrant, {
            operationId: request.operationId,
            businessId: request.businessId,
            inputDigest,
          });
          return request.authorizationGrant;
        })()
      : authorizeModelInvocation({
          operationId: request.operationId,
          trustedBinding: request.trustedBinding,
          entryPoint: 'gateway.streamComplete',
          expectedModality: 'llm',
          businessId: request.businessId,
          actorId: request.actorId,
          actorAuthority: request.actorAuthority,
          inputPayload: request.messages,
          escalationEvidence: request.escalationEvidence,
          llmJustification: request.llmJustification,
        });

    if (!this.routingTableLoaded) {
      await this.loadRoutingConfig();
    }

    const preferences = await this.getPreferences(request.businessId);
    const mode = preferences.aiMode;
    const strategy = this.resolveStrategy(request, mode, preferences);
    const rawCandidates = [strategy.primary, ...strategy.fallbacks];
    const { candidates, primaryDroppedAsRetired, allRetired } =
      this.filterRetiredCandidates(rawCandidates, request);

    if (allRetired) {
      const refusal = this.noProviderAvailable(rawCandidates, preferences, { allRetired: true });
      const body = refusal.getResponse() as { code: AiUnavailableCode };
      yield {
        type: 'error',
        error: refusal.message,
        code: body.code,
        fallbackUsed: false,
        fallbackProvider: undefined,
      };
      return;
    }

    const budgetCaps = preferences.budgetCaps;
    let spendByProvider: Record<string, number> | undefined;
    let totalSpend: number | undefined;

    if (budgetCaps && this.hasBudgetCaps(budgetCaps)) {
      const spendData = await this.getCurrentMonthSpend(request.businessId);
      spendByProvider = spendData.byProvider;
      totalSpend = spendData.total;
    }

    const budgetFilteredCandidates = this.filterCandidatesByBudget(
      candidates, budgetCaps, spendByProvider, totalSpend,
    );

    const effectiveCandidates = budgetFilteredCandidates.length > 0
      ? budgetFilteredCandidates
      : candidates;

    if (budgetFilteredCandidates.length === 0 && candidates.length > 0) {
      if (budgetCaps && this.hasBudgetCaps(budgetCaps) && budgetCaps.enforceHardCap !== false) {
        const capRefusal = this.budgetCapExceeded(request.businessId, budgetCaps, totalSpend);
        traceGatewayAttemptError(this.langfuse, {
          request, provider: candidates[0].provider, model: candidates[0].model, source: 'stream',
          fallbackUsed: false, latencyMs: 0, errorCode: 'AI_BUDGET_CAP_EXCEEDED',
          errorMessage: 'Monthly AI budget cap exceeded',
        });
        yield {
          type: 'error',
          error: capRefusal.message,
          code: 'ai_budget_cap_exceeded',
          fallbackUsed: false,
          fallbackProvider: undefined,
        };
        return;
      }
      this.logger.warn(
        `All providers over budget for streaming business ${request.businessId}, allowing request with degraded routing (enforceHardCap=false)`,
      );
    }

    let lastError: Error | null = null;
    let fallbackUsed = false;
    let fallbackProvider: AiProvider | undefined;
    const traceId = randomBytes(16).toString('hex');
    let attemptIndex = 0;

    for (let i = 0; i < effectiveCandidates.length; i++) {
      const candidate = effectiveCandidates[i];

      if (!this.isProviderAvailable(candidate.provider, preferences)) {
        continue;
      }

      if (i > 0 || primaryDroppedAsRetired || (budgetFilteredCandidates.length === 0 && candidate !== candidates[0])) {
        fallbackUsed = true;
        fallbackProvider = candidate.provider;
        this.logger.warn(
          `Stream falling back to ${candidate.provider}/${candidate.model} for ${request.taskCategory} (business: ${request.businessId})`,
        );
      }

      // RR-STREAM-ERROR-NO-EFFECTS (D-261): once a chunk of this candidate has
      // reached the consumer, its failure ends the stream; the next candidate is
      // tried only while nothing has been yielded, so no second answer is spliced
      // onto a partial one and no tool deltas of two providers mix.
      let yieldedFromCandidate = false;
      const currentAttempt = attemptIndex++;
      const startTime = Date.now();
      try {
        const stream = this.callProviderStream(
          request,
          candidate.provider,
          candidate.model,
          preferences,
          grant,
          inputDigest,
        );
        let lastUsageChunk: StreamChunk | undefined;

        for await (const chunk of stream) {
          const enriched = {
            ...chunk,
            provider: candidate.provider,
            model: candidate.model,
            fallbackUsed,
            fallbackProvider,
          };

          if (enriched.type === 'usage' && enriched.usage) {
            lastUsageChunk = enriched;
          }

          yieldedFromCandidate = true;
          yield enriched;
        }

        const latencyMs = Date.now() - startTime;
        recordModelProviderSuccess(grant, candidate.provider);
        this.recordProviderSuccess(candidate.provider, latencyMs, preferences);

        const usage = lastUsageChunk?.usage ?? {
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCost: 0,
        };

        if (!lastUsageChunk) {
          yield {
            type: 'usage',
            usage,
            provider: candidate.provider,
            model: candidate.model,
            fallbackUsed,
            fallbackProvider,
          };
        }

        this.recordCostFromStream(request, candidate.provider, candidate.model, usage, latencyMs, fallbackUsed, {
          traceId,
          attemptIndex: currentAttempt,
          outcome: 'ok',
        }).catch((err: unknown) => {
          this.logger.warn(`Failed to record stream LLM cost: ${err instanceof Error ? err.message : String(err)}`);
        });

        return;
      } catch (err: any) {
        // U05-R1 Step 12: NEVER fall back past a constitutional policy denial.
        if (isConstitutionalPolicyDenial(err)) {
          throw err;
        }
        lastError = err as Error;
        const failureClass = classifyProviderFailure(err);
        this.recordProviderError(candidate.provider, preferences, failureClass);
        traceGatewayAttemptError(this.langfuse, {
          request, provider: candidate.provider, model: candidate.model, source: 'stream',
          fallbackUsed, latencyMs: Date.now() - startTime, errorCode: failureClass,
          traceId, attemptIndex: currentAttempt,
        });
        this.logger.error(
          `Stream provider ${candidate.provider}/${candidate.model} failed (${failureClass}): ${lastError.message}`,
        );
        if (yieldedFromCandidate) {
          // Review SEC-C: the member is told the provider and the error class
          // only; the provider's message stays in the log line above.
          const errorClass = /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(lastError?.name ?? '') ? lastError.name : 'Error';
          const errorType = lastError instanceof ProviderStreamError ? `: ${lastError.providerErrorType}` : '';
          yield {
            type: 'error',
            error: `The ${candidate.provider} stream failed part-way (${errorClass}${errorType})`,
            provider: candidate.provider,
            model: candidate.model,
            fallbackUsed,
            fallbackProvider,
          };
          return;
        }
      }
    }

    if (lastError) {
      yield { type: 'error', error: lastError.message, fallbackUsed, fallbackProvider };
      return;
    }
    // Nothing was dispatched: the same refusal complete() throws, as a chunk.
    const refusal = this.noProviderAvailable(rawCandidates, preferences);
    const body = refusal.getResponse() as { code: AiUnavailableCode };
    yield {
      type: 'error',
      error: refusal.message,
      code: body.code,
      fallbackUsed,
      fallbackProvider,
    };
  }

  private async *callProviderStream(
    request: GatewayRequest,
    provider: AiProvider,
    model: string,
    preferences: AiPreferences,
    grant: ModelAuthorizationGrant,
    inputDigest: string,
  ): AsyncGenerator<StreamChunk> {
    // U05-R1 Step 12: Re-verify sealed authorization grant & live kill switches
    // immediately before EVERY provider stream attempt (including fallbacks).
    verifyAuthorizationGrant(grant, {
      operationId: request.operationId,
      businessId: request.businessId,
      inputDigest,
    });

    if (isModelRetired(provider, model, this.getLifecycleCatalog())) {
      throw new ServiceUnavailableException({
        code: 'provider_unavailable' as AiUnavailableCode,
        service: 'ai',
        message: `No AI providers available: model ${provider}/${model} is retired`,
        error: 'Service Unavailable',
      });
    }

    recordModelProviderAttempt(grant, provider);
    const normalizedMessages = this.normalizeMessages(request.messages, provider);

    switch (provider) {
      case 'openai':
        yield* this.streamOpenAi(normalizedMessages, model, request, preferences.byokOpenai);
        break;
      case 'anthropic':
        yield* this.streamAnthropic(normalizedMessages, model, request, preferences.byokAnthropic);
        break;
      case 'xai':
        yield* this.streamXai(normalizedMessages, model, request, preferences.byokXai);
        break;
      case 'kimi':
        yield* this.streamKimi(normalizedMessages, model, request, preferences.byokKimi);
        break;
      case 'google':
        yield* this.streamGoogle(normalizedMessages, model, request, preferences.byokGoogle);
        break;
      case 'native':
        yield* this.streamNative(normalizedMessages, model, request, preferences.byokNative);
        break;
      case 'ollama':
        yield* this.streamOllama(normalizedMessages, model, request);
        break;
      case 'openrouter':
        yield* this.streamOpenRouter(normalizedMessages, model, request);
        break;
      case 'opensource': {
        const resolved = this.resolveOpensourceAlias('opensource', 'stream');
        if (resolved === 'openrouter') {
          yield* this.streamOpenRouter(normalizedMessages, model, request);
        } else {
          yield* this.streamOllama(normalizedMessages, model, request);
        }
        break;
      }
      default:
        throw new Error(`Unsupported provider: ${provider}`);
    }
  }

  private async *streamOpenAi(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): AsyncGenerator<StreamChunk> {
    const client = byokKey ? new OpenAI({ apiKey: byokKey }) : this.openai;

    const preparedFormat = prepareProviderResponseFormat('openai', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools as OpenAI.Chat.Completions.ChatCompletionTool[];
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const stream = await client.chat.completions.create(params);

    // FU-OPENAI-FINISH-REASON (D-261): a clean close without any non-empty
    // choice.finish_reason is a truncated stream, not a finished one.
    let sawFinishReason = false;
    let pendingUsage: StreamChunk['usage'] | undefined;

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      const finishReason = choice?.finish_reason;
      if (typeof finishReason === 'string' && finishReason.trim().length > 0) {
        sawFinishReason = true;
      }

      const delta = choice?.delta;

      if (delta?.content) {
        yield { type: 'content_delta', content: delta.content };
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          yield {
            type: 'tool_call_delta',
            toolCall: {
              index: tc.index,
              id: tc.id,
              name: tc.function?.name,
              argumentsDelta: tc.function?.arguments,
            },
          };
        }
      }

      if (chunk.usage) {
        const promptTokens = chunk.usage.prompt_tokens ?? 0;
        const completionTokens = chunk.usage.completion_tokens ?? 0;
        const cachedPromptTokens = (chunk.usage as { prompt_tokens_details?: { cached_tokens?: number } })
          .prompt_tokens_details?.cached_tokens;
        const { totalCost: estimatedCost } = computeTokenCost(model, {
          promptTokens,
          completionTokens,
          cachedPromptTokens,
        });

        pendingUsage = {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          ...(typeof cachedPromptTokens === 'number' && cachedPromptTokens > 0 ? { cachedPromptTokens } : {}),
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          costStatus: costStatusFor(model),
        };
      }
    }

    if (!sawFinishReason) {
      throw new ProviderStreamError('stream_ended_without_finish_reason', 'openai stream ended early');
    }

    if (pendingUsage) {
      yield { type: 'usage', usage: pendingUsage };
    }

    yield { type: 'done' };
  }

  private async *streamAnthropic(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): AsyncGenerator<StreamChunk> {
    const apiKey = byokKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error('Anthropic API key not configured');

    const preparedFormat = prepareProviderResponseFormat('anthropic', messages, request.responseFormat);
    const { systemPrompt, messages: mergedMessages } = this.buildAnthropicMessages(preparedFormat.messages);

    const body: Record<string, unknown> = {
      model,
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      messages: mergedMessages,
      stream: true,
    };

    if (systemPrompt) {
      body.system =
        systemPrompt.length >= ANTHROPIC_CACHE_MIN_CHARS
          ? [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }]
          : systemPrompt;
    }

    // Mirrors callAnthropic. Without this the streaming path — which is the one
    // the live chat uses — sent no tools at all, so any failover to Anthropic
    // quietly turned KEY into a chatbot that could describe an action and never
    // take one. Under anthropic-version 2023-06-01, omitting `tools` and
    // `tool_choice` when toolChoice === 'none' guarantees no tool invocation.
    if (request.tools && request.tools.length > 0 && request.toolChoice !== 'none') {
      body.tools = request.tools.map((t, idx) => ({
        name: t.function.name,
        description: t.function.description || '',
        input_schema: this.buildAnthropicToolSchema(t),
        ...(idx === request.tools!.length - 1 ? { cache_control: { type: 'ephemeral' } } : {}),
      }));
      if (request.toolChoice === 'auto') {
        body.tool_choice = { type: 'auto' };
      } else if (request.toolChoice === 'required') {
        body.tool_choice = { type: 'any' };
      } else if (typeof request.toolChoice === 'object' && request.toolChoice?.function?.name) {
        body.tool_choice = { type: 'tool', name: request.toolChoice.function.name };
      }
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new ProviderHttpError('anthropic', response.status, `Anthropic streaming API error (${response.status}): ${errorText}`);
    }

    if (!response.body) {
      throw new Error('Anthropic streaming response has no body');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let outputTokens = 0;
    // RR-STREAM-ERROR-NO-EFFECTS review SEC-A: an SSE error event (e.g.
    // overloaded_error mid-stream) and a close before message_stop are a
    // failed stream, not a finished one.
    let sawMessageStop = false;
    let sawErrorEvent = false;
    let streamErrorEvent: { type?: unknown; message?: unknown } = {};

    try {
      while (true) {
        const { done, value } = await reader.read();
        // Delta review: a last frame with no trailing newline is still read.
        if (done && !buffer) break;

        buffer += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = done ? '' : lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;

            try {
              const event = JSON.parse(jsonStr);

              if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
                yield { type: 'content_delta', content: event.delta.text };
              }

              // TOOL CALLS. This stream previously parsed only text_delta, and
              // the request body sent no `tools` at all — while the
              // non-streaming callAnthropic did. Since the live chat IS the
              // streaming path, every turn that failed over to Anthropic
              // silently lost all 118 tools: KEY answered warmly and performed
              // nothing, which reads as success.
              //
              // Sending tools without parsing the response would have been
              // worse than either — the model would decide to act and the
              // decision would be dropped on the floor. Both halves are here.
              //
              // Anthropic emits a tool call across three events: a
              // content_block_start carrying id and name, a run of
              // input_json_delta fragments carrying the arguments as partial
              // JSON, and a content_block_stop. `index` is the block index,
              // which is what the consumer reassembles on.
              if (
                event.type === 'content_block_start' &&
                event.content_block?.type === 'tool_use'
              ) {
                yield {
                  type: 'tool_call_delta',
                  toolCall: {
                    index: event.index ?? 0,
                    id: event.content_block.id,
                    name: event.content_block.name,
                    argumentsDelta: '',
                  },
                };
              }

              if (
                event.type === 'content_block_delta' &&
                event.delta?.type === 'input_json_delta'
              ) {
                yield {
                  type: 'tool_call_delta',
                  toolCall: {
                    index: event.index ?? 0,
                    argumentsDelta: event.delta.partial_json ?? '',
                  },
                };
              }

              if (event.type === 'message_start' && event.message?.usage) {
                inputTokens = event.message.usage.input_tokens ?? 0;
                cacheReadTokens = event.message.usage.cache_read_input_tokens ?? 0;
                cacheWriteTokens = event.message.usage.cache_creation_input_tokens ?? 0;
              }

              if (event.type === 'message_delta' && event.usage) {
                outputTokens = event.usage.output_tokens ?? 0;
              }

              if (event.type === 'message_stop') sawMessageStop = true;
              if (event.type === 'error') {
                sawErrorEvent = true;
                streamErrorEvent = event.error && typeof event.error === 'object' ? event.error : {};
              }
            } catch (__nfErr) { logNonFatalError('model-gateway.service', __nfErr);
              /* intentionally empty */
            }
            if (sawErrorEvent) {
              // Provider text, logged on one bounded line (delta review).
              const oneLine = (v: unknown, max: number) =>
                Array.from(String(v ?? '').slice(0, max), (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('');
              this.logger.warn(
                `Anthropic stream error event (${oneLine(streamErrorEvent.type, 64)}): ${oneLine(streamErrorEvent.message, 300)}`,
              );
              throw new ProviderStreamError(streamErrorEvent.type, 'Anthropic stream error event');
            }
          }
        }
        if (done) break;
      }
    } finally {
      reader.releaseLock();
    }

    if (!sawMessageStop) {
      throw new ProviderStreamError('stream_ended_without_message_stop', 'Anthropic stream ended early');
    }

    const promptTokens = inputTokens + cacheReadTokens + cacheWriteTokens;
    const totalTokens = promptTokens + outputTokens;
    const { totalCost: estimatedCost } = computeTokenCost(model, {
      promptTokens,
      completionTokens: outputTokens,
      cachedPromptTokens: cacheReadTokens,
      cacheWriteTokens,
    });

    yield {
      type: 'usage',
      usage: {
        promptTokens,
        completionTokens: outputTokens,
        totalTokens,
        ...(cacheReadTokens > 0 ? { cachedPromptTokens: cacheReadTokens } : {}),
        ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };

    yield { type: 'done' };
  }

  private async *streamXai(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): AsyncGenerator<StreamChunk> {
    const apiKey = byokKey || process.env.XAI_API_KEY;
    if (!apiKey) throw new Error('xAI API key not configured');

    const client = new OpenAI({
      apiKey,
      baseURL: 'https://api.x.ai/v1',
    });

    const preparedFormat = prepareProviderResponseFormat('xai', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const stream = await client.chat.completions.create(params);

    let sawFinishReason = false;
    let pendingUsage: StreamChunk['usage'] | undefined;

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      const finishReason = choice?.finish_reason;
      if (typeof finishReason === 'string' && finishReason.trim().length > 0) {
        sawFinishReason = true;
      }

      const delta = choice?.delta;

      if (delta?.content) {
        yield { type: 'content_delta', content: delta.content };
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          yield {
            type: 'tool_call_delta',
            toolCall: {
              index: tc.index,
              id: tc.id,
              name: tc.function?.name,
              argumentsDelta: tc.function?.arguments,
            },
          };
        }
      }

      if (chunk.usage) {
        const promptTokens = chunk.usage.prompt_tokens ?? 0;
        const completionTokens = chunk.usage.completion_tokens ?? 0;
        const costs = priceFor(model);
        const estimatedCost =
          (promptTokens / 1000) * costs.input +
          (completionTokens / 1000) * costs.output;

        pendingUsage = {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          costStatus: costStatusFor(model),
        };
      }
    }

    if (!sawFinishReason) {
      throw new ProviderStreamError('stream_ended_without_finish_reason', 'xai stream ended early');
    }

    if (pendingUsage) {
      yield { type: 'usage', usage: pendingUsage };
    }

    yield { type: 'done' };
  }

  private async *streamKimi(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): AsyncGenerator<StreamChunk> {
    const apiKey = byokKey || process.env.KIMI_API_KEY;
    if (!apiKey) throw new Error('Kimi API key not configured');

    const client = new OpenAI({
      apiKey,
      baseURL: 'https://api.moonshot.cn/v1',
    });

    const preparedFormat = prepareProviderResponseFormat('kimi', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const stream = await client.chat.completions.create(params);

    let sawFinishReason = false;
    let pendingUsage: StreamChunk['usage'] | undefined;

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      const finishReason = choice?.finish_reason;
      if (typeof finishReason === 'string' && finishReason.trim().length > 0) {
        sawFinishReason = true;
      }

      const delta = choice?.delta;

      if (delta?.content) {
        yield { type: 'content_delta', content: delta.content };
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          yield {
            type: 'tool_call_delta',
            toolCall: {
              index: tc.index,
              id: tc.id,
              name: tc.function?.name,
              argumentsDelta: tc.function?.arguments,
            },
          };
        }
      }

      if (chunk.usage) {
        const promptTokens = chunk.usage.prompt_tokens ?? 0;
        const completionTokens = chunk.usage.completion_tokens ?? 0;
        const costs = priceFor(model);
        const estimatedCost =
          (promptTokens / 1000) * costs.input +
          (completionTokens / 1000) * costs.output;

        pendingUsage = {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          costStatus: costStatusFor(model),
        };
      }
    }

    if (!sawFinishReason) {
      throw new ProviderStreamError('stream_ended_without_finish_reason', 'kimi stream ended early');
    }

    if (pendingUsage) {
      yield { type: 'usage', usage: pendingUsage };
    }

    yield { type: 'done' };
  }

  private async *streamNative(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): AsyncGenerator<StreamChunk> {
    // Validate the URL FIRST. Reaching this point without one is the real
    // misconfiguration, and it is what the throw below names.
    const baseURL = process.env.KEYFLOW_NATIVE_AI_URL || process.env.NATIVE_AI_BASE_URL;
    if (!baseURL) throw new Error('Native AI base URL not configured');

    // A self-hosted native endpoint may legitimately require no key, and
    // isProviderAvailable() treats a bare KEYFLOW_NATIVE_AI_URL as configured.
    // Throwing on a missing key here contradicted that and broke keyless
    // self-hosted setups outright — the placeholder was load-bearing for them,
    // not merely sloppy. Since a URL is now proven present, an absent key means
    // "this endpoint does not want one" rather than "nobody configured this".
    const apiKey = byokKey || process.env.NATIVE_AI_API_KEY || 'no-key-required';

    const client = new OpenAI({
      apiKey,
      baseURL,
    });

    yield* this.streamOpenAiCompatDirect(client, 'native', messages, model, request);
  }

  private async *streamOllama(messages: GatewayMessage[], model: string, request: GatewayRequest): AsyncGenerator<StreamChunk> {
    if (isFederatedAdapterConfigured(this.federatedAdapter)) {
      yield* streamViaFederatedAdapter(this.federatedAdapter, messages, model, request);
      return;
    }
    const baseURL = normalizeOllamaV1BaseUrl();
    if (!baseURL) throw new Error('Ollama AI provider not configured (OLLAMA_BASE_URL)');
    const resolvedModel = resolveOllamaModelForDispatch(model);
    const client = new OpenAI({ apiKey: 'ollama', baseURL });
    yield* streamOllamaWithToolsRetry(request, (req) => this.streamOpenAiCompatDirect(client, 'ollama', messages, resolvedModel, req));
  }

  private async *streamOpenRouter(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
  ): AsyncGenerator<StreamChunk> {
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    if (!openrouterKey) {
      throw new Error('OpenRouter AI provider not configured (OPENROUTER_API_KEY)');
    }
    const client = new OpenAI({
      apiKey: openrouterKey,
      baseURL: 'https://openrouter.ai/api/v1',
    });
    yield* this.streamOpenAiCompatDirect(client, 'openrouter', messages, model, request);
  }

  private async *streamOpenAiCompatDirect(
    client: OpenAI,
    providerLabel: 'native' | 'ollama' | 'openrouter',
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
  ): AsyncGenerator<StreamChunk> {

    const preparedFormat = prepareProviderResponseFormat(providerLabel, messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const stream = await client.chat.completions.create(params);

    let sawFinishReason = false;
    let pendingUsage: StreamChunk['usage'] | undefined;

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      const finishReason = choice?.finish_reason;
      if (typeof finishReason === 'string' && finishReason.trim().length > 0) {
        sawFinishReason = true;
      }

      const delta = choice?.delta;

      if (delta?.content) {
        yield { type: 'content_delta', content: delta.content };
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          yield {
            type: 'tool_call_delta',
            toolCall: {
              index: tc.index,
              id: tc.id,
              name: tc.function?.name,
              argumentsDelta: tc.function?.arguments,
            },
          };
        }
      }

      if (chunk.usage) {
        const promptTokens = chunk.usage.prompt_tokens ?? 0;
        const completionTokens = chunk.usage.completion_tokens ?? 0;
        const costs = priceFor(model);
        const estimatedCost =
          (promptTokens / 1000) * costs.input +
          (completionTokens / 1000) * costs.output;

        pendingUsage = {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          costStatus: costStatusFor(model),
        };
      }
    }

    if (!sawFinishReason) {
      throw new ProviderStreamError('stream_ended_without_finish_reason', `${providerLabel} stream ended early`);
    }

    if (pendingUsage) {
      yield { type: 'usage', usage: pendingUsage };
    }

    yield { type: 'done' };
  }

  private hasBudgetCaps(caps?: BudgetCaps): boolean {
    if (!caps) return false;
    return !!(caps.monthlyOverall || caps.monthlyOpenai || caps.monthlyAnthropic || caps.monthlyXai || caps.monthlyKimi);
  }

  private getProviderBudgetCap(provider: AiProvider, caps?: BudgetCaps): number | undefined {
    if (!caps) return undefined;
    switch (provider) {
      case 'openai': return caps.monthlyOpenai;
      case 'anthropic': return caps.monthlyAnthropic;
      case 'xai': return caps.monthlyXai;
      case 'kimi': return caps.monthlyKimi;
      default: return undefined;
    }
  }

  private filterCandidatesByBudget(
    candidates: Array<{ provider: AiProvider; model: string }>,
    budgetCaps?: BudgetCaps,
    spendByProvider?: Record<string, number>,
    totalSpend?: number,
  ): Array<{ provider: AiProvider; model: string }> {
    if (!budgetCaps || !this.hasBudgetCaps(budgetCaps) || !spendByProvider) {
      return candidates;
    }

    if (budgetCaps.monthlyOverall && totalSpend !== undefined && totalSpend >= budgetCaps.monthlyOverall) {
      this.logger.warn(`Overall monthly budget cap ($${budgetCaps.monthlyOverall}) reached. Total spend: $${totalSpend.toFixed(4)}`);
      return [];
    }

    return candidates.filter(candidate => {
      const providerCap = this.getProviderBudgetCap(candidate.provider, budgetCaps);
      if (providerCap === undefined) return true;
      const providerSpend = spendByProvider[candidate.provider] || 0;
      if (providerSpend >= providerCap) {
        this.logger.warn(
          `Provider ${candidate.provider} over budget cap ($${providerCap}). Spend: $${providerSpend.toFixed(4)}`,
        );
        return false;
      }
      return true;
    });
  }

  async getCurrentMonthSpend(businessId: string): Promise<{ total: number; byProvider: Record<string, number> }> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [totalAgg, byProviderRaw] = await Promise.all([
      this.prisma.client.aiUsageLog.aggregate({
        where: { businessId, createdAt: { gte: startOfMonth } },
        _sum: { estimatedCost: true },
      }),
      (this.prisma.client.aiUsageLog.groupBy as any)({
        by: ['provider'],
        where: { businessId, createdAt: { gte: startOfMonth } },
        _sum: { estimatedCost: true },
      }),
    ]);

    const byProvider: Record<string, number> = {};
    for (const row of byProviderRaw as any[]) {
      byProvider[row.provider] = Number(row._sum?.estimatedCost ?? 0);
    }

    return {
      total: Number(totalAgg._sum.estimatedCost ?? 0),
      byProvider,
    };
  }

  async getBudgetStatus(businessId: string): Promise<BudgetStatus> {
    const preferences = await this.getPreferences(businessId);
    const budgetCaps = preferences.budgetCaps;
    const spend = await this.getCurrentMonthSpend(businessId);

    const now = new Date();
    const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
    // Rows priced at the fallback rate this month: shown beside the total, never folded into it silently.
    const unpricedCalls = await this.prisma.client.aiUsageLog.count({
      where: { businessId, createdAt: { gte: periodStart }, metadata: { path: ['costStatus'], equals: 'unpriced_estimate' } },
    });
    const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    const overallCap = budgetCaps?.monthlyOverall ?? null;
    const overallUtilization = overallCap ? (spend.total / overallCap) * 100 : null;

    const byProvider: ProviderBudgetStatus[] = (['openai', 'anthropic', 'xai', 'kimi'] as AiProvider[]).map(provider => {
      const cap = this.getProviderBudgetCap(provider, budgetCaps) ?? null;
      const providerSpend = spend.byProvider[provider] || 0;
      const remaining = cap !== null ? Math.max(0, cap - providerSpend) : null;
      const utilizationPct = cap !== null && cap > 0 ? (providerSpend / cap) * 100 : null;

      return {
        provider,
        budgetCap: cap,
        spent: Math.round(providerSpend * 10000) / 10000,
        remaining: remaining !== null ? Math.round(remaining * 10000) / 10000 : null,
        utilizationPct: utilizationPct !== null ? Math.round(utilizationPct * 100) / 100 : null,
        isOverBudget: cap !== null && providerSpend >= cap,
        isNearLimit: cap !== null && utilizationPct !== null && utilizationPct >= BUDGET_NEAR_LIMIT_THRESHOLD * 100,
      };
    });

    return {
      overall: {
        budgetCap: overallCap,
        spent: Math.round(spend.total * 10000) / 10000,
        remaining: overallCap !== null ? Math.round(Math.max(0, overallCap - spend.total) * 10000) / 10000 : null,
        utilizationPct: overallUtilization !== null ? Math.round(overallUtilization * 100) / 100 : null,
        isOverBudget: overallCap !== null && spend.total >= overallCap,
        isNearLimit: overallCap !== null && overallUtilization !== null && overallUtilization >= BUDGET_NEAR_LIMIT_THRESHOLD * 100,
      },
      byProvider,
      unpricedCalls,
      periodStart,
      periodEnd,
    };
  }

  private getLifecycleCatalog(): readonly ModelLifecycleEntry[] {
    return this.lifecycleCatalog ?? MODEL_LIFECYCLE_CATALOG;
  }

  private isCandidateRetired(candidate: { provider: AiProvider; model: string }): boolean {
    return isModelRetired(candidate.provider, candidate.model, this.getLifecycleCatalog());
  }

  /**
   * RR-MODEL-LIFECYCLE-GUARD (P124): drop every candidate marked 'retired' in
   * the lifecycle catalog before dispatch, regardless of its origin (default
   * routing table, DB-loaded routing table, preferredProvider /
   * PROVIDER_DEFAULT_MODEL, or per-request providerOverride + modelOverride).
   * Logs a structured warning for each skipped candidate with no secrets/keys.
   */
  private filterRetiredCandidates(
    rawCandidates: Array<{ provider: AiProvider; model: string }>,
    request: GatewayRequest,
  ): {
    candidates: Array<{ provider: AiProvider; model: string }>;
    primaryDroppedAsRetired: boolean;
    allRetired: boolean;
  } {
    const kept: Array<{ provider: AiProvider; model: string }> = [];
    let primaryDroppedAsRetired = false;

    for (let i = 0; i < rawCandidates.length; i++) {
      const candidate = rawCandidates[i];
      if (this.isCandidateRetired(candidate)) {
        if (i === 0) primaryDroppedAsRetired = true;
        this.logger.warn(
          `Skipping retired model candidate: ${JSON.stringify({
            provider: candidate.provider,
            modelId: candidate.model,
            reason: 'retired',
            taskCategory: request.taskCategory,
            businessId: request.businessId,
          })}`,
        );
        continue;
      }
      kept.push(candidate);
    }

    return {
      candidates: kept,
      primaryDroppedAsRetired,
      allRetired: rawCandidates.length > 0 && kept.length === 0,
    };
  }

  private resolveStrategy(
    request: GatewayRequest,
    mode: AiMode,
    preferences: AiPreferences,
  ): ModelStrategy {
    // An explicit per-request override still wins over everything. It is used by
    // callers that know exactly what they need and is not a user preference.
    const modelOverride =
      (typeof request.modelOverride === 'string' ? request.modelOverride.trim() : '') ||
      (request.providerOverride === 'ollama' ? resolveDefaultOllamaModel() : '');
    if (request.providerOverride && modelOverride) {
      const resolvedOverride = this.resolveOpensourceAlias(request.providerOverride, 'providerOverride');
      return {
        primary: { provider: resolvedOverride, model: modelOverride },
        fallbacks: this.routingTable[mode][request.taskCategory]?.fallbacks ?? [],
      };
    }

    const strategy =
      this.routingTable[mode][request.taskCategory] || this.routingTable[mode].general;

    // The business's chosen provider, if it has one.
    //
    // This parameter was `_preferences` — accepted and never read — so a
    // business had no way to say which provider it wanted. Choice existed only
    // as a per-request override that nothing user-facing set.
    //
    // Promotion, not pinning. The preferred provider becomes the FIRST
    // candidate and the original chain stays behind it as fallbacks, so a
    // provider that is unconfigured, rate-limited or circuit-broken degrades to
    // exactly the behaviour that existed before the preference was set. The
    // caller loop already skips unavailable candidates; this only changes the
    // order they are tried in.
    const preferred = preferences.preferredProvider;
    if (!preferred) return promoteOllamaIfPreferred(strategy, this.isProviderAvailable('ollama', preferences));
    if (preferred === strategy.primary.provider) return strategy;
    if (!this.isProviderAvailable(preferred, preferences)) return strategy;

    // Prefer a non-retired model this provider is already trusted with for this
    // task; fall back to its general-purpose model. If that default is itself
    // retired, filterRetiredCandidates drops and logs it at dispatch and counts
    // the next non-retired candidate as a fallback.
    const fromChain = [strategy.primary, ...strategy.fallbacks].find(
      (c) => c.provider === preferred && !this.isCandidateRetired(c),
    );
    const model = fromChain?.model ?? PROVIDER_DEFAULT_MODEL[preferred];
    if (!model) return strategy;

    return {
      primary: { provider: preferred, model },
      fallbacks: [strategy.primary, ...strategy.fallbacks].filter(
        (c) => !(c.provider === preferred && c.model === model),
      ),
    };
  }

  private isProviderAvailable(provider: AiProvider, preferences: AiPreferences): boolean {
    return this.isProviderConfigured(provider, preferences) && !this.isCircuitOpen(provider, preferences);
  }

  /** The business's own key for this provider, which dispatch uses in place of the platform's. */
  private byokKeyFor(provider: AiProvider, preferences: AiPreferences): string | undefined {
    switch (provider) {
      case 'openai': return preferences.byokOpenai;
      case 'anthropic': return preferences.byokAnthropic;
      case 'xai': return preferences.byokXai;
      case 'kimi': return preferences.byokKimi;
      case 'google': return preferences.byokGoogle;
      case 'native': return preferences.byokNative;
      default: return undefined;
    }
  }

  /**
   * The BYOK circuit id of the credential a dispatch to this provider would use,
   * or null when it would use the platform's env key (circuit: `circuitBreakers`).
   */
  private byokCircuitId(provider: AiProvider, preferences?: AiPreferences): string | null {
    const key = preferences ? this.byokKeyFor(provider, preferences) : undefined;
    return key ? `${provider}:${createHash('sha256').update(key).digest('hex')}` : null;
  }

  /** A key (env or BYOK) or base URL exists for this provider; says nothing about its circuit. */
  private isProviderConfigured(provider: AiProvider, preferences: AiPreferences): boolean {
    let configured = false;
    if (provider === 'openai') {
      configured = !!(preferences.byokOpenai || process.env.AI_INTEGRATIONS_OPENAI_API_KEY);
    } else if (provider === 'anthropic') {
      configured = !!(preferences.byokAnthropic || process.env.ANTHROPIC_API_KEY);
    } else if (provider === 'xai') {
      configured = !!(preferences.byokXai || process.env.XAI_API_KEY);
    } else if (provider === 'kimi') {
      configured = !!(preferences.byokKimi || process.env.KIMI_API_KEY);
    } else if (provider === 'google') {
      // Either name works — GEMINI_API_KEY is what Google's own docs use, and
      // GOOGLE_API_KEY is the more common convention in deployment configs.
      configured = !!(
        preferences.byokGoogle ||
        process.env.GOOGLE_API_KEY ||
        process.env.GEMINI_API_KEY
      );
    } else if (provider === 'native') {
      configured = !!(preferences.byokNative || process.env.NATIVE_AI_API_KEY || process.env.KEYFLOW_NATIVE_AI_URL);
    } else if (provider === 'ollama') {
      configured = !!process.env.OLLAMA_BASE_URL || isFederatedAdapterConfigured(this.federatedAdapter);
    } else if (provider === 'openrouter') {
      configured = !!process.env.OPENROUTER_API_KEY;
    } else if (provider === 'opensource') {
      const resolved = this.resolveOpensourceAlias('opensource', 'configured');
      configured =
        resolved === 'openrouter'
          ? !!process.env.OPENROUTER_API_KEY
          : !!process.env.OLLAMA_BASE_URL || isFederatedAdapterConfigured(this.federatedAdapter);
    }

    return configured;
  }

  /**
   * RR-OPENSOURCE-PROVIDER-SPLIT: resolve deprecated 'opensource' alias to a concrete
   * gateway resource ('openrouter' when OPENROUTER_API_KEY is set, else 'ollama'),
   * logging at most one deprecation warning per gateway instance without mutating stored rows.
   */
  private resolveOpensourceAlias(provider: AiProvider, context: string): AiProvider {
    if (provider !== 'opensource') return provider;
    const target: AiProvider = process.env.OPENROUTER_API_KEY ? 'openrouter' : 'ollama';
    if (!this.opensourceAliasWarned) {
      this.opensourceAliasWarned = true;
      this.logger.warn(
        `Deprecated AI provider alias 'opensource' in ${context} resolved to '${target}'. Update routing config to name 'openrouter' or 'ollama' explicitly.`,
      );
    }
    return target;
  }

  /**
   * Whether the circuit of the credential a dispatch would use is open. Without
   * preferences (provider health), the platform key's circuit.
   */
  private isCircuitOpen(provider: AiProvider, preferences?: AiPreferences): boolean {
    const canonical = this.resolveOpensourceAlias(provider, 'circuit');
    const byokId = this.byokCircuitId(canonical, preferences);
    const state = byokId ? this.byokCircuitBreakers.get(byokId) : this.circuitBreakers.get(canonical);
    if (!state) return false;

    if (state.openUntil && state.openUntil.getTime() > Date.now()) {
      return true;
    }

    // Reset expired open state
    if (state.openUntil && state.openUntil.getTime() <= Date.now()) {
      if (byokId) {
        this.byokCircuitBreakers.delete(byokId);
      } else {
        state.openUntil = null;
        state.failures = 0;
      }
    }

    return false;
  }

  private async executeWithRetries(
    request: GatewayRequest,
    provider: AiProvider,
    model: string,
    preferences: AiPreferences,
    grant: ModelAuthorizationGrant,
    inputDigest: string,
  ): Promise<GatewayResponse> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= ModelGatewayService.MAX_RETRIES; attempt++) {
      try {
        const startTime = Date.now();
        const result = await this.callProvider(request, provider, model, preferences, grant, inputDigest);
        const latencyMs = Date.now() - startTime;

        recordModelProviderSuccess(grant, provider);
        this.recordProviderSuccess(provider, latencyMs, preferences);

        return {
          ...result,
          provider,
          model,
          latencyMs,
          fallbackUsed: false,
        };
      } catch (err: any) {
        // U05-R1 Step 12: Constitutional policy denials MUST NEVER retry or trip provider fallback.
        if (isConstitutionalPolicyDenial(err)) {
          throw err;
        }
        lastError = err as Error;
        const failureClass = classifyProviderFailure(err);
        this.recordProviderError(provider, preferences, failureClass);

        if (failureIsRetryable(failureClass) && attempt < ModelGatewayService.MAX_RETRIES) {
          await this.delay(ModelGatewayService.RETRY_DELAY_MS * (attempt + 1));
          continue;
        }

        throw lastError;
      }
    }

    throw lastError || new Error('Exhausted retries');
  }

  private async callProvider(
    request: GatewayRequest,
    provider: AiProvider,
    model: string,
    preferences: AiPreferences,
    grant: ModelAuthorizationGrant,
    inputDigest: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    // U05-R1 Step 12: Re-verify sealed authorization grant & live kill switches
    // immediately before EVERY provider attempt (including retries & fallbacks).
    verifyAuthorizationGrant(grant, {
      operationId: request.operationId,
      businessId: request.businessId,
      inputDigest,
    });

    if (isModelRetired(provider, model, this.getLifecycleCatalog())) {
      throw new ServiceUnavailableException({
        code: 'provider_unavailable' as AiUnavailableCode,
        service: 'ai',
        message: `No AI providers available: model ${provider}/${model} is retired`,
        error: 'Service Unavailable',
      });
    }

    recordModelProviderAttempt(grant, provider);
    const normalizedMessages = this.normalizeMessages(request.messages, provider);

    switch (provider) {
      case 'openai':
        return this.callOpenAi(normalizedMessages, model, request, preferences.byokOpenai);
      case 'anthropic':
        return this.callAnthropic(normalizedMessages, model, request, preferences.byokAnthropic);
      case 'xai':
        return this.callXai(normalizedMessages, model, request, preferences.byokXai);
      case 'kimi':
        return this.callKimi(normalizedMessages, model, request, preferences.byokKimi);
      case 'google':
        return this.callGoogle(normalizedMessages, model, request, preferences.byokGoogle);
      case 'native':
        return this.callNative(normalizedMessages, model, request, preferences.byokNative);
      case 'ollama':
        return this.callOllama(normalizedMessages, model, request);
      case 'openrouter':
        return this.callOpenRouter(normalizedMessages, model, request);
      case 'opensource': {
        const resolved = this.resolveOpensourceAlias('opensource', 'call');
        return resolved === 'openrouter'
          ? this.callOpenRouter(normalizedMessages, model, request)
          : this.callOllama(normalizedMessages, model, request);
      }
      default:
        throw new Error(`Unsupported provider: ${provider}`);
    }
  }

  private normalizeMessages(messages: GatewayMessage[], provider: AiProvider): GatewayMessage[] {
    if (provider === 'openai' || provider === 'xai' || provider === 'kimi' || provider === 'google' || provider === 'native' || provider === 'ollama' || provider === 'openrouter' || provider === 'opensource') {
      return messages;
    }

    if (provider === 'anthropic') {
      return messages.map(msg => {
        if (msg.role === 'system') {
          return msg;
        }
        return msg;
      });
    }

    return messages;
  }

  private toAnthropicContent(
    content: GatewayMessage['content'],
  ): string | Array<Record<string, unknown>> {
    if (!content) return '';
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return String(content);

    const blocks: Array<Record<string, unknown>> = [];
    for (const part of content) {
      if (part.type === 'text' && typeof part.text === 'string') {
        blocks.push({ type: 'text', text: part.text });
      } else if (part.type === 'image_url' && part.image_url?.url) {
        const url = part.image_url.url;
        if (url.startsWith('data:')) {
          const match = /^data:([^;]+);base64,(.+)$/.exec(url);
          if (match) {
            blocks.push({
              type: 'image',
              source: { type: 'base64', media_type: match[1], data: match[2] },
            });
          } else {
            blocks.push({ type: 'text', text: '[Unsupported image data URL]' });
          }
        } else {
          blocks.push({ type: 'image', source: { type: 'url', url } });
        }
      } else {
        blocks.push({ type: 'text', text: JSON.stringify(part) });
      }
    }
    return blocks;
  }

  private sanitizeAnthropicToolObject(value: unknown, depth = 0): unknown {
    if (depth > 32 || value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.sanitizeAnthropicToolObject(item, depth + 1));
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      clean[k] = this.sanitizeAnthropicToolObject(v, depth + 1);
    }
    return clean;
  }

  private formatUnparseableToolArgs(raw: string): string {
    const MAX_LEN = 8_192;
    const bounded = raw.length > MAX_LEN ? `${raw.slice(0, MAX_LEN)}...[truncated]` : raw;
    return `[Unparseable tool arguments]: ${bounded}`;
  }

  private parseAnthropicToolArguments(rawArgs: unknown): {
    input: Record<string, unknown>;
    unparseableRaw: string | null;
  } {
    if (rawArgs == null) {
      return { input: {}, unparseableRaw: null };
    }
    if (typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
      return {
        input: this.sanitizeAnthropicToolObject(rawArgs) as Record<string, unknown>,
        unparseableRaw: null,
      };
    }
    if (typeof rawArgs !== 'string') {
      let serialized: string;
      try {
        serialized = JSON.stringify(rawArgs);
      } catch (__nfErr) { logNonFatalError('model-gateway.service', __nfErr);
        serialized = String(rawArgs);
      }
      return { input: {}, unparseableRaw: this.formatUnparseableToolArgs(serialized) };
    }
    const trimmed = rawArgs.trim();
    if (!trimmed) {
      return { input: {}, unparseableRaw: null };
    }
    try {
      const parsed: unknown = JSON.parse(rawArgs, (key, val) =>
        key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : val,
      );
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return {
          input: this.sanitizeAnthropicToolObject(parsed) as Record<string, unknown>,
          unparseableRaw: null,
        };
      }
      return { input: {}, unparseableRaw: this.formatUnparseableToolArgs(rawArgs) };
    } catch (__nfErr) { logNonFatalError('model-gateway.service', __nfErr);
      return { input: {}, unparseableRaw: this.formatUnparseableToolArgs(rawArgs) };
    }
  }

  /**
   * RR-STRICT-TOOL-SCHEMAS: compile a single tool's schema for non-OpenAI
   * providers (Anthropic `input_schema` and OpenAI-compatible endpoints such as
   * xAI, Kimi, Google Gemini, Native, and OpenRouter/Ollama). Canonical
   * FLOW_TOOLS compile through `toProviderToolSchema(tool, 'anthropic')` so
   * they receive closed `additionalProperties: false` schemas with original
   * `required` fields and scalar types (never OpenAI's `strict: true` flag or
   * forced-required null unions). Non-FLOW tools are closed recursively.
   */
  private buildAnthropicToolSchema(tool: GatewayToolDefinition): Record<string, unknown> {
    const flowTool = getToolByName(tool.function.name);
    return flowTool
      ? toProviderToolSchema(flowTool, 'anthropic').schema
      : closeJsonSchemaObject(tool.function.parameters);
  }

  /**
   * RR-STRICT-TOOL-SCHEMAS: non-OpenAI OpenAI-compatible endpoints (xAI, Kimi,
   * Google Gemini, Native, OpenRouter/Ollama) reject or misparse OpenAI's
   * `strict: true` flag and `['string', 'null']` / `anyOf` null-union rewrites.
   * Send them closed non-strict schemas without `strict: true`.
   */
  private buildOpenAiCompatTool(
    t: GatewayToolDefinition,
  ): OpenAI.Chat.Completions.ChatCompletionTool {
    return {
      type: 'function' as const,
      function: {
        name: t.function.name,
        description: t.function.description || '',
        parameters: this.buildAnthropicToolSchema(t),
      },
    };
  }

  private buildOpenAiCompatTools(
    tools: GatewayToolDefinition[],
  ): OpenAI.Chat.Completions.ChatCompletionTool[] {
    return tools.map((t) => this.buildOpenAiCompatTool(t));
  }

  private buildAnthropicMessages(messages: GatewayMessage[]): {
    systemPrompt: string;
    messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>;
  } {
    let systemPrompt = '';
    const nonSystemMessages: Array<{ role: string; content: string | Array<Record<string, unknown>> }> = [];

    for (const msg of messages) {
      if (msg.role === 'system') {
        systemPrompt += (systemPrompt ? '\n\n' : '') + (typeof msg.content === 'string' ? msg.content : '');
      } else if (msg.role === 'tool') {
        const toolContent =
          typeof msg.content === 'string'
            ? msg.content
            : msg.content == null
              ? ''
              : JSON.stringify(msg.content);
        const toolUseId = typeof msg.tool_call_id === 'string' ? msg.tool_call_id.trim() : '';
        if (!toolUseId) {
          // SEC-P157-1: Anthropic rejects tool_result blocks with empty tool_use_id; degrade safely to text.
          nonSystemMessages.push({
            role: 'user',
            content: [{ type: 'text', text: toolContent || '[Tool result]' }],
          });
        } else {
          nonSystemMessages.push({
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: toolUseId,
                content: toolContent,
              },
            ],
          });
        }
      } else if (msg.role === 'assistant' && msg.tool_calls && msg.tool_calls.length > 0) {
        const blocks: Array<Record<string, unknown>> = [];
        if (typeof msg.content === 'string') {
          if (msg.content.length > 0) {
            blocks.push({ type: 'text', text: msg.content });
          }
        } else if (Array.isArray(msg.content)) {
          const mapped = this.toAnthropicContent(msg.content);
          if (Array.isArray(mapped)) {
            blocks.push(...mapped);
          } else if (mapped.length > 0) {
            blocks.push({ type: 'text', text: mapped });
          }
        }

        const usedIds = new Set<string>();
        let synthSeq = 0;
        for (const tc of msg.tool_calls) {
          if (!tc || !tc.function || typeof tc.function.name !== 'string' || !tc.function.name.trim()) {
            continue;
          }
          const rawId = typeof tc.id === 'string' ? tc.id.trim() : '';
          let toolUseId = rawId;
          if (!toolUseId || usedIds.has(toolUseId)) {
            do {
              synthSeq += 1;
              toolUseId = rawId ? `${rawId}_dedup_${synthSeq}` : `call_synth_${synthSeq}`;
            } while (usedIds.has(toolUseId));
          }
          usedIds.add(toolUseId);

          const { input, unparseableRaw } = this.parseAnthropicToolArguments(tc.function.arguments ?? '');
          blocks.push({
            type: 'tool_use',
            id: toolUseId,
            name: tc.function.name,
            input,
          });
          if (unparseableRaw !== null) {
            blocks.push({ type: 'text', text: unparseableRaw });
          }
        }

        if (blocks.length > 0) {
          nonSystemMessages.push({
            role: 'assistant',
            content: blocks,
          });
        }
      } else {
        nonSystemMessages.push({
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content: this.toAnthropicContent(msg.content),
        });
      }
    }

    if (nonSystemMessages.length === 0) {
      nonSystemMessages.push({ role: 'user', content: 'Please respond.' });
    }

    const mergedMessages = this.mergeAnthropicMessages(nonSystemMessages);

    if (mergedMessages.length > 0 && mergedMessages[0].role !== 'user') {
      mergedMessages.unshift({ role: 'user', content: 'Continue.' });
    }

    return { systemPrompt, messages: mergedMessages };
  }

  private mergeAnthropicMessages(
    messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>,
  ): Array<{ role: string; content: string | Array<Record<string, unknown>> }> {
    const merged: Array<{ role: string; content: string | Array<Record<string, unknown>> }> = [];
    for (const msg of messages) {
      const last = merged[merged.length - 1];
      if (last && last.role === msg.role) {
        if (typeof last.content === 'string' && typeof msg.content === 'string') {
          last.content += '\n\n' + msg.content;
        } else if (Array.isArray(last.content) && Array.isArray(msg.content)) {
          last.content = [...last.content, ...msg.content];
        } else if (typeof last.content === 'string' && Array.isArray(msg.content)) {
          last.content =
            last.content.length > 0
              ? [{ type: 'text', text: last.content }, ...msg.content]
              : [...msg.content];
        } else if (Array.isArray(last.content) && typeof msg.content === 'string') {
          last.content =
            msg.content.length > 0
              ? [...last.content, { type: 'text', text: msg.content }]
              : [...last.content];
        }
      } else {
        merged.push({
          role: msg.role,
          content: Array.isArray(msg.content) ? [...msg.content] : msg.content,
        });
      }
    }

    // SEC-P157-2: Anthropic requires tool_result blocks in a user message to precede any text/other blocks.
    for (const msg of merged) {
      if (msg.role === 'user' && Array.isArray(msg.content)) {
        const hasToolResult = msg.content.some((b) => b.type === 'tool_result');
        if (hasToolResult) {
          const toolResults = msg.content.filter((b) => b.type === 'tool_result');
          const others = msg.content.filter((b) => b.type !== 'tool_result');
          msg.content = [...toolResults, ...others];
        }
      }
    }

    return merged;
  }

  private async callOpenAi(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const client = byokKey
      ? new OpenAI({ apiKey: byokKey })
      : this.openai;

    const preparedFormat = prepareProviderResponseFormat('openai', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools as OpenAI.Chat.Completions.ChatCompletionTool[];
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const response = await client.chat.completions.create(params);

    const choice = response.choices[0];
    const promptTokens = response.usage?.prompt_tokens ?? 0;
    const completionTokens = response.usage?.completion_tokens ?? 0;
    const cachedPromptTokens = (response.usage as { prompt_tokens_details?: { cached_tokens?: number } } | undefined)
      ?.prompt_tokens_details?.cached_tokens;
    const totalTokens = promptTokens + completionTokens;
    const { totalCost: estimatedCost } = computeTokenCost(model, {
      promptTokens,
      completionTokens,
      cachedPromptTokens,
    });

    const toolCalls = choice?.message?.tool_calls
      ?.filter(tc => tc.type === 'function')
      .map(tc => ({
        id: tc.id,
        type: 'function' as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    const formatted = finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, preparedFormat.outputStrategy);
    return {
      content: formatted.content,
      outputStrategy: formatted.outputStrategy,
      ...(formatted.contentParse ? { contentParse: formatted.contentParse } : {}),
      toolCalls: toolCalls && toolCalls.length > 0 ? toolCalls : undefined,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        ...(typeof cachedPromptTokens === 'number' && cachedPromptTokens > 0 ? { cachedPromptTokens } : {}),
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };
  }

  private async callAnthropic(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const apiKey = byokKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error('Anthropic API key not configured');

    const preparedFormat = prepareProviderResponseFormat('anthropic', messages, request.responseFormat);
    const { systemPrompt, messages: mergedMessages } = this.buildAnthropicMessages(preparedFormat.messages);

    const body: Record<string, unknown> = {
      model,
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      messages: mergedMessages,
    };

    if (systemPrompt) {
      body.system =
        systemPrompt.length >= ANTHROPIC_CACHE_MIN_CHARS
          ? [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }]
          : systemPrompt;
    }

    if (request.tools && request.tools.length > 0 && request.toolChoice !== 'none') {
      body.tools = request.tools.map((t, idx) => ({
        name: t.function.name,
        description: t.function.description || '',
        input_schema: this.buildAnthropicToolSchema(t),
        ...(idx === request.tools!.length - 1 ? { cache_control: { type: 'ephemeral' } } : {}),
      }));
      if (request.toolChoice === 'auto') {
        body.tool_choice = { type: 'auto' };
      } else if (request.toolChoice === 'required') {
        body.tool_choice = { type: 'any' };
      } else if (typeof request.toolChoice === 'object' && request.toolChoice?.function?.name) {
        body.tool_choice = { type: 'tool', name: request.toolChoice.function.name };
      }
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new ProviderHttpError('anthropic', response.status, `Anthropic API error (${response.status}): ${errorText}`);
    }

    interface AnthropicContentBlock {
      type: string;
      text?: string;
      id?: string;
      name?: string;
      input?: Record<string, unknown>;
    }

    const data: {
      content: AnthropicContentBlock[];
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
      };
    } = await response.json();

    const textBlocks = data.content?.filter(block => block.type === 'text') ?? [];
    const content = textBlocks.length > 0
      ? textBlocks.map(block => block.text ?? '').join('')
      : null;

    const toolUseBlocks = data.content?.filter(block => block.type === 'tool_use') ?? [];
    const toolCalls = toolUseBlocks.length > 0
      ? toolUseBlocks.map((block) => {
          return {
            id: block.id ?? `call_${Date.now()}`,
            type: 'function' as const,
            'function': {
              name: block.name ?? '',
              'arguments': JSON.stringify(block.input ?? {}),
            },
          };
        })
      : undefined;

    const uncachedInputTokens = data.usage?.input_tokens ?? 0;
    const cacheReadTokens = data.usage?.cache_read_input_tokens ?? 0;
    const cacheWriteTokens = data.usage?.cache_creation_input_tokens ?? 0;
    const promptTokens = uncachedInputTokens + cacheReadTokens + cacheWriteTokens;
    const completionTokens = data.usage?.output_tokens ?? 0;
    const totalTokens = promptTokens + completionTokens;
    const { totalCost: estimatedCost } = computeTokenCost(model, {
      promptTokens,
      completionTokens,
      cachedPromptTokens: cacheReadTokens,
      cacheWriteTokens,
    });

    const formatted = finalizeResponseFormatOutput(content, request.responseFormat, preparedFormat.outputStrategy);
    return {
      content: formatted.content,
      outputStrategy: formatted.outputStrategy,
      ...(formatted.contentParse ? { contentParse: formatted.contentParse } : {}),
      toolCalls,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        ...(cacheReadTokens > 0 ? { cachedPromptTokens: cacheReadTokens } : {}),
        ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };
  }

  private async callXai(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const apiKey = byokKey || process.env.XAI_API_KEY;
    if (!apiKey) throw new Error('xAI API key not configured');

    const client = new OpenAI({
      apiKey,
      baseURL: 'https://api.x.ai/v1',
    });

    const preparedFormat = prepareProviderResponseFormat('xai', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const response = await client.chat.completions.create(params);

    const choice = response.choices[0];
    const promptTokens = response.usage?.prompt_tokens ?? 0;
    const completionTokens = response.usage?.completion_tokens ?? 0;
    const totalTokens = promptTokens + completionTokens;
    const costs = priceFor(model);
    const estimatedCost =
      (promptTokens / 1000) * costs.input +
      (completionTokens / 1000) * costs.output;

    const xaiToolCalls = choice?.message?.tool_calls
      ?.filter(tc => tc.type === 'function')
      .map(tc => ({
        id: tc.id,
        type: 'function' as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    const formatted = finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, preparedFormat.outputStrategy);
    return {
      content: formatted.content,
      outputStrategy: formatted.outputStrategy,
      ...(formatted.contentParse ? { contentParse: formatted.contentParse } : {}),
      toolCalls: xaiToolCalls && xaiToolCalls.length > 0 ? xaiToolCalls : undefined,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };
  }

  private async callKimi(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const apiKey = byokKey || process.env.KIMI_API_KEY;
    if (!apiKey) throw new Error('Kimi API key not configured');

    const client = new OpenAI({
      apiKey,
      baseURL: 'https://api.moonshot.cn/v1',
    });

    const preparedFormat = prepareProviderResponseFormat('kimi', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const response = await client.chat.completions.create(params);

    const choice = response.choices[0];
    const promptTokens = response.usage?.prompt_tokens ?? 0;
    const completionTokens = response.usage?.completion_tokens ?? 0;
    const totalTokens = promptTokens + completionTokens;
    const costs = priceFor(model);
    const estimatedCost =
      (promptTokens / 1000) * costs.input +
      (completionTokens / 1000) * costs.output;

    const kimiToolCalls = choice?.message?.tool_calls
      ?.filter(tc => tc.type === 'function')
      .map(tc => ({
        id: tc.id,
        type: 'function' as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    const formatted = finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, preparedFormat.outputStrategy);
    return {
      content: formatted.content,
      outputStrategy: formatted.outputStrategy,
      ...(formatted.contentParse ? { contentParse: formatted.contentParse } : {}),
      toolCalls: kimiToolCalls && kimiToolCalls.length > 0 ? kimiToolCalls : undefined,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };
  }

/**
   * Google Gemini, through its OpenAI-compatible endpoint.
   *
   * Google publishes an OpenAI-shaped surface at
   * generativelanguage.googleapis.com/v1beta/openai/, which means the same SDK,
   * the same message shape, and — crucially — the same tool-calling contract as
   * every other provider here. xAI and Moonshot are integrated the same way.
   *
   * Writing a native Gemini client instead would mean translating messages,
   * translating tool schemas into functionDeclarations, and translating
   * functionCall responses back — three chances to lose tool calling the way the
   * Anthropic streaming path silently did. Compatibility endpoint, no
   * translation, no divergence.
   */
  private async callGoogle(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const apiKey = byokKey || process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('Google API key not configured');

    const client = new OpenAI({
      apiKey,
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    });

    const preparedFormat = prepareProviderResponseFormat('google', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const response = await client.chat.completions.create(params);

    const choice = response.choices[0];
    const promptTokens = response.usage?.prompt_tokens ?? 0;
    const completionTokens = response.usage?.completion_tokens ?? 0;
    const totalTokens = promptTokens + completionTokens;
    const costs = priceFor(model);
    const estimatedCost =
      (promptTokens / 1000) * costs.input + (completionTokens / 1000) * costs.output;

    const googleToolCalls = choice?.message?.tool_calls
      ?.filter((tc) => tc.type === 'function')
      .map((tc) => ({
        id: tc.id,
        type: 'function' as const,
        function: { name: tc.function.name, arguments: tc.function.arguments },
      }));

    const formatted = finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, preparedFormat.outputStrategy);
    return {
      content: formatted.content,
      outputStrategy: formatted.outputStrategy,
      ...(formatted.contentParse ? { contentParse: formatted.contentParse } : {}),
      toolCalls: googleToolCalls && googleToolCalls.length > 0 ? googleToolCalls : undefined,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };
  }

  /** Streaming Gemini. Same compatibility endpoint, same chunk contract. */
  private async *streamGoogle(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): AsyncGenerator<StreamChunk> {
    const apiKey = byokKey || process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('Google API key not configured');

    const client = new OpenAI({
      apiKey,
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    });

    const preparedFormat = prepareProviderResponseFormat('google', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
    }

    // Tools on the streaming path too. Omitting them here is exactly how the
    // Anthropic fallback ended up able to describe an action and never take one.
    if (request.tools && request.tools.length > 0) {
      params.tools = request.tools.map((t) => this.buildOpenAiCompatTool(t));
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const stream = await client.chat.completions.create(params);

    let sawFinishReason = false;
    let pendingUsage: StreamChunk['usage'] | undefined;

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      const finishReason = choice?.finish_reason;
      if (typeof finishReason === 'string' && finishReason.trim().length > 0) {
        sawFinishReason = true;
      }

      const delta = choice?.delta;

      if (delta?.content) {
        yield { type: 'content_delta', content: delta.content };
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          yield {
            type: 'tool_call_delta',
            toolCall: {
              index: tc.index,
              id: tc.id,
              name: tc.function?.name,
              argumentsDelta: tc.function?.arguments,
            },
          };
        }
      }

      if (chunk.usage) {
        const promptTokens = chunk.usage.prompt_tokens ?? 0;
        const completionTokens = chunk.usage.completion_tokens ?? 0;
        const costs = priceFor(model);
        const estimatedCost =
          (promptTokens / 1000) * costs.input +
          (completionTokens / 1000) * costs.output;
        pendingUsage = {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          costStatus: costStatusFor(model),
        };
      }
    }

    if (!sawFinishReason) {
      throw new ProviderStreamError('stream_ended_without_finish_reason', 'google stream ended early');
    }

    if (pendingUsage) {
      yield { type: 'usage', usage: pendingUsage };
    }

    yield { type: 'done' };
  }

  private async callNative(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    // Validate the URL FIRST. Reaching this point without one is the real
    // misconfiguration, and it is what the throw below names.
    const baseURL = process.env.KEYFLOW_NATIVE_AI_URL || process.env.NATIVE_AI_BASE_URL;
    if (!baseURL) throw new Error('Native AI base URL not configured');

    // A self-hosted native endpoint may legitimately require no key, and
    // isProviderAvailable() treats a bare KEYFLOW_NATIVE_AI_URL as configured.
    // Throwing on a missing key here contradicted that and broke keyless
    // self-hosted setups outright — the placeholder was load-bearing for them,
    // not merely sloppy. Since a URL is now proven present, an absent key means
    // "this endpoint does not want one" rather than "nobody configured this".
    const apiKey = byokKey || process.env.NATIVE_AI_API_KEY || 'no-key-required';

    const client = new OpenAI({
      apiKey,
      baseURL,
    });

    return this.callOpenAiCompatDirect(client, messages, model, request);
  }

  getFederatedFabricStatus() {
    return buildFederatedFabricStatus(this.federatedAdapter);
  }

  getFederatedFabricStatusLive() {
    return buildFederatedFabricStatusLive(this.federatedAdapter);
  }

  private async callOllama(messages: GatewayMessage[], model: string, request: GatewayRequest): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    if (isFederatedAdapterConfigured(this.federatedAdapter)) {
      return dispatchViaFederatedAdapter(this.federatedAdapter, messages, model, request);
    }
    const baseURL = normalizeOllamaV1BaseUrl();
    if (!baseURL) throw new Error('Ollama AI provider not configured (OLLAMA_BASE_URL)');
    const resolvedModel = resolveOllamaModelForDispatch(model);
    const client = new OpenAI({ apiKey: 'ollama', baseURL });
    return callOllamaWithToolsRetry(request, (req) => this.callOpenAiCompatDirect(client, messages, resolvedModel, req));
  }

  private async callOpenRouter(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    if (!openrouterKey) {
      throw new Error('OpenRouter AI provider not configured (OPENROUTER_API_KEY)');
    }
    const client = new OpenAI({
      apiKey: openrouterKey,
      baseURL: 'https://openrouter.ai/api/v1',
    });
    return this.callOpenAiCompatDirect(client, messages, model, request);
  }

  private async callOpenAiCompatDirect(
    client: OpenAI,
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {

    const preparedFormat = prepareProviderResponseFormat('opensource', messages, request.responseFormat);
    const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: preparedFormat.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      max_tokens: request.maxTokens ?? 500,
      temperature: request.temperature ?? 0.7,
    };
    if (preparedFormat.responseFormatParam) {
      params.response_format = preparedFormat.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
    }

    if (request.tools && request.tools.length > 0) {
      params.tools = this.buildOpenAiCompatTools(request.tools);
      if (request.toolChoice) {
        params.tool_choice = request.toolChoice as OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
      }
    }

    const response = await client.chat.completions.create(params);

    const choice = response.choices[0];
    const promptTokens = response.usage?.prompt_tokens ?? 0;
    const completionTokens = response.usage?.completion_tokens ?? 0;
    const totalTokens = promptTokens + completionTokens;
    const costs = priceFor(model);
    const estimatedCost =
      (promptTokens / 1000) * costs.input +
      (completionTokens / 1000) * costs.output;

    const osToolCalls = choice?.message?.tool_calls
      ?.filter(tc => tc.type === 'function')
      .map(tc => ({
        id: tc.id,
        type: 'function' as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    const formatted = finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, preparedFormat.outputStrategy);
    return {
      content: formatted.content,
      outputStrategy: formatted.outputStrategy,
      ...(formatted.contentParse ? { contentParse: formatted.contentParse } : {}),
      toolCalls: osToolCalls && osToolCalls.length > 0 ? osToolCalls : undefined,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        costStatus: costStatusFor(model),
      },
    };
  }

/**
   * Which providers this business can choose between, and whether each would
   * actually work right now.
   *
   * The distinction matters and is the whole reason this returns two flags
   * rather than one. `selectable` means the product offers it. `available`
   * means a request routed there would be served — a key is configured (either
   * the platform's or the business's own) and the circuit breaker is closed.
   *
   * Today only OpenAI is reliably configured, and that is a deployment fact
   * rather than a product limit: every provider here has a working
   * implementation in this gateway, and each becomes usable the moment a key
   * exists. The UI should show them all and mark the unconfigured ones, not
   * hide them — a business that cannot see Anthropic has no reason to supply an
   * Anthropic key.
   */
  async listSelectableProviders(businessId: string): Promise<
    Array<{
      provider: AiProvider;
      label: string;
      selectable: boolean;
      available: boolean;
      usingOwnKey: boolean;
      preferred: boolean;
      reason?: string;
    }>
  > {
    const preferences = await this.getPreferences(businessId);

    const byok: Partial<Record<AiProvider, string | undefined>> = {
      openai: preferences.byokOpenai,
      anthropic: preferences.byokAnthropic,
      xai: preferences.byokXai,
      kimi: preferences.byokKimi,
      google: preferences.byokGoogle,
    };

    const labels: Partial<Record<AiProvider, string>> = {
      openai: 'OpenAI',
      anthropic: 'Anthropic',
      xai: 'xAI (Grok)',
      kimi: 'Moonshot (Kimi)',
      google: 'Google (Gemini)',
    };

    return SELECTABLE_PROVIDERS.map((provider) => {
      const available = this.isProviderAvailable(provider, preferences);
      const usingOwnKey = !!byok[provider];

      let reason: string | undefined;
      if (!available) {
        reason = this.isCircuitOpen(provider, preferences)
          ? 'Temporarily unavailable after repeated failures'
          : 'No API key configured';
      }

      return {
        provider,
        label: labels[provider] ?? provider,
        selectable: true,
        available,
        usingOwnKey,
        preferred: preferences.preferredProvider === provider,
        reason,
      };
    });
  }

  async getPreferences(businessId: string): Promise<AiPreferences> {
    const cached = this.preferencesCache.get(businessId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const memory = await this.prisma.client.aiMemory.findUnique({
        where: {
          businessId_category_key: {
            businessId,
            category: 'settings',
            key: 'ai_preferences',
          },
        },
      });

      if (memory?.value) {
        const parsed = JSON.parse(memory.value);
        const prefs: AiPreferences = { ...DEFAULT_PREFERENCES, ...parsed };

        if (prefs.byokOpenai) prefs.byokOpenai = this.safeDecrypt(prefs.byokOpenai);
        if (prefs.byokAnthropic) prefs.byokAnthropic = this.safeDecrypt(prefs.byokAnthropic);
        if (prefs.byokXai) prefs.byokXai = this.safeDecrypt(prefs.byokXai);
        if (prefs.byokKimi) prefs.byokKimi = this.safeDecrypt(prefs.byokKimi);
        if (prefs.byokGoogle) prefs.byokGoogle = this.safeDecrypt(prefs.byokGoogle);
        if (prefs.byokNative) prefs.byokNative = this.safeDecrypt(prefs.byokNative);

        this.preferencesCache.set(businessId, {
          data: prefs,
          expiresAt: Date.now() + ModelGatewayService.PREFERENCES_TTL_MS,
        });
        return prefs;
      }
    } catch (__nfErr) { logNonFatalError('model-gateway.service', __nfErr);
      /* intentionally empty */
    }

    this.preferencesCache.set(businessId, {
      data: DEFAULT_PREFERENCES,
      expiresAt: Date.now() + ModelGatewayService.PREFERENCES_TTL_MS,
    });
    return { ...DEFAULT_PREFERENCES };
  }

  private safeDecrypt(value: string): string {
    if (!value || !value.includes(':')) return value;
    try {
      return this.decryptSecret(value);
    } catch (__nfErr) { logNonFatalError('model-gateway.service', __nfErr);
      return value;
    }
  }

  async updatePreferences(
    businessId: string,
    updates: Partial<AiPreferences>,
  ): Promise<AiPreferences> {
    const hasByokUpdate = !!(
      (updates.byokOpenai && updates.byokOpenai !== '') ||
      (updates.byokAnthropic && updates.byokAnthropic !== '') ||
      (updates.byokXai && updates.byokXai !== '') ||
      (updates.byokKimi && updates.byokKimi !== '') ||
      (updates.byokNative && updates.byokNative !== '')
    );
    if (hasByokUpdate && !this.byokEncryptionAvailable) {
      throw new Error('BYOK key storage requires BYOK_ENCRYPTION_SECRET to be configured');
    }

    const current = await this.getPreferences(businessId);
    const merged = { ...current, ...updates };

    if (merged.byokOpenai === '') merged.byokOpenai = undefined;
    if (merged.byokAnthropic === '') merged.byokAnthropic = undefined;
    if (merged.byokXai === '') merged.byokXai = undefined;
    if (merged.byokKimi === '') merged.byokKimi = undefined;
    if (merged.byokGoogle === '') merged.byokGoogle = undefined;
    if (merged.byokNative === '') merged.byokNative = undefined;

    const validModes: AiMode[] = ['balanced', 'premium', 'fast'];
    if (!validModes.includes(merged.aiMode)) {
      merged.aiMode = 'balanced';
    }

    // An empty string clears the preference rather than storing "".
    if ((merged.preferredProvider as unknown as string) === '') {
      merged.preferredProvider = undefined;
    }

    // Validated the same way aiMode is: an unrecognised provider is discarded,
    // not persisted. Without this, a typo would be stored, silently fail
    // isProviderAvailable forever, and look like the preference was ignored.
    if (merged.preferredProvider && !SELECTABLE_PROVIDERS.includes(merged.preferredProvider)) {
      this.logger.warn(
        `[gateway] discarding unknown preferredProvider "${merged.preferredProvider}" for ${businessId}`,
      );
      merged.preferredProvider = undefined;
    }

    const toStore = { ...merged };
    if (toStore.byokOpenai) toStore.byokOpenai = this.encryptSecret(toStore.byokOpenai);
    if (toStore.byokAnthropic) toStore.byokAnthropic = this.encryptSecret(toStore.byokAnthropic);
    if (toStore.byokXai) toStore.byokXai = this.encryptSecret(toStore.byokXai);
    if (toStore.byokKimi) toStore.byokKimi = this.encryptSecret(toStore.byokKimi);
    if (toStore.byokGoogle) toStore.byokGoogle = this.encryptSecret(toStore.byokGoogle);
    if (toStore.byokNative) toStore.byokNative = this.encryptSecret(toStore.byokNative);

    await this.prisma.client.aiMemory.upsert({
      where: {
        businessId_category_key: {
          businessId,
          category: 'settings',
          key: 'ai_preferences',
        },
      },
      create: {
        businessId,
        category: 'settings',
        key: 'ai_preferences',
        value: JSON.stringify(toStore),
        source: 'user',
        dataClass: 'SECRET_BEARING',
        moduleScope: ['ai', 'settings'],
      },
      update: {
        value: JSON.stringify(toStore),
        dataClass: 'SECRET_BEARING',
        moduleScope: ['ai', 'settings'],
      },
    });

    this.preferencesCache.delete(businessId);
    return merged;
  }

  getProviderHealth(): ProviderHealth[] {
    const results: ProviderHealth[] = [];

    for (const provider of ALL_PROVIDERS) {
      const config = this.providerClients.get(provider);
      const metrics = this.providerMetrics.get(provider)!;
      const circuitOpen = this.isCircuitOpen(provider);

      const recentLatencies = metrics.latencies.slice(-100);
      const avgLatency = recentLatencies.length > 0
        ? recentLatencies.reduce((a, b) => a + b, 0) / recentLatencies.length
        : 0;
      const errorRate = metrics.totalCalls > 0
        ? metrics.totalErrors / metrics.totalCalls
        : 0;

      results.push({
        provider,
        available: !!config?.configured && !circuitOpen,
        configured: !!config?.configured,
        circuitOpen,
        avgLatencyMs: Math.round(avgLatency),
        errorRate: Math.round(errorRate * 10000) / 10000,
        lastErrorAt: metrics.lastErrorAt,
        totalCalls: metrics.totalCalls,
        totalErrors: metrics.totalErrors,
        lastFailureClass: metrics.lastFailureClass,
      });
    }

    return results;
  }

  /**
   * Select the provider/model that would be used for a request without actually calling it.
   * Useful for previewing routing decisions and cost estimates.
   */
  async route(request: GatewayRequest): Promise<{ provider: AiProvider; model: string; fallbackUsed: boolean }> {
    if (!this.routingTableLoaded) {
      await this.loadRoutingConfig();
    }

    const preferences = await this.getPreferences(request.businessId);
    const mode = preferences.aiMode;
    const strategy = this.resolveStrategy(request, mode, preferences);
    const rawCandidates = [strategy.primary, ...strategy.fallbacks];
    const { candidates, primaryDroppedAsRetired, allRetired } =
      this.filterRetiredCandidates(rawCandidates, request);

    if (allRetired) {
      throw this.noProviderAvailable(rawCandidates, preferences, { allRetired: true });
    }

    const budgetCaps = preferences.budgetCaps;
    let spendByProvider: Record<string, number> | undefined;
    let totalSpend: number | undefined;

    if (budgetCaps && this.hasBudgetCaps(budgetCaps)) {
      const spendData = await this.getCurrentMonthSpend(request.businessId);
      spendByProvider = spendData.byProvider;
      totalSpend = spendData.total;
    }

    const budgetFilteredCandidates = this.filterCandidatesByBudget(
      candidates, budgetCaps, spendByProvider, totalSpend,
    );

    const effectiveCandidates = budgetFilteredCandidates.length > 0
      ? budgetFilteredCandidates
      : candidates;

    for (let i = 0; i < effectiveCandidates.length; i++) {
      const candidate = effectiveCandidates[i];
      if (this.isProviderAvailable(candidate.provider, preferences)) {
        return {
          provider: candidate.provider,
          model: candidate.model,
          fallbackUsed: i > 0 || primaryDroppedAsRetired,
        };
      }
    }

    // Fallback of last resort: return the first non-retired candidate even if unavailable
    return {
      provider: effectiveCandidates[0].provider,
      model: effectiveCandidates[0].model,
      fallbackUsed: primaryDroppedAsRetired,
    };
  }

  /**
   * Lightweight health check that returns the current provider health snapshot.
   * Does not perform live probe calls (use provider-specific probes separately if needed).
   */
  async healthCheck(): Promise<ProviderHealth[]> {
    return this.getProviderHealth();
  }

  getRoutingConfig(): Record<AiMode, Record<TaskCategory, ModelStrategy>> {
    return this.routingTable;
  }

  async loadRoutingConfig(): Promise<void> {
    try {
      const config = await this.prisma.client.aiMemory.findUnique({
        where: {
          businessId_category_key: {
            businessId: '__system__',
            category: 'settings',
            key: 'routing_table',
          },
        },
      });

      if (config?.value) {
        const parsed = JSON.parse(config.value);
        this.routingTable = this.mergeWithDefaults(parsed);
        this.logger.log('Loaded routing config from database');
      }
    } catch (err: any) {
      this.logger.warn(`Failed to load routing config from DB, using defaults: ${(err as Error).message}`);
    }
    this.routingTableLoaded = true;
  }

  async updateRoutingConfig(
    updates: Partial<Record<AiMode, Partial<Record<TaskCategory, ModelStrategy>>>>,
  ): Promise<Record<AiMode, Record<TaskCategory, ModelStrategy>>> {
    for (const mode of Object.keys(updates) as AiMode[]) {
      if (!this.routingTable[mode]) continue;
      const modeUpdates = updates[mode];
      if (!modeUpdates) continue;
      for (const task of Object.keys(modeUpdates) as TaskCategory[]) {
        const strategy = modeUpdates[task];
        if (strategy) {
          this.routingTable[mode][task] = strategy;
        }
      }
    }

    await this.prisma.client.aiMemory.upsert({
      where: {
        businessId_category_key: {
          businessId: '__system__',
          category: 'settings',
          key: 'routing_table',
        },
      },
      create: {
        businessId: '__system__',
        category: 'settings',
        key: 'routing_table',
        value: JSON.stringify(this.routingTable),
        source: 'admin',
        dataClass: 'GENERAL',
        moduleScope: ['ai', 'settings'],
      },
      update: {
        value: JSON.stringify(this.routingTable),
        dataClass: 'GENERAL',
        moduleScope: ['ai', 'settings'],
      },
    });

    this.logger.log('Routing config updated and persisted');
    return this.routingTable;
  }

  private mergeWithDefaults(
    stored: Record<string, Record<string, ModelStrategy>>,
  ): Record<AiMode, Record<TaskCategory, ModelStrategy>> {
    const result = structuredClone(DEFAULT_ROUTING_TABLE);
    for (const mode of Object.keys(stored) as AiMode[]) {
      if (!result[mode]) continue;
      for (const task of Object.keys(stored[mode]) as TaskCategory[]) {
        const entry = stored[mode][task];
        if (entry?.primary) {
          result[mode][task] = {
            primary: {
              ...entry.primary,
              provider: this.resolveOpensourceAlias(entry.primary.provider, 'routing_table'),
            },
            fallbacks: (entry.fallbacks ?? []).map((fb) => ({
              ...fb,
              provider: this.resolveOpensourceAlias(fb.provider, 'routing_table'),
            })),
          };
        }
      }
    }
    return result;
  }

  /**
   * A call succeeded. With the dispatch's preferences, the success resets the
   * circuit of the credential that was used (a BYOK success never resets the
   * platform key's circuit); without them, the platform key's.
   */
  private recordProviderSuccess(provider: AiProvider, latencyMs: number, preferences?: AiPreferences): void {
    const canonical = this.resolveOpensourceAlias(provider, 'metrics');
    const metrics = this.providerMetrics.get(canonical);
    if (metrics) {
      metrics.totalCalls++;
      metrics.latencies.push(latencyMs);
      if (metrics.latencies.length > 500) {
        metrics.latencies = metrics.latencies.slice(-250);
      }
    }

    // Reset circuit breaker on success
    const byokId = this.byokCircuitId(canonical, preferences);
    if (byokId) {
      this.byokCircuitBreakers.delete(byokId);
      return;
    }
    const circuit = this.circuitBreakers.get(canonical);
    if (circuit) {
      circuit.failures = 0;
      circuit.openUntil = null;
    }
  }

  /**
   * A call failed. With the dispatch's preferences, the failure counts against
   * the circuit of the credential that was used (R0-07 review ST-1): a BYOK
   * key's failures open only that key's circuit. Without them, the platform's.
   *
   * Only a failure whose class says the provider or the credential cannot serve
   * counts toward a circuit (RR-GATEWAY-TYPED-FAILURES): server, network,
   * timeout, auth, quota_exhausted and unknown. A rate limit, a bad request or
   * the caller's own abort is recorded in the metrics (it was a failed call)
   * and in lastFailureClass, and leaves the circuit as it was: three 429s on
   * the platform key must not take the provider away from every business for
   * the cooldown.
   */
  /**
   * RR-STRUCTURED-PARSE-INVALID-STATE: the provider answered (that call is
   * already in totalCalls through recordProviderSuccess) but the answer
   * violated the expected contract. Health shows it as an error with class
   * 'contract_violation'; no circuit is touched and no second call is counted.
   */
  private recordContractViolation(provider: AiProvider, preferences?: AiPreferences): void {
    const canonical = this.resolveOpensourceAlias(provider, 'metrics');
    const metrics = this.providerMetrics.get(canonical);
    if (!metrics) return;
    metrics.totalErrors++;
    metrics.lastErrorAt = new Date();
    // As in recordProviderError: only the platform credential's failures set the class every business sees.
    if (!this.byokCircuitId(provider, preferences)) metrics.lastFailureClass = 'contract_violation';
  }

  private recordProviderError(
    provider: AiProvider,
    preferences?: AiPreferences,
    failureClass: ProviderFailureClass = 'unknown',
  ): void {
    const canonical = this.resolveOpensourceAlias(provider, 'metrics');
    const metrics = this.providerMetrics.get(canonical);
    const byokId = this.byokCircuitId(canonical, preferences);
    if (metrics) {
      metrics.totalCalls++;
      metrics.totalErrors++;
      metrics.lastErrorAt = new Date();
      // The class is shown to every business: only the platform credential's failures set it.
      if (!byokId) metrics.lastFailureClass = failureClass;
    }

    if (!failureCountsTowardCircuit(failureClass)) return;

    let circuit: CircuitBreakerState | undefined;
    if (byokId) {
      circuit = this.byokCircuitBreakers.get(byokId);
      if (!circuit) {
        if (this.byokCircuitBreakers.size >= ModelGatewayService.MAX_BYOK_CIRCUITS) {
          // Oldest first (Map keeps insertion order).
          const oldest = this.byokCircuitBreakers.keys().next().value;
          if (oldest !== undefined) this.byokCircuitBreakers.delete(oldest);
        }
        circuit = { failures: 0, lastFailureAt: null, openUntil: null };
        this.byokCircuitBreakers.set(byokId, circuit);
      }
    } else {
      circuit = this.circuitBreakers.get(canonical);
    }
    if (circuit) {
      circuit.failures++;
      circuit.lastFailureAt = new Date();

      if (circuit.failures >= ModelGatewayService.CIRCUIT_BREAKER_FAILURE_THRESHOLD) {
        circuit.openUntil = new Date(Date.now() + ModelGatewayService.CIRCUIT_BREAKER_COOLDOWN_MS);
        this.logger.warn(
          `Circuit breaker opened for ${canonical}${byokId ? " (a business's own key)" : ''} after ${failureClass} until ${circuit.openUntil.toISOString()}`,
        );
      }
    }
  }

  /** Whether an attempt is retried in place: by the failure's class, never by a bare substring. */
  private isRetryable(error: unknown): boolean {
    return failureIsRetryable(classifyProviderFailure(error));
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
