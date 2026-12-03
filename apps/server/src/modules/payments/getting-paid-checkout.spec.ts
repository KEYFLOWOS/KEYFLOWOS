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
 *
 * Review repair (CGP correctness CR-1, CR-2; OQ-JRN-03 "every method off", recommended default):
 *   GP-09  every method off: the public storefront checkout with no method is refused 400 PAYMENT_METHOD_NOT_OFFERED
 *          before any write; with Cash (also the never-saved default), Bank transfer, or a gateway that takes the
 *          order's currency, a no-method order still passes the gate
 *   GP-10  every method off: a public booking of a service that needs a deposit is refused 400
 *          PAYMENT_METHOD_NOT_OFFERED before any write; a service with no deposit, or a deposit with a method offered,
 *          still books
 *   GP-11  a BANK_TRANSFER storefront order is completed offline (completeOfflineOrder takes it, as CASH and MANUAL);
 *          the refusal for a provider-settled order names bank transfer
 *   GP-12  review SEC-CGP-2: the public slug read of a closed store publishes no bank details (an open store's does)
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
import { CommerceService } from '../commerce/commerce.service';
import { IdentityService } from '../identity/identity.service';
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
  const place = (paymentMethod: string | undefined) =>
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

/**
 * A BookingsService over one open business whose settings are `meta` and one bookable service (`service`); the first
 * step past the payment and deposit gates (assertOwnedRefs) and every write are spies.
 */
function depositBookingFor(meta: unknown, service: { price: number; depositRequired: boolean; depositType: string | null; depositValue: number | null }) {
  const later = vi.fn(async () => {
    throw new Error('wrote');
  });
  const client = {
    business: { findFirstOrThrow: vi.fn(async () => ({ id: 'gp_biz', slug: 'gp-store', currency: 'TTD', storeEnabled: true, metaData: meta })) },
    service: { findFirstOrThrow: vi.fn(async () => ({ id: 'gp_service', businessId: 'gp_biz', duration: 60, bufferMins: 0, leadTimeMins: 0, ...service })) },
    contact: { create: later, findFirst: later, upsert: later },
    booking: { create: later },
    invoice: { create: later },
    $transaction: later,
  };
  const commerce = { computeServiceDeposit: CommerceService.prototype.computeServiceDeposit };
  const svc = new BookingsService({ client } as never, { emit: vi.fn() } as never, {} as never, commerce as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const pastGates = vi.fn(async () => {
    throw new Error('past the payment gates');
  });
  vi.spyOn(svc as unknown as { assertOwnedRefs: () => Promise<void> }, 'assertOwnedRefs').mockImplementation(pastGates);
  const book = (paymentMethod?: string) =>
    svc.publicCreateBooking({
      businessId: 'gp_biz',
      serviceId: 'gp_service',
      startTime: new Date('2027-01-05T14:00:00.000Z'),
      contact: { firstName: 'GP', email: 'gp@test.local' },
      paymentMethod,
      storefrontSlug: 'gp-store',
    });
  return { book, later, pastGates };
}

/** A StoreOrderService holding one unpaid STOREFRONT order paid by `paymentMethod`; the completion's writes are spies. */
function offlineCompletionFor(paymentMethod: string) {
  const write = vi.fn(async () => {
    throw new Error('completing');
  });
  const order = { id: 'gp_order', businessId: 'gp_biz', type: 'STOREFRONT', paymentMethod, paymentStatus: 'UNPAID', status: 'PENDING', total: 30, currency: 'TTD', metadata: {} };
  const client = {
    marketplaceOrder: { findFirst: vi.fn(async () => order), findUnique: vi.fn(async () => order), update: write, updateMany: write },
    invoice: { create: write, findFirst: write },
    $transaction: write,
  };
  const svc = new StoreOrderService({ client } as never, { emit: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const internals = svc as unknown as { assertMemberMayRecordPayments: () => Promise<void>; completeCheckout: () => Promise<unknown> };
  vi.spyOn(internals, 'assertMemberMayRecordPayments').mockResolvedValue(undefined);
  vi.spyOn(internals, 'completeCheckout').mockImplementation(write);
  return { complete: () => svc.completeOfflineOrder('gp_order', 'gp_biz', 'gp_actor'), write };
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
  it('GP-09: every method off, the public storefront checkout with no method is refused 400 PAYMENT_METHOD_NOT_OFFERED, before any write', async () => {
    for (const meta of [ALL_OFF, { ...ALL_OFF, bankTransferEnabled: true }, { ...ALL_OFF, paypalClientId: 'a', paypalClientSecret: 'b', paypalWebhookId: 'c' }]) {
      const { place, writes } = storeOrderFor(meta);
      const body = await refusal(() => place(undefined));
      // At 9a0f20c5c: the order was written with no method (here: the first write spy throws 'wrote'). PayPal does not
      // take this TTD order (D-106), and bank transfer with no bank details is not offered.
      expect(body?.code, `${JSON.stringify(meta)}: ${body?.message}`).toBe(PAYMENT_METHOD_NOT_OFFERED);
      expect(writes.transaction).not.toHaveBeenCalled();
      expect(writes.create).not.toHaveBeenCalled();
    }
  });

  it('GP-09 control: a no-method order passes the gate with Cash (also never saved), Bank transfer, or a gateway taking the currency', async () => {
    for (const meta of [{}, null, CASH_ON_BANK_OFF, CASH_OFF_BANK_ON, { ...ALL_OFF, ...OWN_WIPAY }, { ...ALL_OFF, stripePublishableKey: 'a', stripeSecretKey: 'b', stripeWebhookSecret: 'c' }]) {
      const { place } = storeOrderFor(meta);
      const body = await refusal(() => place(undefined));
      expect(body?.code, `${JSON.stringify(meta)}: ${body?.message}`).not.toBe(PAYMENT_METHOD_NOT_OFFERED);
    }
  });

  it('GP-10: every method off, a public booking of a service needing a deposit is refused 400 PAYMENT_METHOD_NOT_OFFERED, before any write', async () => {
    for (const service of [
      { price: 100, depositRequired: true, depositType: 'FIXED', depositValue: 25 },
      { price: 100, depositRequired: true, depositType: 'PERCENT', depositValue: 50 },
    ]) {
      const { book, later, pastGates } = depositBookingFor(ALL_OFF, service);
      const body = await refusal(() => book(undefined));
      // At 9a0f20c5c: the booking went on (here: the step past the gates), and a deposit invoice was drawn up.
      expect(body?.code, `${JSON.stringify(service)}: ${body?.message}`).toBe(PAYMENT_METHOD_NOT_OFFERED);
      expect(pastGates).not.toHaveBeenCalled();
      expect(later).not.toHaveBeenCalled();
    }
  });

  it('GP-10 control: a booking with no deposit still books with every method off; a deposit booking books when a method is offered', async () => {
    for (const [meta, service, method] of [
      [ALL_OFF, { price: 100, depositRequired: false, depositType: null, depositValue: null }, undefined],
      [ALL_OFF, { price: 0, depositRequired: true, depositType: 'FIXED', depositValue: 25 }, undefined],
      [ALL_OFF, { price: 100, depositRequired: true, depositType: 'FIXED', depositValue: 0 }, undefined],
      [{}, { price: 100, depositRequired: true, depositType: 'FIXED', depositValue: 25 }, undefined],
      [CASH_OFF_BANK_ON, { price: 100, depositRequired: true, depositType: 'FIXED', depositValue: 25 }, 'BANK_TRANSFER'],
      [{ ...ALL_OFF, ...OWN_WIPAY }, { price: 100, depositRequired: true, depositType: 'FIXED', depositValue: 25 }, undefined],
    ] as const) {
      const { book, pastGates } = depositBookingFor(meta, service);
      const body = await refusal(() => book(method));
      const label = `${JSON.stringify(meta)} ${JSON.stringify(service)} ${method ?? 'no method'}`;
      expect(body?.code, `${label}: ${body?.message}`).not.toBe(PAYMENT_METHOD_NOT_OFFERED);
      expect(pastGates, `${label} passes the payment gates`).toHaveBeenCalled();
    }
  });

  it('GP-11: a BANK_TRANSFER storefront order is completed offline, as CASH and MANUAL; a provider order is refused, naming bank transfer', async () => {
    for (const method of ['BANK_TRANSFER', 'CASH', 'MANUAL']) {
      const { complete, write } = offlineCompletionFor(method);
      const body = await refusal(complete);
      // Past the method check the completion reaches its write (the spy throws 'completing', not a 400).
      expect(body?.message ?? '', method).not.toMatch(/completed offline/);
      expect(write, `${method} reaches the completion`).toHaveBeenCalled();
    }
    const provider = await refusal(offlineCompletionFor('WIPAY').complete);
    expect(provider?.message ?? '').toMatch(/completed offline/);
    // At 9a0f20c5c: "Only a storefront order paid in cash or manually is completed offline".
    expect(provider?.message ?? '').toMatch(/bank transfer/i);
  });
  it('GP-12 (review SEC-CGP-2): the public slug read of a closed store publishes no bank details; an open store\'s does', async () => {
    const readFor = (storeEnabled: boolean) => {
      const client = { business: { findFirst: vi.fn(async () => ({ id: 'gp_biz', name: 'GP', slug: 'gp-store', storeEnabled, metaData: CASH_OFF_BANK_ON })) } };
      return new IdentityService({ client } as never, {} as never, {} as never).getPublicBusiness('gp-store');
    };
    const open = await readFor(true);
    expect(open.gettingPaid.bankTransfer?.bankAccountNumber).toBe(BANK.bankAccountNumber);
    const closed = await readFor(false);
    // At 9a0f20c5c: the closed store's bank name and account number were published.
    expect(closed.gettingPaid.bankTransfer).toBeNull();
    expect(JSON.stringify(closed)).not.toContain(BANK.bankAccountNumber);
    expect(JSON.stringify(closed)).not.toContain(BANK.bankName);
  });
});
