/**
 * P443 (KEY-METERING, server half, D-342 Phase 2.4) — R2 RED-BEFORE proof suite.
 *
 * Covers every required and should-fix item from review #273#7363650830 and
 * owner ruling D-400 (#273#7364572658):
 *   - [P443-R2-01] Required #1: KeyCortexQueryPipelineService injects AiUsageService
 *                  and routes both processQuery() and streamQuery() through
 *                  trackAndComplete() / trackAndStream() (credit enforcement + usage log).
 *   - [P443-R2-02] Required #2 & #3 + D-400: No numeric per-plan spend caps;
 *                  unused monthlySpendCapUsd and overageAllowed fields removed from
 *                  AI_PLAN_ENTITLEMENTS; KEYFLOW fair-use cap stays display-only.
 *   - [P443-R2-03] Required #4: GET /ai/businesses/:businessId/ai/budget-status
 *                  enforces ModuleScopeGuard + RequireModuleScope('ai', 'read').
 *   - [P443-R2-04] Should-fix #1: KEYFLOW entitlement status agrees with allowed=true
 *                  (never reports 'limit_reached' when calls still succeed; reports
 *                  'warning' when fair-use soft threshold is exceeded).
 *   - [P443-R2-05] Should-fix #2: SubscriptionsService.getBillingDashboard and
 *                  AiUsageService.getUsageSummary report consistent total API cost
 *                  (including system spend) while keeping allowance/overage billable-only.
 *   - [P443-R2-06] Should-fix #3: REST-READ-SCOPE-CENSUS.md drops AiController.getBudgetStatus
 *                  and keeps its Summary open count synchronized with table rows.
 */
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA, SELF_DECLARED_DEPS_METADATA } from '@nestjs/common/constants';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AI_PLAN_ENTITLEMENTS, PLANS, getAiPlanEntitlement } from '../subscriptions/plans';
import { AiUsageService } from './ai-usage.service';
import { AiController } from './ai.controller';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { OutputTemplateService } from './output-template.service';
import { ModelGatewayService, type GatewayResponse, type StreamChunk } from './model-gateway.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { KeyCortexQueryPipelineService } from '../key-cortex/key-cortex-query-pipeline.service';

interface SelfDeclaredDep {
  index: number;
  param: unknown;
}

function resolveDepToken(param: unknown): unknown {
  if (
    param &&
    typeof param === 'object' &&
    'forwardRef' in param &&
    typeof (param as { forwardRef?: unknown }).forwardRef === 'function'
  ) {
    return (param as { forwardRef: () => unknown }).forwardRef();
  }
  return param;
}

function findAiUsageConstructorIndex(): number {
  const deps: SelfDeclaredDep[] =
    (Reflect.getMetadata(SELF_DECLARED_DEPS_METADATA, KeyCortexQueryPipelineService) as
      | SelfDeclaredDep[]
      | undefined) ?? [];
  const match = deps.find((d) => resolveDepToken(d.param) === AiUsageService);
  return match ? match.index : -1;
}

function buildPipelineWithUsage(aiUsage: AiUsageService) {
  const aiUsageIdx = findAiUsageConstructorIndex();
  expect(
    aiUsageIdx,
    'KeyCortexQueryPipelineService must declare @Inject(AiUsageService) in its constructor',
  ).toBeGreaterThanOrEqual(0);

  const mockGateway = {
    complete: vi.fn(),
    streamComplete: vi.fn(),
  };

  const mockPrisma = {
    client: {
      cortexSession: { create: vi.fn(), update: vi.fn() },
      cortexMessage: { createMany: vi.fn() },
      user: { findUnique: vi.fn().mockResolvedValue({ role: 'USER' }) },
      membership: {
        findUnique: vi.fn().mockResolvedValue({ role: 'OWNER', permissionScopes: null }),
      },
      business: { findFirst: vi.fn().mockResolvedValue({ id: 'biz-1' }) },
      cognitionMemory: { findMany: vi.fn().mockResolvedValue([]) },
    },
  };

  const mockRedis = { get: vi.fn(), setex: vi.fn() };
  const mockPersonality = {
    getPersonalityConfig: vi.fn().mockReturnValue({ persona: 'jarvis', temperature: 0.7 }),
    buildSystemPrompt: vi.fn().mockReturnValue('You are KEY.'),
    buildValueBlock: vi.fn().mockResolvedValue(''),
    classifyPersona: vi.fn().mockResolvedValue(undefined),
    selectTone: vi.fn().mockResolvedValue({ tone: '', temperatureAdjustment: 0 }),
  };
  const mockContext = {
    buildContextSnapshot: vi.fn().mockResolvedValue({
      businessId: 'biz-1',
      genomeStage: 'startup',
      executiveReadiness: 50,
    }),
    formatContextForPrompt: vi.fn().mockReturnValue('Context summary'),
  };
  const mockActions = {
    buildToolDefinitions: vi.fn().mockResolvedValue([]),
    executeActions: vi.fn().mockResolvedValue([]),
  };
  const mockSession = {
    getOrCreateSession: vi.fn().mockResolvedValue({
      id: 'session_p443',
      businessId: 'biz-1',
      userId: 'user-1',
      status: 'active',
      persona: 'jarvis',
      voice: 'echo',
      mood: 'focused',
      preferredProvider: 'openai',
      messages: [],
      detectedRole: null,
      detectedFunction: null,
    }),
    generateId: vi.fn().mockReturnValue('msg_p443'),
    saveMessage: vi.fn().mockResolvedValue(undefined),
    updateSessionCognitionMetadata: vi.fn().mockResolvedValue(undefined),
    updateRunningSummary: vi.fn().mockResolvedValue(undefined),
  };
  const mockPromptContext = {
    buildMemoryContext: vi.fn().mockResolvedValue({}),
    buildMessages: vi.fn().mockReturnValue([{ role: 'user', content: 'Hello KEY' }]),
  };
  const mockToolLoop = { handleToolCalls: vi.fn().mockResolvedValue(null) };
  const mockActionDetection = { detectActions: vi.fn().mockReturnValue([]) };
  const mockSuggestion = { generateSuggestions: vi.fn().mockResolvedValue([]) };
  const mockGenomeContext = {
    getGenomeEnrichedContext: vi.fn().mockResolvedValue({
      recommendations: [],
      signals: [],
      dnaScores: {},
      genomeStage: 'startup',
    }),
    getRankedRecommendations: vi.fn().mockResolvedValue([]),
    shouldSuggestProactiveAction: vi.fn().mockResolvedValue(false),
    getProactiveSuggestions: vi.fn().mockResolvedValue([]),
  };
  const mockSystemPrompt = {
    buildV3SystemPrompt: vi.fn().mockReturnValue('V3 prompt'),
    buildV2SystemPrompt: vi.fn().mockReturnValue('V2 prompt'),
    enrichSnapshotFromGenome: vi.fn(),
    enrichSnapshotFromV2: vi.fn(),
  };
  const mockStructuredOutput = {
    classifyTaskCategory: vi.fn().mockReturnValue('general'),
    buildStructuredOutputInstructions: vi.fn().mockReturnValue(''),
    parseStructuredResponse: vi.fn().mockReturnValue({
      role: 'assistant',
      recommendation: 'Metered answer',
      confidence: 85,
    }),
  };
  const mockMood = { detectMood: vi.fn().mockReturnValue('casual') };

  const args: unknown[] = new Array<unknown>(aiUsageIdx + 1).fill(undefined);
  args[0] = mockGateway;
  args[1] = mockPrisma;
  args[2] = mockRedis;
  args[3] = mockPersonality;
  args[4] = mockContext;
  args[5] = mockActions;
  args[6] = mockSession;
  args[7] = mockPromptContext;
  args[8] = mockToolLoop;
  args[9] = mockActionDetection;
  args[10] = mockSuggestion;
  args[11] = mockGenomeContext;
  args[12] = mockSystemPrompt;
  args[13] = mockStructuredOutput;
  args[14] = mockMood;
  args[aiUsageIdx] = aiUsage;

  const Ctor = KeyCortexQueryPipelineService as unknown as new (
    ...ctorArgs: unknown[]
  ) => KeyCortexQueryPipelineService;
  return { pipeline: new Ctor(...args), mockGateway };
}

describe('P443 R2 review fixes + D-400 (KEY-METERING, server half)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('[P443-R2-01] KeyCortexQueryPipelineService meters both processQuery and streamQuery through AiUsageService (enforces credits & logs usage)', async () => {
    const gatewayResponse: GatewayResponse = {
      content: 'Metered answer',
      provider: 'openai',
      model: 'gpt-4o',
      usage: {
        promptTokens: 20,
        completionTokens: 10,
        totalTokens: 30,
        estimatedCost: 0.001,
      },
      latencyMs: 12,
      fallbackUsed: false,
    };

    const trackAndComplete = vi.fn().mockResolvedValue(gatewayResponse);
    const trackAndStream = vi.fn(async function* (): AsyncGenerator<StreamChunk> {
      yield {
        type: 'content_delta',
        content: 'Streamed metered answer',
        provider: 'openai',
        model: 'gpt-4o',
      };
      yield {
        type: 'usage',
        provider: 'openai',
        model: 'gpt-4o',
        usage: gatewayResponse.usage,
      };
      yield { type: 'done' };
    });

    const aiUsageStub = {
      trackAndComplete,
      trackAndStream,
    } as unknown as AiUsageService;

    const { pipeline, mockGateway } = buildPipelineWithUsage(aiUsageStub);

    const query = {
      businessId: 'biz-1',
      userId: 'user-1',
      text: 'Summarize my open invoices',
      sessionId: 'session_p443',
    };

    const res = await pipeline.processQuery(query, {
      integrationV2Enabled: false,
      genomeV3Enabled: false,
    });
    expect(res.message.content).toBeTruthy();
    expect(trackAndComplete).toHaveBeenCalledTimes(1);
    expect(trackAndComplete).toHaveBeenCalledWith(
      'biz-1',
      'user-1',
      'chat',
      expect.objectContaining({ taskCategory: 'general' }),
    );
    expect(mockGateway.complete).not.toHaveBeenCalled();

    // Exhausted credits on processQuery refuse via ForbiddenException before calling gateway.
    trackAndComplete.mockRejectedValueOnce(new ForbiddenException('AI credit limit reached.'));
    await expect(
      pipeline.processQuery(query, {
        integrationV2Enabled: false,
        genomeV3Enabled: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(mockGateway.complete).not.toHaveBeenCalled();

    // streamQuery also routes through aiUsage.trackAndStream rather than bypassing to modelGateway.streamComplete.
    const events: unknown[] = [];
    for await (const ev of pipeline.streamQuery(query, {
      integrationV2Enabled: false,
      genomeV3Enabled: false,
    })) {
      events.push(ev);
    }
    expect(events.length).toBeGreaterThan(0);
    expect(trackAndStream).toHaveBeenCalledTimes(1);
    expect(trackAndStream).toHaveBeenCalledWith(
      'biz-1',
      'user-1',
      'chat',
      expect.objectContaining({ taskCategory: 'general' }),
    );
    expect(mockGateway.streamComplete).not.toHaveBeenCalled();
  });

  it('[P443-R2-02] D-400: AI_PLAN_ENTITLEMENTS ships zero numeric per-plan spend caps, removes unused monthlySpendCapUsd/overageAllowed, and keeps KEYFLOW fairUseSoftCap display-only', () => {
    for (const plan of ['FREE', 'FLOW', 'KEYFLOW'] as const) {
      const entry = AI_PLAN_ENTITLEMENTS[plan] as unknown as Record<string, unknown>;
      expect('monthlySpendCapUsd' in entry, `${plan} must not ship unused numeric monthlySpendCapUsd (D-400)`).toBe(false);
      expect('overageAllowed' in entry, `${plan} must not ship unused overageAllowed`).toBe(false);
      expect(entry.monthlyCredits).toBe(PLANS[plan].limits.aiCreditsPerMonth);
    }

    const keyflow = getAiPlanEntitlement('KEYFLOW');
    expect(keyflow.isFairUse).toBe(true);
    expect(keyflow.fairUseSoftCap).toBe(5000);
  });

  it('[P443-R2-03] GET /ai/businesses/:businessId/ai/budget-status enforces ModuleScopeGuard and RequireModuleScope(ai, read)', () => {
    const fn = AiController.prototype.getBudgetStatus;
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);

    expect(guards, 'getBudgetStatus must run ModuleScopeGuard').toContain(ModuleScopeGuard);
    expect(scope, 'getBudgetStatus must require ai:read').toEqual({
      module: 'ai',
      minLevel: 'read',
    });
  });

  it('[P443-R2-04] KEYFLOW fair-use entitlement status agrees with allowed=true (reports warning, never limit_reached, while hard plans report limit_reached)', async () => {
    const aggregate = vi.fn().mockResolvedValue({ _sum: { creditsUsed: 5500, estimatedCost: 12.5 } });
    const prismaStub = {
      client: {
        aiUsageLog: {
          aggregate,
          groupBy: vi.fn().mockResolvedValue([]),
        },
      },
    } as unknown as PrismaService;

    const subscriptionsStub = {
      getActiveSubscription: vi.fn().mockResolvedValue({
        plan: 'KEYFLOW',
        status: 'ACTIVE',
        limits: { aiCreditsPerMonth: -1 },
        subscription: { currency: 'TTD', priceMonthly: 299 },
      }),
    } as unknown as SubscriptionsService;

    const svc = new AiUsageService(
      prismaStub,
      subscriptionsStub,
      { resolveTemplate: vi.fn() } as unknown as OutputTemplateService,
      { getBudgetStatus: vi.fn().mockRejectedValue(new Error('none')) } as unknown as ModelGatewayService,
    );

    try {
      const creditCheck = await svc.checkCredits('biz-kf', 2);
      expect(creditCheck.allowed).toBe(true);
      expect(creditCheck.fairUseExceeded).toBe(true);

      const summary = await svc.getUsageSummary('biz-kf');
      expect(summary.entitlement.status).toBe('warning');
      expect(summary.entitlement.status).not.toBe('limit_reached');

      // Negative control: FREE plan at hard limit still reports allowed=false and status='limit_reached'
      vi.mocked(subscriptionsStub.getActiveSubscription).mockResolvedValueOnce({
        plan: 'FREE',
        status: 'ACTIVE',
        limits: { aiCreditsPerMonth: 50 },
        subscription: null,
      } as Awaited<ReturnType<SubscriptionsService['getActiveSubscription']>>);
      vi.mocked(subscriptionsStub.getActiveSubscription).mockResolvedValueOnce({
        plan: 'FREE',
        status: 'ACTIVE',
        limits: { aiCreditsPerMonth: 50 },
        subscription: null,
      } as Awaited<ReturnType<SubscriptionsService['getActiveSubscription']>>);
      aggregate.mockResolvedValue({ _sum: { creditsUsed: 50, estimatedCost: 0.25 } });

      const freeCheck = await svc.checkCredits('biz-free', 1);
      expect(freeCheck.allowed).toBe(false);
      const freeSummary = await svc.getUsageSummary('biz-free');
      expect(freeSummary.entitlement.status).toBe('limit_reached');
    } finally {
      svc.onModuleDestroy();
    }
  });

  it('[P443-R2-05] SubscriptionsService.getBillingDashboard and AiUsageService.getUsageSummary report consistent total API cost including system spend', async () => {
    const aiAggregate = vi
      .fn()
      .mockImplementation(async (args: { where?: { billable?: boolean } }) => {
        if (args?.where?.billable === true) {
          return { _sum: { creditsUsed: 25, estimatedCost: 0.1 } };
        }
        return { _sum: { creditsUsed: 205, estimatedCost: 0.42 } };
      });

    const db = {
      $queryRaw: vi.fn().mockResolvedValue([{ count: 1 }]),
      contact: { count: vi.fn().mockResolvedValue(2) },
      invoice: { count: vi.fn().mockResolvedValue(1) },
      booking: { count: vi.fn().mockResolvedValue(0) },
      membership: { count: vi.fn().mockResolvedValue(1) },
      staffMember: { count: vi.fn().mockResolvedValue(1) },
      product: { count: vi.fn().mockResolvedValue(1) },
      automation: { count: vi.fn().mockResolvedValue(0) },
      socialPost: { count: vi.fn().mockResolvedValue(0) },
      emailCampaign: { count: vi.fn().mockResolvedValue(0) },
      leadForm: { count: vi.fn().mockResolvedValue(0) },
      expense: { count: vi.fn().mockResolvedValue(0) },
      webhook: { count: vi.fn().mockResolvedValue(0) },
      marketplaceListing: { count: vi.fn().mockResolvedValue(0) },
      warehouse: { count: vi.fn().mockResolvedValue(0) },
      aiUsageLog: {
        count: vi.fn().mockResolvedValue(0),
        aggregate: aiAggregate,
        groupBy: vi.fn().mockResolvedValue([]),
      },
      subscription: { findFirst: vi.fn().mockResolvedValue(null) },
      business: { findUnique: vi.fn().mockResolvedValue({ id: 'biz-1', currency: 'TTD', metaData: {} }) },
      subscriptionPayment: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const subsSvc = new SubscriptionsService({ client: db } as unknown as PrismaService);
    const activeSub = {
      plan: 'FREE',
      status: 'ACTIVE',
      limits: PLANS.FREE.limits,
      subscription: null,
      trial: { isTrial: false, daysRemaining: 0, expiresAt: null },
    } as Awaited<ReturnType<SubscriptionsService['getActiveSubscription']>>;
    vi.spyOn(subsSvc, 'getActiveSubscription').mockResolvedValue(activeSub);

    const usageSvc = new AiUsageService(
      { client: { aiUsageLog: db.aiUsageLog } } as unknown as PrismaService,
      subsSvc,
      { resolveTemplate: vi.fn() } as unknown as OutputTemplateService,
      { getBudgetStatus: vi.fn().mockRejectedValue(new Error('none')) } as unknown as ModelGatewayService,
    );

    try {
      const [dashboard, summary] = await Promise.all([
        subsSvc.getBillingDashboard('biz-1'),
        usageSvc.getUsageSummary('biz-1'),
      ]);

      // Both count only billable credits toward allowance/overage (25, not 205).
      expect(dashboard.aiUsage.creditsUsed).toBe(25);
      expect(summary.creditsUsed).toBe(25);
      // Both report total API cost including system spend (0.42), not 0.1.
      expect(dashboard.aiUsage.estimatedApiCost).toBe(0.42);
      expect(summary.totalEstimatedCost).toBe(0.42);
    } finally {
      usageSvc.onModuleDestroy();
    }
  });

  it('[P443-R2-06] REST-READ-SCOPE-CENSUS.md drops AiController.getBudgetStatus and keeps Summary open count synchronized with table rows', () => {
    const censusPath = resolve(__dirname, '../../../../../docs/reconstruction/REST-READ-SCOPE-CENSUS.md');
    const content = readFileSync(censusPath, 'utf8');

    expect(content).not.toContain('`AiController.getBudgetStatus`');

    const openTableRows = content
      .split('\n')
      .filter((line) => /^\|\s*`[^`]+`\s*\|\s*(GET|SSE)\s*\|\s*`[^`]+`\s*\|\s*open\s*\|/.test(line));
    const summaryMatch = content.match(/\|\s*open\s*\|\s*(\d+)\s*\|/);
    expect(summaryMatch, 'Summary table must include an open disposition count').not.toBeNull();
    expect(Number(summaryMatch![1])).toBe(openTableRows.length);
  });
});
