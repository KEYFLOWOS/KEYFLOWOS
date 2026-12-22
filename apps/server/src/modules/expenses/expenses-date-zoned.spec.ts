import 'reflect-metadata';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ExpensesService } from './expenses.service';
import { beginOfZonedDay, endOfZonedDay } from '../finance/ledger-balance.service';

interface MockExpenseRow {
  id: string;
  businessId: string;
  description: string;
  amount: number;
  currency: string;
  date: Date;
  status: string;
  dueDate?: Date | null;
  paidAt?: Date | null;
  vendor?: string | null;
  category?: { name: string } | null;
  categoryId?: string | null;
  paymentMethod?: string | null;
  tags?: string[];
  isRecurring?: boolean;
  notes?: string | null;
  items?: null;
  deletedAt: Date | null;
}

function makeHarness(opts: { timezone?: string | null; storedRows?: MockExpenseRow[] } = {}) {
  const tz = 'timezone' in opts ? opts.timezone : 'America/Port_of_Spain';
  const created: MockExpenseRow[] = [];
  const updated: Array<Record<string, unknown>> = [];
  const postedPaid: Array<{ date: Date }> = [];
  const postedBill: Array<{ date: Date }> = [];
  const postedBillPaid: Array<{ paidAt: Date }> = [];
  const findManyWhere: Array<Record<string, unknown>> = [];

  const existingBill: MockExpenseRow = {
    id: 'exp_bill_1',
    businessId: 'biz_zoned',
    description: 'Vendor invoice',
    amount: 250,
    currency: 'TTD',
    date: new Date('2026-12-01T04:00:00.000Z'),
    status: 'BILL',
    dueDate: new Date('2026-12-31T04:00:00.000Z'),
    paidAt: null,
    items: null,
    deletedAt: null,
  };

  const existingPaid: MockExpenseRow = {
    id: 'exp_paid_1',
    businessId: 'biz_zoned',
    description: 'Supplies',
    amount: 150,
    currency: 'TTD',
    date: new Date('2026-12-01T04:00:00.000Z'),
    status: 'PAID',
    dueDate: null,
    paidAt: new Date('2026-12-01T04:00:00.000Z'),
    items: null,
    deletedAt: null,
  };

  const tx = {
    expense: {
      create: vi.fn(async ({ data }: { data: Omit<MockExpenseRow, 'id' | 'deletedAt'> }) => {
        const row: MockExpenseRow = { id: `exp_${created.length + 1}`, deletedAt: null, ...data };
        created.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        updated.push(data);
        return { ...existingPaid, id: where.id, ...data };
      }),
      updateMany: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        updated.push(data);
        return { count: 1 };
      }),
      findFirst: vi.fn(async ({ where }: { where: { id?: string } }) =>
        where?.id === existingBill.id ? existingBill : existingPaid,
      ),
      findUniqueOrThrow: vi.fn(async () => ({
        ...existingBill,
        status: 'PAID',
        paidAt: (updated[updated.length - 1]?.paidAt as Date | undefined) ?? existingBill.date,
      })),
    },
    journalEntry: {
      findFirst: vi.fn(async () => null),
    },
    $queryRaw: vi.fn(async () => [existingBill]),
    $executeRaw: vi.fn(async () => 1),
  };

  const prismaClient = {
    business: {
      findUnique: vi.fn(async () => ({
        id: 'biz_zoned',
        currency: 'TTD',
        timezone: tz,
      })),
    },
    expense: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string } }) =>
        where?.id === existingBill.id ? existingBill : existingPaid,
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        findManyWhere.push(where);
        return opts.storedRows ?? created;
      }),
      count: vi.fn(async () => (opts.storedRows ?? created).length),
      aggregate: vi.fn(async () => ({ _sum: { amount: 0 }, _count: 0 })),
    },
    expenseBudget: {
      findMany: vi.fn(async () => [
        { id: 'bud_1', categoryId: 'cat_1', amount: 500, month: 12, year: 2026, category: { name: 'Supplies' } },
      ]),
    },
    journalEntry: {
      findFirst: vi.fn(async () => null),
    },
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };

  const posting = {
    onExpensePaid: vi.fn(async (payload: { date: Date }) => {
      postedPaid.push({ date: payload.date });
    }),
    onBillCreated: vi.fn(async (payload: { date: Date }) => {
      postedBill.push({ date: payload.date });
    }),
    onBillPaid: vi.fn(async (payload: { paidAt: Date }) => {
      postedBillPaid.push({ paidAt: payload.paidAt });
    }),
    onExpenseEdited: vi.fn(async () => undefined),
    isPosted: vi.fn(async () => false),
  };

  const events = { emit: vi.fn() };
  const timeline = { recordEvent: vi.fn(async () => undefined) };

  const service = new ExpensesService(
    { client: prismaClient } as never,
    events as never,
    posting as never,
    timeline as never,
    undefined as never,
  );

  return { service, created, updated, postedPaid, postedBill, postedBillPaid, findManyWhere };
}

describe('FU-EXPENSE-DATE-UTC-MIDNIGHT: date-only expenses and bills store business-zone start of day', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('[EDZ-01] negative-offset business (America/Port_of_Spain, UTC-4): 1st-of-month expense and bill land inside that day and month, never the prior day/month', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));

    const tz = 'America/Port_of_Spain';
    const { service, created, postedPaid, postedBill } = makeHarness({ timezone: tz });

    await service.createExpense({
      businessId: 'biz_zoned',
      description: 'Cash supplies on Dec 1',
      amount: 150,
      date: '2026-12-01',
    });

    await service.createExpense({
      businessId: 'biz_zoned',
      description: 'Supplier bill on Dec 1',
      amount: 250,
      status: 'BILL',
      date: '2026-12-01',
      dueDate: '2026-12-31',
    });

    const dec1Start = beginOfZonedDay('2026-12-01', tz);
    const dec1End = endOfZonedDay('2026-12-01', tz);
    const nov30Start = beginOfZonedDay('2026-11-30', tz);
    const nov30End = endOfZonedDay('2026-11-30', tz);

    expect(created[0].date.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(created[0].paidAt?.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(postedPaid[0].date.toISOString()).toBe('2026-12-01T04:00:00.000Z');

    // Inside [beginOfZonedDay('2026-12-01'), endOfZonedDay('2026-12-01')), NOT in Nov 30
    expect(created[0].date.getTime()).toBeGreaterThanOrEqual(dec1Start.getTime());
    expect(created[0].date.getTime()).toBeLessThan(dec1End.getTime());
    expect(created[0].date.getTime()).toBeGreaterThanOrEqual(nov30End.getTime());
    expect(created[0].date.getTime()).toBeGreaterThan(nov30Start.getTime());

    expect(created[1].date.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(created[1].dueDate?.toISOString()).toBe('2026-12-31T04:00:00.000Z');
    expect(postedBill[0].date.toISOString()).toBe('2026-12-01T04:00:00.000Z');
  });

  it('[EDZ-02] positive-offset businesses (Asia/Tokyo UTC+9 and Pacific/Kiritimati UTC+14) store start of their zoned calendar day', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T06:00:00.000Z'));

    const tokyo = makeHarness({ timezone: 'Asia/Tokyo' });
    await tokyo.service.createExpense({
      businessId: 'biz_zoned',
      description: 'Tokyo expense',
      amount: 100,
      date: '2026-12-05',
    });
    expect(tokyo.created[0].date.toISOString()).toBe('2026-12-04T15:00:00.000Z');
    expect(tokyo.created[0].date.getTime()).toBe(beginOfZonedDay('2026-12-05', 'Asia/Tokyo').getTime());

    const kiritimati = makeHarness({ timezone: 'Pacific/Kiritimati' });
    await kiritimati.service.createExpense({
      businessId: 'biz_zoned',
      description: 'Kiritimati expense',
      amount: 100,
      date: '2026-12-05',
    });
    expect(kiritimati.created[0].date.toISOString()).toBe('2026-12-04T10:00:00.000Z');
    expect(kiritimati.created[0].date.getTime()).toBe(beginOfZonedDay('2026-12-05', 'Pacific/Kiritimati').getTime());
  });

  it('[EDZ-03] updateExpense and markBillPaid convert date-only strings to business-zone start of day while preserving explicit ISO timestamps', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'));

    const tz = 'America/Port_of_Spain';
    const { service, updated, postedBillPaid } = makeHarness({ timezone: tz });

    await service.updateExpense({
      businessId: 'biz_zoned',
      expenseId: 'exp_paid_1',
      date: '2026-12-05',
    });
    expect((updated[0].date as Date).toISOString()).toBe('2026-12-05T04:00:00.000Z');

    await service.markBillPaid({
      businessId: 'biz_zoned',
      expenseId: 'exp_bill_1',
      paidAt: '2026-12-06',
    });
    expect(postedBillPaid[0].paidAt.toISOString()).toBe('2026-12-06T04:00:00.000Z');

    // Explicit ISO instant is preserved verbatim without shifting to midnight
    const explicit = makeHarness({ timezone: tz });
    await explicit.service.createExpense({
      businessId: 'biz_zoned',
      description: 'Explicit timestamp',
      amount: 45,
      date: '2026-12-05T17:30:00.000Z',
    });
    expect(explicit.created[0].date.toISOString()).toBe('2026-12-05T17:30:00.000Z');
  });

  it('[EDZ-04] DST-observing zone (America/New_York) uses the true offset on winter EST (-05) vs summer EDT (-04) days', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-01T12:00:00.000Z'));

    const { service, created } = makeHarness({ timezone: 'America/New_York' });

    await service.createExpense({
      businessId: 'biz_zoned',
      description: 'Winter EST day',
      amount: 50,
      date: '2026-01-15',
    });
    await service.createExpense({
      businessId: 'biz_zoned',
      description: 'Summer EDT day',
      amount: 50,
      date: '2026-07-01',
    });

    expect(created[0].date.toISOString()).toBe('2026-01-15T05:00:00.000Z');
    expect(created[1].date.toISOString()).toBe('2026-07-01T04:00:00.000Z');
  });

  it('[EDZ-05] listExpenses, exportExpensesCSV, and listBudgets align date-only filters, CSV Date column, and month windows to the business timezone', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'));

    const tokyoRow: MockExpenseRow = {
      id: 'exp_tok_1',
      businessId: 'biz_zoned',
      description: 'Tokyo Dec 5',
      amount: 99,
      currency: 'JPY',
      date: beginOfZonedDay('2026-12-05', 'Asia/Tokyo'),
      status: 'PAID',
      vendor: 'Acme',
      category: { name: 'Supplies' },
      categoryId: 'cat_1',
      paymentMethod: 'cash',
      tags: [],
      isRecurring: false,
      notes: null,
      deletedAt: null,
    };

    const tokyo = makeHarness({ timezone: 'Asia/Tokyo', storedRows: [tokyoRow] });
    await tokyo.service.listExpenses('biz_zoned', { startDate: '2026-12-05', endDate: '2026-12-05' });
    const listDateWhere = tokyo.findManyWhere[0].date as { gte: Date; lte: Date };
    expect(listDateWhere.gte.toISOString()).toBe('2026-12-04T15:00:00.000Z');
    expect(listDateWhere.lte.toISOString()).toBe('2026-12-05T14:59:59.999Z');

    const csv = await tokyo.service.exportExpensesCSV('biz_zoned', {
      startDate: '2026-12-05',
      endDate: '2026-12-05',
    });
    const csvLines = csv.trim().split('\n');
    expect(csvLines[1].startsWith('2026-12-05,')).toBe(true);
    const csvDateWhere = tokyo.findManyWhere[1].date as { gte: Date; lte: Date };
    expect(csvDateWhere.gte.toISOString()).toBe('2026-12-04T15:00:00.000Z');
    expect(csvDateWhere.lte.toISOString()).toBe('2026-12-05T14:59:59.999Z');

    const pos = makeHarness({ timezone: 'America/Port_of_Spain', storedRows: [] });
    await pos.service.listBudgets('biz_zoned', 12, 2026);
    const budDateWhere = pos.findManyWhere[0].date as { gte: Date; lte: Date };
    expect(budDateWhere.gte.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(budDateWhere.lte.toISOString()).toBe('2027-01-01T03:59:59.999Z');
  });
});
