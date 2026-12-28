/**
 * RR-UNDO-DURABLE (V1-72, D-65, D-89, D-102, SEC-V42-1, SEC-V42B-2):
 * Real-PostgreSQL integration suite proving that KEY undo records live durably
 * in `key_undoable_actions` with business scoping and cross-instance atomic
 * claiming instead of an in-process Map/Set.
 *
 * Cases:
 *  UD-01 Cross-instance durability: registerAction on UndoService instance 1
 *        is visible and undoable via canUndo() on a separate UndoService
 *        instance 2 sharing the same PostgreSQL database.
 *  UD-02 Cross-instance atomic race: two distinct UndoService instances racing
 *        undo(id) execute the undo writer exactly once; one returns success
 *        and the other returns { success: false }.
 *  UD-03 Expired record refusal: a record whose expires_at is in the past is
 *        refused by canUndo(), excluded from getRecentActions(), and refused
 *        by undo().
 *  UD-04 Tenant isolation + negative control: business B cannot read or undo
 *        business A's durable undo record (404), while business A can.
 *  UD-05 D-65 booking deposit preservation: undoing an AI-created PENDING
 *        booking with a paid deposit cancels the booking while keeping
 *        paymentStatus === 'DEPOSIT_PAID' and writing zero
 *        `booking.deposit_forfeited` contact events.
 *  UD-06 Async GET /ai/businesses/:businessId/agent/undo returns canUndo: true
 *        for a live durable record after canUndo() became async.
 *  UD-07 Writer failure releases the durable DB claim so a subsequent retry
 *        from a sibling instance succeeds.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NotFoundException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, ModuleRef } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72j_';
const HEADER = 'x-v72j-user';

const ID = {
  ownerA: `${P}ownerA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  contactA: `${P}contactA`,
  serviceA: `${P}serviceA`,
  staffA: `${P}staffA`,
  bookingDeposit: `${P}booking_dep`,
  depositInvoice: `${P}inv_dep`,
  depositPayment: `${P}pay_dep`,
};

const OFF_BOUNDARY = new Set([
  'AgentStateMachineService',
  'AgentBusService',
  'PatternDetectorService',
  'CalendarIntelligenceService',
  'DocumentIntelligenceService',
  'SemanticMemoryService',
  'SubscriptionsService',
  'CatalogService',
  'PublicEventsService',
  'CalendarService',
  'BookingNotificationsService',
  'KeyCortexService',
  'CrmService',
  'CommerceService',
  'RevenueAttributionService',
  'TransactionalEmailService',
  'BookingWaitlistService',
  'DispatchProfileService',
]);

interface EmittedEvent {
  name: string;
  payload: unknown;
}

const emitted: EmittedEvent[] = [];
const recorder = {
  emit: (name: string, payload: unknown) => {
    emitted.push({ name, payload });
    return true;
  },
  emitAsync: async () => [],
  on: () => undefined,
  off: () => undefined,
  once: () => undefined,
  removeListener: () => undefined,
};

let db: {
  $executeRawUnsafe: (sql: string, ...values: unknown[]) => Promise<number>;
  $disconnect: () => Promise<void>;
  user: { create: (args: unknown) => Promise<unknown>; findUnique: (args: unknown) => Promise<unknown> };
  business: { create: (args: unknown) => Promise<unknown> };
  membership: { create: (args: unknown) => Promise<unknown> };
  contact: { create: (args: unknown) => Promise<unknown> };
  service: { create: (args: unknown) => Promise<unknown> };
  staffMember: { create: (args: unknown) => Promise<unknown> };
  invoice: { create: (args: unknown) => Promise<unknown> };
  payment: { create: (args: unknown) => Promise<unknown> };
  booking: {
    create: (args: unknown) => Promise<unknown>;
    findUnique: (args: unknown) => Promise<{ id: string; status: string; paymentStatus: string } | null>;
  };
  contactEvent: {
    findMany: (args: unknown) => Promise<Array<{ id: string; type: string }>>;
  };
  keyUndoableAction: {
    findUnique: (args: unknown) => Promise<{ id: string; undoneAt: Date | null; undoneBy: string | null } | null>;
    update: (args: unknown) => Promise<unknown>;
  };
};
let app: INestApplication;
let prismaService: unknown;
let executionLogService: unknown;
let moduleRef: ModuleRef;
let undoInstance1: InstanceType<typeof import('../src/modules/ai/undo.service').UndoService>;
let undoInstance2: InstanceType<typeof import('../src/modules/ai/undo.service').UndoService>;
let bookingsService: InstanceType<typeof import('../src/modules/bookings/bookings.service').BookingsService>;
let UndoServiceCtor: typeof import('../src/modules/ai/undo.service').UndoService;
let commerceUndoMock: ReturnType<typeof vi.fn>;

async function cleanup() {
  if (!db) return;
  for (const sql of [
    `DELETE FROM key_undoable_actions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_execution_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contact_events WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM bookings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payments WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM services WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM staff_members WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch (err: unknown) {
      // Tables may have zero matching rows; surface only unexpected cleanup errors via console.warn
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('does not exist')) {
        console.warn(`[v72j_ cleanup] ${msg}`);
      }
    }
  }
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  const tenantMod = await import('../src/core/tenant/tenant-context');
  dbMod.setTenantContextProvider({ getCurrentBusinessId: tenantMod.getCurrentBusinessId });

  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { TenantInterceptor } = await import('../src/core/tenant/tenant.interceptor');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { CrmRateLimitGuard } = await import('../src/modules/crm/guards/rate-limit.guard');
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { AgentController } = await import('../src/modules/ai/agent.controller');
  const { UndoService } = await import('../src/modules/ai/undo.service');
  const { AiExecutionLogService } = await import('../src/modules/ai/ai-execution-log.service');
  const { CommerceService } = await import('../src/modules/commerce/commerce.service');
  const { BookingsService } = await import('../src/modules/bookings/bookings.service');
  const { TimelineService } = await import('../src/modules/timeline/timeline.service');

  UndoServiceCtor = UndoService;
  commerceUndoMock = vi.fn().mockImplementation(async (invoiceId: string) => ({
    id: invoiceId,
    status: 'reverted_to_draft',
  }));

  const modRef = await Test.createTestingModule({
    controllers: [AgentController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      CrmRateLimitGuard,
      AiExecutionLogService,
      UndoService,
      BookingsService,
      { provide: TimelineService, useValue: { logEvent: vi.fn().mockResolvedValue(undefined) } },
      { provide: CommerceService, useValue: { undoInvoice: commerceUndoMock } },
      { provide: EventEmitter2, useValue: recorder },
      { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    ],
  })
    .useMocker((token) => {
      const name = typeof token === 'function' ? token.name : String(token);
      if (OFF_BOUNDARY.has(name)) {
        return new Proxy(
          {},
          {
            get: (_target, prop) => {
              if (prop === 'then' || typeof prop === 'symbol') return undefined;
              return vi.fn();
            },
          },
        );
      }
      throw new Error(`Unexpected unresolved dependency in key-undo-durable test: ${name}`);
    })
    .compile();

  app = modRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  const ps = modRef.get(PrismaService);
  prismaService = ps;
  db = ps.client as unknown as typeof db;
  executionLogService = modRef.get(AiExecutionLogService);
  moduleRef = modRef.get(ModuleRef);
  undoInstance1 = modRef.get(UndoService);
  bookingsService = modRef.get(BookingsService);

  // Separate UndoService instance backed by the exact same Postgres DB (simulating restart/replica)
  undoInstance2 = new UndoServiceCtor(
    prismaService as never,
    recorder as never,
    executionLogService as never,
    moduleRef,
  );

  // Lightweight test auth middleware reading x-v72j-user
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.use(
    async (
      req: { headers: Record<string, string | string[] | undefined>; user?: unknown },
      _res: unknown,
      next: () => void,
    ) => {
      const uid = req.headers[HEADER];
      if (typeof uid === 'string' && uid.length > 0) {
        const user = await db.user.findUnique({
          where: { id: uid },
          select: { id: true, email: true, role: true },
        });
        if (user) req.user = user;
      }
      next();
    },
  );

  await app.init();
  await cleanup();

  await db.user.create({
    data: { id: ID.ownerA, email: `${P}ownerA@example.test`, name: 'Owner A', role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.ownerB, email: `${P}ownerB@example.test`, name: 'Owner B', role: 'USER' },
  });
  await db.business.create({
    data: { id: ID.bizA, name: 'V72J Biz A', slug: `${P}biza`, ownerId: ID.ownerA, currency: 'TTD' },
  });
  await db.business.create({
    data: { id: ID.bizB, name: 'V72J Biz B', slug: `${P}bizb`, ownerId: ID.ownerB, currency: 'TTD' },
  });
  await db.membership.create({
    data: { userId: ID.ownerA, businessId: ID.bizA, role: 'OWNER' },
  });
  await db.membership.create({
    data: { userId: ID.ownerB, businessId: ID.bizB, role: 'OWNER' },
  });
  await db.contact.create({
    data: {
      id: ID.contactA,
      businessId: ID.bizA,
      firstName: 'Ada',
      lastName: 'Deposit',
      email: `${P}ada@example.test`,
      status: 'CLIENT',
    },
  });
  await db.service.create({
    data: {
      id: ID.serviceA,
      businessId: ID.bizA,
      name: 'Consultation',
      duration: 60,
      price: 500,
    },
  });
  await db.staffMember.create({
    data: {
      id: ID.staffA,
      businessId: ID.bizA,
      name: 'Staff Member A',
    },
  });
}, 60_000);

afterAll(async () => {
  await cleanup();
  if (app) await app.close();
}, 30_000);

describe('RR-UNDO-DURABLE (V1-72): durable key_undoable_actions storage and atomic claim', () => {
  it('UD-01: registerAction on instance 1 is durable and undoable via canUndo() on a separate instance 2 over the same database', async () => {
    const undoId = await undoInstance1.registerAction({
      businessId: ID.bizA,
      actionType: 'commerce_send_invoice',
      entityType: 'invoice',
      entityId: `${P}inv_ud01`,
      originalPayload: { status: 'DRAFT' },
    });

    const checkFromReplica = await undoInstance2.canUndo(undoId, ID.bizA);
    expect(checkFromReplica.canUndo).toBe(true);
    expect(checkFromReplica.action?.id).toBe(undoId);
    expect(checkFromReplica.action?.businessId).toBe(ID.bizA);
  });

  it('UD-02: two distinct UndoService instances racing undo(id) run the writer exactly once', async () => {
    const entityId = `${P}inv_ud02`;
    const undoId = await undoInstance1.registerAction({
      businessId: ID.bizA,
      actionType: 'commerce_send_invoice',
      entityType: 'invoice',
      entityId,
      originalPayload: { status: 'DRAFT' },
    });

    let writerCalls = 0;
    commerceUndoMock.mockImplementation(async (id: string) => {
      writerCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 120));
      return { id, status: 'reverted_to_draft' };
    });

    const [res1, res2] = await Promise.all([
      undoInstance1.undo(undoId, ID.ownerA, ID.bizA),
      undoInstance2.undo(undoId, ID.ownerA, ID.bizA),
    ]);

    expect(writerCalls).toBe(1);
    const successes = [res1, res2].filter((r) => r.success);
    const failures = [res1, res2].filter((r) => !r.success);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].message).toBe('Action already undone');

    const persisted = await db.keyUndoableAction.findUnique({ where: { id: undoId } });
    expect(persisted?.undoneAt).not.toBeNull();
    expect(persisted?.undoneBy).toBe(ID.ownerA);
  });

  it('UD-03: an expired record is refused by canUndo, omitted from getRecentActions, and refused by undo', async () => {
    const undoId = await undoInstance1.registerAction({
      businessId: ID.bizA,
      actionType: 'commerce_send_invoice',
      entityType: 'invoice',
      entityId: `${P}inv_ud03`,
      originalPayload: {},
    });

    // Expire the row in Postgres (simulating 5-minute window elapsed)
    const past = new Date(Date.now() - 60_000);
    await db.keyUndoableAction.update({
      where: { id: undoId },
      data: { expiresAt: past },
    });

    const check = await undoInstance2.canUndo(undoId, ID.bizA);
    expect(check).toMatchObject({ canUndo: false, reason: 'Undo window expired (5 minutes)' });

    const recent = await undoInstance2.getRecentActions(ID.bizA);
    expect(recent.some((a) => a.id === undoId)).toBe(false);

    commerceUndoMock.mockClear();
    const res = await undoInstance2.undo(undoId, ID.ownerA, ID.bizA);
    expect(res.success).toBe(false);
    expect(res.message).toBe('Undo window expired (5 minutes)');
    expect(commerceUndoMock).not.toHaveBeenCalled();
  });

  it('UD-04: business B cannot read or undo business A record (negative control: business A can)', async () => {
    const undoId = await undoInstance1.registerAction({
      businessId: ID.bizA,
      actionType: 'commerce_send_invoice',
      entityType: 'invoice',
      entityId: `${P}inv_ud04`,
      originalPayload: {},
    });

    // Business B cannot see it in recent actions or canUndo(id, bizB)
    const bRecent = await undoInstance2.getRecentActions(ID.bizB);
    expect(bRecent.some((a) => a.id === undoId)).toBe(false);
    const bCheck = await undoInstance2.canUndo(undoId, ID.bizB);
    expect(bCheck).toMatchObject({ canUndo: false, reason: 'Undo window expired or action not found' });

    // Business B attempting undo receives NotFoundException (404)
    await expect(undoInstance2.undo(undoId, ID.ownerB, ID.bizB)).rejects.toThrow(NotFoundException);

    // Negative control: Business A can read and undo it
    commerceUndoMock.mockImplementationOnce(async (id: string) => ({ id, status: 'reverted_to_draft' }));
    const aRes = await undoInstance2.undo(undoId, ID.ownerA, ID.bizA);
    expect(aRes).toMatchObject({ success: true, restored: { id: `${P}inv_ud04`, status: 'reverted_to_draft' } });
  });

  it('UD-05 (D-65): undoing an AI booking leaves paid deposit intact (DEPOSIT_PAID, no forfeit event)', async () => {
    const startTime = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

    await db.invoice.create({
      data: {
        id: ID.depositInvoice,
        invoiceNumber: `${P}DEP-001`,
        businessId: ID.bizA,
        contactId: ID.contactA,
        status: 'PAID',
        subtotal: 150,
        total: 150,
        currency: 'TTD',
        paidAt: new Date(),
      },
    });
    await db.payment.create({
      data: {
        id: ID.depositPayment,
        businessId: ID.bizA,
        invoiceId: ID.depositInvoice,
        amount: 150,
        currency: 'TTD',
        status: 'SUCCESSFUL',
        provider: 'manual',
        providerPaymentId: `${P}pp_dep`,
      },
    });
    await db.booking.create({
      data: {
        id: ID.bookingDeposit,
        businessId: ID.bizA,
        contactId: ID.contactA,
        serviceId: ID.serviceA,
        staffId: ID.staffA,
        startTime,
        endTime,
        status: 'PENDING',
        paymentStatus: 'DEPOSIT_PAID',
        depositInvoiceId: ID.depositInvoice,
      },
    });

    const undoId = await undoInstance1.registerAction({
      businessId: ID.bizA,
      actionType: 'bookings_create_booking',
      entityType: 'booking',
      entityId: ID.bookingDeposit,
      originalPayload: { status: 'PENDING' },
    });

    const res = await undoInstance2.undo(undoId, ID.ownerA, ID.bizA);
    expect(res).toMatchObject({ success: true, restored: { id: ID.bookingDeposit, status: 'cancelled' } });

    const updated = await db.booking.findUnique({ where: { id: ID.bookingDeposit } });
    expect(updated?.status).toBe('CANCELLED');
    // D-65: business/KEY undo never forfeits a paid deposit
    expect(updated?.paymentStatus).toBe('DEPOSIT_PAID');

    const forfeitEvents = await db.contactEvent.findMany({
      where: { businessId: ID.bizA, contactId: ID.contactA, type: 'booking.deposit_forfeited' },
    });
    expect(forfeitEvents).toEqual([]);
    expect(bookingsService).toBeDefined();
  });

  it('UD-06: GET /ai/businesses/:businessId/agent/undo answers canUndo: true for a live durable record', async () => {
    const undoId = await undoInstance2.registerAction({
      businessId: ID.bizA,
      actionType: 'commerce_send_invoice',
      entityType: 'invoice',
      entityId: `${P}inv_ud06`,
      originalPayload: {},
    });

    const res = await request(app.getHttpServer())
      .get(`/ai/businesses/${ID.bizA}/agent/undo`)
      .set(HEADER, ID.ownerA);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const listed = (res.body.actions as Array<{ id: string; canUndo: boolean }>).find((a) => a.id === undoId);
    expect(listed).toMatchObject({ id: undoId, canUndo: true });
  });

  it('UD-07: writer failure releases the durable claim so a retry from another instance succeeds', async () => {
    const entityId = `${P}inv_ud07`;
    const undoId = await undoInstance1.registerAction({
      businessId: ID.bizA,
      actionType: 'commerce_send_invoice',
      entityType: 'invoice',
      entityId,
      originalPayload: {},
    });

    commerceUndoMock.mockRejectedValueOnce(new Error('transient writer failure'));
    const failed = await undoInstance1.undo(undoId, ID.ownerA, ID.bizA);
    expect(failed).toMatchObject({ success: false, message: 'Undo failed: transient writer failure' });

    const afterFail = await db.keyUndoableAction.findUnique({ where: { id: undoId } });
    expect(afterFail?.undoneAt).toBeNull();
    expect(afterFail?.undoneBy).toBeNull();

    commerceUndoMock.mockImplementationOnce(async (id: string) => ({ id, status: 'reverted_to_draft' }));
    const retried = await undoInstance2.undo(undoId, ID.ownerA, ID.bizA);
    expect(retried).toMatchObject({ success: true, restored: { id: entityId, status: 'reverted_to_draft' } });
  });
});
