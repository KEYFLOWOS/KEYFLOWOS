import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  exactFromCents,
  exactMultiplyMoney,
  exactPercentOf,
  exactRoundMoney,
  exactSubtractMoney,
  exactSumMoney,
  exactToCents,
} from './exact-money';
import { PromoCodeService } from '../../modules/site/promo-code.service';
import { ExpensesService } from '../../modules/expenses/expenses.service';

describe('Wave 3A financial precision and transactional atomicity', () => {
  describe('exact-money BigInt arithmetic', () => {
    it('rounds half away from zero without IEEE-754 binary float drift', () => {
      // IEEE-754 `(1.005).toFixed(2)` yields "1.00" and `Math.round(1.005 * 100) / 100` yields 1.00.
      expect(exactRoundMoney(1.005)).toBe(1.01);
      expect(exactRoundMoney(-1.005)).toBe(-1.01);
      expect(exactRoundMoney(35.855)).toBe(35.86);
      expect(exactToCents(1.005)).toBe(101);
      expect(exactFromCents(101)).toBe(1.01);
      expect(exactRoundMoney(-0)).toBe(0);
    });

    it('sums, subtracts, multiplies, and computes percentages exactly to cents', () => {
      expect(exactSumMoney([0.1, 0.2])).toBe(0.3);
      expect(exactSumMoney([19.99, 19.99, 19.99])).toBe(59.97);
      expect(exactSubtractMoney(100, 33.33)).toBe(66.67);
      // 7 * 0.145 = 1.015 -> rounds half-up to 1.02
      expect(exactMultiplyMoney(7, 0.145)).toBe(1.02);
      // 12.5% of 19.99 = 2.49875 -> 2.50
      expect(exactPercentOf(19.99, 12.5)).toBe(2.5);
      // 10% of 100.05 = 10.005 -> 10.01
      expect(exactPercentOf(100.05, 10)).toBe(10.01);
    });
  });

  describe('PromoCodeService exact math & atomic redemption guard', () => {
    it('computes PERCENT and FIXED discounts with exact half-up rounding', () => {
      const svc = new PromoCodeService(
        { client: {} } as unknown as ConstructorParameters<typeof PromoCodeService>[0],
      );
      expect(svc.apply({ type: 'PERCENT', value: 12.5 }, 19.99)).toEqual({
        discount: 2.5,
        freeShipping: false,
      });
      expect(svc.apply({ type: 'PERCENT', value: 10 }, 100.05)).toEqual({
        discount: 10.01,
        freeShipping: false,
      });
      expect(svc.apply({ type: 'FIXED', value: 50 }, 19.99)).toEqual({
        discount: 19.99,
        freeShipping: false,
      });
      expect(svc.apply({ type: 'FREE_SHIPPING', value: 0 }, 19.99)).toEqual({
        discount: 0,
        freeShipping: true,
      });
    });

    it('rejects concurrent over-redemption when atomic UPDATE affects 0 rows', async () => {
      const executeRaw = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0);
      const tx = { $executeRawUnsafe: executeRaw };
      const svc = new PromoCodeService(
        { client: { $executeRawUnsafe: vi.fn() } } as unknown as ConstructorParameters<typeof PromoCodeService>[0],
      );

      await expect(svc.incrementUsage('promo-1', 'biz-1', tx)).resolves.toBeUndefined();
      expect(executeRaw).toHaveBeenCalledWith(
        expect.stringContaining('"business_id" = $2'),
        'promo-1',
        'biz-1',
      );

      await expect(svc.incrementUsage('promo-1', 'biz-1', tx)).rejects.toThrow(BadRequestException);
    });
  });

  describe('ExpensesService.deleteCategory transactional atomicity', () => {
    it('wraps expense unassignment and category deletion in a single $transaction', async () => {
      const txUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
      const txDelete = vi.fn().mockResolvedValue({ id: 'cat-1' });
      const prisma = {
        client: {
          expenseCategory: {
            findFirst: vi.fn().mockResolvedValue({ id: 'cat-1', businessId: 'biz-1', name: 'Travel' }),
          },
          $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              expense: { updateMany: txUpdateMany },
              expenseCategory: { delete: txDelete },
            }),
          ),
        },
      };

      const svc = new ExpensesService(
        prisma as unknown as ConstructorParameters<typeof ExpensesService>[0],
        undefined as unknown as ConstructorParameters<typeof ExpensesService>[1],
        undefined as unknown as ConstructorParameters<typeof ExpensesService>[2],
        undefined as unknown as ConstructorParameters<typeof ExpensesService>[3],
        undefined as unknown as ConstructorParameters<typeof ExpensesService>[4],
      );
      const res = await svc.deleteCategory('biz-1', 'cat-1');

      expect(prisma.client.$transaction).toHaveBeenCalledTimes(1);
      expect(txUpdateMany).toHaveBeenCalledWith({
        where: { businessId: 'biz-1', categoryId: 'cat-1' },
        data: { categoryId: null },
      });
      expect(txDelete).toHaveBeenCalledWith({ where: { id: 'cat-1', businessId: 'biz-1' } });
      expect(res).toEqual({ id: 'cat-1' });
    });
  });
});
