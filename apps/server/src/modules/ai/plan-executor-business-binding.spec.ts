/**
 * FU-GUARD-ENQUEUE-PLAN-BUSINESS:
 * PlanExecutorService.enqueuePlanSteps must bind every downstream governance check,
 * state transition, approval proposal, and BullMQ dispatch to `plan.businessId` rather
 * than trusting a caller-supplied businessId, and must fail closed when a caller passes
 * a mismatched businessId.
 */
import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { PlanExecutorService } from './plan-executor.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { AiOversightService } from './ai-oversight.service';
import type { AutonomyOrchestratorService } from '../key-autonomy/autonomy-orchestrator.service';
import type { KeyActionProposalService } from '../key-autonomy/key-action-proposal.service';
import type { FlowOrchestratorService } from './flow-orchestrator.service';
import type { AiExecutionLogService } from './ai-execution-log.service';
import type { TimelineService } from '../timeline/timeline.service';
import type { QueueService } from './queue.service';
import type { AgentStateMachineService } from './agent-state-machine.service';

function makeHarness(planBusinessId: string) {
  const aiPlanFindUnique = vi.fn().mockResolvedValue({
    id: 'plan_1',
    businessId: planBusinessId,
    userId: 'user_owner',
    objective: 'Follow up with leads',
    status: 'approved',
    steps: [
      {
        id: 'step_1',
        order: 1,
        status: 'pending',
        toolName: 'crm_list_contacts',
        action: 'crm_list_contacts',
        description: 'List contacts',
        riskTier: 1,
        requiresApproval: false,
        dependsOn: [],
        inputPayload: {},
        scheduledAt: null,
      },
    ],
  });
  const aiPlanUpdate = vi.fn().mockResolvedValue({});
  const aiPlanStepUpdate = vi.fn().mockResolvedValue({});

  const prisma = {
    client: {
      aiPlan: {
        findUnique: aiPlanFindUnique,
        update: aiPlanUpdate,
      },
      aiPlanStep: {
        update: aiPlanStepUpdate,
      },
    },
  } as unknown as PrismaService;

  const events = { emit: vi.fn() } as unknown as EventEmitter2;
  const governance = {
    evaluate: vi.fn().mockResolvedValue({
      allowed: true,
      requiresApproval: false,
      requiresAdminApproval: false,
    }),
  } as unknown as AiOversightService;
  const autonomyOrchestrator = {
    evaluateAction: vi.fn().mockResolvedValue({
      allowed: true,
      requiresFormalApproval: false,
      requiresAdminApproval: false,
      decision: 'allow',
    }),
  } as unknown as AutonomyOrchestratorService;
  const proposalService = {
    createProposal: vi.fn(),
  } as unknown as KeyActionProposalService;
  const flowOrchestrator = {} as unknown as FlowOrchestratorService;
  const executionLog = {} as unknown as AiExecutionLogService;
  const timeline = { recordEvent: vi.fn().mockResolvedValue(null) } as unknown as TimelineService;
  const queue = {
    enqueuePlanStep: vi.fn().mockResolvedValue('job_1'),
  } as unknown as QueueService;
  const stateMachine = {
    transition: vi.fn().mockResolvedValue(undefined),
    verifyStepDispatchEnvelope: vi.fn().mockReturnValue({ admitted: true }),
    advanceKeyLoopStage: vi.fn().mockReturnValue({ allowed: true }),
  } as unknown as AgentStateMachineService;

  const service = new PlanExecutorService(
    prisma,
    events,
    governance,
    autonomyOrchestrator,
    proposalService,
    flowOrchestrator,
    executionLog,
    timeline,
    queue,
    stateMachine,
  );

  return {
    service,
    aiPlanUpdate,
    aiPlanStepUpdate,
    stateMachine,
    autonomyOrchestrator,
    queue,
    events,
    timeline,
  };
}

describe('FU-GUARD-ENQUEUE-PLAN-BUSINESS: enqueuePlanSteps binds authoritatively to plan.businessId', () => {
  it('[EPB-01] refuses cross-tenant caller businessId with ForbiddenException and zero side effects', async () => {
    const h = makeHarness('biz_plan_owner');

    await expect(h.service.enqueuePlanSteps('plan_1', 'biz_attacker')).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(h.aiPlanUpdate).not.toHaveBeenCalled();
    expect(h.aiPlanStepUpdate).not.toHaveBeenCalled();
    expect(h.stateMachine.transition).not.toHaveBeenCalled();
    expect(h.queue.enqueuePlanStep).not.toHaveBeenCalled();
  });

  it('[EPB-02] dispatches using plan.businessId when caller businessId matches or is omitted', async () => {
    const h = makeHarness('biz_plan_owner');

    await h.service.enqueuePlanSteps('plan_1', 'biz_plan_owner');

    expect(h.stateMachine.transition).toHaveBeenCalledWith(
      'plan_1',
      'biz_plan_owner',
      'executing',
      'plan_executor',
    );
    expect(h.queue.enqueuePlanStep).toHaveBeenCalledWith(
      expect.objectContaining({
        planId: 'plan_1',
        stepId: 'step_1',
        businessId: 'biz_plan_owner',
      }),
      expect.any(Object),
    );
  });
});
