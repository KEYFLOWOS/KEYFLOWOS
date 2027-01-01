/**
 * CATALOG-GAPS (FU-L-064, RND-N-JOURNEYS-RED-18 section 6 packet 1; journey B2): a service's staff, against a REAL
 * database. RND-N section 3.3: B2 fills a staff member in Schedule > Services > New service and reads it back from
 * the service's Edit, and nothing wrote the service-to-staff link (site/public-service-booking-info.ts said so). The
 * link table (_ServiceToStaffMember) does not check that both rows belong to one business (review PBSI-SEC F1), so the
 * write checks it: every staff id must be a live staff member of the service's own business, or the write is a 400
 * that changes nothing.
 *
 * Cases (RED-BEFORE: each fails at the base, where staffIds is dropped and the list read carries no staff):
 *   SSL-01: POST /bookings/businesses/:b/services with staffIds stores the link; the owner's list read names the
 *           service's staff ids (Schedule > Services' Edit reads them there after a reload).
 *   SSL-02: a create naming another business's staff member, an unknown id or a deleted staff member is a 400, and
 *           no service is stored.
 *   SSL-03: PATCH (bookings and catalog routes) with staffIds replaces the link; [] clears it; a PATCH without
 *           staffIds leaves it as it is.
 *   SSL-04: a PATCH naming another business's staff member is a 400 and the stored link is unchanged.
 *   SSL-05: staffIds that are not a list of ids (a string, a number in the list, an empty id, too many) are a 400.
 *   SSL-06: the list read names only live staff of the business: a deleted staff member and another business's staff
 *           member linked by a raw row (the table allows it) are not named.
 *
 * Fixtures: prefix `v64o_` (registered in test/helpers/fixture-prefixes.json); hard-deleted by raw SQL with
 * sqlLikePrefix() in beforeAll and afterAll. Collaborators off the route are stubbed as in
 * service-deposit-settings.integration.test.ts.
 */
import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { db } from '@keyflow/db';
import { configureNestApp } from '../src/app-bootstrap';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AuthGuard } from '../src/core/auth/auth.guard';
import { BusinessGuard } from '../src/core/auth/business.guard';
import { ModuleScopeGuard } from '../src/core/auth/module-scope.guard';
import { PlanLimitGuard } from '../src/modules/subscriptions/plan-limit.guard';
import { PublicRateLimitGuard } from '../src/core/guards/public-rate-limit.guard';
import { HoneypotGuard } from '../src/core/guards/honeypot.guard';
import { TeamAuditInterceptor } from '../src/core/interceptors/team-audit.interceptor';
import { REDIS_CLIENT } from '../src/core/redis/redis.constants';
import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Request, Response, NextFunction } from 'express';
import { SubscriptionsService } from '../src/modules/subscriptions/subscriptions.service';
import { CatalogController } from '../src/modules/catalog/catalog.controller';
import { CatalogService } from '../src/modules/catalog/catalog.service';
import { BookingsController } from '../src/modules/bookings/bookings.controller';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { BookingWaitlistService } from '../src/modules/bookings/booking-waitlist.service';
import { CalendarService } from '../src/modules/bookings/calendar.service';
import { BookingOptimizerService } from '../src/modules/bookings/booking-optimizer.service';
import { CommerceService } from '../src/modules/commerce/commerce.service';
import { CommerceStatsService } from '../src/modules/commerce/commerce-stats.service';
import { InvoiceWorkflowService } from '../src/modules/commerce/invoice-workflow.service';
import { RevenueAttributionService } from '../src/modules/commerce/revenue-attribution.service';
import { RevenuePostingService } from '../src/modules/finance/revenue-posting.service';
import { PostingService } from '../src/modules/finance/posting.service';
import { AccountingPeriodService } from '../src/modules/finance/accounting-period.service';
import { ChartOfAccountsSeederService } from '../src/modules/finance/chart-of-accounts-seeder.service';
import { ExpensePostingService } from '../src/modules/finance/expense-posting.service';
import { TransactionalEmailService } from '../src/modules/notifications/transactional-email.service';
import { PublicEventsService } from '../src/modules/public-events/public-events.service';
import { TimelineService } from '../src/modules/timeline/timeline.service';
import { CrmService } from '../src/modules/crm/crm.service';
import { PresenceOverviewService } from '../src/modules/site/presence/presence-overview.service';
import { PresenceService } from '../src/modules/site/presence/presence.service';
import { RevenueActionService } from '../src/modules/commerce/revenue-action.service';
import { StoreOrderService } from '../src/modules/site/store-order.service';
import { PresenceStatsService } from '../src/modules/public-events/presence-stats.service';
import { sqlLikePrefix } from './helpers/sql-like.js';

const P = 'v64o_';
const HEADER = 'x-v64o-user';

const ID = {
  owner: `${P}owner`,
  otherOwner: `${P}other_owner`,
  biz: `${P}biz`,
  bizOther: `${P}biz_other`,
  contact: `${P}contact`,
  staffA1: `${P}staff_a1`,
  staffA2: `${P}staff_a2`,
  staffGone: `${P}staff_gone`,
  staffOther: `${P}staff_other`,
};

async function cleanup() {
  await db.$executeRawUnsafe(`DELETE FROM "_ServiceToStaffMember" WHERE "A" IN (SELECT id FROM services WHERE business_id LIKE ${sqlLikePrefix(P)})`);
  await db.$executeRawUnsafe(`DELETE FROM services WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM staff_members WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM memberships WHERE id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
}

async function linkedStaff(serviceId: string): Promise<string[]> {
  const row = await db.service.findUniqueOrThrow({ where: { id: serviceId }, select: { staff: { select: { id: true } } } });
  return row.staff.map((s) => s.id).sort();
}

describe('CATALOG-GAPS (FU-L-064, journey B2): a service\'s staff link', () => {
  let app: INestApplication;
  let redis: Redis;

  beforeAll(async () => {
    await cleanup();

    await db.user.createMany({
      data: [
        { id: ID.owner, email: `${P}owner@test.local`, name: 'v64o Owner', role: 'USER' },
        { id: ID.otherOwner, email: `${P}other@test.local`, name: 'v64o Other', role: 'USER' },
      ],
    });
    await db.business.createMany({
      data: [
        { id: ID.biz, name: 'v64o Studio', slug: `${P}studio`, ownerId: ID.owner, currency: 'TTD' },
        { id: ID.bizOther, name: 'v64o Other Biz', slug: `${P}other`, ownerId: ID.otherOwner, currency: 'TTD' },
      ],
    });
    await db.membership.createMany({
      data: [
        { id: `${P}m_owner`, businessId: ID.biz, userId: ID.owner, role: 'OWNER' },
        { id: `${P}m_other`, businessId: ID.bizOther, userId: ID.otherOwner, role: 'OWNER' },
      ],
    });
    await db.staffMember.createMany({
      data: [
        { id: ID.staffA1, businessId: ID.biz, name: 'Kerry' },
        { id: ID.staffA2, businessId: ID.biz, name: 'Lee' },
        { id: ID.staffGone, businessId: ID.biz, name: 'Gone', deletedAt: new Date() },
        { id: ID.staffOther, businessId: ID.bizOther, name: 'Not yours' },
      ],
    });

    const IORedis = (await import('ioredis')).default;
    redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 2, lazyConnect: false });

    const prismaStub = { client: db } as unknown as PrismaService;
    const offRoute = {};
    const crmStub = {
      findOrCreateContact: async () => ({ id: ID.contact, firstName: 'Ada', lastName: 'Deposit', email: `${P}ada@test.local` }),
      logContactEvent: async () => null,
    };

    const ref = await Test.createTestingModule({
      controllers: [CatalogController, BookingsController],
      providers: [
        { provide: PrismaService, useValue: prismaStub },
        AuthGuard,
        BusinessGuard,
        ModuleScopeGuard,
        PlanLimitGuard,
        PublicRateLimitGuard,
        HoneypotGuard,
        TeamAuditInterceptor,
        { provide: REDIS_CLIENT, useValue: redis },
        CatalogService,
        BookingsService,
        CommerceService,
        InvoiceWorkflowService,
        RevenuePostingService,
        PostingService,
        AccountingPeriodService,
        ChartOfAccountsSeederService,
        PresenceOverviewService,
        { provide: ExpensePostingService, useValue: { onProductSold: async () => null } },
        { provide: EventEmitter2, useValue: { emit: () => true, emitAsync: async () => [] } },
        { provide: CrmService, useValue: crmStub },
        { provide: SubscriptionsService, useValue: { checkLimit: async () => ({ allowed: true }) } },
        { provide: CommerceStatsService, useValue: { invalidateCache: () => undefined } },
        { provide: RevenueAttributionService, useValue: { record: async () => undefined } },
        { provide: TransactionalEmailService, useValue: { send: async () => undefined } },
        { provide: PublicEventsService, useValue: { logStorefrontEvent: async () => undefined, backstitchVisitor: async () => undefined } },
        { provide: TimelineService, useValue: { recordEvent: async () => null } },
        { provide: BookingWaitlistService, useValue: offRoute },
        { provide: CalendarService, useValue: { syncBookingToCalendar: async () => null } },
        { provide: BookingOptimizerService, useValue: offRoute },
        { provide: PresenceService, useValue: { getSectionCompleteness: async () => ({ total: 5, completed: 5, sections: [] }) } },
        { provide: RevenueActionService, useValue: offRoute },
        { provide: StoreOrderService, useValue: offRoute },
        { provide: Symbol.for('KEYFLOWOS.PORT.STORE_ORDER'), useExisting: StoreOrderService },
        { provide: PresenceStatsService, useValue: offRoute },
      ],
    }).compile();

    app = ref.createNestApplication();
    app.use(async (req: Request & { user?: { id: string; email: string; role: string } }, _res: Response, next: NextFunction) => {
      const header = req.headers[HEADER];
      const id = typeof header === 'string' ? header : undefined;
      if (id && id.startsWith(P)) {
        const found = await db.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
        if (found) req.user = { id: found.id, email: found.email, role: found.role };
      }
      next();
    });
    configureNestApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (redis) await redis.quit().catch(() => undefined);
    await cleanup();
  });

  const http = () => request(app.getHttpServer());
  const createService = (body: Record<string, unknown>) =>
    http().post(`/bookings/businesses/${ID.biz}/services`).set(HEADER, ID.owner).send(body);
  const patchBookings = (serviceId: string, body: Record<string, unknown>) =>
    http().patch(`/bookings/businesses/${ID.biz}/services/${serviceId}`).set(HEADER, ID.owner).send(body);
  const patchCatalog = (serviceId: string, body: Record<string, unknown>) =>
    http().patch(`/catalog/businesses/${ID.biz}/services/${serviceId}`).set(HEADER, ID.owner).send(body);
  const listServices = async () => {
    const res = await http().get(`/bookings/businesses/${ID.biz}/services`).set(HEADER, ID.owner);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as Array<{ id: string; name: string; staffIds?: string[] }>;
  };
  const servicesNamed = (name: string) => db.service.count({ where: { businessId: ID.biz, name } });

  it('[SSL-01] RED-BEFORE: a create with staffIds stores the link, and the list read names the service\'s staff', async () => {
    const res = await createService({ name: `${P}Haircut`, duration: 45, price: 120, staffIds: [ID.staffA1] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(await linkedStaff(res.body.id)).toEqual([ID.staffA1]);
    const listed = (await listServices()).find((s) => s.id === res.body.id);
    expect(listed?.staffIds).toEqual([ID.staffA1]);
  });

  it('[SSL-02] RED-BEFORE: another business\'s staff member, an unknown id or a deleted staff member is a 400 and nothing is stored', async () => {
    const cases: Array<[string, string[]]> = [
      ['another business', [ID.staffA1, ID.staffOther]],
      ['unknown id', [`${P}nobody`]],
      ['deleted staff', [ID.staffGone]],
    ];
    for (const [label, staffIds] of cases) {
      const name = `${P}refused ${label}`;
      const res = await createService({ name, duration: 30, price: 50, staffIds });
      expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(400);
      expect(await servicesNamed(name), `${label}: no service stored`).toBe(0);
    }
  });

  it('[SSL-03] RED-BEFORE: a PATCH with staffIds replaces the link, [] clears it, and a PATCH without staffIds keeps it', async () => {
    const created = await createService({ name: `${P}Colour`, duration: 60, price: 200 });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(await linkedStaff(created.body.id)).toEqual([]);

    const both = await patchBookings(created.body.id, { staffIds: [ID.staffA1, ID.staffA2] });
    expect(both.status, JSON.stringify(both.body)).toBe(200);
    expect(await linkedStaff(created.body.id)).toEqual([ID.staffA1, ID.staffA2].sort());

    const untouched = await patchBookings(created.body.id, { price: 210 });
    expect(untouched.status, JSON.stringify(untouched.body)).toBe(200);
    expect(await linkedStaff(created.body.id)).toEqual([ID.staffA1, ID.staffA2].sort());

    const viaCatalog = await patchCatalog(created.body.id, { staffIds: [ID.staffA2] });
    expect(viaCatalog.status, JSON.stringify(viaCatalog.body)).toBe(200);
    expect(await linkedStaff(created.body.id)).toEqual([ID.staffA2]);

    const cleared = await patchBookings(created.body.id, { staffIds: [] });
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    expect(await linkedStaff(created.body.id)).toEqual([]);
  });

  it('[SSL-04] RED-BEFORE: a PATCH naming another business\'s staff member is a 400 and the link is unchanged', async () => {
    const created = await createService({ name: `${P}Trim`, duration: 20, price: 60, staffIds: [ID.staffA1] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    for (const patch of [patchBookings, patchCatalog]) {
      const res = await patch(created.body.id, { staffIds: [ID.staffOther] });
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(await linkedStaff(created.body.id)).toEqual([ID.staffA1]);
    }
  });

  it('[SSL-05] RED-BEFORE: staffIds that are not a list of ids are a 400', async () => {
    const bad: Array<[string, unknown]> = [
      ['a string', ID.staffA1],
      ['a number in the list', [1]],
      ['an empty id', ['']],
      ['too many', Array.from({ length: 201 }, (_, i) => `${P}s${i}`)],
    ];
    for (const [label, staffIds] of bad) {
      const name = `${P}malformed ${label}`;
      const res = await createService({ name, duration: 30, price: 50, staffIds });
      expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(400);
      expect(await servicesNamed(name), `${label}: no service stored`).toBe(0);
    }
  });

  it('[SSL-06] RED-BEFORE: the list read names only live staff of the business', async () => {
    const created = await createService({ name: `${P}Shave`, duration: 15, price: 40, staffIds: [ID.staffA1] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    // The link table checks no business (PBSI-SEC F1): rows written around the route are not named by the read.
    await db.$executeRawUnsafe(
      `INSERT INTO "_ServiceToStaffMember" ("A", "B") VALUES ($1, $2), ($1, $3)`,
      created.body.id,
      ID.staffOther,
      ID.staffGone,
    );
    const listed = (await listServices()).find((s) => s.id === created.body.id);
    expect(listed?.staffIds).toEqual([ID.staffA1]);
  });
});
