import { describe, it, expect, vi, afterEach } from 'vitest';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import {
  DETERMINISTIC_ONLY_OPERATIONS,
  assertOperationLlmEligible,
  getModelEgressSnapshot,
  resetModelEgressSnapshot,
  computeInputDigest,
  createTrustedEscalationEvidence,
} from './llm-mechanism-registry';
import { ModelGatewayService } from './model-gateway.service';
import { BookingsAiService } from '../bookings/bookings-ai.service';
import { CommerceAiService } from '../commerce/commerce-ai.service';
import { CircuitBreaker, CircuitBreakerError } from '../../core/utils/circuit-breaker';

describe('U05: Mandatory LLM Escalation Registry, Zero-LLM De-LLM Wave 1 & E09 CircuitBreaker', () => {
  const prevLlmDisabled = process.env.LLM_DISABLED;

  afterEach(() => {
    if (prevLlmDisabled === undefined) delete process.env.LLM_DISABLED;
    else process.env.LLM_DISABLED = prevLlmDisabled;
    resetModelEgressSnapshot();
  });

  describe('Typed Operation Mechanism Registry (LC-D40a)', () => {
    it('NEGATIVE CONTROL: refuses DETERMINISTIC_ONLY operations even with long llmJustification', () => {
      const longJustification =
        'Attempting to bypass deterministic engine with a very verbose justification string exceeding twenty chars';
      for (const opId of Object.keys(DETERMINISTIC_ONLY_OPERATIONS)) {
        expect(() => assertOperationLlmEligible(opId, longJustification)).toThrow(ForbiddenException);
      }
    });

    it('permits legitimate bounded LLM operations with valid justification', () => {
      expect(() =>
        assertOperationLlmEligible(
          'commerce_invoice_reminder',
          'Natural-language empathetic tone tailoring over pre-computed ledger totals',
        ),
      ).not.toThrow();
    });

    it('ModelGatewayService.complete refuses DETERMINISTIC_ONLY operationId before any provider call', async () => {
      const prismaStub = { client: {} } as unknown as ConstructorParameters<typeof ModelGatewayService>[0];
      const costStub = {} as unknown as ConstructorParameters<typeof ModelGatewayService>[1];
      const langfuseStub = {} as unknown as ConstructorParameters<typeof ModelGatewayService>[2];
      const gateway = new ModelGatewayService(prismaStub, costStub, langfuseStub);

      await expect(
        gateway.complete({
          businessId: 'biz_1',
          operationId: 'commerce_cashflow_forecast',
          taskCategory: 'general',
          messages: [{ role: 'user', content: 'forecast cashflow' }],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('ModelGatewayService.complete refuses outbound dispatch when LLM_DISABLED=1', async () => {
      process.env.LLM_DISABLED = '1';
      const prismaStub = { client: {} } as unknown as ConstructorParameters<typeof ModelGatewayService>[0];
      const costStub = {} as unknown as ConstructorParameters<typeof ModelGatewayService>[1];
      const langfuseStub = {} as unknown as ConstructorParameters<typeof ModelGatewayService>[2];
      const gateway = new ModelGatewayService(prismaStub, costStub, langfuseStub);
      const messages = [{ role: 'user' as const, content: 'write reminder' }];

      await expect(
        gateway.complete({
          businessId: 'biz_1',
          operationId: 'commerce_invoice_reminder',
          taskCategory: 'general',
          messages,
          escalationEvidence: createTrustedEscalationEvidence(
            'commerce_invoice_reminder',
            messages,
            'Empathetic overdue reminder wording after E01/E06 ledger calculations are already finalized',
          ),
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('De-LLM Wave 1: BookingsAiService & CommerceAiService run with LLM_DISABLED=1 and 0 provider egress', () => {
    it('BookingsAiService (scheduleOptimizer, noShowPredictor, revenueInsights) makes 0 LLM calls', async () => {
      process.env.LLM_DISABLED = '1';
      resetModelEgressSnapshot();
      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const bookingRows = [
        {
          id: 'bk_1',
          status: 'COMPLETED',
          startTime: yesterday,
          endTime: new Date(yesterday.getTime() + 3600000),
          staffId: 'st_1',
          serviceId: 'sv_1',
          contact: { id: 'c_1', firstName: 'Asha', lastName: 'R', email: 'asha@example.test' },
          service: { id: 'sv_1', name: 'AC Tune-up', price: 450, duration: 60 },
          staff: { id: 'st_1', name: 'Devon' },
        },
        {
          id: 'bk_2',
          status: 'CANCELLED',
          startTime: yesterday,
          endTime: new Date(yesterday.getTime() + 3600000),
          staffId: 'st_1',
          serviceId: 'sv_1',
          contact: { id: 'c_2', firstName: 'Kev', lastName: 'M', email: 'kev@example.test' },
          service: { id: 'sv_1', name: 'AC Tune-up', price: 450, duration: 60 },
          staff: { id: 'st_1', name: 'Devon' },
        },
      ];
      const upcomingRows = [
        {
          id: 'bk_up_1',
          status: 'PENDING',
          startTime: tomorrow,
          contact: { id: 'c_2', firstName: 'Kev', lastName: 'M', email: 'kev@example.test' },
          service: { name: 'AC Tune-up', price: 450 },
          staff: { name: 'Devon' },
        },
      ];

      let callCount = 0;
      const prismaStub = {
        client: {
          business: {
            findUnique: vi.fn().mockResolvedValue({ timezone: 'America/Port_of_Spain' }),
          },
          availability: {
            findMany: vi.fn().mockResolvedValue([
              { staffId: 'st_1', dayOfWeek: 1, startTime: '09:00', endTime: '17:00' },
            ]),
          },
          booking: {
            findMany: vi.fn().mockImplementation(() => {
              callCount++;
              // Second query inside noShowPredictor is upcomingBookings
              return Promise.resolve(callCount === 3 ? upcomingRows : bookingRows);
            }),
          },
        },
      } as unknown as ConstructorParameters<typeof BookingsAiService>[0];

      const aiUsageSpy = { callAi: vi.fn() };
      const svc = new BookingsAiService(
        prismaStub,
        aiUsageSpy as unknown as ConstructorParameters<typeof BookingsAiService>[1],
      );

      const sched = await svc.scheduleOptimizer('biz_1');
      expect(sched.peakHours.length).toBeGreaterThan(0);

      const noShow = await svc.noShowPredictor('biz_1');
      expect(noShow.atRiskBookings.length).toBe(1);
      expect(noShow.atRiskBookings[0].riskScore).toBeGreaterThan(0);

      const rev = await svc.revenueInsights('biz_1');
      expect(rev.totalRevenue).toBe(450);
      expect(rev.topServices[0].name).toBe('AC Tune-up');

      expect(aiUsageSpy.callAi).toHaveBeenCalledTimes(0);
      expect(getModelEgressSnapshot().totalAttempts).toBe(0);
      expect(getModelEgressSnapshot().totalSuccesses).toBe(0);
    });

    it('CommerceAiService (analyzeRevenue, suggestPricing, cashFlowForecast) runs deterministic E05/E06 with 0 LLM calls', async () => {
      process.env.LLM_DISABLED = '1';
      resetModelEgressSnapshot();
      const prismaStub = {
        client: {
          product: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'prod_1',
              name: 'Hearing Aid Battery Pack',
              category: 'SUPPLIES',
              price: 120,
              currency: 'TTD',
              isActive: true,
            }),
            findMany: vi.fn().mockResolvedValue([
              { name: 'Pack A', price: 110 },
              { name: 'Pack B', price: 130 },
              { name: 'Pack C', price: 140 },
            ]),
          },
          invoiceItem: {
            findMany: vi.fn().mockResolvedValue([
              { unitPrice: 125, quantity: 4, total: 500 },
            ]),
          },
          recurringInvoice: {
            findMany: vi.fn().mockResolvedValue([
              { name: 'Monthly PM Contract', frequency: 'MONTHLY', total: 1200, nextRunDate: new Date() },
            ]),
          },
          expense: {
            findMany: vi.fn().mockResolvedValue([
              { amount: 2400, date: new Date() },
            ]),
          },
          recurringExpense: {
            findMany: vi.fn().mockResolvedValue([
              { amount: 1500, frequency: 'MONTHLY' },
            ]),
          },
          invoice: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'inv_1',
                invoiceNumber: 'INV-1001',
                total: 800,
                dueDate: new Date(),
                contact: { firstName: 'Asha', lastName: 'R', companyName: 'Island Corp' },
              },
            ]),
          },
        },
      } as unknown as ConstructorParameters<typeof CommerceAiService>[0];

      const aiUsageSpy = { callAi: vi.fn() };
      const statsStub = {
        getCommerceStats: vi.fn().mockResolvedValue({
          currency: 'TTD',
          totalRevenue: 24000,
          outstandingAmount: 3200,
          overdueAmount: 800,
          monthlyPaid: 8000,
          quoteConversionRate: 55,
          topProducts: [{ name: 'Hearing Aid Battery Pack', revenue: 5000, count: 40 }],
          revenueByMonth: [
            { month: '2026-10', revenue: 7500 },
            { month: '2026-11', revenue: 8100 },
            { month: '2026-12', revenue: 8400 },
          ],
        }),
      };

      const svc = new CommerceAiService(
        prismaStub,
        aiUsageSpy as unknown as ConstructorParameters<typeof CommerceAiService>[1],
        statsStub as unknown as ConstructorParameters<typeof CommerceAiService>[2],
        {} as unknown as ConstructorParameters<typeof CommerceAiService>[3],
        {} as unknown as ConstructorParameters<typeof CommerceAiService>[4],
      );

      const analysis = await svc.analyzeRevenue('biz_1');
      expect(analysis.totalRevenue).toBe(24000);
      expect(analysis.healthScore).toBeGreaterThan(0);

      const pricing = await svc.suggestPricing('biz_1', 'prod_1');
      expect(pricing.suggestedPrice).toBeGreaterThanOrEqual(108);
      expect(pricing.suggestedPrice).toBeLessThanOrEqual(138);

      const cf = await svc.cashFlowForecast('biz_1');
      expect(cf.engine).toBe('E06');
      expect(cf.forecast.p10).toBeLessThanOrEqual(cf.forecast.p50);
      expect(cf.forecast.p50).toBeLessThanOrEqual(cf.forecast.p90);
      expect(cf.collectionPriority.length).toBe(1);

      expect(aiUsageSpy.callAi).toHaveBeenCalledTimes(0);
      expect(getModelEgressSnapshot().totalAttempts).toBe(0);
      expect(getModelEgressSnapshot().totalSuccesses).toBe(0);
    });
  });

  describe('Consolidated Engine E09 CircuitBreaker adapter', () => {
    it('opens after failureThreshold and rejects fast with CircuitBreakerError', async () => {
      const cb = new CircuitBreaker('test_e09_provider', {
        failureThreshold: 2,
        resetTimeoutMs: 60_000,
      });
      await expect(cb.execute(async () => Promise.reject(new Error('fail-1')))).rejects.toThrow('fail-1');
      await expect(cb.execute(async () => Promise.reject(new Error('fail-2')))).rejects.toThrow('fail-2');
      expect(cb.getState()).toBe('OPEN');
      await expect(cb.execute(async () => 'never')).rejects.toThrow(CircuitBreakerError);
    });
  });
});
