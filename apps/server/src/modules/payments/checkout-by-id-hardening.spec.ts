/**
 * CHECKOUT-BY-ID-HARDENING (FU-L-015, FU-L-017, FU-L-019; owner rulings D-379, D-382):
 *
 *  - FU-L-017 (D-382): starting a checkout by invoice id (invoice, mass_comm, event_ticket)
 *    via POST /payments/create-checkout requires `revenue: write` (403 for `revenue: read`),
 *    while GET /payments/invoice/:invoiceId/status and GET /payments/invoice/:invoiceId/gateways
 *    remain at `revenue: read`.
 *  - FU-L-015 (D-379): real-HTTP requests from anonymous, non-member, and `revenue: none`
 *    callers on `mass_comm`, `event_ticket`, and `invoice` receive the exact unknown-id
 *    response body and status, with zero provider calls.
 *  - FU-L-019: dead `createCheckout` helper removed from `apps/web/src/lib/api/payments-gateway.ts`.
 */
import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { CommerceService } from '../commerce/commerce.service';
import { PublicRateLimitGuard } from '../../core/guards/public-rate-limit.guard';

const BIZ_A = 'biz_d382_a';
const BIZ_B = 'biz_d382_b';
const INV_A = 'inv_d382_a';
const INV_CAMP_A = 'inv_d382_camp_a';
const INV_B = 'inv_d382_b';
const ATT_A = 'att_d382_a';
const ATT_CROSS_READ = 'att_d382_cross_read';
const ATT_CROSS_NONE = 'att_d382_cross_none';

const ACTORS: Record<string, { id: string; role: string }> = {
  owner: { id: 'usr_d382_owner', role: 'USER' },
  writer: { id: 'usr_d382_writer', role: 'USER' },
  reader: { id: 'usr_d382_reader', role: 'USER' },
  noRev: { id: 'usr_d382_none', role: 'USER' },
  outsider: { id: 'usr_d382_outsider', role: 'USER' },
  crossWriterReader: { id: 'usr_d382_cross_wr', role: 'USER' },
  superAdmin: { id: 'usr_d382_super', role: 'SUPER_ADMIN' },
};

const MEMBERSHIPS: Record<string, { role: string; permissionScopes: Record<string, string> | null }> = {
  [`${ACTORS.owner.id}:${BIZ_A}`]: { role: 'OWNER', permissionScopes: null },
  [`${ACTORS.writer.id}:${BIZ_A}`]: { role: 'STAFF', permissionScopes: { revenue: 'write' } },
  [`${ACTORS.reader.id}:${BIZ_A}`]: { role: 'STAFF', permissionScopes: { revenue: 'read' } },
  [`${ACTORS.noRev.id}:${BIZ_A}`]: { role: 'STAFF', permissionScopes: { revenue: 'none' } },
  [`${ACTORS.crossWriterReader.id}:${BIZ_A}`]: { role: 'STAFF', permissionScopes: { revenue: 'write' } },
  [`${ACTORS.crossWriterReader.id}:${BIZ_B}`]: { role: 'STAFF', permissionScopes: { revenue: 'read' } },
};

const INVOICES: Record<string, { id: string; businessId: string; status: string; campaignId: string | null; currency: string; deletedAt: Date | null }> = {
  [INV_A]: { id: INV_A, businessId: BIZ_A, status: 'SENT', campaignId: null, currency: 'USD', deletedAt: null },
  [INV_CAMP_A]: { id: INV_CAMP_A, businessId: BIZ_A, status: 'SENT', campaignId: 'camp_d382', currency: 'USD', deletedAt: null },
  [INV_B]: { id: INV_B, businessId: BIZ_B, status: 'SENT', campaignId: null, currency: 'USD', deletedAt: null },
};

const ATTENDEES: Record<string, { id: string; businessId: string; paymentId: string | null; ticketType: { id: string } }> = {
  [ATT_A]: { id: ATT_A, businessId: BIZ_A, paymentId: INV_A, ticketType: { id: 'tt_1' } },
  [ATT_CROSS_READ]: { id: ATT_CROSS_READ, businessId: BIZ_A, paymentId: INV_B, ticketType: { id: 'tt_2' } },
  [ATT_CROSS_NONE]: { id: ATT_CROSS_NONE, businessId: BIZ_A, paymentId: INV_B, ticketType: { id: 'tt_3' } },
};

const STRIPE_BODY = {
  gateway: 'stripe' as const,
  successUrl: 'https://app.test/ok',
  cancelUrl: 'https://app.test/cancel',
};

describe('CHECKOUT-BY-ID-HARDENING (FU-L-015, FU-L-017, FU-L-019; D-379, D-382)', () => {
  let app: INestApplication;
  let providerSpy: ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<unknown>>>;

  beforeAll(async () => {
    const prisma = {
      client: {
        invoice: {
          findUnique: vi.fn(async (args: { where: { id: string } }) => INVOICES[args.where.id] ?? null),
        },
        membership: {
          findUnique: vi.fn(
            async (args: { where: { userId_businessId: { userId: string; businessId: string } } }) => {
              const { userId, businessId } = args.where.userId_businessId;
              return MEMBERSHIPS[`${userId}:${businessId}`] ?? null;
            },
          ),
        },
        eventAttendee: {
          findUnique: vi.fn(async (args: { where: { id: string } }) => ATTENDEES[args.where.id] ?? null),
        },
      },
    };

    const commerceService = Object.create(CommerceService.prototype) as CommerceService;
    (commerceService as unknown as { prisma: unknown }).prisma = prisma;

    const paymentsService = Object.create(PaymentsService.prototype) as PaymentsService;
    const internals = paymentsService as unknown as {
      prisma: unknown;
      commerceService: CommerceService;
      createInvoiceCheckout: (...args: unknown[]) => Promise<unknown>;
      invoicePaymentStatus: (invoiceId: string) => Promise<unknown>;
      getAvailableGateways: (businessId: string, currency?: string | null) => Promise<unknown>;
    };
    internals.prisma = prisma;
    internals.commerceService = commerceService;
    providerSpy = vi.fn(async (..._args: unknown[]) => ({
      type: 'redirect' as const,
      redirectUrl: 'https://provider.test/checkout/session_1',
    }));
    internals.createInvoiceCheckout = (...args: unknown[]) => providerSpy(...args) as Promise<unknown>;
    internals.invoicePaymentStatus = vi.fn(async (invoiceId: string) => ({
      invoiceId,
      status: 'SENT',
      total: 100,
      amountPaid: 0,
      currency: 'USD',
    }));
    internals.getAvailableGateways = vi.fn(async () => [{ id: 'stripe', name: 'Stripe', available: true }]);

    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [{ provide: PaymentsService, useValue: paymentsService }],
    })
      .overrideGuard(PublicRateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.use((req: { headers: Record<string, string | string[] | undefined>; user?: { id: string; role: string } }, _res: unknown, next: () => void) => {
      const header = req.headers['x-test-user'];
      const key = Array.isArray(header) ? header[0] : header;
      if (key && ACTORS[key]) {
        req.user = ACTORS[key];
      }
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    providerSpy.mockClear();
  });

  function postCheckout(body: Record<string, unknown>, actor?: keyof typeof ACTORS) {
    const req = request(app.getHttpServer()).post('/payments/create-checkout').send(body);
    return actor ? req.set('x-test-user', actor) : req;
  }

  describe('FU-L-017 (D-382): starting checkout by id requires revenue:write, reads stay revenue:read', () => {
    it('refuses a revenue:read-only member with HTTP 403 on invoice, mass_comm, and event_ticket checkouts with zero provider calls', async () => {
      for (const [payableType, payableId] of [
        ['invoice', INV_A],
        ['mass_comm', INV_CAMP_A],
        ['event_ticket', ATT_A],
      ] as const) {
        const res = await postCheckout({ payableType, payableId, ...STRIPE_BODY }, 'reader');
        expect(res.status, `${payableType} status`).toBe(403);
        expect(String(res.body?.message ?? ''), `${payableType} message`).toMatch(/revenue requires write access/i);
        expect(providerSpy, `${payableType} provider calls`).not.toHaveBeenCalled();
      }
    });

    it('keeps GET /payments/invoice/:invoiceId/status and /gateways open to revenue:read members (D-382)', async () => {
      const statusRes = await request(app.getHttpServer())
        .get(`/payments/invoice/${INV_A}/status`)
        .set('x-test-user', 'reader');
      expect(statusRes.status).toBe(200);
      expect(statusRes.body?.invoiceId).toBe(INV_A);

      const gwRes = await request(app.getHttpServer())
        .get(`/payments/invoice/${INV_A}/gateways`)
        .set('x-test-user', 'reader');
      expect(gwRes.status).toBe(200);
      expect(Array.isArray(gwRes.body)).toBe(true);
    });

    it('admits revenue:write staff, OWNER, and SUPER_ADMIN on invoice, mass_comm, and event_ticket checkouts', async () => {
      for (const actor of ['writer', 'owner', 'superAdmin'] as const) {
        for (const [payableType, payableId, expectedInvoice] of [
          ['invoice', INV_A, INV_A],
          ['mass_comm', INV_CAMP_A, INV_CAMP_A],
          ['event_ticket', ATT_A, INV_A],
        ] as const) {
          providerSpy.mockClear();
          const res = await postCheckout({ payableType, payableId, ...STRIPE_BODY }, actor);
          expect(res.status, `${actor}/${payableType}`).toBe(201);
          expect(res.body).toEqual({ type: 'redirect', redirectUrl: 'https://provider.test/checkout/session_1' });
          expect(providerSpy).toHaveBeenCalledTimes(1);
          expect(providerSpy.mock.calls[0]?.[0]).toBe(expectedInvoice);
        }
      }
    });

    it('enforces revenue:write on the ticket invoice own tenant (403 for read-only on target tenant, 404 for non-member)', async () => {
      const readOnTarget = await postCheckout(
        { payableType: 'event_ticket', payableId: ATT_CROSS_READ, ...STRIPE_BODY },
        'crossWriterReader',
      );
      expect(readOnTarget.status).toBe(403);
      expect(providerSpy).not.toHaveBeenCalled();

      const noneOnTarget = await postCheckout(
        { payableType: 'event_ticket', payableId: ATT_CROSS_NONE, ...STRIPE_BODY },
        'writer',
      );
      expect(noneOnTarget.status).toBe(404);
      expect(providerSpy).not.toHaveBeenCalled();
    });
  });

  describe('FU-L-015 (D-379): real-HTTP anonymous, non-member, and revenue:none get exact unknown-id responses', () => {
    it('mass_comm answers anonymous, outsider, and revenue:none identically to an unknown campaign invoice (400) with zero provider calls', async () => {
      const unknown = await postCheckout({ payableType: 'mass_comm', payableId: 'inv_does_not_exist', ...STRIPE_BODY });
      expect(unknown.status).toBe(400);

      for (const actor of [undefined, 'outsider', 'noRev'] as const) {
        const res = await postCheckout({ payableType: 'mass_comm', payableId: INV_CAMP_A, ...STRIPE_BODY }, actor);
        expect(res.status, String(actor ?? 'anon')).toBe(unknown.status);
        expect(res.body, String(actor ?? 'anon')).toEqual(unknown.body);
        expect(providerSpy).not.toHaveBeenCalled();
      }
    });

    it('event_ticket answers anonymous, outsider, and revenue:none identically to an unknown attendee (400) with zero provider calls', async () => {
      const unknown = await postCheckout({ payableType: 'event_ticket', payableId: 'att_does_not_exist', ...STRIPE_BODY });
      expect(unknown.status).toBe(400);

      for (const actor of [undefined, 'outsider', 'noRev'] as const) {
        const res = await postCheckout({ payableType: 'event_ticket', payableId: ATT_A, ...STRIPE_BODY }, actor);
        expect(res.status, String(actor ?? 'anon')).toBe(unknown.status);
        expect(res.body, String(actor ?? 'anon')).toEqual(unknown.body);
        expect(providerSpy).not.toHaveBeenCalled();
      }
    });

    it('invoice answers anonymous, outsider, and revenue:none identically to an unknown invoice (404) with zero provider calls', async () => {
      const unknown = await postCheckout({ payableType: 'invoice', payableId: 'inv_does_not_exist', ...STRIPE_BODY });
      expect(unknown.status).toBe(404);

      for (const actor of [undefined, 'outsider', 'noRev'] as const) {
        const res = await postCheckout({ payableType: 'invoice', payableId: INV_A, ...STRIPE_BODY }, actor);
        expect(res.status, String(actor ?? 'anon')).toBe(unknown.status);
        expect(res.body, String(actor ?? 'anon')).toEqual(unknown.body);
        expect(providerSpy).not.toHaveBeenCalled();
      }
    });
  });

  describe('FU-L-019: dead createCheckout web helper is removed', () => {
    it('apps/web/src/lib/api/payments-gateway.ts does not define createCheckout and no web file imports it', () => {
      const repoRoot = path.resolve(__dirname, '../../../../..');
      const gatewayHelperPath = path.join(repoRoot, 'apps/web/src/lib/api/payments-gateway.ts');
      const helperSource = fs.readFileSync(gatewayHelperPath, 'utf8');
      expect(helperSource).not.toMatch(/\bexport\s+(?:async\s+)?function\s+createCheckout\b/);
      expect(helperSource).not.toContain('/payments/create-checkout');

      const webSrcDir = path.join(repoRoot, 'apps/web/src');
      const offenders: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'node_modules') continue;
            walk(full);
          } else if (/\.(ts|tsx)$/.test(entry.name)) {
            const content = fs.readFileSync(full, 'utf8');
            if (/payments-gateway/.test(content) && /\bcreateCheckout\b/.test(content)) {
              offenders.push(path.relative(repoRoot, full));
            }
          }
        }
      };
      walk(webSrcDir);
      expect(offenders).toEqual([]);
    });
  });
});
