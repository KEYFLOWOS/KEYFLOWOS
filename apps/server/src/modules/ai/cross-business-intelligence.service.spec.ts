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
          findMany: vi.fn(async () => []),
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
          findMany: vi.fn(async () => []),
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
          findMany: vi.fn(async ({ where }: any) =>
            where.businessId === 'biz_a' ? [{ id: 'c_vis_a' }] : [{ id: 'c_vis_b' }],
          ),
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
          findMany: vi.fn(async ({ where }: any) =>
            where.businessId === 'biz_a' ? [{ id: 'cl_a1', contactId: 'c_vis_a' }] : [],
          ),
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

    // Restricted models must NEVER be queried for biz_a at all
    const wasCalledForBizA = (mockFn: ReturnType<typeof vi.fn>) =>
      mockFn.mock.calls.some((c: any) => c[0]?.where?.businessId === 'biz_a');
    expect(wasCalledForBizA(prisma.client.invoice.aggregate)).toBe(false);
    expect(wasCalledForBizA(prisma.client.invoice.groupBy)).toBe(false);
    expect(wasCalledForBizA(prisma.client.quote.groupBy)).toBe(false);
    expect(wasCalledForBizA(prisma.client.deal.aggregate)).toBe(false);
    expect(wasCalledForBizA(prisma.client.booking.count)).toBe(false);
    expect(wasCalledForBizA(prisma.client.contentRequest.groupBy)).toBe(false);

    // biz_a revenue, bookings, content must be zeroed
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

    // biz_a CRM was queried with D-133 visibility clause on contact, contactTask relation, and callLog contactIds
    const bizAContactCall = prisma.client.contact.count.mock.calls.find(
      (c: any) => c[0]?.where?.businessId === 'biz_a',
    );
    expect(bizAContactCall?.[0]?.where?.AND).toBeDefined();
    const bizATaskCall = prisma.client.contactTask.groupBy.mock.calls.find(
      (c: any) => c[0]?.where?.businessId === 'biz_a',
    );
    expect(bizATaskCall?.[0]?.where?.contact?.is?.AND).toBeDefined();
    const bizACallLogCall = prisma.client.callLog.groupBy.mock.calls.find(
      (c: any) => c[0]?.where?.businessId === 'biz_a',
    );
    expect(bizACallLogCall?.[0]?.where?.OR).toContainEqual({ contactId: { in: ['c_vis_a'] } });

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

  it('honors SUPER_ADMIN platform override, D-140 OWNER explicit map & JSON array fail-closed scopes, crm_view=owned with 0 contacts, even-length median, and business.findUnique fallback', async () => {
    const prisma = {
      client: {
        membership: {
          findMany: vi.fn(async ({ where }: any) => {
            if (where.userId === 'u_super') {
              return [
                {
                  businessId: 'biz_s',
                  role: 'STAFF',
                  permissionScopes: { crm: 'none', revenue: 'none', bookings: 'none', content: 'none' },
                  business: null,
                },
              ];
            }
            if (where.userId === 'u_owner_d140') {
              return [
                {
                  businessId: 'biz_o1',
                  role: 'OWNER',
                  permissionScopes: { revenue: 'none', crm: 'read', bookings: 'read', content: 'read' },
                  business: { id: 'biz_o1', name: 'Owner Map Restricted' },
                },
                {
                  businessId: 'biz_o2',
                  role: 'OWNER',
                  permissionScopes: [],
                  business: { id: 'biz_o2', name: 'Owner Empty Array Fail-Closed' },
                },
                {
                  businessId: 'biz_o3',
                  role: 'OWNER',
                  permissionScopes: null,
                  business: { id: 'biz_o3', name: 'Owner Null Scopes High' },
                },
                {
                  businessId: 'biz_o4',
                  role: 'OWNER',
                  permissionScopes: null,
                  business: { id: 'biz_o4', name: 'Owner Null Scopes Low' },
                },
                {
                  businessId: 'biz_s_owned',
                  role: 'STAFF',
                  permissionScopes: { revenue: 'none', crm: 'read', crm_view: 'owned', bookings: 'none', content: 'none' },
                  business: { id: 'biz_s_owned', name: 'Staff Owned CRM Zero Contacts' },
                },
              ];
            }
            return [];
          }),
          findUnique: vi.fn(async ({ where }: any) => {
            const bid = where.userId_businessId.businessId;
            if (where.userId_businessId.userId === 'u_super') {
              return { userId: 'u_super', businessId: bid, role: 'STAFF', permissionScopes: { crm: 'none', revenue: 'none' } };
            }
            if (bid === 'biz_o1') {
              return {
                userId: 'u_owner_d140',
                businessId: bid,
                role: 'OWNER',
                permissionScopes: { revenue: 'none', crm: 'read', bookings: 'read', content: 'read' },
              };
            }
            if (bid === 'biz_s_owned') {
              return {
                userId: 'u_owner_d140',
                businessId: bid,
                role: 'STAFF',
                permissionScopes: { revenue: 'none', crm: 'read', crm_view: 'owned', bookings: 'none', content: 'none' },
              };
            }
            return { userId: 'u_owner_d140', businessId: bid, role: 'OWNER', permissionScopes: bid === 'biz_o2' ? [] : null };
          }),
        },
        user: {
          findUnique: vi.fn(async ({ where }: any) => ({
            id: where.id,
            role: where.id === 'u_super' ? 'SUPER_ADMIN' : 'USER',
          })),
        },
        contact: {
          count: vi.fn(async ({ where }: any) => (where.businessId === 'biz_s_owned' ? 0 : 5)),
          findMany: vi.fn(async ({ where }: any) => (where.businessId === 'biz_s_owned' ? [] : [{ id: 'c1' }])),
        },
        invoice: {
          aggregate: vi.fn(async ({ where }: any) => ({
            _sum: { total: where.businessId === 'biz_o4' ? 100 : where.businessId === 'biz_o3' ? 300 : 777 },
            _avg: { total: 100 },
          })),
          groupBy: vi.fn(async ({ where }: any) => [
            {
              status: 'PAID',
              _count: { id: 1 },
              _sum: { total: where.businessId === 'biz_o4' ? 100 : where.businessId === 'biz_o3' ? 300 : 777 },
            },
          ]),
        },
        booking: { count: vi.fn(async () => 2) },
        quote: { groupBy: vi.fn(async () => []) },
        deal: { aggregate: vi.fn(async () => ({ _sum: { value: 0 }, _avg: { value: 0 }, _count: { id: 0 } })) },
        contentRequest: { groupBy: vi.fn(async () => []) },
        contactTask: { groupBy: vi.fn(async () => []) },
        callLog: {
          findMany: vi.fn(async ({ where }: any) =>
            where.businessId === 'biz_s_owned' ? [{ id: 'cl_o1', contactId: 'c_not_owned' }] : [],
          ),
          groupBy: vi.fn(async () => []),
        },
        business: {
          findUnique: vi.fn(async () => ({ name: 'Fallback Biz Name' })),
        },
      },
    } as any;

    const svc = new CrossBusinessIntelligenceService(prisma);

    // 1. SUPER_ADMIN overrides restricted STAFF membership & falls back to business.findUnique when membership.business is null
    const superRes = await svc.aggregateForUser('u_super');
    expect(superRes.businesses).toHaveLength(1);
    expect(superRes.businesses[0].businessName).toBe('Fallback Biz Name');
    expect(superRes.businesses[0].totalRevenue).toBe(777);

    // 2. D-140 / TOF-GRAPH-SCOPE-ARRAY OWNER: explicit map { revenue: 'none' } and JSON array [] both fail closed (0 revenue);
    //    STAFF crm_view='owned' with 0 visible contacts omits { contactId: { in: [] } }; even-length median ([100, 300]) === 200
    const ownerRes = await svc.aggregateForUser('u_owner_d140');
    const o1 = ownerRes.businesses.find((b) => b.businessId === 'biz_o1')!;
    const o2 = ownerRes.businesses.find((b) => b.businessId === 'biz_o2')!;
    const o3 = ownerRes.businesses.find((b) => b.businessId === 'biz_o3')!;
    const o4 = ownerRes.businesses.find((b) => b.businessId === 'biz_o4')!;
    expect(o1.totalRevenue).toBe(0);
    expect(o2.totalRevenue).toBe(0);
    expect(o3.totalRevenue).toBe(300);
    expect(o4.totalRevenue).toBe(100);

    const ownedCallLogCall = prisma.client.callLog.groupBy.mock.calls.find(
      (c: any) => c[0]?.where?.businessId === 'biz_s_owned',
    );
    expect(ownedCallLogCall?.[0]?.where).toEqual({
      businessId: 'biz_s_owned',
      contactId: null,
      callerId: 'u_owner_d140',
    });

    const revBench = ownerRes.benchmarks.find((b) => b.metric === 'Total Revenue')!;
    expect(revBench.userMedian).toBe(200);
    expect(revBench.userAvg).toBe(200);
  });

  it('resolveVisibleCallContactIds paginates >500 callLogs via keyset cursor, chunks >500 contact IDs, and short-circuits on 0 linked calls', async () => {
    const page1 = Array.from({ length: 500 }, (_, i) => ({
      id: `cl_${String(i).padStart(4, '0')}`,
      contactId: `c_${String(i).padStart(4, '0')}`,
    }));
    const page2 = [
      { id: 'cl_0500', contactId: 'c_0500' },
      { id: 'cl_0501', contactId: 'c_0000' }, // duplicate contactId across pages
      { id: 'cl_0502', contactId: 'c_0500' },
      { id: 'cl_0503', contactId: 'c_0001' },
      { id: 'cl_0504', contactId: 'c_0002' },
    ];

    const callLogFindMany = vi.fn(async ({ where }: any) => {
      if (where.businessId === 'biz_empty') return [];
      if (!where.id?.gt) return page1;
      if (where.id.gt === 'cl_0499') return page2;
      return [];
    });
    const contactFindMany = vi.fn(async ({ where }: any) => {
      const ids: string[] = where.id.in;
      // Return first and last ID of each chunk as visible
      return ids.length > 1 ? [{ id: ids[0] }, { id: ids[ids.length - 1] }] : [{ id: ids[0] }];
    });
    const callLogGroupBy = vi.fn(async (_q?: { where?: Record<string, unknown> }) => []);

    const prisma = {
      client: {
        membership: {
          findMany: vi.fn(async () => [
            {
              businessId: 'biz_big',
              role: 'STAFF',
              permissionScopes: { crm: 'read', revenue: 'none', bookings: 'none', content: 'none' },
              business: { id: 'biz_big', name: 'Big CRM' },
            },
            {
              businessId: 'biz_empty',
              role: 'STAFF',
              permissionScopes: { crm: 'read', revenue: 'none', bookings: 'none', content: 'none' },
              business: { id: 'biz_empty', name: 'No Linked Calls' },
            },
          ]),
          findUnique: vi.fn(async ({ where }: any) => ({
            userId: 'u_staff',
            businessId: where.userId_businessId.businessId,
            role: 'STAFF',
            permissionScopes: { crm: 'read', revenue: 'none', bookings: 'none', content: 'none' },
          })),
        },
        user: { findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, role: 'USER' })) },
        contact: { count: vi.fn(async () => 501), findMany: contactFindMany },
        contactTask: { groupBy: vi.fn(async () => []) },
        callLog: { findMany: callLogFindMany, groupBy: callLogGroupBy },
        invoice: { aggregate: vi.fn(), groupBy: vi.fn() },
        booking: { count: vi.fn() },
        quote: { groupBy: vi.fn() },
        deal: { aggregate: vi.fn() },
        contentRequest: { groupBy: vi.fn() },
        business: { findUnique: vi.fn() },
      },
    } as any;

    const svc = new CrossBusinessIntelligenceService(prisma);
    await svc.aggregateForUser('u_staff');

    // biz_big: 2 keyset pages on callLog.findMany with cursor gt cl_0499 and take: 500
    const bigCallLogPages = callLogFindMany.mock.calls.filter((c: any) => c[0]?.where?.businessId === 'biz_big');
    expect(bigCallLogPages).toHaveLength(2);
    expect(bigCallLogPages[0][0].take).toBe(500);
    expect(bigCallLogPages[0][0].where.id).toBeUndefined();
    expect(bigCallLogPages[1][0].where.id).toEqual({ gt: 'cl_0499' });
    expect(bigCallLogPages[1][0].take).toBe(500);

    // biz_big: 501 unique contactIds split across 2 contact.findMany chunks (500 + 1)
    const bigContactChunks = contactFindMany.mock.calls.filter((c: any) => c[0]?.where?.businessId === 'biz_big');
    expect(bigContactChunks).toHaveLength(2);
    expect(bigContactChunks[0][0].take).toBe(500);
    expect(bigContactChunks[1][0].take).toBe(1);

    // All visible IDs across both chunks reach callLog.groupBy
    const bigGroupCall = callLogGroupBy.mock.calls.find((c: any) => c[0]?.where?.businessId === 'biz_big');
    expect(bigGroupCall?.[0]?.where?.OR).toContainEqual({
      contactId: { in: ['c_0000', 'c_0499', 'c_0500'] },
    });

    // biz_empty: 0 linked callLogs -> contact.findMany never called for biz_empty; callLog.groupBy fails closed to caller's own contactless calls
    const emptyContactChunks = contactFindMany.mock.calls.filter((c: any) => c[0]?.where?.businessId === 'biz_empty');
    expect(emptyContactChunks).toHaveLength(0);
    const emptyGroupCall = callLogGroupBy.mock.calls.find((c: any) => c[0]?.where?.businessId === 'biz_empty');
    expect(emptyGroupCall?.[0]?.where).toEqual({
      businessId: 'biz_empty',
      contactId: null,
      callerId: 'u_staff',
    });
  });
});
