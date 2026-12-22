import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { validatePosting } from '../../modules/finance/posting.service';
import { WebhooksController } from '../../modules/webhooks/webhooks.controller';
import { WebhookDispatcherService } from '../../modules/webhooks/webhook-dispatcher.service';
import { PlanExecutorService } from '../../modules/ai/plan-executor.service';
import { AgentStateMachineService } from '../../modules/ai/agent-state-machine.service';
import { AgentTriggerService } from '../../modules/ai/agent-trigger.service';
import { UnifiedMemoryWriterService } from '../../modules/key-cortex/unified-memory-writer.service';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { computeLoopSettingsHash } from '@keyflow/shared';

describe('Wave 3A — Live Production Wiring & Fail-Closed Negative Controls for EG-027 Wrappers', () => {
  it('1. EG-018: PostingService.validatePosting executes exact BigInt double-entry balance and rejects unbalanced batches', () => {
    expect(() =>
      validatePosting({
        businessId: 'biz_tt',
        type: 'INCOME',
        date: new Date('2026-12-16T00:00:00Z'),
        amount: '100.30',
        entries: [
          { accountId: 'acc_cash', debit: '0.10' },
          { accountId: 'acc_bank', debit: '0.20' },
          { accountId: 'acc_rev', credit: '0.30' },
        ],
      }),
    ).not.toThrow();

    expect(() =>
      validatePosting({
        businessId: 'biz_tt',
        type: 'INCOME',
        date: new Date('2026-12-16T00:00:00Z'),
        amount: '100.00',
        entries: [
          { accountId: 'acc_cash', debit: '100.00' },
          { accountId: 'acc_rev', credit: '99.95' },
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('2. RULE-D-83: WebhooksController.deliveries calls getSanitizedDeliveryLogs and strips raw URL paths/query tokens for restricted readers', async () => {
    const dispatcher = new WebhookDispatcherService({} as never);
    (dispatcher as unknown as { deliveryLogs: unknown[] }).deliveryLogs.push({
      id: 'del_1',
      webhookId: 'wh_1',
      businessId: 'biz_tt',
      event: 'invoice.paid',
      url: 'https://hooks.slack.com/services/T000/B000/SECRET_TOKEN_123?api_key=leak',
      status: 'success',
      statusCode: 200,
      attempts: 1,
      duration: 42,
      error: null,
      timestamp: '2026-12-16T00:00:00.000Z',
    });
    const spy = vi.spyOn(dispatcher, 'getSanitizedDeliveryLogs');

    const prisma = {
      client: {
        membership: {
          findUnique: vi.fn().mockResolvedValue({
            role: 'STAFF',
            permissionScopes: { settings: 'read' },
          }),
        },
        webhook: { findMany: vi.fn().mockResolvedValue([]) },
      },
    };
    const ctrl = new WebhooksController(prisma as never, {} as never, dispatcher);
    const result = await ctrl.deliveries('biz_tt', 'wh_1', '10', { user: { id: 'staff_1', role: 'STAFF' } });

    expect(spy).toHaveBeenCalledWith('biz_tt', 'wh_1', 10);
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(1);
    expect(result[0].host).toBe('hooks.slack.com');
    expect(result[0].url).not.toContain('SECRET_TOKEN_123');
    expect(result[0].url).not.toContain('api_key=leak');
  });

  it('3. RULE-C01-LC-020/016/019/014: PlanExecutorService.enqueuePlanSteps runs verifyStepDispatchEnvelope + advanceKeyLoopStage and fails closed when denied', async () => {
    const aiPlanStepUpdate = vi.fn().mockResolvedValue({});
    const enqueuePlanStep = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      client: {
        aiPlan: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'plan_1',
            businessId: 'biz_tt',
            userId: 'owner_1',
            status: 'executing',
            steps: [
              {
                id: 'step_1',
                order: 1,
                status: 'pending',
                toolName: 'crm.list_contacts',
                action: 'crm.list_contacts',
                description: 'List contacts',
                riskTier: 1,
                requiresApproval: false,
                dependsOn: [],
                inputPayload: { limit: 10 },
                scheduledAt: null,
              },
            ],
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        aiPlanStep: { update: aiPlanStepUpdate },
      },
    };

    const stateMachine = new AgentStateMachineService(prisma as never, { emit: vi.fn() } as never);
    const verifySpy = vi.spyOn(stateMachine, 'verifyStepDispatchEnvelope');
    const loopSpy = vi.spyOn(stateMachine, 'advanceKeyLoopStage');

    const executor = new PlanExecutorService(
      prisma as never,
      { emit: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { log: vi.fn().mockResolvedValue(undefined) } as never,
      { recordEvent: vi.fn() } as never,
      { enqueuePlanStep } as never,
      stateMachine,
    );
    vi.spyOn(executor as unknown as { evaluateStep: () => Promise<unknown> }, 'evaluateStep').mockResolvedValue({
      allowed: true,
      requiresFormalApproval: false,
      requiresAdminApproval: false,
    });
    vi.spyOn(executor as unknown as { enqueueUnblockedSteps: () => Promise<void> }, 'enqueueUnblockedSteps').mockResolvedValue(
      undefined,
    );

    await executor.enqueuePlanSteps('plan_1', 'biz_tt');
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(loopSpy).toHaveBeenCalledWith('GOVERNANCE', 'ADMIT_ACTION', { governanceCleared: true });
    expect(enqueuePlanStep).toHaveBeenCalledTimes(1);

    // Negative control 1 (FU-GUARD-ENQUEUE-PLAN-BUSINESS): cross-tenant plan is refused fail-closed before touching steps or BullMQ
    enqueuePlanStep.mockClear();
    aiPlanStepUpdate.mockClear();
    prisma.client.aiPlan.findUnique.mockResolvedValueOnce({
      id: 'plan_cross',
      businessId: 'biz_OTHER',
      userId: 'owner_1',
      status: 'executing',
      steps: [
        {
          id: 'step_cross',
          order: 1,
          status: 'pending',
          toolName: 'crm.list_contacts',
          action: 'crm.list_contacts',
          description: 'Cross-tenant step',
          riskTier: 1,
          requiresApproval: false,
          dependsOn: [],
          inputPayload: {},
          scheduledAt: null,
        },
      ],
    });
    await expect(executor.enqueuePlanSteps('plan_cross', 'biz_tt')).rejects.toThrow(
      /Plan does not belong to the requested business/i,
    );
    expect(enqueuePlanStep).not.toHaveBeenCalled();
    expect(aiPlanStepUpdate).not.toHaveBeenCalled();

    // Negative control 2 (EG-027): when verifyStepDispatchEnvelope denies a same-tenant step, BullMQ enqueue MUST NOT run and the step is marked failed
    verifySpy.mockReturnValueOnce({
      admitted: false,
      stage: 'hierarchical_plan_clearance',
      denial: {
        cleared: false,
        code: 'CAPABILITY_NOT_IN_PLAN',
        reason: 'Synthetic dispatch-envelope denial',
      },
      lineage: {
        requestedBy: 'owner_1',
        proposedBy: 'key:planner',
        approvedBy: 'owner_1',
        executedBy: 'key:plan_executor',
        executedFor: 'biz_tt',
        delegatedBy: null,
      },
    });
    prisma.client.aiPlan.findUnique.mockResolvedValueOnce({
      id: 'plan_denied',
      businessId: 'biz_tt',
      userId: 'owner_1',
      status: 'executing',
      steps: [
        {
          id: 'step_denied',
          order: 1,
          status: 'pending',
          toolName: 'crm.list_contacts',
          action: 'crm.list_contacts',
          description: 'Dispatch-denied step',
          riskTier: 1,
          requiresApproval: false,
          dependsOn: [],
          inputPayload: {},
          scheduledAt: null,
        },
      ],
    });
    await executor.enqueuePlanSteps('plan_denied', 'biz_tt');
    expect(enqueuePlanStep).not.toHaveBeenCalled();
    expect(aiPlanStepUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'step_denied' },
        data: expect.objectContaining({
          status: 'failed',
          errorMessage: expect.stringContaining('Constitutional dispatch gate denied'),
        }),
      }),
    );
  });

  it('4. RULE-D-380 & EG-011: AgentTriggerService blocks autoExecute on drifted _approvalEnvelope and runs listTriggers via PrismaService.withTenantRls', async () => {
    const staleHash = computeLoopSettingsHash('biz_tt', 'trig_1', {
      eventPattern: 'invoice.overdue',
      objective: 'Original safe objective',
      maxRiskTier: 1,
      schedule: null,
      condition: null,
    });
    const eventsEmit = vi.fn();
    const aiPlanUpdate = vi.fn().mockResolvedValue({});
    const executionLogFn = vi.fn().mockResolvedValue(undefined);
    const withTenantRls = vi.fn(async (_bizId: string, fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        agentTrigger: {
          findMany: vi.fn().mockResolvedValue([{ id: 'trig_1', businessId: 'biz_tt' }]),
        },
      }),
    );

    const prisma = {
      withTenantRls,
      client: {
        $transaction: vi.fn(),
        agentTrigger: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'trig_1',
              businessId: 'biz_tt',
              name: 'Overdue nudge',
              eventPattern: 'invoice.overdue',
              objective: 'MUTATED objective after approval',
              enabled: true,
              autoExecute: true,
              maxRiskTier: 1,
              schedule: null,
              condition: {
                _approvalEnvelope: {
                  loopId: 'trig_1',
                  businessId: 'biz_tt',
                  approvedByUserId: 'owner_1',
                  approvedAt: '2026-12-01T00:00:00.000Z',
                  settingsHash: staleHash,
                  revokedAt: null,
                },
              },
            },
          ]),
        },
        autopilotSettings: { findUnique: vi.fn().mockResolvedValue(null) },
        business: { findUnique: vi.fn().mockResolvedValue({ ownerId: 'owner_1' }) },
        aiPlan: { update: aiPlanUpdate },
      },
    };

    const service = new AgentTriggerService(
      prisma as never,
      { emit: eventsEmit } as never,
      { evaluateAutoApproval: vi.fn().mockResolvedValue({ autoApproved: true }) } as never,
      { createPlan: vi.fn().mockResolvedValue({ id: 'plan_auto_1' }) } as never,
      {} as never,
      { log: executionLogFn } as never,
      { handleEvent: vi.fn().mockResolvedValue(undefined) } as never,
    );

    const verifySpy = vi.spyOn(service, 'verifyTriggerScheduleApproval');
    await service.handleEvent('invoice.overdue', { businessId: 'biz_tt' });

    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(aiPlanUpdate).not.toHaveBeenCalled();
    expect(eventsEmit).not.toHaveBeenCalledWith('plan.approved', expect.anything());
    expect(executionLogFn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'trigger:approval_drifted',
        success: false,
      }),
    );

    const listed = await service.listTriggers('biz_tt');
    expect(withTenantRls).toHaveBeenCalledWith('biz_tt', expect.any(Function));
    expect(listed).toEqual([{ id: 'trig_1', businessId: 'biz_tt' }]);
  });

  it('5. RULE-C01-LC-025: UnifiedMemoryWriterService.storeBusinessFact records durable facts & preserves OPEN conflicts via DeterministicRuntimeService', async () => {
    const store = new Map<string, { businessId: string; idempotencyKey: string; status: string; requestHash: string | null; response: unknown; error: string | null }>();
    const idempotencyKey = {
      findUnique: vi.fn(async ({ where }: { where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } } }) => {
        const k = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
        return store.get(k) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string; status: string; requestHash: string; response?: unknown } }) => {
        const k = `${data.businessId}::${data.idempotencyKey}`;
        store.set(k, { ...data, response: data.response ?? null, error: null });
        return data;
      }),
      update: vi.fn(async ({ where, data }: { where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } }; data: { status: string; response?: unknown; error?: string } }) => {
        const k = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
        const prev = store.get(k);
        const next = {
          businessId: where.businessId_idempotencyKey.businessId,
          idempotencyKey: where.businessId_idempotencyKey.idempotencyKey,
          status: data.status,
          requestHash: prev?.requestHash ?? null,
          response: data.response ?? prev?.response ?? null,
          error: data.error ?? null,
        };
        store.set(k, next);
        return next;
      }),
    };

    const runtime = new DeterministicRuntimeService();
    const recordSpy = vi.spyOn(runtime, 'recordDurableFactOrConflict');
    const aiMemory = {
      upsert: vi.fn(async (_bizId: string, dto: Record<string, unknown>) => ({
        id: 'mem_1',
        businessId: 'biz_tt',
        category: dto.category,
        key: dto.key,
        value: dto.value,
        confidence: dto.confidence,
        source: dto.source,
        dataClass: dto.dataClass,
        moduleScope: dto.moduleScope,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    };

    const writer = new UnifiedMemoryWriterService(
      aiMemory as never,
      undefined,
      runtime,
      { client: { idempotencyKey } } as never,
    );

    await writer.storeBusinessFact('biz_tt', 'tax_rate', '12.5%', { source: 'genome' });
    await writer.storeBusinessFact('biz_tt', 'tax_rate', '15.0%', { source: 'explicit' });

    expect(recordSpy).toHaveBeenCalledTimes(2);
    const conflictRow = store.get('biz_tt::conflict-ledger:business_fact:tax_rate');
    expect(conflictRow).toBeDefined();
    expect(conflictRow?.status).toBe('pending');
    expect(conflictRow?.error).toMatch(/^OPEN_CONFLICT:/);
  });
});
