import { describe, it, expect, vi } from 'vitest';
import { DeterministicController } from './deterministic.controller';

describe('SEC-SWEEP-1 DeterministicController: zero-AI tenant-scoped HTTP gateway for E01-E08', () => {
  it('delegates cashflow runway simulation and demand/EOQ forecasting with zeroAi=true and default seed/iterations', () => {
    const runtime = {
      simulateCashflowRunway: vi.fn().mockReturnValue({ p50: 12000, cashCrunchProbability: 0.05 }),
      forecastDemandAndEoq: vi.fn().mockReturnValue({ forecast: [10, 12], eoq: { quantity: 40 } }),
      segmentCustomersRfm: vi.fn().mockReturnValue([{ id: 'c1', tier: 'CHAMPION' }]),
    };

    const ctrl = new DeterministicController(runtime as never);

    const cash = ctrl.simulateCashflow('biz_det_1', {
      startingCash: 10000,
      monthlyRevenueMean: 5000,
      monthlyRevenueVolatility: 500,
      monthlyExpenseMean: 3000,
      monthlyExpenseVolatility: 200,
      horizonMonths: 6,
    } as never);

    expect(cash.businessId).toBe('biz_det_1');
    expect(cash.zeroAi).toBe(true);
    expect(cash.engine).toBe('E06a');
    expect(runtime.simulateCashflowRunway).toHaveBeenCalledWith(
      expect.objectContaining({ iterations: 1000, seed: 202612 }),
    );

    const rfm = ctrl.segmentRfm('biz_det_1', { customers: [{ id: 'c1' }] } as never);
    expect(rfm.zeroAi).toBe(true);
    expect(rfm.segments).toEqual([{ id: 'c1', tier: 'CHAMPION' }]);
  });
});
