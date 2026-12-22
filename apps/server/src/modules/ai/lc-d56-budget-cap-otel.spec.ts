import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import {
  ModelGatewayService,
  type GatewayRequest,
  type AiPreferences,
  type StreamChunk,
} from './model-gateway.service';
import { LLMCostService } from './llm-cost.service';
import { LangfuseService, buildTraceExport } from './langfuse.service';
import { createTrustedEscalationEvidence } from './llm-mechanism-registry';

function makeRequest(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  const operationId = overrides.operationId ?? 'chat';
  const messages = overrides.messages ?? [{ role: 'user', content: 'Summarize today' }];
  return {
    businessId: 'biz-budget-1',
    operationId,
    taskCategory: 'general',
    messages,
    escalationEvidence: overrides.escalationEvidence ?? createTrustedEscalationEvidence(operationId, messages),
    ...overrides,
  };
}

describe('LC-D56 Wave 2B (L4-P3 & L4-P4): Hard AI Admission Budget Cap & OTLP ERROR spans', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'test-openai-key';
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = 'https://api.openai.com/v1';
    process.env.ANTHROPIC_API_KEY = 'test-anthropic-key';
    process.env.BYOK_ENCRYPTION_SECRET = 'test-encryption-secret-32chars!!';
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    for (const k of Object.keys(process.env)) { if (!(k in savedEnv) || savedEnv[k] === undefined) delete process.env[k]; }
    for (const [k, val] of Object.entries(savedEnv)) { if (val !== undefined) process.env[k] = val; }
    vi.restoreAllMocks();
  });

  it('L4-P4: buildTraceExport emits OTLP status code 2 (ERROR) and error.type on failure, and code 1 (OK) on success', () => {
    const okPayload = buildTraceExport(
      {
        businessId: 'biz-1',
        provider: 'openai',
        model: 'gpt-4o-mini',
        taskCategory: 'general',
        promptTokens: 100,
        completionTokens: 50,
        totalTokens: 150,
        totalCost: 0.001,
        latencyMs: 120,
        fallbackUsed: false,
      },
      1_700_000_000_000,
    );
    const okSpan = okPayload.resourceSpans[0].scopeSpans[0].spans[0];
    expect(okSpan.status).toEqual({ code: 1 });
    expect(okSpan.attributes.find((a) => a.key === 'error.type')).toBeUndefined();

    const errPayload = buildTraceExport(
      {
        businessId: 'biz-1',
        provider: 'openai',
        model: 'gpt-4o-mini',
        taskCategory: 'general',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        totalCost: 0,
        latencyMs: 5,
        fallbackUsed: false,
        errorCode: 'AI_BUDGET_CAP_EXCEEDED',
        errorMessage: 'Monthly AI budget cap exceeded',
      },
      1_700_000_000_000,
    );
    const errSpan = errPayload.resourceSpans[0].scopeSpans[0].spans[0];
    expect(errSpan.status).toEqual({
      code: 2,
      message: 'Monthly AI budget cap exceeded',
    });
    expect(errSpan.attributes.find((a) => a.key === 'error.type')).toEqual({
      key: 'error.type',
      value: { stringValue: 'AI_BUDGET_CAP_EXCEEDED' },
    });
  });

  it('L4-P3: complete() fails closed with HTTP 402 AI_BUDGET_CAP_EXCEEDED, emits OTLP ERROR span, and calls ZERO providers', async () => {
    const prisma = {
      client: {
        aiMemory: { findUnique: vi.fn(async () => null), upsert: vi.fn() },
        aiUsageLog: {
          aggregate: vi.fn(async () => ({ _sum: { estimatedCost: 55.25 } })),
          groupBy: vi.fn(async () => [{ provider: 'openai', _sum: { estimatedCost: 55.25 } }]),
        },
        llmProviderCost: {
          create: vi.fn(),
          aggregate: vi.fn(),
          groupBy: vi.fn(async () => []),
        },
      },
    };
    const llmCost = {
      recordCost: vi.fn(),
      getCurrentMonthSpend: vi.fn(async () => ({ total: 55.25, byProvider: { openai: 55.25 } })),
    } as unknown as LLMCostService;
    const langfuse = new LangfuseService();
    const traceSpy = vi.spyOn(langfuse, 'traceLlmCall').mockImplementation(() => {});

    const gateway = new ModelGatewayService(prisma as never, llmCost, langfuse);
    const prefs: AiPreferences = {
      aiMode: 'balanced',
      budgetCaps: { monthlyOverall: 50 },
    };
    vi.spyOn(gateway, 'getPreferences').mockResolvedValue(prefs);
    const execSpy = vi.spyOn(
      gateway as unknown as { executeWithRetries: (...args: unknown[]) => Promise<unknown> },
      'executeWithRetries',
    );

    let caught: unknown;
    try {
      await gateway.complete(makeRequest());
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(HttpException);
    const httpErr = caught as HttpException;
    expect(httpErr.getStatus()).toBe(402);
    expect(httpErr.getResponse()).toMatchObject({
      statusCode: 402,
      code: 'AI_BUDGET_CAP_EXCEEDED',
      monthlyOverall: 50,
    });
    expect(execSpy).not.toHaveBeenCalled();
    expect(traceSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz-budget-1',
        source: 'complete',
        errorCode: 'AI_BUDGET_CAP_EXCEEDED',
      }),
    );
  });

  it('L4-P3: streamComplete() fails closed with ai_budget_cap_exceeded error chunk, emits OTLP ERROR span, and calls ZERO providers', async () => {
    const prisma = {
      client: {
        aiMemory: { findUnique: vi.fn(async () => null), upsert: vi.fn() },
        aiUsageLog: {
          aggregate: vi.fn(async () => ({ _sum: { estimatedCost: 120 } })),
          groupBy: vi.fn(async () => [{ provider: 'openai', _sum: { estimatedCost: 120 } }]),
        },
        llmProviderCost: {
          create: vi.fn(),
          aggregate: vi.fn(),
          groupBy: vi.fn(async () => []),
        },
      },
    };
    const llmCost = {
      recordCost: vi.fn(),
      getCurrentMonthSpend: vi.fn(async () => ({ total: 120, byProvider: { openai: 120 } })),
    } as unknown as LLMCostService;
    const langfuse = new LangfuseService();
    const traceSpy = vi.spyOn(langfuse, 'traceLlmCall').mockImplementation(() => {});

    const gateway = new ModelGatewayService(prisma as never, llmCost, langfuse);
    vi.spyOn(gateway, 'getPreferences').mockResolvedValue({
      aiMode: 'balanced',
      budgetCaps: { monthlyOverall: 100 },
    });

    const chunks: StreamChunk[] = [];
    for await (const chunk of gateway.streamComplete(makeRequest())) {
      chunks.push(chunk);
    }

    expect(chunks).toHaveLength(1);
    expect(chunks[0].type).toBe('error');
    expect(chunks[0].code).toBe('ai_budget_cap_exceeded');
    expect(traceSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz-budget-1',
        source: 'stream',
        errorCode: 'AI_BUDGET_CAP_EXCEEDED',
      }),
    );
  });

  it('L4-P3: explicit enforceHardCap=false opts into advisory degraded routing', async () => {
    const prisma = {
      client: {
        aiMemory: { findUnique: vi.fn(async () => null), upsert: vi.fn() },
        aiUsageLog: {
          aggregate: vi.fn(async () => ({ _sum: { estimatedCost: 75 } })),
          groupBy: vi.fn(async () => [{ provider: 'openai', _sum: { estimatedCost: 75 } }]),
        },
        llmProviderCost: {
          create: vi.fn(),
          aggregate: vi.fn(),
          groupBy: vi.fn(async () => []),
        },
      },
    };
    const llmCost = {
      recordCost: vi.fn(async () => {}),
      getCurrentMonthSpend: vi.fn(async () => ({ total: 75, byProvider: { openai: 75 } })),
    } as unknown as LLMCostService;
    const langfuse = new LangfuseService();
    vi.spyOn(langfuse, 'traceLlmCall').mockImplementation(() => {});

    const gateway = new ModelGatewayService(prisma as never, llmCost, langfuse);
    vi.spyOn(gateway, 'getPreferences').mockResolvedValue({
      aiMode: 'balanced',
      budgetCaps: { monthlyOverall: 50, enforceHardCap: false },
    });
    const execSpy = vi
      .spyOn(
        gateway as unknown as { executeWithRetries: (...args: unknown[]) => Promise<unknown> },
        'executeWithRetries',
      )
      .mockResolvedValue({
        content: 'allowed under explicit soft-cap opt-in',
        provider: 'openai',
        model: 'gpt-4o-mini',
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, estimatedCost: 0.0001 },
        latencyMs: 12,
        fallbackUsed: false,
      });

    const res = await gateway.complete(makeRequest());
    expect(execSpy).toHaveBeenCalledTimes(1);
    expect(res.content).toBe('allowed under explicit soft-cap opt-in');
  });
});
