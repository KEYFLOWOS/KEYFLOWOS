import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HttpStatus, Logger } from '@nestjs/common';
import {
  ModelGatewayService,
  AI_CAPACITY_CODE,
  AI_CAPACITY_HUMAN_MESSAGE,
  AiCapacityExceededException,
  LlmAdmissionController,
  isAiCapacityException,
  type GatewayRequest,
  type StreamChunk,
} from './model-gateway.service';
import { createTrustedEscalationEvidence } from './llm-mechanism-registry';
import { LLMCostService } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AdmissionRedisLike } from './llm-admission';

interface ProviderStubResult {
  content: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function stubResponse(content: string): ProviderStubResult {
  return {
    content,
    usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0.0001 },
  };
}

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

const mockPrisma = {
  client: mockPrismaClient,
} as unknown as PrismaService;

const mockLLMCostService = {
  recordCost: vi.fn(),
  getCurrentMonthSpend: vi.fn(),
} as unknown as LLMCostService;

function makeRequest(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  const operationId = overrides.operationId ?? 'chat';
  const messages = overrides.messages ?? [{ role: 'user', content: 'Hello from admission test' }];
  return {
    businessId: overrides.businessId ?? 'biz-admission-1',
    operationId,
    taskCategory: 'general',
    messages,
    escalationEvidence: createTrustedEscalationEvidence(
      operationId,
      messages,
      'Unit test escalation evidence for RR-LLM-ADMISSION-CONTROL',
    ),
    ...overrides,
  };
}

function makeGateway(redis?: AdmissionRedisLike | null): ModelGatewayService {
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'test-openai-key';
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = 'https://api.openai.com/v1';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.XAI_API_KEY;
  delete process.env.KEY_DISABLED;
  return new ModelGatewayService(
    mockPrisma,
    mockLLMCostService,
    new LangfuseService(),
    undefined,
    undefined,
    redis ?? undefined,
  );
}

describe('RR-LLM-ADMISSION-CONTROL — per-business concurrent LLM admission', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    vi.restoreAllMocks();
    vi.resetAllMocks();
    mockPrismaClient.aiMemory.findUnique.mockResolvedValue(null);
    mockPrismaClient.aiMemory.upsert.mockResolvedValue({});
    (mockLLMCostService.recordCost as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (mockLLMCostService.getCurrentMonthSpend as ReturnType<typeof vi.fn>).mockResolvedValue({
      total: 0,
      byProvider: {},
    });
  });

  afterEach(() => {
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv) || savedEnv[k] === undefined) {
        delete process.env[k];
      }
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v !== undefined) process.env[k] = v;
    }
  });

  it('ADM-01: caps concurrent complete() calls per business at 6 and rejects 7..10 with HTTP 429 ai_capacity', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '6';
    process.env.AI_ADMISSION_WAIT_MS = '80';

    const gateway = makeGateway();
    const gates: Deferred<ProviderStubResult>[] = [];
    let currentConcurrent = 0;
    let maxObservedConcurrent = 0;
    let totalProviderCalls = 0;

    vi.spyOn(gateway as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockImplementation(async () => {
        totalProviderCalls += 1;
        currentConcurrent += 1;
        maxObservedConcurrent = Math.max(maxObservedConcurrent, currentConcurrent);
        const gate = createDeferred<ProviderStubResult>();
        gates.push(gate);
        try {
          return await gate.promise;
        } finally {
          currentConcurrent -= 1;
        }
      });

    // Attach settlement handlers immediately so early 429 rejections never trigger unhandledRejection.
    const settledPromise = Promise.allSettled(
      Array.from({ length: 10 }, (_, idx) =>
        gateway.complete(
          makeRequest({ businessId: 'biz-burst', messages: [{ role: 'user', content: `call-${idx}` }] }),
        ),
      ),
    );

    // Wait long enough for the 6 admitted calls to reach provider and 4 excess calls to hit 429 after 80ms wait.
    await new Promise((r) => setTimeout(r, 150));

    expect(maxObservedConcurrent).toBe(6);
    expect(totalProviderCalls).toBe(6);
    expect(gates).toHaveLength(6);

    // Release the 6 in-flight provider calls.
    for (const g of gates) {
      g.resolve(stubResponse('ok'));
    }

    const settled = await settledPromise;
    const fulfilled = settled.filter((s) => s.status === 'fulfilled');
    const rejected = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected');

    expect(fulfilled).toHaveLength(6);
    expect(rejected).toHaveLength(4);

    for (const rej of rejected) {
      expect(isAiCapacityException(rej.reason)).toBe(true);
      expect(rej.reason).toBeInstanceOf(AiCapacityExceededException);
      const ex = rej.reason as AiCapacityExceededException;
      expect(ex.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      const body = ex.getResponse() as Record<string, unknown>;
      expect(body.code).toBe(AI_CAPACITY_CODE);
      expect(body.service).toBe('ai');
      expect(typeof body.retryAfterMs).toBe('number');
      expect(body.message).toBe(AI_CAPACITY_HUMAN_MESSAGE);
    }

    // ADM-06: capacity refusals must NEVER trip or increment provider circuit breakers.
    const openaiHealth = gateway.getProviderHealth().find((h) => h.provider === 'openai');
    expect(openaiHealth).toBeDefined();
    expect(openaiHealth?.circuitOpen).toBe(false);
    expect(openaiHealth?.totalErrors).toBe(0);
  });

  it('ADM-02: admits a second business immediately while business A is at full capacity', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '2';
    process.env.AI_ADMISSION_WAIT_MS = '60';

    const gateway = makeGateway();
    const bizAGates: Deferred<ProviderStubResult>[] = [];

    vi.spyOn(gateway as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockImplementation(async (request: unknown) => {
        const req = request as GatewayRequest;
        if (req.businessId === 'biz-A') {
          const d = createDeferred<ProviderStubResult>();
          bizAGates.push(d);
          return d.promise;
        }
        return stubResponse('biz-B-ok');
      });

    const a1 = gateway.complete(makeRequest({ businessId: 'biz-A' }));
    const a2 = gateway.complete(makeRequest({ businessId: 'biz-A' }));

    await new Promise((r) => setTimeout(r, 25));
    expect(bizAGates).toHaveLength(2);

    // Business B is unaffected by Business A saturation.
    const bResult = await gateway.complete(makeRequest({ businessId: 'biz-B' }));
    expect(bResult.content).toBe('biz-B-ok');

    // Business A's 3rd concurrent call rejects with 429.
    await expect(gateway.complete(makeRequest({ businessId: 'biz-A' }))).rejects.toThrow(
      AiCapacityExceededException,
    );

    for (const g of bizAGates) {
      g.resolve(stubResponse('biz-A-ok'));
    }
    await Promise.all([a1, a2]);
  });

  it('ADM-03: admits a queued caller when a slot frees before AI_ADMISSION_WAIT_MS elapses', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '1';
    process.env.AI_ADMISSION_WAIT_MS = '400';

    const gateway = makeGateway();
    const firstGate = createDeferred<ProviderStubResult>();
    let callCount = 0;

    vi.spyOn(gateway as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockImplementation(async () => {
        callCount += 1;
        if (callCount === 1) return firstGate.promise;
        return stubResponse('second-admitted');
      });

    const p1 = gateway.complete(makeRequest({ businessId: 'biz-wait' }));
    await new Promise((r) => setTimeout(r, 15));
    const p2 = gateway.complete(makeRequest({ businessId: 'biz-wait' }));

    // Release call 1 after 50ms — well inside the 400ms wait window.
    setTimeout(() => firstGate.resolve(stubResponse('first-done')), 50);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.content).toBe('first-done');
    expect(r2.content).toBe('second-admitted');
  });

  it('ADM-04: always releases slots on provider error, contract validation failure, and early stream cancel', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '1';
    process.env.AI_ADMISSION_WAIT_MS = '30';

    const gateway = makeGateway();

    // (a) Provider failure releases slot (non-retryable 401 so attempt 1 fails immediately).
    const callSpy = vi
      .spyOn(gateway as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockRejectedValueOnce(new Error('OpenAI API error (401): invalid api key'))
      .mockResolvedValueOnce(stubResponse('not-json-for-schema'))
      .mockResolvedValueOnce(stubResponse('recovered-ok'));

    await expect(gateway.complete(makeRequest({ businessId: 'biz-release' }))).rejects.toThrow();

    // (b) Output contract validation failure releases slot.
    await expect(
      gateway.complete(
        makeRequest({
          businessId: 'biz-release',
          expectedContract: 'chat_response',
        }),
      ),
    ).rejects.toThrow();

    // (c) Next call succeeds — proves zero slot leak from (a) and (b).
    const okRes = await gateway.complete(makeRequest({ businessId: 'biz-release' }));
    expect(okRes.content).toBe('recovered-ok');
    expect(callSpy).toHaveBeenCalledTimes(3);

    // (d) Early stream cancellation via iterator.return() releases slot.
    vi.spyOn(
      gateway as unknown as { callProviderStream: (...args: unknown[]) => AsyncGenerator<StreamChunk> },
      'callProviderStream',
    ).mockImplementation(async function* (): AsyncGenerator<StreamChunk> {
      yield { type: 'content_delta', content: 'chunk-1' };
      await new Promise((r) => setTimeout(r, 500));
      yield { type: 'done', content: 'chunk-1', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, estimatedCost: 0 } };
    });

    const stream = gateway.streamComplete(makeRequest({ businessId: 'biz-release' }));
    const first = await stream.next();
    expect(first.value?.type).toBe('content_delta');
    await stream.return(undefined);

    // Immediately after early cancellation, a new complete() call must be admitted.
    callSpy.mockResolvedValueOnce(stubResponse('after-stream-cancel'));
    const afterCancel = await gateway.complete(makeRequest({ businessId: 'biz-release' }));
    expect(afterCancel.content).toBe('after-stream-cancel');
  });

  it('ADM-05: streamComplete() emits ai_capacity error chunk when saturated and does not call provider', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '1';
    process.env.AI_ADMISSION_WAIT_MS = '40';

    const gateway = makeGateway();
    const hold = createDeferred<ProviderStubResult>();

    vi.spyOn(gateway as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockImplementation(() => hold.promise);
    const streamProviderSpy = vi.spyOn(
      gateway as unknown as { callProviderStream: (...args: unknown[]) => AsyncGenerator<StreamChunk> },
      'callProviderStream',
    );

    const inflight = gateway.complete(makeRequest({ businessId: 'biz-stream-cap' }));
    await new Promise((r) => setTimeout(r, 15));

    const chunks: StreamChunk[] = [];
    for await (const chunk of gateway.streamComplete(makeRequest({ businessId: 'biz-stream-cap' }))) {
      chunks.push(chunk);
    }

    expect(streamProviderSpy).not.toHaveBeenCalled();
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      type: 'error',
      code: AI_CAPACITY_CODE,
      error: AI_CAPACITY_HUMAN_MESSAGE,
      fallbackUsed: false,
    });

    hold.resolve(stubResponse('done'));
    await inflight;
  });

  it('ADM-07: KEY_DISABLED refuses before acquiring any admission slot', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '1';
    process.env.AI_ADMISSION_WAIT_MS = '10';

    const evalSpy = vi.fn().mockResolvedValue(1);
    const fakeRedis: AdmissionRedisLike = { eval: evalSpy };
    const gateway = makeGateway(fakeRedis);
    process.env.KEY_DISABLED = 'true';

    await expect(gateway.complete(makeRequest({ businessId: 'biz-disabled' }))).rejects.toThrow();

    const chunks: StreamChunk[] = [];
    for await (const c of gateway.streamComplete(makeRequest({ businessId: 'biz-disabled' }))) {
      chunks.push(c);
    }
    expect(chunks[0]?.reason).toBe('key_disabled');
    expect(evalSpy).not.toHaveBeenCalled();
  });

  it('ADM-08: falls back to process-local counter when Redis fails and logs warning at most once per minute', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const brokenRedis: AdmissionRedisLike = {
      eval: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };

    const controller = new LlmAdmissionController(brokenRedis, {
      maxInflight: 2,
      waitMs: 30,
      pollIntervalMs: 10,
    });

    const s1 = await controller.acquire('biz-fallback');
    const s2 = await controller.acquire('biz-fallback');
    expect(s1.mode).toBe('local');
    expect(s2.mode).toBe('local');
    expect(controller.getLocalInflight('biz-fallback')).toBe(2);

    await expect(controller.acquire('biz-fallback')).rejects.toThrow(AiCapacityExceededException);

    // Multiple Redis failures inside 60s produce only ONE rate-limited warning.
    expect(warnSpy).toHaveBeenCalledTimes(1);

    await s1.release();
    await s2.release();
    expect(controller.getLocalInflight('biz-fallback')).toBe(0);
  });
});
