import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildFederatedFabricStatusLive,
  callOllamaWithToolsRetry,
  clearOllamaDiscoveryCache,
  discoverOllamaModels,
  normalizeOllamaBaseUrl,
  normalizeOllamaV1BaseUrl,
  promoteOllamaIfPreferred,
  resolveDefaultOllamaModel,
  resolveOllamaModelForDispatch,
  streamOllamaWithToolsRetry,
} from './federated-gateway-bridge';
import {
  ModelGatewayService,
  type GatewayMessage,
  type GatewayRequest,
  type ModelStrategy,
  type StreamChunk,
} from './model-gateway.service';
import type { FederatedInferenceAdapter } from './federated-inference.adapter';

function makeGateway(federatedAdapter?: Partial<FederatedInferenceAdapter>) {
  const prisma = { client: {} } as never;
  const llmCost = { recordUsage: vi.fn() } as never;
  const langfuse = { isEnabled: () => false } as never;
  return new ModelGatewayService(
    prisma,
    llmCost,
    langfuse,
    undefined,
    federatedAdapter as FederatedInferenceAdapter | undefined,
  );
}

describe('OLLAMA-LIVE-01: Live Ollama discovery, local-first routing, tools-retry & federated streaming', () => {
  const savedEnv = {
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
    OLLAMA_DEFAULT_MODEL: process.env.OLLAMA_DEFAULT_MODEL,
    OLLAMA_PREFER_LOCAL: process.env.OLLAMA_PREFER_LOCAL,
  };

  beforeEach(() => {
    clearOllamaDiscoveryCache();
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.OLLAMA_DEFAULT_MODEL;
    delete process.env.OLLAMA_PREFER_LOCAL;
  });

  afterEach(() => {
    clearOllamaDiscoveryCache();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    vi.restoreAllMocks();
  });

  it('normalizes Ollama base URLs cleanly whether trailing slash or /v1 is provided', () => {
    expect(normalizeOllamaBaseUrl('http://127.0.0.1:11434/')).toBe('http://127.0.0.1:11434');
    expect(normalizeOllamaBaseUrl('http://127.0.0.1:11434/v1/')).toBe('http://127.0.0.1:11434');
    expect(normalizeOllamaV1BaseUrl('http://127.0.0.1:11434/v1')).toBe('http://127.0.0.1:11434/v1');
    expect(normalizeOllamaV1BaseUrl('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434/v1');
  });

  it('discovers installed Ollama models from /api/tags, filters unsafe names, caches, and degrades safely on failure', async () => {
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        models: [
          { name: 'qwen2.5-coder:7b' },
          { name: 'llama3.1:8b' },
          { name: 'qwen2.5-coder:7b' },
          { name: 'bad model; rm -rf /' },
        ],
      }),
    }) as unknown as typeof fetch;

    const first = await discoverOllamaModels({ fetcher });
    expect(first).toEqual(['qwen2.5-coder:7b', 'llama3.1:8b']);
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Second call hits 30s cache without extra network round-trip.
    const second = await discoverOllamaModels({ fetcher });
    expect(second).toEqual(['qwen2.5-coder:7b', 'llama3.1:8b']);
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Stale hardcoded model maps to installed model when cache is warm.
    expect(resolveOllamaModelForDispatch('llama-3.1-70b')).toBe('qwen2.5-coder:7b');
    expect(resolveOllamaModelForDispatch('llama3.1:8b')).toBe('llama3.1:8b');
    expect(resolveOllamaModelForDispatch('auto')).toBe('qwen2.5-coder:7b');

    // Network failure degrades fail-safe to [].
    clearOllamaDiscoveryCache();
    const failingFetcher = vi.fn().mockRejectedValue(new Error('ECONNREFUSED')) as unknown as typeof fetch;
    expect(await discoverOllamaModels({ fetcher: failingFetcher })).toEqual([]);
  });

  it('promotes local Ollama ahead of cloud fallbacks ONLY when OLLAMA_PREFER_LOCAL=true and Ollama is available', async () => {
    const cloudStrategy: ModelStrategy = {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [{ provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' }],
    };

    // Unset flag -> unchanged cloud routing.
    expect(promoteOllamaIfPreferred(cloudStrategy, true)).toEqual(cloudStrategy);

    // Enabled flag + unavailable Ollama (e.g. circuit open) -> unchanged cloud fallback.
    process.env.OLLAMA_PREFER_LOCAL = 'true';
    process.env.OLLAMA_DEFAULT_MODEL = 'qwen2.5-coder:7b';
    expect(promoteOllamaIfPreferred(cloudStrategy, false)).toEqual(cloudStrategy);

    // Enabled flag + available Ollama -> Ollama promoted first, cloud kept as fallback!
    const promoted = promoteOllamaIfPreferred(cloudStrategy, true);
    expect(promoted.primary).toEqual({ provider: 'ollama', model: 'qwen2.5-coder:7b' });
    expect(promoted.fallbacks).toEqual([
      { provider: 'openai', model: 'gpt-4o' },
      { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
    ]);
  });

  it('retries local Ollama call and stream once without tools when a 7B model reports tools unsupported', async () => {
    const reqWithTools = {
      businessId: 'biz_1',
      taskCategory: 'general',
      messages: [{ role: 'user', content: 'Hello' }],
      tools: [{ type: 'function', function: { name: 'list_invoices', parameters: {} } }],
      toolChoice: 'auto',
    } as unknown as GatewayRequest;

    const callSpy = vi
      .fn<(effectiveReq: GatewayRequest) => Promise<{ content: string; usage: { promptTokens: number; completionTokens: number; totalTokens: number; estimatedCost: number; costStatus: string } }>>()
      .mockRejectedValueOnce(new Error('400 registry.ollama.ai/library/qwen2.5-coder:7b does not support tools'))
      .mockResolvedValueOnce({ content: 'Hi from Ollama!', usage: { promptTokens: 5, completionTokens: 4, totalTokens: 9, estimatedCost: 0, costStatus: 'priced' } });

    const res = await callOllamaWithToolsRetry(reqWithTools, callSpy);
    expect(res.content).toBe('Hi from Ollama!');
    expect(callSpy).toHaveBeenCalledTimes(2);
    expect(callSpy.mock.calls[1][0].tools).toBeUndefined();

    // Non-tool errors are NOT swallowed or retried.
    await expect(
      callOllamaWithToolsRetry(reqWithTools, vi.fn().mockRejectedValue(new Error('connection reset'))),
    ).rejects.toThrow(/connection reset/);

    // Streaming variant retries cleanly before any chunk is yielded.
    let streamCalls = 0;
    const chunks: StreamChunk[] = [];
    for await (const chunk of streamOllamaWithToolsRetry(reqWithTools, async function* (effectiveReq) {
      streamCalls += 1;
      if (effectiveReq.tools) {
        throw new Error('400 model does not support tools');
      }
      yield { type: 'content_delta', content: 'Streamed $0 reply' };
      yield { type: 'done' };
    })) {
      chunks.push(chunk);
    }
    expect(streamCalls).toBe(2);
    expect(chunks.map((c) => c.type)).toEqual(['content_delta', 'done']);
  });

  it('streams via FederatedInferenceAdapter in ModelGatewayService.streamOllama when federated pool is configured', async () => {
    const dispatch = vi.fn().mockResolvedValue({
      ok: true,
      allowed: true,
      nodeId: 'laptop-ollama-01',
      model: 'qwen2.5-coder:7b',
      costUsd: 0,
      attempts: 1,
      failovers: [],
      content: 'Streamed from laptop $0 node',
    });
    const gateway = makeGateway({
      isConfigured: () => true,
      dispatch,
    });

    const messages: GatewayMessage[] = [{ role: 'user', content: 'Check cashflow' }];
    const req = { businessId: 'biz_tt_01', taskCategory: 'general', messages } as GatewayRequest;
    const stream = (
      gateway as unknown as {
        streamOllama: (m: GatewayMessage[], model: string, r: GatewayRequest) => AsyncGenerator<StreamChunk>;
      }
    ).streamOllama(messages, 'qwen2.5-coder:7b', req);

    const out: StreamChunk[] = [];
    for await (const chunk of stream) {
      out.push(chunk);
    }
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(out.find((c) => c.type === 'content_delta')?.content).toBe('Streamed from laptop $0 node');
    expect(out.find((c) => c.type === 'usage')?.usage?.estimatedCost).toBe(0);
    expect(out.at(-1)?.type).toBe('done');
  });

  it('surfaces installedModels, defaultOllamaModel, and preferLocalOllama in buildFederatedFabricStatusLive', async () => {
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
    process.env.OLLAMA_PREFER_LOCAL = 'true';
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: 'qwen2.5-coder:7b' }] }),
    }) as unknown as typeof fetch;

    const status = await buildFederatedFabricStatusLive(undefined, { fetcher });
    expect(status.mode).toBe('DIRECT_OLLAMA');
    expect(status.installedModels).toEqual(['qwen2.5-coder:7b']);
    expect(status.defaultOllamaModel).toBe('qwen2.5-coder:7b');
    expect(status.preferLocalOllama).toBe(true);
    expect(resolveDefaultOllamaModel()).toBe('qwen2.5-coder:7b');
  });
});
