/**
 * RR-RESPONSE-FORMAT-HONEST (D-261, D-262, D-17):
 * Pins provider-honest responseFormat handling across ModelGatewayService
 * (buffered and streaming paths) and KeyCortexFlowStudioService.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ModelGatewayService, type GatewayMessage, type GatewayRequest } from './model-gateway.service';
import { finalizeResponseFormatOutput, prepareProviderResponseFormat } from './response-format';
import { buildTraceExport } from './langfuse.service';
import { KeyCortexFlowStudioService } from '../key-cortex/key-cortex-flow-studio.service';

const baseRequest = (overrides: Partial<GatewayRequest> = {}): GatewayRequest =>
  ({
    businessId: 'biz_rfh_1',
    taskCategory: 'general',
    operationId: 'key.general_chat',
    messages: [{ role: 'user', content: 'Return a summary object.' }],
    ...overrides,
  }) as GatewayRequest;

function makeGatewayWithOpenAiSpy(createMock: ReturnType<typeof vi.fn>) {
  const gw = Object.create(ModelGatewayService.prototype) as ModelGatewayService;
  Object.defineProperty(gw, 'openai', {
    value: { chat: { completions: { create: createMock } } },
    configurable: true,
  });
  return gw;
}

describe('RR-RESPONSE-FORMAT-HONEST', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it('RFH-01: callOpenAi with { type: "json_object" } sends response_format and returns outputStrategy "native_json" with valid contentParse', async () => {
    const createMock = vi.fn().mockResolvedValue({
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
    const gw = makeGatewayWithOpenAiSpy(createMock);
    const msgs: GatewayMessage[] = [{ role: 'user', content: 'Summarize status' }];
    const req = baseRequest({ messages: msgs, responseFormat: { type: 'json_object' } });

    const res = await (gw as unknown as {
      callOpenAi: (m: GatewayMessage[], model: string, r: GatewayRequest) => Promise<Record<string, unknown>>;
    }).callOpenAi(msgs, 'gpt-4o-mini', req);

    expect(createMock).toHaveBeenCalledTimes(1);
    const sentParams = createMock.mock.calls[0][0] as {
      response_format?: unknown;
      messages: Array<{ role: string; content: string }>;
    };
    expect(sentParams.response_format).toEqual({ type: 'json_object' });
    // Because the caller's prompt did not contain the word "JSON", gateway added a JSON hint.
    expect(sentParams.messages.some((m) => /\bjson\b/i.test(m.content))).toBe(true);
    expect(res.outputStrategy).toBe('native_json');
    expect(res.contentParse).toBe('valid');
    expect(res.content).toBe('{"ok":true}');
  });

  it('RFH-02: callOpenAi with json_schema sends native json_schema response_format and returns outputStrategy "native_schema"', async () => {
    const createMock = vi.fn().mockResolvedValue({
      choices: [{ message: { content: '{"count":3}' } }],
      usage: { prompt_tokens: 12, completion_tokens: 6 },
    });
    const gw = makeGatewayWithOpenAiSpy(createMock);
    const schema = { type: 'object', properties: { count: { type: 'number' } }, required: ['count'] };
    const msgs: GatewayMessage[] = [{ role: 'user', content: 'Return JSON count' }];
    const req = baseRequest({
      messages: msgs,
      responseFormat: { type: 'json_schema', name: 'count_schema', schema, strict: true },
    });

    const res = await (gw as unknown as {
      callOpenAi: (m: GatewayMessage[], model: string, r: GatewayRequest) => Promise<Record<string, unknown>>;
    }).callOpenAi(msgs, 'gpt-4o-mini', req);

    const sentParams = createMock.mock.calls[0][0] as { response_format?: unknown };
    expect(sentParams.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'count_schema', schema, strict: true },
    });
    expect(res.outputStrategy).toBe('native_schema');
    expect(res.contentParse).toBe('valid');
  });

  it('RFH-03: callAnthropic with { type: "json_object" } uses prompted fallback, strips one surrounding code fence, and returns parseable JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        content: [{ type: 'text', text: '```json\n{"a":1}\n```' }],
        usage: { input_tokens: 15, output_tokens: 8 },
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const gw = Object.create(ModelGatewayService.prototype) as ModelGatewayService;
    const msgs: GatewayMessage[] = [{ role: 'user', content: 'Return a=1' }];
    const req = baseRequest({ messages: msgs, responseFormat: { type: 'json_object' } });

    const res = await (gw as unknown as {
      callAnthropic: (
        m: GatewayMessage[],
        model: string,
        r: GatewayRequest,
        byokKey?: string,
      ) => Promise<Record<string, unknown>>;
    }).callAnthropic(msgs, 'claude-sonnet-4-20250514', req, 'sk-ant-test');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { system?: string };
    expect(sentBody.system).toMatch(/valid JSON/i);
    expect(res.content).toBe('{"a":1}');
    expect(() => JSON.parse(String(res.content))).not.toThrow();
    expect(res.outputStrategy).toBe('prompted');
    expect(res.contentParse).toBe('valid');
  });

  it('RFH-04: unparseable JSON on a json_object request is reported as contentParse "invalid"', () => {
    const out = finalizeResponseFormatOutput('Not valid JSON at all', { type: 'json_object' }, 'prompted');
    expect(out.outputStrategy).toBe('prompted');
    expect(out.contentParse).toBe('invalid');
  });

  it('RFH-05 (negative control): { type: "text" } or absent responseFormat sends no response_format and returns outputStrategy "none"', async () => {
    for (const responseFormat of [undefined, { type: 'text' as const }]) {
      const createMock = vi.fn().mockResolvedValue({
        choices: [{ message: { content: 'plain text reply' } }],
        usage: { prompt_tokens: 5, completion_tokens: 3 },
      });
      const gw = makeGatewayWithOpenAiSpy(createMock);
      const msgs: GatewayMessage[] = [{ role: 'user', content: 'Hello' }];
      const req = baseRequest({ messages: msgs, responseFormat });

      const res = await (gw as unknown as {
        callOpenAi: (m: GatewayMessage[], model: string, r: GatewayRequest) => Promise<Record<string, unknown>>;
      }).callOpenAi(msgs, 'gpt-4o-mini', req);

      const sentParams = createMock.mock.calls[0][0] as { response_format?: unknown };
      expect(sentParams.response_format).toBeUndefined();
      expect(res.outputStrategy).toBe('none');
      expect(res.contentParse).toBeUndefined();
      expect(res.content).toBe('plain text reply');
    }
  });

  it('RFH-06: streamOpenAi and streamAnthropic apply the same responseFormat capability rules', async () => {
    const asyncIterable = {
      async *[Symbol.asyncIterator]() {
        yield { choices: [{ delta: { content: '{"s":1}' }, finish_reason: 'stop' }] };
      },
    };
    const createMock = vi.fn().mockResolvedValue(asyncIterable);
    const gw = makeGatewayWithOpenAiSpy(createMock);
    const msgs: GatewayMessage[] = [{ role: 'user', content: 'Stream status' }];
    const req = baseRequest({ messages: msgs, responseFormat: { type: 'json_object' } });

    const chunks: unknown[] = [];
    for await (const c of (gw as unknown as {
      streamOpenAi: (m: GatewayMessage[], model: string, r: GatewayRequest) => AsyncGenerator<unknown>;
    }).streamOpenAi(msgs, 'gpt-4o-mini', req)) {
      chunks.push(c);
    }
    expect(chunks.length).toBeGreaterThan(0);
    const sentParams = createMock.mock.calls[0][0] as { response_format?: unknown };
    expect(sentParams.response_format).toEqual({ type: 'json_object' });

    // Negative control for streaming with { type: 'text' }
    const textPrep = prepareProviderResponseFormat('openai', msgs, { type: 'text' });
    expect(textPrep.responseFormatParam).toBeUndefined();
    expect(textPrep.outputStrategy).toBe('none');

    // Anthropic streaming injects prompted system instruction without response_format
    const anthPrep = prepareProviderResponseFormat('anthropic', msgs, { type: 'json_object' });
    expect(anthPrep.responseFormatParam).toBeUndefined();
    expect(anthPrep.outputStrategy).toBe('prompted');
    expect(anthPrep.messages.some((m) => m.role === 'system' && typeof m.content === 'string' && /valid JSON/i.test(m.content))).toBe(true);

    // Langfuse span records key.output_strategy when provided
    const span = buildTraceExport({
      businessId: 'biz_rfh_1',
      provider: 'openai',
      model: 'gpt-4o-mini',
      taskCategory: 'general',
      promptTokens: 10,
      completionTokens: 5,
      totalTokens: 15,
      totalCost: 0.001,
      latencyMs: 50,
      fallbackUsed: false,
      outputStrategy: 'native_json',
    });
    const attrs = span.resourceSpans[0].scopeSpans[0].spans[0].attributes;
    expect(attrs).toContainEqual({ key: 'key.output_strategy', value: { stringValue: 'native_json' } });
  });

  it('RFH-07: KeyCortexFlowStudioService drops deprecated model field and generates a flow from an Anthropic fenced JSON reply instead of 400', async () => {
    const fencedFlowReply = [
      '```json',
      JSON.stringify({
        name: 'Welcome Lead',
        description: 'Sends welcome email on new contact',
        category: 'crm',
        tags: ['lead'],
        trigger: { type: 'event', eventName: 'contact.created', config: {} },
        nodes: [
          { type: 'trigger', position: { x: 0, y: 0 }, data: { label: 'New Contact', config: {} } },
          { type: 'action', position: { x: 200, y: 0 }, data: { label: 'Send Email', config: {} } },
        ],
        edges: [{ sourceIndex: 0, targetIndex: 1 }],
      }),
      '```',
    ].join('\n');

    const trackAndComplete = vi.fn().mockImplementation(async (_biz, _uid, _op, opts: GatewayRequest) => {
      const finalized = finalizeResponseFormatOutput(fencedFlowReply, opts.responseFormat, 'prompted');
      return { content: finalized.content, outputStrategy: finalized.outputStrategy, contentParse: finalized.contentParse };
    });

    const studio = new KeyCortexFlowStudioService(
      { client: { flowDefinition: { upsert: vi.fn().mockResolvedValue({}) } } } as never,
      { formatCapabilitiesForPrompt: vi.fn().mockReturnValue('') } as never,
      { trackAndComplete, log: vi.fn() } as never,
      { emit: vi.fn() } as never,
    );

    const flow = await studio.generateFlowFromDescription({
      businessId: 'biz_rfh_1',
      description: 'Send welcome email to new leads',
    });
    expect(flow.name).toBe('Welcome Lead');
    expect(flow.nodes).toHaveLength(2);
    expect(trackAndComplete).toHaveBeenCalledTimes(1);
    const passedOpts = trackAndComplete.mock.calls[0][3] as Record<string, unknown>;
    expect(passedOpts.model).toBeUndefined();
    expect(passedOpts.responseFormat).toEqual({ type: 'json_object' });
  });
});
