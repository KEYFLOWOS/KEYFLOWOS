import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import IORedis from 'ioredis';
import {
  ModelGatewayService,
  AI_CAPACITY_CODE,
  AiCapacityExceededException,
  LlmAdmissionController,
  isAiCapacityException,
  type GatewayRequest,
} from '../src/modules/ai/model-gateway.service';
import { createTrustedEscalationEvidence } from '../src/modules/ai/llm-mechanism-registry';
import { LLMCostService } from '../src/modules/ai/llm-cost.service';
import { LangfuseService } from '../src/modules/ai/langfuse.service';
import type { PrismaService } from '../src/core/prisma/prisma.service';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
const TEST_BIZ_PREFIX = `rr_adm_int_${Date.now()}_`;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (val: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (val: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function makeRequest(businessId: string): GatewayRequest {
  const messages = [{ role: 'user' as const, content: `hello-${businessId}` }];
  return {
    businessId,
    operationId: 'chat',
    taskCategory: 'general',
    messages,
    escalationEvidence: createTrustedEscalationEvidence(
      'chat',
      messages,
      'Real-Redis integration test escalation evidence for RR-LLM-ADMISSION-CONTROL',
    ),
  };
}

function makeGateway(redis: IORedis): ModelGatewayService {
  const mockPrisma = {
    client: {
      aiMemory: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      llmProviderCost: {
        create: vi.fn().mockResolvedValue({}),
        aggregate: vi.fn().mockResolvedValue({ _sum: { estimatedCost: 0 } }),
        groupBy: vi.fn().mockResolvedValue([]),
      },
    },
  } as unknown as PrismaService;

  const mockCost = {
    recordCost: vi.fn().mockResolvedValue({}),
    getCurrentMonthSpend: vi.fn().mockResolvedValue({ total: 0, byProvider: {} }),
  } as unknown as LLMCostService;

  return new ModelGatewayService(mockPrisma, mockCost, new LangfuseService(), undefined, undefined, redis);
}

describe('RR-LLM-ADMISSION-CONTROL real-Redis integration', () => {
  let redisA: IORedis;
  let redisB: IORedis;
  let savedEnv: NodeJS.ProcessEnv;
  const createdKeys: string[] = [];

  beforeAll(async () => {
    redisA = new IORedis(REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
    redisB = new IORedis(REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
    await redisA.connect();
    await redisB.connect();
    const pong = await redisA.ping();
    expect(pong).toBe('PONG');
  });

  beforeEach(() => {
    savedEnv = { ...process.env };
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'test-openai-key';
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = 'https://api.openai.com/v1';
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.KEY_DISABLED;
  });

  afterEach(async () => {
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv) || savedEnv[k] === undefined) {
        delete process.env[k];
      }
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v !== undefined) process.env[k] = v;
    }
    if (createdKeys.length > 0) {
      await redisA.del(...createdKeys);
      createdKeys.length = 0;
    }
  });

  afterAll(async () => {
    await redisA.quit();
    await redisB.quit();
  });

  it('ADM-INT-01: enforces shared per-business limit across two independent ModelGatewayService replicas via Redis', async () => {
    process.env.AI_MAX_INFLIGHT_PER_BUSINESS = '2';
    process.env.AI_ADMISSION_WAIT_MS = '80';

    const bizA = `${TEST_BIZ_PREFIX}shared_a`;
    const bizB = `${TEST_BIZ_PREFIX}shared_b`;
    createdKeys.push(`ai_inflight:${bizA}`, `ai_inflight:${bizB}`);

    const replica1 = makeGateway(redisA);
    const replica2 = makeGateway(redisB);

    const makeStub = (content: string) => ({
      content,
      usage: { promptTokens: 2, completionTokens: 2, totalTokens: 4, estimatedCost: 0.0001 },
    });

    const gate1 = createDeferred<ReturnType<typeof makeStub>>();
    const gate2 = createDeferred<ReturnType<typeof makeStub>>();

    vi.spyOn(replica1 as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockImplementationOnce(() => gate1.promise)
      .mockResolvedValue(makeStub('r1-ok'));

    vi.spyOn(replica2 as unknown as { callProvider: (...args: unknown[]) => Promise<unknown> }, 'callProvider')
      .mockImplementationOnce(() => gate2.promise)
      .mockResolvedValue(makeStub('r2-ok'));

    // 1 slot held on replica 1, 1 slot held on replica 2 -> combined count in Redis is 2/2.
    const c1 = replica1.complete(makeRequest(bizA));
    const c2 = replica2.complete(makeRequest(bizA));
    await new Promise((r) => setTimeout(r, 30));

    expect(await redisA.get(`ai_inflight:${bizA}`)).toBe('2');

    // 3rd call on replica 2 for bizA must be rejected with HTTP 429 ai_capacity.
    try {
      await replica2.complete(makeRequest(bizA));
      expect.fail('Expected AiCapacityExceededException when combined limit 2/2 is held across replicas');
    } catch (err: unknown) {
      expect(isAiCapacityException(err)).toBe(true);
      expect((err as AiCapacityExceededException).code).toBe(AI_CAPACITY_CODE);
    }

    // Different business on replica 2 succeeds immediately.
    const bizBRes = await replica2.complete(makeRequest(bizB));
    expect(bizBRes.content).toBe('r2-ok');

    // Release replica 1's slot -> replica 2's next call for bizA is admitted immediately.
    gate1.resolve(makeStub('r1-first'));
    await c1;
    expect(await redisA.get(`ai_inflight:${bizA}`)).toBe('1');

    const c4 = await replica2.complete(makeRequest(bizA));
    expect(c4.content).toBe('r2-ok');

    // Release replica 2's slot -> Redis key deleted cleanly.
    gate2.resolve(makeStub('r2-first'));
    await c2;
    expect(await redisA.get(`ai_inflight:${bizA}`)).toBeNull();
  });

  it('ADM-INT-02: crashed holder slot expires via Redis TTL safety expiry so callers recover without manual intervention', async () => {
    const bizCrash = `${TEST_BIZ_PREFIX}crash_ttl`;
    const keyPrefix = 'ai_inflight_ttl_test:';
    createdKeys.push(`${keyPrefix}${bizCrash}`);

    const crashedReplica = new LlmAdmissionController(redisA, {
      maxInflight: 1,
      waitMs: 30,
      slotTtlMs: 160,
      pollIntervalMs: 10,
      keyPrefix,
    });
    const healthyReplica = new LlmAdmissionController(redisB, {
      maxInflight: 1,
      waitMs: 30,
      slotTtlMs: 160,
      pollIntervalMs: 10,
      keyPrefix,
    });

    // Acquire on replica 1 and intentionally NEVER call release() (simulated process crash).
    const leaked = await crashedReplica.acquire(bizCrash);
    expect(leaked.mode).toBe('redis');

    // Immediately saturated on replica 2.
    await expect(healthyReplica.acquire(bizCrash)).rejects.toThrow(AiCapacityExceededException);

    // Wait past the 160ms TTL safety expiry -> replica 2 recovers automatically.
    await new Promise((r) => setTimeout(r, 220));
    const recovered = await healthyReplica.acquire(bizCrash);
    expect(recovered.mode).toBe('redis');
    await recovered.release();
    expect(await redisA.get(`${keyPrefix}${bizCrash}`)).toBeNull();
  });

  it('ADM-INT-03: degrades cleanly to process-local counter when Redis port is unreachable', async () => {
    const deadRedis = new IORedis('redis://127.0.0.1:1', {
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    deadRedis.on('error', () => undefined);

    try {
      const controller = new LlmAdmissionController(deadRedis, {
        maxInflight: 1,
        waitMs: 25,
        pollIntervalMs: 10,
      });

      const slot = await controller.acquire(`${TEST_BIZ_PREFIX}offline`);
      expect(slot.mode).toBe('local');
      await expect(controller.acquire(`${TEST_BIZ_PREFIX}offline`)).rejects.toThrow(
        AiCapacityExceededException,
      );
      await slot.release();
      expect(controller.getLocalInflight(`${TEST_BIZ_PREFIX}offline`)).toBe(0);
    } finally {
      deadRedis.disconnect();
    }
  });
});
