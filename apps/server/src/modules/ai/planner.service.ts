import { Injectable, Logger, Inject, NotFoundException, BadRequestException, ForbiddenException, forwardRef } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import { computeInputDigest, type EscalationEvidence } from '../../core/ai/model-authorization-policy';
import { AiUsageService } from './ai-usage.service';
import { BusinessGraphService } from './business-graph.service';
import { AiOversightService } from './ai-oversight.service';
import { AiMemoryService } from './ai-memory.service';
import { ParsedIntent } from './intent-parser.service';
import { BlueprintService } from '../blueprint/blueprint.service';
import { getToolByName } from './flow-tool-registry';
import { resolveKeyToolSight, type KeyToolSight } from './key-tool-sight';

/**
 * Trial-N integration review (correctness NEW-2 / V1-31c CRR-1): the stored tool of a step is a
 * registry tool or none. The model is told a step may be an "analyze" step and names any tool it
 * likes; a name the registry does not list is not an action (no executor runs it), so it is
 * stored as no tool, the planner's own reasoning, which the execute route answers 400 and the
 * web callers skip, instead of a tool name every execute refuses 403, stopping the run.
 */
function registryToolName(name: unknown, sight: KeyToolSight, args?: unknown): string | null {
  // KEY-TOOL-DOMAIN-HIDE: and one the business's tool sight offers (the v1 removals included), so a step for a module
  // the business does not see is stored as no tool, never as an action that would run when approved.
  // GUARD-KEY-TOOL-SIGHT (review round 4): judged with the step's arguments, so a gated argument is refused too.
  // Judged as the executor judges it (review round 6): with every tool its arguments carry, wrappers included.
  return typeof name === 'string' && name.length > 0 && getToolByName(name) && sight.invocationRefusal(name, args) === null ? name : null;
}

/**
 * The executor runs `toolName ?? action`, so a step stored with no tool must not carry, as its action, a tool name the
 * sight refuses (GUARD-KEY-TOOL-SIGHT, review round 4): such an action is replaced by the step's place.
 */
function safeAction(action: string, toolName: string | null, sight: KeyToolSight, args: unknown, place: number): string {
  if (toolName) return action;
  return sight.invocationRefusal(action, args) === null ? action : `Step ${place}`;
}

interface RawAiStep {
  order?: number;
  toolName?: string;
  module?: string;
  action?: string;
  description?: string;
  riskTier?: number;
  dependsOnOrders?: number[];
  dependsOn?: string[];
  inputPayload?: Record<string, unknown>;
  expectedBenefit?: string;
}

export interface PlanStep {
  order: number;
  toolName: string | null;
  module: string | null;
  action: string;
  description: string;
  riskTier: number;
  requiresApproval: boolean;
  dependsOnOrders: number[];
  inputPayload: Record<string, any> | null;
  expectedBenefit: string | null;
}

/**
 * Wave D3 (Engine E08): Deterministic Kahn topological sorter & cycle breaker for AiPlan steps.
 * Guarantees every persisted agentic workflow DAG is acyclic, self-dependency-free, and ordered
 * strictly so prerequisites execute before dependents (0 LLM calls).
 */
export function topologicallyOrderPlanSteps(steps: PlanStep[]): {
  ordered: PlanStep[];
  cycleDetected: boolean;
} {
  if (steps.length <= 1) {
    return {
      ordered: steps.map((s) => ({ ...s, dependsOnOrders: [] })),
      cycleDetected: false,
    };
  }

  const byOrder = new Map<number, PlanStep>();
  for (const s of steps) byOrder.set(s.order, s);

  const inDegree = new Map<number, number>();
  const dependents = new Map<number, number[]>();
  const cleanDeps = new Map<number, number[]>();

  for (const s of steps) {
    const validDeps = Array.from(
      new Set(s.dependsOnOrders.filter((d) => d !== s.order && byOrder.has(d))),
    );
    cleanDeps.set(s.order, validDeps);
    inDegree.set(s.order, validDeps.length);
    for (const d of validDeps) {
      const list = dependents.get(d) ?? [];
      list.push(s.order);
      dependents.set(d, list);
    }
  }

  const ready: number[] = steps
    .map((s) => s.order)
    .filter((ord) => (inDegree.get(ord) ?? 0) === 0)
    .sort((a, b) => a - b);

  const resultOrders: number[] = [];
  while (ready.length > 0) {
    const cur = ready.shift()!;
    resultOrders.push(cur);
    for (const nxt of dependents.get(cur) ?? []) {
      const nextDeg = (inDegree.get(nxt) ?? 0) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) {
        ready.push(nxt);
        ready.sort((a, b) => a - b);
      }
    }
  }

  const cycleDetected = resultOrders.length < steps.length;
  if (cycleDetected) {
    const placed = new Set(resultOrders);
    const remaining = steps
      .map((s) => s.order)
      .filter((ord) => !placed.has(ord))
      .sort((a, b) => a - b);
    for (const ord of remaining) {
      // Break cyclic edges while keeping only dependencies already placed before this step.
      const safeDeps = (cleanDeps.get(ord) ?? []).filter((d) => placed.has(d));
      cleanDeps.set(ord, safeDeps);
      resultOrders.push(ord);
      placed.add(ord);
    }
  }

  const ordered = resultOrders.map((ord) => {
    const original = byOrder.get(ord)!;
    return {
      ...original,
      dependsOnOrders: cleanDeps.get(ord) ?? [],
    };
  });

  return { ordered, cycleDetected };
}

export interface AiPlanResultStep {
  id?: string;
  order: number;
  toolName: string | null;
  module: string | null;
  action: string;
  description: string;
  riskTier: number;
  requiresApproval: boolean;
  dependsOn: string[];
  inputPayload: Record<string, any> | null;
  outputResult?: Record<string, any> | null;
  errorMessage?: string | null;
  expectedBenefit: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
}

export interface AiPlanResult {
  id: string;
  status: string;
  objective: string;
  urgency: string;
  modules: string[];
  maxRiskTier: number;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  steps: AiPlanResultStep[];
}

@Injectable()
export class PlannerService {
  private readonly logger = new Logger(PlannerService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
    @Inject(BusinessGraphService) private readonly businessGraph: BusinessGraphService,
    @Inject(forwardRef(() => AiOversightService)) @Inject(forwardRef(() => AiOversightService)) private readonly governance: AiOversightService,
    @Inject(AiMemoryService) private readonly memory: AiMemoryService,
    @Inject(BlueprintService) private readonly blueprint: BlueprintService,
  ) {}

  async createPlan(businessId: string, intent: ParsedIntent, userId?: string, role?: string): Promise<AiPlanResult> {
    const toolSight = await resolveKeyToolSight(this.prisma, businessId);
    const deterministicAttemptAtMs = Date.now();

    // Wave D3 (E02/E08 Deterministic-First Plan Fast-Path): when IntentParser already
    // yielded 1..3 high-confidence (>= 0.85) offered FLOW_TOOLS with zero missing info,
    // assemble the ordered execution plan deterministically at 0 LLM calls.
    const verifiedCandidates = (intent.actionCandidates ?? [])
      .map((ac) => ({ ac, toolName: registryToolName(ac.toolName, toolSight) }))
      .filter((x): x is { ac: ParsedIntent['actionCandidates'][number]; toolName: string } =>
        Boolean(x.toolName) && (x.ac.confidence ?? 0) >= 0.85,
      );

    let steps: PlanStep[];
    if (
      verifiedCandidates.length > 0 &&
      verifiedCandidates.length === (intent.actionCandidates?.length ?? 0) &&
      verifiedCandidates.length <= 3 &&
      (intent.missingInfo?.length ?? 0) === 0
    ) {
      steps = verifiedCandidates.map(({ ac, toolName }, idx) => {
        const tierFromGov = this.governance.getToolTier(toolName);
        return {
          order: idx + 1,
          toolName,
          module: intent.modules?.[0] ?? null,
          action: safeAction(ac.description || toolName, toolName, toolSight, undefined, idx + 1),
          description: ac.description || `Execute ${toolName}`,
          riskTier: tierFromGov,
          requiresApproval: tierFromGov >= 2,
          dependsOnOrders: idx > 0 ? [idx] : [],
          inputPayload: null,
          expectedBenefit: `Deterministic step for: ${intent.objective.slice(0, 120)}`,
        };
      });
    } else {
      const snapshot = await this.businessGraph.getSnapshot(businessId);
      const contextString = this.businessGraph.buildContextString(snapshot);

      const memoryCtx = await this.memory.buildContextBlock(businessId);
      const memorySection = this.memory.buildPromptSection(memoryCtx);

      const blueprintCtx = await this.blueprint.getBlueprintContext(businessId);
      const blueprintSection = blueprintCtx
        ? `\n\nBUSINESS BLUEPRINT (operating DNA, completeness ${blueprintCtx.completeness}%):\n${blueprintCtx.summary}`
        : '';

      const systemPrompt = `You are KeyFlow AI's plan decomposition engine. Given a parsed intent and business context, produce an ordered list of concrete steps to accomplish the objective.

BUSINESS CONTEXT:
${contextString}${memorySection}${blueprintSection}

INTENT:
- Objective: ${intent.objective}
- Urgency: ${intent.urgency}
- Modules: ${intent.modules.join(', ')}
- Scope: ${intent.scope.join(', ')}
${intent.missingInfo.length > 0 ? `- Missing info (work around if possible): ${intent.missingInfo.join(', ')}` : ''}

ACTION CANDIDATES (from intent parser):
${intent.actionCandidates.map(ac => `  - ${ac.toolName}: ${ac.description} (confidence: ${ac.confidence}, tier: ${ac.riskTier})`).join('\n')}

RULES:
1. Each step should use one of the available tools or be an "analyze" step that gathers info
2. Steps should be ordered by dependency — data-gathering first, then actions
3. Higher-risk steps (tier 3-4) must come after lower-risk confirmation steps where possible
4. Be specific with input payloads when enough context exists
5. Include expected benefits for each step

Respond with JSON only: { "steps": [ { "order": 1, "toolName": "tool_name_or_null", "module": "crm|commerce|bookings|marketing|content|projects|expenses|automations|null", "action": "verb phrase", "description": "detail", "riskTier": 1-4, "dependsOnOrders": [<order numbers of prerequisite steps, e.g. [1] means depends on step with order=1>], "inputPayload": {} or null, "expectedBenefit": "string" } ] }`;

      const messages = [
        { role: 'system' as const, content: systemPrompt },
        { role: 'user' as const, content: `Create an execution plan for: ${intent.objective}` },
      ];

      const escalationEvidence: EscalationEvidence = {
        reasonCode: 'tool_orchestration',
        enginesEvaluated: ['E02', 'E08'],
        rationale: `Multi-step plan decomposition for "${intent.objective.slice(0, 80)}" requires bounded LLM synthesis (${intent.actionCandidates.length} candidates, ${intent.missingInfo.length} missing fields).`,
        inputDigest: computeInputDigest(messages),
        deterministicAttempted: true,
        deterministicAttempt: {
          engine: 'E02',
          outcome: 'insufficient',
          executedAtMs: deterministicAttemptAtMs,
          summary: `Deterministic candidate fast-path could not assemble full plan (${verifiedCandidates.length}/${intent.actionCandidates.length} verified high-confidence tools).`,
        },
      };

      try {
        const result = await this.aiUsage.callAi({
          businessId,
          feature: 'plan_decompose',
          messages,
          maxTokens: 1200,
          temperature: 0.3,
          responseMode: 'structured_json',
          escalationEvidence,
        });

        const parsed = JSON.parse(result.content);
        const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : Array.isArray(parsed) ? parsed : [];

        steps = rawSteps.map((s: RawAiStep, idx: number) => {
          const toolName = registryToolName(s.toolName, toolSight, s.inputPayload);
          const tierFromGov = toolName ? this.governance.getToolTier(toolName) : (s.riskTier || 1);
          const depOrders = Array.isArray(s.dependsOnOrders) ? s.dependsOnOrders
            : Array.isArray(s.dependsOn) ? s.dependsOn : [];
          return {
            order: s.order ?? idx + 1,
            toolName,
            module: s.module || null,
            action: safeAction(s.action || `Step ${idx + 1}`, toolName, toolSight, s.inputPayload, idx + 1),
            description: s.description || '',
            riskTier: tierFromGov,
            requiresApproval: tierFromGov >= 2,
            dependsOnOrders: depOrders.map((v: string | number) => typeof v === 'number' ? v : parseInt(String(v), 10)).filter((n: number) => !isNaN(n)),
            inputPayload: (s.inputPayload as Record<string, unknown> | null) || null,
            expectedBenefit: s.expectedBenefit || null,
          };
        });
      } catch (err: any) {
        this.logger.warn(`Plan generation fallback: ${(err as Error).message}`);
        steps = intent.actionCandidates.map((ac, idx) => ({
          order: idx + 1,
          toolName: registryToolName(ac.toolName, toolSight),
          module: null,
          action: safeAction(ac.description, registryToolName(ac.toolName, toolSight), toolSight, undefined, idx + 1),
          description: ac.description,
          riskTier: ac.riskTier,
          requiresApproval: ac.riskTier >= 2,
          dependsOnOrders: [] as number[],
          inputPayload: null,
          expectedBenefit: null,
        }));
      }
    }

    const dag = topologicallyOrderPlanSteps(steps);
    if (dag.cycleDetected) {
      this.logger.warn(`Detected and broke circular step dependency in plan for business ${businessId}`);
    }
    steps = dag.ordered;

    const maxRiskTier = steps.reduce((max, s) => Math.max(max, s.riskTier), 1);

    const plan = await this.prisma.client.aiPlan.create({
      data: {
        businessId,
        userId: userId ?? null,
        objective: intent.objective,
        rawInput: intent.rawInput,
        urgency: intent.urgency,
        scope: intent.scope,
        modules: intent.modules,
        maxRiskTier: maxRiskTier,
        status: 'draft',
        role: role ?? null,
        steps: {
          create: steps.map(s => ({
            order: s.order,
            toolName: s.toolName ?? undefined,
            module: s.module ?? undefined,
            action: s.action,
            description: s.description,
            riskTier: s.riskTier,
            requiresApproval: s.requiresApproval,
            dependsOn: [],
            inputPayload: s.inputPayload ? (s.inputPayload as Prisma.InputJsonValue) : Prisma.JsonNull,
            expectedBenefit: s.expectedBenefit ?? undefined,
            status: 'pending',
            role: role ?? undefined,
          })),
        },
      },
      include: { steps: { orderBy: { order: 'asc' } } },
    });

    const hasDeps = steps.some(s => s.dependsOnOrders.length > 0);
    if (hasDeps) {
      const orderToIdMap = new Map<number, string>();
      for (const s of plan.steps) {
        orderToIdMap.set(s.order, s.id);
      }

      for (const rawStep of steps) {
        if (rawStep.dependsOnOrders.length > 0) {
          const dbStep = plan.steps.find(s => s.order === rawStep.order);
          if (!dbStep) continue;
          const resolvedIds = rawStep.dependsOnOrders
            .map((depOrder: number) => orderToIdMap.get(depOrder))
            .filter((id): id is string => !!id);
          if (resolvedIds.length > 0) {
            await this.prisma.client.aiPlanStep.update({
              where: { id: dbStep.id },
              data: { dependsOn: resolvedIds },
            });
          }
        }
      }

      const updatedPlan = await this.prisma.client.aiPlan.findUnique({
        where: { id: plan.id },
        include: { steps: { orderBy: { order: 'asc' } } },
      });
      if (updatedPlan) {
        plan.steps.splice(0, plan.steps.length, ...updatedPlan.steps);
      }
    }

    return {
      id: plan.id,
      status: plan.status,
      objective: plan.objective,
      urgency: plan.urgency,
      modules: plan.modules,
      maxRiskTier: plan.maxRiskTier,
      startedAt: plan.startedAt,
      completedAt: plan.completedAt,
      createdAt: plan.createdAt,
      steps: plan.steps.map(s => ({
        order: s.order,
        toolName: s.toolName,
        module: s.module,
        action: s.action,
        description: s.description ?? '',
        riskTier: s.riskTier,
        requiresApproval: s.requiresApproval,
        dependsOn: s.dependsOn,
        inputPayload: s.inputPayload as Record<string, any> | null,
        expectedBenefit: s.expectedBenefit,
      })),
    };
  }

  async getPlan(planId: string, businessId: string): Promise<AiPlanResult | null> {
    const plan = await this.prisma.client.aiPlan.findFirst({
      where: { id: planId, businessId },
      include: { steps: { orderBy: { order: 'asc' } } },
    });
    if (!plan) return null;

    return {
      id: plan.id,
      status: plan.status,
      objective: plan.objective,
      urgency: plan.urgency,
      modules: plan.modules,
      maxRiskTier: plan.maxRiskTier,
      startedAt: plan.startedAt,
      completedAt: plan.completedAt,
      createdAt: plan.createdAt,
      steps: plan.steps.map(s => ({
        id: s.id,
        order: s.order,
        status: s.status,
        toolName: s.toolName,
        module: s.module,
        action: s.action,
        description: s.description ?? '',
        riskTier: s.riskTier,
        requiresApproval: s.requiresApproval,
        dependsOn: s.dependsOn,
        inputPayload: s.inputPayload as Record<string, any> | null,
        outputResult: s.outputResult as Record<string, any> | null,
        errorMessage: s.errorMessage,
        expectedBenefit: s.expectedBenefit,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
      })),
    };
  }

  /** `userId`: only the plans that member proposed (GET ai/plans for a viewer who sees only their own). */
  async listPlans(businessId: string, status?: string, limit = 20, userId?: string) {
    const where: { businessId: string; status?: string; userId?: string } = { businessId };
    if (status) where.status = status;
    if (userId) where.userId = userId;

    return this.prisma.client.aiPlan.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { steps: { orderBy: { order: 'asc' } } },
    });
  }

  async approvePlan(planId: string, businessId: string, userId: string) {
    const plan = await this.prisma.client.aiPlan.findFirst({
      where: { id: planId, businessId },
      include: { steps: { orderBy: [{ order: 'asc' }, { id: 'asc' }] } },
    });
    if (!plan) throw new NotFoundException(`Plan ${planId} not found for business ${businessId}`);
    if (plan.status !== 'draft') {
      throw new BadRequestException(`Plan must be in "draft" state to approve (current: "${plan.status}")`);
    }

    const maxTier = plan.maxRiskTier;
    if (maxTier >= 4) {
      const user = await this.prisma.client.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');
      const membership = await this.prisma.client.membership.findFirst({
        where: { userId, businessId },
      });
      const isAdmin = user.role === 'SUPER_ADMIN' || membership?.role === 'OWNER' || membership?.role === 'ADMIN';
      if (!isAdmin) {
        throw new ForbiddenException('Plans with Tier 4 actions require admin-level authorization to approve');
      }
    }

    const updated = await this.prisma.client.aiPlan.update({
      where: { id: planId },
      data: { status: 'approved' },
      include: { steps: { orderBy: { order: 'asc' } } },
    });

    return updated;
  }

  async updatePlanStatus(planId: string, businessId: string, status: string) {
    const updateData: Record<string, unknown> = { status };
    if (status === 'executing') updateData.startedAt = new Date();
    if (status === 'completed' || status === 'failed' || status === 'partial') updateData.completedAt = new Date();

    const plan = await this.prisma.client.aiPlan.findFirst({
      where: { id: planId, businessId },
    });
    if (!plan) throw new NotFoundException(`Plan ${planId} not found for business ${businessId}`);
    return this.prisma.client.aiPlan.update({
      where: { id: planId },
      data: updateData,
    });
  }

  async updateStepStatus(stepId: string, status: string, result?: Record<string, unknown> | null, errorMessage?: string, durationMs?: number) {
    const updateData: Record<string, unknown> = { status };
    if (status === 'executing') updateData.startedAt = new Date();
    if (status === 'completed' || status === 'failed') updateData.completedAt = new Date();
    if (result !== undefined) updateData.outputResult = result;
    if (errorMessage) updateData.errorMessage = errorMessage;
    if (durationMs !== undefined) updateData.durationMs = durationMs;

    return this.prisma.client.aiPlanStep.update({
      where: { id: stepId },
      data: updateData,
    });
  }

  /**
   * Wave D3 — Close the `plan.replan_required` feedback loop.
   * Durably records the replan trigger in tenant-scoped `AiMemory` (`category: 'patterns'`,
   * `source: 'feedback_loop'`, 14-day TTL) so subsequent plan generations remember why a
   * workflow plan required replanning instead of dropping the event on the floor.
   */
  @OnEvent('plan.replan_required')
  async handlePlanReplanRequired(payload: {
    planId?: string;
    businessId?: string;
    reason?: string;
  }): Promise<void> {
    const businessId = payload?.businessId?.trim();
    const planId = payload?.planId?.trim();
    if (!businessId || !planId) return;

    const reason = (payload.reason?.trim() || 'Execution feedback indicated need for replanning').slice(0, 260);
    try {
      await runForTenant(businessId, () =>
        this.memory.upsert(businessId, {
          category: 'patterns',
          key: `replan:${planId}`.slice(0, 120),
          value: `Plan ${planId} required replanning: ${reason}`,
          confidence: 0.8,
          source: 'feedback_loop',
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        }),
      );
    } catch (err) {
      this.logger.warn(
        `Failed to record replan signal for plan ${planId} (${businessId}): ${(err as Error).message}`,
      );
    }
  }
}
