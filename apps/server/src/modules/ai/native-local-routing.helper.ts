export interface NativeCandidate {
  provider: 'openai' | 'anthropic' | 'xai' | 'kimi' | 'google' | 'native' | 'opensource';
  model: string;
}

export interface NativeRoutableStrategy {
  primary: NativeCandidate;
  fallbacks: NativeCandidate[];
}

export function isNativeEnvConfigured(byokNative?: string): boolean {
  return !!(
    byokNative ||
    process.env.NATIVE_AI_API_KEY ||
    process.env.KEYFLOW_NATIVE_AI_URL ||
    process.env.NATIVE_AI_BASE_URL
  );
}

export function buildNativePriorityHeaders(
  priority?: 0 | 1,
  cellType?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Key-Priority': String(priority ?? 0),
  };
  if (cellType) {
    headers['X-Key-Cell'] = cellType;
  }
  return headers;
}

/**
 * Sovereign local-first promotion (opt-in via KEYFLOW_NATIVE_AI_FIRST=true).
 * Promotes `native` ahead of the cloud strategy while retaining the full cloud
 * chain as automatic fallbacks when local inference is unavailable or busy.
 */
export function applyNativeLocalFirstStrategy(
  strategy: NativeRoutableStrategy,
  nativeAvailable: boolean,
): NativeRoutableStrategy {
  if (process.env.KEYFLOW_NATIVE_AI_FIRST !== 'true' || !nativeAvailable) {
    return strategy;
  }
  const nativeModel =
    (process.env.KEYFLOW_NATIVE_AI_MODEL || '').trim() || 'key-mesh-auto';
  const cloudChain = [strategy.primary, ...strategy.fallbacks].filter(
    (c) => !(c.provider === 'native' && c.model === nativeModel),
  );
  return {
    primary: { provider: 'native', model: nativeModel },
    fallbacks: cloudChain,
  };
}
