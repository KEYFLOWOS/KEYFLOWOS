import { Injectable, Logger, Optional, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyAutonomySafetyService } from '../key-autonomy/key-autonomy-safety.service';
import { KeyActionProposalService } from '../key-autonomy/key-action-proposal.service';
import { KeyIdempotencyService, fingerprintToolRequest } from './key-idempotency.service';
import type { IdempotencyCheckResult } from './key-idempotency.service';
import { KeyCortexSagaService } from './key-cortex-saga.service';
import { KeyCortexCompensationService } from './key-cortex-compensation.service';
import { KeyCortexLearningService } from './key-cortex-learning.service';
import { KeyCortexAuditService } from './key-cortex-audit.service';
import { KeyCortexEventBusService } from './key-cortex-event-bus.service';
import { isToolAllowedInV1 } from '../ai/v1-tool-allowlist';
import { keyToolSightInvocationRefusal, type KeyToolSight } from '../ai/key-tool-sight';
import { GatewayToolDefinition } from './key-cortex.types';
import { KeyCortexToolContext, KeyCortexToolResult, KeyCortexToolDefinition, KeyCortexToolMetadata, OpenClaim, IdempotencyGateAnswer, KeyCortexToolScore, auditActor, enclosingToolCall, auditCommandId , auditErrorText, auditResultText} from './delegates/tool-registry-audit.helpers';
import { ToolRegistryOutcomesAuditDelegate, type ToolRegistryOutcomesAuditHost } from './delegates/tool-registry-outcomes-audit.delegate';

export type { KeyCortexToolContext, KeyCortexToolCompensation, KeyCortexToolResult, KeyCortexToolDefinition, KeyCortexToolMetadata, KeyCortexToolScore } from './delegates/tool-registry-audit.helpers';
export { auditResultText, auditErrorText } from './delegates/tool-registry-audit.helpers';

@Injectable()
export class KeyCortexToolRegistryService {
  private readonly logger = new Logger(KeyCortexToolRegistryService.name);
  private readonly tools = new Map<string, KeyCortexToolDefinition>();
  private readonly outcomes = new Map<
    string,
    { successes: number; failures: number; totalDurationMs: number; lastUsedAt: Date }
  >();
  /** CortexActionLog rows this process failed to write (V1-19c): see audit(). */
  private auditWriteFailures = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly safety: KeyAutonomySafetyService,
    private readonly idempotency: KeyIdempotencyService,
    @Inject(forwardRef(() => KeyCortexSagaService)) private readonly saga: KeyCortexSagaService,
    @Optional()
    private readonly learning?: KeyCortexLearningService,
    @Optional()
    private readonly auditService?: KeyCortexAuditService,
    @Optional()
    private readonly eventBus?: KeyCortexEventBusService,
    @Optional() @Inject(forwardRef(() => KeyActionProposalService)) private readonly proposals?: KeyActionProposalService,
    // APPENDED, never inserted. Every spec in this repo constructs services
    // positionally, so adding a parameter mid-list silently shifts every
    // argument after it — which is how peekBody stopped being called once
    // already, with no symptom other than a feature quietly not happening.
    @Optional() @Inject(forwardRef(() => KeyCortexCompensationService)) private readonly compensation?: KeyCortexCompensationService,
  ) {}

  private _outcomesAuditDelegate?: ToolRegistryOutcomesAuditDelegate;
  private get outcomesAuditDelegate(): ToolRegistryOutcomesAuditDelegate {
    return (this._outcomesAuditDelegate ??= new ToolRegistryOutcomesAuditDelegate(this as unknown as ToolRegistryOutcomesAuditHost));
  }

  // ========================================================================
  // Registration
  // ========================================================================

  register(tool: KeyCortexToolDefinition): void {
    if (!tool.name || !tool.module) {
      throw new Error(`Tool must have a name and module: ${JSON.stringify(tool)}`);
    }

    const existing = this.tools.get(tool.name);
    if (existing) {
      this.logger.warn(`Tool "${tool.name}" is being overwritten in the canonical registry`);

      // A name collision between tools of DIFFERENT risk is a safety bug, not a
      // duplicate. `cortex.query_database` was registered twice — tier 4 with
      // approval required ("run a raw database query") and tier 2 without
      // ("read-only, allow-listed, business-scoped, capped at 100 rows") — and
      // because this method overwrites, which handler ran AND which safety
      // class applied depended on module initialisation order. Nothing in the
      // system made that order deterministic.
      //
      // Both are legitimate tools; they were never the same tool. They are
      // named apart now. This keeps the failure from recurring silently: on a
      // tier disagreement the registry keeps the HIGHER tier, so an accidental
      // collision can only ever make KEY more cautious, never less.
      if (existing.riskTier !== tool.riskTier) {
        const safest = Math.max(existing.riskTier, tool.riskTier) as KeyCortexToolDefinition['riskTier'];
        this.logger.error(
          `Tool "${tool.name}" registered at conflicting risk tiers ` +
            `(${existing.riskTier} by ${existing.module}, ${tool.riskTier} by ${tool.module}). ` +
            `Keeping tier ${safest}. These are almost certainly two different tools sharing a name.`,
        );
        this.tools.set(tool.name, {
          ...tool,
          riskTier: safest,
          requiresApproval: existing.requiresApproval || tool.requiresApproval,
        });
        return;
      }
    }

    this.tools.set(tool.name, tool);
  }

  registerMany(tools: KeyCortexToolDefinition[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  unregister(name: string): boolean {
    return this.tools.delete(name);
  }

  // ========================================================================
  // Lookup
  // ========================================================================

  getTool(name: string): KeyCortexToolDefinition | undefined {
    return this.tools.get(name);
  }

  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  listTools(filter?: { module?: string; tags?: string[] }): KeyCortexToolMetadata[] {
    let tools = Array.from(this.tools.values());
    if (filter?.module) {
      tools = tools.filter((t) => t.module === filter.module);
    }
    if (filter?.tags && filter.tags.length > 0) {
      tools = tools.filter((t) => filter.tags!.some((tag) => t.tags?.includes(tag)));
    }
    return tools.map((t) => this.toMetadata(t));
  }

  listModules(): string[] {
    return Array.from(new Set(Array.from(this.tools.values()).map((t) => t.module)));
  }

  // ========================================================================
  // Execution
  // ========================================================================

  /**
   * How this step would be undone, recorded BEFORE it runs.
   *
   * Two sources, in priority order. A tool that declares its own compensation
   * wins — nothing does today, but the field is part of the definition and a
   * hand-written one should beat a table lookup. Otherwise ask
   * KeyCortexCompensationService what reverses this tool.
   *
   * That second source is the one that was missing, and its absence was total:
   * `tool.compensation` is set by no tool anywhere, and the only code that ever
   * built a compensation from the table lives in KeyCortexSagaExecutorService,
   * which has no callers. So every saga step in production stored
   * `compensationAction: null`, every rollback found nothing to run, and the
   * saga was recorded `compensation_unavailable`. Every limb that moves money,
   * mail or bookings had no undo, and this is the line where that was decided.
   *
   * Recorded before execution rather than after, deliberately: a step that
   * crashes mid-write is exactly the one that needs undoing, and a compensation
   * written on the success path would not exist for it.
   *
   * Returning undefined is a real answer — this tool has no known reversal —
   * and the saga service records that distinctly instead of claiming a rollback.
   */
  private compensationFor(
    name: string,
    ctx: KeyCortexToolContext,
    input: Record<string, unknown>,
  ): { stepName: string; action: string; payload: Record<string, unknown> } | undefined {
    const tool = this.tools.get(name);

    if (tool?.compensation) {
      return {
        stepName: name,
        action: tool.compensation.action,
        payload: tool.compensation.payload,
      };
    }

    const action = this.compensation?.getCompensatingAction(name);
    if (!action) return undefined;

    // businessId LAST so it wins: a tool argument of the same name must not be
    // able to point the rollback at another tenant.
    return { stepName: name, action, payload: { ...input, businessId: ctx.businessId } };
  }

  async execute(
    name: string,
    ctx: KeyCortexToolContext,
    input: Record<string, unknown> = {},
  ): Promise<KeyCortexToolResult> {
    // KEY-TOOL-DOMAIN-HIDE: the v1 removals and this business's tool sight for the FLOW tools this registry mirrors
    // (a dotted organ tool has no module yet: KEY-CORTEX-TOOL-SIGHT classifies those).
    const v1Refusal = await keyToolSightInvocationRefusal(this.prisma, ctx.businessId, name, input);
    if (v1Refusal) {
      return { success: false, error: v1Refusal };
    }

    const tool = this.tools.get(name);
    if (!tool) {
      return { success: false, error: `Tool "${name}" not found in canonical registry` };
    }

    // Phase 0: global autonomy kill switch, safety limits, and tier enforcement
    // are the first gate, ahead of the idempotency gate too: a stored outcome
    // is not handed out past a gate that refuses the call now (V1-19b review,
    // SEC-V19b-4: a replay used to answer while the kill switch was on). A
    // call it refuses has claimed nothing, so there is nothing to give up.
    const safetyCheck = await this.safety.check({
      businessId: ctx.businessId,
      toolName: name,
      riskTier: tool.riskTier,
      mode: ctx.autonomyLevel && ctx.autonomyLevel >= 2 ? 'auto' : 'manual',
      estimatedCostTtd: 0,
    });
    if (!safetyCheck.allowed) {
      this.logger.warn(`[execute][${ctx.businessId}] Safety gate blocked ${name}: ${safetyCheck.reason}`);
      const blocked: KeyCortexToolResult = {
        success: false,
        error: safetyCheck.reason ?? 'Blocked by autonomy safety gate',
        requiresApproval: safetyCheck.requiresApproval,
      };
      await this.emitBusinessEvent(ctx, name, input, blocked, 0).catch((err) => {
        this.logger.warn(`Tool business-event emit failed: ${(err as Error).message}`);
      });
      return blocked;
    }

    // Phase 0: idempotency gate. check() is a claim (V1-19): only the caller
    // answered 'new' runs the tool, and it alone settles the key, by the
    // claimId and request hash it claimed under. A settled key replays its
    // outcome; a key another caller holds ('pending') or claimed for another
    // request ('conflict') is refused without running anything (V1-19b,
    // SEC-V19-2 / CR-V19-1: both used to fall through and run the tool). The
    // request is the tool, its input and the acting user, so another member
    // presenting the key is a 'conflict', never handed this member's outcome;
    // and every answer given here without running the tool is audited, as
    // the safety gate's refusal is (V1-19b review, SEC-V19b-4).
    let claim: OpenClaim | undefined;
    if (ctx.idempotencyKey) {
      let requestHash: string;
      try {
        requestHash = fingerprintToolRequest(name, input, ctx.userId);
      } catch (err) {
        // No fingerprint, nothing to tell this request from another: claiming
        // the key for it would make it every such request's key (SEC-V19-3).
        const refused: KeyCortexToolResult = { success: false, notExecuted: true, error: (err as Error).message };
        // The input has no JSON form, so the audit record carries none.
        await this.auditGateAnswer(ctx, name, {}, refused, 'unfingerprintable');
        return refused;
      }
      const answer = await this.idempotency.check({
        businessId: ctx.businessId,
        idempotencyKey: ctx.idempotencyKey,
        requestHash,
        // What a D-103 takeover of a stranded claim is recorded for on the KEY
        // execution log: this call's actor, tool, session, command and
        // correlation, as its own run row names them (W10-CLAIM-LEASE review,
        // SEC-W10CL-1). Attribution only; the claim is the key and the hash.
        audit: {
          actorId: auditActor(ctx),
          toolName: name,
          sessionId: ctx.sessionId,
          commandId: ctx.commandId,
          correlationId: ctx.correlationId,
        },
      });
      if (answer.status === 'completed' || answer.status === 'failed') {
        const replay = this.replayOf(answer);
        await this.auditGateAnswer(ctx, name, input, replay, 'replayed');
        return replay;
      }
      if (answer.status !== 'new') {
        const refused: KeyCortexToolResult = {
          success: false,
          notExecuted: true,
          error: answer.error ?? `Idempotency key ${ctx.idempotencyKey} is ${answer.status}`,
        };
        await this.auditGateAnswer(ctx, name, input, refused, answer.status);
        return refused;
      }
      claim = { businessId: ctx.businessId, idempotencyKey: ctx.idempotencyKey, requestHash, claimId: answer.claimId };
    }

    // Every path from here that returns without running the tool gives the
    // claim up, so a retry of the key reaches the tool again (V1-19b,
    // CR-V19-2). The one exception files an approval proposal: see below.
    const notRun = async (result: KeyCortexToolResult): Promise<KeyCortexToolResult> => {
      await this.releaseClaim(claim);
      return result;
    };

    const validation = this.validateInput(tool, input);
    if (!validation.valid) {
      return notRun({ success: false, error: validation.error });
    }

    // An approved action skips the autonomy threshold — a human already
    // granted the authority checkRisk exists to withhold. Skipping the whole
    // branch also breaks the loop: re-entering it would file a second proposal
    // for an action that was already approved.
    const riskCheck = ctx.preApproved
      ? { allowed: true as const, reason: undefined }
      : this.checkRisk(tool, ctx.autonomyLevel ?? 0);
    if (!riskCheck.allowed) {
      // A refusal used to end here. The tier-3 message even said the tool
      // "requires explicit user approval" — and then there was no way to ask
      // for any. KEY could decline, never request. That is a brain with an
      // inhibitory gate and no voluntary pathway around it.
      //
      // Tier 4 stays a hard refusal: critical actions are not delegated to a
      // request. Everything else becomes a proposal a human can approve, and
      // approving it now genuinely executes — KeyCortexActionExecutorPlugin
      // dispatches to the right registry with the right payload key, which it
      // did not do until recently.
      if (tool.riskTier < 4) {
        const proposalId = await this.proposeForApproval(tool, ctx, input, riskCheck.reason);
        if (proposalId) {
          const proposed: KeyCortexToolResult = {
            success: false,
            requiresApproval: true,
            error: `${riskCheck.reason} — sent for approval`,
            data: { proposalId } as KeyCortexToolResult['data'],
          };
          // The one no-run path that keeps its key: the key settles with this
          // proposal, so a retry of the request is answered with the same
          // proposal instead of filing another (V1-19b review, SEC-V19b-2: a
          // released key filed one proposal per retry, and approving each ran
          // the tool each time). The approved run is the proposal's own, by
          // its id (KeyCortexActionExecutorPlugin calls execute() preApproved
          // and without a key); a call that presents this key again, approved
          // or not, is a retry of this request and gets this answer.
          if (claim) {
            // The proposal is filed either way. See settleWithProposal(): a
            // settle that fails is tried again, and a key that still cannot be
            // settled stays claimed only until the claim lease runs out (D-103).
            await this.settleWithProposal(claim, proposed, proposalId);
          }
          return proposed;
        }
      }
      return notRun({ success: false, error: riskCheck.reason, requiresApproval: tool.riskTier < 4 });
    }

    const startMs = Date.now();
    let sagaStepIndex: number | undefined;
    let handlerEntered = false;
    try {
      if (ctx.sagaId) {
        sagaStepIndex = Date.now();
        await this.saga.addStep(
          ctx.sagaId,
          sagaStepIndex,
          name,
          input,
          this.compensationFor(name, ctx, input),
        );
      }

      // From here the tool has been attempted. Before it (the saga step
      // above), a throw means the tool never ran (V1-19b review, SEC-V19b-3 /
      // CR-V19b-2): the catch below gives the claim up then, not settle it.
      handlerEntered = true;
      // W10-CORTEX-CHAT-SCOPE (CR-W9KCA-3): a registry call the handler makes is audited as this
      // call's (enclosingToolCall: its row only).
      const result = await enclosingToolCall.run(
        {
          businessId: ctx.businessId,
          actor: auditActor(ctx),
          commandId: auditCommandId(ctx),
          correlationId: ctx.correlationId ?? null,
        },
        () => tool.handler(ctx, validation.parsed),
      );
      const durationMs = Date.now() - startMs;

      // KF-EXEC-ACTION-001. A handler can now answer "not executed": the KEY
      // action boundary sits behind the bridged handler of a capability it has
      // adopted, and refuses or files a proposal there. That is this registry's
      // own pre-handler answer (the checkRisk branch above) arriving from one
      // layer down, and it is treated the same way. Scoring it as a failure
      // would be worse than wrong: ToolOutcomeScore is what
      // AutonomyOrchestratorService reads before a proposal executes, so five
      // refusals would block the tool the approvals are waiting to run.
      if (result.notExecuted && !result.success) {
        if (ctx.sagaId && sagaStepIndex !== undefined) {
          await this.saga.failStep(ctx.sagaId, sagaStepIndex, result.error ?? 'not executed').catch((err) => {
            this.logger.warn(`Saga step failure logging failed: ${(err as Error).message}`);
          });
        }
        return notRun(result);
      }

      this.recordToolOutcome(name, result.success, durationMs, ctx.businessId);
      await this.recordLearningOutcome(ctx, name, result.success, result.error, durationMs).catch((err) => {
        this.logger.warn(`Learning outcome recording failed: ${(err as Error).message}`);
      });

      if (ctx.sagaId && sagaStepIndex !== undefined) {
        await this.saga.completeStep(ctx.sagaId, sagaStepIndex, result as any).catch((err) => {
          this.logger.warn(`Saga step completion failed: ${(err as Error).message}`);
        });
      }

      // Record successful autonomous execution against daily limits.
      if (safetyCheck.allowed) {
        await this.safety
          .recordExecution({
            businessId: ctx.businessId,
            toolName: name,
            riskTier: tool.riskTier,
            mode: ctx.autonomyLevel && ctx.autonomyLevel >= 2 ? 'auto' : 'manual',
            actualCostTtd: result.costTtd,
          })
          .catch((err) => {
            this.logger.warn(`Safety record failed: ${(err as Error).message}`);
          });
      }

      // The key settles with the outcome as it is: a handler that answered
      // { success: false } without throwing failed, and its key is 'failed',
      // not 'completed' (V1-19b review, SEC-V19b-1 / CR-V19b-1: it was stored
      // 'completed' and replayed as a success). The whole answer is stored
      // either way, so a replay answers exactly as this call does.
      if (claim) {
        if (result.success) {
          await this.idempotency.complete(claim, result);
        } else {
          await this.idempotency.fail(claim, result.error ?? `Tool "${name}" failed`, result);
        }
      }

      await this.audit(ctx, name, input, result, startMs, durationMs).catch((err) => {
        this.logger.warn(`Tool audit failed: ${(err as Error).message}`);
      });
      await this.emitBusinessEvent(ctx, name, input, result, durationMs).catch((err) => {
        this.logger.warn(`Tool business-event emit failed: ${(err as Error).message}`);
      });
      return result;
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      const durationMs = Date.now() - startMs;
      const result: KeyCortexToolResult = { success: false, error: err.message };

      this.recordToolOutcome(name, false, durationMs, ctx.businessId);
      await this.recordLearningOutcome(ctx, name, false, err.message, durationMs).catch((learnErr) => {
        this.logger.warn(`Learning outcome recording failed: ${(learnErr as Error).message}`);
      });

      if (ctx.sagaId && sagaStepIndex !== undefined) {
        await this.saga.failStep(ctx.sagaId, sagaStepIndex, err.message).catch((sagaErr) => {
          this.logger.warn(`Saga step failure logging failed: ${(sagaErr as Error).message}`);
        });
        if (tool.compensation) {
          await this.saga.compensate(ctx.sagaId).catch((compErr) => {
            this.logger.warn(`Saga compensation failed: ${(compErr as Error).message}`);
          });
        }
      }

      if (claim) {
        if (handlerEntered) {
          await this.idempotency.fail(claim, err.message);
        } else {
          // The saga step could not be recorded and the tool never ran: no
          // outcome to keep, so a retry of the key reaches the tool again.
          await this.releaseClaim(claim);
        }
      }

      await this.audit(ctx, name, input, result, startMs, durationMs).catch((auditErr) => {
        this.logger.warn(`Tool audit failed: ${(auditErr as Error).message}`);
      });
      await this.emitBusinessEvent(ctx, name, input, result, durationMs).catch((err) => {
        this.logger.warn(`Tool business-event emit failed: ${(err as Error).message}`);
      });
      return result;
    }
  }

  // ========================================================================
  // AI Gateway Tool Definitions
  // ========================================================================

  /**
   * The KEY cortex menu. With a business's tool sight (KEY-TOOL-DOMAIN-HIDE), the FLOW tools it does not offer are
   * left out; without one, only the unconditional v1 removals are (callers that build a menu for a business pass it).
   */
  buildGatewayDefinitions(filter?: { module?: string; tags?: string[] }, sight?: KeyToolSight | null): GatewayToolDefinition[] {
    const tools = this.listTools(filter).filter((t) => (sight ? sight.offered(t.name) : isToolAllowedInV1(t.name)));
    return tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }
  recordToolOutcome(toolName: string, success: boolean, durationMs: number, businessId?: string): void {
    this.outcomesAuditDelegate.recordToolOutcome(toolName, success, durationMs, businessId);
  }
  async getToolScoreForBusiness(businessId: string, toolName: string): Promise<KeyCortexToolScore> {
    return this.outcomesAuditDelegate.getToolScoreForBusiness(businessId, toolName);
  }
  private async persistToolOutcomeScore(businessId: string, toolName: string, success: boolean, durationMs: number): Promise<void> {
    return this.outcomesAuditDelegate.persistToolOutcomeScore(businessId, toolName, success, durationMs);
  }
  getToolScore(toolName: string): KeyCortexToolScore {
    return this.outcomesAuditDelegate.getToolScore(toolName);
  }
  getAllToolScores(): Record<string, KeyCortexToolScore> {
    return this.outcomesAuditDelegate.getAllToolScores();
  }
  private async recordLearningOutcome(ctx: KeyCortexToolContext, toolName: string, success: boolean, error: string | undefined, durationMs: number): Promise<void> {
    return this.outcomesAuditDelegate.recordLearningOutcome(ctx, toolName, success, error, durationMs);
  }
  private async proposeForApproval(tool: KeyCortexToolDefinition, ctx: KeyCortexToolContext, input: Record<string, unknown>, reason?: string): Promise<string | null> {
    return this.outcomesAuditDelegate.proposeForApproval(tool, ctx, input, reason);
  }
  checkRisk(tool: KeyCortexToolDefinition, autonomyLevel: number): { allowed: boolean; reason?: string } {
    return this.outcomesAuditDelegate.checkRisk(tool, autonomyLevel);
  }
  getStats(): { total: number; byModule: Record<string, number>; byRiskTier: Record<string, number> } {
    return this.outcomesAuditDelegate.getStats();
  }
  private toMetadata(tool: KeyCortexToolDefinition): KeyCortexToolMetadata {
    return this.outcomesAuditDelegate.toMetadata(tool);
  }
  private async settleWithProposal(claim: OpenClaim, proposed: KeyCortexToolResult, proposalId: string): Promise<void> {
    return this.outcomesAuditDelegate.settleWithProposal(claim, proposed, proposalId);
  }
  private async releaseClaim(claim: OpenClaim | undefined): Promise<void> {
    return this.outcomesAuditDelegate.releaseClaim(claim);
  }
  private replayOf(answer: IdempotencyCheckResult): KeyCortexToolResult {
    return this.outcomesAuditDelegate.replayOf(answer);
  }
  private async auditGateAnswer(ctx: KeyCortexToolContext, name: string, input: Record<string, unknown>, result: KeyCortexToolResult, answer: IdempotencyGateAnswer): Promise<void> {
    return this.outcomesAuditDelegate.auditGateAnswer(ctx, name, input, result, answer);
  }
  private validateInput(tool: KeyCortexToolDefinition, input: Record<string, unknown>): { valid: true; parsed: Record<string, unknown> } | { valid: false; error: string } {
    return this.outcomesAuditDelegate.validateInput(tool, input);
  }
  private async audit(ctx: KeyCortexToolContext, toolName: string, input: Record<string, unknown>, result: KeyCortexToolResult, startMs: number, durationMs: number): Promise<void> {
    try {
      const error = auditErrorText(result.error, input);
      await this.prisma.client.cortexActionLog.create({
        data: {
          businessId: ctx.businessId,
          userId: auditActor(ctx),
          sessionId: ctx.sessionId ?? ctx.correlationId ?? 'unknown',
          commandId: auditCommandId(ctx),
          correlationId: ctx.correlationId ?? null,
          proposalId: ctx.proposalId ?? null,
          actionType: toolName,
          status: result.success ? 'success' : 'error',
          description: result.success
            ? `Executed tool ${toolName}`
            : `Tool ${toolName} failed: ${error ?? 'unknown error'}`,
          result: auditResultText(result.data, input),
          error,
          requiresApproval: this.tools.get(toolName)?.requiresApproval ?? false,
          startedAt: new Date(startMs),
          completedAt: new Date(startMs + durationMs),
          durationMs,
          createdAt: new Date(),
        },
      });
    } catch (err: unknown) {
      this.auditWriteFailures += 1;
      this.logger.error(
        `[audit][${ctx.businessId}] CortexActionLog row for ${toolName} not written ` +
          `(${this.auditWriteFailures} audit write failure(s) in this process): ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** How many CortexActionLog rows this process failed to write (V1-19c). */
  getAuditWriteFailureCount(): number {
    return this.auditWriteFailures;
  }
  private async emitBusinessEvent(ctx: KeyCortexToolContext, toolName: string, input: Record<string, unknown>, result: KeyCortexToolResult, durationMs: number, gateAnswer?: IdempotencyGateAnswer): Promise<void> {
    return this.outcomesAuditDelegate.emitBusinessEvent(ctx, toolName, input, result, durationMs, gateAnswer);
  }
}
