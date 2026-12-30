import { ServiceUnavailableException } from '@nestjs/common';
import type { ContractType } from './ai-output-contracts';
import type { CostStatus } from './llm-cost.service';
import type { AI_CAPACITY_CODE } from './llm-admission';
import type {
  GatewayResponseFormat,
  GatewayOutputStrategy,
  GatewayContentParseState,
} from './response-format';
import type { ProviderFailureClass } from './provider-failure-class';
import type {
  ActorAuthorityLevel,
  CanonicalOperationId,
  EscalationEvidence,
  ModelAuthorizationGrant,
  TrustedOperationBinding,
} from './llm-mechanism-registry';

export type { GatewayResponseFormat, GatewayOutputStrategy, GatewayContentParseState };

/**
 * RR-PROMPT-CACHE-PREFIX: Anthropic's prompt caching requires >= 1,024 tokens
 * (~4,096 characters) per cacheable block; shorter system prompts are sent as
 * plain strings without a `cache_control` breakpoint.
 */
export const ANTHROPIC_CACHE_MIN_CHARS = 4096;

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
    cachedPromptTokens?: number;
    cacheWriteTokens?: number;
    estimatedCost: number;
    costStatus?: CostStatus;
  };
  latencyMs: number;
  fallbackUsed: boolean;
  fallbackProvider?: AiProvider;
  contractValidation?: ContractValidationResult;
  outputState?: GatewayOutputState;
  outputStrategy?: GatewayOutputStrategy;
  contentParse?: GatewayContentParseState;
}

/**
 * RR-STREAM-ERROR-NO-EFFECTS review SEC-A: a provider stream that reported an
 * error part-way, or ended before its end marker. `providerErrorType` is the
 * provider's error type only (e.g. overloaded_error), never its message.
 */
export class ProviderStreamError extends Error {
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
  code?: AiUnavailableCode | 'ai_budget_cap_exceeded' | typeof AI_CAPACITY_CODE;
  reason?: AiDisabledReason;
}

export type AiUnavailableCode = 'provider_not_configured' | 'provider_unavailable';

export type AiDisabledReason = 'key_disabled';

export const KEY_DISABLED_NOT_COVERED: ReadonlyArray<{ file: string; path: string }> = [];

export function keyDisabledRefusal(): ServiceUnavailableException {
  const code: AiUnavailableCode = 'provider_not_configured';
  const reason: AiDisabledReason = 'key_disabled';
  const message = 'No AI providers available: KEY is switched off on this server (KEY_DISABLED)';
  return new ServiceUnavailableException({ code, reason, service: 'ai', message, error: 'Service Unavailable' });
}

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
  overall: {
    budgetCap: number | null;
    spent: number;
    remaining: number | null;
    utilizationPct: number | null;
    isOverBudget: boolean;
    isNearLimit: boolean;
  };
  byProvider: ProviderBudgetStatus[];
  unpricedCalls: number;
  periodStart: Date;
  periodEnd: Date;
}

export interface AiPreferences {
  aiMode: AiMode;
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

export const SELECTABLE_PROVIDERS: AiProvider[] = ['openai', 'anthropic', 'google', 'xai', 'kimi'];

export const ALL_PROVIDERS: AiProvider[] = [...SELECTABLE_PROVIDERS, 'native', 'ollama', 'openrouter'];

export const DEFAULT_PREFERENCES: AiPreferences = {
  aiMode: 'balanced',
};

export const BUDGET_NEAR_LIMIT_THRESHOLD = 0.85;

export interface ProviderMetrics {
  totalCalls: number;
  totalErrors: number;
  latencies: number[];
  lastErrorAt: Date | null;
  lastFailureClass: ProviderFailureClass | null;
}

export interface CircuitBreakerState {
  failures: number;
  lastFailureAt: Date | null;
  openUntil: Date | null;
}
