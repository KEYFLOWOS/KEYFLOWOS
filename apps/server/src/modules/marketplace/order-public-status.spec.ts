/**
 * V1-AR-ACCESS-2 (AR-07, AR-08; owner ruling D-375): the storefront order's
 * public tracking link.
 *   - A new order's tracking token is random and unguessable (crypto
 *     randomBytes, 24 bytes or more); it is not derived from the order id or
 *     from any configuration value. A token already stored keeps working, and
 *     the token stored first wins (setOrderPublicTokenOnce).
 *   - GET /marketplace/order-status/:token carries the public rate limit.
 *   - It answers an explicit projection: what a customer needs to follow the
 *     order, and nothing else (no payment reference, no metadata, no contact
 *     details, no internal ids, no addresses, no product rows).
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MarketplaceService } from './marketplace.service';
import { MarketplacePublicController } from './marketplace-public.controller';
import { PublicRateLimitGuard, PUBLIC_RATE_LIMIT_KEY } from '../../core/guards/public-rate-limit.guard';

const BIZ = 'biz_ar07';
const ORDER_ID = 'ord_ar07';

function tokenHarness() {
  const written: string[] = [];
  const prisma = {
    client: {
      $queryRaw: vi.fn(async (_strings: TemplateStringsArray, ...values: unknown[]) => {
        const token = values.find((v) => typeof v === 'string' && v !== ORDER_ID && v !== BIZ) as string;
        written.push(token);
        return [{ token }];
      }),
    },
  };
  const svc = Object.create(MarketplaceService.prototype) as MarketplaceService;
  (svc as unknown as { prisma: unknown }).prisma = prisma;
  return { svc, written };
}

describe('AR-07 (D-375): the order tracking token is random', () => {
  it('ARB-05 RED-BEFORE: the minted token is not derivable from the order id and a configuration value, and is at least 24 random bytes', async () => {
    const previous = process.env.DATABASE_URL;
    try {
      for (const configured of [undefined, 'postgres://configured.example/db']) {
        if (configured === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = configured;
        const { svc } = tokenHarness();
        const token = await svc.getOrderToken(BIZ, ORDER_ID);
        const derived = createHash('sha256').update(`${ORDER_ID}-${configured || 'salt'}`).digest('hex').slice(0, 32);
        expect(token).not.toBe(derived);
        // 24 bytes is 32 base64url characters or 48 hex characters.
        expect(token.length).toBeGreaterThanOrEqual(32);
        expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
      }
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  });

  it('ARB-05b RED-BEFORE: two mints for the same order id offer different tokens (the first one stored is kept by the database write)', async () => {
    const { svc, written } = tokenHarness();
    await svc.getOrderToken(BIZ, ORDER_ID);
    await svc.getOrderToken(BIZ, ORDER_ID);
    expect(written).toHaveLength(2);
    expect(written[0]).not.toBe(written[1]);
  });
});

describe('AR-08 (D-375): the anonymous order-status route', () => {
  it('ARB-06 RED-BEFORE: carries PublicRateLimitGuard and a @PublicRateLimit window', () => {
    const handler = MarketplacePublicController.prototype.getPublicOrderStatus;
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, handler) ?? [];
    expect(guards).toContain(PublicRateLimitGuard);
    const limit = Reflect.getMetadata(PUBLIC_RATE_LIMIT_KEY, handler);
    expect(limit).toMatchObject({ limit: expect.any(Number), windowMs: expect.any(Number) });
  });

  it('ARB-07 RED-BEFORE: answers only the customer projection of the order', async () => {
    const stored = {
      id: ORDER_ID,
      businessId: BIZ,
      orderNumber: 'SO-0001',
      status: 'shipped',
      type: 'STOREFRONT',
      customerName: 'Pat Customer',
      customerEmail: 'pat@customer.test',
      customerPhone: '+18685550100',
      customerCountry: 'TT',
      shippingAddress: { line1: '1 Road' },
      billingAddress: { line1: '1 Road' },
      subtotal: 90,
      shippingFee: 10,
      taxAmount: 0,
      dutyAmount: 0,
      discountAmount: 0,
      total: 100,
      currency: 'TTD',
      paymentStatus: 'PAID',
      paymentMethod: 'STRIPE',
      paymentRef: 'pi_private_ref',
      notes: 'internal note',
      promoCodeId: 'promo_1',
      metadata: {
        publicToken: 'tok',
        links: { contactId: 'contact_1', invoiceId: 'inv_1' },
        referralCode: 'REF',
        visitorId: 'visitor_1',
        statusTimeline: [
          { status: 'placed', timestamp: '2026-11-01T00:00:00.000Z', note: 'operator note' },
          { status: 'awaiting_payment', timestamp: '2026-11-01T00:01:00.000Z' },
          { status: 'shipped', timestamp: '2026-11-02T00:00:00.000Z', carrier: 'DHL', trackingNumber: 'TRK1' },
        ],
      },
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
      updatedAt: new Date('2026-11-02T00:00:00.000Z'),
      items: [
        {
          id: 'item_1',
          orderId: ORDER_ID,
          productId: 'prod_1',
          name: 'Widget',
          sku: 'SKU-1',
          quantity: 2,
          unitPrice: 45,
          total: 90,
          currency: 'TTD',
          product: { id: 'prod_1', downloadUrl: 'https://files.example/secret', sku: 'SKU-1', executionMeta: {} },
        },
      ],
      shipments: [
        {
          id: 'ship_1',
          businessId: BIZ,
          orderId: ORDER_ID,
          carrier: 'DHL',
          trackingNumber: 'TRK1',
          status: 'IN_TRANSIT',
          destinationAddress: { line1: '1 Road' },
          shippingCost: 12,
          estimatedDelivery: null,
          shippedAt: new Date('2026-11-02T00:00:00.000Z'),
          deliveredAt: null,
        },
      ],
      business: { name: 'Store', email: 'store@biz.test', phone: null, whatsapp: null, slug: 'store', logoUrl: null, primaryColor: null, secondaryColor: null },
    };
    const prisma = {
      client: {
        marketplaceOrder: {
          findMany: vi.fn(async () => [stored]),
          findFirst: vi.fn(async () => stored),
        },
      },
    };
    const svc = Object.create(MarketplaceService.prototype) as MarketplaceService;
    (svc as unknown as { prisma: unknown }).prisma = prisma;

    const body = (await svc.getOrderByToken('tok')) as Record<string, any>;
    const text = JSON.stringify(body);
    for (const absent of [
      'paymentRef', 'pi_private_ref', 'metadata', 'customerEmail', 'pat@customer.test', 'customerPhone', 'billingAddress',
      'shippingAddress', 'destinationAddress', 'promoCodeId', 'contactId', 'contact_1', 'inv_1', 'visitor_1', 'shippingCost',
      'downloadUrl', 'productId', 'prod_1', 'sku', 'internal note', 'operator note', 'awaiting_payment', ORDER_ID, BIZ,
    ]) {
      expect(text, absent).not.toContain(absent);
    }
    expect(body).toMatchObject({
      orderNumber: 'SO-0001',
      status: 'shipped',
      paymentStatus: 'PAID',
      total: 100,
      currency: 'TTD',
      items: [{ name: 'Widget', quantity: 2, unitPrice: 45, total: 90 }],
      shipments: [{ carrier: 'DHL', trackingNumber: 'TRK1', status: 'IN_TRANSIT' }],
      business: { name: 'Store' },
    });
    expect(body.createdAt).toBeTruthy();
    expect(body.statusTimeline.map((e: { status: string }) => e.status)).toEqual(['placed', 'shipped']);
  });
});
