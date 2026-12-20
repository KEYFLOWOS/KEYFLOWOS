/**
 * W11-ORDER-METADATA-WRITERS (F-27): AbandonedCheckoutScheduler and
 * ShopifyService.syncOrders write marketplace order metadata through
 * one-statement order-metadata helpers so concurrent writers (statusTimeline,
 * links.contactId, publicToken, abandonedFollowupAt) never overwrite each
 * other, and two concurrent scheduler ticks create at most one task.
 *
 *   OMW-01: runOnce while an appendOrderTimeline step commits during a held
 *           findOrCreateContact. The step is kept, the flag is set, and one
 *           ContactTask is created.
 *   OMW-02: two runOnce calls at once create one ContactTask.
 *   OMW-03: contactTask.create throws once. The flag is taken back, and the
 *           next runOnce creates the task.
 *   OMW-04: syncOrders with a stubbed Shopify response, on an existing Shopify
 *           order carrying statusTimeline, links.contactId, publicToken and
 *           abandonedFollowupAt. All are kept, and financialStatus is updated.
 *   OMW-05: mergeOrderMetadataKeys on another business's order writes nothing.
 *
 * Fixtures carry the pre-allocated v66j_ prefix and are hard-deleted by raw
 * SQL with sqlLikePrefix before and after.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import { appendOrderTimeline, mergeOrderMetadataKeys } from '../src/modules/marketplace/order-metadata';
import { AbandonedCheckoutScheduler } from '../src/modules/public-events/abandoned-checkout.scheduler';
import { ShopifyService, type ShopifyOrder } from '../src/modules/shopify/shopify.service';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v66j_';

const ID = {
  owner: `${P}owner`,
  biz: `${P}biz`,
  otherBiz: `${P}other_biz`,
  contact: `${P}contact`,
};

const CUSTOMER_EMAIL = `${P}buyer@test.local`;

let db: Awaited<typeof import("@keyflow/db")>["db"];
let orderSeq = 0;

async function cleanup() {
  for (const sql of [
    `DELETE FROM contact_tasks WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contact_events WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM marketplace_order_items WHERE order_id IN (SELECT id FROM marketplace_orders WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM marketplace_orders WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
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

async function seedFixtures() {
  await db.user.create({
    data: {
      id: ID.owner,
      email: `${P}owner@test.local`,
      name: `${P}Owner`,
    },
  });
  await db.business.create({
    data: {
      id: ID.biz,
      name: `${P}Business`,
      slug: `${P}business`,
      ownerId: ID.owner,
    },
  });
  await db.business.create({
    data: {
      id: ID.otherBiz,
      name: `${P}Other Business`,
      slug: `${P}other-business`,
      ownerId: ID.owner,
    },
  });
  await db.contact.create({
    data: {
      id: ID.contact,
      businessId: ID.biz,
      firstName: 'Ada',
      lastName: 'Buyer',
      email: CUSTOMER_EMAIL,
      emailNormalized: CUSTOMER_EMAIL.toLowerCase(),
      status: 'CLIENT',
      source: 'storefront',
    },
  });
}

async function seedAbandonedOrder(metadata: Record<string, unknown> = {}) {
  orderSeq += 1;
  const tenHoursAgo = new Date(Date.now() - 10 * 60 * 60 * 1000);
  return db.marketplaceOrder.create({
    data: {
      id: `${P}ord_${orderSeq}`,
      businessId: ID.biz,
      orderNumber: `${P}ORD-${orderSeq}`,
      type: 'STOREFRONT',
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      paymentMethod: 'CARD',
      customerName: 'Ada Buyer',
      customerEmail: CUSTOMER_EMAIL,
      subtotal: 120,
      shippingFee: 10,
      total: 130,
      currency: 'TTD',
      createdAt: tenHoursAgo,
      metadata,
    },
  });
}

function makeScheduler(options?: {
  findOrCreateContact?: (businessId: string, input: Record<string, unknown>) => Promise<{ id: string } | null>;
  prismaClient?: typeof db;
}) {
  const prismaService = { client: options?.prismaClient ?? db } as never;
  const crmService = {
    findOrCreateContact:
      options?.findOrCreateContact ??
      (async (businessId: string, input: { email?: string | null }) => {
        if (businessId !== ID.biz || !input?.email) return null;
        return db.contact.findFirst({
          where: { businessId, emailNormalized: input.email.toLowerCase() },
          select: { id: true },
        });
      }),
  } as never;
  const timelineService = {
    logContactEvent: vi.fn().mockResolvedValue(null),
  } as never;
  return new AbandonedCheckoutScheduler(prismaService, crmService, timelineService);
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;
  await cleanup();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
  await seedFixtures();
});

afterAll(async () => {
  await cleanup();
});

describe('W11-ORDER-METADATA-WRITERS (F-27): one-statement order metadata writes', () => {
  it('OMW-01: runOnce preserves an appendOrderTimeline step committed while findOrCreateContact is held, sets the flag, and creates one task', async () => {
    const order = await seedAbandonedOrder({
      statusTimeline: [{ status: 'placed', timestamp: '2026-12-18T00:00:00.000Z', note: 'Placed' }],
    });

    let signalEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      signalEntered = resolve;
    });
    let releaseContact!: () => void;
    const holdContact = new Promise<void>((resolve) => {
      releaseContact = resolve;
    });

    const scheduler = makeScheduler({
      findOrCreateContact: async (businessId: string, _input: Record<string, unknown>) => {
        if (businessId !== ID.biz) return null;
        signalEntered();
        await holdContact;
        return { id: ID.contact };
      },
    });

    const runPromise = scheduler.runOnce();
    await entered;

    // Commit a concurrent timeline step while findOrCreateContact is still in flight.
    const concurrentStep = {
      status: 'routed',
      timestamp: '2026-12-18T01:00:00.000Z',
      note: 'Concurrent routing step',
    };
    const appended = await appendOrderTimeline(db, ID.biz, order.id, [concurrentStep]);
    expect(appended).toBe(1);

    releaseContact();
    await runPromise;

    const reloaded = await db.marketplaceOrder.findUnique({ where: { id: order.id } });
    const meta = reloaded?.metadata as Record<string, unknown>;
    expect(typeof meta?.abandonedFollowupAt).toBe('string');
    expect(meta?.statusTimeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 'placed' }),
        expect.objectContaining({ status: 'routed', note: 'Concurrent routing step' }),
      ]),
    );

    const tasks = await db.contactTask.findMany({
      where: { businessId: ID.biz, contactId: ID.contact, source: 'abandoned-checkout' },
    });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toContain(order.orderNumber);
  });

  it('OMW-02: two concurrent runOnce calls create exactly one ContactTask', async () => {
    await seedAbandonedOrder({});

    const schedulerA = makeScheduler();
    const schedulerB = makeScheduler();

    await Promise.all([schedulerA.runOnce(), schedulerB.runOnce()]);

    const tasks = await db.contactTask.findMany({
      where: { businessId: ID.biz, contactId: ID.contact, source: 'abandoned-checkout' },
    });
    expect(tasks).toHaveLength(1);
  });

  it('OMW-03: when contactTask.create throws once, the abandonedFollowupAt claim is released and the next runOnce creates the task', async () => {
    const order = await seedAbandonedOrder({});

    let failOnce = true;
    const clientProxy = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'contactTask') {
          return new Proxy(target.contactTask, {
            get(ctTarget, ctProp, ctReceiver) {
              if (ctProp === 'create') {
                return (args: Parameters<typeof db.contactTask.create>[0]) => {
                  if (failOnce && args?.data?.businessId === ID.biz) {
                    failOnce = false;
                    return Promise.reject(new Error('v66j_ simulated contactTask.create failure'));
                  }
                  return ctTarget.create(args);
                };
              }
              return Reflect.get(ctTarget, ctProp, ctReceiver);
            },
          });
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const scheduler = makeScheduler({ prismaClient: clientProxy });
    await scheduler.runOnce();

    // Flag must be taken back after failure, and no task created yet.
    const afterFailure = await db.marketplaceOrder.findUnique({ where: { id: order.id } });
    expect((afterFailure?.metadata as Record<string, unknown> | null)?.abandonedFollowupAt).toBeUndefined();
    const tasksAfterFailure = await db.contactTask.findMany({
      where: { businessId: ID.biz, contactId: ID.contact, source: 'abandoned-checkout' },
    });
    expect(tasksAfterFailure).toHaveLength(0);

    // Next tick retries and succeeds.
    await scheduler.runOnce();
    const afterRetry = await db.marketplaceOrder.findUnique({ where: { id: order.id } });
    expect(typeof (afterRetry?.metadata as Record<string, unknown> | null)?.abandonedFollowupAt).toBe('string');
    const tasksAfterRetry = await db.contactTask.findMany({
      where: { businessId: ID.biz, contactId: ID.contact, source: 'abandoned-checkout' },
    });
    expect(tasksAfterRetry).toHaveLength(1);
  });

  it('OMW-04: ShopifyService.syncOrders preserves statusTimeline, links.contactId, publicToken and abandonedFollowupAt while updating financialStatus', async () => {
    const shopifyId = 996600404;
    const existingTimeline = [
      { status: 'placed', timestamp: '2026-12-17T12:00:00.000Z', note: 'Placed on Shopify' },
      { status: 'routed', timestamp: '2026-12-17T12:05:00.000Z', note: 'Routed to warehouse' },
    ];
    const existingOrder = await db.marketplaceOrder.create({
      data: {
        id: `${P}shopify_ord`,
        businessId: ID.biz,
        orderNumber: `#${P}1004`,
        type: 'STOREFRONT',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        customerName: 'Ada Buyer',
        customerEmail: CUSTOMER_EMAIL,
        subtotal: 250,
        shippingFee: 0,
        total: 250,
        currency: 'TTD',
        metadata: {
          shopifyOrderId: shopifyId,
          financialStatus: 'pending',
          fulfillmentStatus: null,
          source: 'shopify',
          statusTimeline: existingTimeline,
          links: { contactId: ID.contact },
          publicToken: `${P}pub_tok_keep`,
          abandonedFollowupAt: '2026-12-17T19:00:00.000Z',
        },
      },
    });

    const emitted: Array<{ name: string; payload: unknown }> = [];
    const eventsStub = {
      emit: (name: string, payload: unknown) => {
        emitted.push({ name, payload });
      },
    } as never;
    const catalogStub = {} as never;
    const shopify = new ShopifyService({ client: db } as never, eventsStub, catalogStub);

    vi.spyOn(shopify as unknown as { getCredentials: (...args: unknown[]) => Promise<unknown> }, 'getCredentials').mockResolvedValue({
      shopDomain: 'v66j-test.myshopify.com',
      accessToken: 'shpat_v66j_stub',
    });

    const shopifyPayload: ShopifyOrder = {
      id: shopifyId,
      name: `#${P}1004`,
      email: CUSTOMER_EMAIL,
      financial_status: 'paid',
      fulfillment_status: 'fulfilled',
      total_price: '250.00',
      currency: 'TTD',
      created_at: '2026-12-17T12:00:00.000Z',
      customer: {
        id: 77001,
        email: CUSTOMER_EMAIL,
        first_name: 'Ada',
        last_name: 'Buyer',
      },
      line_items: [
        {
          product_id: 101,
          variant_id: 202,
          title: 'Hearing Aid Filter Pack',
          quantity: 2,
          price: '125.00',
        },
      ],
    };
    vi.spyOn(shopify as unknown as { shopifyRequest: (...args: unknown[]) => Promise<unknown> }, 'shopifyRequest').mockResolvedValue({ orders: [shopifyPayload] });

    const res = await shopify.syncOrders(ID.biz);
    expect(res).toEqual({ imported: 0, updated: 1 });

    const reloaded = await db.marketplaceOrder.findUnique({ where: { id: existingOrder.id } });
    expect(reloaded?.paymentStatus).toBe('PAID');
    const meta = reloaded?.metadata as Record<string, unknown>;
    expect(meta.shopifyOrderId).toBe(shopifyId);
    expect(meta.financialStatus).toBe('paid');
    expect(meta.fulfillmentStatus).toBe('fulfilled');
    expect(meta.source).toBe('shopify');
    expect(meta.lineItems).toHaveLength(1);
    // All pre-existing non-Shopify keys MUST survive syncOrders unchanged.
    expect(meta.statusTimeline).toEqual(existingTimeline);
    expect(meta.links).toEqual({ contactId: ID.contact });
    expect(meta.publicToken).toBe(`${P}pub_tok_keep`);
    expect(meta.abandonedFollowupAt).toBe('2026-12-17T19:00:00.000Z');
  });

  it('OMW-05: mergeOrderMetadataKeys on another business order writes nothing', async () => {
    const order = await seedAbandonedOrder({
      publicToken: `${P}untouched_tok`,
    });

    const count = await mergeOrderMetadataKeys(db, ID.otherBiz, order.id, {
      financialStatus: 'hacked',
      publicToken: 'overwritten',
    });
    expect(count).toBe(0);

    const reloaded = await db.marketplaceOrder.findUnique({ where: { id: order.id } });
    expect(reloaded?.metadata).toEqual({ publicToken: `${P}untouched_tok` });
  });
});
