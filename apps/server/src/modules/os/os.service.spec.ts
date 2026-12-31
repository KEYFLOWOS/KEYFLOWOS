import { describe, expect, it, vi } from 'vitest';
import { MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { OsController } from './os.controller';
import { OsService } from './os.service';

describe('OsService & OsController (Wave 5C: tenant-scoped ledger, D-388 currency, honest health scoring)', () => {
  it('OsController.commandCenter requires operations:read module scope', () => {
    const scope = Reflect.getMetadata(
      MODULE_SCOPE_KEY,
      OsController.prototype.commandCenter,
    );
    expect(scope).toEqual({ module: 'operations', minLevel: 'read' });
  });

  it('defaults unset currency to USD (D-388), scopes ledgerEntry tax aggregation by businessId, and penalizes overdue/bills shortfall honestly', async () => {
    const ledgerAggregate = vi.fn().mockResolvedValue({ _sum: { debit: 100, credit: 450 } });
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn().mockResolvedValue({ id: 'biz_1', name: 'Global Studio', currency: null }),
        },
        invoice: {
          aggregate: vi
            .fn()
            .mockResolvedValueOnce({ _sum: { total: 8000 } }) // outstanding
            .mockResolvedValueOnce({ _sum: { total: 5000 } }), // overdue
        },
        expense: {
          aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 2500 } }), // billsDue > cashBalance
        },
        chartOfAccount: {
          findFirst: vi.fn().mockResolvedValue({ id: 'acct_tax_1' }),
        },
        ledgerEntry: { aggregate: ledgerAggregate },
        booking: { count: vi.fn().mockResolvedValue(2) },
        projectTask: { count: vi.fn().mockResolvedValue(3) },
        contact: { count: vi.fn().mockResolvedValue(10) },
        deal: {
          count: vi.fn().mockResolvedValue(4),
          aggregate: vi.fn().mockResolvedValue({ _sum: { value: 12000 } }),
        },
        quote: { count: vi.fn().mockResolvedValue(2) },
        project: { count: vi.fn().mockResolvedValue(1) },
        aiApprovalItem: { count: vi.fn().mockResolvedValue(2) },
      },
    };

    const commandService = {
      summary: vi.fn().mockResolvedValue({
        open: 3,
        waitingApproval: 1,
        executableByKey: 2,
        byCategory: [{ category: 'MONEY', count: 2 }],
      }),
    };
    const cashPosition = {
      getCashPosition: vi.fn().mockResolvedValue({
        cashBalance: 1000,
        basis: 'ledger' as const,
        currency: 'USD',
        byCurrency: { USD: 1000 },
      }),
    };

    const svc = new OsService(prisma as never, commandService as never, cashPosition as never);
    const dto = await svc.getCommandCenter('biz_1');

    expect(dto.business.currency).toBe('USD');
    expect(dto.flows.financial.cashBasis).toBe('ledger');
    expect(dto.flows.financial.taxReserved).toBe(350);
    expect(ledgerAggregate).toHaveBeenCalledWith({
      where: { businessId: 'biz_1', accountId: 'acct_tax_1' },
      _sum: { debit: true, credit: true },
    });

    // Previously overdue invoices + bills due were ADDED to cashBalance producing score=100 (Healthy)!
    // With honest scoring, $1,000 cash with $5,000 overdue and $2,500 bills due must be penalized (Critical/At Risk, trend down).
    expect(dto.health.money.score).toBeLessThan(40);
    expect(dto.health.money.label).toBe('Critical');
    expect(dto.health.money.trend).toBe('down');
  });
});
