/**
 * SERVER-CENTS-SWEEP (RND-E packet 6 — D6, D7, D8, D9, D11, X1; owner ruling D-13):
 *
 * Every money calculation across CurrencyRatesService (D6), TimeCostService (D7),
 * MarginOnPaymentListener (D8), LandedCostEngine (D9), ExpensePostingService (D11),
 * and MAX_DOCUMENT_AMOUNT (X1) must use exact integer-cents arithmetic (money.ts:
 * roundMoney, sumMoney, subtractMoney, lineAmount, percentOf) and stay within
 * Number.MAX_SAFE_INTEGER cents (90_071_992_547_409.91).
 */
import { describe, it, expect, vi } from 'vitest';
import { CurrencyRatesService } from '../payments/currency-rates.service';
import { TimeCostService } from './time-cost.service';
import { MarginOnPaymentListener } from './margin-on-payment.listener';
import { LandedCostEngine } from './landed-cost-engine.service';
import { ExpensePostingService } from '../finance/expense-posting.service';
import { MAX_DOCUMENT_AMOUNT } from './dto/document-line-item.dto';
import { toCents } from './money';

describe('SERVER-CENTS-SWEEP (D6, D7, D8, D9, D11, X1 — D-13 exact cents)', () => {
  it('D6: CurrencyRatesService.toTtd rounds half-away-from-zero via exact decimal arithmetic', async () => {
    const svc = new CurrencyRatesService(async () => ({
      ok: false,
      status: 503,
      json: async () => ({}),
    }));
    const ttd = await svc.toTtd(1.005, 'TTD');
    expect(ttd).toBe(1.01);
  });

  it('D7: TimeCostService computes 15 min at 1.14/hr as 0.29 (not float 0.28)', async () => {
    const created: Array<Record<string, unknown>> = [];
    const prisma = {
      client: {
        invoice: { findFirst: vi.fn().mockResolvedValue({ id: 'inv_1', contactId: null }) },
        timeCostEntry: {
          create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
            created.push(data);
            return { id: 'tc_1', ...data };
          }),
        },
      },
    } as never;

    const svc = new TimeCostService(prisma);
    await svc.create({
      businessId: 'biz_1',
      refType: 'INVOICE',
      refId: 'inv_1',
      minutes: 15,
      costRate: 1.14,
      notes: 'Quick consult',
    });

    expect(created).toHaveLength(1);
    expect(created[0].costAmount).toBe(0.29);
  });

  it('D8: MarginOnPaymentListener computes grossProfit with exact cents ((2.115 - 1.00) * 3 -> 3.35)', async () => {
    const snapshots: Array<Record<string, unknown>> = [];
    const prisma = {
      client: {
        invoice: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'inv_1',
            businessId: 'biz_1',
            invoiceNumber: 'INV-1',
            items: [{ productId: 'prod_1', quantity: 3, unitPrice: 2.115, total: 6.35 }],
          }),
        },
        product: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'prod_1',
            businessId: 'biz_1',
            price: 2.115,
            currency: 'TTD',
            deletedAt: null,
          }),
        },
        marginSnapshot: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
            snapshots.push(data);
            return { id: 'ms_1', ...data };
          }),
        },
      },
    };

    const landedCostEngine = {
      calculateForProduct: vi.fn().mockResolvedValue({
        sourceCost: 1.0,
        landedCostEstimate: 1.0,
      }),
      classifyMarginBand: vi.fn().mockReturnValue('healthy'),
    };

    const listener = new MarginOnPaymentListener(prisma as never, landedCostEngine as never);
    await listener.captureForInvoice('biz_1', 'inv_1');

    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].grossProfit).toBe(3.35);

    // Also verify fractional quantity float trap: (1.14 - 0) * 0.25 === 0.29 (float Math.round gives 0.28)
    prisma.client.invoice.findFirst.mockResolvedValueOnce({
      id: 'inv_2',
      businessId: 'biz_1',
      invoiceNumber: 'INV-2',
      items: [{ productId: 'prod_1', quantity: 0.25, unitPrice: 1.14, total: 0.29 }],
    });
    landedCostEngine.calculateForProduct.mockResolvedValueOnce({
      sourceCost: 0,
      landedCostEstimate: 0,
    });
    await listener.captureForInvoice('biz_1', 'inv_2');
    expect(snapshots).toHaveLength(2);
    expect(snapshots[1].grossProfit).toBe(0.29);
  });

  it('D9: LandedCostEngine computes duties/shipping/packaging/transaction and total via exact cents', async () => {
    const prisma = {
      client: {
        product: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'prod_1',
            name: 'Widget',
            price: 10,
            currency: 'TTD',
            costProfile: null,
            sourceLinks: [{ sourceCost: 4.1, supplierProduct: null }],
          }),
        },
        productCostProfile: {
          upsert: vi.fn().mockResolvedValue({}),
        },
      },
    } as never;

    const engine = new LandedCostEngine(prisma);
    const res = await engine.calculateForProduct('prod_1', 'biz_1');
    expect(res).not.toBeNull();
    expect(res!.dutiesEstimate).toBe(0.62);
    expect(res!.shippingEstimate).toBe(0.49);
    expect(res!.packagingCost).toBe(0.12);
    expect(res!.transactionCost).toBe(0.11);
    expect(res!.landedCostEstimate).toBe(5.44);
  });

  it('D11: ExpensePostingService.onPayrollRunPaid rounds totalGross via exact roundMoney (1.005 -> 1.01)', async () => {
    const posted: Array<Record<string, unknown>> = [];
    const prisma = { client: {} } as never;
    const posting = {
      post: vi.fn().mockImplementation(async (entry: Record<string, unknown>) => {
        posted.push(entry);
        return { id: 'je_1' };
      }),
    } as never;
    const coa = {
      getBySystemKey: vi.fn().mockResolvedValue({ id: 'coa_payroll' }),
      ensureDefaults: vi.fn().mockResolvedValue(undefined),
    } as never;

    const svc = new ExpensePostingService(prisma, posting, coa);
    await svc.onPayrollRunPaid({
      id: 'pr_1',
      businessId: 'biz_1',
      totalGross: 1.005,
      currency: 'TTD',
      paidAt: new Date('2026-12-01T12:00:00Z'),
      periodStart: new Date('2026-11-01T00:00:00Z'),
      periodEnd: new Date('2026-11-30T23:59:59Z'),
      paymentCoaId: 'coa_bank',
    });

    expect(posted).toHaveLength(1);
    expect(posted[0].amount).toBe(1.01);
    const entries = posted[0].entries as Array<{ debit: number; credit: number }>;
    expect(entries[0].debit).toBe(1.01);
    expect(entries[1].credit).toBe(1.01);
  });

  it('X1: MAX_DOCUMENT_AMOUNT stays within exact integer-cent double range (<= 90_071_992_547_409.91)', () => {
    expect(MAX_DOCUMENT_AMOUNT).toBeLessThanOrEqual(90_071_992_547_409.91);
    expect(Number.isSafeInteger(toCents(MAX_DOCUMENT_AMOUNT))).toBe(true);
  });
});
