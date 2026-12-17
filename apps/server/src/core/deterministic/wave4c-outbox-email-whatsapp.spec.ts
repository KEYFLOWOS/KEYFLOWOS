import { describe, it, expect, vi } from 'vitest';
import { DurableOutboxService } from './durable-outbox.service';
import type { PrismaOutboxClient } from './prisma-outbox-store';
import { WhatsAppService } from '../../modules/whatsapp/whatsapp.service';
import { TransactionalEmailService } from '../../modules/notifications/transactional-email.service';

interface FakeOutboxRow {
  id: string;
  businessId: string;
  idempotencyKey: string;
  status: string;
  requestHash: string | null;
  response: unknown;
  error: string | null;
  createdAt: Date;
}

function createFakeOutboxDb() {
  const rows: FakeOutboxRow[] = [];
  let seq = 0;

  const idempotencyKey: PrismaOutboxClient['idempotencyKey'] = {
    create: vi.fn(async ({ data }) => {
      const row: FakeOutboxRow = {
        id: `row_${++seq}`,
        businessId: data.businessId,
        idempotencyKey: data.idempotencyKey,
        status: data.status,
        requestHash: data.requestHash ?? null,
        response: data.response ?? null,
        error: data.error ?? null,
        createdAt: new Date(1_700_000_000_000 + seq),
      };
      rows.push(row);
      return row;
    }),
    findMany: vi.fn(async ({ where, take }) => {
      const list = rows
        .filter((r) => {
          if (where.idempotencyKey?.startsWith && !r.idempotencyKey.startsWith(where.idempotencyKey.startsWith)) {
            return false;
          }
          if (where.businessId && r.businessId !== where.businessId) return false;
          if (where.status && r.status !== where.status) return false;
          return true;
        })
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      return take ? list.slice(0, take) : list;
    }),
    findFirst: vi.fn(async ({ where }) => rows.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null),
    updateMany: vi.fn(async ({ where, data }) => {
      let count = 0;
      for (const r of rows) {
        if (where.id && r.id !== where.id) continue;
        if (where.idempotencyKey && r.idempotencyKey !== where.idempotencyKey) continue;
        if (where.status && r.status !== where.status) continue;
        if (data.status !== undefined) r.status = data.status;
        if (data.response !== undefined) r.response = data.response;
        if (data.error !== undefined) r.error = data.error;
        count += 1;
      }
      return { count };
    }),
  };

  return { rows, client: { idempotencyKey } satisfies PrismaOutboxClient };
}

describe('Wave 4C (D06) — Durable Outbox Expansion for Outbound WhatsApp & Transactional Email', () => {
  it('1. WhatsAppService routes sendInvoiceReminder through DurableOutboxService, retries transient provider failures, and recovers cleanly', async () => {
    const db = createFakeOutboxDb();
    let now = 1_700_000_000_000;
    const prisma = { client: db.client };
    const outbox = new DurableOutboxService(prisma as never, {
      clock: () => now,
      baseRetryDelayMs: 500,
      maxRetryDelayMs: 5_000,
    });

    const wa = new WhatsAppService(
      prisma as never,
      { emit: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      outbox,
    );
    wa.onModuleInit();

    let attempts = 0;
    const sendSpy = vi.spyOn(wa, 'sendMessage').mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) {
        return { success: false, error: 'Meta Graph API 503 Service Unavailable' };
      }
      return { success: true, messageId: 'wamid_recovered_1' };
    });

    const first = await wa.sendInvoiceReminder('biz_tt', '+18685550100', 'Amara', 'INV-0042', 250, 'TTD');
    expect(first.success).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    // Transient error must remain pending in Postgres outbox for retry
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].status).toBe('pending');

    // Advance clock past backoff -> second relay succeeds and completes outbox row
    now += 10_000;
    const recovered = await outbox.relayDue(5);
    expect(recovered).toEqual({ claimed: 1, delivered: 1, retried: 0, deadLettered: 0 });
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(db.rows[0].status).toBe('completed');
  });

  it('2. WhatsAppService does NOT retry permanent config errors (WhatsApp not configured)', async () => {
    const db = createFakeOutboxDb();
    const prisma = { client: db.client };
    const outbox = new DurableOutboxService(prisma as never);
    const wa = new WhatsAppService(
      prisma as never,
      { emit: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      outbox,
    );
    wa.onModuleInit();

    vi.spyOn(wa, 'sendMessage').mockResolvedValue({ success: false, error: 'WhatsApp not configured' });
    await wa.sendBookingConfirmation('biz_no_wa', '+18685550199', 'Devon', 'Consultation', '2026-12-20', '10:00');
    expect(db.rows[0].status).toBe('completed');
  });

  it('3. TransactionalEmailService.sendDurable persists email intent before Gmail call and recovers across restart after transient failure', async () => {
    const db = createFakeOutboxDb();
    let now = 1_700_000_000_000;
    const prisma = { client: db.client };

    // Instance 1 fails transiently on first delivery attempt
    const outbox1 = new DurableOutboxService(prisma as never, {
      clock: () => now,
      baseRetryDelayMs: 500,
      maxRetryDelayMs: 5_000,
    });
    const email1 = new TransactionalEmailService(prisma as never, {} as never, outbox1);
    email1.onModuleInit();
    vi.spyOn(email1, 'send').mockResolvedValueOnce({ status: 'FAILED' });

    const res1 = await email1.sendDurable({
      businessId: 'biz_tt',
      type: 'payment_receipt',
      recipientEmail: 'customer@example.com',
      recipientName: 'Amara',
      contactId: 'cnt_1',
      templateData: { amount: 250, currency: 'TTD' },
    });
    expect(res1.status).toBe('QUEUED');
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].status).toBe('pending');

    // Simulate process restart with brand-new instances sharing the same Postgres table
    now += 10_000;
    const outbox2 = new DurableOutboxService(prisma as never, { clock: () => now });
    const email2 = new TransactionalEmailService(prisma as never, {} as never, outbox2);
    email2.onModuleInit();
    const send2Spy = vi.spyOn(email2, 'send').mockResolvedValueOnce({ status: 'SENT' });

    const summary = await outbox2.relayDue(5);
    expect(summary).toEqual({ claimed: 1, delivered: 1, retried: 0, deadLettered: 0 });
    expect(send2Spy).toHaveBeenCalledTimes(1);
    expect(db.rows[0].status).toBe('completed');
  });
});
