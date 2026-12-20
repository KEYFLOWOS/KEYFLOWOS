/**
 * RR-PROMPT-CACHE-PREFIX — Provider prompt caching & cached-token pricing.
 *
 * Verifies:
 *   1. Anthropic (`callAnthropic` & `streamAnthropic`) wraps system prompts >=
 *      `ANTHROPIC_CACHE_MIN_CHARS` (5,000 chars) in an ephemeral `cache_control`
 *      block and places `cache_control: { type: 'ephemeral' }` on the last tool.
 *   2. Negative control: a short (200-char) system prompt gets NO breakpoint
 *      and stays a plain string.
 *   3. OpenAI (`callOpenAi` & `streamOpenAi`) reads `prompt_tokens_details.cached_tokens`
 *      into `usage.cachedPromptTokens` and prices cached tokens at the discounted rate.
 *   4. Anthropic (`callAnthropic` & `streamAnthropic`) reads `cache_read_input_tokens`
 *      and `cache_creation_input_tokens` into `usage.cachedPromptTokens` /
 *      `usage.cacheWriteTokens` and prices them at the cached read (10%) / write (125%) rates.
 *   5. `recordCostFromResponse` & `recordCostFromStream` persist `cachedPromptTokens`
 *      in `LLMProviderCost.metadata` and record cached-aware `inputCost`.
 *   6. Flow system prompt layout order places static role/constitution before
 *      business context and dynamic per-turn perception/preferences.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANTHROPIC_CACHE_MIN_CHARS, ModelGatewayService, type GatewayMessage, type GatewayRequest } from './model-gateway.service';
import { cachePriceFor, computeTokenCost, LLMCostService } from './llm-cost.service';

interface GatewayUsageResult {
  promptTokens: number;
  cachedPromptTokens?: number;
  cacheWriteTokens?: number;
  completionTokens: number;
  totalTokens?: number;
  estimatedCost: number;
  costStatus?: string;
}

interface GatewayStreamChunk {
  type: string;
  usage?: GatewayUsageResult;
}

interface GatewayInternals {
  callAnthropic(
    messages: GatewayMessage[],
    model: string,
    req: Partial<GatewayRequest>,
    apiKey: string,
  ): Promise<{ usage: GatewayUsageResult }>;
  streamAnthropic(
    messages: GatewayMessage[],
    model: string,
    req: Partial<GatewayRequest>,
    apiKey: string,
  ): AsyncIterable<GatewayStreamChunk>;
  callOpenAi(
    messages: GatewayMessage[],
    model: string,
    req: GatewayRequest,
  ): Promise<{ usage: GatewayUsageResult }>;
  streamOpenAi(
    messages: GatewayMessage[],
    model: string,
    req: GatewayRequest,
  ): AsyncIterable<GatewayStreamChunk>;
  recordCostFromResponse(req: GatewayRequest, res: Record<string, unknown>): Promise<void>;
  recordCostFromStream(
    req: GatewayRequest,
    provider: string,
    model: string,
    usage: Record<string, unknown>,
    latencyMs: number,
    fallbackUsed: boolean,
  ): Promise<void>;
}

function makeGateway(opts?: { openai?: unknown; llmCost?: unknown; langfuse?: unknown }) {
  const llmCost = opts?.llmCost ?? { recordCost: vi.fn(async () => ({})) };
  const langfuse = opts?.langfuse ?? { traceLlmCall: vi.fn() };
  const svc = Object.create(ModelGatewayService.prototype) as ModelGatewayService;
  Object.assign(svc, {
    openai: opts?.openai ?? { chat: { completions: { create: vi.fn() } } },
    llmCost,
    langfuse,
    logger: { log() {}, warn() {}, error() {}, debug() {} },
  });
  return { svc: svc as unknown as GatewayInternals, llmCost, langfuse };
}

function makeSseStream(events: Array<Record<string, unknown>>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

describe('RR-PROMPT-CACHE-PREFIX: Anthropic breakpoints & cached input token pricing', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it('callAnthropic: marks >= 4096-char system prompt and last tool with cache_control ephemeral, and omits breakpoint on 200-char system prompt', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      capturedBodies.push(JSON.parse(String(init?.body ?? '{}')));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          content: [{ type: 'text', text: 'ok' }],
          usage: {
            input_tokens: 500,
            cache_read_input_tokens: 2000,
            cache_creation_input_tokens: 400,
            output_tokens: 100,
          },
        }),
      } as unknown as Response;
    }) as typeof fetch;

    const { svc } = makeGateway();
    const longSystem = 'S'.repeat(5000);
    const shortSystem = 'S'.repeat(200);
    const tools: GatewayRequest['tools'] = [
      { type: 'function', function: { name: 'tool_a', description: 'A', parameters: { type: 'object', properties: {} } } },
      { type: 'function', function: { name: 'tool_b', description: 'B', parameters: { type: 'object', properties: {} } } },
    ];

    const longRes = await svc.callAnthropic(
      [
        { role: 'system', content: longSystem },
        { role: 'user', content: 'hi' },
      ] satisfies GatewayMessage[],
      'claude-3-5-sonnet-20241022',
      { businessId: 'b1', taskCategory: 'general', messages: [], tools },
      'sk-ant-test',
    );

    expect(ANTHROPIC_CACHE_MIN_CHARS).toBe(4096);
    expect(Array.isArray(capturedBodies[0].system)).toBe(true);
    expect(capturedBodies[0].system).toEqual([
      { type: 'text', text: longSystem, cache_control: { type: 'ephemeral' } },
    ]);
    const sentTools = capturedBodies[0].tools as Array<Record<string, unknown>>;
    expect(sentTools[0].cache_control).toBeUndefined();
    expect(sentTools[1].cache_control).toEqual({ type: 'ephemeral' });

    // Anthropic usage mapping & pricing:
    //   500 uncached @ $0.003/1k   = 0.0015
    //  2000 cached   @ $0.0003/1k  = 0.0006
    //   400 write    @ $0.00375/1k = 0.0015
    //   100 output   @ $0.015/1k   = 0.0015
    //   total                      = 0.0051
    expect(longRes.usage.promptTokens).toBe(2900);
    expect(longRes.usage.cachedPromptTokens).toBe(2000);
    expect(longRes.usage.cacheWriteTokens).toBe(400);
    expect(longRes.usage.completionTokens).toBe(100);
    expect(longRes.usage.estimatedCost).toBe(0.0051);

    // Negative control: 200-char system prompt gets NO breakpoint
    await svc.callAnthropic(
      [
        { role: 'system', content: shortSystem },
        { role: 'user', content: 'hi' },
      ] satisfies GatewayMessage[],
      'claude-3-5-sonnet-20241022',
      { businessId: 'b1', taskCategory: 'general', messages: [] },
      'sk-ant-test',
    );
    expect(capturedBodies[1].system).toBe(shortSystem);
  });

  it('streamAnthropic: applies cache_control on >= 4096-char system prompt and last tool, and prices cache_read/cache_creation tokens', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      capturedBodies.push(JSON.parse(String(init?.body ?? '{}')));
      return {
        ok: true,
        status: 200,
        body: makeSseStream([
          {
            type: 'message_start',
            message: {
              usage: {
                input_tokens: 200,
                cache_read_input_tokens: 2000,
                cache_creation_input_tokens: 0,
              },
            },
          },
          { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hello' } },
          { type: 'message_delta', usage: { output_tokens: 100 } },
          { type: 'message_stop' },
        ]),
      } as unknown as Response;
    }) as typeof fetch;

    const { svc } = makeGateway();
    const longSystem = 'A'.repeat(5000);
    const chunks: GatewayStreamChunk[] = [];
    for await (const chunk of svc.streamAnthropic(
      [
        { role: 'system', content: longSystem },
        { role: 'user', content: 'go' },
      ],
      'claude-3-5-sonnet-20241022',
      {
        businessId: 'b1',
        taskCategory: 'general',
        messages: [],
        tools: [{ type: 'function', function: { name: 'only_tool', description: 'T', parameters: { type: 'object', properties: {} } } }],
      },
      'sk-ant-test',
    )) {
      chunks.push(chunk);
    }

    expect(capturedBodies[0].system).toEqual([
      { type: 'text', text: longSystem, cache_control: { type: 'ephemeral' } },
    ]);
    const streamedTools = capturedBodies[0].tools as Array<Record<string, unknown>>;
    expect(streamedTools[0].cache_control).toEqual({ type: 'ephemeral' });
    const usageChunk = chunks.find((c) => c.type === 'usage');
    expect(usageChunk?.usage?.promptTokens).toBe(2200);
    expect(usageChunk?.usage?.cachedPromptTokens).toBe(2000);
    // 200*0.003/1000 (0.0006) + 2000*0.0003/1000 (0.0006) + 100*0.015/1000 (0.0015) = 0.0027
    expect(usageChunk?.usage?.estimatedCost).toBe(0.0027);
  });

  it('callOpenAi & streamOpenAi: map prompt_tokens_details.cached_tokens and price cached tokens at 50% discount', async () => {
    const create = vi.fn(async (params: { stream?: boolean }) => {
      if (params.stream) {
        return (async function* () {
          yield { choices: [{ delta: { content: 'hi' }, finish_reason: 'stop' }], usage: null };
          yield {
            choices: [],
            usage: {
              prompt_tokens: 2000,
              completion_tokens: 0,
              prompt_tokens_details: { cached_tokens: 1500 },
            },
          };
        })();
      }
      return {
        choices: [{ message: { content: 'hi' } }],
        usage: {
          prompt_tokens: 2000,
          completion_tokens: 0,
          prompt_tokens_details: { cached_tokens: 1500 },
        },
      };
    });

    const { svc } = makeGateway({ openai: { chat: { completions: { create } } } });
    const req: GatewayRequest = {
      businessId: 'b1',
      operationId: 'chat',
      taskCategory: 'general',
      messages: [{ role: 'user', content: 'hi' }],
    };

    // Full-price baseline for 2000 gpt-4o tokens is $0.0050.
    // With 1500 cached @ $0.00125/1k ($0.001875) + 500 uncached @ $0.0025/1k ($0.00125) = $0.003125 -> $0.0031.
    const fullPrice = computeTokenCost('gpt-4o', { promptTokens: 2000, completionTokens: 0 }).totalCost;
    expect(fullPrice).toBe(0.005);

    const res = await svc.callOpenAi(req.messages, 'gpt-4o', req);
    expect(res.usage.promptTokens).toBe(2000);
    expect(res.usage.cachedPromptTokens).toBe(1500);
    expect(res.usage.estimatedCost).toBe(0.0031);
    expect(res.usage.estimatedCost).toBeLessThan(fullPrice);

    const streamChunks: GatewayStreamChunk[] = [];
    for await (const c of svc.streamOpenAi(req.messages, 'gpt-4o', req)) {
      streamChunks.push(c);
    }
    const streamUsage = streamChunks.find((c) => c.type === 'usage')?.usage;
    expect(streamUsage?.cachedPromptTokens).toBe(1500);
    expect(streamUsage?.estimatedCost).toBe(0.0031);
  });

  it('recordCostFromResponse & recordCostFromStream record cachedPromptTokens in LLMProviderCost metadata with discounted inputCost', async () => {
    const createRow = vi.fn(async (arg: { data: Record<string, unknown> }) => arg.data);
    const costSvc = new LLMCostService({ client: { lLMProviderCost: { create: createRow } } } as never);
    const { svc } = makeGateway({ llmCost: costSvc });

    const req: GatewayRequest = {
      businessId: 'biz_cache',
      operationId: 'chat',
      taskCategory: 'general',
      messages: [],
    };
    await svc.recordCostFromResponse(req, {
      content: 'ok',
      provider: 'openai',
      model: 'gpt-4o',
      usage: {
        promptTokens: 2000,
        completionTokens: 0,
        totalTokens: 2000,
        cachedPromptTokens: 1500,
        estimatedCost: 0.0031,
        costStatus: 'priced',
      },
      latencyMs: 120,
      fallbackUsed: false,
    });

    await svc.recordCostFromStream(
      req,
      'anthropic',
      'claude-3-5-sonnet-20241022',
      {
        promptTokens: 2400,
        completionTokens: 100,
        totalTokens: 2500,
        cachedPromptTokens: 1500,
        cacheWriteTokens: 400,
        estimatedCost: 0.005,
        costStatus: 'priced',
      },
      210,
      false,
    );

    expect(createRow).toHaveBeenCalledTimes(2);
    expect(createRow.mock.calls[0][0].data.inputCost).toBe(0.0031);
    expect(createRow.mock.calls[0][0].data.metadata).toMatchObject({
      cachedPromptTokens: 1500,
      costStatus: 'priced',
    });
    expect(createRow.mock.calls[1][0].data.metadata).toMatchObject({
      cachedPromptTokens: 1500,
      cacheWriteTokens: 400,
      source: 'stream',
      costStatus: 'priced',
    });
    expect(cachePriceFor('gpt-4o').cachedInput).toBe(0.00125);
    expect(cachePriceFor('claude-3-5-sonnet-20241022').cachedInput).toBe(0.0003);
    expect(cachePriceFor('claude-3-5-sonnet-20241022').cacheWrite).toBe(0.00375);
  });

  it('Flow system prompt layout puts static role/constitution before business context and per-turn dynamic sections', () => {
    const src = readFileSync(join(__dirname, 'flow-orchestrator.service.ts'), 'utf8');
    // Inside chat(): base static prompt (roleEngine / FLOW_SYSTEM_PROMPT with {{BUSINESS_CONTEXT}}) -> standingContext -> per-turn perception & preferences
    const chatStart = src.indexOf('async chat(');
    const chatSlice = src.slice(chatStart, chatStart + 12_000);
    const idxRole = chatSlice.indexOf('getSystemPromptForCrew');
    const idxTemplate = chatSlice.indexOf('FLOW_SYSTEM_PROMPT');
    const idxStanding = chatSlice.indexOf('triage?.standingContext');
    const idxPerception = chatSlice.indexOf('buildPerceptionSection');
    const idxLearned = chatSlice.indexOf('loadLearnedPreferencesBlock');
    expect(idxRole).toBeGreaterThan(-1);
    expect(idxTemplate).toBeGreaterThan(idxRole);
    expect(idxStanding).toBeGreaterThan(idxTemplate);
    expect(idxPerception).toBeGreaterThan(idxStanding);
    expect(idxLearned).toBeGreaterThan(idxPerception);
  });
});
