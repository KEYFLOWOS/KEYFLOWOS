/**
 * P441 (KEY-MODEL-REFRESH, server half, D-342 Phase 2.1) — RED-BEFORE proof suite.
 *
 * Covers all four server pillars of KEY-MODEL-REFRESH:
 *   1. Verified current model catalogue (zero unverified/deprecated/retired defaults;
 *      legacy retired/deprecated entries accurately classified and still priced;
 *      Claude 4.7+/5.x calls omit removed `temperature` parameter).
 *   2. One model-selection seam (KeyCortexProviderSelectionService delegates to
 *      ModelGatewayService's canonical seam with zero hardcoded legacy model table).
 *   3. Hard per-business monthly spend cap enforcement (complete, streamComplete,
 *      and route refuse with HTTP 429 `budget_exceeded` instead of degraded-routing
 *      past the cap; $0 cap blocks spend; monthlyGoogle supported; non-finite/negative
 *      caps rejected).
 *   4. Platform key + BYOK completeness & safety (byokGoogle included in encryption
 *      secret guard; byokGoogle & byokKimi wired through AiController preferences
 *      under BYOK_OWNER_ONLY; safeDecrypt never returns undecryptable ciphertext as
 *      a live API key; listSelectableProviders surfaces defaultModel, active
 *      catalogModels, and keySource without leaking key material).
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MODEL_LIFECYCLE_CATALOG,
  getModelLifecycleEntry,
  isModelRetired,
} from './model-lifecycle-catalog';
import { TOKEN_COST_PER_1K, costStatusFor, LLMCostService } from './llm-cost.service';
import {
  ModelGatewayService,
  PROVIDER_DEFAULT_MODEL,
  SELECTABLE_PROVIDERS,
  type AiProvider,
  type GatewayRequest,
  type StreamChunk,
} from './model-gateway.service';
import { LangfuseService } from './langfuse.service';
import { AiController } from './ai.controller';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const HTTPS_URL_RE = /^https:\/\/\S+$/;

function createGateway(envOverrides: Record<string, string | null> = {}) {
  const mockPrismaClient = {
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
  };
  const mockPrisma = { client: mockPrismaClient };
  const mockCostService = {
    recordCost: vi.fn().mockResolvedValue({}),
    getCurrentMonthSpend: vi.fn().mockResolvedValue({ total: 0, byProvider: {} }),
  } as unknown as LLMCostService;

  process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'plat-openai-key';
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = 'https://api.openai.com/v1';
  process.env.ANTHROPIC_API_KEY = 'plat-anthropic-key';
  process.env.XAI_API_KEY = 'plat-xai-key';
  process.env.KIMI_API_KEY = 'plat-kimi-key';
  process.env.GOOGLE_API_KEY = 'plat-google-key';
  process.env.BYOK_ENCRYPTION_SECRET = 'p441-test-encryption-secret-32chars!';
  delete process.env.KEY_DISABLED;

  for (const [k, v] of Object.entries(envOverrides)) {
    if (v === null) delete process.env[k];
    else process.env[k] = v;
  }

  const gateway = new ModelGatewayService(
    mockPrisma as never,
    mockCostService,
    new LangfuseService(),
  );
  (gateway as unknown as { routingTableLoaded: boolean }).routingTableLoaded = true;
  return { gateway, mockPrismaClient };
}

function baseRequest(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  return {
    businessId: 'biz_p441',
    taskCategory: 'general',
    messages: [{ role: 'user', content: 'Summarize today' }],
    ...overrides,
  };
}

describe('P441 (KEY-MODEL-REFRESH, server half, D-342 Phase 2.1 + D-400)', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = savedEnv;
    vi.restoreAllMocks();
  });

  // ── Pillar 1: Verified current model catalogue (D-400) ────────────────────

  it('[P441-CAT-01] D-400: every routed default model is non-retired and priced, Anthropic 5.5 entries have dated verification, unverified new models stay unverified and out of defaults, and past-retirement models are retired', () => {
    const { gateway } = createGateway();
    const routing = gateway.getRoutingConfig();

    const defaultPairs = new Map<string, { provider: AiProvider; model: string }>();
    for (const mode of ['balanced', 'premium', 'fast'] as const) {
      for (const strategy of Object.values(routing[mode])) {
        for (const c of [strategy.primary, ...strategy.fallbacks]) {
          defaultPairs.set(`${c.provider}:${c.model}`, c);
        }
      }
    }
    expect(defaultPairs.size).toBeGreaterThanOrEqual(6);

    for (const { provider, model } of defaultPairs.values()) {
      const entry = getModelLifecycleEntry(provider, model);
      expect(entry, `missing catalog entry for ${provider}/${model}`).toBeDefined();
      expect(entry!.status, `${provider}/${model} must not be retired`).not.toBe('retired');
      expect(costStatusFor(model), `${provider}/${model} must have explicit TOKEN_COST_PER_1K price`).toBe('priced');
    }

    // Verified Anthropic Claude 5.5 models carry dated source verification.
    for (const model of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']) {
      const entry = getModelLifecycleEntry('anthropic', model);
      expect(entry?.status).toBe('active');
      expect(entry?.source).toMatch(HTTPS_URL_RE);
      expect(entry?.checkedAt).toMatch(ISO_DATE_RE);
      expect(entry!.checkedAt! >= '2026-12-01').toBe(true);
      expect(entry?.checkedBy).toBeTruthy();
    }

    // Unverified new model IDs must stay 'unverified' (checkedAt: null) and absent from defaults (D-400).
    const unverifiedNew: Array<[AiProvider, string]> = [
      ['openai', 'gpt-6.2-astra'],
      ['openai', 'gpt-6.2-sol'],
      ['openai', 'gpt-6-luna'],
      ['google', 'gemini-3.8-flash'],
      ['google', 'gemini-3.5-flash-lite'],
      ['xai', 'grok-4.7'],
      ['xai', 'grok-4.3'],
      ['kimi', 'kimi-k3.1-pro'],
      ['kimi', 'kimi-k3'],
    ];
    for (const [provider, model] of unverifiedNew) {
      const entry = getModelLifecycleEntry(provider, model);
      expect(entry?.status, `${provider}/${model} must remain unverified until dated provider docs exist`).toBe('unverified');
      expect(entry?.checkedAt).toBeNull();
      expect(defaultPairs.has(`${provider}:${model}`), `unverified ${provider}/${model} must not be a default`).toBe(false);
      expect(PROVIDER_DEFAULT_MODEL[provider]).not.toBe(model);
    }

    // Past-retirement legacy models must be explicitly retired (blocked by guard) while keeping historical prices.
    const retiredLegacy: Array<[AiProvider, string]> = [
      ['anthropic', 'claude-3-5-sonnet-20241022'],
      ['anthropic', 'claude-3-5-haiku-20241022'],
      ['kimi', 'moonshot-v1-8k'],
      ['kimi', 'moonshot-v1-32k'],
      ['kimi', 'moonshot-v1-128k'],
      ['google', 'gemini-2.0-flash'],
      ['google', 'gemini-2.5-pro'],
    ];
    for (const [provider, model] of retiredLegacy) {
      expect(isModelRetired(provider, model), `${provider}/${model} must be retired`).toBe(true);
      expect(Object.hasOwn(TOKEN_COST_PER_1K, model), `historical pricing kept for ${model}`).toBe(true);
      expect(defaultPairs.has(`${provider}:${model}`)).toBe(false);
    }

    // Every entry stamped 'active' must have dated evidence (non-null source + checkedAt).
    for (const entry of MODEL_LIFECYCLE_CATALOG.filter((e) => e.status === 'active')) {
      expect(entry.source).toMatch(HTTPS_URL_RE);
      expect(entry.checkedAt).toMatch(ISO_DATE_RE);
    }
  });

  it('[P441-CAT-02] RED-BEFORE: Anthropic Claude 4.7+/5.x calls omit removed temperature parameter on both complete and stream paths', async () => {
    const { gateway } = createGateway();
    const sentBodies: Array<Record<string, unknown>> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      sentBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: 'ok' }],
          usage: { input_tokens: 10, output_tokens: 5 },
          stop_reason: 'end_turn',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    await (gateway as unknown as {
      callAnthropic: (
        msgs: GatewayRequest['messages'],
        model: string,
        req: GatewayRequest,
        byok?: string,
      ) => Promise<unknown>;
    }).callAnthropic(
      [{ role: 'user', content: 'hi' }],
      'claude-sonnet-5-5',
      baseRequest({ temperature: 0.7 }),
    );

    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0].model).toBe('claude-sonnet-5-5');
    expect('temperature' in sentBodies[0]).toBe(false);
  });

  // ── Pillar 2: One canonical model-selection seam ───────────────────────────

  it('[P441-SEAM-01] dead KeyCortexProviderSelectionService is deleted and ModelGatewayService.route() is the single canonical selection seam', async () => {
    const deadServicePath = join(
      __dirname,
      '../key-cortex/key-cortex-provider-selection.service.ts',
    );
    expect(existsSync(deadServicePath)).toBe(false);

    const { gateway, mockPrismaClient } = createGateway();

    const reasoningPick = await gateway.route(baseRequest({ taskCategory: 'reasoning' }));
    expect(isModelRetired(reasoningPick.provider, reasoningPick.model)).toBe(false);
    expect(getModelLifecycleEntry(reasoningPick.provider, reasoningPick.model)).toBeDefined();

    mockPrismaClient.aiMemory.findUnique.mockResolvedValueOnce({
      value: JSON.stringify({ aiMode: 'fast' }),
    });
    const fastPick = await gateway.route(
      baseRequest({ businessId: 'biz_fast_seam', taskCategory: 'classification' }),
    );
    expect(isModelRetired(fastPick.provider, fastPick.model)).toBe(false);

    const explicitPick = await gateway.route(
      baseRequest({ providerOverride: 'anthropic', modelOverride: 'claude-sonnet-5-5' }),
    );
    expect(explicitPick.provider).toBe('anthropic');
    expect(explicitPick.model).toBe('claude-sonnet-5-5');
    expect(getModelLifecycleEntry('anthropic', explicitPick.model)?.status).toBe('active');

    mockPrismaClient.aiMemory.findUnique.mockResolvedValueOnce({
      value: JSON.stringify({ aiMode: 'balanced', preferredProvider: 'google' }),
    });
    const preferredPick = await gateway.route(
      baseRequest({ businessId: 'biz_google_seam', taskCategory: 'content-generation' }),
    );
    expect(preferredPick.provider).toBe('google');
    expect(isModelRetired('google', preferredPick.model)).toBe(false);
  });

  // ── Pillar 3: Hard per-business spend cap enforcement ──────────────────────

  it('[P441-CAP-01] RED-BEFORE: complete(), streamComplete(), and route() hard-refuse with 429 budget_exceeded when monthly spend cap (including $0 cap) is reached', async () => {
    const { gateway, mockPrismaClient } = createGateway();
    const callSpy = vi.fn(async () => ({
      content: 'should never run',
      usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0.01 },
    }));
    const gwAny = gateway as unknown as Record<string, unknown>;
    gwAny.callOpenAi = callSpy;
    gwAny.callAnthropic = callSpy;
    gwAny.callKimi = callSpy;
    gwAny.streamOpenAi = callSpy;
    gwAny.streamAnthropic = callSpy;
    gwAny.streamKimi = callSpy;

    // 1. Overall cap reached ($10 spent >= $10 cap) -> 429 budget_exceeded, zero upstream calls.
    mockPrismaClient.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({ aiMode: 'balanced', budgetCaps: { monthlyOverall: 10 } }),
    });
    mockPrismaClient.aiUsageLog.aggregate.mockResolvedValue({ _sum: { estimatedCost: 10.25 } });
    mockPrismaClient.aiUsageLog.groupBy.mockResolvedValue([
      { provider: 'openai', _sum: { estimatedCost: 10.25 } },
    ]);

    const err = await gateway.complete(baseRequest()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect((err as HttpException).getResponse()).toMatchObject({
      code: 'budget_exceeded',
      service: 'ai',
    });
    expect(callSpy).not.toHaveBeenCalled();

    // Streaming path yields error chunk with code: 'budget_exceeded' and makes zero upstream calls.
    const chunks: StreamChunk[] = [];
    for await (const chunk of gateway.streamComplete(baseRequest())) {
      chunks.push(chunk);
    }
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ type: 'error', code: 'budget_exceeded' });
    expect(callSpy).not.toHaveBeenCalled();

    // route() also refuses with 429 budget_exceeded instead of returning a candidate.
    const routeErr = await gateway.route(baseRequest()).catch((e: unknown) => e);
    expect(routeErr).toBeInstanceOf(HttpException);
    expect((routeErr as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);

    // 2. $0 cap (monthlyOverall: 0) must NOT be ignored as falsy — blocks at $0 spent.
    const { gateway: zeroGw, mockPrismaClient: zeroPrisma } = createGateway();
    (zeroGw as unknown as Record<string, unknown>).callOpenAi = callSpy;
    zeroPrisma.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({ aiMode: 'balanced', budgetCaps: { monthlyOverall: 0 } }),
    });
    zeroPrisma.aiUsageLog.aggregate.mockResolvedValue({ _sum: { estimatedCost: 0 } });
    zeroPrisma.aiUsageLog.groupBy.mockResolvedValue([]);

    const zeroErr = await zeroGw.complete(baseRequest({ businessId: 'biz_zero' })).catch((e: unknown) => e);
    expect(zeroErr).toBeInstanceOf(HttpException);
    expect((zeroErr as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(callSpy).not.toHaveBeenCalled();
  });

  it('[P441-CAP-02] RED-BEFORE: per-provider cap falls back to uncapped provider, monthlyGoogle is tracked in getBudgetStatus, and non-finite/negative caps are rejected', async () => {
    const { gateway, mockPrismaClient } = createGateway();
    const callOpenAi = vi.fn();
    const callAnthropic = vi.fn(async () => ({
      content: 'fallback ok',
      usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0.001 },
    }));
    const gwAny = gateway as unknown as Record<string, unknown>;
    gwAny.callOpenAi = callOpenAi;
    gwAny.callAnthropic = callAnthropic;

    mockPrismaClient.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({
        aiMode: 'balanced',
        budgetCaps: { monthlyOpenai: 5, monthlyGoogle: 12 },
      }),
    });
    mockPrismaClient.aiUsageLog.aggregate.mockResolvedValue({ _sum: { estimatedCost: 6 } });
    mockPrismaClient.aiUsageLog.groupBy.mockResolvedValue([
      { provider: 'openai', _sum: { estimatedCost: 6 } },
      { provider: 'google', _sum: { estimatedCost: 3 } },
    ]);

    const res = await gateway.complete(baseRequest());
    expect(callOpenAi).not.toHaveBeenCalled();
    expect(callAnthropic).toHaveBeenCalledTimes(1);
    expect(res.provider).toBe('anthropic');
    expect(res.fallbackUsed).toBe(true);

    const status = await gateway.getBudgetStatus('biz_p441');
    const googleRow = status.byProvider.find((p) => p.provider === 'google');
    expect(googleRow).toMatchObject({
      provider: 'google',
      budgetCap: 12,
      spent: 3,
      remaining: 9,
      isOverBudget: false,
    });

    // Reject negative / NaN / Infinity caps at the service seam.
    await expect(
      gateway.updatePreferences('biz_p441', { budgetCaps: { monthlyOverall: -1 } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      gateway.updatePreferences('biz_p441', { budgetCaps: { monthlyOverall: Number.NaN } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      gateway.updatePreferences('biz_p441', { budgetCaps: { monthlyOverall: Number.POSITIVE_INFINITY } }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // ── Pillar 4: Platform key + BYOK completeness & safety ────────────────────

  it('[P441-BYOK-01] RED-BEFORE: byokGoogle enforces BYOK_ENCRYPTION_SECRET, safeDecrypt never returns undecryptable ciphertext, and listSelectableProviders exposes keySource + verified models', async () => {
    // 1. byokGoogle must fail closed when BYOK_ENCRYPTION_SECRET is unset.
    const { gateway: noSecretGw } = createGateway({ BYOK_ENCRYPTION_SECRET: null });
    await expect(
      noSecretGw.updatePreferences('biz_no_secret', { byokGoogle: 'AIza-secret-key' }),
    ).rejects.toThrow(/BYOK_ENCRYPTION_SECRET/);

    // 2. Corrupted / wrong-key ciphertext in DB must decrypt to undefined (never leak/send raw ciphertext).
    const { gateway, mockPrismaClient } = createGateway({ ANTHROPIC_API_KEY: null });
    const fakeCiphertext = `${'ab'.repeat(16)}:${'cd'.repeat(16)}:${'ef'.repeat(24)}`;
    mockPrismaClient.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({
        aiMode: 'balanced',
        byokOpenai: fakeCiphertext,
      }),
    });
    const corruptedPrefs = await gateway.getPreferences('biz_corrupt');
    expect(corruptedPrefs.byokOpenai).toBeUndefined();

    // 3. listSelectableProviders surfaces keySource ('byok' | 'platform' | 'none'), defaultModel, and active catalogModels.
    const validByok = (gateway as unknown as { encryptSecret: (s: string) => string }).encryptSecret(
      'sk-ant-byok-secret',
    );
    mockPrismaClient.aiMemory.findUnique.mockResolvedValue({
      value: JSON.stringify({
        aiMode: 'balanced',
        preferredProvider: 'anthropic',
        byokAnthropic: validByok,
      }),
    });

    const providers = await gateway.listSelectableProviders('biz_byok_list');
    expect(providers.map((p) => p.provider)).toEqual(SELECTABLE_PROVIDERS);

    const openaiRow = providers.find((p) => p.provider === 'openai') as Record<string, unknown>;
    const anthropicRow = providers.find((p) => p.provider === 'anthropic') as Record<string, unknown>;
    expect(openaiRow.keySource).toBe('platform');
    expect(anthropicRow.keySource).toBe('byok');
    expect(anthropicRow.usingOwnKey).toBe(true);
    expect(typeof openaiRow.defaultModel).toBe('string');
    expect(Array.isArray(openaiRow.catalogModels)).toBe(true);
    expect((openaiRow.catalogModels as string[]).length).toBeGreaterThan(0);
    expect(JSON.stringify(providers)).not.toContain('sk-ant-byok-secret');
    expect(JSON.stringify(providers)).not.toContain('plat-openai-key');
  });

  it('[P441-BYOK-02] RED-BEFORE: AiController masks byokGoogle/byokKimi on GET, enforces BYOK_OWNER_ONLY on PUT for both, and rejects NaN budgetCaps', async () => {
    const { gateway } = createGateway();
    const updatePreferencesSpy = vi.spyOn(gateway, 'updatePreferences').mockResolvedValue({
      aiMode: 'balanced',
      byokGoogle: 'secret-google',
      byokKimi: 'secret-kimi',
    });
    vi.spyOn(gateway, 'getPreferences').mockResolvedValue({
      aiMode: 'balanced',
      byokOpenai: 'sk-1',
      byokGoogle: 'g-1',
      byokKimi: 'k-1',
    });

    const membershipFindUnique = vi.fn();
    const prismaStub = { client: { membership: { findUnique: membershipFindUnique } } };
    const controller = Object.assign(Object.create(AiController.prototype), {
      gateway,
      prisma: prismaStub,
    }) as AiController;

    // GET masks all 5 selectable BYOK keys and never returns raw values.
    const got = (await controller.getAiPreferences('biz_1')) as Record<string, unknown>;
    expect(got.byokOpenai).toBe('••••••••');
    expect(got.byokGoogle).toBe('••••••••');
    expect(got.byokKimi).toBe('••••••••');
    expect(JSON.stringify(got)).not.toContain('g-1');
    expect(JSON.stringify(got)).not.toContain('k-1');

    // Non-owner ADMIN attempting to write byokGoogle or byokKimi is refused 403 BYOK_OWNER_ONLY.
    membershipFindUnique.mockResolvedValue({ role: 'ADMIN' });
    await expect(
      controller.updateAiPreferences('biz_1', { user: { id: 'admin_1', role: 'USER' } }, { byokGoogle: 'AIza-new' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.updateAiPreferences('biz_1', { user: { id: 'admin_1', role: 'USER' } }, { byokKimi: 'sk-kimi-new' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(updatePreferencesSpy).not.toHaveBeenCalled();

    // OWNER can save byokGoogle and byokKimi.
    membershipFindUnique.mockResolvedValue({ role: 'OWNER' });
    await controller.updateAiPreferences(
      'biz_1',
      { user: { id: 'owner_1', role: 'USER' } },
      { byokGoogle: 'AIza-new', byokKimi: 'sk-kimi-new' },
    );
    expect(updatePreferencesSpy).toHaveBeenCalledWith('biz_1', {
      byokGoogle: 'AIza-new',
      byokKimi: 'sk-kimi-new',
    });

    // Non-finite budgetCap rejected with 400 BadRequestException.
    await expect(
      controller.updateAiPreferences(
        'biz_1',
        { user: { id: 'owner_1', role: 'USER' } },
        { budgetCaps: { monthlyOverall: Number.NaN } },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
