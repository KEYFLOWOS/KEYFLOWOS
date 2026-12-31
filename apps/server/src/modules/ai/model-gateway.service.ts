import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger, Inject, Optional, ServiceUnavailableException, HttpException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { randomBytes, scryptSync } from 'crypto';
import OpenAI from 'openai';
import {
  AiContractViolationError,
  validateOutputContract,
  type ContractType,
  type ContractViolationAttempt,
} from './ai-output-contracts';
import { LLMCostService, priceFor, costStatusFor, computeTokenCost, type CostStatus } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';
import { REDIS_CLIENT } from '../../core/redis/redis.constants';
import { AI_CAPACITY_CODE, AI_CAPACITY_HUMAN_MESSAGE, AiCapacityExceededException, LlmAdmissionController, isAiCapacityException, type AdmissionRedisLike } from './llm-admission';
export { AI_CAPACITY_CODE, AI_CAPACITY_HUMAN_MESSAGE, AiCapacityExceededException, LlmAdmissionController, isAiCapacityException };
import {
  traceGatewayAttemptError,
  traceGatewayAttemptUsage,
  type GatewayTraceMeta,
} from './model-gateway-trace.helper';
import { FederatedInferenceAdapter } from './federated-inference.adapter';
import { LocalMeshProviderService } from './local-mesh-provider.service';
import {
  buildFederatedFabricStatus, buildFederatedFabricStatusLive, callOllamaWithToolsRetry,
  dispatchViaFederatedAdapter, isFederatedAdapterConfigured, normalizeOllamaV1BaseUrl,
  promoteOllamaIfPreferred, resolveDefaultOllamaModel, resolveOllamaModelForDispatch,
  streamOllamaWithToolsRetry, streamViaFederatedAdapter,
} from './federated-gateway-bridge';
import {
  prepareProviderResponseFormat,
  finalizeResponseFormatOutput,
} from './response-format';
import {
  classifyProviderFailure,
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
  authorizeModelInvocation,
  bindTrustedOperation,
  computeInputDigest,
  isConstitutionalPolicyDenial,
  recordModelProviderAttempt,
  recordModelProviderSuccess,
  resolveEscalationEvidenceForDoor,
  verifyAuthorizationGrant,
  type ModelAuthorizationGrant,
} from './llm-mechanism-registry';
import {
  MeteredAiGatewayFacade,
  type AiCreditMeterPort,
  type MeteredLlmInvocation,
  type MeteredLlmResult,
} from './metered-ai-gateway.facade';
import {
  ALL_PROVIDERS,
  ANTHROPIC_CACHE_MIN_CHARS,
  DEFAULT_PREFERENCES,
  KEY_DISABLED_NOT_COVERED,
  ProviderStreamError,
  SELECTABLE_PROVIDERS,
  keyDisabledBootLine,
  keyDisabledRefusal,
  type AiDisabledReason,
  type AiMode,
  type AiPreferences,
  type AiProvider,
  type AiUnavailableCode,
  type BudgetCaps,
  type BudgetStatus,
  type CircuitBreakerState,
  type ContractValidationResult,
  type GatewayContentParseState,
  type GatewayMessage,
  type GatewayOutputState,
  type GatewayOutputStrategy,
  type GatewayRequest,
  type GatewayResponse,
  type GatewayResponseFormat,
  type GatewayToolCall,
  type GatewayToolDefinition,
  type ModelStrategy,
  type ProviderBudgetStatus,
  type ProviderHealth,
  type ProviderMetrics,
  type StreamChunk,
  type TaskCategory,
} from './model-gateway.types';
export {
  ALL_PROVIDERS,
  ANTHROPIC_CACHE_MIN_CHARS,
  KEY_DISABLED_NOT_COVERED,
  SELECTABLE_PROVIDERS,
  keyDisabledBootLine,
  keyDisabledRefusal,
  type AiDisabledReason,
  type AiMode,
  type AiPreferences,
  type AiProvider,
  type AiUnavailableCode,
  type BudgetCaps,
  type BudgetStatus,
  type ContractValidationResult,
  type GatewayContentParseState,
  type GatewayMessage,
  type GatewayOutputState,
  type GatewayOutputStrategy,
  type GatewayRequest,
  type GatewayResponse,
  type GatewayResponseFormat,
  type GatewayToolCall,
  type GatewayToolDefinition,
  type ModelStrategy,
  type ProviderBudgetStatus,
  type ProviderHealth,
  type StreamChunk,
  type TaskCategory,
};
import {
  buildAnthropicMessages,
  buildAnthropicToolSchema,
  buildOpenAiCompatTool,
  buildOpenAiCompatTools,
  normalizeGatewayMessages,
  parseAnthropicToolArguments,
} from './model-gateway-anthropic-codec';
import {
  buildBudgetStatus,
  byokKeyForProvider,
  decryptGatewaySecret,
  encryptGatewaySecret,
  fetchCurrentMonthSpend,
  filterCandidatesByBudget,
  getProviderBudgetCap,
  hasBudgetCaps,
  mergeRoutingTableWithDefaults,
  safeDecryptGatewaySecret,
} from './model-gateway-budget.helper';
import { GatewayCircuitBreaker } from './model-gateway-circuit-breaker';

const PROVIDER_DEFAULT_MODEL: Partial<Record<AiProvider, string>> = {
  openai: 'gpt-4o',
  anthropic: 'claude-3-5-sonnet-20241022',
  xai: 'grok-2',
  kimi: 'moonshot-v1-32k',
  google: 'gemini-2.0-flash',
};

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

function buildOpenAiCompatParams(
  provider: string,
  model: string,
  messages: GatewayMessage[],
  request: GatewayRequest,
): { params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming; outputStrategy: GatewayOutputStrategy } {
  const prepared = prepareProviderResponseFormat(provider, messages, request.responseFormat);
  const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
    model,
    messages: prepared.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    max_tokens: request.maxTokens ?? 500,
    temperature: request.temperature ?? 0.7,
  };
  if (prepared.responseFormatParam) {
    params.response_format = prepared.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
  }
  return { params, outputStrategy: prepared.outputStrategy };
}

function buildOpenAiCompatStreamParams(
  provider: string,
  model: string,
  messages: GatewayMessage[],
  request: GatewayRequest,
): { params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming; outputStrategy: GatewayOutputStrategy } {
  const prepared = prepareProviderResponseFormat(provider, messages, request.responseFormat);
  const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
    model,
    messages: prepared.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    max_tokens: request.maxTokens ?? 500,
    temperature: request.temperature ?? 0.7,
    stream: true,
    stream_options: { include_usage: true },
  };
  if (prepared.responseFormatParam) {
    params.response_format = prepared.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
  }
  return { params, outputStrategy: prepared.outputStrategy };
}

@Injectable()
export class ModelGatewayService {
  private readonly logger = new Logger(ModelGatewayService.name);

  private readonly openai: OpenAI;
  private readonly providerClients = new Map<AiProvider, { configured: boolean }>();
  private readonly breaker = new GatewayCircuitBreaker(this.logger, (p, ctx) =>
    this.resolveOpensourceAlias(p, ctx),
  );
  private readonly providerMetrics: Map<AiProvider, ProviderMetrics> = this.breaker.providerMetrics;
  private readonly circuitBreakers: Map<AiProvider, CircuitBreakerState> = this.breaker.circuitBreakers;
  private readonly byokCircuitBreakers: Map<string, CircuitBreakerState> = this.breaker.byokCircuitBreakers;
  private readonly preferencesCache = new Map<string, { data: AiPreferences; expiresAt: number }>();
  private readonly encryptionKey: Buffer;
  private readonly byokEncryptionAvailable: boolean;
  private routingTable: Record<AiMode, Record<TaskCategory, ModelStrategy>>;
  private routingTableLoaded = false;
  private readonly lifecycleCatalog: readonly ModelLifecycleEntry[];

  private static readonly PREFERENCES_TTL_MS = 120_000;
  private static readonly MAX_RETRIES = 2;
  private static readonly RETRY_DELAY_MS = 500;
  /** V1-24: whether this process has logged the KEY_DISABLED boot line. */
  private static keyDisabledAnnounced = false;
  /** RR-OPENSOURCE-PROVIDER-SPLIT: warn at most once per gateway instance when deprecated 'opensource' alias is resolved. */
  private opensourceAliasWarned = false;
  private admission?: LlmAdmissionController;

  private static readonly DEFAULT_UPSTREAM_TIMEOUT_MS = Math.max(
    5_000,
    Number(process.env.AI_UPSTREAM_TIMEOUT_MS) || 60_000,
  );
  private static readonly STREAM_UPSTREAM_TIMEOUT_MS = Math.max(
    10_000,
    Number(process.env.AI_STREAM_UPSTREAM_TIMEOUT_MS) || 120_000,
  );
  private static readonly MAX_POOLED_CLIENTS = 64;
  private pooledOpenAiClientSeq = 0;
  private readonly pooledOpenAiClients = new Map<
    number,
    { apiKey: string; baseURL: string; timeoutMs: number; client: OpenAI }
  >();

  private getOpenAiClient(
    apiKey: string,
    baseURL?: string,
    timeoutMs: number = ModelGatewayService.DEFAULT_UPSTREAM_TIMEOUT_MS,
  ): OpenAI {
    const normalizedBaseUrl = baseURL ?? 'openai-default';
    for (const [entryId, entry] of this.pooledOpenAiClients) {
      if (
        entry.baseURL === normalizedBaseUrl &&
        entry.timeoutMs === timeoutMs &&
        entry.apiKey === apiKey
      ) {
        // Refresh LRU position
        this.pooledOpenAiClients.delete(entryId);
        this.pooledOpenAiClients.set(entryId, entry);
        return entry.client;
      }
    }
    const client = new OpenAI({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
      timeout: timeoutMs,
      maxRetries: 0,
    });
    if (this.pooledOpenAiClients.size >= ModelGatewayService.MAX_POOLED_CLIENTS) {
      const oldestKey = this.pooledOpenAiClients.keys().next().value;
      if (oldestKey !== undefined) this.pooledOpenAiClients.delete(oldestKey);
    }
    const entryId = ++this.pooledOpenAiClientSeq;
    this.pooledOpenAiClients.set(entryId, {
      apiKey,
      baseURL: normalizedBaseUrl,
      timeoutMs,
      client,
    });
    return client;
  }

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    private readonly llmCost: LLMCostService,
    private readonly langfuse: LangfuseService,
    @Optional() @Inject(MODEL_LIFECYCLE_CATALOG_TOKEN) lifecycleCatalog?: readonly ModelLifecycleEntry[],
    @Optional() @Inject(FederatedInferenceAdapter) private readonly federatedAdapter?: FederatedInferenceAdapter,
    @Optional() @Inject(REDIS_CLIENT) redis?: AdmissionRedisLike,
    @Optional() @Inject(LocalMeshProviderService) private readonly localMeshProvider?: LocalMeshProviderService,
  ) {
    this.lifecycleCatalog = lifecycleCatalog ?? MODEL_LIFECYCLE_CATALOG;
    this.admission = new LlmAdmissionController(redis);
    if (this.localMeshProvider) this.logger.debug('LocalMeshProviderService attached');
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
      timeout: ModelGatewayService.DEFAULT_UPSTREAM_TIMEOUT_MS,
      maxRetries: 0,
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
    return encryptGatewaySecret(plaintext, this.encryptionKey);
  }

  private decryptSecret(ciphertext: string): string {
    return decryptGatewaySecret(ciphertext, this.encryptionKey);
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

    const admissionSlot = await (this.admission ??= new LlmAdmissionController()).acquire(request.businessId);
    try {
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
    } finally {
      await admissionSlot.release();
    }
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

    const acquired = await (this.admission ??= new LlmAdmissionController()).acquireOrStreamError(request.businessId);
    if (!acquired.ok) { yield acquired.errorChunk; return; }
    const admissionSlot = acquired.slot;
    try {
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
    } finally {
      await admissionSlot.release();
    }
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
    const client = byokKey
      ? this.getOpenAiClient(byokKey, undefined, ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS)
      : this.openai;

    const { params } = buildOpenAiCompatStreamParams('openai', model, messages, request);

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
      signal: AbortSignal.timeout(ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS),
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

    const client = this.getOpenAiClient(
      apiKey,
      'https://api.x.ai/v1',
      ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS,
    );

    const { params } = buildOpenAiCompatStreamParams('xai', model, messages, request);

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

    const client = this.getOpenAiClient(
      apiKey,
      'https://api.moonshot.cn/v1',
      ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS,
    );

    const { params } = buildOpenAiCompatStreamParams('kimi', model, messages, request);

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

    const client = this.getOpenAiClient(
      apiKey,
      baseURL,
      ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS,
    );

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
    const client = this.getOpenAiClient('ollama', baseURL, ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS);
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
    const client = this.getOpenAiClient(
      openrouterKey,
      'https://openrouter.ai/api/v1',
      ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS,
    );
    yield* this.streamOpenAiCompatDirect(client, 'openrouter', messages, model, request);
  }

  private async *streamOpenAiCompatDirect(
    client: OpenAI,
    providerLabel: 'native' | 'ollama' | 'openrouter',
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
  ): AsyncGenerator<StreamChunk> {

    const { params } = buildOpenAiCompatStreamParams(providerLabel, model, messages, request);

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
    return hasBudgetCaps(caps);
  }

  private getProviderBudgetCap(provider: AiProvider, caps?: BudgetCaps): number | undefined {
    return getProviderBudgetCap(provider, caps);
  }

  private filterCandidatesByBudget(
    candidates: Array<{ provider: AiProvider; model: string }>,
    budgetCaps?: BudgetCaps,
    spendByProvider?: Record<string, number>,
    totalSpend?: number,
  ): Array<{ provider: AiProvider; model: string }> {
    return filterCandidatesByBudget(candidates, budgetCaps, spendByProvider, totalSpend, this.logger);
  }

  async getCurrentMonthSpend(businessId: string): Promise<{ total: number; byProvider: Record<string, number> }> {
    return fetchCurrentMonthSpend(this.prisma, businessId);
  }

  async getBudgetStatus(businessId: string): Promise<BudgetStatus> {
    const preferences = await this.getPreferences(businessId);
    const spend = await this.getCurrentMonthSpend(businessId);
    return buildBudgetStatus(this.prisma, businessId, preferences.budgetCaps, spend);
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

  private byokKeyFor(provider: AiProvider, preferences: AiPreferences): string | undefined {
    return byokKeyForProvider(provider, preferences);
  }

  private byokCircuitId(provider: AiProvider, preferences?: AiPreferences): string | null {
    return this.breaker.byokCircuitId(provider, preferences);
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

  private isCircuitOpen(provider: AiProvider, preferences?: AiPreferences): boolean {
    return this.breaker.isCircuitOpen(provider, preferences);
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
    return normalizeGatewayMessages(messages, provider);
  }

  private parseAnthropicToolArguments(rawArgs: unknown) {
    return parseAnthropicToolArguments(rawArgs);
  }

  private buildAnthropicToolSchema(tool: GatewayToolDefinition): Record<string, unknown> {
    return buildAnthropicToolSchema(tool);
  }

  private buildOpenAiCompatTool(
    t: GatewayToolDefinition,
  ): OpenAI.Chat.Completions.ChatCompletionTool {
    return buildOpenAiCompatTool(t);
  }

  private buildOpenAiCompatTools(
    tools: GatewayToolDefinition[],
  ): OpenAI.Chat.Completions.ChatCompletionTool[] {
    return buildOpenAiCompatTools(tools);
  }

  private buildAnthropicMessages(messages: GatewayMessage[]) {
    return buildAnthropicMessages(messages);
  }

  private async callOpenAi(
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
    byokKey?: string,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
    const client = byokKey
      ? this.getOpenAiClient(byokKey)
      : this.openai;

    const { params, outputStrategy } = buildOpenAiCompatParams('openai', model, messages, request);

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

    return {
      ...finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, outputStrategy),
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
      signal: AbortSignal.timeout(ModelGatewayService.DEFAULT_UPSTREAM_TIMEOUT_MS),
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

    return {
      ...finalizeResponseFormatOutput(content, request.responseFormat, preparedFormat.outputStrategy),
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

    const client = this.getOpenAiClient(apiKey, 'https://api.x.ai/v1');

    const { params, outputStrategy } = buildOpenAiCompatParams('xai', model, messages, request);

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

    return {
      ...finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, outputStrategy),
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

    const client = this.getOpenAiClient(apiKey, 'https://api.moonshot.cn/v1');

    const { params, outputStrategy } = buildOpenAiCompatParams('kimi', model, messages, request);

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

    return {
      ...finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, outputStrategy),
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

    const client = this.getOpenAiClient(
      apiKey,
      'https://generativelanguage.googleapis.com/v1beta/openai/',
    );

    const { params, outputStrategy } = buildOpenAiCompatParams('google', model, messages, request);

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

    return {
      ...finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, outputStrategy),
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

    const client = this.getOpenAiClient(
      apiKey,
      'https://generativelanguage.googleapis.com/v1beta/openai/',
      ModelGatewayService.STREAM_UPSTREAM_TIMEOUT_MS,
    );

    const { params } = buildOpenAiCompatStreamParams('google', model, messages, request);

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

    const client = this.getOpenAiClient(apiKey, baseURL);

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
    const client = this.getOpenAiClient('ollama', baseURL);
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
    const client = this.getOpenAiClient(openrouterKey, 'https://openrouter.ai/api/v1');
    return this.callOpenAiCompatDirect(client, messages, model, request);
  }

  private async callOpenAiCompatDirect(
    client: OpenAI,
    messages: GatewayMessage[],
    model: string,
    request: GatewayRequest,
  ): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {

    const { params, outputStrategy } = buildOpenAiCompatParams('opensource', model, messages, request);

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

    return {
      ...finalizeResponseFormatOutput(choice?.message?.content ?? null, request.responseFormat, outputStrategy),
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
    return safeDecryptGatewaySecret(value, this.encryptionKey);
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
    return this.breaker.getProviderHealth(this.providerClients);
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
    return mergeRoutingTableWithDefaults(DEFAULT_ROUTING_TABLE, stored, (p, ctx) =>
      this.resolveOpensourceAlias(p, ctx),
    );
  }

  private recordProviderSuccess(provider: AiProvider, latencyMs: number, preferences?: AiPreferences): void {
    this.breaker.recordSuccess(provider, latencyMs, preferences);
  }

  private recordContractViolation(provider: AiProvider, preferences?: AiPreferences): void {
    this.breaker.recordContractViolation(provider, preferences);
  }

  private recordProviderError(
    provider: AiProvider,
    preferences?: AiPreferences,
    failureClass: ProviderFailureClass = 'unknown',
  ): void {
    this.breaker.recordError(provider, preferences, failureClass);
  }

  private isRetryable(error: unknown): boolean {
    return this.breaker.isRetryable(error);
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
