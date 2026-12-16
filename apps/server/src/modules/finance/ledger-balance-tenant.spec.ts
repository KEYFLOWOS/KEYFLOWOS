import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@keyflow/db';
import { LedgerBalanceService } from './ledger-balance.service';

describe('KF-DIS-FIN-001 — LedgerBalanceService.getAccountBalance tenant defense-in-depth', () => {
  it('scopes ledgerEntry.aggregate by businessId when provided', async () => {
    const aggregate = vi.fn().mockResolvedValue({
      _sum: {
        debit: new Prisma.Decimal('250.00'),
        credit: new Prisma.Decimal('100.00'),
      },
    });
    const svc = new LedgerBalanceService({ client: { ledgerEntry: { aggregate } } } as never);
    const asOf = new Date('2026-12-15T00:00:00.000Z');

    const bal = await svc.getAccountBalance('coa_1', asOf, 'biz_tenant_A');

    expect(bal.toString()).toBe('150');
    expect(aggregate).toHaveBeenCalledWith({
      where: {
        accountId: 'coa_1',
        businessId: 'biz_tenant_A',
        date: { lte: asOf },
      },
      _sum: { debit: true, credit: true },
    });
  });

  it('remains backward-compatible when optional businessId is omitted', async () => {
    const aggregate = vi.fn().mockResolvedValue({
      _sum: { debit: null, credit: null },
    });
    const svc = new LedgerBalanceService({ client: { ledgerEntry: { aggregate } } } as never);

    const bal = await svc.getAccountBalance('coa_2');

    expect(bal.toString()).toBe('0');
    expect(aggregate).toHaveBeenCalledWith({
      where: { accountId: 'coa_2' },
      _sum: { debit: true, credit: true },
    });
  });
});
