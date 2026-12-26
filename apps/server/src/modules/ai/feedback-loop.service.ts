import { Injectable, Logger, Inject } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AiMemoryService } from './ai-memory.service';
import { modulesFromIdentifiers } from './memory-classification';
import { AiExecutionLogService } from './ai-execution-log.service';
import { PlannerService } from './planner.service';
import { AiOversightService } from './ai-oversight.service';
import { AiUsageService } from './ai-usage.service';
import { keyToolSightInvocationRefusal } from './key-tool-sight';
import {
  capUntrusted,
  fenceUntrusted,
  withUntrustedContentRule,
  withoutInvisible,
} from './untrusted-content';
import {
  analyzeDeterministicToolFailure,
  runDeterministicFirstWithFallback,
} from '../../core/ai/deterministic-escalation.helper';

export interface FeedbackContext {
  businessId: string;
  planId: string;
  planStepId: string;
  toolName: string;
  inputPayload: any;
  outputResult: any;
  success: boolean;
  errorMessage?: string;
}

export interface FeedbackAnalysis {
  shouldContinue: boolean;
  shouldSkipNext: boolean;
  shouldReplan: boolean;
  suggestedNextStep?: {
    action: string;
    toolName?: string;
    description: string;
    inputPayload: any;
  };
  correction?: {
    category: string;
    reason: string;
    learnedPattern: string;
  };
}

@Injectable()
export class FeedbackLoopService {
  private readonly logger = new Logger(FeedbackLoopService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(AiMemoryService) private readonly memory: AiMemoryService,
    @Inject(AiExecutionLogService) private readonly executionLog: AiExecutionLogService,
    @Inject(PlannerService) private readonly planner: PlannerService,
    @Inject(AiOversightService) private readonly governance: AiOversightService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
  ) {}

  async analyze(ctx: FeedbackContext): Promise<FeedbackAnalysis> {
    // Fast path: success with no anomalies
    if (ctx.success && this.isResultHealthy(ctx.outputResult)) {
      return { shouldContinue: true, shouldSkipNext: false, shouldReplan: false };
    }

    const analysis = await this.runAiAnalysis(ctx);

    // KF-DIS-LEARN-001: Never auto-promote LLM-generated corrections derived from
    // untrusted tool outputs directly into active prompt-injected `learned_corrections`
    // AiMemory. Quarantine proposals via event emission for governed human/policy review.
    if (analysis.correction) {
      this.events.emit('feedback.correction_proposed', {
        businessId: ctx.businessId,
        planId: ctx.planId,
        planStepId: ctx.planStepId,
        toolName: ctx.toolName,
        category: 'learned_corrections_pending',
        key: `${ctx.toolName}:${analysis.correction.category}`,
        correction: analysis.correction,
        moduleScope: modulesFromIdentifiers(ctx.toolName),
        requiresReview: true,
      });
    }

    // Log the feedback
    await this.executionLog.log({
      businessId: ctx.businessId,
      action: 'feedback:analysis',
      toolName: ctx.toolName,
      planId: ctx.planId,
      planStepId: ctx.planStepId,
      mode: 'autonomous',
      actor: 'ai',
      success: ctx.success,
      inputSummary: { success: ctx.success, shouldReplan: analysis.shouldReplan },
      outputSummary: analysis,
    }).catch(() => {});

    return analysis;
  }

  async applyFeedbackToPlan(ctx: FeedbackContext, analysis: FeedbackAnalysis): Promise<void> {
    if (!analysis.shouldReplan && !analysis.suggestedNextStep) return;

    // KF-DIS-LEARN-001: Strictly enforce tenant ownership (businessId) when loading AiPlan.
    const plan =
      typeof this.prisma.client.aiPlan.findFirst === 'function'
        ? await this.prisma.client.aiPlan.findFirst({
            where: { id: ctx.planId, businessId: ctx.businessId },
            include: { steps: { orderBy: { order: 'asc' } } },
          })
        : await this.prisma.client.aiPlan.findUnique({
            where: { id: ctx.planId },
            include: { steps: { orderBy: { order: 'asc' } } },
          });

    if (!plan || plan.businessId !== ctx.businessId) return;

    const currentStep = plan.steps.find((s) => s.id === ctx.planStepId);
    if (!currentStep) return;

    // KEY-TOOL-DOMAIN-HIDE (RND-I-KEY-SURFACE I-5): a suggested step for a tool this business does not see (or a v1
    // removal) is not stored, so it is never shown, approved or run.
    // GUARD-KEY-TOOL-SIGHT (review round 7): judged as the plan executor judges it, `toolName ?? action` with every
    // tool its arguments carry (wrappers included).
    // An empty name is no name (review round 8), and a suggestion is always judged: with no name the payload is still
    // walked for the tools it carries.
    const suggestedTool = analysis.suggestedNextStep?.toolName || analysis.suggestedNextStep?.action || null;
    const suggestionRefused = analysis.suggestedNextStep
      ? await keyToolSightInvocationRefusal(this.prisma, ctx.businessId, suggestedTool, analysis.suggestedNextStep.inputPayload)
      : null;
    if (suggestionRefused) {
      this.logger.log(`Suggested step ${suggestedTool} not added to plan ${ctx.planId}: ${suggestionRefused}`);
    }

    // KF-DIS-LEARN-001 / RULE-C01-LC-020: Never insert an LLM-suggested step directly as
    // executable `status: 'pending'` (and use an integer order compatible with Postgres Int).
    // Store as non-executable `proposed_pending_approval` and emit for governance review.
    if (analysis.suggestedNextStep && !suggestionRefused) {
      const maxOrder = Math.max(...plan.steps.map((s) => Number(s.order) || 0), 0);
      const riskTier = await this.inferRiskTier(analysis.suggestedNextStep.toolName);
      await this.prisma.client.aiPlanStep.create({
        data: {
          planId: ctx.planId,
          order: maxOrder + 1,
          status: 'proposed_pending_approval',
          toolName: analysis.suggestedNextStep.toolName ?? null,
          action: analysis.suggestedNextStep.action,
          description: analysis.suggestedNextStep.description,
          inputPayload: analysis.suggestedNextStep.inputPayload,
          riskTier,
          dependsOn: [ctx.planStepId],
        },
      });

      this.events.emit('plan.step_proposed', {
        planId: ctx.planId,
        businessId: ctx.businessId,
        afterStepId: ctx.planStepId,
        toolName: analysis.suggestedNextStep.toolName ?? null,
        action: analysis.suggestedNextStep.action,
        riskTier,
        requiresApproval: true,
      });

      // Re-normalize orders deterministically
      const steps = await this.prisma.client.aiPlanStep.findMany({
        where: { planId: ctx.planId },
        orderBy: { order: 'asc' },
      });
      for (let i = 0; i < steps.length; i++) {
        if (steps[i].order !== i + 1) {
          await this.prisma.client.aiPlanStep.update({
            where: { id: steps[i].id },
            data: { order: i + 1 },
          });
        }
      }
    }

    // If replan is needed, mark ONLY this tenant's plan for replanning
    if (analysis.shouldReplan) {
      if (typeof this.prisma.client.aiPlan.updateMany === 'function') {
        await this.prisma.client.aiPlan.updateMany({
          where: { id: ctx.planId, businessId: ctx.businessId },
          data: { status: 'draft' },
        });
      } else {
        await this.prisma.client.aiPlan.update({
          where: { id: ctx.planId },
          data: { status: 'draft' },
        });
      }

      this.events.emit('plan.replan_required', {
        planId: ctx.planId,
        businessId: ctx.businessId,
        reason: analysis.correction?.reason ?? 'Execution feedback indicated need for replanning',
      });
    }
  }

  private isResultHealthy(result: any): boolean {
    if (!result) return true;
    if (typeof result === 'object') {
      if (result.error || result.failed || result.bounce || result.rejected) return false;
    }
    return true;
  }

  private async runAiAnalysis(ctx: FeedbackContext): Promise<FeedbackAnalysis> {
    try {
      const baseSystemPrompt = `You are an AI execution feedback analyzer. Given a tool execution result, decide:
1. Should the plan continue normally?
2. Should the next step be skipped?
3. Should the plan be replanned?
4. Is there a specific next step that should be inserted?
5. What correction should be learned for future executions?

Respond ONLY with valid JSON in this exact shape:
{
  "shouldContinue": boolean,
  "shouldSkipNext": boolean,
  "shouldReplan": boolean,
  "suggestedNextStep": null | { "action": string, "toolName": string|null, "description": string, "inputPayload": object },
  "correction": null | { "category": string, "reason": string, "learnedPattern": string }
}`;
      const systemPrompt = withUntrustedContentRule(baseSystemPrompt);

      // RR-UNTRUSTED-CONTENT-FENCE (D-261): Fence untrusted tool inputs, outputs, and errors.
      const fencedInput = fenceUntrusted(
        'mcp_tool',
        capUntrusted(withoutInvisible(JSON.stringify(ctx.inputPayload ?? null)), 2000),
      );
      const fencedOutput = fenceUntrusted(
        'mcp_tool',
        capUntrusted(withoutInvisible(JSON.stringify(ctx.outputResult ?? null)), 4000),
      );
      const fencedError = fenceUntrusted(
        'mcp_tool',
        capUntrusted(withoutInvisible(String(ctx.errorMessage ?? 'none')), 1000),
      );

      const userPrompt = `Tool: ${ctx.toolName}
Success: ${ctx.success}
Input:
${fencedInput}
Output:
${fencedOutput}
Error:
${fencedError}`;

      const messages = [
        { role: 'system' as const, content: systemPrompt },
        { role: 'user' as const, content: userPrompt },
      ];

      const outcome = await runDeterministicFirstWithFallback<FeedbackAnalysis | null>({
        operationId: 'feedback_loop',
        enginesEvaluated: ['E09'],
        reasonCode: 'semantic_classification',
        inputPayload: messages,
        deterministicSolve: () => {
          if (ctx.success) {
            return {
              resolved: true,
              engine: 'E09',
              summary: `Tool ${ctx.toolName} succeeded; deterministic continuation requires zero LLM calls.`,
              value: {
                shouldContinue: true,
                shouldSkipNext: false,
                shouldReplan: false,
              },
            };
          }
          const det = analyzeDeterministicToolFailure(ctx.toolName, ctx.errorMessage);
          if (!det.resolved) {
            return {
              resolved: false,
              engine: det.engine,
              outcome: det.outcome,
              summary: det.summary,
            };
          }
          return {
            resolved: true,
            engine: det.engine,
            summary: det.summary,
            value: {
              shouldContinue: false,
              shouldSkipNext: det.value.recommendedAction === 'skip',
              shouldReplan: det.value.recommendedAction === 'replan',
              correction: {
                category: det.value.correctionCategory,
                reason: det.value.diagnosis,
                learnedPattern: det.value.learnedPattern,
              },
            },
          };
        },
        llmFallback: async (escalationEvidence) => {
          const response = await this.aiUsage.trackAndComplete(
            ctx.businessId,
            undefined,
            'feedback_loop',
            {
              messages,
              maxTokens: 800,
              temperature: 0.2,
              escalationEvidence,
            },
          );
          const content = response.content?.trim() ?? '';
          const jsonMatch = content.match(/\{[\s\S]*\}/);
          return jsonMatch ? (JSON.parse(jsonMatch[0]) as FeedbackAnalysis) : null;
        },
      });

      if (outcome.value) {
        return outcome.value;
      }
    } catch (err: any) {
      this.logger.warn(`AI feedback analysis failed: ${(err as Error).message}`);
    }

    // Fallback: simple heuristic
    return {
      shouldContinue: ctx.success,
      shouldSkipNext: false,
      shouldReplan: !ctx.success,
      correction: ctx.success ? undefined : {
        category: 'execution_failure',
        reason: ctx.errorMessage ?? 'Unknown error',
        learnedPattern: `Tool ${ctx.toolName} failed; review input payload before retry`,
      },
    };
  }

  private async inferRiskTier(toolName?: string): Promise<number> {
    if (!toolName) return 2;
    return this.governance.getToolTier(toolName);
  }
}
