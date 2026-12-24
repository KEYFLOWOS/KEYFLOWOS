import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CashReserveService } from './cash-reserve.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('CashReserveService tenant isolation', () => {
  const findFirst = vi.fn();
  const update = vi.fn();
  const findMany = vi.fn();
  const create = vi.fn();

  const prismaMock = {
    client: {
      cashReserveBucket: {
        findFirst,
        update,
        findMany,
        create,
      },
    },
  } as unknown as PrismaService;

  let service: CashReserveService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CashReserveService(prismaMock);
  });

  it('refuses cross-tenant update before mutating the row', async () => {
    findFirst.mockResolvedValueOnce(null);

    await expect(
      service.update('biz-attacker', 'bucket-victim', { currentAmount: 9999 }),
    ).rejects.toThrow('Unauthorized');

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'bucket-victim', businessId: 'biz-attacker' },
      select: { id: true },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('updates owned bucket after verifying businessId', async () => {
    const now = new Date('2026-12-24T00:00:00.000Z');
    findFirst.mockResolvedValueOnce({ id: 'bucket-1' });
    update.mockResolvedValueOnce({
      id: 'bucket-1',
      businessId: 'biz-owner',
      name: 'Tax Reserve',
      purpose: 'VAT',
      targetAmount: 10000,
      currentAmount: 2500,
      currency: 'TTD',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    });

    const result = await service.update('biz-owner', 'bucket-1', { currentAmount: 2500 });

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'bucket-1', businessId: 'biz-owner' },
      select: { id: true },
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(result.currentAmount).toBe(2500);
    expect(result.targetAmount).toBe(10000);
  });

  it('refuses cross-tenant delete before archiving', async () => {
    findFirst.mockResolvedValueOnce(null);

    await expect(service.delete('biz-attacker', 'bucket-victim')).rejects.toThrow('Not found');
    expect(update).not.toHaveBeenCalled();
  });
});
