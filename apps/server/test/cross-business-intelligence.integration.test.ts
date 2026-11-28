/**
 * P313 FG-SEC-CROSS-BIZ-REV-ALS (D-100, D-133, D-331, D-334 Priority 1 / N-4):
 * Real-Postgres HTTP proof over GET /ai/intelligence/cross-business with real
 * AuthGuard, global TenantInterceptor (ALS), and Prisma tenant isolation extension:
 *
 * 1. Ambient ALS isolation: passing ?businessId=<bizA> installs bizA in ALS via
 *    TenantInterceptor; CrossBusinessIntelligenceService must switch ALS per
 *    membership via runWithTenant so bizB reports bizB's own rows, never bizA's.
 * 2. Per-business module-scope enforcement: a STAFF member with revenue='none',
 *    bookings='none', content='none', crm='read' on bizA and OWNER on bizB sees
 *    zero revenue/overdue/deal/quote/booking/content figures for bizA (across
 *    businesses[], benchmarks[], aggregated, and insights[]), while still seeing
 *    their own bizB OWNER figures and only D-133 visible contacts/tasks/calls on bizA.
 * 3. All-none STAFF member receives all-zero snapshot/aggregates/benchmarks and [].
 * 4. Unauthenticated request receives HTTP 401 (never 500).
 *
 * Fixture prefix: `v92u_` (registered in apps/server/test/helpers/fixture-prefixes.json).
 */
import 'reflect-metadata';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v92u_';
const HEADER = 'x-v92u-user';

const ID = {
  ownerBoth: `${P}owner_both`,
  staffMixed: `${P}staff_mixed`,
  staffNone: `${P}staff_none`,
  bizA: `${P}biz_a`,
  bizB: `${P}biz_b`,
  contactTeamA: `${P}c_team_a`,
  contactPrivA: `${P}c_priv_a`,
  contactTeamB: `${P}c_team_b`,
  taskTeamA: `${P}task_team_a`,
  taskPrivA: `${P}task_priv_a`,
  callTeamA: `${P}call_team_a`,
  callPrivA: `${P}call_priv_a`,
  invOverdueA: `${P}inv_overdue_a`,
  invPaidB: `${P}inv_paid_b`,
  serviceA: `${P}svc_a`,
  serviceB: `${P}svc_b`,
  bookingA: `${P}bk_a`,
  bookingB: `${P}bk_b`,
  contentA: `${P}cr_a`,
  contentB: `${P}cr_b`,
};

let db: typeof import('@keyflow/db').db;
let resetTenantContextProvider: (() => void) | null = null;
let app: import('@nestjs/common').INestApplication;

async function cleanup() {
  for (const sql of [
    `DELETE FROM call_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contact_tasks WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM content_requests WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM bookings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM services WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort */
    }
  }
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { TenantInterceptor } = await import('../src/core/tenant/tenant.interceptor');
  const { getCurrentBusinessId } = await import('../src/core/tenant/tenant-context');
  const { AiIntelligenceController } = await import('../src/modules/ai/ai-intelligence.controller');
  const { CrossBusinessIntelligenceService } = await import(
    '../src/modules/ai/cross-business-intelligence.service'
  );

  // Mirror apps/server/src/main.ts so the real Prisma ALS tenant-isolation extension is active.
  dbMod.setTenantContextProvider({ getCurrentBusinessId });
  resetTenantContextProvider = () => {
    dbMod.setTenantContextProvider({ getCurrentBusinessId: () => undefined });
  };

  const prismaService = new PrismaService();
  await prismaService.onModuleInit();

  const moduleRef = await Test.createTestingModule({
    controllers: [AiIntelligenceController],
    providers: [
      { provide: PrismaService, useValue: prismaService },
      CrossBusinessIntelligenceService,
      AuthGuard,
      { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  app.use((req: any, _res: any, next: () => void) => {
    const uid = req.headers[HEADER];
    if (typeof uid === 'string' && uid.trim()) {
      req.user = { id: uid.trim(), role: 'USER' };
    }
    next();
  });
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  await app.init();

  await cleanup();

  await db.user.createMany({
    data: [
      { id: ID.ownerBoth, email: `${P}owner_both@test.local`, name: 'Owner Both', role: 'USER' },
      { id: ID.staffMixed, email: `${P}staff_mixed@test.local`, name: 'Staff Mixed', role: 'USER' },
      { id: ID.staffNone, email: `${P}staff_none@test.local`, name: 'Staff None', role: 'USER' },
    ],
  });

  await db.business.createMany({
    data: [
      { id: ID.bizA, name: 'P313 Alpha Corp', slug: `${P}alpha`, ownerId: ID.ownerBoth },
      { id: ID.bizB, name: 'P313 Beta Studio', slug: `${P}beta`, ownerId: ID.ownerBoth },
    ],
  });

  await db.membership.createMany({
    data: [
      { userId: ID.ownerBoth, businessId: ID.bizA, role: 'OWNER' },
      { userId: ID.ownerBoth, businessId: ID.bizB, role: 'OWNER' },
      {
        userId: ID.staffMixed,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { crm: 'read', revenue: 'none', bookings: 'none', content: 'none' },
      },
      { userId: ID.staffMixed, businessId: ID.bizB, role: 'OWNER' },
      {
        userId: ID.staffNone,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { crm: 'none', revenue: 'none', bookings: 'none', content: 'none' },
      },
    ],
  });

  await db.contact.createMany({
    data: [
      {
        id: ID.contactTeamA,
        businessId: ID.bizA,
        firstName: 'Team',
        lastName: 'Alpha',
        visibility: 'TEAM',
        ownerId: ID.ownerBoth,
      },
      {
        id: ID.contactPrivA,
        businessId: ID.bizA,
        firstName: 'SecretPriv',
        lastName: 'Alpha',
        visibility: 'PRIVATE',
        ownerId: ID.ownerBoth,
      },
      {
        id: ID.contactTeamB,
        businessId: ID.bizB,
        firstName: 'Team',
        lastName: 'Beta',
        visibility: 'TEAM',
        ownerId: ID.ownerBoth,
      },
    ],
  });

  await db.contactTask.createMany({
    data: [
      {
        id: ID.taskTeamA,
        businessId: ID.bizA,
        contactId: ID.contactTeamA,
        title: 'Team follow up',
        status: 'OPEN',
      },
      {
        id: ID.taskPrivA,
        businessId: ID.bizA,
        contactId: ID.contactPrivA,
        title: 'Private contact task',
        status: 'COMPLETED',
      },
    ],
  });

  await db.callLog.createMany({
    data: [
      {
        id: ID.callTeamA,
        businessId: ID.bizA,
        contactId: ID.contactTeamA,
        callerId: ID.ownerBoth,
        completedAt: new Date(),
      },
      {
        id: ID.callPrivA,
        businessId: ID.bizA,
        contactId: ID.contactPrivA,
        callerId: ID.ownerBoth,
        completedAt: new Date(),
      },
    ],
  });

  await db.invoice.createMany({
    data: [
      {
        id: ID.invOverdueA,
        businessId: ID.bizA,
        contactId: ID.contactTeamA,
        invoiceNumber: `${P}INV-A1`,
        status: 'OVERDUE',
        total: 84600,
        subtotal: 84600,
      },
      {
        id: ID.invPaidB,
        businessId: ID.bizB,
        contactId: ID.contactTeamB,
        invoiceNumber: `${P}INV-B1`,
        status: 'PAID',
        total: 2500,
        subtotal: 2500,
      },
    ],
  });

  await db.service.createMany({
    data: [
      { id: ID.serviceA, businessId: ID.bizA, name: 'Alpha Consult', price: 100, duration: 60 },
      { id: ID.serviceB, businessId: ID.bizB, name: 'Beta Consult', price: 100, duration: 60 },
    ],
  });

  const tomorrow = new Date(Date.now() + 86_400_000);
  const tomorrowEnd = new Date(tomorrow.getTime() + 3_600_000);
  await db.booking.createMany({
    data: [
      {
        id: ID.bookingA,
        businessId: ID.bizA,
        contactId: ID.contactTeamA,
        serviceId: ID.serviceA,
        startTime: tomorrow,
        endTime: tomorrowEnd,
        status: 'CONFIRMED',
      },
      {
        id: ID.bookingB,
        businessId: ID.bizB,
        contactId: ID.contactTeamB,
        serviceId: ID.serviceB,
        startTime: tomorrow,
        endTime: tomorrowEnd,
        status: 'CONFIRMED',
      },
    ],
  });

  await db.contentRequest.createMany({
    data: [
      {
        id: ID.contentA,
        businessId: ID.bizA,
        requestedBy: ID.ownerBoth,
        source: 'user_request',
        status: 'DELIVERED',
        contentTypes: ['blog_post'],
        businessGoal: 'Grow Alpha',
      },
      {
        id: ID.contentB,
        businessId: ID.bizB,
        requestedBy: ID.ownerBoth,
        source: 'user_request',
        status: 'DELIVERED',
        contentTypes: ['social_post'],
        businessGoal: 'Grow Beta',
      },
    ],
  });
}, 60_000);

afterAll(async () => {
  try {
    await cleanup();
    if (app) await app.close();
  } finally {
    resetTenantContextProvider?.();
  }
});

describe('P313 FG-SEC-CROSS-BIZ-REV-ALS: GET /ai/intelligence/cross-business (real Postgres)', () => {
  it('P313-01: unauthenticated request returns HTTP 401 (never 500)', async () => {
    const res = await request(app.getHttpServer()).get('/ai/intelligence/cross-business');
    expect(res.status).toBe(401);
  });

  it('P313-02: ambient ?businessId=<bizA> ALS context never corrupts bizB metrics with bizA rows', async () => {
    const res = await request(app.getHttpServer())
      .get(`/ai/intelligence/cross-business?businessId=${ID.bizA}`)
      .set(HEADER, ID.ownerBoth);

    expect(res.status).toBe(200);
    const bizA = res.body.businesses.find((b: any) => b.businessId === ID.bizA);
    const bizB = res.body.businesses.find((b: any) => b.businessId === ID.bizB);
    expect(bizA).toBeDefined();
    expect(bizB).toBeDefined();

    expect(bizA.totalRevenue).toBe(84600);
    expect(bizA.contactCount).toBe(2);
    expect(bizA.overdueInvoiceCount).toBe(1);

    // Without runWithTenant per membership, ambient ALS overwrites bizB's queries with bizA (84600 & 2 contacts).
    expect(bizB.totalRevenue).toBe(2500);
    expect(bizB.contactCount).toBe(1);
    expect(bizB.overdueInvoiceCount).toBe(0);
    expect(bizB.paidInvoiceCount).toBe(1);
    expect(res.body.aggregated.totalRevenue).toBe(87100);
  });

  it('P313-03: STAFF with revenue=none/bookings=none/content=none/crm=read on bizA and OWNER on bizB sees zero bizA restricted metrics, D-133 contact visibility on bizA, and full bizB metrics', async () => {
    const res = await request(app.getHttpServer())
      .get('/ai/intelligence/cross-business')
      .set(HEADER, ID.staffMixed);

    expect(res.status).toBe(200);
    const bizA = res.body.businesses.find((b: any) => b.businessId === ID.bizA);
    const bizB = res.body.businesses.find((b: any) => b.businessId === ID.bizB);
    expect(bizA).toBeDefined();
    expect(bizB).toBeDefined();

    // bizA restricted modules zeroed
    expect(bizA.totalRevenue).toBe(0);
    expect(bizA.invoiceCount).toBe(0);
    expect(bizA.overdueInvoiceCount).toBe(0);
    expect(bizA.totalOverdueAmount).toBe(0);
    expect(bizA.bookingCount).toBe(0);
    expect(bizA.upcomingBookingCount).toBe(0);
    expect(bizA.contentRequestCount).toBe(0);
    expect(bizA.contentDeliveredCount).toBe(0);

    // bizA CRM respects D-133 contact visibility (excludes ownerBoth's PRIVATE contact, task, and call)
    expect(bizA.contactCount).toBe(1);
    expect(bizA.taskCount).toBe(1);
    expect(bizA.completedTaskCount).toBe(0);
    expect(bizA.callCount).toBe(1);

    // bizB OWNER retains full visibility
    expect(bizB.totalRevenue).toBe(2500);
    expect(bizB.paidInvoiceCount).toBe(1);
    expect(bizB.bookingCount).toBe(1);
    expect(bizB.contentDeliveredCount).toBe(1);

    // Aggregated, benchmarks, and insights never leak bizA's $84,600 revenue/overdue or distort averages
    expect(res.body.aggregated.totalRevenue).toBe(2500);
    expect(res.body.aggregated.avgCollectionRate).toBe(1);
    expect(res.body.aggregated.totalBookings).toBe(1);
    expect(res.body.aggregated.totalContentDelivered).toBe(1);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('84600');
    expect(serialized).not.toContain('84,600');
    expect(res.body.insights.some((i: string) => i.includes('overdue'))).toBe(false);
    expect(res.body.insights.some((i: string) => i.includes('no content requests'))).toBe(false);
  });

  it('P313-04: STAFF with all-none scopes on bizA receives zeroed snapshot, zero aggregates/benchmarks, and empty insights', async () => {
    const res = await request(app.getHttpServer())
      .get('/ai/intelligence/cross-business')
      .set(HEADER, ID.staffNone);

    expect(res.status).toBe(200);
    expect(res.body.businesses).toHaveLength(1);
    const bizA = res.body.businesses[0];
    expect(bizA.totalRevenue).toBe(0);
    expect(bizA.contactCount).toBe(0);
    expect(bizA.taskCount).toBe(0);
    expect(bizA.callCount).toBe(0);
    expect(bizA.bookingCount).toBe(0);
    expect(bizA.contentRequestCount).toBe(0);
    expect(res.body.aggregated).toEqual({
      totalRevenue: 0,
      totalContacts: 0,
      totalDeals: 0,
      totalBookings: 0,
      totalContentDelivered: 0,
      avgCollectionRate: 0,
      avgDealSize: 0,
    });
    expect(Array.isArray(res.body.benchmarks)).toBe(true);
    expect(res.body.benchmarks.length).toBeGreaterThan(0);
    for (const bench of res.body.benchmarks) {
      expect(bench).toMatchObject({ userAvg: 0, userMax: 0, userMin: 0, userMedian: 0 });
    }
    expect(res.body.insights).toEqual([]);
  });
});
