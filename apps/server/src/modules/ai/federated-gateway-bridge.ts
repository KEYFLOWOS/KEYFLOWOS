import { logNonFatalError } from '../../core/observability/non-fatal-error';
import type {
  FederatedChatMessage,
  FederatedInferenceAdapter,
  FederatedPoolSnapshot,
} from './federated-inference.adapter';
import type {
  GatewayMessage,
  GatewayRequest,
  GatewayResponse,
  ModelStrategy,
  StreamChunk,
} from './model-gateway.service';

export const DEFAULT_OLLAMA_FALLBACK_MODEL = 'qwen2.5-coder:7b';
const SAFE_OLLAMA_MODEL_RE = /^[a-z0-9][a-z0-9._:/-]{1,95}$/i;
const OLLAMA_DISCOVERY_TTL_MS = 30_000;
const OLLAMA_DISCOVERY_TIMEOUT_MS = 1_500;

interface OllamaDiscoveryCacheEntry {
  models: string[];
  expiresAt: number;
}

const ollamaDiscoveryCache = new Map<string, OllamaDiscoveryCacheEntry>();

export interface FederatedFabricStatusView {
  configured: boolean;
  mode: 'FEDERATED_ZERO_DOLLAR' | 'DIRECT_OLLAMA' | 'CLOUD_ONLY';
  activeLocalNodes: number;
  totalNodes: number;
  overflowPolicy: string | null;
  directOllamaConfigured: boolean;
  installedModels: string[];
  defaultOllamaModel: string | null;
  preferLocalOllama: boolean;
  snapshot: FederatedPoolSnapshot | null;
}

export function clearOllamaDiscoveryCache(): void {
  ollamaDiscoveryCache.clear();
}

export function normalizeOllamaBaseUrl(raw = process.env.OLLAMA_BASE_URL): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  return trimmed.replace(/\/+$/, '').replace(/\/v1$/i, '');
}

export function normalizeOllamaV1BaseUrl(raw = process.env.OLLAMA_BASE_URL): string | null {
  const base = normalizeOllamaBaseUrl(raw);
  return base ? `${base}/v1` : null;
}

export function shouldPreferLocalOllama(): boolean {
  const flag = (process.env.OLLAMA_PREFER_LOCAL || '').trim().toLowerCase();
  return flag === 'true' || flag === '1';
}

export function getCachedOllamaModels(rawBaseUrl = process.env.OLLAMA_BASE_URL): string[] {
  const base = normalizeOllamaBaseUrl(rawBaseUrl);
  if (!base) return [];
  const entry = ollamaDiscoveryCache.get(base);
  if (!entry || entry.expiresAt <= Date.now()) return [];
  return [...entry.models];
}

export async function discoverOllamaModels(options?: {
  baseUrl?: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
  forceRefresh?: boolean;
}): Promise<string[]> {
  const base = normalizeOllamaBaseUrl(options?.baseUrl ?? process.env.OLLAMA_BASE_URL);
  if (!base) return [];

  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = ollamaDiscoveryCache.get(base);
    if (cached && cached.expiresAt > now) {
      return [...cached.models];
    }
  }

  const fetchImpl = options?.fetcher ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') return [];

  try {
    const res = await fetchImpl(`${base}/api/tags`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(options?.timeoutMs ?? OLLAMA_DISCOVERY_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const payload = (await res.json().catch(() => null)) as {
      models?: Array<{ name?: unknown; model?: unknown }>;
    } | null;
    const rawList = Array.isArray(payload?.models) ? payload.models : [];
    const models = Array.from(
      new Set(
        rawList
          .map((item) =>
            typeof item?.name === 'string'
              ? item.name.trim()
              : typeof item?.model === 'string'
                ? item.model.trim()
                : '',
          )
          .filter((name) => SAFE_OLLAMA_MODEL_RE.test(name)),
      ),
    );
    ollamaDiscoveryCache.set(base, {
      models,
      expiresAt: now + OLLAMA_DISCOVERY_TTL_MS,
    });
    return [...models];
  } catch (err: unknown) {
    logNonFatalError('federated-gateway-bridge:ollama-discovery', err);
    return [];
  }
}

export function resolveDefaultOllamaModel(discoveredModels?: readonly string[]): string {
  const configured = (process.env.OLLAMA_DEFAULT_MODEL || '').trim();
  if (configured && SAFE_OLLAMA_MODEL_RE.test(configured)) {
    return configured;
  }
  const models = discoveredModels && discoveredModels.length > 0
    ? discoveredModels
    : getCachedOllamaModels();
  if (models.length > 0) {
    return models[0];
  }
  return DEFAULT_OLLAMA_FALLBACK_MODEL;
}

export function resolveOllamaModelForDispatch(
  requestedModel: string,
  rawBaseUrl = process.env.OLLAMA_BASE_URL,
): string {
  const trimmed = (requestedModel || '').trim();
  const cached = getCachedOllamaModels(rawBaseUrl);
  if (!trimmed || trimmed === 'auto' || trimmed === 'default' || trimmed === 'local') {
    return resolveDefaultOllamaModel(cached);
  }
  if (cached.length > 0 && !cached.includes(trimmed)) {
    const exactBase = cached.find((m) => m.split(':')[0] === trimmed);
    return exactBase ?? resolveDefaultOllamaModel(cached);
  }
  return trimmed;
}

export function promoteOllamaIfPreferred(
  strategy: ModelStrategy,
  ollamaAvailable: boolean,
): ModelStrategy {
  if (!ollamaAvailable || !shouldPreferLocalOllama() || strategy.primary.provider === 'ollama') {
    return strategy;
  }
  const model = resolveDefaultOllamaModel();
  return {
    primary: { provider: 'ollama', model },
    fallbacks: [strategy.primary, ...strategy.fallbacks].filter(
      (c) => !(c.provider === 'ollama' && c.model === model),
    ),
  };
}

export function isOllamaToolsUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /does not support tools|tool[_\s-]?call(?:ing|s)?\s+(?:is\s+)?not\s+supported/i.test(msg);
}

/**
 * Guard against empty `{}` provider stubs injected by Nest TestingModule specs.
 */
export function isFederatedAdapterConfigured(
  adapter?: FederatedInferenceAdapter,
): adapter is FederatedInferenceAdapter {
  return (
    !!adapter &&
    typeof adapter.isConfigured === 'function' &&
    typeof adapter.dispatch === 'function' &&
    adapter.isConfigured()
  );
}

function mergeInstalledModels(discoveredModels?: readonly string[]): string[] {
  const configured = (process.env.OLLAMA_DEFAULT_MODEL || '').trim();
  const base = discoveredModels && discoveredModels.length > 0
    ? [...discoveredModels]
    : getCachedOllamaModels();
  if (configured && SAFE_OLLAMA_MODEL_RE.test(configured) && !base.includes(configured)) {
    base.unshift(configured);
  }
  return base;
}

export function buildFederatedFabricStatus(
  adapter?: FederatedInferenceAdapter,
  discoveredModels?: readonly string[],
): FederatedFabricStatusView {
  const directOllamaConfigured = !!normalizeOllamaBaseUrl();
  const installedModels = mergeInstalledModels(discoveredModels);
  const preferLocalOllama = shouldPreferLocalOllama();

  if (isFederatedAdapterConfigured(adapter) && typeof adapter.getPrivacySafeSnapshot === 'function') {
    const snapshot = adapter.getPrivacySafeSnapshot();
    const activeLocalNodes = snapshot.nodes.filter(
      (n) => n.costPer1MTokensUsd === 0 && n.circuitState === 'CLOSED',
    ).length;
    return {
      configured: true,
      mode: 'FEDERATED_ZERO_DOLLAR',
      activeLocalNodes,
      totalNodes: snapshot.nodes.length,
      overflowPolicy: snapshot.overflowPolicy,
      directOllamaConfigured,
      installedModels,
      defaultOllamaModel: resolveDefaultOllamaModel(installedModels),
      preferLocalOllama,
      snapshot,
    };
  }
  if (directOllamaConfigured) {
    return {
      configured: true,
      mode: 'DIRECT_OLLAMA',
      activeLocalNodes: 1,
      totalNodes: 1,
      overflowPolicy: 'DIRECT_SINGLE_NODE',
      directOllamaConfigured: true,
      installedModels,
      defaultOllamaModel: resolveDefaultOllamaModel(installedModels),
      preferLocalOllama,
      snapshot: null,
    };
  }
  return {
    configured: false,
    mode: 'CLOUD_ONLY',
    activeLocalNodes: 0,
    totalNodes: 0,
    overflowPolicy: null,
    directOllamaConfigured: false,
    installedModels: [],
    defaultOllamaModel: null,
    preferLocalOllama,
    snapshot: null,
  };
}

export async function buildFederatedFabricStatusLive(
  adapter?: FederatedInferenceAdapter,
  options?: { fetcher?: typeof fetch; timeoutMs?: number },
): Promise<FederatedFabricStatusView> {
  const discovered = normalizeOllamaBaseUrl()
    ? await discoverOllamaModels({ fetcher: options?.fetcher, timeoutMs: options?.timeoutMs })
    : [];
  return buildFederatedFabricStatus(adapter, discovered);
}

export async function dispatchViaFederatedAdapter(
  adapter: FederatedInferenceAdapter,
  messages: GatewayMessage[],
  model: string,
  request: GatewayRequest,
): Promise<Omit<GatewayResponse, 'provider' | 'model' | 'latencyMs' | 'fallbackUsed' | 'fallbackProvider'>> {
  const fedMessages: FederatedChatMessage[] = messages.map((m) => ({
    role: m.role,
    content:
      typeof m.content === 'string'
        ? m.content
        : Array.isArray(m.content)
          ? m.content
              .map((part) => (typeof part.text === 'string' ? part.text : ''))
              .filter(Boolean)
              .join('\n')
          : '',
  }));

  const result = await adapter.dispatch({
    businessId: request.businessId || 'system',
    model,
    messages: fedMessages,
    temperature: request.temperature,
    maxTokens: request.maxTokens,
  });

  if (!result.ok) {
    throw new Error(result.reason || 'Federated local inference node unavailable');
  }

  const content = result.content ?? '';
  const promptChars = fedMessages.reduce((acc, m) => acc + m.content.length, 0);
  const promptTokens = Math.max(1, Math.ceil(promptChars / 4));
  const completionTokens = Math.max(0, Math.ceil(content.length / 4));
  const costUsd =
    typeof result.costUsd === 'number' && Number.isFinite(result.costUsd)
      ? Math.round(result.costUsd * 10000) / 10000
      : 0;

  return {
    content,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      estimatedCost: costUsd,
      costStatus: 'priced',
    },
  };
}

export async function* streamViaFederatedAdapter(
  adapter: FederatedInferenceAdapter,
  messages: GatewayMessage[],
  model: string,
  request: GatewayRequest,
): AsyncGenerator<StreamChunk> {
  const response = await dispatchViaFederatedAdapter(adapter, messages, model, request);
  if (response.content) {
    yield { type: 'content_delta', content: response.content };
  }
  yield { type: 'usage', usage: response.usage };
  yield { type: 'done' };
}

function stripToolsFromRequest(request: GatewayRequest): GatewayRequest {
  const { tools: _strippedTools, toolChoice: _strippedToolChoice, ...withoutTools } = request;
  void _strippedTools;
  void _strippedToolChoice;
  return withoutTools;
}

export async function callOllamaWithToolsRetry<T>(
  request: GatewayRequest,
  run: (effectiveRequest: GatewayRequest) => Promise<T>,
): Promise<T> {
  try {
    return await run(request);
  } catch (err: unknown) {
    if (request.tools && request.tools.length > 0 && isOllamaToolsUnsupportedError(err)) {
      return await run(stripToolsFromRequest(request));
    }
    throw err;
  }
}

export async function* streamOllamaWithToolsRetry(
  request: GatewayRequest,
  run: (effectiveRequest: GatewayRequest) => AsyncGenerator<StreamChunk>,
): AsyncGenerator<StreamChunk> {
  let yieldedAny = false;
  try {
    for await (const chunk of run(request)) {
      yieldedAny = true;
      yield chunk;
    }
  } catch (err: unknown) {
    if (!yieldedAny && request.tools && request.tools.length > 0 && isOllamaToolsUnsupportedError(err)) {
      yield* run(stripToolsFromRequest(request));
      return;
    }
    throw err;
  }
}
