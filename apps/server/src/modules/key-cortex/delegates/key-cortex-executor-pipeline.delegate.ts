import { Logger, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { ConnectorCommand, ConnectorResult } from '../key-cortex-connector.types';
import { GenomeAutonomyGateService } from '../../business-genome/key-genome/genome-autonomy-gate.service';
import { AutonomyOrchestratorService } from '../../key-autonomy/autonomy-orchestrator.service';
import { KeyActionProposalService } from '../../key-autonomy/key-action-proposal.service';
import { KeyCortexApprovalOrchestratorService } from '../key-cortex-approval-orchestrator.service';
import { EXECUTION_TIMEOUT_MS, BATCH_STOP_ON_FAILURE, MAX_BATCH_SIZE, APPROVAL_TTL_MS, isBlockedCommand, type ExecuteOptions, type AutonomyGateOutcome, type ExecutionRecord, type ApprovalRequest, type BatchResult } from '../key-cortex-executor.service';

export interface KeyCortexExecutorPipelineHost {
  generateTraceId(prefix?: any): string;
  readonly logger: Logger;
  audited(record: ExecutionRecord): Promise<ExecutionRecord>;
  evaluateAutonomyGate(command: ConnectorCommand): Promise<AutonomyGateOutcome>;
  readonly eventEmitter: EventEmitter2;
  requiresApproval(command: ConnectorCommand): Promise<boolean>;
  executeWithApproval(command: ConnectorCommand): Promise<ApprovalRequest>;
  executeWithTimeout(command: ConnectorCommand, timeoutMs: number): Promise<ConnectorResult>;
  rollback(result: ConnectorResult): Promise<ConnectorResult>;
  readonly autonomyOrchestrator?: AutonomyOrchestratorService;
  readonly autonomyGate: GenomeAutonomyGateService;
  executeGated(command: ConnectorCommand, options: ExecuteOptions, asked?: AutonomyGateOutcome): Promise<ExecutionRecord>;
  summarizeResults(results: ConnectorResult[]): string;
  logBatchExecution(batch: BatchResult): Promise<void>;
  readonly approvalOrchestrator?: KeyCortexApprovalOrchestratorService;
  summarizeCommandForNotification(command: ConnectorCommand): string;
  readonly proposalService?: KeyActionProposalService;
  readonly pendingApprovals: Map<string, ApprovalRequest>;
}

export class KeyCortexExecutorPipelineDelegate {
  constructor(private readonly host: KeyCortexExecutorPipelineHost) {}

  /**
   * execute() itself. `asked` is the autonomy answer executeBatch already
   * obtained for this command (FOLLOW3-D14 review SEC-D14-1), so the authority
   * is still asked once per command; without it the authority is asked here.
   * Private: no caller outside this service can hand in an answer.
   */
  async executeGated(
    command: ConnectorCommand,
    options: ExecuteOptions,
    asked?: AutonomyGateOutcome,
  ): Promise<ExecutionRecord> {
    const traceId = options.traceId ?? this.host.generateTraceId();
    const startedAt = new Date();
    const startMs = Date.now();

    this.host.logger.log(
      `[execute] ${command.module}.${command.action} trace=${traceId} biz=${command.businessId}`,
    );

    // ── Safety gate: block high-risk actions ─────────────────────────────────
    if (isBlockedCommand(command)) {
      const reason = `Action "${command.action}" is disabled in this build for safety review.`;
      this.host.logger.warn(`[execute] Blocked ${command.module}.${command.action}: ${reason}`);
      return this.host.audited({
        id: randomUUID(),
        command,
        result: {
          success: false,
          error: reason,
          executionTimeMs: 0,
          command,
        },
        startedAt,
        finishedAt: new Date(),
        durationMs: 0,
        traceId,
        rolledBack: false,
      });
    }

    // ── Autonomy authority: one answer per command ───────────────────────────
    // FOLLOW3-D14: asked here, or already asked by executeBatch before any
    // command of the batch ran (review SEC-D14-1); never asked twice.
    const gate = asked ?? (await this.host.evaluateAutonomyGate(command));
    if (gate.refused) {
      return this.host.audited({
        id: randomUUID(),
        command,
        result: {
          success: false,
          error: gate.reason,
          executionTimeMs: 0,
          command,
        },
        startedAt,
        finishedAt: new Date(),
        durationMs: 0,
        traceId,
        rolledBack: false,
      });
    }
    // A verdict that asks for approval (or a legacy ALLOW_WITH_APPROVAL) clears
    // the caller's skipApproval, so the business policy decides, as before
    // FOLLOW3-D14 (review D14-CR-1: the real orchestrator answers
    // requiresApproval:true at the supervised tier for every action of a
    // business at the default level 2).
    if (gate.clearsSkipApproval && options.skipApproval) {
      options = { ...options, skipApproval: false };
    }

    // ── Emit START event ─────────────────────────────────────────────────────
    if (options.emitEvents !== false) {
      this.host.eventEmitter.emit('key.cortex.execution.started', {
        traceId,
        command,
        startedAt,
      });
    }

    // ── 1. Approval check ────────────────────────────────────────────────────
    // A usable verdict whose tier is manual is never skipped (FOLLOW3-D14);
    // otherwise the business policy decides unless the caller skips it.
    const needsApproval = gate.forcesApproval
      || (options.skipApproval ? false : await this.host.requiresApproval(command));

    if (needsApproval) {
      this.host.logger.log(
        `[execute] Approval required for ${command.module}.${command.action}`,
      );
      const approvalRecord = await this.host.executeWithApproval(command);

      return this.host.audited({
        id: approvalRecord.id,
        command,
        result: {
          success: false,
          data: { approvalStatus: approvalRecord.status },
          error: 'Approval pending',
          executionTimeMs: Date.now() - startMs,
          command,
        },
        startedAt,
        finishedAt: new Date(),
        durationMs: Date.now() - startMs,
        traceId,
        rolledBack: false,
      });
    }

    // ── 2. Execute via connector ─────────────────────────────────────────────
    let result: ConnectorResult;
    try {
      result = await this.host.executeWithTimeout(command, EXECUTION_TIMEOUT_MS);
    } catch (error: any) {
      const errMsg =
        error instanceof Error
          ? error.message
          : 'Unknown execution error';
      this.host.logger.error(
        `[execute] ${command.module}.${command.action} failed: ${errMsg}`,
        (error as Error)?.stack,
      );
      result = {
        success: false,
        error: errMsg,
        executionTimeMs: Date.now() - startMs,
        command,
      };
    }

    const finishedAt = new Date();
    const durationMs = Date.now() - startMs;

    // ── 3. Rollback on failure ───────────────────────────────────────────────
    let rolledBack = false;
    let rollbackResult: ConnectorResult | undefined;

    if (!result.success && options.rollbackOnFailure !== false) {
      this.host.logger.log(
        `[execute] Attempting rollback for failed ${command.module}.${command.action}`,
      );
      try {
        rollbackResult = await this.host.rollback(result);
        rolledBack = rollbackResult.success;
      } catch (rollbackErr) {
        this.host.logger.error(
          `[execute] Rollback failed: ${(rollbackErr as Error).message}`,
        );
        rollbackResult = {
          success: false,
          error: `Rollback failed: ${(rollbackErr as Error).message}`,
          executionTimeMs: 0,
          command,
        };
      }
    }

    // ── 4. Build record ──────────────────────────────────────────────────────
    const record: ExecutionRecord = {
      id: randomUUID(),
      command,
      result,
      startedAt,
      finishedAt,
      durationMs,
      traceId,
      rolledBack,
      rollbackResult,
    };

    // ── 5. Audit log (awaited; a failure is logged, never thrown) ────────────
    // R0-09e (R0-09c review ST-7): this was fire-and-forget over a write that
    // always failed, so no execute ever left its ai_execution_logs row. It is
    // awaited now, so the row naming the actor exists when execute() returns.
    await this.host.audited(record);

    // ── 6. Emit completion event ─────────────────────────────────────────────
    if (options.emitEvents !== false) {
      this.host.eventEmitter.emit(
        result.success
          ? 'key.cortex.execution.completed'
          : 'key.cortex.execution.failed',
        {
          traceId,
          record,
          command,
          result,
          durationMs,
        },
      );
    }

    this.host.logger.log(
      `[execute] ${command.module}.${command.action} → ${result.success ? 'SUCCESS' : 'FAILED'} in ${durationMs}ms trace=${traceId}`,
    );

    return record;
  }

  /**
   * Ask the autonomy authority once for one command (the canonical
   * orchestrator, else the legacy KEY Genome gate). Fail closed: a throw or an
   * unusable verdict refuses with `failedClosed` (FOLLOW3-D14 applies V1-02
   * isUsableAutonomyVerdict, as the legacy gate, the query pipeline and
   * flows/:id/execute do); a usable deny or a legacy BLOCK refuses that command.
   */
  async evaluateAutonomyGate(command: ConnectorCommand): Promise<AutonomyGateOutcome> {
    const actionKey = `${command.module}.${command.action}`;
    try {
      if (this.host.autonomyOrchestrator) {
        const verdict = await this.host.autonomyOrchestrator.evaluateAction(
          command.businessId,
          actionKey,
          command.parameters,
          { proposedBy: command.userId },
        );

        // A verdict that does not state a boolean allowed, a boolean
        // requiresApproval and a known tier is not an answer.
        // (Imported at call time: key-cortex-actions.service reaches this file
        // again through ai/key-tool-registry -> ... -> flow-orchestrator ->
        // key-cortex-planner, and a load-time import changes the module order
        // so the built server fails to boot: ActionDispatcherService's
        // AiOversightService is undefined when its metadata is emitted.)
        const { isUsableAutonomyVerdict } = await import('../key-cortex-actions.service');
        if (!isUsableAutonomyVerdict(verdict)) {
          const reason = `Unusable autonomy verdict for ${actionKey}; execution blocked for safety.`;
          this.host.logger.error(`[execute] ${reason}`);
          return { refused: true, failedClosed: true, reason };
        }

        if (!verdict.allowed) {
          const reason = verdict.reason || 'Blocked by autonomy orchestrator';
          this.host.logger.warn(`[execute] Autonomy orchestrator BLOCKED ${actionKey}: ${reason}`);
          return { refused: true, failedClosed: false, reason };
        }

        // Review D14-CR-1: only a manual tier forces approval; requiresApproval
        // keeps its pre-D14 meaning (it clears skipApproval, the policy decides).
        return {
          refused: false,
          clearsSkipApproval: verdict.requiresApproval,
          forcesApproval: verdict.tier === 'manual',
        };
      }

      // Legacy fallback: KEY Genome autonomy gate
      const gate = await this.host.autonomyGate.checkGate({
        businessId: command.businessId,
        actionType: actionKey,
        affectedDomains: command.module ? [command.module as any] : undefined,
        payload: command.parameters,
        proposedBy: command.userId ?? null,
      });

      if (gate.decision === 'BLOCK') {
        const reason =
          gate.blockingReasons?.join('; ') ||
          'Blocked by KEY Genome autonomy gate.';
        this.host.logger.warn(`[execute] Autonomy gate BLOCKED ${actionKey}: ${reason}`);
        return { refused: true, failedClosed: false, reason };
      }

      return {
        refused: false,
        clearsSkipApproval: gate.decision === 'ALLOW_WITH_APPROVAL',
        forcesApproval: false,
      };
    } catch (gateErr) {
      this.host.logger.error(
        `[execute] Autonomy gate error for ${actionKey}: ${(gateErr as Error).message}`,
      );
      return {
        refused: true,
        failedClosed: true,
        reason: 'Autonomy gate unavailable; execution blocked for safety.',
      };
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 4 — executeBatch()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Execute multiple commands in sequence.
   *
   * Behaviour:
   *   • Ask the autonomy authority for every command (once each) before any
   *     runs; a throw or an unusable verdict refuses the whole batch, each
   *     command on record (FOLLOW3-D14 review SEC-D14-1).
   *   • Process commands in the given order.
   *   • If a command fails and stopOnFailure !== false, halt the batch.
   *   • If stopOnFailure === false, continue executing remaining commands.
   *   • Track aggregate statistics and produce a human summary.
   */
  async executeBatch(
    commands: ConnectorCommand[],
    options: ExecuteOptions = {},
  ): Promise<BatchResult> {
    const batchStart = Date.now();
    const traceId = options.traceId ?? this.host.generateTraceId('batch');

    if (commands.length === 0) {
      return {
        results: [],
        totalCommands: 0,
        succeededCount: 0,
        failedCount: 0,
        rolledBackCount: 0,
        durationMs: 0,
        traceId,
        stoppedEarly: false,
        summary: 'No commands to execute.',
      };
    }

    if (commands.length > MAX_BATCH_SIZE) {
      throw new InternalServerErrorException(
        `Batch size ${commands.length} exceeds maximum of ${MAX_BATCH_SIZE}`,
      );
    }

    this.host.logger.log(
      `[executeBatch] Starting batch of ${commands.length} commands trace=${traceId}`,
    );

    // Safety gate: reject batches containing blocked high-risk actions
    const blocked = commands.filter(isBlockedCommand);
    if (blocked.length > 0) {
      const names = blocked.map((c) => `${c.module}.${c.action}`).join(', ');
      throw new InternalServerErrorException(
        `Batch contains blocked high-risk actions: ${names}`,
      );
    }

    // Emit batch started
    this.host.eventEmitter.emit('key.cortex.batch.started', {
      traceId,
      commandCount: commands.length,
      startedAt: new Date(),
    });

    const results: ExecutionRecord[] = [];
    let succeededCount = 0;
    let failedCount = 0;
    let rolledBackCount = 0;
    let stoppedEarly = false;

    // FOLLOW3-D14 (review SEC-D14-1): every command is put to the autonomy
    // authority, once each, before any of them runs, as the legacy gate
    // (V1-02b executeActions), the query pipeline (V1-02) and
    // flows/:id/execute do. The batch is atomic on an answer the authority
    // could not give: one evaluation that throws or returns an unusable
    // verdict refuses every command of the batch, each on record, so nothing
    // reaches the connector and no approval is created (the commands after it
    // are not asked). A usable deny refuses its own command only, and approval
    // stays per command.
    const gates: AutonomyGateOutcome[] = [];
    let failedClosedAt = -1;
    for (let i = 0; i < commands.length; i++) {
      const gate = await this.host.evaluateAutonomyGate(commands[i]);
      gates.push(gate);
      if (gate.refused && gate.failedClosed) {
        failedClosedAt = i;
        break;
      }
    }
    if (failedClosedAt >= 0) {
      const failing = commands[failedClosedAt];
      const failingGate = gates[failedClosedAt] as Extract<AutonomyGateOutcome, { refused: true }>;
      const batchReason =
        `Batch failed closed; execution blocked for safety: step ${failedClosedAt + 1} ` +
        `(${failing.module}.${failing.action}): ${failingGate.reason}`;
      this.host.logger.error(
        `[executeBatch] Autonomy check failed closed at step ${failedClosedAt + 1}: 0/${commands.length} commands run trace=${traceId}`,
      );
      for (let i = 0; i < commands.length; i++) {
        const refusal: AutonomyGateOutcome = i === failedClosedAt
          ? failingGate
          : { refused: true, failedClosed: true, reason: batchReason };
        results.push(
          await this.host.executeGated(
            commands[i],
            { ...options, traceId: `${traceId}_step${i + 1}`, emitEvents: false },
            refusal,
          ),
        );
        failedCount++;
      }
      stoppedEarly = true;
    }

    for (let i = 0; failedClosedAt < 0 && i < commands.length; i++) {
      const cmd = commands[i];
      const cmdTraceId = `${traceId}_step${i + 1}`;

      this.host.logger.debug(
        `[executeBatch] Step ${i + 1}/${commands.length}: ${cmd.module}.${cmd.action}`,
      );

      // The authority's answer for this command was asked above (once).
      const record = await this.host.executeGated(cmd, {
        ...options,
        traceId: cmdTraceId,
        emitEvents: false, // we'll emit one aggregated event
      }, gates[i]);

      results.push(record);

      if (record.result.success) {
        succeededCount++;
      } else {
        failedCount++;
        if (record.rolledBack) rolledBackCount++;

        const shouldStop =
          options.stopOnFailure ?? BATCH_STOP_ON_FAILURE;
        if (shouldStop) {
          this.host.logger.warn(
            `[executeBatch] Stopping batch at step ${i + 1} due to failure`,
          );
          stoppedEarly = true;
          break;
        }
      }
    }

    const durationMs = Date.now() - batchStart;
    const summary = this.host.summarizeResults(
      results.map((r) => r.result),
    );

    const batchResult: BatchResult = {
      results,
      totalCommands: commands.length,
      succeededCount,
      failedCount,
      rolledBackCount,
      durationMs,
      traceId,
      stoppedEarly,
      summary,
    };

    // ── Batch-level audit log ────────────────────────────────────────────────
    this.host.logBatchExecution(batchResult).catch((err) => {
      this.host.logger.error(`[executeBatch] Batch audit log failed: ${err.message}`);
    });

    // ── Emit batch completion event ──────────────────────────────────────────
    if (options.emitEvents !== false) {
      this.host.eventEmitter.emit('key.cortex.batch.completed', {
        traceId,
        batchResult,
        durationMs,
      });
    }

    this.host.logger.log(
      `[executeBatch] Completed: ${succeededCount} OK, ${failedCount} failed, ${rolledBackCount} rolled back in ${durationMs}ms`,
    );

    return batchResult;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 5 — executeWithApproval()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Create a pending approval request and emit a notification event.
   * The actual execution will be triggered when approval is granted
   * (handled by a separate approval-resolution handler).
   *
   * Returns a placeholder record with status 'pending'.
   */
  async executeWithApproval(
    command: ConnectorCommand,
  ): Promise<ApprovalRequest> {
    const correlationId =
      command.correlationId ?? this.host.generateTraceId('approval');

    let proposalId: string = randomUUID();

    // Persist as a canonical KeyActionProposal via the unified orchestrator
    const canonicalToolName = command.action.includes('.') ? command.action : `${command.module}.${command.action}`;
    if (this.host.approvalOrchestrator) {
      try {
        const proposal = await this.host.approvalOrchestrator.propose({
          businessId: command.businessId,
          userId: command.userId,
          sourceType: 'KEY_CORTEX',
          sourceId: command.correlationId,
          actionType: 'EXECUTE_TOOL',
          module: command.module,
          toolName: canonicalToolName,
          title: this.host.summarizeCommandForNotification(command),
          summary: `Pending approval for ${command.module}.${command.action}`,
          rationale: `Risk tier requires human approval`,
          parameters: {
            toolName: canonicalToolName,
            parameters: command.parameters,
            commandJson: command,
          },
          correlationId,
        });
        proposalId = proposal.id;
      } catch (dbErr) {
        this.host.logger.error(
          `[executeWithApproval] Failed to persist approval proposal: ${(dbErr as Error).message}`,
        );
        // Continue with in-memory tracking
      }
    } else if (this.host.proposalService) {
      // Legacy fallback until module wiring is updated
      try {
        const proposal = await this.host.proposalService.create(
          command.businessId,
          {
            sourceType: 'KEY_CORTEX',
            sourceMode: command.module,
            title: this.host.summarizeCommandForNotification(command),
            summary: `Pending approval for ${command.module}.${command.action}`,
            actionType: 'EXECUTE_TOOL',
            toolName: canonicalToolName,
            module: command.module,
            payload: {
              toolName: canonicalToolName,
              parameters: command.parameters,
              correlationId,
              commandJson: command,
            },
          },
          command.userId,
        );
        proposalId = proposal.id;
      } catch (dbErr) {
        this.host.logger.error(
          `[executeWithApproval] Failed to persist approval proposal: ${(dbErr as Error).message}`,
        );
        // Continue with in-memory tracking
      }
    }

    const request: ApprovalRequest = {
      id: proposalId,
      command,
      status: 'pending',
      requestedAt: new Date(),
      correlationId,
    };

    // Cache in memory for quick lookups
    this.host.pendingApprovals.set(proposalId, request);

    // Auto-clear after TTL to prevent memory leak (Fix 2)
    setTimeout(() => {
      this.host.pendingApprovals.delete(proposalId);
    }, APPROVAL_TTL_MS);

    // Emit notification event (non-blocking)
    this.host.eventEmitter.emit('key.cortex.approval.required', {
      approvalId: proposalId,
      correlationId,
      command,
      summary: this.host.summarizeCommandForNotification(command),
      requestedAt: request.requestedAt,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    this.host.logger.log(
      `[executeWithApproval] Created approval proposal ${proposalId} for ${command.module}.${command.action}`,
    );

    return request;
  }

  /**
   * Gateway alias: execute the command attached to an already-approved request.
   *
   * `businessId` is the CALLER's tenant, taken from their authenticated session,
   * and is required. It used to be absent: the proposal was fetched by id alone
   * and the tenant for execution was then read off the fetched row, so the
   * object supplied its own authority. Combined with the same hole in
   * KeyCortexApprovalService, a user of business A could approve and then
   * execute business B's proposal — against B's data, with the activity notice
   * pushed to A's room so nobody in B saw it.
   *
   * Refuse before any execution, and refuse as not-found so this cannot be used
   * to probe which proposal ids exist in other tenants.
   */
  async executeApprovedAction(businessId: string, approvalId: string): Promise<ExecutionRecord> {
    const start = Date.now();

    if (this.host.approvalOrchestrator) {
      try {
        const before = await this.host.proposalService?.getById(approvalId);
        if (!before || !businessId || before.businessId !== businessId) {
          if (before) {
            this.host.logger.warn(
              `[executeApprovedAction] cross-tenant execution refused: business ${businessId} ` +
                `tried to execute proposal ${approvalId}, which belongs to ${before.businessId}`,
            );
          }
          throw new NotFoundException('Approval proposal not found');
        }
        const command = (before?.payload?.commandJson ?? {
          businessId: before?.businessId,
          userId: before?.userId,
        }) as ConnectorCommand;

        const executed = await this.host.approvalOrchestrator.executeApproved({
          businessId,
          proposalId: approvalId,
          userId: before?.approvedBy ?? undefined,
        });

        const success = executed.status === 'EXECUTED';
        const finishedAt = new Date();
        return {
          id: approvalId,
          command,
          result: {
            success,
            data: success ? (executed.executionResult ?? {}) : undefined,
            error: executed.failureReason ?? undefined,
            executionTimeMs: finishedAt.getTime() - start,
            command,
          },
          startedAt: new Date(start),
          finishedAt,
          durationMs: finishedAt.getTime() - start,
          traceId: approvalId,
          rolledBack: false,
        };
      } catch (err: unknown) {
        this.host.logger.error(
          `[executeApprovedAction] Failed to execute proposal ${approvalId}: ${err instanceof Error ? err.message : String(err)}`,
        );
        throw err;
      }
    }

    if (this.host.proposalService) {
      try {
        const proposal = await this.host.proposalService.getById(approvalId);
        // Same tenant proof as the orchestrator branch above. Both branches
        // execute, so guarding only one would leave the hole open on whichever
        // path happened to be wired.
        if (!proposal || !businessId || proposal.businessId !== businessId) {
          if (proposal) {
            this.host.logger.warn(
              `[executeApprovedAction] cross-tenant execution refused: business ${businessId} ` +
                `tried to execute proposal ${approvalId}, which belongs to ${proposal.businessId}`,
            );
          }
          throw new NotFoundException('Approval proposal not found');
        }
        if (proposal.status !== 'APPROVED') {
          throw new Error(`Proposal ${approvalId} is not approved`);
        }
        const executed = await this.host.proposalService.execute(
          businessId,
          approvalId,
          proposal.approvedBy ?? undefined,
          true,
          true,
        );
        const command = (proposal.payload?.commandJson ?? {
          businessId: proposal.businessId,
          userId: proposal.userId,
        }) as ConnectorCommand;
        const success = executed.status === 'EXECUTED';
        const finishedAt = new Date();
        return {
          id: approvalId,
          command,
          result: {
            success,
            data: success ? (executed.executionResult ?? {}) : undefined,
            error: executed.failureReason ?? undefined,
            executionTimeMs: finishedAt.getTime() - start,
            command,
          },
          startedAt: new Date(start),
          finishedAt,
          durationMs: finishedAt.getTime() - start,
          traceId: approvalId,
          rolledBack: false,
        };
      } catch (err: unknown) {
        this.host.logger.error(
          `[executeApprovedAction] Failed to execute proposal ${approvalId}: ${err instanceof Error ? err.message : String(err)}`,
        );
        throw err;
      }
    }

    throw new Error(`Approval proposal ${approvalId} not found`);
  }
}
