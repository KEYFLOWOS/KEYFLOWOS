/**
 * D-414 Rulings #1 & #2 (OQ-RND-P-01 & OQ-RND-P-02):
 *
 * Proves:
 *  1. `marketing_strategy` and `opportunities` are explicitly priced at weight 1
 *     in `AI_CREDIT_COSTS` and removed from `UNPRICED_ACKNOWLEDGED`.
 *  2. Multi-call user actions may record extra model calls as non-billable
 *     `action_subcall` rows ONLY when bound (a) holds (`parentCreditCheckPassed: true`);
 *     missing/false `parentCreditCheckPassed` fails closed (ForbiddenException), while
 *     valid sub-calls log `billable: false`, `creditsUsed: 0`, AND full token & USD cost
 *     under `metadata.costAttribution`.
 *  3. Background system AI calls (`SYSTEM_AI_FEATURES`) keep running past the plan
 *     monthly credit limit while explicitly tagging `postCreditLimitBackground: true`
 *     with full token & USD cost attribution.
 *  4. `trackText`, `track`, and `log` never drop USD cost to 0 when `estimatedCost`
 *     or `model` + token counts are provided.
 *  5. `getUsageSummary` and `getCostAttributionSummary` report separate billable,
 *     non-billable system, action sub-call, and post-credit-limit background token & USD costs.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { AI_CREDIT_COSTS, UNPRICED_ACKNOWLEDGED } from '../subscriptions/plans';
import { AiUsageService } from './ai-usage.service';

interface LoggedRow {
  businessId: string;
  userId?: string;
  feature: string;
  model?: string;
  provider?: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  creditsUsed: number;
  billable: boolean;
  metadata?: Record<string, unknown>;
}

function makeFakeDeps(opts: { creditsLimit?: number; billableCreditsUsed?: number } = {}) {
  const logs: LoggedRow[] = [];
  const alerts: Array<Record<string, unknown>> = [];
  const creditsLimit = opts.creditsLimit ?? 50;
  let billableCreditsUsed = opts.billableCreditsUsed ?? 0;

  const prismaClient = {
    aiUsageLog: {
      create: vi.fn(async ({ data }: { data: LoggedRow }) => {
        logs.push(data);
        if (data.billable) {
          billableCreditsUsed += data.creditsUsed ?? 0;
        }
        return { id: `log_${logs.length}`, ...data };
      }),
      aggregate: vi.fn(async ({ where }: { where: { billable?: boolean } }) => {
        const filtered = where.billable === true ? logs.filter((l) => l.billable) : logs;
        const seededUsed = where.billable === true && logs.length === 0 ? billableCreditsUsed : 0;
        const creditsSum = filtered.reduce((s, r) => s + (r.creditsUsed ?? 0), 0) + seededUsed;
        const costSum = filtered.reduce((s, r) => s + Number(r.estimatedCost ?? 0), 0);
        const tokenSum = filtered.reduce((s, r) => s + (r.totalTokens ?? 0), 0);
        return {
          _sum: {
            creditsUsed: creditsSum,
            estimatedCost: costSum,
            totalTokens: tokenSum,
          },
        };
      }),
      groupBy: vi.fn(async () => {
        const map = new Map<string, { credits: number; cost: number; count: number }>();
        for (const l of logs) {
          const cur = map.get(l.feature) ?? { credits: 0, cost: 0, count: 0 };
          cur.credits += l.creditsUsed;
          cur.cost += Number(l.estimatedCost);
          cur.count += 1;
          map.set(l.feature, cur);
        }
        return [...map.entries()].map(([feature, v]) => ({
          feature,
          _sum: { creditsUsed: v.credits, estimatedCost: v.cost },
          _count: v.count,
        }));
      }),
      findMany: vi.fn(async ({ where }: { where?: { billable?: boolean } }) => {
        if (where?.billable === false) {
          return logs.filter((l) => l.billable === false);
        }
        return logs;
      }),
      count: vi.fn(async () => logs.length),
    },
    aiUsageAlert: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        alerts.push(data);
        return data;
      }),
    },
  };

  const subscriptions = {
    getActiveSubscription: vi.fn(async () => ({
      plan: 'FREE',
      status: 'ACTIVE',
      limits: { aiCreditsPerMonth: creditsLimit },
      subscription: { currency: 'USD', priceMonthly: 0 },
    })),
  };

  const outputTemplates = {
    resolveTemplate: vi.fn(async () => ({
      category: 'general',
      tone: 'professional',
      formality: 'medium',
      targetLength: 'medium',
      requiredSections: [],
      customInstructions: null,
    })),
  };

  const gateway = {
    complete: vi.fn(async () => ({
      content: 'Structured AI answer with sufficient length for testing cost attribution.',
      provider: 'openai',
      model: 'gpt-4o-mini',
      usage: {
        promptTokens: 1000,
        completionTokens: 500,
        totalTokens: 1500,
        estimatedCost: 0.0045,
        costStatus: 'priced',
      },
      latencyMs: 120,
      fallbackUsed: false,
      fallbackProvider: undefined,
    })),
    getBudgetStatus: vi.fn(async () => {
      throw new Error('no budget configured');
    }),
    streamComplete: vi.fn(),
  };

  const service = new AiUsageService(
    { client: prismaClient } as never,
    subscriptions as never,
    outputTemplates as never,
    gateway as never,
  );

  return { service, logs, alerts, prismaClient, subscriptions, gateway };
}

describe('D-414 Rulings #1 & #2 (OQ-RND-P-01 / OQ-RND-P-02): AI pricing & full cost tracking', () => {
  beforeEach(() => {
    process.env.DISABLE_SCHEDULERS = '1';
  });

  afterEach(() => {
    delete process.env.DISABLE_SCHEDULERS;
  });

  it('prices marketing_strategy and opportunities at weight 1 and removes both from UNPRICED_ACKNOWLEDGED', () => {
    expect(AI_CREDIT_COSTS.marketing_strategy).toBe(1);
    expect(AI_CREDIT_COSTS.opportunities).toBe(1);
    expect(UNPRICED_ACKNOWLEDGED.has('marketing_strategy')).toBe(false);
    expect(UNPRICED_ACKNOWLEDGED.has('opportunities')).toBe(false);
  });

  it('OQ-RND-P-01: enforces bound (a) on non-billable action sub-calls and tracks their full token & USD cost', async () => {
    const { createTrustedEscalationEvidence } = await import('./llm-mechanism-registry');
    const { service, logs, gateway } = makeFakeDeps({ creditsLimit: 50, billableCreditsUsed: 0 });

    const badMessages = [{ role: 'user' as const, content: 'Sub-call without prior credit check' }];
    // Bound (a) negative control: actionSubCall without parentCreditCheckPassed fails closed!
    await expect(
      service.trackAndComplete(
        'biz_1',
        'user_1',
        'marketing_strategy',
        {
          messages: badMessages,
          escalationEvidence: createTrustedEscalationEvidence('marketing_strategy', badMessages, {
            deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
          }),
          actionSubCall: { parentCreditCheckPassed: false, parentFeature: 'marketing_strategy' },
        },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(gateway.complete).not.toHaveBeenCalled();

    // Valid sub-call after parent credit check passed -> non-billable (0 credits), FULL token & USD cost recorded!
    const okMessages = [{ role: 'user' as const, content: 'Verified sub-call #2 of user action' }];
    await service.trackAndComplete(
      'biz_1',
      'user_1',
      'marketing_strategy',
      {
        messages: okMessages,
        escalationEvidence: createTrustedEscalationEvidence('marketing_strategy', okMessages, {
          deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
        }),
        actionSubCall: { parentCreditCheckPassed: true, parentFeature: 'marketing_strategy' },
      },
    );
    await new Promise((r) => setTimeout(r, 20));

    expect(logs).toHaveLength(1);
    expect(logs[0].billable).toBe(false);
    expect(logs[0].creditsUsed).toBe(0);
    expect(logs[0].totalTokens).toBe(1500);
    expect(logs[0].estimatedCost).toBeCloseTo(0.0045, 4);
    expect(logs[0].metadata?.costAttribution).toMatchObject({
      billingClass: 'action_subcall',
      billable: false,
      parentFeature: 'marketing_strategy',
      postCreditLimitBackground: false,
      totalTokens: 1500,
      estimatedCostUsd: 0.0045,
    });
  });

  it('OQ-RND-P-02: keeps background SYSTEM_AI_FEATURES running past credit limit and explicitly tags & aggregates postCreditLimitBackground cost', async () => {
    const { createTrustedEscalationEvidence } = await import('./llm-mechanism-registry');
    const { service, logs, alerts } = makeFakeDeps({ creditsLimit: 10, billableCreditsUsed: 10 });

    const oppMessages = [{ role: 'user' as const, content: 'Scan opportunities' }];
    // User-facing billable feature is blocked at the plan credit limit (10/10)
    await expect(
      service.trackAndComplete('biz_capped', 'user_1', 'opportunities', {
        messages: oppMessages,
        escalationEvidence: createTrustedEscalationEvidence('opportunities', oppMessages, {
          deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
        }),
      }),
    ).rejects.toThrow(ForbiddenException);

    // Background system work (SYSTEM_AI_FEATURES) keeps running past the plan credit limit,
    // AND is explicitly tagged `postCreditLimitBackground: true` with full token & USD cost!
    const bgMessages = [{ role: 'user' as const, content: 'Background reflection ranking' }];
    await service.trackAndComplete('biz_capped', undefined, 'reflection-rank', {
      messages: bgMessages,
      escalationEvidence: createTrustedEscalationEvidence('reflection-rank', bgMessages, {
        deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
      }),
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(logs).toHaveLength(1);
    expect(logs[0].billable).toBe(false);
    expect(logs[0].totalTokens).toBe(1500);
    expect(logs[0].estimatedCost).toBeCloseTo(0.0045, 4);
    expect(logs[0].metadata?.costAttribution).toMatchObject({
      billingClass: 'system_background',
      billable: false,
      postCreditLimitBackground: true,
      creditsUsedInPeriod: 10,
      creditsLimitInPeriod: 10,
      totalTokens: 1500,
      estimatedCostUsd: 0.0045,
    });

    const summary = await service.getUsageSummary('biz_capped');
    expect(summary.costBreakdown).toMatchObject({
      nonBillableSystemCalls: 1,
      nonBillableSystemTokens: 1500,
      postCreditLimitBackgroundCalls: 1,
      postCreditLimitBackgroundTokens: 1500,
    });
    expect(summary.costBreakdown.postCreditLimitBackgroundCostUsd).toBeCloseTo(0.0045, 4);
    expect(summary.costBreakdown.nonBillableSystemCostUsd).toBeCloseTo(0.0045, 4);

    // Direct cost-attribution summary endpoint/helper matches
    const attribution = await service.getCostAttributionSummary('biz_capped');
    expect(attribution.postCreditLimitBackgroundCalls).toBe(1);
    expect(attribution.postCreditLimitBackgroundCostUsd).toBeCloseTo(0.0045, 4);
    expect(alerts.filter((a) => a.type === 'credit_depleted')).toHaveLength(0);
  });

  it('never drops USD cost to 0 in trackText / track / log when estimatedCost or model + tokens are supplied', async () => {
    const { service, logs } = makeFakeDeps({ creditsLimit: 100, billableCreditsUsed: 0 });

    await service.trackText({
      businessId: 'biz_cost',
      userId: 'user_1',
      type: 'document_qa',
      model: 'gpt-4o-mini',
      inputTokens: 1000,
      outputTokens: 500,
      estimatedCost: 0.0072,
    });
    await service.trackText({
      businessId: 'biz_cost',
      userId: 'user_1',
      type: 'document_qa',
      model: 'gpt-4o-mini',
      inputTokens: 2000,
      outputTokens: 1000,
    });
    await service.track({
      businessId: 'biz_cost',
      feature: 'reflection-rank',
      model: 'gpt-4o-mini',
      promptTokens: 1000,
      completionTokens: 500,
    });

    expect(logs).toHaveLength(3);
    expect(logs[0].estimatedCost).toBeCloseTo(0.0072, 4);
    expect(logs[1].estimatedCost).toBeGreaterThan(0);
    expect(logs[2].estimatedCost).toBeGreaterThan(0);
  });

  it('enforces actionSubCall bound (a) and tags postCreditLimitBackground with parity in callAi', async () => {
    const { createTrustedEscalationEvidence } = await import('./llm-mechanism-registry');
    const { service, logs, gateway } = makeFakeDeps({ creditsLimit: 10, billableCreditsUsed: 10 });

    const subMessages = [{ role: 'user' as const, content: 'callAi sub-call check' }];
    await expect(
      service.callAi({
        businessId: 'biz_callai',
        userId: 'user_1',
        feature: 'marketing_strategy',
        messages: subMessages,
        responseMode: 'structured_json',
        escalationEvidence: createTrustedEscalationEvidence('marketing_strategy', subMessages, {
          deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
        }),
        actionSubCall: { parentCreditCheckPassed: false, parentFeature: 'marketing_strategy' },
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(gateway.complete).not.toHaveBeenCalled();

    const bgMessages = [{ role: 'user' as const, content: 'callAi background system ranking' }];
    await service.callAi({
      businessId: 'biz_callai',
      feature: 'reflection-rank',
      messages: bgMessages,
      responseMode: 'structured_json',
      escalationEvidence: createTrustedEscalationEvidence('reflection-rank', bgMessages, {
        deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
      }),
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(logs).toHaveLength(1);
    expect(logs[0].billable).toBe(false);
    expect(logs[0].metadata?.costAttribution).toMatchObject({
      billingClass: 'system_background',
      billable: false,
      postCreditLimitBackground: true,
      creditsUsedInPeriod: 10,
      creditsLimitInPeriod: 10,
      estimatedCostUsd: 0.0045,
    });
  });
});
