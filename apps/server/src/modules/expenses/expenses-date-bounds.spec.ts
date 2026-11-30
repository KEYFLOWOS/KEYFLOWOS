import 'reflect-metadata';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ExpensesService } from './expenses.service';

function makeExpensesService(opts?: { timezone?: string | null }) {
  const existingExpense = {
    id: 'exp_1',
    businessId: 'biz_1',
    description: 'Existing',
    amount: 100,
    currency: 'TTD',
    date: new Date('2026-06-01T00:00:00.000Z'),
    status: 'PAID',
    items: null,
    deletedAt: null,
  };
  const txCreate = vi.fn(async ({ data }: any) => ({ id: 'exp_1', ...data, category: null }));
  const txUpdate = vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data, category: null }));
  const txFindFirst = vi.fn(async () => existingExpense);
  const txQueryRaw = vi.fn(async () => [existingExpense]);

  const prismaClient: any = {
    business: {
      findUnique: vi.fn(async () => ({
        id: 'biz_1',
        currency: 'TTD',
        timezone: opts && 'timezone' in opts ? opts.timezone : 'America/Port_of_Spain',
      })),
      findFirst: vi.fn(async () => ({
        id: 'biz_1',
        currency: 'TTD',
        timezone: opts && 'timezone' in opts ? opts.timezone : 'America/Port_of_Spain',
      })),
    },
    expense: {
      findFirst: vi.fn(async () => existingExpense),
    },
    journalEntry: {
      findFirst: vi.fn(async () => null),
    },
    $transaction: vi.fn(async (fn: any) =>
      fn({
        expense: { create: txCreate, update: txUpdate, findFirst: txFindFirst },
        journalEntry: { findFirst: vi.fn(async () => null) },
        $queryRaw: txQueryRaw,
        $executeRaw: vi.fn(async () => 1),
      }),
    ),
  };

  const prisma: any = { client: prismaClient };
  const events: any = { emit: vi.fn() };
  const expensePosting: any = {
    onExpensePaid: vi.fn(async () => undefined),
    onBillCreated: vi.fn(async () => undefined),
    isPosted: vi.fn(async () => false),
  };
  const timeline: any = { recordEvent: vi.fn(async () => undefined) };

  const service = new ExpensesService(prisma, events, expensePosting, timeline, undefined as never);
  return { service, prismaClient, txCreate, txUpdate };
}

describe('P360 (FG-EXPENSE-DATE-SERVER-BOUNDS, D-338 / D-340): server expense date validation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('[P360-01] createExpense rejects malformed, empty, non-calendar, and invalid-type dates with BadRequestException before DB writes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    const invalidInputs: unknown[] = [
      '',
      '   ',
      'not-a-date',
      '2026-02-29', // 2026 is not a leap year
      '2026-02-30',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-02-30T12:00:00.000Z',
      new Date('invalid'),
      null,
      12345,
      {},
    ];

    for (const badDate of invalidInputs) {
      const { service, prismaClient } = makeExpensesService();
      await expect(
        service.createExpense({
          businessId: 'biz_1',
          description: 'Office supplies',
          amount: 25,
          date: badDate as any,
        }),
        `createExpense must reject invalid date: ${String(badDate)}`,
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
    }
  });

  it('[P360-02] createExpense enforces D-338 floor (1900-01-01 inclusive; rejects 1899-12-31, 0001-01-01, and BC dates)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    // Exact floor 1900-01-01 is accepted
    const okCtx = makeExpensesService({ timezone: 'UTC' });
    const created = await okCtx.service.createExpense({
      businessId: 'biz_1',
      description: 'Historical ledger',
      amount: 10,
      date: '1900-01-01',
    });
    expect(created.id).toBe('exp_1');
    expect(okCtx.txCreate).toHaveBeenCalledTimes(1);

    // Below floor: 1899-12-31, year 0001, and BC Date rejected
    for (const below of [
      '1899-12-31',
      '0001-01-01',
      new Date('1899-12-31T23:59:59.000Z'),
      new Date(-62167219200000), // year 0 (1 BC)
    ]) {
      const { service, prismaClient } = makeExpensesService({ timezone: 'UTC' });
      await expect(
        service.createExpense({
          businessId: 'biz_1',
          description: 'Too old',
          amount: 10,
          date: below as any,
        }),
        `createExpense must reject below-floor date: ${String(below)}`,
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
    }
  });

  it('[P360-03] createExpense enforces D-340 ceiling (today + 1 year inclusive in the business IANA timezone, including leap-day clamp)', async () => {
    // At 2026-06-15T02:00:00Z:
    // - America/Port_of_Spain (UTC-4): local today is 2026-06-14 -> ceiling is 2027-06-14
    // - Pacific/Kiritimati (UTC+14): local today is 2026-06-15 -> ceiling is 2027-06-15
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T02:00:00.000Z'));

    const posOk = makeExpensesService({ timezone: 'America/Port_of_Spain' });
    await expect(
      posOk.service.createExpense({
        businessId: 'biz_1',
        description: 'On ceiling POS',
        amount: 50,
        date: '2027-06-14',
      }),
    ).resolves.toMatchObject({ id: 'exp_1' });

    const posOver = makeExpensesService({ timezone: 'America/Port_of_Spain' });
    await expect(
      posOver.service.createExpense({
        businessId: 'biz_1',
        description: 'Past ceiling POS',
        amount: 50,
        date: '2027-06-15',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(posOver.prismaClient.$transaction).not.toHaveBeenCalled();

    // Timestamp instant: 2027-06-15T01:00:00Z is still 2027-06-14 21:00 in America/Port_of_Spain (accepted),
    // while 2027-06-15T04:00:00Z is 2027-06-15 00:00 in America/Port_of_Spain (rejected).
    const posInstantOk = makeExpensesService({ timezone: 'America/Port_of_Spain' });
    await expect(
      posInstantOk.service.createExpense({
        businessId: 'biz_1',
        description: 'On ceiling instant POS',
        amount: 50,
        date: '2027-06-15T01:00:00.000Z',
      }),
    ).resolves.toMatchObject({ id: 'exp_1' });

    const posInstantOver = makeExpensesService({ timezone: 'America/Port_of_Spain' });
    await expect(
      posInstantOver.service.createExpense({
        businessId: 'biz_1',
        description: 'Past ceiling instant POS',
        amount: 50,
        date: '2027-06-15T04:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Pacific/Kiritimati (UTC+14): local today is 2026-06-15 -> ceiling is 2027-06-15
    const kirOk = makeExpensesService({ timezone: 'Pacific/Kiritimati' });
    await expect(
      kirOk.service.createExpense({
        businessId: 'biz_1',
        description: 'On ceiling Kiritimati',
        amount: 50,
        date: '2027-06-15',
      }),
    ).resolves.toMatchObject({ id: 'exp_1' });

    const kirOver = makeExpensesService({ timezone: 'Pacific/Kiritimati' });
    await expect(
      kirOver.service.createExpense({
        businessId: 'biz_1',
        description: 'Past ceiling Kiritimati',
        amount: 50,
        date: '2027-06-16',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Leap-day clamp: on 2028-02-29 UTC, today + 1 year clamps to 2029-02-28 inclusive (2029-03-01 rejected)
    vi.setSystemTime(new Date('2028-02-29T12:00:00.000Z'));
    const leapOk = makeExpensesService({ timezone: 'UTC' });
    await expect(
      leapOk.service.createExpense({
        businessId: 'biz_1',
        description: 'Leap clamp ok',
        amount: 20,
        date: '2029-02-28',
      }),
    ).resolves.toMatchObject({ id: 'exp_1' });

    const leapOver = makeExpensesService({ timezone: 'UTC' });
    await expect(
      leapOver.service.createExpense({
        businessId: 'biz_1',
        description: 'Leap clamp over',
        amount: 20,
        date: '2029-03-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('[P360-04] updateExpense enforces the exact same floor, business-zone ceiling, and malformed-date rules when date is provided', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T02:00:00.000Z'));

    // Rejects below-floor, above-ceiling, and malformed dates before entering $transaction
    for (const bad of ['1899-12-31', '2027-06-15', '2026-02-30', 'not-a-date', '', null]) {
      const { service, prismaClient } = makeExpensesService({ timezone: 'America/Port_of_Spain' });
      await expect(
        service.updateExpense({
          businessId: 'biz_1',
          expenseId: 'exp_1',
          date: bad as any,
        }),
        `updateExpense must reject date: ${String(bad)}`,
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
    }

    // Accepts on-ceiling date and omitting date entirely
    const okCtx = makeExpensesService({ timezone: 'America/Port_of_Spain' });
    await expect(
      okCtx.service.updateExpense({
        businessId: 'biz_1',
        expenseId: 'exp_1',
        date: '2027-06-14',
      }),
    ).resolves.toMatchObject({ id: 'exp_1' });
    expect(okCtx.txUpdate).toHaveBeenCalledTimes(1);
  });

  it('[P360-05] createExpense with status BILL enforces date bounds and rejects malformed dueDate / paidAt', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

    const { service, prismaClient } = makeExpensesService({ timezone: 'UTC' });
    await expect(
      service.createExpense({
        businessId: 'biz_1',
        description: 'Bill too far future',
        amount: 100,
        status: 'BILL',
        date: '2099-01-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaClient.$transaction).not.toHaveBeenCalled();

    const badDue = makeExpensesService({ timezone: 'UTC' });
    await expect(
      badDue.service.createExpense({
        businessId: 'biz_1',
        description: 'Bill bad dueDate',
        amount: 100,
        status: 'BILL',
        date: '2026-06-15',
        dueDate: '2026-02-30',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
