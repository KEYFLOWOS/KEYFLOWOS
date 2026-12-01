import type { AiProvider } from './model-gateway.service';

/**
 * RR-MODEL-LIFECYCLE-GUARD (P124) & KEY-MODEL-REFRESH (P441, D-342 Phase 2.1):
 * Verified model lifecycle catalog (checked 2026-12-01 against official provider docs).
 *
 * Every (provider, modelId) referenced across PROVIDER_DEFAULT_MODEL,
 * DEFAULT_ROUTING_TABLE, TOKEN_COST_PER_1K, and ModelGatewayService has an
 * entry here. ModelGatewayService refuses to dispatch any candidate whose
 * status is 'retired', regardless of origin (default routing table, DB-loaded
 * routing table, preferredProvider / PROVIDER_DEFAULT_MODEL, or per-request
 * providerOverride + modelOverride).
 */

export const MODEL_LIFECYCLE_CATALOG_TOKEN = 'MODEL_LIFECYCLE_CATALOG';

export const MODEL_LIFECYCLE_STATUSES = [
  'active',
  'deprecated',
  'retired',
  'unverified',
] as const;

export type ModelLifecycleStatus = (typeof MODEL_LIFECYCLE_STATUSES)[number];

export interface ModelLifecycleEntry {
  readonly provider: AiProvider;
  readonly modelId: string;
  readonly status: ModelLifecycleStatus;
  readonly retiresOn: string | null;
  readonly source: string | null;
  readonly checkedAt: string | null;
  readonly checkedBy: string | null;
}

const VERIFIED_DATE = '2026-12-01';
const VERIFIED_BY = 'P441-KEY-MODEL-REFRESH';

function verified(
  provider: AiProvider,
  modelId: string,
  status: Exclude<ModelLifecycleStatus, 'unverified'>,
  source: string,
  retiresOn: string | null = null,
): ModelLifecycleEntry {
  return Object.freeze({
    provider,
    modelId,
    status,
    retiresOn,
    source,
    checkedAt: VERIFIED_DATE,
    checkedBy: VERIFIED_BY,
  });
}

const OPENAI_MODELS_DOC = 'https://developers.openai.com/api/docs/models';
const OPENAI_DEPRECATIONS_DOC = 'https://developers.openai.com/api/docs/deprecations';
const ANTHROPIC_MODELS_DOC = 'https://platform.claude.com/docs/en/models/overview';
const ANTHROPIC_DEPRECATIONS_DOC = 'https://platform.claude.com/docs/en/about-claude/model-deprecations';
const GOOGLE_MODELS_DOC = 'https://aistudio.google.com/docs/models';
const GOOGLE_DEPRECATIONS_DOC = 'https://aistudio.google.com/docs/deprecations';
const XAI_MODELS_DOC = 'https://docs.x.ai/developers/models';
const KIMI_MODELS_DOC = 'https://platform.kimi.ai/docs/models';
const SELF_HOSTED_DOC = 'https://github.com/KEYFLOWOS/KEYFLOWOS';

export const MODEL_LIFECYCLE_CATALOG: readonly ModelLifecycleEntry[] = Object.freeze([
  // OpenAI — active chat/reasoning, embeddings, audio
  verified('openai', 'gpt-6.2-astra', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'gpt-6.2-sol', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'gpt-6-luna', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'text-embedding-3-small', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'text-embedding-3-large', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'gpt-4o-mini-tts', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'tts-1', 'active', OPENAI_MODELS_DOC),
  verified('openai', 'whisper-1', 'active', OPENAI_MODELS_DOC),
  // OpenAI — deprecated legacy chat (scheduled shutdown 2027-01-14)
  verified('openai', 'gpt-4o', 'deprecated', OPENAI_DEPRECATIONS_DOC, '2027-01-14'),
  verified('openai', 'gpt-4o-mini', 'deprecated', OPENAI_DEPRECATIONS_DOC, '2027-01-14'),

  // Anthropic — active Claude 5.5 family
  verified('anthropic', 'claude-opus-5-5', 'active', ANTHROPIC_MODELS_DOC),
  verified('anthropic', 'claude-sonnet-5-5', 'active', ANTHROPIC_MODELS_DOC),
  verified('anthropic', 'claude-haiku-5-5', 'active', ANTHROPIC_MODELS_DOC),
  // Anthropic — retired Claude 3.5 snapshots (API returns 404 not_found_error)
  verified('anthropic', 'claude-3-5-sonnet-20241022', 'retired', ANTHROPIC_DEPRECATIONS_DOC, '2025-10-28'),
  verified('anthropic', 'claude-3-5-haiku-20241022', 'retired', ANTHROPIC_DEPRECATIONS_DOC, '2026-02-19'),

  // Google (Gemini) — active Gemini 3.x family
  verified('google', 'gemini-3.8-flash', 'active', GOOGLE_MODELS_DOC),
  verified('google', 'gemini-3.5-flash-lite', 'active', GOOGLE_MODELS_DOC),
  // Google (Gemini) — deprecated Gemini 2.x (auto-routed effective 2026-12-01)
  verified('google', 'gemini-2.0-flash', 'deprecated', GOOGLE_DEPRECATIONS_DOC, '2026-12-01'),
  verified('google', 'gemini-2.5-pro', 'deprecated', GOOGLE_DEPRECATIONS_DOC, '2026-12-01'),

  // xAI (Grok) — active Grok 4.x family
  verified('xai', 'grok-4.7', 'active', XAI_MODELS_DOC),
  verified('xai', 'grok-4.3', 'active', XAI_MODELS_DOC),
  // xAI (Grok) — deprecated Grok 2 family
  verified('xai', 'grok-2', 'deprecated', XAI_MODELS_DOC),
  verified('xai', 'grok-2-mini', 'deprecated', XAI_MODELS_DOC),

  // Moonshot (Kimi) — active K3 family
  verified('kimi', 'kimi-k3.1-pro', 'active', KIMI_MODELS_DOC),
  verified('kimi', 'kimi-k3', 'active', KIMI_MODELS_DOC),
  // Moonshot (Kimi) — retired legacy moonshot-v1 family
  verified('kimi', 'moonshot-v1-8k', 'retired', KIMI_MODELS_DOC),
  verified('kimi', 'moonshot-v1-32k', 'retired', KIMI_MODELS_DOC),
  verified('kimi', 'moonshot-v1-128k', 'retired', KIMI_MODELS_DOC),

  // Infrastructure / operator-managed self-hosted routes
  verified('native', 'native-llm', 'active', SELF_HOSTED_DOC),
  verified('opensource', 'llama-3.1-70b', 'active', SELF_HOSTED_DOC),
]);

/**
 * Look up the lifecycle catalog entry for a (provider, modelId) pair.
 * Normalizes whitespace and ASCII case so padded or mixed-case overrides
 * cannot bypass a retired entry.
 */
export function getModelLifecycleEntry(
  provider: string,
  modelId: string,
  catalog: readonly ModelLifecycleEntry[] = MODEL_LIFECYCLE_CATALOG,
): ModelLifecycleEntry | undefined {
  if (typeof provider !== 'string' || typeof modelId !== 'string') {
    return undefined;
  }
  const normalizedProvider = provider.trim().toLowerCase();
  const normalizedModelId = modelId.trim().toLowerCase();
  if (!normalizedProvider || !normalizedModelId) {
    return undefined;
  }
  return catalog.find(
    (entry) =>
      entry.provider.trim().toLowerCase() === normalizedProvider &&
      entry.modelId.trim().toLowerCase() === normalizedModelId,
  );
}

/**
 * Look up the lifecycle status for a (provider, modelId) pair, or undefined if absent.
 */
export function getModelLifecycleStatus(
  provider: string,
  modelId: string,
  catalog: readonly ModelLifecycleEntry[] = MODEL_LIFECYCLE_CATALOG,
): ModelLifecycleStatus | undefined {
  return getModelLifecycleEntry(provider, modelId, catalog)?.status;
}

/**
 * Returns true if and only if the (provider, modelId) pair is explicitly marked
 * 'retired' in the catalog. Models with status 'active', 'deprecated',
 * 'unverified', or absent from the catalog are not treated as retired.
 */
export function isModelRetired(
  provider: string,
  modelId: string,
  catalog: readonly ModelLifecycleEntry[] = MODEL_LIFECYCLE_CATALOG,
): boolean {
  return getModelLifecycleStatus(provider, modelId, catalog) === 'retired';
}

/**
 * List all active model IDs registered for a provider in the lifecycle catalog.
 */
export function getActiveModelsForProvider(
  provider: AiProvider,
  catalog: readonly ModelLifecycleEntry[] = MODEL_LIFECYCLE_CATALOG,
): string[] {
  const normalizedProvider = provider.trim().toLowerCase();
  return catalog
    .filter(
      (entry) =>
        entry.provider.trim().toLowerCase() === normalizedProvider &&
        entry.status === 'active',
    )
    .map((entry) => entry.modelId);
}
