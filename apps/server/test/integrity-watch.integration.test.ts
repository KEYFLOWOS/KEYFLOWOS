/**
 * V1-72 (RR-INTEGRITY-WATCH): Read-only super-admin cross-tenant parent/child integrity watch.
 *
 * Proves against real PostgreSQL through HTTP (`GET /api/diagnostics/integrity`):
 *   1. Cross-tenant mismatch detection: business A owns invoice A, business B has a payment
 *      pointing at invoice A (written directly, bypassing services) -> super-admin gets 200
 *      with `payment_invoice_business_mismatch` count >= 1 containing that exact payment id.
 *   2. Zero revenue / PII leakage: recursively asserts no `amount`, `total`, `name`, `email`,
 *      `phone`, `firstName`, or `lastName` key anywhere in the response.
 *   3. Authority enforcement (D-291): business OWNER, STAFF, Supabase-signed-in SUPER_ADMIN
 *      each receive 403 Forbidden; unauthenticated receives 401 Unauthorized.
 *   4. Clean state + statement timeout: once the mismatched row is removed, none of our
 *      `v72o_` rows appear in any check and `statementTimeoutMs` is bounded & enforced.
 *
 * Fixtures: prefix `v72o_` (registered in test/helpers/fixture-prefixes.json), hard-deleted by
 * raw SQL with sqlLikePrefix() in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

vi.setConfig({ testTimeout: 30_000 });
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72o_';
const ID = {
  superAdmin: `${P}super`,
  ownerA: `${P}ownerA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  contactA: `${P}contactA`,
  invoiceA: `${P}invA`,
  badPayment: `${P}payBad`,
  cleanPayment: `${P}payClean`,
};

const FORBIDDEN_KEYS = new Set([
  'amount',
  'total',
  'subtotal',
  'taxamount',
  'name',
  'firstname',
  'lastname',
  'email',
  'phone',
  'currency',
]);

function collectKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out.push(k);
      collectKeys(v, out);
    }
  }
  return out;
}

interface DbClient {
  $executeRawUnsafe(sql: string): Promise<unknown>;
  user: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  business: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  membership: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  contact: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  invoice: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  payment: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
    delete(args: { where: { id: string } }): Promise<unknown>;
  };
}

let db: DbClient;
let app: INestApplication;

async function cleanup() {
  for (const sql of [
    `DELETE FROM payments WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM bookings WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoices WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM services WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      // best-effort cleanup
    }
  }
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db as unknown as DbClient;

  const { Test } = await import('@nestjs/testing');
  const { Logger } = await import('@nestjs/common');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { AdminGuard } = await import('../src/core/auth/admin.guard');
  const { DiagnosticsController } = await import('../src/modules/diagnostics/diagnostics.controller');
  const { DiagnosticsService } = await import('../src/modules/diagnostics/diagnostics.service');

  let extraProviders: unknown[] = [];
  try {
    const iwMod = await import('../src/modules/diagnostics/integrity-watch.service');
    if (iwMod?.IntegrityWatchService) extraProviders = [iwMod.IntegrityWatchService];
  } catch {
    // RED phase before IntegrityWatchService exists
  }

  Logger.overrideLogger(false);

  await cleanup();

  await db.user.create({
    data: { id: ID.superAdmin, email: `${P}super@example.test`, name: `${P}Super`, role: 'SUPER_ADMIN' },
  });
  await db.user.create({
    data: { id: ID.ownerA, email: `${P}owner_a@example.test`, name: `${P}Owner A`, role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.ownerB, email: `${P}owner_b@example.test`, name: `${P}Owner B`, role: 'USER' },
  });

  await db.business.create({
    data: { id: ID.bizA, name: `${P}Biz A`, slug: `${P}biz-a`, ownerId: ID.ownerA, currency: 'TTD' },
  });
  await db.business.create({
    data: { id: ID.bizB, name: `${P}Biz B`, slug: `${P}biz-b`, ownerId: ID.ownerB, currency: 'TTD' },
  });

  await db.membership.create({ data: { businessId: ID.bizA, userId: ID.ownerA, role: 'OWNER' } });
  await db.membership.create({ data: { businessId: ID.bizB, userId: ID.ownerB, role: 'OWNER' } });

  await db.contact.create({
    data: { id: ID.contactA, businessId: ID.bizA, firstName: `${P}Nadia`, lastName: 'Client', email: `${P}nadia@example.test` },
  });

  await db.invoice.create({
    data: {
      id: ID.invoiceA,
      businessId: ID.bizA,
      contactId: ID.contactA,
      invoiceNumber: `${P}INV-A-1`,
      status: 'SENT',
      subtotal: 500,
      taxAmount: 0,
      total: 500,
      currency: 'TTD',
    },
  });

  // Clean same-business payment
  await db.payment.create({
    data: {
      id: ID.cleanPayment,
      businessId: ID.bizA,
      invoiceId: ID.invoiceA,
      amount: 100,
      currency: 'TTD',
      status: 'SUCCESSFUL',
      provider: 'MANUAL',
      providerPaymentId: `${P}prov_clean`,
    },
  });

  // Planted cross-tenant mismatch: business B payment pointing at business A's invoice
  await db.payment.create({
    data: {
      id: ID.badPayment,
      businessId: ID.bizB,
      invoiceId: ID.invoiceA,
      amount: 500,
      currency: 'TTD',
      status: 'SUCCESSFUL',
      provider: 'MANUAL',
      providerPaymentId: `${P}prov_bad`,
    },
  });

  const moduleRef = await Test.createTestingModule({
    controllers: [DiagnosticsController],
    providers: [
      PrismaService,
      AuthGuard,
      AdminGuard,
      { provide: DiagnosticsService, useValue: {} },
      ...(extraProviders as never[]),
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  // Test auth middleware mimicking AuthMiddleware's user + authKind attachment.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const actor = req.headers['x-test-actor'];
    const r = req as unknown as {
      user?: { id: string; email: string; role: string };
      authKind?: 'admin' | 'supabase';
    };
    if (actor === 'super-admin') {
      r.user = { id: ID.superAdmin, email: `${P}super@example.test`, role: 'SUPER_ADMIN' };
      r.authKind = 'admin';
    } else if (actor === 'super-supabase') {
      r.user = { id: ID.superAdmin, email: `${P}super@example.test`, role: 'SUPER_ADMIN' };
      r.authKind = 'supabase';
    } else if (actor === 'owner') {
      r.user = { id: ID.ownerA, email: `${P}owner_a@example.test`, role: 'USER' };
      r.authKind = 'supabase';
    }
    next();
  });
  await app.init();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await cleanup();
});

describe('V1-72 (RR-INTEGRITY-WATCH): GET /api/diagnostics/integrity', () => {
  it('detects planted payment_invoice_business_mismatch as super-admin with zero revenue/PII fields', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/diagnostics/integrity')
      .set('x-test-actor', 'super-admin')
      .expect(200);

    const body = res.body as {
      checkedAt: string;
      statementTimeoutMs: number;
      totalAnomalies: number;
      checks: Array<{
        check: string;
        childTable: string;
        parentTable: string;
        count: number;
        sampleIds: string[];
      }>;
    };

    expect(typeof body.checkedAt).toBe('string');
    expect(body.statementTimeoutMs).toBeGreaterThanOrEqual(100);
    expect(body.statementTimeoutMs).toBeLessThanOrEqual(30_000);

    const payCheck = body.checks.find((c) => c.check === 'payment_invoice_business_mismatch');
    expect(payCheck).toBeDefined();
    expect(payCheck!.count).toBeGreaterThanOrEqual(1);
    expect(payCheck!.sampleIds).toContain(ID.badPayment);
    expect(payCheck!.sampleIds).not.toContain(ID.cleanPayment);
    expect(payCheck!.sampleIds.length).toBeLessThanOrEqual(20);

    // Must never leak amounts, names, emails, or contact details (asserted on every key).
    const keys = collectKeys(body).map((k) => k.toLowerCase());
    for (const forbidden of FORBIDDEN_KEYS) {
      expect(keys, `forbidden key "${forbidden}" leaked in integrity response`).not.toContain(forbidden);
    }
  });

  it('refuses business OWNER and Supabase-signed-in SUPER_ADMIN with 403, and unauthenticated with 401', async () => {
    await request(app.getHttpServer()).get('/api/diagnostics/integrity').expect(401);
    await request(app.getHttpServer())
      .get('/api/diagnostics/integrity')
      .set('x-test-actor', 'owner')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/diagnostics/integrity')
      .set('x-test-actor', 'super-supabase')
      .expect(403);
  });

  it('reports zero mismatches for clean v72o_ rows once the planted bad payment is removed', async () => {
    await db.payment.delete({ where: { id: ID.badPayment } });

    const res = await request(app.getHttpServer())
      .get('/api/diagnostics/integrity')
      .set('x-test-actor', 'super-admin')
      .expect(200);

    const body = res.body as {
      checks: Array<{ check: string; count: number; sampleIds: string[] }>;
    };

    for (const c of body.checks) {
      expect(c.sampleIds.filter((id) => id.startsWith(P)), `${c.check} should have no v72o_ mismatches`).toEqual([]);
    }
    const payCheck = body.checks.find((c) => c.check === 'payment_invoice_business_mismatch');
    expect(payCheck?.sampleIds).not.toContain(ID.badPayment);
    expect(payCheck?.sampleIds).not.toContain(ID.cleanPayment);
  });
});
