import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  APPROVAL_STATE_MACHINE,
  BOOKING_STATE_MACHINE,
  CanonicalControlOutcome,
  CashflowSimulationInput,
  CashflowSimulationResult,
  CircuitBreakerRegistry,
  CircuitBreakerSnapshot,
  ConflictLedger,
  DISCOUNT_AND_REFUND_POLICY,
  DeliveryQuoteResult,
  DurableSagaRunner,
  SpatialGeoPoint,
  INVOICE_STATE_MACHINE,
  IdempotencyRecord,
  IdempotencyStorePort,
  KEY_NESTED_LOOP_MACHINE,
  LLM_ESCALATION_POLICY,
  ORG_LOOP_MACHINE,
  PolicyEvaluationResult,
  RfmCustomerInput,
  SagaRecord,
  SagaStatus,
  SagaStorePort,
  ServiceZonePolygon,
  SloBurnRateInput,
  SloBurnRateResult,
  StateTransitionResult,
  TokenBucketFairnessLimiter,
  assertAutonomyExpansionEvidenced,
  assertMcpPermitted,
  assertValidPrincipalLineage,
  calculateEoqReorder,
  composeControlOutcomes,
  computeLoopSettingsHash,
  computeSloBurnRate,
  evaluateActionLawPipeline,
  evaluatePolicy,
  forecastHoltWinters,
  parseOcrBankTransferSlip,
  parseReceiptDocument,
  quoteDeliveryByZone,
  sanitizeWebhookDeliveryLog,
  segmentCustomersRfm,
  signPlanClearanceEnvelope,
  simulateCashflowRunway,
  verifyChildActionAgainstPlanEnvelope,
  verifyScheduledLoopApproval,
} from '@keyflow/shared';

export interface HomeostasisSnapshot {
  readonly breakers: CircuitBreakerSnapshot[];
  readonly activeTenantBuckets: number;
  readonly openBreakers: string[];
  readonly healthy: boolean;
}

export interface PrismaSagaAndIdempotencyClient {
  readonly idempotencyKey: {
    findUnique(args: {
      where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
    }): Promise<{
      businessId: string;
      idempotencyKey: string;
      status: string;
      requestHash: string | null;
      response: unknown;
      error: string | null;
    } | null>;
    create(args: {
      data: {
        businessId: string;
        idempotencyKey: string;
        status: string;
        requestHash: string;
      };
    }): Promise<unknown>;
    update(args: {
      where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
      data: { status: string; response?: unknown; error?: string };
    }): Promise<unknown>;
  };
  readonly sagaExecution: {
    findUnique(args: {
      where: { id: string };
      include: { steps: { orderBy: { stepIndex: 'asc' } } };
    }): Promise<{
      id: string;
      businessId: string;
      sagaType: string;
      status: string;
      steps: Array<{
        stepIndex: number;
        stepName: string;
        status: string;
        output: unknown;
        error: string | null;
      }>;
    } | null>;
    create(args: {
      data: { id: string; businessId: string; sagaType: string; status: string };
    }): Promise<{ id: string; businessId: string; sagaType: string; status: string }>;
    update(args: {
      where: { id: string };
      data: { status: string; completedAt?: Date };
    }): Promise<unknown>;
  };
  readonly sagaStep: {
    create(args: {
      data: {
        sagaId: string;
        stepIndex: number;
        stepName: string;
        status: string;
        output?: unknown;
        error?: string;
        completedAt?: Date;
      };
    }): Promise<unknown>;
  };
}

import { ComputeSidecarClient } from './compute-sidecar.client';

/**
 * Bridges pure zero-dependency E01/E02/E03/E09 kernels and the E04/E06 Python
 * compute sidecar into NestJS runtime services and `/admin/ops` homeostasis telemetry.
 */
@Injectable()
export class DeterministicRuntimeService {
  readonly breakers: CircuitBreakerRegistry;
  readonly fairnessLimiter: TokenBucketFairnessLimiter;
  readonly conflictLedger: ConflictLedger;
  private readonly computeClient: ComputeSidecarClient;

  constructor(
    @Optional()
    @Inject('DETERMINISTIC_RUNTIME_OPTIONS')
    options?: {
      readonly clock?: () => number;
      readonly failureThreshold?: number;
      readonly cooldownMs?: number;
      readonly tenantCapacity?: number;
      readonly tenantRefillPerSecond?: number;
    },
    @Optional()
    @Inject(ComputeSidecarClient)
    computeClient?: ComputeSidecarClient,
  ) {
    this.breakers = new CircuitBreakerRegistry({
      clock: options?.clock,
      failureThreshold: options?.failureThreshold ?? 5,
      cooldownMs: options?.cooldownMs ?? 30_000,
      halfOpenSuccessThreshold: 2,
    });
    this.fairnessLimiter = new TokenBucketFairnessLimiter({
      clock: options?.clock,
      capacity: options?.tenantCapacity ?? 60,
      refillPerSecond: options?.tenantRefillPerSecond ?? 10,
    });
    this.conflictLedger = new ConflictLedger();
    this.computeClient = computeClient ?? new ComputeSidecarClient({ clock: options?.clock });
  }

  optimizeStaffRoster(input: Parameters<ComputeSidecarClient['optimizeRoster']>[0]) {
    return this.computeClient.optimizeRoster(input);
  }

  optimizeDeliveryRoutes(input: Parameters<ComputeSidecarClient['optimizeVrptw']>[0]) {
    return this.computeClient.optimizeVrptw(input);
  }

  simulateOperationsQueue(input: Parameters<ComputeSidecarClient['simulateQueue']>[0]) {
    return this.computeClient.simulateQueue(input);
  }

  planEventCashflow(input: Parameters<ComputeSidecarClient['planEventCashflow']>[0]) {
    return this.computeClient.planEventCashflow(input);
  }

  signPlanClearance(input: Parameters<typeof signPlanClearanceEnvelope>[0]) {
    return signPlanClearanceEnvelope(input);
  }

  verifyChildPlanClearance(
    envelope: Parameters<typeof verifyChildActionAgainstPlanEnvelope>[0],
    child: Parameters<typeof verifyChildActionAgainstPlanEnvelope>[1],
  ) {
    return verifyChildActionAgainstPlanEnvelope(envelope, child);
  }

  composeControlOutcome(...outcomes: readonly CanonicalControlOutcome[]) {
    return composeControlOutcomes(...outcomes);
  }

  evaluateOrgLoopTransition(
    from: Parameters<typeof ORG_LOOP_MACHINE.transition>[0],
    event: Parameters<typeof ORG_LOOP_MACHINE.transition>[1],
    ctx: Parameters<typeof ORG_LOOP_MACHINE.transition>[2],
  ) {
    return ORG_LOOP_MACHINE.transition(from, event, ctx);
  }

  evaluateKeyLoopTransition(
    from: Parameters<typeof KEY_NESTED_LOOP_MACHINE.transition>[0],
    event: Parameters<typeof KEY_NESTED_LOOP_MACHINE.transition>[1],
    ctx: Parameters<typeof KEY_NESTED_LOOP_MACHINE.transition>[2],
  ) {
    return KEY_NESTED_LOOP_MACHINE.transition(from, event, ctx);
  }

  computeLoopSettingsHash(
    businessId: string,
    loopId: string,
    settings: Readonly<Record<string, unknown>>,
  ) {
    return computeLoopSettingsHash(businessId, loopId, settings);
  }

  verifyLoopApproval(
    approval: Parameters<typeof verifyScheduledLoopApproval>[0],
    current: Parameters<typeof verifyScheduledLoopApproval>[1],
  ) {
    return verifyScheduledLoopApproval(approval, current);
  }

  assertMcpAllowed(env: Readonly<Record<string, string | undefined>> = process.env) {
    return assertMcpPermitted(env);
  }

  sanitizeWebhookLog(entry: Parameters<typeof sanitizeWebhookDeliveryLog>[0]) {
    return sanitizeWebhookDeliveryLog(entry);
  }

  evaluateActionLaw(checks: Parameters<typeof evaluateActionLawPipeline>[0]) {
    return evaluateActionLawPipeline(checks);
  }

  assertPrincipalLineage(
    lineage: Parameters<typeof assertValidPrincipalLineage>[0],
    opts?: Parameters<typeof assertValidPrincipalLineage>[1],
  ) {
    return assertValidPrincipalLineage(lineage, opts);
  }

  assertAutonomyExpansion(input: Parameters<typeof assertAutonomyExpansionEvidenced>[0]) {
    return assertAutonomyExpansionEvidenced(input);
  }

  /**
   * RULE-C01-LC-025 (Durable Postgres ConflictLedger): Persists authoritative facts and OPEN
   * conflicts durably via `IdempotencyKey` (`conflict-ledger:<subjectKey>`) so unresolved
   * conflicts survive process restarts and cannot be silently reconciled.
   */
  async recordDurableFactOrConflict(
    client: Pick<PrismaSagaAndIdempotencyClient, 'idempotencyKey'>,
    input: {
      readonly businessId: string;
      readonly subjectKey: string;
      readonly value: unknown;
      readonly sourceId: string;
      readonly recordedAt?: string;
    },
  ) {
    const idempotencyKey = `conflict-ledger:${input.subjectKey}`;
    const existingRow = await client.idempotencyKey.findUnique({
      where: { businessId_idempotencyKey: { businessId: input.businessId, idempotencyKey } },
    });
    const localLedger = new ConflictLedger();
    if (existingRow?.response && typeof existingRow.response === 'object') {
      const stored = existingRow.response as {
        value?: unknown;
        sourceId?: string;
        recordedAt?: string;
      };
      if (stored.sourceId) {
        localLedger.recordFact({
          businessId: input.businessId,
          subjectKey: input.subjectKey,
          value: stored.value,
          sourceId: stored.sourceId,
          recordedAt: stored.recordedAt,
        });
      }
    }
    const outcome = localLedger.recordFact(input);
    if (outcome.status === 'ACCEPTED') {
      await client.idempotencyKey.create({
        data: {
          businessId: input.businessId,
          idempotencyKey,
          status: 'completed',
          requestHash: outcome.fact.valueHash,
        },
      });
      await client.idempotencyKey.update({
        where: { businessId_idempotencyKey: { businessId: input.businessId, idempotencyKey } },
        data: { status: 'completed', response: outcome.fact },
      });
    } else if (outcome.status === 'CONFLICT_RECORDED') {
      await client.idempotencyKey.update({
        where: { businessId_idempotencyKey: { businessId: input.businessId, idempotencyKey } },
        data: {
          status: 'pending',
          response: outcome.conflict,
          error: `OPEN_CONFLICT:${outcome.conflict.conflictId}`,
        },
      });
    }
    return outcome;
  }

  evaluateInvoiceTransition(
    from: Parameters<typeof INVOICE_STATE_MACHINE.transition>[0],
    event: Parameters<typeof INVOICE_STATE_MACHINE.transition>[1],
    ctx: Parameters<typeof INVOICE_STATE_MACHINE.transition>[2],
  ): StateTransitionResult<string, string> {
    return INVOICE_STATE_MACHINE.transition(from, event, ctx);
  }

  evaluateBookingTransition(
    from: Parameters<typeof BOOKING_STATE_MACHINE.transition>[0],
    event: Parameters<typeof BOOKING_STATE_MACHINE.transition>[1],
    ctx: Parameters<typeof BOOKING_STATE_MACHINE.transition>[2],
  ): StateTransitionResult<string, string> {
    return BOOKING_STATE_MACHINE.transition(from, event, ctx);
  }

  evaluateApprovalTransition(
    from: Parameters<typeof APPROVAL_STATE_MACHINE.transition>[0],
    event: Parameters<typeof APPROVAL_STATE_MACHINE.transition>[1],
    ctx: Parameters<typeof APPROVAL_STATE_MACHINE.transition>[2],
  ): StateTransitionResult<string, string> {
    return APPROVAL_STATE_MACHINE.transition(from, event, ctx);
  }

  evaluateCommercePolicy(facts: Record<string, unknown>): PolicyEvaluationResult {
    return evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, facts);
  }

  evaluateLlmEscalation(facts: Record<string, unknown>): PolicyEvaluationResult {
    return evaluatePolicy(LLM_ESCALATION_POLICY, facts);
  }

  evaluateSloBurnRate(input: SloBurnRateInput): SloBurnRateResult {
    return computeSloBurnRate(input);
  }

  simulateCashflowRunway(input: CashflowSimulationInput): CashflowSimulationResult {
    return simulateCashflowRunway(input);
  }

  forecastDemandAndEoq(params: {
    readonly series: readonly number[];
    readonly seasonLength: number;
    readonly horizon: number;
    readonly orderingCost?: number;
    readonly holdingCostPerUnitPerYear?: number;
    readonly leadTimeDays?: number;
  }) {
    const forecast = forecastHoltWinters(params.series, params.seasonLength, params.horizon);
    const meanPeriod =
      params.series.reduce((acc, v) => acc + v, 0) / Math.max(1, params.series.length);
    const variance =
      params.series.reduce((acc, v) => acc + (v - meanPeriod) ** 2, 0) /
      Math.max(1, params.series.length);
    const eoq =
      params.orderingCost !== undefined && params.holdingCostPerUnitPerYear !== undefined
        ? calculateEoqReorder({
            annualDemand: Math.max(1, meanPeriod * params.seasonLength),
            orderingCost: params.orderingCost,
            holdingCostPerUnit: params.holdingCostPerUnitPerYear,
            dailyDemandStdDev: Math.sqrt(variance) / 30,
            leadTimeDays: params.leadTimeDays ?? 7,
          })
        : null;
    return { forecast, eoq };
  }

  segmentCustomersRfm(
    customers: ReadonlyArray<{
      readonly id?: string;
      readonly customerId?: string;
      readonly recencyDays: number;
      readonly frequency?: number;
      readonly frequencyCount?: number;
      readonly monetary?: number;
      readonly monetaryTotal?: number;
    }>,
  ) {
    const normalized: RfmCustomerInput[] = customers.map((c) => ({
      id: c.id ?? c.customerId ?? '',
      recencyDays: c.recencyDays,
      frequency: c.frequency ?? c.frequencyCount ?? 0,
      monetary: c.monetary ?? c.monetaryTotal ?? 0,
    }));
    return segmentCustomersRfm(normalized);
  }

  parseFinancialDocument(documentType: 'receipt' | 'bank_slip', rawText: string) {
    return documentType === 'receipt'
      ? parseReceiptDocument(rawText)
      : parseOcrBankTransferSlip(rawText);
  }

  quoteDelivery(params: {
    readonly origin: SpatialGeoPoint;
    readonly destination: SpatialGeoPoint;
    readonly zones: readonly ServiceZonePolygon[];
    readonly averageSpeedKmh?: number;
    readonly prepMinutes?: number;
  }): DeliveryQuoteResult {
    return quoteDeliveryByZone(params);
  }

  async executeProtectedProviderCall<T>(params: {
    readonly provider: string;
    readonly businessId: string;
    readonly cost?: number;
    readonly fn: () => Promise<T>;
  }): Promise<T> {
    const decision = this.fairnessLimiter.consume(params.businessId, params.cost ?? 1);
    if (!decision.allowed) {
      throw new Error(
        `TENANT_RATE_LIMITED: businessId=${params.businessId} retryAfterMs=${decision.retryAfterMs}`,
      );
    }
    const breaker = this.breakers.getOrCreate(params.provider);
    return breaker.execute(params.fn);
  }

  getHomeostasisSnapshot(): HomeostasisSnapshot {
    const snapshots = this.breakers.snapshots();
    const openBreakers = snapshots.filter((s) => s.state === 'OPEN').map((s) => s.name);
    return {
      breakers: snapshots,
      activeTenantBuckets: this.fairnessLimiter.tenantCount(),
      openBreakers,
      healthy: openBreakers.length === 0,
    };
  }

  createPrismaIdempotencyStore(client: PrismaSagaAndIdempotencyClient): IdempotencyStorePort {
    return {
      find: async (businessId: string, idempotencyKey: string): Promise<IdempotencyRecord | null> => {
        const row = await client.idempotencyKey.findUnique({
          where: { businessId_idempotencyKey: { businessId, idempotencyKey } },
        });
        if (!row) return null;
        return {
          businessId: row.businessId,
          idempotencyKey: row.idempotencyKey,
          status: row.status as IdempotencyRecord['status'],
          requestHash: row.requestHash ?? '',
          response: row.response,
          error: row.error ?? undefined,
        };
      },
      claim: async (record: IdempotencyRecord) => {
        try {
          await client.idempotencyKey.create({
            data: {
              businessId: record.businessId,
              idempotencyKey: record.idempotencyKey,
              status: record.status,
              requestHash: record.requestHash,
            },
          });
          return { acquired: true };
        } catch {
          const existing = await client.idempotencyKey.findUnique({
            where: {
              businessId_idempotencyKey: {
                businessId: record.businessId,
                idempotencyKey: record.idempotencyKey,
              },
            },
          });
          return {
            acquired: false,
            existing: existing
              ? {
                  businessId: existing.businessId,
                  idempotencyKey: existing.idempotencyKey,
                  status: existing.status as IdempotencyRecord['status'],
                  requestHash: existing.requestHash ?? '',
                  response: existing.response,
                  error: existing.error ?? undefined,
                }
              : undefined,
          };
        }
      },
      complete: async (businessId: string, idempotencyKey: string, response: unknown) => {
        await client.idempotencyKey.update({
          where: { businessId_idempotencyKey: { businessId, idempotencyKey } },
          data: { status: 'completed', response },
        });
      },
      fail: async (businessId: string, idempotencyKey: string, error: string) => {
        await client.idempotencyKey.update({
          where: { businessId_idempotencyKey: { businessId, idempotencyKey } },
          data: { status: 'failed', error },
        });
      },
    };
  }

  createPrismaSagaRunner(client: PrismaSagaAndIdempotencyClient): DurableSagaRunner {
    const store: SagaStorePort = {
      getOrCreateSaga: async ({ sagaId, businessId, sagaType }): Promise<SagaRecord> => {
        const existing = await client.sagaExecution.findUnique({
          where: { id: sagaId },
          include: { steps: { orderBy: { stepIndex: 'asc' } } },
        });
        if (existing) {
          return {
            id: existing.id,
            businessId: existing.businessId,
            sagaType: existing.sagaType,
            status: existing.status as SagaStatus,
            steps: existing.steps.map((s) => ({
              stepIndex: s.stepIndex,
              stepName: s.stepName,
              status: s.status as SagaRecord['steps'][number]['status'],
              output: s.output,
              error: s.error ?? undefined,
            })),
          };
        }
        await client.sagaExecution.create({
          data: { id: sagaId, businessId, sagaType, status: 'running' },
        });
        return {
          id: sagaId,
          businessId,
          sagaType,
          status: 'running',
          steps: [],
        };
      },
      recordStepCompleted: async (sagaId, stepIndex, stepName, output) => {
        await client.sagaStep.create({
          data: {
            sagaId,
            stepIndex,
            stepName,
            status: 'completed',
            output,
            completedAt: new Date(),
          },
        });
      },
      recordStepFailed: async (sagaId, stepIndex, stepName, error) => {
        await client.sagaStep.create({
          data: {
            sagaId,
            stepIndex,
            stepName,
            status: 'failed',
            error,
            completedAt: new Date(),
          },
        });
      },
      recordStepCompensated: async (sagaId, stepIndex, stepName) => {
        await client.sagaStep.create({
          data: {
            sagaId,
            stepIndex,
            stepName,
            status: 'compensated',
            completedAt: new Date(),
          },
        });
      },
      updateSagaStatus: async (sagaId, status) => {
        await client.sagaExecution.update({
          where: { id: sagaId },
          data: {
            status,
            completedAt: status === 'running' ? undefined : new Date(),
          },
        });
      },
    };
    return new DurableSagaRunner(store);
  }
}
