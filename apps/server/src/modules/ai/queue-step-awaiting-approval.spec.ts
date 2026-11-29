import { describe, expect, it, vi } from 'vitest';
import { QueueService, type PlanStepJob } from './queue.service';

/**
 * KF-EXEC-ACTION-001. When the KEY action boundary files a plan step's action
 * for a human, the dispatcher reports `awaitingApproval`. The worker must leave
 * the step waiting, as its own governance branch does, and must not mark it
 * failed: approving the proposal is what sets the step pending and runs it
 * again (PlanExecutorService.onProposalApproved).
 */
function worker(dispatchResult: Record<string, unknown>) {
  const stepUpdates: Array<Record<string, unknown>> = [];
  const transitions: string[] = [];
  const emitted: string[] = [];
  // The class without its constructor, which opens BullMQ queues on Redis.
  const service: any = Object.assign(Object.create(QueueService.prototype), {
    logger: { log() {}, warn() {}, error() {}, debug() {} },
    prisma: {
      client: {
        aiPlanStep: {
          findMany: vi.fn().mockResolvedValue([]),
          update: vi.fn(async ({ data }: any) => void stepUpdates.push(data)),
          count: vi.fn().mockResolvedValue(1),
        },
        // KEY-R3b-PLAN-AUTHORITY: the worker reads the step's plan to check it at run time (D-71,
        // D-73). A plan no member created, whose helpdesk step neither reads contacts nor writes money.
        aiPlan: { update: vi.fn(), findFirst: vi.fn().mockResolvedValue({ userId: null }) },
      },
    },
    events: { emit: (name: string) => void emitted.push(name) },
    governance: { evaluateAutoApproval: vi.fn().mockResolvedValue({ autoApproved: true, allowed: true, tier: 2, reason: 'auto' }) },
    stateMachine: { transition: vi.fn(async (_plan: string, _biz: string, state: string) => void transitions.push(state)) },
    actionDispatcher: { dispatch: vi.fn().mockResolvedValue({ dispatchId: 'd1', durationMs: 1, ...dispatchResult }) },
  });
  const data: PlanStepJob = {
    planId: 'plan_1',
    stepId: 'step_1',
    businessId: 'biz_1',
    toolName: 'helpdesk_create_ticket',
    args: { title: 'x' },
    order: 0,
    idempotencyKey: 'idem_1',
  };
  return { run: () => service.processPlanStep({ data }), stepUpdates, transitions, emitted, service };
}

describe('QueueService.processPlanStep — a step whose action is waiting for a human', () => {
  it('leaves the step awaiting approval and the plan awaiting input', async () => {
    const w = worker({ success: false, error: 'Not executed: sent for approval (proposal p1)', awaitingApproval: { actionId: 'p1' } });

    await expect(w.run()).rejects.toThrow('Step step_1 requires manual approval');

    expect(w.stepUpdates).toEqual([{ status: 'awaiting_approval' }]);
    expect(w.transitions).toEqual(['executing', 'awaiting_input']);
    // Not a failed step, and not announced as a failed action.
    expect(w.stepUpdates.some((u) => u.status === 'failed')).toBe(false);
    expect(w.emitted).not.toContain('action.failed');
  });

  it('passes the plan step to the dispatcher, which is how the boundary finds the step’s action again', async () => {
    const w = worker({ success: false, error: 'x', awaitingApproval: { actionId: 'p1' } });
    await w.run().catch(() => undefined);

    expect(w.service.actionDispatcher.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ businessId: 'biz_1', toolName: 'helpdesk_create_ticket', planId: 'plan_1', planStepId: 'step_1' }),
    );
  });

  // Everything that is not "awaiting approval" keeps the behaviour it had.
  it('a dispatch that failed still fails the step', async () => {
    const w = worker({ success: false, error: 'database is down' });

    await expect(w.run()).rejects.toThrow('database is down');

    expect(w.stepUpdates).toEqual([{ status: 'failed', errorMessage: 'database is down' }]);
    expect(w.emitted).toContain('action.failed');
  });

  it('a dispatch that succeeded still completes the step', async () => {
    const w = worker({ success: true, result: { id: 't1' } });

    await expect(w.run()).resolves.toEqual({ id: 't1' });

    expect(w.stepUpdates[0]).toMatchObject({ status: 'completed', outputResult: { id: 't1' } });
  });
});

describe('QueueService.enqueuePlanStep — P292 R1 jobId normalization and selective failed-job eviction', () => {
  it('toPlanStepJobId keeps safe keys verbatim and deterministically hashes colon or purely numeric keys', async () => {
    const { toPlanStepJobId } = await import('./queue.service');
    expect(toPlanStepJobId('plan_p1_step_s1')).toBe('plan_p1_step_s1');
    const hashedColon = toPlanStepJobId('plan:p1:step:s1');
    expect(hashedColon).toMatch(/^planstep_[0-9a-f]{32}$/);
    expect(hashedColon).not.toContain(':');
    expect(toPlanStepJobId('plan:p1:step:s1')).toBe(hashedColon);
    expect(toPlanStepJobId('plan:p1:step:s2')).not.toBe(hashedColon);

    const hashedInt = toPlanStepJobId('123456');
    expect(hashedInt).toMatch(/^planstep_[0-9a-f]{32}$/);
    expect(hashedInt).not.toBe('123456');
  });

  it('evicts ONLY an approval-parked failed job matching (businessId, planId, stepId); never evicts genuinely failed, completed, or mismatched jobs', async () => {
    const { stepAwaitingApprovalReason } = await import('./queue.service');
    const baseJob: PlanStepJob = {
      planId: 'plan_1',
      stepId: 'step_1',
      businessId: 'biz_1',
      toolName: 'helpdesk_create_ticket',
      args: { title: 'x' },
      order: 1,
      idempotencyKey: 'plan_plan_1_step_step_1',
    };

    const runEnqueue = async (existingJob: { state: string; failedReason?: string; data?: Partial<PlanStepJob> } | null) => {
      const remove = vi.fn().mockResolvedValue(undefined);
      const add = vi.fn().mockResolvedValue({ id: baseJob.idempotencyKey });
      const service: any = Object.assign(Object.create(QueueService.prototype), {
        planQueue: {
          getJob: vi.fn().mockResolvedValue(
            existingJob
              ? { getState: vi.fn().mockResolvedValue(existingJob.state), failedReason: existingJob.failedReason, data: existingJob.data, remove }
              : null,
          ),
          add,
        },
      });
      await service.enqueuePlanStep(baseJob);
      return { remove, add };
    };

    // 1. Approval-parked job with matching tenant/plan/step -> EVICTED
    const parked = await runEnqueue({
      state: 'failed',
      failedReason: stepAwaitingApprovalReason('step_1'),
      data: { businessId: 'biz_1', planId: 'plan_1', stepId: 'step_1' },
    });
    expect(parked.remove).toHaveBeenCalledTimes(1);
    expect(parked.add).toHaveBeenCalledTimes(1);

    // 2. Genuinely failed job (e.g. OUTCOME_UNKNOWN / DB error) -> NEVER evicted
    const genuineFail = await runEnqueue({
      state: 'failed',
      failedReason: 'OUTCOME_UNKNOWN: socket hang up',
      data: { businessId: 'biz_1', planId: 'plan_1', stepId: 'step_1' },
    });
    expect(genuineFail.remove).not.toHaveBeenCalled();

    // 3. Completed job -> NEVER evicted
    const completed = await runEnqueue({
      state: 'completed',
      data: { businessId: 'biz_1', planId: 'plan_1', stepId: 'step_1' },
    });
    expect(completed.remove).not.toHaveBeenCalled();

    // 4. Approval-parked job belonging to a different businessId -> NEVER evicted
    const crossTenant = await runEnqueue({
      state: 'failed',
      failedReason: stepAwaitingApprovalReason('step_1'),
      data: { businessId: 'biz_other', planId: 'plan_1', stepId: 'step_1' },
    });
    expect(crossTenant.remove).not.toHaveBeenCalled();
  });
});

