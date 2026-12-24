import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import OpenAI from 'openai';
import {
  ModelGatewayService,
  ALL_PROVIDERS,
  SELECTABLE_PROVIDERS,
  type GatewayRequest,
} from './model-gateway.service';
import { createTrustedEscalationEvidence } from './llm-mechanism-registry';
import { LLMCostService } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

function makeJsonResponse(content: string, model = 'test-model'): Response {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function makeSseResponse(content: string): Response {
  const frames = [
    `data: ${JSON.stringify({
      id: 'chatcmpl-stream',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: { content }, finish_reason: null }],
    })}\n\n`,
    `data: ${JSON.stringify({
      id: 'chatcmpl-stream',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 8, completion_tokens: 4, total_tokens: 12 },
    })}\n\n`,
    'data: [DONE]\n\n',
  ].join('');
  return new Response(frames, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

function stubOpenAiTransport(
  impl: (url: string, init?: RequestInit) => Promise<Response>,
) {
  return vi
    .spyOn(
      OpenAI.prototype as unknown as {
        fetchWithTimeout: (url: unknown, init: unknown) => Promise<Response>;
      },
      'fetchWithTimeout',
    )
    .mockImplementation(async (url: unknown, init: unknown) =>
      impl(String(url), init as RequestInit | undefined),
    );
}

function makeRequest(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  const operationId = overrides.operationId ?? 'chat';
  const messages = overrides.messages ?? [{ role: 'user', content: 'Hello split test' }];
  return {
    businessId: 'biz-split-1',
    operationId,
    taskCategory: 'general',
    messages,
    escalationEvidence: createTrustedEscalationEvidence(
      operationId,
      messages,
      'Unit test escalation evidence for RR-OPENSOURCE-PROVIDER-SPLIT',
    ),
    ...overrides,
  };
}

describe('RR-OPENSOURCE-PROVIDER-SPLIT — distinct ollama and openrouter gateway resources', () => {
  let savedEnv: NodeJS.ProcessEnv;

  const mockAiMemoryFindUnique = vi.fn();
  const mockAiMemoryUpsert = vi.fn();
  const mockRecordCost = vi.fn();

  function makeGateway(): ModelGatewayService {
    const mockPrisma = {
      client: {
        aiMemory: {
          findUnique: mockAiMemoryFindUnique,
          upsert: mockAiMemoryUpsert,
        },
        llmProviderCost: {
          create: vi.fn().mockResolvedValue({}),
          aggregate: vi.fn().mockResolvedValue({ _sum: { estimatedCost: 0 } }),
          groupBy: vi.fn().mockResolvedValue([]),
        },
      },
    } as unknown as PrismaService;

    const mockCost = {
      recordCost: mockRecordCost,
      getCurrentMonthSpend: vi.fn().mockResolvedValue({ total: 0, byProvider: {} }),
    } as unknown as LLMCostService;

    return new ModelGatewayService(mockPrisma, mockCost, new LangfuseService());
  }

  beforeEach(() => {
    savedEnv = { ...process.env };
    vi.restoreAllMocks();
    mockAiMemoryFindUnique.mockReset().mockResolvedValue(null);
    mockAiMemoryUpsert.mockReset().mockResolvedValue({});
    mockRecordCost.mockReset().mockResolvedValue({});

    delete process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.KIMI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.NATIVE_AI_API_KEY;
    delete process.env.KEYFLOW_NATIVE_AI_URL;
    delete process.env.KEY_DISABLED;
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
    process.env.OPENROUTER_API_KEY = 'sk-or-test-key';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv) || savedEnv[k] === undefined) {
        delete process.env[k];
      }
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v !== undefined) process.env[k] = v;
    }
  });

  it('OPS-01: with BOTH OLLAMA_BASE_URL and OPENROUTER_API_KEY set, openrouter routes to openrouter.ai and ollama routes to OLLAMA_BASE_URL', async () => {
    const requestedUrls: string[] = [];
    const requestedAuthHeaders: string[] = [];

    stubOpenAiTransport(async (url, init) => {
      requestedUrls.push(url);
      const headers = new Headers(init?.headers);
      requestedAuthHeaders.push(headers.get('authorization') ?? '');
      if (url.startsWith('https://openrouter.ai/')) {
        return makeJsonResponse('from-openrouter', 'meta-llama/llama-3.1-70b-instruct');
      }
      return makeJsonResponse('from-ollama', 'llama3.2');
    });

    const gateway = makeGateway();

    const orResult = await gateway.complete(
      makeRequest({
        providerOverride: 'openrouter',
        modelOverride: 'meta-llama/llama-3.1-70b-instruct',
      }),
    );
    expect(orResult.provider).toBe('openrouter');
    expect(orResult.content).toBe('from-openrouter');
    expect(requestedUrls[0]).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(requestedAuthHeaders[0]).toBe('Bearer sk-or-test-key');

    const olResult = await gateway.complete(
      makeRequest({
        providerOverride: 'ollama',
        modelOverride: 'llama3.2',
      }),
    );
    expect(olResult.provider).toBe('ollama');
    expect(olResult.content).toBe('from-ollama');
    expect(requestedUrls[1]).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(requestedAuthHeaders[1]).toBe('Bearer ollama');
  });

  it('OPS-02: streaming dispatches openrouter and ollama to their respective endpoints when both are configured', async () => {
    const requestedUrls: string[] = [];

    stubOpenAiTransport(async (url) => {
      requestedUrls.push(url);
      return makeSseResponse(url.startsWith('https://openrouter.ai/') ? 'or-stream' : 'ol-stream');
    });

    const gateway = makeGateway();

    let orText = '';
    for await (const chunk of gateway.streamComplete(
      makeRequest({
        providerOverride: 'openrouter',
        modelOverride: 'meta-llama/llama-3.1-70b-instruct',
      }),
    )) {
      if (chunk.type === 'content_delta' && chunk.content) orText += chunk.content;
    }

    let olText = '';
    for await (const chunk of gateway.streamComplete(
      makeRequest({
        providerOverride: 'ollama',
        modelOverride: 'llama3.2',
      }),
    )) {
      if (chunk.type === 'content_delta' && chunk.content) olText += chunk.content;
    }

    expect(orText).toBe('or-stream');
    expect(olText).toBe('ol-stream');
    expect(requestedUrls).toEqual([
      'https://openrouter.ai/api/v1/chat/completions',
      'http://127.0.0.1:11434/v1/chat/completions',
    ]);
  });

  it('OPS-03 (negative control): Ollama failures open ONLY the ollama circuit breaker while openrouter continues serving', async () => {
    stubOpenAiTransport(async (url) => {
      if (url.startsWith('http://127.0.0.1:11434/')) {
        return new Response(JSON.stringify({ error: { message: 'ollama down' } }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      return makeJsonResponse('openrouter-healthy');
    });

    const gateway = makeGateway();
    vi.spyOn(gateway as unknown as { delay: () => Promise<void> }, 'delay').mockResolvedValue(undefined);

    // 1 complete() call retries MAX_RETRIES=2 => 3 total server failures => opens ollama circuit!
    await expect(
      gateway.complete(makeRequest({ providerOverride: 'ollama', modelOverride: 'llama3.2' })),
    ).rejects.toThrow();

    const health = gateway.getProviderHealth();
    const ollamaHealth = health.find((h) => h.provider === 'ollama');
    const openrouterHealth = health.find((h) => h.provider === 'openrouter');

    expect(ollamaHealth).toBeDefined();
    expect(openrouterHealth).toBeDefined();
    expect(ollamaHealth!.circuitOpen).toBe(true);
    expect(ollamaHealth!.available).toBe(false);
    expect(openrouterHealth!.circuitOpen).toBe(false);
    expect(openrouterHealth!.available).toBe(true);

    // OpenRouter still serves cleanly while Ollama's circuit is open.
    const res = await gateway.complete(
      makeRequest({
        providerOverride: 'openrouter',
        modelOverride: 'meta-llama/llama-3.1-70b-instruct',
      }),
    );
    expect(res.provider).toBe('openrouter');
    expect(res.content).toBe('openrouter-healthy');
  });

  it('OPS-04: getProviderHealth() reports distinct ollama and openrouter rows with independent configured flags (no combined opensource row)', () => {
    delete process.env.OLLAMA_BASE_URL;
    process.env.OPENROUTER_API_KEY = 'sk-or-only';

    const gateway = makeGateway();
    const health = gateway.getProviderHealth();
    const providers = health.map((h) => h.provider);

    expect(providers).toContain('ollama');
    expect(providers).toContain('openrouter');
    expect(providers).not.toContain('opensource');
    expect(ALL_PROVIDERS).toContain('ollama');
    expect(ALL_PROVIDERS).toContain('openrouter');
    expect(SELECTABLE_PROVIDERS).not.toContain('ollama');
    expect(SELECTABLE_PROVIDERS).not.toContain('openrouter');

    const ollamaRow = health.find((h) => h.provider === 'ollama')!;
    const openrouterRow = health.find((h) => h.provider === 'openrouter')!;
    expect(ollamaRow.configured).toBe(false);
    expect(ollamaRow.available).toBe(false);
    expect(openrouterRow.configured).toBe(true);
    expect(openrouterRow.available).toBe(true);
  });

  it('OPS-05: stored routing table with deprecated opensource alias resolves to openrouter (when OPENROUTER_API_KEY is set), logs one warning, and never mutates DB', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const requestedUrls: string[] = [];

    mockAiMemoryFindUnique.mockImplementation(async (args: { where?: { businessId_category_key?: { key?: string } } }) => {
      if (args?.where?.businessId_category_key?.key === 'routing_table') {
        return {
          value: JSON.stringify({
            balanced: {
              general: {
                primary: { provider: 'opensource', model: 'meta-llama/llama-3.1-70b-instruct' },
                fallbacks: [{ provider: 'opensource', model: 'meta-llama/llama-3.1-8b-instruct' }],
              },
            },
          }),
        };
      }
      return null;
    });

    stubOpenAiTransport(async (url) => {
      requestedUrls.push(url);
      return makeJsonResponse('alias-to-openrouter');
    });

    const gateway = makeGateway();
    const res = await gateway.complete(makeRequest({ taskCategory: 'general' }));

    expect(res.provider).toBe('openrouter');
    expect(res.content).toBe('alias-to-openrouter');
    expect(requestedUrls).toEqual(['https://openrouter.ai/api/v1/chat/completions']);

    // Exactly ONE deprecation warning even though primary + fallback both named 'opensource'.
    const deprecationWarns = warnSpy.mock.calls.filter((call) =>
      String(call[0]).includes("Deprecated AI provider alias 'opensource'"),
    );
    expect(deprecationWarns).toHaveLength(1);

    // Stored DB row is NEVER silently rewritten.
    expect(mockAiMemoryUpsert).not.toHaveBeenCalled();
  });

  it('OPS-06: stored routing table with deprecated opensource alias resolves to ollama when only OLLAMA_BASE_URL is set', async () => {
    delete process.env.OPENROUTER_API_KEY;
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
    const requestedUrls: string[] = [];

    mockAiMemoryFindUnique.mockImplementation(async (args: { where?: { businessId_category_key?: { key?: string } } }) => {
      if (args?.where?.businessId_category_key?.key === 'routing_table') {
        return {
          value: JSON.stringify({
            balanced: {
              general: {
                primary: { provider: 'opensource', model: 'llama3.2' },
                fallbacks: [],
              },
            },
          }),
        };
      }
      return null;
    });

    stubOpenAiTransport(async (url) => {
      requestedUrls.push(url);
      return makeJsonResponse('alias-to-ollama');
    });

    const gateway = makeGateway();
    const res = await gateway.complete(makeRequest({ taskCategory: 'general' }));

    expect(res.provider).toBe('ollama');
    expect(res.content).toBe('alias-to-ollama');
    expect(requestedUrls).toEqual(['http://127.0.0.1:11434/v1/chat/completions']);
  });
});
