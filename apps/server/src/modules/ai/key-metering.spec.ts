import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import * as PlansModule from '../subscriptions/plans';
import { AiUsageService } from './ai-usage.service';
import { AiController } from './ai.controller';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';

describe('P443 / KEY-METERING (server half, D-342 Phase 2.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('[P443-ENT-01] exports typed AI_PLAN_ENTITLEMENTS and fail-closed getAiPlanEntitlement matching PLANS limits', () => {
    const mod = PlansModule as typeof PlansModule & {
      AI_PLAN_ENTITLEMENTS?: Record<
        string,
        {
          plan: string;
          monthlyCredits: number;
          isFairUse: boolean;
          fairUseSoftCap: number | null;
          monthlySpendCapUsd: number;
          overageAllowed: boolean;
        }
      >;
      getAiPlanEntitlement?: (plan: string) => {
        plan: string;
        monthlyCredits: number;
        isFairUse: boolean;
        fairUseSoftCap: number | null;
        monthlySpendCapUsd: number;
        overageAllowed: boolean;
      };
    };

    expect(mod.AI_PLAN_ENTITLEMENTS).toBeDefined();
    expect(typeof mod.getAiPlanEntitlement).toBe('function');

    const free = mod.getAiPlanEntitlement!('FREE');
    const flow = mod.getAiPlanEntitlement!('flow');
    const keyflow = mod.getAiPlanEntitlement!('  KEYFLOW  ');
    const unknown = mod.getAiPlanEntitlement!('ENTERPRISE_NONEXISTENT');

    expect(free.monthlyCredits).toBe(PlansModule.PLANS.FREE.limits.aiCreditsPerMonth);
    expect(free.isFairUse).toBe(false);
    expect(free.fairUseSoftCap).toBeNull();

    expect(flow.monthlyCredits).toBe(PlansModule.PLANS.FLOW.limits.aiCreditsPerMonth);
    expect(flow.isFairUse).toBe(false);
    expect(flow.fairUseSoftCap).toBeNull();

    expect(keyflow.monthlyCredits).toBe(PlansModule.PLANS.KEYFLOW.limits.aiCreditsPerMonth);
    expect(keyflow.isFairUse).toBe(true);
    expect(typeof keyflow.fairUseSoftCap).toBe('number');
    expect(keyflow.fairUseSoftCap!).toBeGreaterThan(0);

    // Unknown plan fails closed to FREE
    expect(unknown.plan).toBe('FREE');
    expect(unknown.monthlyCredits).toBe(PlansModule.PLANS.FREE.limits.aiCreditsPerMonth);
  });

  it('[P443-BILL-01] AiUsageService.getUsageSummary counts only billable credits toward allowance/overage and returns owner entitlement breakdown', async () => {
    const aggregate = vi.fn().mockImplementation(async (args: { where?: { billable?: boolean } }) => {
      if (args?.where?.billable === true) {
        return { _sum: { creditsUsed: 30, estimatedCost: 0.12 } };
      }
      // Total including non-billable background system work (e.g., semantic_embedding)
      return { _sum: { creditsUsed: 210, estimatedCost: 0.45 } };
    });

    const prisma = {
      client: {
        aiUsageLog: {
          aggregate,
          groupBy: vi.fn().mockResolvedValue([
            { feature: 'flow_chat', _sum: { creditsUsed: 30, estimatedCost: 0.12 }, _count: 15 },
            { feature: 'semantic_embedding', _sum: { creditsUsed: 180, estimatedCost: 0.33 }, _count: 180 },
          ]),
        },
      },
    };

    const subscriptions = {
      getActiveSubscription: vi.fn().mockResolvedValue({
        plan: 'FREE',
        status: 'ACTIVE',
        limits: { aiCreditsPerMonth: 50 },
        subscription: { currency: 'TTD', priceMonthly: 0 },
      }),
    };

    const gateway = {
      getBudgetStatus: vi.fn().mockRejectedValue(new Error('no custom cap')),
    };

    const svc = new AiUsageService(
      prisma as any,
      subscriptions as any,
      { resolveTemplate: vi.fn() } as any,
      gateway as any,
    );

    try {
      const summary = (await svc.getUsageSummary('biz-1')) as any;

      // Billable credits only (30 of 50), NOT 210 (which included 180 internal embedding credits)
      expect(summary.creditsUsed).toBe(30);
      expect(summary.creditsRemaining).toBe(20);
      expect(summary.overageCredits).toBe(0);
      expect(summary.overageCost).toBe(0);
      expect(summary.totalEstimatedCost).toBe(0.45);

      // Owner-display entitlement summary
      expect(summary.entitlement).toMatchObject({
        plan: 'FREE',
        monthlyCredits: 50,
        isFairUse: false,
        fairUseSoftCap: null,
        billableCreditsUsed: 30,
        systemCreditsUsed: 180,
        creditsRemaining: 20,
        utilizationPercent: 60,
        status: 'ok',
      });
    } finally {
      svc.onModuleDestroy();
    }
  });

  it('[P443-BILL-02] AiUsageService.checkAlertThresholds filters billable: true so background work never triggers false depletion alerts', async () => {
    const aggregate = vi.fn().mockImplementation(async (args: { where?: { billable?: boolean } }) => {
      if (args?.where?.billable === true) {
        return { _sum: { creditsUsed: 10 } };
      }
      // Unfiltered query sees 180 non-billable background credits and falsely thinks plan is depleted
      return { _sum: { creditsUsed: 190 } };
    });
    const alertCreate = vi.fn().mockResolvedValue({});

    const prisma = {
      client: {
        aiUsageLog: { aggregate },
        aiUsageAlert: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: alertCreate,
        },
      },
    };
    const subscriptions = {
      getActiveSubscription: vi.fn().mockResolvedValue({
        plan: 'FREE',
        status: 'ACTIVE',
        limits: { aiCreditsPerMonth: 50 },
        subscription: null,
      }),
    };

    const svc = new AiUsageService(
      prisma as any,
      subscriptions as any,
      { resolveTemplate: vi.fn() } as any,
      { getBudgetStatus: vi.fn() } as any,
    );

    try {
      await (svc as any).checkAlertThresholds('biz-1', 1);

      expect(aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ businessId: 'biz-1', billable: true }),
        }),
      );
      expect(alertCreate).not.toHaveBeenCalled();
    } finally {
      svc.onModuleDestroy();
    }
  });

  it('[P443-BILL-03] AiUsageService.checkCredits on KEYFLOW fair-use plan reports real monthly billable usage and fair-use soft cap', async () => {
    const aggregate = vi.fn().mockResolvedValue({ _sum: { creditsUsed: 120 } });
    const prisma = {
      client: {
        aiUsageLog: { aggregate },
      },
    };
    const subscriptions = {
      getActiveSubscription: vi.fn().mockResolvedValue({
        plan: 'KEYFLOW',
        status: 'ACTIVE',
        limits: { aiCreditsPerMonth: -1 },
        subscription: { currency: 'TTD', priceMonthly: 299 },
      }),
    };

    const svc = new AiUsageService(
      prisma as any,
      subscriptions as any,
      { resolveTemplate: vi.fn() } as any,
      { getBudgetStatus: vi.fn() } as any,
    );

    try {
      const result = (await svc.checkCredits('biz-1', 2)) as any;

      expect(result.allowed).toBe(true);
      expect(result.isUnlimited).toBe(true);
      expect(result.limit).toBe(-1);
      expect(result.remaining).toBe(-1);
      expect(result.used).toBe(120);
      expect(result.fairUseSoftCap).toBe(5000);
      expect(result.fairUseExceeded).toBe(false);
    } finally {
      svc.onModuleDestroy();
    }
  });

  it('[P443-BILL-04] SubscriptionsService.getBillingDashboard aggregates only billable AI credits for allowance and overage', async () => {
    const aiAggregate = vi.fn().mockImplementation(async (args: { where?: { billable?: boolean } }) => {
      if (args?.where?.billable === true) {
        return { _sum: { creditsUsed: 25, estimatedCost: 0.1 } };
      }
      return { _sum: { creditsUsed: 205, estimatedCost: 0.42 } };
    });

    const db = {
      $queryRaw: vi.fn().mockResolvedValue([{ count: 2 }]),
      contact: { count: vi.fn().mockResolvedValue(5) },
      invoice: { count: vi.fn().mockResolvedValue(2) },
      booking: { count: vi.fn().mockResolvedValue(1) },
      membership: { count: vi.fn().mockResolvedValue(1) },
      staffMember: { count: vi.fn().mockResolvedValue(1) },
      product: { count: vi.fn().mockResolvedValue(3) },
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
      subscription: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({ id: 'biz-1', currency: 'TTD', metaData: {} }),
      },
      subscriptionPayment: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    const svc = new SubscriptionsService({ client: db } as any);
    vi.spyOn(svc, 'getActiveSubscription').mockResolvedValue({
      plan: 'FREE',
      status: 'ACTIVE',
      limits: PlansModule.PLANS.FREE.limits,
      subscription: null,
      trial: { isTrial: false, daysRemaining: 0, expiresAt: null },
    } as any);

    const dashboard = await svc.getBillingDashboard('biz-1');

    expect(aiAggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ businessId: 'biz-1', billable: true }),
      }),
    );
    expect(dashboard.aiUsage.creditsUsed).toBe(25);
    expect(dashboard.aiUsage.overageCredits).toBe(0);
    expect(dashboard.aiUsage.overageCost).toBe(0);
  });

  it('[P443-GUARD-01] AiController enforces ModuleScopeGuard and RequireModuleScope(ai, read) on all four AI usage/billing routes', () => {
    const handlers: Array<keyof AiController> = [
      'getUsageSummary',
      'getUsageHistory',
      'getCredits',
      'getBilling',
    ];

    for (const handlerName of handlers) {
      const fn = AiController.prototype[handlerName];
      const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
      const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);

      expect(guards, `${String(handlerName)} must use ModuleScopeGuard`).toContain(ModuleScopeGuard);
      expect(scope, `${String(handlerName)} must require ai:read`).toEqual({
        module: 'ai',
        minLevel: 'read',
      });
    }
  });
});
