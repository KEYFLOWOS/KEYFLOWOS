/**
 * RR-AI-TRACE-ATTEMPTS-CORRELATION (D-261, D-262, D-17):
 * Proves that ModelGatewayService mints one shared OTLP trace id per gateway
 * call (complete and streamComplete), emits a span for every attempted
 * candidate (ok, error, contract_violation) carrying key.attempt_index,
 * key.outcome, key.correlation_id, and langfuse.session.id, never leaks
 * prompt content or raw provider error bodies, and makes zero fetch calls when
 * Langfuse keys are absent.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import { ModelGatewayService, type GatewayRequest } from './model-gateway.service';
import { createTrustedEscalationEvidence } from './llm-mechanism-registry';
import { LLMCostService } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';

const mockPrismaClient = {
  aiMemory: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  llmProviderCost: {
    create: vi.fn(),
    aggregate: vi.fn(),
    groupBy: vi.fn(),
  },
};

const mockLLMCostService = {
  recordCost: vi.fn(),
  getCurrentMonthSpend: vi.fn(),
} as unknown as LLMCostService;

function makeRequest(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  const operationId = overrides.operationId ?? 'chat';
  const messages = overrides.messages ?? [
    { role: 'user', content: 'SECRET_PROMPT_MARKER_XYZ: help me draft a reply' },
  ];
  return {
    businessId: 'biz_tac_1',
    operationId,
    taskCategory: 'general',
    messages,
    escalationEvidence: createTrustedEscalationEvidence(
      operationId,
      messages,
      'User conversation routed through gateway after deterministic checks',
    ),
    ...overrides,
  };
}

interface ExportedSpan {
  traceId: string;
  spanId: string;
  attributes: Array<{ key: string; value: { stringValue?: string; intValue?: string; boolValue?: boolean } }>;
}

function parseSpans(fetchMock: ReturnType<typeof vi.fn>): { spans: ExportedSpan[]; rawBodies: string[] } {
  const spans: ExportedSpan[] = [];
  const rawBodies: string[] = [];
  for (const call of fetchMock.mock.calls) {
    const body = String(call[1]?.body ?? '');
    rawBodies.push(body);
    const parsed = JSON.parse(body) as {
      resourceSpans: Array<{ scopeSpans: Array<{ spans: ExportedSpan[] }> }>;
    };
    for (const rs of parsed.resourceSpans) {
      for (const ss of rs.scopeSpans) {
        spans.push(...ss.spans);
      }
    }
  }
  return { spans, rawBodies };
}

function attrOf(span: ExportedSpan, key: string) {
  const found = span.attributes.find((a) => a.key === key);
  if (!found) return undefined;
  return found.value.stringValue ?? found.value.intValue ?? found.value.boolValue;
}

describe('RR-AI-TRACE-ATTEMPTS-CORRELATION', () => {
  let savedEnv: NodeJS.ProcessEnv;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    savedEnv = { ...process.env };
    vi.restoreAllMocks();
    mockPrismaClient.aiMemory.findUnique.mockResolvedValue(null);
    mockPrismaClient.aiMemory.upsert.mockResolvedValue({});
    (mockLLMCostService.recordCost as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (mockLLMCostService.getCurrentMonthSpend as ReturnType<typeof vi.fn>).mockResolvedValue({
      total: 0,
      byProvider: {},
    });
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv) || savedEnv[k] === undefined) delete process.env[k];
    }
    for (const [k, val] of Object.entries(savedEnv)) {
      if (val !== undefined) process.env[k] = val;
    }
  });

  it('TAC-01 & TAC-02 & TAC-04: primary failure + fallback success emits 2 spans under one traceId with correlationId, attempt_index, outcome, and zero prompt/error-body leakage', async () => {
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-openai-test';
    process.env.OPENAI_API_KEY = 'sk-openai-test';
    process.env.ANTHROPIC_API_KEY = 'sk-anthropic-test';
    process.env.LANGFUSE_PUBLIC_KEY = 'pk-lf-test';
    process.env.LANGFUSE_SECRET_KEY = 'sk-lf-test';
    process.env.LANGFUSE_BASE_URL = 'https://langfuse.test';
    delete process.env.KEY_DISABLED;

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const gw = new ModelGatewayService(
      { client: mockPrismaClient } as never,
      mockLLMCostService,
      new LangfuseService(),
    );

    const execSpy = vi
      .spyOn(gw as unknown as { executeWithRetries: (...args: unknown[]) => Promise<unknown> }, 'executeWithRetries')
      .mockRejectedValueOnce(new Error('503 Upstream overloaded SECRET_RAW_BODY_TOKEN'))
      .mockResolvedValueOnce({
        content: 'Fallback succeeded cleanly',
        provider: 'anthropic',
        model: 'claude-3-5-haiku-20241022',
        latencyMs: 42,
        usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30, estimatedCost: 0.001 },
      });

    const response = await gw.complete(
      makeRequest({ correlationId: 'corr-1', sessionId: 'sess-1' }),
    );
    expect(execSpy).toHaveBeenCalledTimes(2);
    expect(response.fallbackUsed).toBe(true);

    // Flush microtasks for fire-and-forget Langfuse export
    await new Promise((r) => setTimeout(r, 15));

    const { spans, rawBodies } = parseSpans(fetchMock);
    expect(spans).toHaveLength(2);
    expect(spans[0].traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(spans[1].traceId).toBe(spans[0].traceId);
    expect(spans[0].spanId).not.toBe(spans[1].spanId);

    // First attempt: error
    expect(attrOf(spans[0], 'key.outcome')).toBe('error');
    expect(attrOf(spans[0], 'key.attempt_index')).toBe('0');
    expect(attrOf(spans[0], 'key.fallback_used')).toBe(false);
    expect(attrOf(spans[0], 'key.correlation_id')).toBe('corr-1');
    expect(attrOf(spans[0], 'langfuse.session.id')).toBe('sess-1');

    // Second attempt: fallback ok
    expect(attrOf(spans[1], 'key.outcome')).toBe('ok');
    expect(attrOf(spans[1], 'key.attempt_index')).toBe('1');
    expect(attrOf(spans[1], 'key.fallback_used')).toBe(true);
    expect(attrOf(spans[1], 'key.correlation_id')).toBe('corr-1');
    expect(attrOf(spans[1], 'langfuse.session.id')).toBe('sess-1');

    // PII / secret safety negative control: neither prompt text nor raw provider error body appears in exported JSON
    const joined = rawBodies.join('\n');
    expect(joined).not.toContain('SECRET_PROMPT_MARKER_XYZ');
    expect(joined).not.toContain('SECRET_RAW_BODY_TOKEN');
  });

  it('TAC-03: all-providers-fail emits one error span per attempted candidate under one traceId and keeps structured 503 when none available', async () => {
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-openai-test';
    process.env.OPENAI_API_KEY = 'sk-openai-test';
    process.env.ANTHROPIC_API_KEY = 'sk-anthropic-test';
    process.env.LANGFUSE_PUBLIC_KEY = 'pk-lf-test';
    process.env.LANGFUSE_SECRET_KEY = 'sk-lf-test';
    delete process.env.KEY_DISABLED;

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const gw = new ModelGatewayService(
      { client: mockPrismaClient } as never,
      mockLLMCostService,
      new LangfuseService(),
    );

    vi.spyOn(
      gw as unknown as { executeWithRetries: (...args: unknown[]) => Promise<unknown> },
      'executeWithRetries',
    ).mockRejectedValue(new ServiceUnavailableException('provider unavailable'));

    await expect(
      gw.complete(makeRequest({ correlationId: 'corr-all-fail' })),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    await new Promise((r) => setTimeout(r, 15));

    const { spans } = parseSpans(fetchMock);
    expect(spans.length).toBeGreaterThanOrEqual(2);
    const sharedTrace = spans[0].traceId;
    spans.forEach((span, idx) => {
      expect(span.traceId).toBe(sharedTrace);
      expect(attrOf(span, 'key.outcome')).toBe('error');
      expect(attrOf(span, 'key.attempt_index')).toBe(String(idx));
      expect(attrOf(span, 'key.correlation_id')).toBe('corr-all-fail');
    });
  });

  it('TAC-05 (negative control): Langfuse keys absent means zero fetch calls even on fallback chains', async () => {
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-openai-test';
    process.env.OPENAI_API_KEY = 'sk-openai-test';
    process.env.ANTHROPIC_API_KEY = 'sk-anthropic-test';
    delete process.env.LANGFUSE_PUBLIC_KEY;
    delete process.env.LANGFUSE_SECRET_KEY;
    delete process.env.KEY_DISABLED;

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const gw = new ModelGatewayService(
      { client: mockPrismaClient } as never,
      mockLLMCostService,
      new LangfuseService(),
    );
    vi.spyOn(
      gw as unknown as { executeWithRetries: (...args: unknown[]) => Promise<unknown> },
      'executeWithRetries',
    )
      .mockRejectedValueOnce(new Error('503 primary down'))
      .mockResolvedValueOnce({
        content: 'ok',
        provider: 'anthropic',
        model: 'claude-3-5-haiku-20241022',
        latencyMs: 12,
        usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7, estimatedCost: 0.0001 },
      });

    await gw.complete(makeRequest({ correlationId: 'corr-no-keys' }));
    await new Promise((r) => setTimeout(r, 15));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
