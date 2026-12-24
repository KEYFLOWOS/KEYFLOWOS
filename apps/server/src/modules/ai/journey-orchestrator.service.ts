import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Injectable, Logger, Inject, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PlannerService } from './planner.service';
import { AiOversightService } from './ai-oversight.service';
import { FlowOrchestratorService } from './flow-orchestrator.service';
import { RoleEngineService } from './role-engine.service';
import { getTemplatesForEvent, JourneyTemplate, JourneyStep } from './journey-templates';
import { resolveKeyToolSight } from './key-tool-sight';

export interface JourneyExecutionResult {
  journeyInstanceId: string;
  planId: string;
  status: string;
  stepsExecuted: number;
  stepsFailed: number;
}

@Injectable()
export class JourneyOrchestratorService implements OnModuleInit {
  private readonly logger = new Logger(JourneyOrchestratorService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(PlannerService) private readonly planner: PlannerService,
    @Inject(AiOversightService) private readonly governance: AiOversightService,
    @Inject(FlowOrchestratorService) private readonly flowOrchestrator: FlowOrchestratorService,
    @Inject(RoleEngineService) private readonly roleEngine: RoleEngineService,
  ) {}

  onModuleInit() {
    this.logger.log(`Journey Orchestrator initialized with ${getTemplatesForEvent('*').length} templates`);
  }

  async handleEvent(eventName: string, payload: Record<string, unknown>): Promise<JourneyExecutionResult[]> {
    const businessId = typeof payload?.businessId === 'string' ? payload.businessId : undefined;
    if (!businessId) {
      this.logger.warn(`Event ${eventName} has no businessId, skipping journey check`);
      return [];
    }

    const templates = getTemplatesForEvent(eventName);
    if (templates.length === 0) return [];

    // W4-D93-NO-MEMBER-CONTACTS (owner ruling D-93): an event the system emitted starts these journeys,
    // so each is system-created: its plan records the business owner as its member (read now, so an
    // ownership transfer is followed) and runs as the owner on the plan queue, rather than as no
    // member (D-73).
    const owner = await this.prisma.client.business.findUnique({ where: { id: businessId }, select: { ownerId: true } });

    const results: JourneyExecutionResult[] = [];
    for (const template of templates) {
      try {
        const result = await this.executeJourney(businessId, template, payload, { memberId: owner?.ownerId ?? null });
        if (result) results.push(result);
      } catch (err: unknown) {
        this.logger.error(`Journey ${template.key} failed for event ${eventName}: ${(err as Error).message}`);
      }
    }

    return results;
  }

  /** The business's KEY tool sight (key-tool-sight.ts), read when a journey starts. */
  private resolveToolSight(businessId: string) {
    return resolveKeyToolSight(this.prisma, businessId, {
      onReadFailure: (part, error) =>
        this.logger.warn(`[tool-sight] ${part} read failed; answering fail-closed: ${error instanceof Error ? error.message : String(error)}`),
    });
  }

  async executeJourney(
    businessId: string,
    template: JourneyTemplate,
    payload: Record<string, unknown>,
    /**
     * W4-D93-NO-MEMBER-CONTACTS (D-93; review SEC-D93-1): the member the journey's plan records and
     * runs as. handleEvent names the business owner for an event the system emitted.
     * W5-JOURNEY-ROUTES (CV-08n; D-73): POST journeys/:key/trigger, whose client body.payload becomes
     * the steps' arguments, names the requesting member, so the journey runs as that member. A caller
     * that names none starts a journey that is no system-created plan: it records no member, so the
     * plan queue refuses its contact reads and money writes (D-73).
     */
    options: { memberId?: string | null } = {},
  ): Promise<JourneyExecutionResult | null> {
    // Check daily auto-action limit
    const settings = await this.prisma.client.autopilotSettings.findUnique({ where: { businessId } });
    if (settings) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayActions = await this.prisma.client.aiExecutionLog.count({
        where: { businessId, actor: 'ai', createdAt: { gte: today } },
      });
      if (todayActions >= settings.maxDailyAutoActions) {
        this.logger.warn(`Daily auto-action limit reached for business ${businessId}, skipping journey ${template.key}`);
        return null;
      }
    }

    // Evaluate which steps should execute
    const boundPayload = { ...(payload ?? {}), businessId };
    const previousResults: Record<string, unknown>[] = [];
    const stepStates: Array<{ stepIndex: number; status: string; result?: unknown; error?: string }> = [];

    // KEY-TOOL-DOMAIN-HIDE (RND-I-KEY-SURFACE I-5): a step whose tool this business does not see (or a v1 removal)
    // is skipped here, so no plan step is stored for it.
    const toolSight = await this.resolveToolSight(businessId);
    for (let i = 0; i < template.steps.length; i++) {
      const step = template.steps[i];
      let sightRefusal = toolSight.invocationRefusal(step.toolName, undefined);
      // GUARD-KEY-TOOL-SIGHT (review round 5): judged with the arguments it would map, before any plan is written,
      // so a journey whose every step is refused writes no plan (the step loop below judges them again).
      if (!sightRefusal && this.shouldExecuteStep(step, boundPayload, previousResults)) {
        try {
          sightRefusal = toolSight.invocationRefusal(step.toolName, step.inputMapping(boundPayload, previousResults));
        } catch (__nfErr) { __kfNfLogger.warn(`[journey-orchestrator.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
          /* a mapping that throws here is judged again when the step is stored */
        }
      }
      const shouldRun = !sightRefusal && this.shouldExecuteStep(step, boundPayload, previousResults);
      stepStates.push(sightRefusal ? { stepIndex: i, status: 'skipped', error: sightRefusal } : { stepIndex: i, status: shouldRun ? 'pending' : 'skipped' });
      if (!shouldRun) {
        previousResults.push({ skipped: true, stepIndex: i });
      }
    }

    const executableSteps = template.steps.filter((s, i) => stepStates[i].status === 'pending');
    if (executableSteps.length === 0) {
      this.logger.log(`Journey ${template.key} has no executable steps for business ${businessId}`);
      return null;
    }

    // Create AiPlan for the journey
    const planResult = await this.planner.createPlan(
      businessId,
      {
        objective: `Journey: ${template.name}`,
        rawInput: `Auto-triggered by ${template.triggerEvent}: ${template.description}`,
        urgency: 'normal',
        scope: [template.triggerEvent],
        modules: executableSteps.map((s) => this.inferModule(s.toolName)).filter(Boolean) as string[],
        maxRiskTier: Math.max(...executableSteps.map((s) => this.governance.getToolTier(s.toolName))),
        actionCandidates: [],
        missingInfo: [],
        clarificationNeeded: false,
      } as unknown as Parameters<PlannerService['createPlan']>[1],
      // W4-D93-NO-MEMBER-CONTACTS (D-93; review SEC-D93-1): the owner for a system event, else no member.
      options.memberId || undefined,
    );

    if (!planResult) {
      this.logger.warn(`Failed to create plan for journey ${template.key}`);
      return null;
    }

    // Create JourneyInstance
    const journeyInstance = await this.prisma.client.journeyInstance.create({
      data: {
        businessId,
        templateKey: template.key,
        triggerEvent: template.triggerEvent,
        status: 'running',
        planId: planResult.id,
        steps: stepStates as unknown as Prisma.InputJsonValue,
      },
    });

    // Update plan with journey instance ID
    await this.prisma.client.aiPlan.update({
      where: { id: planResult.id },
      data: { journeyInstanceId: journeyInstance.id },
    });

    // Create plan steps for each journey step
    const planSteps: Array<{ id: string; order: number; role?: string }> = [];
    let refusedAfterMapping = false;
    for (let i = 0; i < template.steps.length; i++) {
      const step = template.steps[i];
      const stepState = stepStates[i];
      if (stepState.status === 'skipped') continue;

      const args = step.inputMapping(boundPayload, previousResults);
      // GUARD-KEY-TOOL-SIGHT (review round 4): the step is judged again with the arguments it maps, so a gated argument
      // (or a wrapped tool in them) is never stored as a step.
      const argRefusal = toolSight.invocationRefusal(step.toolName, args);
      if (argRefusal) {
        stepStates[i] = { stepIndex: i, status: 'skipped', error: argRefusal };
        refusedAfterMapping = true;
        continue;
      }
      const tier = this.governance.getToolTier(step.toolName);

      const planStep = await this.prisma.client.aiPlanStep.create({
        data: {
          planId: planResult.id,
          order: i + 1,
          status: 'pending',
          toolName: step.toolName,
          module: this.inferModule(step.toolName),
          action: step.description,
          description: step.description,
          riskTier: tier,
          requiresApproval: tier >= 2,
          dependsOn: i > 0 ? [planSteps[planSteps.length - 1]?.id].filter(Boolean) as string[] : [],
          inputPayload: args as unknown as Prisma.InputJsonValue,
          role: step.role,
          journeyStepIndex: i,
        },
      });
      planSteps.push({ id: planStep.id, order: planStep.order, role: step.role });
    }
    if (refusedAfterMapping) {
      await this.prisma.client.journeyInstance.update({
        where: { id: journeyInstance.id },
        data: { steps: stepStates as unknown as Prisma.InputJsonValue },
      });
    }
    // Every step was refused once its arguments were mapped: the plan holds nothing to run, so it is neither approved
    // nor announced (review round 5).
    if (planSteps.length === 0) {
      this.logger.log(`Journey ${template.key} has no step this business can run`);
      // Nothing is left open (review round 6): the empty plan and its journey are closed as failed.
      await this.prisma.client.aiPlan.update({ where: { id: planResult.id }, data: { status: 'failed', completedAt: new Date() } });
      await this.updateJourneyStatus(journeyInstance.id, 'failed');
      return null;
    }

    // Auto-approve the plan if all steps are within risk tolerance
    const maxTier = Math.max(...executableSteps.map((s) => this.governance.getToolTier(s.toolName)));
    if (maxTier <= 2) {
      await this.prisma.client.aiPlan.update({
        where: { id: planResult.id },
        data: { status: 'approved' },
      });
      this.logger.log(`Auto-approved plan ${planResult.id} for journey ${template.key}`);
      // Trigger immediate execution — no 30s polling delay
      this.events.emit('plan.approved', { planId: planResult.id, businessId });
    }

    this.events.emit('journey.started', {
      businessId,
      journeyInstanceId: journeyInstance.id,
      planId: planResult.id,
      templateKey: template.key,
    });

    return {
      journeyInstanceId: journeyInstance.id,
      planId: planResult.id,
      status: 'running',
      stepsExecuted: 0,
      stepsFailed: 0,
    };
  }

  private shouldExecuteStep(
    step: JourneyStep,
    payload: Record<string, unknown>,
    previousResults: Record<string, unknown>[],
  ): boolean {
    if (step.condition) {
      try {
        return step.condition(payload, previousResults);
      } catch (__nfErr) { __kfNfLogger.warn(`[journey-orchestrator.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
        return false;
      }
    }
    return true;
  }

  async getJourneyInstances(businessId: string, status?: string) {
    return this.prisma.client.journeyInstance.findMany({
      where: { businessId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      include: { plan: { select: { id: true, status: true, objective: true } } },
    });
  }

  /**
   * W4-D93-NO-MEMBER-CONTACTS (D-93, D-74; review SEC-D93-1): a journey the system started runs as the
   * business owner, so its steps' stored inputs and outputs are the owner's view (another member's
   * PRIVATE contacts named). The journey's plan is answered as every plan read route answers one
   * (graphPlanReadScope + visiblePlanSteps; GET ai/plans/:planId): to a `viewer` who does not see every
   * plan, only their own plan's steps; each step shown as that viewer may read it (GET
   * journeys/:instanceId hands the authenticated member since W5-JOURNEY-ROUTES, CV-08k). With no
   * viewer to judge, every step is answered without its input or output.
   */
  async getJourneyInstance(
    instanceId: string,
    businessId: string,
    viewer?: { id: string; role?: string },
  ) {
    const instance = await this.prisma.client.journeyInstance.findFirst({
      where: { id: instanceId, businessId },
      include: { plan: { include: { steps: { orderBy: { order: 'asc' } } } } },
    });
    if (!instance?.plan) return instance;
    let steps: unknown[];
    if (viewer) {
      // Imported at call time: graph-actions.controller sits on the orchestrator's import graph.
      const { graphPlanReadScope, visiblePlanSteps } = await import('./graph-actions.controller');
      const scope = await graphPlanReadScope(this.prisma, businessId, viewer);
      steps =
        scope.seesEveryPlan || instance.plan.userId === viewer.id ? await visiblePlanSteps(instance.plan.steps, scope) : [];
    } else {
      steps = instance.plan.steps.map((step) => ({ ...step, inputPayload: null, outputResult: null }));
    }
    return { ...instance, plan: { ...instance.plan, steps } };
  }

  async updateJourneyStatus(instanceId: string, status: string): Promise<void> {
    await this.prisma.client.journeyInstance.update({
      where: { id: instanceId },
      data: { status, ...(status === 'completed' || status === 'failed' ? { completedAt: new Date() } : {}) },
    });
  }

  private inferModule(toolName: string): string | null {
    if (toolName.startsWith('crm_')) return 'crm';
    if (toolName.startsWith('commerce_')) return 'commerce';
    if (toolName.startsWith('bookings_')) return 'bookings';
    if (toolName.startsWith('marketing_')) return 'marketing';
    if (toolName.startsWith('social_')) return 'content';
    if (toolName.startsWith('projects_')) return 'projects';
    if (toolName.startsWith('fetch_')) return 'intelligence';
    if (toolName.startsWith('draft_')) return 'drafts';
    if (toolName.startsWith('create_') || toolName.startsWith('tag_') || toolName.startsWith('segment_')) return 'organize';
    if (toolName.startsWith('send_')) return 'communications';
    return 'system';
  }
}
