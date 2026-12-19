import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { KeyAutonomySafetyService } from '../../key-autonomy/key-autonomy-safety.service';
import { KeyActionProposalService } from '../../key-autonomy/key-action-proposal.service';
import { toolSchemaCarriesMoney } from '../../key-autonomy/proposal-money-tag';
import { KeyIdempotencyService } from '../key-idempotency.service';
import type { IdempotencyCheckResult } from '../key-idempotency.service';
import { KeyCortexLearningService } from '../key-cortex-learning.service';
import { KeyCortexAuditService } from '../key-cortex-audit.service';
import { KeyCortexEventBusService } from '../key-cortex-event-bus.service';
import { KeyCortexToolContext, KeyCortexToolResult, KeyCortexToolDefinition, KeyCortexToolMetadata, OpenClaim, IdempotencyGateAnswer, KeyCortexToolScore, auditResultText, auditErrorText, PROPOSAL_SETTLE_ATTEMPTS, PROPOSAL_SETTLE_BACKOFF_MS, auditActor, auditCommandId } from './tool-registry-audit.helpers';

export interface ToolRegistryOutcomesAuditHost {
  logger: Logger;
  tools: Map<string, KeyCortexToolDefinition>;
  outcomes: Map<string, { successes: number; failures: number; totalDurationMs: number; lastUsedAt: Date }>;
  auditWriteFailures: number;
  prisma: PrismaService;
  safety?: KeyAutonomySafetyService;
  proposals?: KeyActionProposalService;
  idempotency: KeyIdempotencyService;
  learning?: KeyCortexLearningService;
  auditService?: KeyCortexAuditService;
  eventBus?: KeyCortexEventBusService;
  recordToolOutcome(name: string, success: boolean, durationMs: number, businessId?: string): void;
  persistToolOutcomeScore(businessId: string, name: string, success: boolean, durationMs: number): Promise<void>;
  getToolScore(name: string): KeyCortexToolScore;
  audit(tool: KeyCortexToolDefinition, context: KeyCortexToolContext, input: Record<string, unknown>, outcome: 'success' | 'error' | 'blocked' | 'pending_approval', durationMs: number, error?: string, resultData?: unknown): Promise<void>;
  emitBusinessEvent(ctx: KeyCortexToolContext, toolName: string, input: Record<string, unknown>, result: KeyCortexToolResult, durationMs: number, gateAnswer?: string): Promise<void>;
}

export class ToolRegistryOutcomesAuditDelegate {
  constructor(private readonly host: ToolRegistryOutcomesAuditHost) {}


  // ========================================================================
  // Tool success scoring (Phase D.3)
  // ========================================================================

  recordToolOutcome(toolName: string, success: boolean, durationMs: number, businessId?: string): void {
    const existing = this.host.outcomes.get(toolName) ?? {
      successes: 0,
      failures: 0,
      totalDurationMs: 0,
      lastUsedAt: new Date(),
    };

    if (success) {
      existing.successes++;
    } else {
      existing.failures++;
    }
    existing.totalDurationMs += durationMs;
    existing.lastUsedAt = new Date();

    this.host.outcomes.set(toolName, existing);

    if (businessId) {
      this.host.persistToolOutcomeScore(businessId, toolName, success, durationMs).catch((err) => {
        this.host.logger.warn(`[recordToolOutcome] Persist failed: ${(err as Error).message}`);
      });
    }
  }



  async getToolScoreForBusiness(
    businessId: string,
    toolName: string,
  ): Promise<KeyCortexToolScore> {
    const row = await this.host.prisma.client.toolOutcomeScore.findUnique({
      where: { businessId_toolName: { businessId, toolName } },
    });
    if (!row) {
      return { successRate: 0, avgDurationMs: 0, totalUses: 0 };
    }
    const totalUses = row.successCount + row.failureCount;
    return {
      successRate: totalUses > 0 ? row.successCount / totalUses : 0,
      avgDurationMs: row.avgExecutionMs ?? 0,
      totalUses,
    };
  }



  async persistToolOutcomeScore(
    businessId: string,
    toolName: string,
    success: boolean,
    durationMs: number,
  ): Promise<void> {
    const existing = await this.host.prisma.client.toolOutcomeScore.findUnique({
      where: { businessId_toolName: { businessId, toolName } },
    });

    const successCount = (existing?.successCount ?? 0) + (success ? 1 : 0);
    const failureCount = (existing?.failureCount ?? 0) + (success ? 0 : 1);
    const totalUses = successCount + failureCount;
    const avgExecutionMs =
      existing?.avgExecutionMs != null
        ? Math.round((existing.avgExecutionMs * (totalUses - 1) + durationMs) / totalUses)
        : durationMs;

    await this.host.prisma.client.toolOutcomeScore.upsert({
      where: { businessId_toolName: { businessId, toolName } },
      create: {
        businessId,
        toolName,
        successCount,
        failureCount,
        avgExecutionMs,
      },
      update: {
        successCount,
        failureCount,
        avgExecutionMs,
      },
    });
  }



  getToolScore(toolName: string): KeyCortexToolScore {
    const stats = this.host.outcomes.get(toolName);
    if (!stats) {
      return { successRate: 0, avgDurationMs: 0, totalUses: 0 };
    }

    const totalUses = stats.successes + stats.failures;
    return {
      successRate: totalUses > 0 ? stats.successes / totalUses : 0,
      avgDurationMs: totalUses > 0 ? Math.round(stats.totalDurationMs / totalUses) : 0,
      totalUses,
    };
  }



  getAllToolScores(): Record<string, KeyCortexToolScore> {
    const scores: Record<string, KeyCortexToolScore> = {};
    for (const toolName of this.host.tools.keys()) {
      scores[toolName] = this.host.getToolScore(toolName);
    }
    for (const toolName of this.host.outcomes.keys()) {
      if (!scores[toolName]) {
        scores[toolName] = this.host.getToolScore(toolName);
      }
    }
    return scores;
  }



  async recordLearningOutcome(
    ctx: KeyCortexToolContext,
    toolName: string,
    success: boolean,
    error: string | undefined,
    durationMs: number,
  ): Promise<void> {
    if (!this.host.learning) return;

    await this.host.learning.recordOutcome({
      businessId: ctx.businessId,
      sessionId: ctx.sessionId ?? ctx.correlationId ?? `tool_${toolName}_${Date.now()}`,
      toolName,
      success,
      error,
      durationMs,
      metadata: {
        commandId: ctx.commandId,
        autonomyLevel: ctx.autonomyLevel,
        sagaId: ctx.sagaId,
      },
    });
  }



  // ========================================================================
  // Risk / Approval helpers
  // ========================================================================

  /**
   * Turn a refusal into a request.
   *
   * The payload shape is the contract KeyCortexActionExecutorPlugin reads back
   * on approval: `toolName` plus `inputPayload`. Getting either wrong means the
   * proposal is approved and then fails silently, which is exactly what used to
   * happen — the plugin read `payload.parameters` while the planner wrote
   * `payload.inputPayload`, so every approved action executed with `{}`.
   *
   * Never throws. A proposal that cannot be filed must degrade to the original
   * refusal, not turn a blocked action into an error the caller cannot read.
   */
  async proposeForApproval(
    tool: KeyCortexToolDefinition,
    ctx: KeyCortexToolContext,
    input: Record<string, unknown>,
    reason?: string,
  ): Promise<string | null> {
    if (!this.host.proposals) return null;

    try {
      const schemaCarriesMoney = toolSchemaCarriesMoney(tool.parameters as Record<string, unknown> | undefined);
      const proposal = await this.host.proposals.create(
        ctx.businessId,
        {
          sourceType: 'KEY_CORTEX',
          sourceId: ctx.correlationId ?? ctx.sessionId,
          title: `${tool.name}`,
          summary: tool.description,
          rationale: reason,
          actionType: 'EXECUTE_TOOL',
          toolName: tool.name,
          module: tool.module,
          ...(schemaCarriesMoney ? { carriesMoney: true } : {}),
          payload: {
            toolName: tool.name,
            inputPayload: input,
          },
        },
        ctx.userId,
      );

      this.host.logger.log(
        `[execute][${ctx.businessId}] ${tool.name} exceeded autonomy — proposal ${proposal.id} filed for approval`,
      );
      return proposal.id;
    } catch (err: unknown) {
      this.host.logger.warn(
        `[execute][${ctx.businessId}] could not file approval for ${tool.name}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }



  checkRisk(
    tool: KeyCortexToolDefinition,
    autonomyLevel: number,
  ): { allowed: boolean; reason?: string } {
    if (tool.riskTier === 4) {
      return { allowed: false, reason: `CRITICAL risk tool "${tool.name}" is blocked from AI execution` };
    }
    if (tool.riskTier === 3) {
      return { allowed: false, reason: `HIGH risk tool "${tool.name}" requires explicit user approval` };
    }
    if (tool.riskTier === 2 && autonomyLevel < 4) {
      return { allowed: false, reason: `MEDIUM risk tool "${tool.name}" requires TRUSTED_AUTOPILOT autonomy` };
    }
    if (tool.riskTier === 1 && autonomyLevel < 2) {
      return { allowed: false, reason: `LOW risk tool "${tool.name}" requires INTERNAL_EXEC autonomy or higher` };
    }
    return { allowed: true };
  }



  // ========================================================================
  // Statistics
  // ========================================================================

  getStats(): { total: number; byModule: Record<string, number>; byRiskTier: Record<string, number> } {
    const byModule: Record<string, number> = {};
    const byRiskTier: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0 };
    for (const tool of this.host.tools.values()) {
      byModule[tool.module] = (byModule[tool.module] ?? 0) + 1;
      byRiskTier[tool.riskTier] = (byRiskTier[tool.riskTier] ?? 0) + 1;
    }
    return { total: this.host.tools.size, byModule, byRiskTier };
  }



  // ========================================================================
  // Private helpers
  // ========================================================================

  toMetadata(tool: KeyCortexToolDefinition): KeyCortexToolMetadata {
    return {
      name: tool.name,
      module: tool.module,
      description: tool.description,
      parameters: tool.parameters,
      riskTier: tool.riskTier,
      requiresApproval: tool.requiresApproval,
      tags: tool.tags,
    };
  }



  /**
   * Settle the claim of a call that filed an approval proposal with that
   * proposal (V1-19b review, SEC-V19b-2), so a retry of the request is
   * answered with it instead of filing another. Never throws: the proposal is
   * filed, and the caller's answer stands.
   *
   * A settle that throws is tried again, up to PROPOSAL_SETTLE_ATTEMPTS times
   * (W10-CLAIM-LEASE review, CR-CL-1). It is safe to repeat: it writes only the
   * claim this call still holds, so an attempt that did land answers false the
   * next time and nothing is written twice. A key that still cannot be settled
   * stays claimed, and a retry is refused while the claim is younger than the
   * claim lease. Past the lease, owner ruling D-103 lets the next retry take
   * the claim over (an unsettled claim cannot be told from one whose holder
   * crashed), and that retry files another proposal: accepted under D-103, as
   * it is for a tool that ran and whose outcome could not be stored. The
   * takeover is on the KEY execution log, naming the tool and the member, and
   * this logs an error naming the proposal, so the two proposals can be found.
   */
  async settleWithProposal(claim: OpenClaim, proposed: KeyCortexToolResult, proposalId: string): Promise<void> {
    for (let attempt = 1; attempt <= PROPOSAL_SETTLE_ATTEMPTS; attempt += 1) {
      try {
        // false: the claim is no longer this call's to settle; nothing to retry.
        await this.host.idempotency.fail(claim, proposed.error as string, proposed);
        return;
      } catch (err) {
        const message = `[execute][${claim.businessId}] could not settle idempotency key ${claim.idempotencyKey} with proposal ${proposalId} (attempt ${attempt} of ${PROPOSAL_SETTLE_ATTEMPTS}): ${(err as Error).message}`;
        if (attempt < PROPOSAL_SETTLE_ATTEMPTS) {
          this.host.logger.warn(message);
          await new Promise((resolve) => setTimeout(resolve, PROPOSAL_SETTLE_BACKOFF_MS * attempt));
        } else {
          this.host.logger.error(
            `${message}. The key stays claimed; after the claim lease a retry of this request can take it over and file another proposal (D-103).`,
          );
        }
      }
    }
  }



  /**
   * Give an open idempotency claim up without an outcome: the call returns
   * without running the tool (V1-19b, CR-V19-2). Only a claim check() answered
   * 'new' with a claimId can be released. A failed release is logged, not
   * thrown: the caller's own answer stands, and the claim stays open (refusing
   * retries of the key) rather than freed by a guess.
   */
  async releaseClaim(claim: OpenClaim | undefined): Promise<void> {
    if (!claim?.claimId) return;
    try {
      await this.host.idempotency.release({ ...claim, claimId: claim.claimId });
    } catch (err) {
      this.host.logger.warn(
        `[execute][${claim.businessId}] could not release idempotency claim ${claim.idempotencyKey}: ${(err as Error).message}`,
      );
    }
  }



  /**
   * A settled key's answer, as the call that settled it answered (V1-19b
   * review, SEC-V19b-1 / CR-V19b-1). The registry stores the whole tool
   * result, so that is what is replayed: never wrapped as the `data` of a new
   * success, and a stored { success: false } replays as a failure whatever
   * status it was stored under. A stored response that is not a tool result
   * (another writer's) answers as before: completed is its data, failed is its
   * error.
   */
  replayOf(answer: IdempotencyCheckResult): KeyCortexToolResult {
    const stored = answer.response;
    if (stored && typeof stored === 'object' && !Array.isArray(stored) && typeof (stored as KeyCortexToolResult).success === 'boolean') {
      return stored as KeyCortexToolResult;
    }
    return answer.status === 'completed'
      ? { success: true, data: stored }
      : { success: false, error: answer.error ?? 'Duplicate request failed previously' };
  }



  /**
   * Audit an answer the idempotency gate gave without running the tool: a
   * replay of a settled key, or a refusal (the key is held, or was claimed for
   * another request, or the request has no fingerprint). Recorded on the
   * business-event ledger as the safety gate's refusal is, naming the actor
   * and the key (V1-19b review, SEC-V19b-4: these answers left no record, and
   * a key reused for another request only a log line). Never throws.
   */
  async auditGateAnswer(
    ctx: KeyCortexToolContext,
    name: string,
    input: Record<string, unknown>,
    result: KeyCortexToolResult,
    answer: IdempotencyGateAnswer,
  ): Promise<void> {
    await this.host.emitBusinessEvent(ctx, name, input, result, 0, answer).catch((err) => {
      this.host.logger.warn(`Tool business-event emit failed: ${(err as Error).message}`);
    });
  }



  validateInput(
    tool: KeyCortexToolDefinition,
    input: Record<string, unknown>,
  ): { valid: true; parsed: Record<string, unknown> } | { valid: false; error: string } {
    const required = tool.parameters.required ?? [];
    const missing = required.filter((key) => input[key] === undefined);
    if (missing.length > 0) {
      return { valid: false, error: `Missing required parameters: ${missing.join(', ')}` };
    }
    return { valid: true, parsed: input };
  }



  /**
   * The CortexActionLog row of one tool execution (V1-19c). Written through
   * the typed client, so a field the model lacks is a compile error: the
   * untyped write named `metadata`, which CortexActionLog has no column for,
   * so Prisma refused every row and no execution was ever audited.
   *
   * Only the model's columns are written. Dropped, because no column holds
   * them: the tool input (it can carry personal data and is never stored
   * here) and the autonomy level. Since an answer or an error can quote the
   * input, both are stored with the input's values taken out, and bounded
   * (auditResultText, auditErrorText: V1-19c review, SEC-V19c-1). The actor
   * is the caller's, else the request member's (auditActor, SEC-V19c-2).
   *
   * Never throws: a row that cannot be written costs the record, not the
   * tool's answer. It is logged at error with the business id and counted.
   */
  async audit(
    ctx: KeyCortexToolContext,
    toolName: string,
    input: Record<string, unknown>,
    result: KeyCortexToolResult,
    startMs: number,
    durationMs: number,
  ): Promise<void> {
    try {
      const error = auditErrorText(result.error, input);
      await this.host.prisma.client.cortexActionLog.create({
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
          requiresApproval: this.host.tools.get(toolName)?.requiresApproval ?? false,
          startedAt: new Date(startMs),
          completedAt: new Date(startMs + durationMs),
          durationMs,
          createdAt: new Date(),
        },
      });
    } catch (err: unknown) {
      this.host.auditWriteFailures += 1;
      this.host.logger.error(
        `[audit][${ctx.businessId}] CortexActionLog row for ${toolName} not written ` +
          `(${this.host.auditWriteFailures} audit write failure(s) in this process): ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }



  /**
   * Emit a canonical BusinessEvent for every tool execution attempt.
   * Prefers KeyCortexAuditService (unified audit ledger) and falls back to
   * the KeyCortexEventBusService if the audit service is unavailable.
   */
  async emitBusinessEvent(
    ctx: KeyCortexToolContext,
    toolName: string,
    input: Record<string, unknown>,
    result: KeyCortexToolResult,
    durationMs: number,
    gateAnswer?: IdempotencyGateAnswer,
  ): Promise<void> {
    const actorId = ctx.userId ?? 'key_ai';
    // A replay ran nothing: it is its own event, never counted as an execution.
    const replayed = gateAnswer === 'replayed';
    const metadata: Record<string, unknown> = {
      module: toolName.split('.')[0] ?? 'cortex',
      input,
      durationMs,
      autonomyLevel: ctx.autonomyLevel,
      riskTier: this.host.tools.get(toolName)?.riskTier,
      requiresApproval: result.requiresApproval ?? false,
      ...(ctx.idempotencyKey
        ? { idempotency: { key: ctx.idempotencyKey, ...(gateAnswer ? { answer: gateAnswer } : {}) } }
        : {}),
    };

    if (this.host.auditService) {
      await this.host.auditService.emit(
        replayed ? 'ACTION_REPLAYED' : result.success ? 'ACTION_EXECUTED' : 'ACTION_FAILED',
        toolName,
        'tool_execution',
        ctx.commandId ?? ctx.correlationId ?? ctx.sessionId ?? toolName,
        {
          businessId: ctx.businessId,
          actorType: ctx.userId ? 'human' : 'ai',
          actorId,
          source: 'ai',
          sessionId: ctx.sessionId,
          commandId: ctx.commandId,
          correlationId: ctx.correlationId,
          proposalId: ctx.proposalId,
          metadata,
        },
        { status: 'attempted' },
        {
          status: result.success ? 'success' : 'error',
          result: result.data,
          error: result.error,
          durationMs,
        },
      );
      // No `return` here. It used to sit inside this branch, and the audit
      // service is registered in the module — so it is always present, so the
      // event-bus emit below was unreachable in every real configuration and
      // tool.executed / tool.failed never reached the bus.
      //
      // These are two different sinks with two different jobs: the audit log is
      // the durable compliance record, the bus is how other cortex services
      // react in the moment. Doing one INSTEAD of the other was never the
      // intent — the branch is about whether the audit service exists, not
      // about suppressing the bus.
      //
      // Nothing subscribes to these events today, so this is the pathway being
      // correct rather than an outage being fixed. It matters when something
      // does: a subscriber added later would have failed silently and looked
      // like the subscriber's bug.
    }

    if (this.host.eventBus) {
      this.host.eventBus.emit({
        source: 'key_cortex_tool_registry',
        type: replayed ? 'tool.replayed' : result.success ? 'tool.executed' : 'tool.failed',
        businessId: ctx.businessId,
        userId: actorId,
        payload: {
          toolName,
          success: result.success,
          result: result.data,
          error: result.error,
          input,
          durationMs,
        },
        metadata: {
          correlationId: ctx.correlationId,
          sessionId: ctx.sessionId,
          commandId: ctx.commandId,
          entityType: 'tool_execution',
          entityId: ctx.commandId ?? ctx.correlationId ?? ctx.sessionId ?? toolName,
        },
      });
    }
  }
}
