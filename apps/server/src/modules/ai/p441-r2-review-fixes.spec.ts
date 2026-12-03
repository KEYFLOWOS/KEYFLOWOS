/**
 * P441 R2 (KEY-MODEL-REFRESH + RR-MODEL-SELECTION-ONE-SEAM) — RED proofs for
 * review findings (#273#7363650830) and owner ruling D-400 (#273#7364572658).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ForbiddenException, HttpException } from '@nestjs/common';
import {
  DEFAULT_ROUTING_TABLE,
  ModelGatewayService,
  PROVIDER_DEFAULT_MODEL,
  type GatewayRequest,
} from './model-gateway.service';
import { MODEL_LIFECYCLE_CATALOG } from './model-lifecycle-catalog';
import { AiController } from './ai.controller';
import { LLMCostService } from './llm-cost.service';
import { LangfuseService } from './langfuse.service';

interface MockPrisma {
  client: {
    aiMemory: {
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
    aiUsageLog: {
      aggregate: ReturnType<typeof vi.fn>;
      groupBy: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
    };
    lLMProviderCost: {
      create: ReturnType<typeof vi.fn>;
      aggregate: ReturnType<typeof vi.fn>;
      groupBy: ReturnType<typeof vi.fn>;
    };
    membership: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
    };
    user: {
      findUnique: ReturnType<typeof vi.fn>;
    };
    business: {
      findUnique: ReturnType<typeof vi.fn>;
    };
  };
}

function makeMockPrisma(): MockPrisma {
  return {
    client: {
      aiMemory: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      aiUsageLog: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { estimatedCost: 0 } }),
        groupBy: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
      lLMProviderCost: {
        create: vi.fn().mockResolvedValue({}),
        aggregate: vi.fn().mockResolvedValue({ _sum: { totalCost: 0 } }),
        groupBy: vi.fn().mockResolvedValue([]),
      },
      membership: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    },
  };
}

function baseRequest(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  return {
    businessId: 'biz_p441_r2',
    taskCategory: 'general',
    messages: [{ role: 'user', content: 'Summarize status' }],
    ...overrides,
  };
}

describe('P441 R2 review fixes and D-400 model-list ruling', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-platform-openai';
    process.env.ANTHROPIC_API_KEY = 'sk-platform-anthropic';
    process.env.BYOK_ENCRYPTION_SECRET = 'p441-r2-test-encryption-secret-32b';
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    process.env = savedEnv;
    vi.restoreAllMocks();
  });

  it('[P441-R2-01] spend cap reads gateway lLMProviderCost ledger even when aiUsageLog reports $0', async () => {
    const prisma = makeMockPrisma();
    prisma.client.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({ aiMode: 'balanced', budgetCaps: { monthlyOverall: 10 } }),
    });
    // Caller bypassed AiUsageService -> aiUsageLog has 0, but gateway lLMProviderCost recorded $12.50
    prisma.client.aiUsageLog.aggregate.mockResolvedValue({ _sum: { estimatedCost: 0 } });
    prisma.client.aiUsageLog.groupBy.mockResolvedValue([]);
    prisma.client.lLMProviderCost.aggregate.mockResolvedValue({ _sum: { totalCost: 12.5 } });
    prisma.client.lLMProviderCost.groupBy.mockResolvedValue([
      { provider: 'openai', _sum: { totalCost: 12.5 } },
    ]);

    const llmCost = { recordCost: vi.fn().mockResolvedValue({}) } as unknown as LLMCostService;
    const gateway = new ModelGatewayService(prisma as never, llmCost, new LangfuseService());
    const gw = gateway as unknown as {
      routingTableLoaded: boolean;
      callOpenAi: ReturnType<typeof vi.fn>;
      callAnthropic: ReturnType<typeof vi.fn>;
    };
    gw.routingTableLoaded = true;
    gw.callOpenAi = vi.fn().mockResolvedValue({
      content: 'ok',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, estimatedCost: 0.0001 },
    });
    gw.callAnthropic = vi.fn().mockResolvedValue({
      content: 'ok',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, estimatedCost: 0.0001 },
    });

    const spend = await gateway.getCurrentMonthSpend('biz_p441_r2');
    expect(spend.total).toBeGreaterThanOrEqual(12.5);
    expect(spend.byProvider.openai).toBeGreaterThanOrEqual(12.5);

    const err = await gateway.complete(baseRequest()).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    const body = (err as HttpException).getResponse() as { code?: string };
    expect(body.code).toBe('budget_exceeded');
  });

  it('[P441-R2-02] corrupt/undecryptable stored BYOK key fails closed with fixed code byok_key_unreadable and emits event instead of falling back to platform key', async () => {
    const prisma = makeMockPrisma();
    const tamperedCiphertext = `${'a'.repeat(32)}:${'b'.repeat(32)}:${'c'.repeat(40)}`;
    prisma.client.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({
        aiMode: 'balanced',
        preferredProvider: 'openai',
        byokOpenai: tamperedCiphertext,
      }),
    });

    const emitted: Array<{ event: string; payload: Record<string, unknown> }> = [];
    const eventEmitter = {
      emit: vi.fn((event: string, payload: Record<string, unknown>) => {
        emitted.push({ event, payload });
        return true;
      }),
    };
    const llmCost = { recordCost: vi.fn().mockResolvedValue({}) } as unknown as LLMCostService;
    const gateway = new ModelGatewayService(
      prisma as never,
      llmCost,
      new LangfuseService(),
      MODEL_LIFECYCLE_CATALOG,
    );
    const callOpenAiSpy = vi.fn(async () => ({
      content: 'should never run on platform key',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, estimatedCost: 0.0001 },
    }));
    Object.assign(gateway as unknown as Record<string, unknown>, {
      routingTableLoaded: true,
      eventEmitter,
      callOpenAi: callOpenAiSpy,
    });

    const err = await gateway
      .complete(baseRequest({ providerOverride: 'openai', modelOverride: 'gpt-4o' }))
      .then(() => null, (e: unknown) => e);

    expect(callOpenAiSpy).not.toHaveBeenCalled();
    expect(err).toBeInstanceOf(HttpException);
    const response = (err as HttpException).getResponse() as { code?: string; message?: string };
    expect(response.code).toBe('byok_key_unreadable');
    expect(response.message).toMatch(/re-enter/i);
    expect(emitted.some((e) => e.event === 'ai.byok.decrypt_failed' && e.payload.provider === 'openai')).toBe(
      true,
    );
  });

  it('[P441-R2-03] saving unrelated preferences after a failed BYOK decrypt preserves the stored ciphertext instead of erasing it', async () => {
    const prisma = makeMockPrisma();
    const tamperedCiphertext = `${'d'.repeat(32)}:${'e'.repeat(32)}:${'f'.repeat(40)}`;
    prisma.client.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({
        aiMode: 'balanced',
        byokOpenai: tamperedCiphertext,
      }),
    });

    const llmCost = { recordCost: vi.fn().mockResolvedValue({}) } as unknown as LLMCostService;
    const gateway = new ModelGatewayService(prisma as never, llmCost, new LangfuseService());

    await gateway.updatePreferences('biz_p441_r2', { aiMode: 'fast' });

    expect(prisma.client.aiMemory.upsert).toHaveBeenCalledTimes(1);
    const upsertArg = prisma.client.aiMemory.upsert.mock.calls[0][0] as {
      update: { value: string };
    };
    const stored = JSON.parse(upsertArg.update.value) as Record<string, unknown>;
    expect(stored.aiMode).toBe('fast');
    expect(stored.byokOpenai).toBe(tamperedCiphertext);
  });

  it('[P441-R2-04] AiController.updateAiPreferences refuses a non-owner settings admin attempting to change budgetCaps', async () => {
    const prisma = makeMockPrisma();
    prisma.client.membership.findUnique.mockResolvedValue({
      id: 'mem_admin',
      role: 'ADMIN',
      userId: 'user_admin',
      businessId: 'biz_p441_r2',
      permissionScopes: { settings: 'admin' },
    });
    prisma.client.user.findUnique.mockResolvedValue({
      id: 'user_admin',
      role: 'USER',
      deletedAt: null,
      bannedAt: null,
    });
    prisma.client.business.findUnique.mockResolvedValue({
      id: 'biz_p441_r2',
      ownerId: 'user_owner',
      deletedAt: null,
    });

    const updatePreferencesSpy = vi.fn().mockResolvedValue({ aiMode: 'balanced' });
    const controller = Object.assign(Object.create(AiController.prototype), {
      prisma,
      gateway: { updatePreferences: updatePreferencesSpy },
    }) as AiController;

    const err = await controller
      .updateAiPreferences(
        'biz_p441_r2',
        { user: { id: 'user_admin', role: 'USER' } },
        { budgetCaps: { monthlyOverall: 500 } },
      )
      .then(() => null, (e: unknown) => e);

    expect(err).toBeInstanceOf(ForbiddenException);
    expect(updatePreferencesSpy).not.toHaveBeenCalled();
  });

  it('[P441-R2-05] D-400: only dated-evidence models ship as defaults; unverified non-Anthropic entries stay listed as unverified and never appear in defaults', () => {
    const unverifiedExpected = [
      'gpt-6.2-astra',
      'gpt-6.2-sol',
      'gpt-6-luna',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'grok-4.7',
      'grok-4.3',
      'kimi-k3.1-pro',
      'kimi-k3',
      'native-llm',
      'llama-3.1-70b',
    ];

    for (const modelId of unverifiedExpected) {
      const row = MODEL_LIFECYCLE_CATALOG.find((e) => e.modelId === modelId);
      expect(row, `${modelId} must remain listed in catalog`).toBeDefined();
      expect(row?.status, `${modelId} lacks dated evidence and must be unverified`).toBe('unverified');
      expect(row?.checkedAt, `${modelId} must not claim a verification date`).toBeNull();
    }

    const defaultModels = new Set<string>(
      Object.values(PROVIDER_DEFAULT_MODEL).filter((v): v is string => typeof v === 'string'),
    );
    for (const mode of Object.values(DEFAULT_ROUTING_TABLE)) {
      for (const strategy of Object.values(mode)) {
        defaultModels.add(strategy.primary.model);
        for (const fb of strategy.fallbacks) {
          defaultModels.add(fb.model);
        }
      }
    }

    for (const modelId of unverifiedExpected) {
      expect(defaultModels.has(modelId), `${modelId} must not ship as a default under D-400`).toBe(
        false,
      );
    }

    // Verified Anthropic Claude 5.5 models ship as active defaults
    for (const id of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']) {
      const row = MODEL_LIFECYCLE_CATALOG.find((e) => e.provider === 'anthropic' && e.modelId === id);
      expect(row?.status).toBe('active');
      expect(row?.checkedAt).toBe('2026-12-01');
    }
    expect(PROVIDER_DEFAULT_MODEL.anthropic).toBe('claude-sonnet-5-5');
  });

  it('[P441-R2-06] no active or deprecated catalog entry carries a retirement date that has already passed (Gemini 2.x retired)', () => {
    const today = '2026-12-03';
    for (const id of ['gemini-2.0-flash', 'gemini-2.5-pro']) {
      const row = MODEL_LIFECYCLE_CATALOG.find((e) => e.provider === 'google' && e.modelId === id);
      expect(row?.status).toBe('retired');
    }
    for (const entry of MODEL_LIFECYCLE_CATALOG) {
      if ((entry.status === 'active' || entry.status === 'deprecated') && entry.retiresOn !== null) {
        expect(
          entry.retiresOn >= today,
          `${entry.provider}/${entry.modelId} (${entry.status}) has past retiresOn=${entry.retiresOn}`,
        ).toBe(true);
      }
    }
  });

  it('[P441-R2-07] a $0 spend cap blocks everything immediately and reports isOverBudget=true', async () => {
    const prisma = makeMockPrisma();
    prisma.client.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({ aiMode: 'balanced', budgetCaps: { monthlyOverall: 0 } }),
    });
    const llmCost = { recordCost: vi.fn().mockResolvedValue({}) } as unknown as LLMCostService;
    const gateway = new ModelGatewayService(prisma as never, llmCost, new LangfuseService());
    (gateway as unknown as { routingTableLoaded: boolean }).routingTableLoaded = true;

    const status = await gateway.getBudgetStatus('biz_p441_r2');
    expect(status.overall.budgetCap).toBe(0);
    expect(status.overall.isOverBudget).toBe(true);

    const err = await gateway.complete(baseRequest()).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    const body = (err as HttpException).getResponse() as { code?: string };
    expect(body.code).toBe('budget_exceeded');
  });

  it('[P441-R2-08] budget_exceeded refusal message does not leak business-wide dollar spend figures', async () => {
    const prisma = makeMockPrisma();
    prisma.client.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({ aiMode: 'balanced', budgetCaps: { monthlyOverall: 25 } }),
    });
    prisma.client.aiUsageLog.aggregate.mockResolvedValue({ _sum: { estimatedCost: 42.19 } });
    prisma.client.aiUsageLog.groupBy.mockResolvedValue([
      { provider: 'openai', _sum: { estimatedCost: 42.19 } },
    ]);
    prisma.client.lLMProviderCost.aggregate.mockResolvedValue({ _sum: { totalCost: 42.19 } });
    prisma.client.lLMProviderCost.groupBy.mockResolvedValue([
      { provider: 'openai', _sum: { totalCost: 42.19 } },
    ]);

    const llmCost = { recordCost: vi.fn().mockResolvedValue({}) } as unknown as LLMCostService;
    const gateway = new ModelGatewayService(prisma as never, llmCost, new LangfuseService());
    (gateway as unknown as { routingTableLoaded: boolean }).routingTableLoaded = true;

    const err = await gateway.complete(baseRequest()).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    const body = (err as HttpException).getResponse() as { code?: string; message?: string };
    expect(body.code).toBe('budget_exceeded');
    expect(body.message).not.toContain('42.19');
    expect(body.message).not.toContain('25.00');
    expect(body.message).not.toMatch(/\$\d/);
  });
});
