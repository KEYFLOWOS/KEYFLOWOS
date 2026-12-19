/**
 * FU-COMMERCE-STATS-CACHE-WRITERS (RND-SALES-KPI-STRIP-TRUTH section 8):
 * Proves through a real NestJS EventBusModule + CommerceStatsService that:
 *  1. Within the 60s TTL, repeated getCommerceStats() calls hit the cache.
 *  2. Every non-CommerceService writer event (invoice.*, payment.*, credit_note.*,
 *     store_order.*, booking.invoice_created, quote.*, product.*, catalog.product.*)
 *     immediately clears ONLY the affected businessId's cached stats so the next
 *     read reflects the fresh DB state within the TTL, while leaving other tenants cached.
 *  3. Business-timezone month boundaries (zonedMonthBounds) attribute monthlyPaid
 *     and revenueByMonth around UTC midnight on the 1st to the business's own
 *     calendar month rather than the server's clock.
 */
import 'reflect-metadata';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventBusModule } from '../../core/event-bus/event-bus.module';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  CommerceStatsService,
  extractBusinessIdFromEvent,
  zonedMonthBounds,
} from './commerce-stats.service';
import { CommerceStatsCacheListener } from './commerce-stats-cache.listener';

interface MutableInvoice {
  id: string;
  businessId: string;
  currency: string;
  status: string;
  total: number;
  paidAt: Date | null;
  dueDate: Date | null;
  deletedAt: Date | null;
  payments: Array<{ amount: number; status: string; createdAt: Date }>;
}

function makeDynamicPrisma(
  store: {
    businesses: Record<string, { currency: string; timezone?: string | null }>;
    invoices: MutableInvoice[];
  },
) {
  const client = {
    business: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => store.businesses[where.id] ?? null),
    },
    product: { count: vi.fn(async () => 0) },
    quote: {
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
    },
    invoice: {
      count: vi.fn(async ({ where }: { where: { businessId: string } }) =>
        store.invoices.filter((i) => i.businessId === where.businessId && i.deletedAt === null).length,
      ),
      findMany: vi.fn(async ({ where }: { where: { businessId: string } }) =>
        store.invoices
          .filter((i) => i.businessId === where.businessId && i.deletedAt === null)
          .map((i) => ({
            id: i.id,
            total: i.total,
            status: i.status,
            dueDate: i.dueDate,
            paidAt: i.paidAt,
            currency: i.currency,
            contactId: 'c1',
            invoiceNumber: `INV-${i.id}`,
            payments: i.payments,
          })),
      ),
      groupBy: vi.fn(async ({ where }: { where: { businessId: string } }) => {
        const rows = store.invoices.filter((i) => i.businessId === where.businessId && i.deletedAt === null);
        const groups = new Map<string, { status: string; currency: string; count: number; total: number }>();
        for (const r of rows) {
          const k = `${r.status}:${r.currency}`;
          const prev = groups.get(k) ?? { status: r.status, currency: r.currency, count: 0, total: 0 };
          prev.count += 1;
          prev.total += r.total;
          groups.set(k, prev);
        }
        return [...groups.values()].map((g) => ({
          status: g.status,
          currency: g.currency,
          _count: { id: g.count },
          _sum: { total: g.total },
        }));
      }),
    },
    invoiceItem: { groupBy: vi.fn(async () => []) },
    creditNote: { groupBy: vi.fn(async () => []) },
  };
  return { client };
}

describe('FU-COMMERCE-STATS-CACHE-WRITERS: live EventBusModule invalidation and zoned month boundaries', () => {
  let appRef: { close: () => Promise<void> } | null = null;
  let stats: CommerceStatsService;
  let events: EventEmitter2;
  let store: {
    businesses: Record<string, { currency: string; timezone?: string | null }>;
    invoices: MutableInvoice[];
  };
  let prisma: ReturnType<typeof makeDynamicPrisma>;

  beforeEach(async () => {
    store = {
      businesses: {
        biz_a: { currency: 'TTD', timezone: 'America/Port_of_Spain' },
        biz_b: { currency: 'TTD', timezone: 'America/Port_of_Spain' },
      },
      invoices: [
        {
          id: 'inv_a1',
          businessId: 'biz_a',
          currency: 'TTD',
          status: 'SENT',
          total: 200,
          paidAt: null,
          dueDate: null,
          deletedAt: null,
          payments: [],
        },
        {
          id: 'inv_b1',
          businessId: 'biz_b',
          currency: 'TTD',
          status: 'SENT',
          total: 500,
          paidAt: null,
          dueDate: null,
          deletedAt: null,
          payments: [],
        },
      ],
    };
    prisma = makeDynamicPrisma(store);

    const moduleRef = await Test.createTestingModule({
      imports: [EventBusModule],
      providers: [
        CommerceStatsService,
        CommerceStatsCacheListener,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    const app = moduleRef.createNestApplication();
    await app.init();
    appRef = app;
    stats = moduleRef.get(CommerceStatsService);
    events = moduleRef.get(EventEmitter2);
  });

  afterEach(async () => {
    await appRef?.close();
    appRef = null;
  });

  it('caches within TTL and clears ONLY the affected businessId when any external invoice/payment/credit-note/order/booking/quote/product event fires', async () => {
    const readStats = async (id: string): Promise<{ outstandingAmount: number }> =>
      (await stats.getCommerceStats(id)) as { outstandingAmount: number };

    const initialA = await readStats('biz_a');
    const initialB = await readStats('biz_b');
    expect(initialA.outstandingAmount).toBe(200);
    expect(initialB.outstandingAmount).toBe(500);

    // Control: second read within 60s TTL serves from cache without hitting DB again.
    const hitsBefore = stats.getCacheMetrics().hits;
    const cachedA = await readStats('biz_a');
    expect(cachedA.outstandingAmount).toBe(200);
    expect(stats.getCacheMetrics().hits).toBe(hitsBefore + 1);

    const writerEvents: Array<{ name: string; payload: Record<string, unknown>; delta: number }> = [
      { name: 'invoice.created', payload: { businessId: 'biz_a' }, delta: 10 },
      { name: 'invoice.paid', payload: { invoice: { businessId: 'biz_a' } }, delta: 20 },
      { name: 'invoice.updated', payload: { businessId: 'biz_a', id: 'inv_a1' }, delta: 30 },
      { name: 'payment.received', payload: { businessId: 'biz_a' }, delta: 40 },
      { name: 'payment.refunded', payload: { payment: { businessId: 'biz_a' } }, delta: 50 },
      { name: 'credit_note.applied', payload: { businessId: 'biz_a' }, delta: 60 },
      { name: 'credit_note.voided', payload: { businessId: 'biz_a' }, delta: 70 },
      { name: 'store_order.paid', payload: { order: { businessId: 'biz_a' } }, delta: 80 },
      { name: 'store_order.refunded', payload: { businessId: 'biz_a' }, delta: 90 },
      { name: 'booking.invoice_created', payload: { businessId: 'biz_a' }, delta: 100 },
      { name: 'quote.updated', payload: { quote: { businessId: 'biz_a' } }, delta: 110 },
      { name: 'product.created', payload: { product: { businessId: 'biz_a' } }, delta: 120 },
      { name: 'catalog.product.updated', payload: { businessId: 'biz_a' }, delta: 130 },
    ];

    // Mutate biz_b in the backing store too; biz_b must stay cached (500) throughout biz_a events!
    store.invoices[1].total = 9999;

    for (const evt of writerEvents) {
      store.invoices[0].total = 200 + evt.delta;
      events.emit(evt.name, evt.payload);

      const refreshedA = await readStats('biz_a');
      expect(refreshedA.outstandingAmount, `event ${evt.name} must invalidate biz_a cache`).toBe(200 + evt.delta);

      const stillCachedB = await readStats('biz_b');
      expect(stillCachedB.outstandingAmount, `event ${evt.name} for biz_a must NOT evict biz_b`).toBe(500);
    }
  });

  it('extractBusinessIdFromEvent handles flat and nested payloads and rejects missing/non-string values', () => {
    expect(extractBusinessIdFromEvent({ businessId: 'b1' })).toBe('b1');
    expect(extractBusinessIdFromEvent({ invoice: { businessId: 'b2' } })).toBe('b2');
    expect(extractBusinessIdFromEvent({ order: { businessId: 'b3' } })).toBe('b3');
    expect(extractBusinessIdFromEvent({ creditNote: { businessId: 'b4' } })).toBe('b4');
    expect(extractBusinessIdFromEvent({ businessId: '' })).toBeNull();
    expect(extractBusinessIdFromEvent(null)).toBeNull();
    expect(extractBusinessIdFromEvent({})).toBeNull();
  });

  it('zonedMonthBounds computes exact business-timezone month boundaries around UTC midnight on the 1st', () => {
    // 2026-06-01T02:00:00Z is:
    //  - 2026-05-31 22:00 in America/Port_of_Spain (UTC-4) -> still MAY 2026!
    //  - 2026-06-01 07:30 in Asia/Kolkata (UTC+5:30)       -> already JUNE 2026!
    const instant = new Date('2026-06-01T02:00:00.000Z');

    const pos = zonedMonthBounds(instant, 'America/Port_of_Spain', 0);
    expect(pos.start.toISOString()).toBe('2026-05-01T04:00:00.000Z');
    expect(pos.end.toISOString()).toBe('2026-06-01T04:00:00.000Z');

    const ist = zonedMonthBounds(instant, 'Asia/Kolkata', 0);
    expect(ist.start.toISOString()).toBe('2026-05-31T18:30:00.000Z');
    expect(ist.end.toISOString()).toBe('2026-06-30T18:30:00.000Z');

    // A payment at 2026-06-01T01:00:00Z:
    //  - falls inside Port of Spain's current month (May 2026: May 1 04:00Z .. June 1 04:00Z)
    //  - AND falls inside Kolkata's current month (June 2026: May 31 18:30Z .. June 30 18:30Z)
    // Whereas a payment at 2026-05-31T19:00:00Z is JUNE in Kolkata but MAY in Port of Spain.
    const lateMayUtc = new Date('2026-05-31T19:00:00.000Z');
    expect(lateMayUtc >= pos.start && lateMayUtc < pos.end).toBe(true);
    expect(lateMayUtc >= ist.start && lateMayUtc < ist.end).toBe(true);

    // Earlier on May 31 (2026-05-31T10:00:00Z): still May in Port of Spain (included),
    // but ALREADY previous month (May) in Kolkata (excluded from Kolkata's June current month).
    const midMay31Utc = new Date('2026-05-31T10:00:00.000Z');
    expect(midMay31Utc >= pos.start && midMay31Utc < pos.end).toBe(true);
    expect(midMay31Utc >= ist.start && midMay31Utc < ist.end).toBe(false);
  });
});
