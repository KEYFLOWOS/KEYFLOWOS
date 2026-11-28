import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { AiIntelligenceController } from './ai-intelligence.controller';
import { CrossBusinessIntelligenceService } from './cross-business-intelligence.service';
import { getCurrentBusinessId, runWithTenant } from '../../core/tenant/tenant-context';

describe('P313 FG-SEC-CROSS-BIZ-REV-ALS: AiIntelligenceController & CrossBusinessIntelligenceService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('AiIntelligenceController throws UnauthorizedException (401) when req.user?.id is missing', async () => {
    const svc = { aggregateForUser: vi.fn() } as unknown as CrossBusinessIntelligenceService;
    const ctrl = new AiIntelligenceController(svc);

    await expect(ctrl.getCrossBusinessIntelligence({} as any)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(svc.aggregateForUser).not.toHaveBeenCalled();
  });

  it('switches ALS tenant context via runWithTenant for every membership even under an ambient tenant', async () => {
    const observedAlsByCall: Array<{ op: string; alsBiz: string | undefined; whereBiz: string }> = [];

    const prisma = {
      client: {
        membership: {
          findMany: vi.fn(async () => [
            {
              businessId: 'biz_a',
              role: 'OWNER',
              permissionScopes: null,
              business: { id: 'biz_a', name: 'Alpha' },
            },
            {
              businessId: 'biz_b',
              role: 'OWNER',
              permissionScopes: null,
              business: { id: 'biz_b', name: 'Beta' },
            },
          ]),
          findUnique: vi.fn(async ({ where }: any) => ({
            userId: where.userId_businessId.userId,
            businessId: where.userId_businessId.businessId,
            role: 'OWNER',
            permissionScopes: null,
          })),
        },
        user: {
          findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, role: 'USER' })),
        },
        contact: {
          count: vi.fn(async ({ where }: any) => {
            observedAlsByCall.push({ op: 'contact.count', alsBiz: getCurrentBusinessId(), whereBiz: where.businessId });
            return where.businessId === 'biz_a' ? 10 : 2;
          }),
        },
        invoice: {
          aggregate: vi.fn(async ({ where }: any) => {
            observedAlsByCall.push({ op: 'invoice.aggregate', alsBiz: getCurrentBusinessId(), whereBiz: where.businessId });
            return { _sum: { total: where.businessId === 'biz_a' ? 50000 : 1200 }, _avg: { total: 500 } };
          }),
          groupBy: vi.fn(async ({ where }: any) => {
            observedAlsByCall.push({ op: 'invoice.groupBy', alsBiz: getCurrentBusinessId(), whereBiz: where.businessId });
            return [{ status: 'PAID', _count: { id: 1 }, _sum: { total: where.businessId === 'biz_a' ? 50000 : 1200 } }];
          }),
        },
        booking: {
          count: vi.fn(async () => 1),
        },
        quote: {
          groupBy: vi.fn(async () => []),
        },
        deal: {
          aggregate: vi.fn(async () => ({ _sum: { value: 0 }, _avg: { value: 0 }, _count: { id: 0 } })),
        },
        contentRequest: {
          groupBy: vi.fn(async () => []),
        },
        contactTask: {
          groupBy: vi.fn(async () => []),
        },
        callLog: {
          groupBy: vi.fn(async () => []),
        },
        business: {
          findUnique: vi.fn(async ({ where }: any) => ({ name: where.id === 'biz_a' ? 'Alpha' : 'Beta' })),
        },
      },
    } as any;

    const svc = new CrossBusinessIntelligenceService(prisma);

    // Simulate TenantInterceptor installing ambient ALS for biz_a (e.g. ?businessId=biz_a)
    const result = await runWithTenant('biz_a', 'u_owner', () => svc.aggregateForUser('u_owner'));

    expect(result.businesses).toHaveLength(2);
    const betaCalls = observedAlsByCall.filter((c) => c.whereBiz === 'biz_b');
    expect(betaCalls.length).toBeGreaterThan(0);
    for (const call of betaCalls) {
      expect(call.alsBiz, `${call.op} for biz_b ran under wrong ALS ${call.alsBiz}`).toBe('biz_b');
    }
  });

  it('enforces per-business module scopes: STAFF with revenue=none/bookings=none/content=none never queries or sees those metrics, benchmarks, aggregates, or insights', async () => {
    const prisma = {
      client: {
        membership: {
          findMany: vi.fn(async () => [
            {
              businessId: 'biz_a',
              role: 'STAFF',
              permissionScopes: { crm: 'read', revenue: 'none', bookings: 'none', content: 'none' },
              business: { id: 'biz_a', name: 'Alpha Restricted' },
            },
            {
              businessId: 'biz_b',
              role: 'OWNER',
              permissionScopes: null,
              business: { id: 'biz_b', name: 'Beta Owned' },
            },
          ]),
          findUnique: vi.fn(async ({ where }: any) => {
            if (where.userId_businessId.businessId === 'biz_a') {
              return {
                userId: 'u_mixed',
                businessId: 'biz_a',
                role: 'STAFF',
                permissionScopes: { crm: 'read', revenue: 'none', bookings: 'none', content: 'none' },
              };
            }
            return {
              userId: 'u_mixed',
              businessId: 'biz_b',
              role: 'OWNER',
              permissionScopes: null,
            };
          }),
        },
        user: {
          findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, role: 'USER' })),
        },
        contact: {
          count: vi.fn(async ({ where }: any) => (where.businessId === 'biz_a' ? 3 : 7)),
        },
        invoice: {
          aggregate: vi.fn(async ({ where }: any) => ({
            _sum: { total: where.businessId === 'biz_a' ? 84600 : 2500 },
            _avg: { total: where.businessId === 'biz_a' ? 84600 : 2500 },
          })),
          groupBy: vi.fn(async ({ where }: any) =>
            where.businessId === 'biz_a'
              ? [{ status: 'OVERDUE', _count: { id: 1 }, _sum: { total: 84600 } }]
              : [{ status: 'PAID', _count: { id: 1 }, _sum: { total: 2500 } }],
          ),
        },
        booking: {
          count: vi.fn(async ({ where }: any) => (where.businessId === 'biz_a' ? 19 : 4)),
        },
        quote: {
          groupBy: vi.fn(async ({ where }: any) => [{ status: 'SENT', _count: { id: where.businessId === 'biz_a' ? 12 : 1 } }]),
        },
        deal: {
          aggregate: vi.fn(async ({ where }: any) => ({
            _sum: { value: where.businessId === 'biz_a' ? 99000 : 1000 },
            _avg: { value: where.businessId === 'biz_a' ? 99000 : 1000 },
            _count: { id: where.businessId === 'biz_a' ? 5 : 1 },
          })),
        },
        contentRequest: {
          groupBy: vi.fn(async ({ where }: any) => [{ status: 'DELIVERED', _count: { id: where.businessId === 'biz_a' ? 8 : 2 } }]),
        },
        contactTask: {
          groupBy: vi.fn(async () => [{ status: 'OPEN', _count: { id: 2 } }]),
        },
        callLog: {
          groupBy: vi.fn(async () => [{ completedAt: new Date(), _count: { id: 1 } }]),
        },
        business: {
          findUnique: vi.fn(async ({ where }: any) => ({
            name: where.id === 'biz_a' ? 'Alpha Restricted' : 'Beta Owned',
          })),
        },
      },
    } as any;

    const svc = new CrossBusinessIntelligenceService(prisma);
    const res = await svc.aggregateForUser('u_mixed');

    const bizA = res.businesses.find((b) => b.businessId === 'biz_a')!;
    const bizB = res.businesses.find((b) => b.businessId === 'biz_b')!;

    // biz_a revenue, bookings, content must be zeroed and never queried
    expect(bizA.totalRevenue).toBe(0);
    expect(bizA.invoiceCount).toBe(0);
    expect(bizA.overdueInvoiceCount).toBe(0);
    expect(bizA.totalOverdueAmount).toBe(0);
    expect(bizA.quoteCount).toBe(0);
    expect(bizA.openDealCount).toBe(0);
    expect(bizA.dealValue).toBe(0);
    expect(bizA.avgInvoiceValue).toBe(0);
    expect(bizA.avgDealValue).toBe(0);
    expect(bizA.collectionRate).toBe(0);
    expect(bizA.bookingCount).toBe(0);
    expect(bizA.upcomingBookingCount).toBe(0);
    expect(bizA.contentRequestCount).toBe(0);
    expect(bizA.contentDeliveredCount).toBe(0);

    // biz_a CRM was queried with D-133 visibility clause (AND: [{ OR: ... }])
    const bizAContactCall = prisma.client.contact.count.mock.calls.find(
      (c: any) => c[0]?.where?.businessId === 'biz_a',
    );
    expect(bizAContactCall?.[0]?.where?.AND).toBeDefined();

    // biz_b (OWNER) keeps its full metrics
    expect(bizB.totalRevenue).toBe(2500);
    expect(bizB.bookingCount).toBe(4);
    expect(bizB.contentDeliveredCount).toBe(2);

    // Aggregated & benchmarks exclude unauthorized biz_a revenue/content (never leak 84600, never dilute averages)
    expect(res.aggregated.totalRevenue).toBe(2500);
    expect(res.aggregated.avgCollectionRate).toBe(1);
    expect(res.aggregated.avgDealSize).toBe(1000);
    expect(res.aggregated.totalBookings).toBe(4);
    expect(res.aggregated.totalContentDelivered).toBe(2);

    const revBench = res.benchmarks.find((b) => b.metric === 'Total Revenue')!;
    expect(revBench).toMatchObject({ userAvg: 2500, userMax: 2500, userMin: 2500, userMedian: 2500 });

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('84600');
    expect(serialized).not.toContain('84,600');
    expect(serialized).not.toContain('99000');
    // Insights must not claim Alpha Restricted has overdue invoices or no content requests
    expect(res.insights.some((i) => i.includes('overdue'))).toBe(false);
    expect(res.insights.some((i) => i.includes('no content requests'))).toBe(false);
  });
});
