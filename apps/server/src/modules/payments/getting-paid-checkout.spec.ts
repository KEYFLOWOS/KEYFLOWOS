/**
 * CHECKOUT-GETTING-PAID (FU-L-061, RND-D-V1-JOURNEYS section 3.1; rulings D-18, D-69, D-105, D-106, D-138, D-333,
 * D-388; owner question OQ-JRN-03, recommended default): Settings > Getting paid drives what a customer can pay with,
 * through one reader (@keyflow/shared readGettingPaid).
 *
 * At origin/main 1be773a82:
 *   - the storefront gateway list carried only gateways (WiPay, PayPal, Stripe): nothing said whether the business
 *     takes cash or bank transfer;
 *   - the public storefront checkout and the public booking took CASH and MANUAL from anyone, whatever Getting paid
 *     said (storefront-checkout-methods.ts, bookings.service.ts assertPublicPaymentMethodOffered), and refused
 *     BANK_TRANSFER as unsupported;
 *   - store readiness read `metaData.paymentConfig`, a key nothing writes, so its "No Payment Method" blocker failed
 *     for every business, WiPay or cash included;
 *   - the Today tick read Getting paid with its own rules (PayPal without a webhook id, bank transfer with no bank
 *     details, and the dead `paymentConfig`).
 *
 *   GP-01  the gateway list for a business with cash off and bank transfer on (with its bank details) carries
 *          bankTransfer and not cash
 *   GP-02  OQ-JRN-03 default: a business that never saved Getting paid is listed cash, not bank transfer; bank
 *          transfer turned on without its bank details is not listed
 *   GP-03  the public storefront checkout (StoreOrderService.createOrder) refuses CASH and MANUAL with 400
 *          PAYMENT_METHOD_NOT_OFFERED when cash is off, before any write; BANK_TRANSFER likewise when bank transfer
 *          is off
 *   GP-04  the public booking (BookingsService.publicCreateBooking) refuses CASH and MANUAL with 400
 *          PAYMENT_METHOD_NOT_OFFERED when cash is off, and BANK_TRANSFER when bank transfer is off, before any write
 *   GP-05  BANK_TRANSFER is a checkout method, paid outside a provider (D-18)
 *   GP-06  store readiness: a business with its own WiPay pair, or with cash turned on, or with bank transfer set up,
 *          does not raise the no-payment blocker; one that never saved Getting paid still does
 *   GP-07  the Today tick reads the same: set up with WiPay, cash on or bank transfer; not with a PayPal pair that
 *          cannot settle (no webhook id, D-138), bank transfer without bank details, or the unwritten paymentConfig
 *   GP-08  parity: the shared reader's gateway readings equal the server's own credential readers (resolveWipayMerchant,
 *          storePaypalCredentials, storeStripeCredentials) for every row of a settings table
 */
import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { readGettingPaid } from '@keyflow/shared';
import { PaymentsService } from './payments.service';
import { PAYMENT_METHOD_NOT_OFFERED, STOREFRONT_CHECKOUT_METHODS, storePaypalCredentials, storeStripeCredentials } from './storefront-checkout-methods';
import { resolveWipayMerchant, wipayMerchantComplete } from '../../core/connectors/implementations/wipay-merchant';
import { StoreOrderService } from '../site/store-order.service';
import { BookingsService } from '../bookings/bookings.service';
import { StoreReadinessService } from '../commerce/store-readiness.service';
import { hasConfiguredPaymentMethod } from '../business-command-center/today.service';

const BANK = { bankName: 'GP Test Bank', bankAccountNumber: '000111222' };
const CASH_OFF_BANK_ON = { cashEnabled: false, bankTransferEnabled: true, ...BANK };
const CASH_ON_BANK_OFF = { cashEnabled: true, bankTransferEnabled: false };
const ALL_OFF = { cashEnabled: false, bankTransferEnabled: false };
const OWN_WIPAY = { wipayApiKey: 'gp-wipay-key-fake', wipayAccountNumber: '4400000000' };

/** The 400 body a refused call answered, or null when it did not refuse with a 400. */
async function refusal(call: () => Promise<unknown>): Promise<{ code?: string; message?: string } | null> {
  try {
    await call();
  } catch (err: unknown) {
    if (err instanceof BadRequestException) return err.getResponse() as { code?: string; message?: string };
    return { message: `not a 400: ${(err as Error)?.message ?? String(err)}` };
  }
  return null;
}

function gatewaysFor(meta: unknown, currency = 'TTD'): Promise<Array<{ id: string }>> {
  const prisma = { client: { business: { findUnique: async () => ({ metaData: meta, currency }) } } };
  return new PaymentsService(prisma as never, {} as never, {} as never, {} as never).getStorefrontGateways('gp_biz', currency);
}

/** A StoreOrderService whose totals are fixed and whose every write is a spy. */
function storeOrderFor(meta: unknown) {
  const writes = {
    transaction: vi.fn(async () => {
      throw new Error('wrote');
    }),
    create: vi.fn(async () => {
      throw new Error('wrote');
    }),
  };
  const client = {
    business: { findUnique: vi.fn(async () => ({ metaData: meta, currency: 'TTD' })) },
    marketplaceOrder: { create: writes.create },
    $transaction: writes.transaction,
  };
  const svc = new StoreOrderService({ client } as never, { emit: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  vi.spyOn(svc, 'calculateOrderTotals').mockResolvedValue({
    subtotal: 30,
    shippingFee: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 30,
    currency: 'TTD',
    taxRate: 0,
    promo: null,
    shipping: null,
  } as never);
  const place = (paymentMethod: string) =>
    svc.createOrder({
      businessId: 'gp_biz',
      cartItems: [{ productId: 'gp_product', quantity: 1 }],
      customerInfo: { name: 'GP Customer' },
      paymentMethod,
      storefrontSlug: 'gp-store',
    });
  return { place, writes };
}

/** A BookingsService over one open business whose settings are `meta`; every read past the business is a spy. */
function bookingsFor(meta: unknown) {
  const later = vi.fn(async () => {
    throw new Error('read past the payment gate');
  });
  const client = {
    business: { findFirstOrThrow: vi.fn(async () => ({ id: 'gp_biz', slug: 'gp-store', currency: 'TTD', storeEnabled: true, metaData: meta })) },
    service: { findFirstOrThrow: later, findFirst: later },
    contact: { create: later, findFirst: later, upsert: later },
    booking: { create: later },
    $transaction: later,
  };
  const svc = new BookingsService({ client } as never, { emit: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const book = (paymentMethod: string) =>
    svc.publicCreateBooking({
      businessId: 'gp_biz',
      serviceId: 'gp_service',
      startTime: new Date('2027-01-05T14:00:00.000Z'),
      contact: { firstName: 'GP', email: 'gp@test.local' },
      paymentMethod,
      storefrontSlug: 'gp-store',
    });
  return { book, later };
}

describe('CHECKOUT-GETTING-PAID: Settings > Getting paid drives checkout (FU-L-061)', () => {
  it('GP-01: the storefront gateway list for cash off and bank transfer on carries bankTransfer and not cash', async () => {
    const ids = (await gatewaysFor(CASH_OFF_BANK_ON)).map((g) => g.id);
    // At 1be773a82: [] (the list carried only gateways).
    expect(ids).toContain('bankTransfer');
    expect(ids).not.toContain('cash');
  });

  it('GP-01: cash on and bank transfer off is listed cash and not bankTransfer; WiPay beside it keeps its own rule', async () => {
    const ids = (await gatewaysFor({ ...CASH_ON_BANK_OFF, ...OWN_WIPAY })).map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(['wipay', 'cash']));
    expect(ids).not.toContain('bankTransfer');
  });

  it('GP-02 (OQ-JRN-03 default): a business that never saved Getting paid is listed cash and not bank transfer; bank transfer without its bank details is not listed', async () => {
    expect((await gatewaysFor({})).map((g) => g.id)).toEqual(['cash']);
    expect((await gatewaysFor(null)).map((g) => g.id)).toEqual(['cash']);
    const noDetails = (await gatewaysFor({ cashEnabled: false, bankTransferEnabled: true })).map((g) => g.id);
    expect(noDetails).toEqual([]);
  });

  it('GP-03: the public storefront checkout refuses CASH and MANUAL when cash is off, 400 PAYMENT_METHOD_NOT_OFFERED, before any write', async () => {
    for (const method of ['CASH', 'MANUAL']) {
      const { place, writes } = storeOrderFor(CASH_OFF_BANK_ON);
      const body = await refusal(() => place(method));
      // At 1be773a82: the order went on to be written (here: the first write spy throws 'wrote').
      expect(body?.code, `${method}: ${body?.message}`).toBe(PAYMENT_METHOD_NOT_OFFERED);
      expect(writes.transaction).not.toHaveBeenCalled();
      expect(writes.create).not.toHaveBeenCalled();
    }
  });

  it('GP-03: the public storefront checkout refuses BANK_TRANSFER when bank transfer is off, before any write; cash on takes CASH past the gate', async () => {
    const off = storeOrderFor(CASH_ON_BANK_OFF);
    const body = await refusal(() => off.place('BANK_TRANSFER'));
    expect(body?.code, body?.message).toBe(PAYMENT_METHOD_NOT_OFFERED);
    expect(off.writes.transaction).not.toHaveBeenCalled();
    expect(off.writes.create).not.toHaveBeenCalled();

    // Control: CASH with cash on passes the gate and reaches the write (the spy).
    const on = storeOrderFor(CASH_ON_BANK_OFF);
    const passed = await refusal(() => on.place('CASH'));
    expect(passed?.code).not.toBe(PAYMENT_METHOD_NOT_OFFERED);
  });

  it('GP-04: the public booking refuses CASH and MANUAL when cash is off, and BANK_TRANSFER when bank transfer is off, before any write', async () => {
    for (const [meta, method] of [
      [CASH_OFF_BANK_ON, 'CASH'],
      [CASH_OFF_BANK_ON, 'MANUAL'],
      [CASH_ON_BANK_OFF, 'BANK_TRANSFER'],
      [ALL_OFF, 'CASH'],
    ] as const) {
      const { book, later } = bookingsFor(meta);
      const body = await refusal(() => book(method));
      // At 1be773a82: CASH and MANUAL were taken (here: the read past the gate), BANK_TRANSFER refused as unsupported.
      expect(body?.code, `${method}: ${body?.message}`).toBe(PAYMENT_METHOD_NOT_OFFERED);
      expect(later).not.toHaveBeenCalled();
    }
  });

  it('GP-04 control: the public booking takes CASH with cash on, BANK_TRANSFER with bank transfer set up, and CASH for a business that never saved Getting paid (OQ-JRN-03)', async () => {
    for (const [meta, method] of [
      [CASH_ON_BANK_OFF, 'CASH'],
      [CASH_OFF_BANK_ON, 'BANK_TRANSFER'],
      [{}, 'CASH'],
      [{}, 'MANUAL'],
    ] as const) {
      const { book, later } = bookingsFor(meta);
      const body = await refusal(() => book(method));
      expect(body?.code, `${method}: ${body?.message}`).not.toBe(PAYMENT_METHOD_NOT_OFFERED);
      expect(later, `${method} passes the payment gate`).toHaveBeenCalled();
    }
  });

  it('GP-05: BANK_TRANSFER is a checkout method', () => {
    expect(STOREFRONT_CHECKOUT_METHODS).toContain('BANK_TRANSFER');
  });

  describe('GP-06: store readiness reads Getting paid', () => {
    const readinessFor = async (meta: unknown) => {
      const db = {
        business: { findUnique: vi.fn(async () => ({ name: 'GP', slug: 'gp', storeEnabled: true, metaData: meta })) },
        emailCampaign: { findMany: vi.fn(async () => []) },
        promoCode: { count: vi.fn(async () => 0) },
        product: { findMany: vi.fn(async () => []) },
        marketplaceOrder: { findMany: vi.fn(async () => []), aggregate: vi.fn(async () => ({ _sum: {}, _count: 0 })), count: vi.fn(async () => 0) },
      };
      const svc = new StoreReadinessService({ client: db } as never, {} as never);
      vi.spyOn(svc, 'buildStoreGraph').mockResolvedValue({
        mappings: [],
        liveCount: 0,
        draftCount: 0,
        driftCount: 0,
        totalProducts: 0,
        totalServices: 0,
        serviceNameIndex: {},
      });
      const result = await svc.getReadiness('gp_biz').catch((err: unknown) => {
        throw new Error(`readiness failed: ${(err as Error).message}`);
      });
      return result.items.find((i) => i.id === 'no-payment');
    };

    it.each([
      ['its own WiPay pair', OWN_WIPAY],
      ['cash turned on', CASH_ON_BANK_OFF],
      ['bank transfer set up', CASH_OFF_BANK_ON],
    ])('a business with %s has no no-payment blocker', async (_label, meta) => {
      const item = await readinessFor(meta);
      expect(item?.severity).toBe('blocker');
      // At 1be773a82: unresolved for every business (it read metaData.paymentConfig, which nothing writes).
      expect(item?.resolved).toBe(true);
    });

    it('a business that never saved Getting paid, or turned everything off, still has the blocker', async () => {
      expect((await readinessFor({}))?.resolved).toBe(false);
      expect((await readinessFor(ALL_OFF))?.resolved).toBe(false);
    });
  });

  it('GP-07: the Today tick reads the same Getting paid', () => {
    expect(hasConfiguredPaymentMethod(OWN_WIPAY)).toBe(true);
    expect(hasConfiguredPaymentMethod(CASH_ON_BANK_OFF)).toBe(true);
    expect(hasConfiguredPaymentMethod(CASH_OFF_BANK_ON)).toBe(true);
    expect(hasConfiguredPaymentMethod({ paypalClientId: 'id', paypalClientSecret: 'secret', paypalWebhookId: 'wh' })).toBe(true);
    // Not set up: nothing saved, every method off, a PayPal pair that cannot settle (D-138: no webhook id), bank
    // transfer with no bank details, and the dead paymentConfig key nothing writes.
    expect(hasConfiguredPaymentMethod({})).toBe(false);
    expect(hasConfiguredPaymentMethod(ALL_OFF)).toBe(false);
    expect(hasConfiguredPaymentMethod({ paypalClientId: 'id', paypalClientSecret: 'secret' })).toBe(false);
    expect(hasConfiguredPaymentMethod({ bankTransferEnabled: true })).toBe(false);
    expect(hasConfiguredPaymentMethod({ paymentConfig: { bankTransfer: { enabled: true } } })).toBe(false);
  });

  it('GP-08: the shared reader agrees with the server credential readers on every row', () => {
    const rows: unknown[] = [
      null,
      {},
      'not-an-object',
      [],
      OWN_WIPAY,
      { wipayApiKey: '123', wipayAccountNumber: '4400000000' },
      { wipayApiKey: ' 123 ', wipayAccountNumber: 4400000000 },
      { wipayApiKey: 'k', wipayAccountNumber: '' },
      { wipayApiKey: 99, wipayAccountNumber: 1 },
      { paypalClientId: 'a', paypalClientSecret: 'b', paypalWebhookId: 'c' },
      { paypalClientId: 'a', paypalClientSecret: 'b' },
      { paypalClientId: ' ', paypalClientSecret: 'b', paypalWebhookId: 'c' },
      { stripePublishableKey: 'a', stripeSecretKey: 'b', stripeWebhookSecret: 'c' },
      { stripePublishableKey: 'a', stripeSecretKey: 'b' },
    ];
    for (const meta of rows) {
      const read = readGettingPaid(meta);
      const label = JSON.stringify(meta);
      expect(read.wipay, `wipay ${label}`).toBe(wipayMerchantComplete(resolveWipayMerchant(meta)));
      expect(read.paypal, `paypal ${label}`).toBe(storePaypalCredentials(meta) !== null);
      expect(read.stripe, `stripe ${label}`).toBe(storeStripeCredentials(meta) !== null);
    }
  });
});
