import { describe, expect, it, vi } from 'vitest';
import { HealthScoreService } from './health-score.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { CashPositionService } from '../finance/cash-position.service';

describe('HealthScoreService money health overdue invoice count', () => {
  it('reports the actual count of overdue invoices with unpaid balance rather than uncategorizedExpenses.length', async () => {
    const mockPrisma = {
      client: {
        invoice: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'inv_1', total: 200, currency: 'TTD', payments: [] },
            { id: 'inv_2', total: 300, currency: 'TTD', payments: [{ amount: 50, status: 'SUCCESSFUL' }] },
            // Fully paid overdue row should not inflate the unpaid overdue count
            { id: 'inv_3', total: 100, currency: 'TTD', payments: [{ amount: 100, status: 'SUCCESSFUL' }] },
          ]),
          count: vi.fn().mockResolvedValue(0),
        },
        expense: {
          findMany: vi.fn().mockResolvedValue([]), // 0 uncategorized expenses, 0 upcoming bills
        },
        taxLiability: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        contactTask: { count: vi.fn().mockResolvedValue(0) },
        projectTask: { count: vi.fn().mockResolvedValue(0) },
        booking: { count: vi.fn().mockResolvedValue(1) },
        contact: { count: vi.fn().mockResolvedValue(1) },
        quote: { count: vi.fn().mockResolvedValue(1) },
        product: { count: vi.fn().mockResolvedValue(3) },
        site: { count: vi.fn().mockResolvedValue(1) },
        project: { count: vi.fn().mockResolvedValue(1) },
        sopDocument: { count: vi.fn().mockResolvedValue(1) },
        commandItem: { count: vi.fn().mockResolvedValue(0) },
        businessSignal: { count: vi.fn().mockResolvedValue(0) },
        business: { findUnique: vi.fn().mockResolvedValue({ profileCompleteness: 100 }) },
      },
    } as unknown as PrismaService;

    const mockCash = {
      getCashPosition: vi.fn().mockResolvedValue({ cashBalance: 5000, currency: 'TTD' }),
    } as unknown as CashPositionService;

    const svc = new HealthScoreService(mockPrisma, mockCash);
    const areas = await svc.calculateAll('biz_1');
    const money = areas.find((a) => a.area === 'money');

    expect(money).toBeDefined();
    expect(money!.metrics.overdueReceivables).toBe(450);
    expect(money!.reasons).toContain('2 overdue invoices totaling 450.00');
  });
});
