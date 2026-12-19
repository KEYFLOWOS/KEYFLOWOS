import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { SubscriptionsService } from '../../subscriptions/subscriptions.service';
import { AI_CREDIT_COSTS, AI_OVERAGE_RATE_TTD, AI_OVERAGE_RATE_USD, isBillableAiFeature } from '../../subscriptions/plans';
import type { BudgetStatus, AiProvider } from '../model-gateway.service';
import type { UsageSummary } from './ai-usage.types';

export interface AiUsageBillingTrackingHost {
  readonly logger: Logger;
  readonly prisma: PrismaService;
  readonly subscriptionsService: SubscriptionsService;
  getGatewayBudgetStatus(businessId: string): Promise<BudgetStatus>;
}

export class AiUsageBillingTrackingDelegate {
  constructor(private readonly host: AiUsageBillingTrackingHost) {}

  /**
   * L4-P1 (F229/F230): Resolve the active billing entitlement window from the
   * tenant's subscription period when present, falling back to the current
   * calendar month for free / period-less accounts.
   */
  resolveEntitlementPeriod(sub: {
    subscription?: { currentPeriodStart?: Date | string | null; currentPeriodEnd?: Date | string | null } | null;
  }): { periodStart: Date; periodEnd: Date } {
    const rawStart = sub.subscription?.currentPeriodStart;
    if (rawStart) {
      const start = rawStart instanceof Date ? new Date(rawStart.getTime()) : new Date(rawStart);
      if (!Number.isNaN(start.getTime())) {
        const rawEnd = sub.subscription?.currentPeriodEnd;
        const parsedEnd = rawEnd
          ? rawEnd instanceof Date
            ? new Date(rawEnd.getTime())
            : new Date(rawEnd)
          : null;
        const end =
          parsedEnd && !Number.isNaN(parsedEnd.getTime())
            ? parsedEnd
            : new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59);
        return { periodStart: start, periodEnd: end };
      }
    }
    const now = new Date();
    const periodStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return { periodStart, periodEnd };
  }

  async checkCredits(businessId: string, creditsNeeded = 1): Promise<{
    allowed: boolean;
    used: number;
    limit: number;
    remaining: number;
    isUnlimited: boolean;
  }> {
    const sub = await this.host.subscriptionsService.getActiveSubscription(businessId);
    const limit = sub.limits.aiCreditsPerMonth;

    if (limit === -1) {
      return { allowed: true, used: 0, limit: -1, remaining: -1, isUnlimited: true };
    }

    const { periodStart } = this.resolveEntitlementPeriod(sub);

    const usedAgg = await this.host.prisma.client.aiUsageLog.aggregate({
      where: {
        businessId,
        createdAt: { gte: periodStart },
        // Only what the customer actually asked for. Work the product does on
        // its own behalf — indexing, genome extraction, background scans — is
        // recorded for cost visibility and does not spend their allowance.
        //
        // Measured before this existed: 184 of 243 credits in a month were
        // `semantic_embedding`, so KEYFLOW's own indexing exhausted the plan
        // and locked the owner out of the features they were paying for.
        billable: true,
      },
      _sum: { creditsUsed: true },
    });

    const used = usedAgg._sum.creditsUsed ?? 0;
    const remaining = Math.max(0, limit - used);

    return {
      allowed: remaining >= creditsNeeded,
      used,
      limit,
      remaining,
      isUnlimited: false,
    };
  }

  async getUsageSummary(businessId: string): Promise<UsageSummary> {
    const sub = await this.host.subscriptionsService.getActiveSubscription(businessId);
    const limit = sub.limits.aiCreditsPerMonth;
    const isUnlimited = limit === -1;

    const { periodStart, periodEnd } = this.resolveEntitlementPeriod(sub);

    const [usageAgg, byFeatureRaw, totalCostAgg] = await Promise.all([
      this.host.prisma.client.aiUsageLog.aggregate({
        // L4-P1 (F229): Customer credit allowance and overage MUST only count
        // billable customer features, matching checkCredits() — never internal
        // SYSTEM_AI_FEATURES like semantic_embedding.
        where: { businessId, createdAt: { gte: periodStart }, billable: true },
        _sum: { creditsUsed: true, estimatedCost: true },
      }),
      this.host.prisma.client.aiUsageLog.groupBy({
        by: ['feature'],
        where: { businessId, createdAt: { gte: periodStart } },
        _sum: { creditsUsed: true, estimatedCost: true },
        _count: true,
      }),
      this.host.prisma.client.aiUsageLog.aggregate({
        where: { businessId, createdAt: { gte: periodStart } },
        _sum: { estimatedCost: true },
      }),
    ]);

    const creditsUsed = usageAgg._sum.creditsUsed ?? 0;
    const totalEstimatedCost = Number(totalCostAgg._sum.estimatedCost ?? 0);

    const overageCredits = isUnlimited ? 0 : Math.max(0, creditsUsed - limit);
    const currency = sub.subscription?.currency || 'TTD';
    const overageRate = currency === 'USD' ? AI_OVERAGE_RATE_USD : AI_OVERAGE_RATE_TTD;
    const overageCost = overageCredits * overageRate;

    const byFeature = byFeatureRaw.map((f) => ({
      feature: f.feature,
      credits: f._sum.creditsUsed ?? 0,
      calls: f._count,
      cost: Math.round(Number(f._sum.estimatedCost ?? 0) * 100) / 100,
    }));

    let budget: BudgetStatus | undefined;
    try {
      budget = await this.host.getGatewayBudgetStatus(businessId);
    } catch (err: any) {
        this.host.logger.warn(`Silent catch: ${err instanceof Error ? err.message : err}`);
      }

    return {
      currentPlan: sub.plan,
      creditsUsed,
      creditsLimit: limit,
      creditsRemaining: isUnlimited ? -1 : Math.max(0, limit - creditsUsed),
      isUnlimited,
      overageCredits,
      overageCost: Math.round(overageCost * 100) / 100,
      overageCurrency: currency,
      totalEstimatedCost: Math.round(totalEstimatedCost * 10000) / 10000,
      periodStart,
      periodEnd,
      byFeature,
      budget,
    };
  }

  async getUsageHistory(businessId: string, limit = 50, offset = 0) {
    const [logs, total] = await Promise.all([
      this.host.prisma.client.aiUsageLog.findMany({
        where: { businessId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        skip: offset,
        select: {
          id: true,
          feature: true,
          model: true,
          provider: true,
          promptTokens: true,
          completionTokens: true,
          totalTokens: true,
          estimatedCost: true,
          creditsUsed: true,
          latencyMs: true,
          fallbackUsed: true,
          fallbackProvider: true,
          taskCategory: true,
          createdAt: true,
        },
      }),
      this.host.prisma.client.aiUsageLog.count({ where: { businessId } }),
    ]);

    return { logs: logs.map((l) => ({ ...l, estimatedCost: Number(l.estimatedCost) })), total, limit, offset };
  }

  async getProviderStats(businessId: string) {
    const now = new Date();
    const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [byProvider, fallbackStats, avgLatency] = await Promise.all([
      this.host.prisma.client.aiUsageLog.groupBy({
        by: ['provider'],
        where: { businessId, createdAt: { gte: periodStart } },
        _sum: { creditsUsed: true, estimatedCost: true, totalTokens: true },
        _count: true,
        _avg: { latencyMs: true },
      }),
      this.host.prisma.client.aiUsageLog.count({
        where: { businessId, createdAt: { gte: periodStart }, fallbackUsed: true },
      }),
      this.host.prisma.client.aiUsageLog.aggregate({
        where: { businessId, createdAt: { gte: periodStart } },
        _avg: { latencyMs: true },
      }),
    ]);

    let budgetStatus: BudgetStatus | undefined;
    try {
      budgetStatus = await this.host.getGatewayBudgetStatus(businessId);
    } catch (err: any) {
        this.host.logger.warn(`Silent catch: ${err instanceof Error ? err.message : err}`);
      }

    const providerBudgetMap = new Map(
      budgetStatus?.byProvider?.map(b => [b.provider, b]) || [],
    );

    return {
      byProvider: byProvider.map(p => ({
        provider: p.provider,
        calls: p._count,
        credits: p._sum.creditsUsed ?? 0,
        cost: Math.round(Number(p._sum.estimatedCost ?? 0) * 100) / 100,
        tokens: p._sum.totalTokens ?? 0,
        avgLatencyMs: Math.round(p._avg.latencyMs ?? 0),
        budget: providerBudgetMap.get(p.provider as AiProvider) || null,
      })),
      fallbackCount: fallbackStats,
      avgLatencyMs: Math.round(avgLatency._avg.latencyMs ?? 0),
      overallBudget: budgetStatus?.overall || null,
    };
  }

  async getBillingSummary(businessId: string) {
    const sub = await this.host.subscriptionsService.getActiveSubscription(businessId);
    const usage = await this.getUsageSummary(businessId);

    const subscriptionCost = sub.subscription?.priceMonthly != null ? Number(sub.subscription.priceMonthly) : 0;
    const currency = sub.subscription?.currency || 'TTD';
    const totalMonthlyCost = subscriptionCost + usage.overageCost;

    return {
      subscription: {
        plan: sub.plan,
        status: sub.status,
        monthlyCost: subscriptionCost,
        currency,
        periodEnd: sub.subscription?.currentPeriodEnd,
      },
      aiUsage: {
        creditsUsed: usage.creditsUsed,
        creditsLimit: usage.creditsLimit,
        isUnlimited: usage.isUnlimited,
        overageCredits: usage.overageCredits,
        overageCost: usage.overageCost,
        estimatedApiCost: usage.totalEstimatedCost,
      },
      totalMonthlyCost,
      currency,
      breakdown: [
        { item: `${sub.plan} Plan`, amount: subscriptionCost },
        ...(usage.overageCost > 0
          ? [{ item: `AI Overage (${usage.overageCredits} credits)`, amount: usage.overageCost }]
          : []),
      ],
    };
  }

  // ---------------------------------------------------------------------------
  // Usage persistence — fire-and-forget with retry so AI responses are never
  // blocked by logging hiccups.
  // ---------------------------------------------------------------------------

  async persistUsageLog(
    data: {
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
      latencyMs?: number;
      fallbackUsed?: boolean;
      fallbackProvider?: string;
      taskCategory: string;
      metadata?: unknown;
    },
    businessId: string,
    creditCost: number,
  ): Promise<void> {
    // Classified HERE, at the single write site, rather than by each caller.
    // Every track* method funnels through this function, so a new AI feature
    // cannot be added to the product and silently land in the customer's
    // allowance because its author did not know the distinction existed.
    const billable = isBillableAiFeature(data.feature);

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.host.prisma.client.aiUsageLog.create({ data: { ...data, billable } as any });
        await this.checkAlertThresholds(businessId, creditCost);
        return;
      } catch (err: any) {
        this.host.logger.error(
          `AI usage log attempt ${attempt + 1} failed for ${data.feature}: ${(err as Error).message}`,
        );
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
        }
      }
    }
    this.host.logger.error(
      `CRITICAL: Failed to persist AI usage log after 3 attempts. Feature=${data.feature} business=${businessId}`,
    );
  }

  /**
   * Fire-and-forget audio usage logger for services that already perform the
   * OpenAI audio call themselves.
   */
  trackAudioUsage(opts: {
    businessId: string;
    userId?: string;
    type: 'audio_tts' | 'audio_stt';
    model?: string;
    inputLength?: number;
    outputLength?: number;
    metadata?: Record<string, unknown>;
  }): void {
    const feature = opts.type;
    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    const mode = opts.type === 'audio_tts' ? 'tts' : 'stt';
    const estimatedCost =
      mode === 'tts'
        ? ((opts.inputLength ?? 0) / 1000) * 0.015
        : ((opts.outputLength ?? 0) / 1000) * 0.006;
    this.persistUsageLog(
      {
        businessId: opts.businessId,
        userId: opts.userId,
        feature,
        model: opts.model,
        provider: 'openai',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCost: Math.round(estimatedCost * 10000) / 10000,
        creditsUsed: creditCost,
        taskCategory: mode === 'tts' ? 'content-generation' : 'extraction',
        metadata: opts.metadata,
      },
      opts.businessId,
      creditCost,
    ).catch((err) => this.host.logger.error(`Background audio usage log failed: ${(err as Error).message}`));
  }

  // ---------------------------------------------------------------------------
  // Legacy / alias tracking methods used by KEY Cortex services
  // ---------------------------------------------------------------------------

  async track(opts: {
    businessId: string;
    userId?: string;
    feature?: string;
    model?: string;
    tokensUsed?: number;
    promptTokens?: number;
    completionTokens?: number;
    durationMs?: number;
    cost?: number;
  }): Promise<void> {
    const feature = opts.feature || 'key_cortex';
    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.persistUsageLog(
      {
        businessId: opts.businessId,
        userId: opts.userId,
        feature,
        model: opts.model,
        provider: 'openai',
        promptTokens: opts.promptTokens ?? opts.tokensUsed ?? 0,
        completionTokens: opts.completionTokens ?? 0,
        totalTokens: opts.tokensUsed ?? (opts.promptTokens ?? 0) + (opts.completionTokens ?? 0),
        estimatedCost: opts.cost ?? 0,
        creditsUsed: creditCost,
        latencyMs: opts.durationMs,
        taskCategory: 'general',
      },
      opts.businessId,
      creditCost,
    );
  }

  async log(opts: {
    businessId: string;
    userId?: string;
    feature?: string;
    model?: string;
    tokensUsed?: number;
    costUsd?: number;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const feature = opts.feature || 'key_cortex';
    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.persistUsageLog(
      {
        businessId: opts.businessId,
        userId: opts.userId,
        feature,
        model: opts.model,
        provider: 'openai',
        promptTokens: opts.tokensUsed ?? 0,
        completionTokens: 0,
        totalTokens: opts.tokensUsed ?? 0,
        estimatedCost: opts.costUsd ?? 0,
        creditsUsed: creditCost,
        taskCategory: 'general',
        metadata: opts.metadata,
      },
      opts.businessId,
      creditCost,
    );
  }

  async trackText(opts: {
    businessId: string;
    userId?: string;
    type?: string;
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
    estimatedCost?: number;
  }): Promise<void> {
    const feature = opts.type || 'document_qa';
    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    const promptTokens = opts.inputTokens ?? 0;
    const completionTokens = opts.outputTokens ?? 0;
    await this.persistUsageLog(
      {
        businessId: opts.businessId,
        userId: opts.userId,
        feature,
        model: opts.model,
        provider: 'openai',
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        estimatedCost: 0,
        creditsUsed: creditCost,
        taskCategory: 'extraction',
      },
      opts.businessId,
      creditCost,
    );
  }

  // ---------------------------------------------------------------------------
  // Alert thresholds
  // ---------------------------------------------------------------------------

  async checkAlertThresholds(businessId: string, _creditCost: number): Promise<void> {
    try {
      const sub = await this.host.subscriptionsService.getActiveSubscription(businessId);
      const limit = sub.limits.aiCreditsPerMonth;
      if (limit === -1) return; // unlimited plan

      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const usedAgg = await this.host.prisma.client.aiUsageLog.aggregate({
        where: {
          businessId,
          createdAt: { gte: startOfMonth },
        },
        _sum: { creditsUsed: true },
      });

      const used = usedAgg._sum.creditsUsed ?? 0;
      const pct = limit > 0 ? (used / limit) * 100 : 0;

      // Depleted
      if (used >= limit) {
        const existing = await this.host.prisma.client.aiUsageAlert.findFirst({
          where: { businessId, type: 'credit_depleted', notified: false },
        });
        if (!existing) {
          await this.host.prisma.client.aiUsageAlert.create({
            data: {
              businessId,
              type: 'credit_depleted',
              threshold: 100,
              metadata: { used, limit },
            },
          });
        }
        return;
      }

      // 80% threshold
      if (pct >= 80) {
        const existing = await this.host.prisma.client.aiUsageAlert.findFirst({
          where: { businessId, type: 'budget_threshold', threshold: 80, notified: false },
        });
        if (!existing) {
          await this.host.prisma.client.aiUsageAlert.create({
            data: {
              businessId,
              type: 'budget_threshold',
              threshold: 80,
              metadata: { used, limit, pct: Math.round(pct) },
            },
          });
        }
      }

      // 50% threshold
      if (pct >= 50) {
        const existing = await this.host.prisma.client.aiUsageAlert.findFirst({
          where: { businessId, type: 'budget_threshold', threshold: 50, notified: false },
        });
        if (!existing) {
          await this.host.prisma.client.aiUsageAlert.create({
            data: {
              businessId,
              type: 'budget_threshold',
              threshold: 50,
              metadata: { used, limit, pct: Math.round(pct) },
            },
          });
        }
      }
    } catch (err: any) {
      this.host.logger.warn(`Alert threshold check failed: ${(err as Error).message}`);
    }
  }
}
