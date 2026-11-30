import { describe, it, expect, vi, afterEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ExpensesService } from './expenses.service';

function makeService(opts: { timezone?: string; existingDate?: Date } = {}) {
  const createdExpenses: any[] = [];
  const updatedExpenses: any[] = [];
  const tx = {
    expense: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: 'exp_r1_1', ...data };
        createdExpenses.push(row);
        return row;
      }),
      update: vi.fn(async ({ data }: any) => {
        const row = {
          id: 'exp_r1_1',
          businessId: 'biz_r1',
          description: 'Bill',
          amount: 100,
          currency: 'TTD',
          date: opts.existingDate ?? new Date('2026-06-01T00:00:00.000Z'),
          status: 'PAID',
          ...data,
        };
        updatedExpenses.push(row);
        return row;
      }),
      updateMany: vi.fn(async () => ({ count: 1 })),
      findUniqueOrThrow: vi.fn(async () => ({
        id: 'exp_r1_1',
        businessId: 'biz_r1',
        description: 'Existing Bill',
        amount: 100,
        currency: 'TTD',
        date: opts.existingDate ?? new Date('2026-06-01T00:00:00.000Z'),
        status: 'PAID',
        paidAt: new Date('2026-06-15T00:00:00.000Z'),
        deletedAt: null,
        items: [],
      })),
      findFirst: vi.fn(async () => ({
        id: 'exp_r1_1',
        businessId: 'biz_r1',
        description: 'Existing Bill',
        amount: 100,
        currency: 'TTD',
        date: opts.existingDate ?? new Date('2026-06-01T00:00:00.000Z'),
        status: 'BILL',
        deletedAt: null,
        items: [],
      })),
    },
    $queryRaw: vi.fn(async () => [{ id: 'exp_r1_1' }]),
  };

  const prisma = {
    client: {
      business: {
        findUnique: vi.fn(async () => ({
          id: 'biz_r1',
          currency: 'TTD',
          timezone: opts.timezone ?? 'America/Port_of_Spain',
        })),
      },
      expense: {
        findFirst: vi.fn(async () => ({
          id: 'exp_r1_1',
          businessId: 'biz_r1',
          description: 'Existing Expense',
          amount: 100,
          currency: 'TTD',
          date: opts.existingDate ?? new Date('2026-06-01T00:00:00.000Z'),
          status: 'PAID',
          deletedAt: null,
          items: [],
        })),
      },
      $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    },
  };

  const posting = {
    onExpensePaid: vi.fn(async () => undefined),
    onBillCreated: vi.fn(async () => undefined),
    onBillPaid: vi.fn(async () => undefined),
    onExpenseEdited: vi.fn(async () => undefined),
  };

  const events = {
    emit: vi.fn(),
  };

  const timeline = {
    recordEvent: vi.fn(async () => undefined),
  };

  const service = new ExpensesService(prisma as never, events as never, posting as never, timeline as never, undefined as never);
  return { service, prisma, tx, createdExpenses, updatedExpenses, posting };
}

describe('P360 R1 hardening — markBillPaid, paidAt/dueDate bounds, Date.UTC 0..99, TZ-naive ISO, UTC+14 rollover, flow-orchestrator', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('[P360-R1-01] UTC+14 (Pacific/Kiritimati) rolls over to next calendar day ahead of UTC at 2026-06-15T11:00:00Z', async () => {
    // At 2026-06-15T11:00:00Z: UTC is 2026-06-15, Pacific/Kiritimati (UTC+14) is 2026-06-16.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T11:00:00.000Z'));

    const { service } = makeService({ timezone: 'Pacific/Kiritimati' });
    // Ceiling in Kiritimati is 2027-06-16 (accepted); 2027-06-17 is rejected.
    const ok = await service.createExpense({
      businessId: 'biz_r1',
      description: 'On Kiritimati ceiling',
      amount: 50,
      date: '2027-06-16',
    });
    expect(ok).toBeTruthy();

    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: 'Past Kiritimati ceiling',
        amount: 50,
        date: '2027-06-17',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('[P360-R1-02] accepts 1900-01-01 floor in negative-UTC America/Port_of_Spain and validates century leap years', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    const { service } = makeService({ timezone: 'America/Port_of_Spain' });

    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: 'Exact floor in UTC-4',
        amount: 10,
        date: '1900-01-01',
      }),
    ).resolves.toBeTruthy();

    // Century leap years: 2000 is leap, 1900 is NOT leap.
    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: '2000 leap day',
        amount: 10,
        date: '2000-02-29',
      }),
    ).resolves.toBeTruthy();

    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: '1900 non-leap Feb 29',
        amount: 10,
        date: '1900-02-29',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('[P360-R1-03] rejects timezone-naive ISO datetimes and out-of-range timezone offsets regardless of host TZ', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    const { service } = makeService({ timezone: 'America/Port_of_Spain' });

    for (const bad of [
      '2026-06-15T12:00:00',
      '1900-01-01T00:00:00',
      '2026-06-15 12:00:00',
      '2026-06-15T12:00:00+23:00',
      '2026-06-15T12:00:00-13:00',
      '2026-06-15T12:00:00+14:30',
      '2026-06-15T12:00:00+04:99',
    ]) {
      await expect(
        service.createExpense({
          businessId: 'biz_r1',
          description: `Bad datetime ${bad}`,
          amount: 10,
          date: bad,
        }),
        bad,
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    // Explicit valid timezone offsets succeed.
    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: 'Valid offset',
        amount: 10,
        date: '2026-06-15T12:00:00-04:00',
      }),
    ).resolves.toBeTruthy();
  });

  it('[P360-R1-04] enforces bounds on paidAt and dueDate in createExpense (both PAID and BILL) and blocks 0000..0099 Date.UTC promotion', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    const { service } = makeService({ timezone: 'UTC' });

    for (const badPaidAt of ['0050-01-01', '0000-01-01', '1899-12-31', '2027-06-16', '2099-01-01', '2026-02-30', '']) {
      await expect(
        service.createExpense({
          businessId: 'biz_r1',
          description: `Bad paidAt ${badPaidAt}`,
          amount: 25,
          date: '2026-06-15',
          status: 'PAID',
          paidAt: badPaidAt,
        }),
        `PAID paidAt=${badPaidAt}`,
      ).rejects.toBeInstanceOf(BadRequestException);

      // Even when status === 'BILL', malformed or out-of-bounds paidAt must not silently succeed.
      await expect(
        service.createExpense({
          businessId: 'biz_r1',
          description: `Bad BILL paidAt ${badPaidAt}`,
          amount: 25,
          date: '2026-06-15',
          status: 'BILL',
          paidAt: badPaidAt,
        }),
        `BILL paidAt=${badPaidAt}`,
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    for (const badDueDate of ['0050-01-01', '0000-01-01', '1899-12-31', '2099-01-01', '2026-02-30', '']) {
      await expect(
        service.createExpense({
          businessId: 'biz_r1',
          description: `Bad dueDate ${badDueDate}`,
          amount: 25,
          date: '2026-06-15',
          status: 'BILL',
          dueDate: badDueDate,
        }),
        `dueDate=${badDueDate}`,
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    // Legitimate multi-year bill term within 10 years is accepted.
    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: 'Valid long-term bill',
        amount: 25,
        date: '2026-06-15',
        status: 'BILL',
        dueDate: '2030-06-15',
      }),
    ).resolves.toBeTruthy();

    // Omitting date in createExpense and updateExpense works cleanly.
    await expect(
      service.createExpense({
        businessId: 'biz_r1',
        description: 'No date omitted',
        amount: 25,
      }),
    ).resolves.toBeTruthy();
    await expect(
      service.updateExpense({
        businessId: 'biz_r1',
        expenseId: 'exp_r1_1',
        description: 'Only description changed',
      }),
    ).resolves.toBeTruthy();
  });

  it('[P360-R1-05] markBillPaid validates paidAt with strict parsing and D-338/D-340 bounds before touching the transaction', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    const { service, prisma } = makeService({ timezone: 'America/Port_of_Spain' });

    for (const badPaidAt of [
      '1899-12-31',
      '0001-01-01',
      '2027-06-16',
      '2099-01-01',
      '2026-02-30',
      'Jan 1 1800',
      '2026-06-15T12:00:00',
      '',
    ]) {
      await expect(
        service.markBillPaid({
          businessId: 'biz_r1',
          expenseId: 'exp_r1_1',
          paidAt: badPaidAt,
        }),
        `markBillPaid paidAt=${badPaidAt}`,
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.client.$transaction).not.toHaveBeenCalled();

    // Valid paidAt succeeds.
    await expect(
      service.markBillPaid({
        businessId: 'biz_r1',
        expenseId: 'exp_r1_1',
        paidAt: '2026-06-15',
      }),
    ).resolves.toBeTruthy();
    expect(prisma.client.$transaction).toHaveBeenCalledTimes(1);
  });

  it('[P360-R1-06] AI tool expenses_create in flow-orchestrator.service.ts forwards raw args.date instead of pre-wrapping in new Date()', () => {
    const src = readFileSync(
      resolve(__dirname, '../ai/flow-orchestrator.service.ts'),
      'utf8',
    );
    const match = src.match(/case 'expenses_create':[\s\S]*?return \{ expense \};/);
    expect(match).toBeTruthy();
    expect(match![0]).not.toContain('new Date(args.date)');
    expect(match![0]).toContain('args.date !== undefined');
  });
});
