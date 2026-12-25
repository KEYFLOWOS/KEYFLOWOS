import type { AiProvider } from './model-gateway.service';
import { isModelRetired, type ModelLifecycleEntry } from './model-lifecycle-catalog';

/**
 * KEY-HUB-BE-01: Strictly validated server-side parser for KEY Chat multi-LLM
 * provider & model hints forwarded via FlowPageContextDto.hints (`KEY-HUB-UI-01`).
 *
 * Security & Constitutional Invariants:
 *  - Fail-closed allowlist of non-deprecated AiProvider backends only.
 *  - Strict model-ID character grammar (blocks prompt injection, whitespace, control chars).
 *  - Refuses any model marked `retired` in MODEL_LIFECYCLE_CATALOG (RR-MODEL-LIFECYCLE-GUARD).
 *  - Never attaches modelOverride without an explicit valid providerOverride.
 *  - Strips routing directives (`llm:*`, `tools:enabled=*`) before operator hints reach the prompt.
 */

const ALLOWED_HUB_PROVIDERS: ReadonlySet<AiProvider> = new Set<AiProvider>([
  'openai',
  'anthropic',
  'google',
  'xai',
  'kimi',
  'openrouter',
  'ollama',
  'native',
]);

const SAFE_MODEL_ID_RE = /^[a-z0-9][a-z0-9._:/-]{1,95}$/i;

export interface KeyHubProviderOverride {
  providerOverride?: AiProvider;
  modelOverride?: string;
}

export function resolveKeyHubProviderOverride(
  hints?: readonly string[],
  catalog?: readonly ModelLifecycleEntry[],
): KeyHubProviderOverride {
  if (!Array.isArray(hints) || hints.length === 0) return {};

  let providerOverride: AiProvider | undefined;
  let candidateModel: string | undefined;

  for (const raw of hints) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (trimmed.startsWith('llm:provider=')) {
      const value = trimmed.slice('llm:provider='.length).trim().toLowerCase() as AiProvider;
      if (ALLOWED_HUB_PROVIDERS.has(value)) {
        providerOverride = value;
      }
    } else if (trimmed.startsWith('llm:model=')) {
      const value = trimmed.slice('llm:model='.length).trim();
      if (SAFE_MODEL_ID_RE.test(value)) {
        candidateModel = value;
      }
    }
  }

  if (!providerOverride) return {};

  if (candidateModel) {
    if (isModelRetired(providerOverride, candidateModel, catalog)) {
      return { providerOverride };
    }
    return { providerOverride, modelOverride: candidateModel };
  }

  return { providerOverride };
}

export function stripKeyHubRoutingHints(hints?: readonly string[]): string[] {
  if (!Array.isArray(hints) || hints.length === 0) return [];
  return hints.filter((raw) => {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    return (
      !trimmed.startsWith('llm:provider=') &&
      !trimmed.startsWith('llm:model=') &&
      !trimmed.startsWith('tools:enabled=')
    );
  });
}
