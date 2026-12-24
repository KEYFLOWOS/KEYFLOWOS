import type {
  FederatedChatMessage,
  FederatedInferenceAdapter,
  FederatedPoolSnapshot,
} from './federated-inference.adapter';
import type { GatewayMessage, GatewayRequest, GatewayResponse } from './model-gateway.service';

export interface FederatedFabricStatusView {
  configured: boolean;
  mode: 'FEDERATED_ZERO_DOLLAR' | 'DIRECT_OLLAMA' | 'CLOUD_ONLY';
  activeLocalNodes: number;
  totalNodes: number;
  overflowPolicy: string | null;
  directOllamaConfigured: boolean;
  snapshot: FederatedPoolSnapshot | null;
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

export function buildFederatedFabricStatus(
  adapter?: FederatedInferenceAdapter,
): FederatedFabricStatusView {
  const directOllamaConfigured = !!process.env.OLLAMA_BASE_URL;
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
    snapshot: null,
  };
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
