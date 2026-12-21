/**
 * RR-CHANGE-ORDER-APPROVE-COMMAND (D-261, D-262, D-152) — Real-Postgres
 * integration proof that change-order approvals and rejections happen ONLY
 * through dedicated, audited, compare-and-set commands (`POST .../:id/approve`
 * and `POST .../:id/reject`), and that generic `PATCH` can no longer forge a
 * decision status (`APPROVED` / `REJECTED`) or client-chosen `approvedBy` /
 * `approvedAt`.
 *
 * Nothing on the HTTP, guard, validation, service, or Postgres transaction path
 * is mocked: `AuthGuard`, `BusinessGuard`, `ModuleScopeGuard` (attached via
 * `@HiddenModuleWrites('projects', 'projects')`), `RateLimitGuard`,
 * `ValidationPipe`, `GlobalHttpExceptionFilter`, `ChangeOrderController`,
 * `ChangeOrderService`, and `PrismaService` all run live against `DATABASE_URL`.
 *
 * Fixture prefix: `v72q_` (registered in `test/helpers/fixture-prefixes.json`).
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { ConflictException, INestApplication } from '@nestjs/common';
import type { db as keyflowDb } from '@keyflow/db';
import type IORedis from 'ioredis';
import type { ChangeOrderService } from '../src/modules/change-orders/change-order.service';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72q_';
const ID = {
  owner: `${P}owner`,
  staffWrite: `${P}staff_write`, // STAFF with explicit projects: write
  staffRead: `${P}staff_read`, // STAFF with explicit projects: read (no write)
  staffNone: `${P}staff_none`, // STAFF with explicit projects: none
  outsider: `${P}outsider`, // OWNER of bizB
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  projA: `${P}projA`,
  projB: `${P}projB`,
  invA: `${P}invA`,
  invB: `${P}invB`,
  contactA: `${P}contactA`,
  contactB: `${P}contactB`,
};

let db: typeof keyflowDb;
let app: INestApplication;
let redis: IORedis;
let changeOrderService: ChangeOrderService;
let Conflict: typeof ConflictException;

let ipSeq = 0;
function nextIp() {
  ipSeq += 1;
  return `10.72.${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
}

type Verb = 'get' | 'post' | 'patch' | 'delete';
function send(verb: Verb, url: string, actor: string | undefined, body?: unknown) {
  let req = request(app.getHttpServer())[verb](url).set('x-forwarded-for', nextIp());
  if (actor) req = req.set('x-test-user', actor);
  return body === undefined ? req : req.send(body as string | object);
}

const coBase = (biz: string) => `/change-orders/businesses/${biz}`;

let seq = 0;
async function seedChangeOrder(
  projectId: string,
  opts: { status?: string; approvedBy?: string | null; approvedAt?: Date | null; invoiceId?: string | null } = {},
) {
  seq += 1;
  return db.changeOrder.create({
    data: {
      id: `${P}co_${seq}`,
      projectId,
      title: `${P}Scope change ${seq}`,
      status: opts.status ?? 'DRAFT',
      approvedBy: opts.approvedBy ?? null,
      approvedAt: opts.approvedAt ?? null,
      invoiceId: opts.invoiceId ?? null,
    },
  });
}

async function rowSnapshot(id: string) {
  const rows = await db.$queryRawUnsafe<Array<{ row: string | null }>>(
    `SELECT to_jsonb(c)::text AS row FROM change_orders c WHERE id = $1`,
    id,
  );
  return rows[0]?.row ?? null;
}

async function auditRowsFor(subjectId: string) {
  return db.businessEvent.findMany({
    where: { businessId: ID.bizA, subjectType: 'change_order', subjectId },
    orderBy: { createdAt: 'asc' },
  });
}

async function cleanup() {
  for (const sql of [
    `DELETE FROM business_events WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM change_orders WHERE id LIKE ${sqlLikePrefix(P)} OR project_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoices WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM projects WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort cleanup */
    }
  }
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const IORedis = (await import('ioredis')).default;
  const { ValidationPipe, ConflictException } = await import('@nestjs/common');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { RateLimitGuard } = await import('../src/core/guards/rate-limit.guard');
  const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
  const {
    ChangeOrderController,
    CreateChangeOrderDto,
    UpdateChangeOrderDto,
    RejectChangeOrderDto,
  } = await import('../src/modules/change-orders/change-order.controller');
  const { ChangeOrderService } = await import('../src/modules/change-orders/change-order.service');

  Conflict = ConflictException;

  // Vitest uses esbuild (no emitDecoratorMetadata), so mirror tsc's emitted
  // paramtypes so ValidationPipe runs the real DTO metadata as in production.
  Reflect.defineMetadata('design:paramtypes', [String, CreateChangeOrderDto], ChangeOrderController.prototype, 'create');
  Reflect.defineMetadata('design:paramtypes', [String, String, UpdateChangeOrderDto], ChangeOrderController.prototype, 'update');
  Reflect.defineMetadata('design:paramtypes', [String, String, Object, RejectChangeOrderDto], ChangeOrderController.prototype, 'reject');

  redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    maxRetriesPerRequest: 2,
    lazyConnect: false,
  });
  await redis.ping();

  const moduleRef = await Test.createTestingModule({
    controllers: [ChangeOrderController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
      { provide: REDIS_CLIENT, useValue: redis },
      ChangeOrderService,
    ],
  }).compile();

  changeOrderService = moduleRef.get(ChangeOrderService);
  app = moduleRef.createNestApplication();
  app.getHttpAdapter().getInstance().set('trust proxy', true);
  app.use(
    async (
      req: { headers: Record<string, string | string[] | undefined>; user?: { id: string; email: string | null; role: string } },
      _res: unknown,
      next: () => void,
    ) => {
    const header = req.headers['x-test-user'];
    const id = typeof header === 'string' ? header : undefined;
    if (id && id.startsWith(P)) {
      const user = await db.user.findUnique({
        where: { id },
        select: { id: true, email: true, role: true },
      });
      if (user) req.user = { id: user.id, email: user.email, role: user.role };
    }
    next();
  });
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );
  await app.init();

  await cleanup();

  for (const [id, role] of [
    [ID.owner, 'USER'],
    [ID.staffWrite, 'USER'],
    [ID.staffRead, 'USER'],
    [ID.staffNone, 'USER'],
    [ID.outsider, 'USER'],
  ] as const) {
    await db.user.create({
      data: { id, email: `${P}${id.slice(P.length)}@test.local`, name: id, role },
    });
  }

  await db.business.create({
    data: { id: ID.bizA, name: `${P}Biz A`, slug: `${P}biz-a`, ownerId: ID.owner },
  });
  await db.business.create({
    data: { id: ID.bizB, name: `${P}Biz B`, slug: `${P}biz-b`, ownerId: ID.outsider },
  });

  await db.membership.createMany({
    data: [
      { id: `${P}m_owner`, userId: ID.owner, businessId: ID.bizA, role: 'OWNER' },
      {
        id: `${P}m_staff_write`,
        userId: ID.staffWrite,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { projects: 'write' },
      },
      {
        id: `${P}m_staff_read`,
        userId: ID.staffRead,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { projects: 'read' },
      },
      {
        id: `${P}m_staff_none`,
        userId: ID.staffNone,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { projects: 'none' },
      },
      { id: `${P}m_outsider`, userId: ID.outsider, businessId: ID.bizB, role: 'OWNER' },
    ],
  });

  await db.project.create({
    data: { id: ID.projA, businessId: ID.bizA, name: `${P}Project A` },
  });
  await db.project.create({
    data: { id: ID.projB, businessId: ID.bizB, name: `${P}Project B` },
  });

  await db.contact.create({
    data: { id: ID.contactA, businessId: ID.bizA, firstName: `${P}Alice` },
  });
  await db.contact.create({
    data: { id: ID.contactB, businessId: ID.bizB, firstName: `${P}Bob` },
  });

  await db.invoice.create({
    data: {
      id: ID.invA,
      businessId: ID.bizA,
      contactId: ID.contactA,
      invoiceNumber: `${P}INV-A-001`,
      total: 500,
      subtotal: 500,
    },
  });
  await db.invoice.create({
    data: {
      id: ID.invB,
      businessId: ID.bizB,
      contactId: ID.contactB,
      invoiceNumber: `${P}INV-B-001`,
      total: 500,
      subtotal: 500,
    },
  });
}, 30_000);

afterAll(async () => {
  await cleanup();
  await app?.close();
  await redis?.quit().catch(() => undefined);
}, 30_000);

describe('RR-CHANGE-ORDER-APPROVE-COMMAND: decision commands and PATCH refusal on Postgres', () => {
  it('RED-BEFORE: a STAFF member with projects write PATCHing status APPROVED or REJECTED or client-supplied approvedBy/approvedAt on a DRAFT change order is refused 400 and leaves the row and audit trail unchanged', async () => {
    const row = await seedChangeOrder(ID.projA, { status: 'DRAFT' });
    const before = await rowSnapshot(row.id);

    const payloads = [
      { status: 'APPROVED', approvedBy: ID.owner },
      { status: 'APPROVED' },
      { status: 'rejected' },
      { approvedBy: ID.owner },
      { approvedAt: '2026-01-01T00:00:00.000Z' },
      { status: 'BOGUS_STATUS' },
    ];

    for (const payload of payloads) {
      const res = await send('patch', `${coBase(ID.bizA)}/${row.id}`, ID.staffWrite, payload);
      expect(res.status, `payload ${JSON.stringify(payload)}: ${JSON.stringify(res.body)}`).toBe(400);
    }

    expect(await rowSnapshot(row.id)).toBe(before);
    expect(await auditRowsFor(row.id)).toEqual([]);

    // Tenant isolation still answers 404 before 400 on another tenant's change order.
    const foreign = await seedChangeOrder(ID.projB, { status: 'DRAFT' });
    const foreignRes = await send('patch', `${coBase(ID.bizA)}/${foreign.id}`, ID.staffWrite, {
      status: 'APPROVED',
      approvedBy: ID.owner,
    });
    expect(foreignRes.status).toBe(404);
  });

  it('POST approve on PENDING_APPROVAL records authenticated actorId, server clock approvedAt, and one BusinessEvent', async () => {
    const row = await seedChangeOrder(ID.projA, { status: 'PENDING_APPROVAL' });
    const beforeTs = Date.now() - 2_000;

    const res = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, ID.staffWrite);
    const afterTs = Date.now() + 2_000;

    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.status).toBe('APPROVED');
    expect(res.body.approvedBy).toBe(ID.staffWrite);
    const approvedMs = new Date(res.body.approvedAt).getTime();
    expect(approvedMs).toBeGreaterThanOrEqual(beforeTs);
    expect(approvedMs).toBeLessThanOrEqual(afterTs);

    const stored = await db.changeOrder.findUnique({ where: { id: row.id } });
    expect(stored).not.toBeNull();
    expect(stored?.status).toBe('APPROVED');
    expect(stored?.approvedBy).toBe(ID.staffWrite);
    expect(stored?.approvedAt).toBeInstanceOf(Date);

    const events = await auditRowsFor(row.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      businessId: ID.bizA,
      eventType: 'change_order.approved',
      subjectType: 'change_order',
      subjectId: row.id,
      actorType: 'human',
      actorId: ID.staffWrite,
      action: 'approved',
      before: { status: 'PENDING_APPROVAL' },
    });
    expect(events[0].after).toMatchObject({
      status: 'APPROVED',
      approvedBy: ID.staffWrite,
    });
  });

  it('POST reject on PENDING_APPROVAL records authenticated actorId, server time, optional reason, and one BusinessEvent', async () => {
    const row = await seedChangeOrder(ID.projA, { status: 'PENDING_APPROVAL' });
    const res = await send('post', `${coBase(ID.bizA)}/${row.id}/reject`, ID.owner, {
      reason: `${P}exceeds budget`,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.status).toBe('REJECTED');
    expect(res.body.approvedBy).toBe(ID.owner);
    expect(res.body.approvedAt).toBeTruthy();

    const events = await auditRowsFor(row.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      eventType: 'change_order.rejected',
      actorType: 'human',
      actorId: ID.owner,
      action: 'rejected',
      before: { status: 'PENDING_APPROVAL' },
      metadata: { reason: `${P}exceeds budget` },
    });
  });

  it('POST approve and reject on DRAFT, APPROVED, REJECTED, or INVOICED answer 409 and write nothing', async () => {
    for (const status of ['DRAFT', 'APPROVED', 'REJECTED', 'INVOICED'] as const) {
      const row = await seedChangeOrder(ID.projA, { status });
      const before = await rowSnapshot(row.id);

      const appRes = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, ID.staffWrite);
      expect(appRes.status, `approve from ${status}`).toBe(409);

      const rejRes = await send('post', `${coBase(ID.bizA)}/${row.id}/reject`, ID.staffWrite, {
        reason: `${P}nope`,
      });
      expect(rejRes.status, `reject from ${status}`).toBe(409);

      expect(await rowSnapshot(row.id)).toBe(before);
      expect(await auditRowsFor(row.id)).toEqual([]);
    }
  });

  it('concurrent approve and reject on the same PENDING_APPROVAL change order yields exactly one decision and one BusinessEvent', async () => {
    for (let i = 0; i < 5; i += 1) {
      const row = await seedChangeOrder(ID.projA, { status: 'PENDING_APPROVAL' });
      const settled = await Promise.allSettled([
        changeOrderService.approve(row.id, ID.bizA, ID.owner),
        changeOrderService.reject(row.id, ID.bizA, ID.staffWrite, `${P}race_${i}`),
      ]);

      const fulfilled = settled.filter((s) => s.status === 'fulfilled');
      const rejected = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected');

      expect(fulfilled, `race ${i}`).toHaveLength(1);
      expect(rejected, `race ${i}`).toHaveLength(1);
      expect(rejected[0].reason, `race ${i}`).toBeInstanceOf(Conflict);

      const events = await auditRowsFor(row.id);
      expect(events, `race ${i} audit count`).toHaveLength(1);

      const stored = await db.changeOrder.findUnique({ where: { id: row.id } });
      expect(stored).not.toBeNull();
      const expectedStatus = events[0].eventType === 'change_order.approved' ? 'APPROVED' : 'REJECTED';
      expect(stored?.status).toBe(expectedStatus);
      expect(stored?.approvedBy).toBe(events[0].actorId);
    }
  });

  it('a forced audit-insert failure answers 503 and rolls the status and approvedBy/approvedAt back completely', async () => {
    const row = await seedChangeOrder(ID.projA, { status: 'PENDING_APPROVAL' });
    const before = await rowSnapshot(row.id);

    // Postgres refuses NUL bytes (\u0000) in JSONB/text inserts on business_events,
    // forcing a real DB failure after tx.changeOrder.updateMany has run inside the transaction.
    const httpRes = await send('post', `${coBase(ID.bizA)}/${row.id}/reject`, ID.staffWrite, {
      reason: `${P}audit\u0000fail`,
    });
    expect(httpRes.status, JSON.stringify(httpRes.body)).toBe(503);
    expect(await rowSnapshot(row.id)).toBe(before);
    expect(await auditRowsFor(row.id)).toEqual([]);

    // Also prove approve() rolls back via a scoped Postgres trigger failing ONLY
    // business_events inserts for this specific change order id.
    await db.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION v72q_fail_audit_insert() RETURNS trigger AS $$
      BEGIN
        IF NEW.subject_id = '${row.id}' THEN
          RAISE EXCEPTION 'v72q simulated audit store outage';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await db.$executeRawUnsafe(`
      DROP TRIGGER IF EXISTS v72q_fail_audit_trg ON business_events;
    `);
    await db.$executeRawUnsafe(`
      CREATE TRIGGER v72q_fail_audit_trg
      BEFORE INSERT ON business_events
      FOR EACH ROW EXECUTE FUNCTION v72q_fail_audit_insert();
    `);
    try {
      const approveFail = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, ID.owner);
      expect(approveFail.status, JSON.stringify(approveFail.body)).toBe(503);
      expect(await rowSnapshot(row.id)).toBe(before);
      expect(await auditRowsFor(row.id)).toEqual([]);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS v72q_fail_audit_trg ON business_events;`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS v72q_fail_audit_insert();`);
    }

    // Control: once the audit write is clean, the decision commits with one audit row.
    const ok = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, ID.staffWrite);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(await auditRowsFor(row.id)).toHaveLength(1);
  });

  it('NEGATIVE CONTROL: a member without projects write (projects:read, projects:none, outsider, unauthenticated) is refused on approve and reject', async () => {
    const row = await seedChangeOrder(ID.projA, { status: 'PENDING_APPROVAL' });
    const before = await rowSnapshot(row.id);

    for (const actor of [ID.staffRead, ID.staffNone, ID.outsider]) {
      const a = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, actor);
      expect(a.status, `approve as ${actor}`).toBe(403);
      const r = await send('post', `${coBase(ID.bizA)}/${row.id}/reject`, actor, { reason: 'no' });
      expect(r.status, `reject as ${actor}`).toBe(403);
    }

    const anon = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, undefined);
    expect(anon.status).toBe(401);

    expect(await rowSnapshot(row.id)).toBe(before);
    expect(await auditRowsFor(row.id)).toEqual([]);
  });

  it('PATCH still allows DRAFT <-> PENDING_APPROVAL and INVOICED only from APPROVED with an invoice belonging to this business', async () => {
    const row = await seedChangeOrder(ID.projA, { status: 'DRAFT' });

    // DRAFT -> PENDING_APPROVAL allowed on PATCH
    const pendingRes = await send('patch', `${coBase(ID.bizA)}/${row.id}`, ID.staffWrite, {
      status: 'PENDING_APPROVAL',
    });
    expect(pendingRes.status, JSON.stringify(pendingRes.body)).toBe(200);
    expect(pendingRes.body.status).toBe('PENDING_APPROVAL');

    // INVOICED from non-APPROVED refused 400
    const badInvStatus = await send('patch', `${coBase(ID.bizA)}/${row.id}`, ID.staffWrite, {
      status: 'INVOICED',
      invoiceId: ID.invA,
    });
    expect(badInvStatus.status).toBe(400);

    // Approve via command first
    const appRes = await send('post', `${coBase(ID.bizA)}/${row.id}/approve`, ID.owner);
    expect(appRes.status).toBe(201);

    // INVOICED without invoiceId refused 400
    const missingInv = await send('patch', `${coBase(ID.bizA)}/${row.id}`, ID.staffWrite, {
      status: 'INVOICED',
    });
    expect(missingInv.status).toBe(400);

    // INVOICED with another business's invoiceId refused 404
    const foreignInv = await send('patch', `${coBase(ID.bizA)}/${row.id}`, ID.staffWrite, {
      status: 'INVOICED',
      invoiceId: ID.invB,
    });
    expect(foreignInv.status).toBe(404);

    // INVOICED from APPROVED with own business invoiceId succeeds 200
    const okInv = await send('patch', `${coBase(ID.bizA)}/${row.id}`, ID.staffWrite, {
      status: 'INVOICED',
      invoiceId: ID.invA,
    });
    expect(okInv.status, JSON.stringify(okInv.body)).toBe(200);
    expect(okInv.body.status).toBe('INVOICED');
    expect(okInv.body.invoiceId).toBe(ID.invA);
    expect(okInv.body.approvedBy).toBe(ID.owner);
  });
});
