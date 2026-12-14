import { describe, expect, it } from 'vitest';
import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, HEADERS_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../auth/auth.guard';
import { BusinessGuard } from '../auth/business.guard';
import { ModuleScopeGuard } from '../auth/module-scope.guard';
import { DeterministicController } from '../../modules/deterministic/deterministic.controller';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { AdminOpsConsoleController } from '../../modules/admin-platform/admin-ops-console.controller';
import { AdminOpsConsoleService } from '../../modules/admin-platform/admin-ops-console.service';
import { FLOW_TOOLS, toProviderToolSchema } from '../../modules/ai/flow-tool-registry';
import { V1_KEY_TOOLS } from '../../modules/ai/v1-tool-allowlist';
import { CANONICAL_MODULE_TOOLS } from '../../modules/structure/job-role-policy.service';
import { FlowOrchestratorService } from '../../modules/ai/flow-orchestrator.service';

const STEP2_DETERMINISTIC_TOOLS = [
  'finance_simulate_cashflow_runway',
  'finance_forecast_demand_eoq',
  'finance_segment_customers_rfm',
  'finance_parse_financial_document',
  'finance_evaluate_commerce_policy',
] as const;

describe('CCA Step 2 End-to-End Runtime Wiring (HTTP + 5 KEY Tools + /api/admin/ops/homeostasis)', () => {
  it('DeterministicController enforces AuthGuard + BusinessGuard + ModuleScopeGuard and executes E01/E03/E05/E06a/E08 live', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, DeterministicController) as unknown[];
    expect(guards).toEqual([AuthGuard, BusinessGuard, ModuleScopeGuard]);

    const runtime = new DeterministicRuntimeService();
    const controller = new DeterministicController(runtime);

    const sim = controller.simulateCashflow('biz_step2', {
      startingCash: 50000,
      monthlyRevenueMean: 25000,
      monthlyRevenueVolatility: 0.2,
      monthlyExpenseMean: 18000,
      monthlyExpenseVolatility: 0.1,
      horizonMonths: 12,
      iterations: 200,
      seed: 1234,
    });
    expect(sim.zeroAi).toBe(true);
    expect(sim.result.endingCash.p10).toBeLessThanOrEqual(sim.result.endingCash.p90);

    const parsed = controller.parseDocument('biz_step2', {
      documentType: 'receipt',
      rawText: 'RECEIPT: INV-991\nDATE: 2026-12-13\nGRAND TOTAL TTD 450.00',
    });
    expect(parsed.parsed.currency).toBe('TTD');
    expect((parsed.parsed as { totalCents: number }).totalCents).toBe(45000);

    const pol = controller.evaluateGovernancePolicy('biz_step2', {
      pack: 'discount_refund',
      facts: { action: 'refund', amount: 800, actorRole: 'STAFF' },
    });
    expect(pol.decision.decision).toBe('escalate');

    const tr = controller.validateLifecycleTransition('biz_step2', {
      machine: 'invoice',
      from: 'DRAFT',
      event: 'RECORD_FULL_PAYMENT',
      context: { invoiceTotalCents: 10000, verifiedNetPaidCents: 0 },
    });
    expect(tr.result.allowed).toBe(false);
  });

  it('AdminOpsConsoleController exposes strictly read-only GET /api/admin/ops/homeostasis with Cache-Control: no-store', () => {
    const proto = AdminOpsConsoleController.prototype;
    expect(Reflect.getMetadata(METHOD_METADATA, proto.getHomeostasis)).toBe(RequestMethod.GET);
    const headers = Reflect.getMetadata(HEADERS_METADATA, proto.getHomeostasis) as
      | Array<{ name: string; value: string }>
      | undefined;
    expect(headers).toEqual(
      expect.arrayContaining([{ name: 'Cache-Control', value: 'no-store' }]),
    );

    const runtime = new DeterministicRuntimeService({ failureThreshold: 1, cooldownMs: 10_000 });
    runtime.breakers.getOrCreate('wipay').recordFailure();
    const ctrl = new AdminOpsConsoleController({} as AdminOpsConsoleService, runtime);
    const res = ctrl.getHomeostasis();
    expect(res.readOnly).toBe(true);
    expect(res.engine).toBe('E09');
    expect(res.homeostasis.openBreakers).toEqual(['wipay']);
    expect(res.homeostasis.healthy).toBe(false);
  });

  it('registers all 5 zero-AI deterministic KEY tools across FLOW_TOOLS, V1_KEY_TOOLS, CANONICAL_MODULE_TOOLS & strict OpenAI schemas, and dispatches live', async () => {
    for (const name of STEP2_DETERMINISTIC_TOOLS) {
      const tool = FLOW_TOOLS.find((t) => t.name === name);
      expect(tool, `${name} missing from FLOW_TOOLS`).toBeDefined();
      expect(V1_KEY_TOOLS.has(name), `${name} missing from V1_KEY_TOOLS`).toBe(true);
      expect(
        CANONICAL_MODULE_TOOLS.revenue[name],
        `${name} missing from CANONICAL_MODULE_TOOLS.revenue`,
      ).toBe('read');

      const compiled = toProviderToolSchema(tool!, 'openai');
      expect(compiled.strict).toBe(true);
    }

    const runtime = new DeterministicRuntimeService();
    const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
      moduleRef: { get: () => runtime },
      governance: { getToolTier: () => 1 },
      executionLog: { logToolExecution: async () => 'log_1' },
      logger: { log() {}, warn() {}, error() {}, debug() {} },
    }) as {
      executeToolAction(
        businessId: string,
        toolName: string,
        args: Record<string, unknown>,
      ): Promise<Record<string, unknown>>;
    };

    const runway = await orchestrator.executeToolAction('biz_1', 'finance_simulate_cashflow_runway', {
      startingCash: 40000,
      monthlyRevenueMean: 20000,
      monthlyRevenueVolatility: 0.15,
      monthlyExpenseMean: 15000,
      horizonMonths: 6,
      iterations: 200,
      seed: 42,
    });
    expect(typeof (runway.endingCash as { p50: number }).p50).toBe('number');

    const forecast = await orchestrator.executeToolAction('biz_1', 'finance_forecast_demand_eoq', {
      series: [100, 120, 150, 90, 110, 132, 165, 99],
      seasonLength: 4,
      horizon: 4,
      orderingCost: 50,
      holdingCostPerUnitPerYear: 4,
    });
    expect(forecast.forecast).toBeDefined();
    expect(forecast.eoq).toBeDefined();

    const rfm = await orchestrator.executeToolAction('biz_1', 'finance_segment_customers_rfm', {
      customers: [
        { customerId: 'c1', recencyDays: 3, frequencyCount: 15, monetaryTotal: 8000 },
        { customerId: 'c2', recencyDays: 180, frequencyCount: 1, monetaryTotal: 50 },
      ],
    });
    expect(Array.isArray(rfm.segments)).toBe(true);

    const parsed = await orchestrator.executeToolAction('biz_1', 'finance_parse_financial_document', {
      documentType: 'bank_slip',
      rawText: 'REFERENCE: TRX-5512\nAMOUNT PAID: USD 320.50\nDATE: 2026-12-13',
    });
    expect((parsed.parsed as { amountCents: number }).amountCents).toBe(32050);

    const policy = await orchestrator.executeToolAction('biz_1', 'finance_evaluate_commerce_policy', {
      action: 'discount',
      actorRole: 'STAFF',
      discountPct: 35,
    });
    expect(policy.decision).toBe('escalate');
  });
});
