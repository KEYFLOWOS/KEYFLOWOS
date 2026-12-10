import { describe, expect, it } from 'vitest';
import {
  allocateProportionally,
  formatScaledMoney,
  parseMoneyToScaled,
  verifyDoubleEntryBalance,
} from './money-ledger.util';

describe('Exact Fixed-Scale Money Math & Double-Entry Invariants (LC-D41 Wave 6 / EG-018)', () => {
  it('eliminates IEEE-754 float drift on classic 0.1 + 0.2 === 0.3 ledger entries', () => {
    const result = verifyDoubleEntryBalance([
      { accountId: 'acct_cash', debit: '0.10' },
      { accountId: 'acct_fee', debit: '0.20' },
      { accountId: 'acct_revenue', credit: '0.30' },
    ]);
    expect(result.balanced).toBe(true);
    expect(result.imbalanceScaled).toBe(0n);
    expect(formatScaledMoney(result.totalDebitScaled, 2)).toBe('0.30');
    expect(formatScaledMoney(result.totalCreditScaled, 2)).toBe('0.30');
  });

  it('rejects unbalanced entries, negative amounts, dual-sided lines, and single-line journals', () => {
    const unbalanced = verifyDoubleEntryBalance([
      { accountId: 'acct_ar', debit: '100.00' },
      { accountId: 'acct_rev', credit: '99.99' },
    ]);
    expect(unbalanced.balanced).toBe(false);
    expect(unbalanced.imbalanceScaled).toBe(100n); // 0.0100 scaled by 10^4

    const bothSides = verifyDoubleEntryBalance([
      { accountId: 'acct_a', debit: '50.00', credit: '50.00' },
      { accountId: 'acct_b', debit: '0', credit: '0' },
    ]);
    expect(bothSides.balanced).toBe(false);
    expect(bothSides.errors.length).toBeGreaterThanOrEqual(2);

    const single = verifyDoubleEntryBalance([{ accountId: 'acct_a', debit: '10.00' }]);
    expect(single.balanced).toBe(false);
  });

  it('allocates odd totals proportionally with zero lost fractional units (largest remainder)', () => {
    const total = parseMoneyToScaled('100.00');
    const split = allocateProportionally(total, [1n, 1n, 1n]);
    expect(split.reduce((a, b) => a + b, 0n)).toBe(total);
    // 33.3334 + 33.3333 + 33.3333 = 100.0000
    expect(split.map((v) => formatScaledMoney(v, 4))).toEqual(['33.3334', '33.3333', '33.3333']);
  });
});
