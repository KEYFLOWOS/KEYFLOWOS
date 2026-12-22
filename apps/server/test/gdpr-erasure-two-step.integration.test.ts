/**
 * RR-ERASE-BUSINESS-TWO-STEP (REC-TWO-KEY, owner ruling D-336 / OQ-30 Option B):
 * Real-Postgres proof that whole-business GDPR erasure requires two deliberate
 * SUPER_ADMIN acts separated by a 24-hour cooling-off period, with typed slug
 * confirmation, cancel/expiry enforcement, 403 non-admin refusal at every step,
 * and durable AuthAuditLog records (no Business FK) that survive erasure.
 *
 * Fixtures carry the pre-allocated v72y_ prefix and are hard-deleted by raw
 * SQL with sqlLikePrefix before and after.
 */
import 'reflect-metadata';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import { AuthGuard } from '../src/core/auth/auth.guard';
import { AdminGuard } from '../src/core/auth/admin.guard';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AdminBusinessController } from '../src/modules/admin-platform/admin-business.controller';
import { GdprPurgeService } from '../src/modules/admin-platform/gdpr-purge.service';
import {
  GDPR_ERASE_COOLING_OFF_MS,
  GDPR_ERASE_EVENTS,
  GDPR_ERASE_EXPIRY_MS,
  GdprErasureRequestService,
  evaluateErasureConfirmWindow,
} from '../src/modules/admin-platform/gdpr-erasure-request.service';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { db, setTenantContextProvider } = require('@keyflow/db') as typeof import('@keyflow/db');
setTenantContextProvider({ getCurrentBusinessId: () => undefined });

const P = 'v72y_';
const ID = {
  superAdmin: `${P}super_admin`,
  regularUser: `${P}regular_user`,
  owner: `${P}owner`,
  biz: `${P}biz`,
  keepBiz: `${P}keep_biz`,
  contact: `${P}contact`,
  keepContact: `${P}keep_contact`,
};

let app: INestApplication;
let erasureService: GdprErasureRequestService;

async function cleanup() {
  for (const sql of [
    `DELETE FROM auth_audit_logs WHERE user_id LIKE ${sqlLikePrefix(P)} OR (metadata->>'businessId') LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch (_err) {
      /* best-effort cleanup */
    }
  }
}

async function seedFixtures() {
  await db.user.create({
    data: { id: ID.superAdmin, email: `${P}admin@test.local`, name: 'V72y Super', role: 'SUPER_ADMIN' },
  });
  await db.user.create({
    data: { id: ID.regularUser, email: `${P}user@test.local`, name: 'V72y User', role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.owner, email: `${P}owner@test.local`, name: 'V72y Owner', role: 'USER' },
  });
  await db.business.create({
    data: { id: ID.biz, name: 'V72y Erase Co', slug: ID.biz, ownerId: ID.owner },
  });
  await db.business.create({
    data: { id: ID.keepBiz, name: 'V72y Keep Co', slug: ID.keepBiz, ownerId: ID.owner },
  });
  await db.contact.create({
    data: { id: ID.contact, businessId: ID.biz, firstName: 'Ada', lastName: 'Erase', email: `${P}ada@test.local` },
  });
  await db.contact.create({
    data: { id: ID.keepContact, businessId: ID.keepBiz, firstName: 'Grace', lastName: 'Keep', email: `${P}grace@test.local` },
  });
}

function asSuperAdmin() {
  return { 'x-v72y-role': 'SUPER_ADMIN', 'x-v72y-auth-kind': 'admin', 'x-v72y-user-id': ID.superAdmin };
}

function asNonAdmin() {
  return { 'x-v72y-role': 'USER', 'x-v72y-auth-kind': 'supabase', 'x-v72y-user-id': ID.regularUser };
}

beforeAll(async () => {
  await cleanup();

  const moduleRef = await Test.createTestingModule({
    controllers: [AdminBusinessController],
    providers: [
      { provide: PrismaService, useValue: { client: db } },
      GdprPurgeService,
      GdprErasureRequestService,
      AuthGuard,
      AdminGuard,
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  // Test auth injector matching AuthMiddleware's authoritative req.user & req.authKind shape.
  app.use((req: any, _res: any, next: () => void) => {
    const userId = req.headers['x-v72y-user-id'];
    const role = req.headers['x-v72y-role'];
    const authKind = req.headers['x-v72y-auth-kind'];
    if (userId) {
      req.authKind = authKind;
      req.user = { id: userId, role, email: `${P}${userId}@test.local`, authKind };
    }
    next();
  });
  await app.init();

  erasureService = moduleRef.get(GdprErasureRequestService);
});

beforeEach(async () => {
  await cleanup();
  await seedFixtures();
});

afterAll(async () => {
  await cleanup();
  if (app) await app.close();
});

describe('RR-ERASE-BUSINESS-TWO-STEP (OQ-30 Option B / D-336)', () => {
  it('request alone erases nothing, refuses wrong slug, refuses early confirm (409), erases after cooling-off, keeps sibling business, and retains durable AuthAuditLog records', async () => {
    // Wrong slug refused (400) and erases nothing.
    const wrongSlugRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete`)
      .set(asSuperAdmin())
      .send({ confirmSlug: 'wrong-slug' });
    expect(wrongSlugRes.status).toBe(400);
    expect(await db.business.findUnique({ where: { id: ID.biz } })).not.toBeNull();

    // Step 1: Valid request records pending_confirmation and erases NOTHING.
    const reqRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete`)
      .set(asSuperAdmin())
      .send({ confirmSlug: ID.biz, reason: 'Owner GDPR request #1' });
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.status).toBe('pending_confirmation');
    expect(typeof reqRes.body.requestId).toBe('string');
    const requestId = reqRes.body.requestId as string;

    // Business and its contact MUST still exist.
    expect(await db.business.findUnique({ where: { id: ID.biz } })).not.toBeNull();
    expect(await db.contact.findUnique({ where: { id: ID.contact } })).not.toBeNull();

    // Early confirm BEFORE 24h cooling-off is refused with 409 and erases nothing.
    const earlyRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/${requestId}/confirm`)
      .set(asSuperAdmin())
      .send({ confirmSlug: ID.biz });
    expect(earlyRes.status).toBe(409);
    expect(await db.business.findUnique({ where: { id: ID.biz } })).not.toBeNull();

    // Negative control: removing the cooling-off check turns that early-confirm window into ok:true
    // (proving the 409 refusal above was genuinely enforced by the cooling-off guard).
    const nowMs = Date.now();
    const eligibleAtMs = nowMs + GDPR_ERASE_COOLING_OFF_MS;
    const expiresAtMs = nowMs + GDPR_ERASE_EXPIRY_MS;
    expect(
      evaluateErasureConfirmWindow({ eligibleAtMs, expiresAtMs, nowMs, enforceCoolingOff: true }),
    ).toMatchObject({ ok: false, code: 'cooling_off' });
    expect(
      evaluateErasureConfirmWindow({ eligibleAtMs, expiresAtMs, nowMs, enforceCoolingOff: false }),
    ).toEqual({ ok: true });

    // Advance past 24h cooling-off by backdating the persisted request row 25 hours.
    const past25h = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await db.$executeRawUnsafe(
      `UPDATE auth_audit_logs SET created_at = $1 WHERE event = $2 AND metadata->>'requestId' = $3`,
      past25h,
      GDPR_ERASE_EVENTS.requested,
      requestId,
    );

    // Wrong slug on confirm is refused (400) and erases nothing.
    const badConfirmSlug = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/${requestId}/confirm`)
      .set(asSuperAdmin())
      .send({ confirmSlug: 'not-the-slug' });
    expect(badConfirmSlug.status).toBe(400);
    expect(await db.business.findUnique({ where: { id: ID.biz } })).not.toBeNull();

    // Step 2: Confirm after cooling-off executes GdprPurgeService.purgeBusiness.
    const confirmRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/${requestId}/confirm`)
      .set(asSuperAdmin())
      .send({ confirmSlug: ID.biz });
    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.status).toBe('erased');
    expect(confirmRes.body.purge.erased).toBe(true);

    // Target business and its rows are gone; sibling business is untouched.
    const remainingTarget = await db.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM businesses WHERE id = $1`,
      ID.biz,
    );
    expect(remainingTarget).toHaveLength(0);
    expect(await db.contact.findUnique({ where: { id: ID.contact } })).toBeNull();
    expect(await db.business.findUnique({ where: { id: ID.keepBiz } })).not.toBeNull();
    expect(await db.contact.findUnique({ where: { id: ID.keepContact } })).not.toBeNull();

    // Durable audit records survive erasure intact.
    const auditRows = await db.authAuditLog.findMany({
      where: { metadata: { path: ['requestId'], equals: requestId } },
      orderBy: { createdAt: 'asc' },
    });
    expect(auditRows.map((r: any) => r.event)).toEqual([
      GDPR_ERASE_EVENTS.requested,
      GDPR_ERASE_EVENTS.confirmed,
    ]);
    expect(auditRows[0].userId).toBe(ID.superAdmin);
    expect(auditRows[1].userId).toBe(ID.superAdmin);
  });

  it('cancelled request cannot be confirmed and its audit record survives', async () => {
    const reqRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete`)
      .set(asSuperAdmin())
      .send({ confirmSlug: ID.biz });
    expect(reqRes.status).toBe(201);
    const requestId = reqRes.body.requestId as string;

    const cancelRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/${requestId}/cancel`)
      .set(asSuperAdmin())
      .send({ reason: 'Owner withdrew request' });
    expect(cancelRes.status).toBe(201);
    expect(cancelRes.body.status).toBe('cancelled');

    // Backdate past cooling-off and attempt confirm -> MUST still be 409.
    const past25h = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await db.$executeRawUnsafe(
      `UPDATE auth_audit_logs SET created_at = $1 WHERE event = $2 AND metadata->>'requestId' = $3`,
      past25h,
      GDPR_ERASE_EVENTS.requested,
      requestId,
    );

    const confirmAfterCancel = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/${requestId}/confirm`)
      .set(asSuperAdmin())
      .send({ confirmSlug: ID.biz });
    expect(confirmAfterCancel.status).toBe(409);
    expect(await db.business.findUnique({ where: { id: ID.biz } })).not.toBeNull();

    const auditRows = await db.authAuditLog.findMany({
      where: { metadata: { path: ['requestId'], equals: requestId } },
      orderBy: { createdAt: 'asc' },
    });
    expect(auditRows.map((r: any) => r.event)).toEqual([
      GDPR_ERASE_EVENTS.requested,
      GDPR_ERASE_EVENTS.cancelled,
    ]);
  });

  it('expired request cannot be confirmed (409) and erases nothing', async () => {
    const req = await erasureService.requestErasure(
      ID.biz,
      { userId: ID.superAdmin, email: `${P}admin@test.local` },
      ID.biz,
    );

    // Backdate beyond 7-day expiry (8 days ago).
    const past8d = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await db.$executeRawUnsafe(
      `UPDATE auth_audit_logs SET created_at = $1 WHERE event = $2 AND metadata->>'requestId' = $3`,
      past8d,
      GDPR_ERASE_EVENTS.requested,
      req.requestId,
    );

    const expiredRes = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/${req.requestId}/confirm`)
      .set(asSuperAdmin())
      .send({ confirmSlug: ID.biz });
    expect(expiredRes.status).toBe(409);
    expect(await db.business.findUnique({ where: { id: ID.biz } })).not.toBeNull();
  });

  it('refuses non-admin callers with 403 at request, confirm, and cancel steps', async () => {
    const r1 = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete`)
      .set(asNonAdmin())
      .send({ confirmSlug: ID.biz });
    expect(r1.status).toBe(403);

    const r2 = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/fake-req/confirm`)
      .set(asNonAdmin())
      .send({ confirmSlug: ID.biz });
    expect(r2.status).toBe(403);

    const r3 = await request(app.getHttpServer())
      .post(`/api/admin/businesses/${ID.biz}/gdpr-delete/fake-req/cancel`)
      .set(asNonAdmin())
      .send({ reason: 'nope' });
    expect(r3.status).toBe(403);
  });
});
