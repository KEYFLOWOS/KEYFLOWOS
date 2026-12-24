import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger, Optional, Inject, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ConnectorCommand, ConnectorResult } from './key-cortex-connector.types';
import { KeyCortexConnectorService } from './key-cortex-connector.service';
import { GenomeAutonomyGateService } from '../business-genome/key-genome/genome-autonomy-gate.service';
import { AutonomyOrchestratorService } from '../key-autonomy/autonomy-orchestrator.service';
import { KeyActionProposalService } from '../key-autonomy/key-action-proposal.service';
import { KeyCortexApprovalOrchestratorService } from './key-cortex-approval-orchestrator.service';
import { safeInterval } from '../../core/scheduling/safe-interval';
import { schedulersDisabled } from '../../core/config/env';
import { KeyCortexExecutorPipelineDelegate, type KeyCortexExecutorPipelineHost } from './delegates/key-cortex-executor-pipeline.delegate';
import { KeyCortexExecutorRecoveryDelegate, type KeyCortexExecutorRecoveryHost } from './delegates/key-cortex-executor-recovery.delegate';

// ─── Constants ──────────────────────────────────────────────────────────────────
export const EXECUTION_TIMEOUT_MS = 30000;

export const BATCH_STOP_ON_FAILURE = true;

export const MAX_BATCH_SIZE = 50;

export const APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;

 // 24 hours
const APPROVAL_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

 // 1 hour
/** A business that sets no aiSpendingThreshold is held to this one (the fallback policy's). */
const DEFAULT_SPENDING_THRESHOLD = 1000;

// Safety blocklist: actions that are too dangerous to expose through the AI
// command surface until they are hardened with allowlists, read-only scopes,
// and tenant isolation. See docs/key-cortex-safety.md.
const BLOCKED_ACTIONS = new Set([
  'EXECUTE_TOOL',
  'QUERY_DATABASE',
  'UPDATE_RECORD',
]);

export function isBlockedCommand(command: ConnectorCommand): boolean {
  return BLOCKED_ACTIONS.has(command.action);
}

/** Past this many characters an audit payload is kept as a preview (as AiExecutionLogService does). */
const AUDIT_JSON_MAX_CHARS = 5000;

/**
 * A value as the JSON an ai_execution_logs Json column stores: a JSON copy, a
 * preview when it is large, or a marker when it cannot be serialized, so an
 * odd payload never costs the execute its audit row.
 */
function auditJson(value: unknown): Prisma.InputJsonValue | null {
  if (value === undefined || value === null) return null;
  try {
    const text = JSON.stringify(value);
    if (text === undefined) return null;
    if (text.length > AUDIT_JSON_MAX_CHARS) {
      return { _truncated: true, _size: text.length, _preview: text.slice(0, 500) };
    }
    return JSON.parse(text) as Prisma.InputJsonValue;
  } catch (__nfErr) { logNonFatalError('key-cortex-executor.service', __nfErr);
    return { _error: 'Could not serialize payload' };
  }
}

// ─── Types ──────────────────────────────────────────────────────────────────────
export interface ExecuteOptions {
  /** Unique execution trace ID */
  traceId?: string;
  /** Override approval gating */
  skipApproval?: boolean;
  /** Rollback on failure? */
  rollbackOnFailure?: boolean;
  /** Stop batch on first failure? */
  stopOnFailure?: boolean;
  /** Alias used by the controller */
  stopOnError?: boolean;
  /** Emit real-time events? */
  emitEvents?: boolean;
  /** Request source info */
  sourceInfo?: Record<string, unknown>;
}

/**
 * The autonomy authority's answer for one command (FOLLOW3-D14), asked once:
 * by execute() itself, or by executeBatch() for every command before any runs.
 * `failedClosed` marks an answer the authority could not give (a throw or an
 * unusable verdict), which refuses a whole batch (review SEC-D14-1).
 */
export type AutonomyGateOutcome =
  | { refused: true; failedClosed: boolean; reason: string }
  | { refused: false; clearsSkipApproval: boolean; forcesApproval: boolean };

export interface ExecutionRecord {
  id: string;
  command: ConnectorCommand;
  result: ConnectorResult;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  traceId: string;
  rolledBack: boolean;
  rollbackResult?: ConnectorResult;
}

export interface ApprovalRequest {
  id: string;
  command: ConnectorCommand;
  status: 'pending' | 'approved' | 'denied' | 'expired';
  requestedAt: Date;
  respondedAt?: Date;
  correlationId: string;
}

export interface ApprovalPolicy {
  /** Master switch: can this business auto-execute? */
  autonomyLevel: 'full' | 'supervised' | 'manual';
  /** Actions that ALWAYS need approval regardless of autonomy */
  alwaysRequireApproval: string[];
  /** Actions that NEVER need approval (override alwaysRequire) */
  neverRequireApproval: string[];
  /** Spending threshold above which approval is required */
  spendingThreshold?: number;
  /** Per-action spending limits */
  actionSpendingLimits: Record<string, number>;
  /** Max auto-executions per hour */
  maxAutoExecutionsPerHour: number;
  /** Current hour execution count */
  currentHourExecutionCount: number;
}

export interface BatchResult {
  results: ExecutionRecord[];
  totalCommands: number;
  succeededCount: number;
  failedCount: number;
  rolledBackCount: number;
  durationMs: number;
  traceId: string;
  stoppedEarly: boolean;
  summary: string;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ═══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class KeyCortexExecutorService {
  private readonly logger = new Logger(KeyCortexExecutorService.name);

  // In-memory approval request cache (short-lived; persisted in DB)
  private pendingApprovals = new Map<string, ApprovalRequest>();

  private approvalCleanupInterval?: NodeJS.Timeout;

  constructor(
    @Inject(forwardRef(() => KeyCortexConnectorService)) private readonly connector: KeyCortexConnectorService,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly autonomyGate: GenomeAutonomyGateService,
    // KeyCortexModule and KeyAutonomyModule import each other with forwardRef,
    // so this file and autonomy-orchestrator.service.ts form a circular FILE
    // import — and at the moment this decorator's metadata is emitted, the
    // class reference is still undefined. Nest then sees `?` at index [4],
    // which is TypeScript syntax it cannot read, and refuses to boot the whole
    // application: "Nest can't resolve dependencies of KeyCortexExecutorService
    // (..., ?, +, +)".
    //
    // @Inject(forwardRef(...)) defers resolution to injection time, which is
    // the point of forwardRef. @Optional() alone would also boot — and would
    // silently bind undefined, disabling the autonomy gate on every executed
    // action while the guard at :233 quietly took the other branch. That is the
    // phantom-injection failure this repo already has a spec for; booting is
    // not the same as working.
    @Inject(forwardRef(() => AutonomyOrchestratorService))
    @Inject(forwardRef(() => AutonomyOrchestratorService)) private readonly autonomyOrchestrator?: AutonomyOrchestratorService,
    @Optional() @Inject(forwardRef(() => KeyActionProposalService)) private readonly proposalService?: KeyActionProposalService,
    @Optional() @Inject(forwardRef(() => KeyCortexApprovalOrchestratorService)) private readonly approvalOrchestrator?: KeyCortexApprovalOrchestratorService,
  ) {
    // Start periodic cleanup of stale pending approvals (Fix 2)
    if (!schedulersDisabled()) {
      this.approvalCleanupInterval = safeInterval('KeyCortexExecutorService', APPROVAL_CLEANUP_INTERVAL_MS, () => this.cleanupStaleApprovals(), this.logger);
    }
  }

  private _pipelineDelegate?: KeyCortexExecutorPipelineDelegate;
  private get pipelineDelegate(): KeyCortexExecutorPipelineDelegate {
    return (this._pipelineDelegate ??= new KeyCortexExecutorPipelineDelegate(this as unknown as KeyCortexExecutorPipelineHost));
  }

  private _recoveryDelegate?: KeyCortexExecutorRecoveryDelegate;
  private get recoveryDelegate(): KeyCortexExecutorRecoveryDelegate {
    return (this._recoveryDelegate ??= new KeyCortexExecutorRecoveryDelegate(this as unknown as KeyCortexExecutorRecoveryHost));
  }

  onModuleDestroy(): void {
    if (this.approvalCleanupInterval) {
      clearInterval(this.approvalCleanupInterval);
      this.approvalCleanupInterval = undefined;
    }
  }

  /**
   * Cleanup stale pending approvals to prevent memory leak (Fix 2).
   * Removes entries older than APPROVAL_TTL_MS.
   */
  private cleanupStaleApprovals(): void {
    const cutoff = Date.now() - APPROVAL_TTL_MS;
    let cleaned = 0;
    for (const [id, req] of this.pendingApprovals.entries()) {
      if (req.requestedAt.getTime() < cutoff) {
        this.pendingApprovals.delete(id);
        cleaned++;
      }
    }
    if (cleaned > 0) {
      this.logger.debug(`[cleanupStaleApprovals] Removed ${cleaned} stale approval(s)`);
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 3 — execute()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Execute a single ConnectorCommand with full lifecycle management:
   *   0. Ask the autonomy authority once (fail closed: a throw, a deny or an
   *      unusable verdict refuses, audited; FOLLOW3-D14 applies V1-02
   *      isUsableAutonomyVerdict). A verdict whose tier is manual sends the
   *      command to approval; one that asks for approval clears the caller's
   *      skipApproval, so the business policy decides (review D14-CR-1).
   *   1. Resolve the approval policy for this business + user.
   *   2. If approval required → delegate to executeWithApproval().
   *   3. Otherwise → call connector.execute() with timeout & error wrapping.
   *   4. Log the execution to Prisma (awaited, never thrown): one
   *      ai_execution_logs row on every path, the refusals that return before
   *      the connector included (R0-09e repair, review ST-1 / CR-1).
   *   5. Emit real-time event (non-blocking).
   *   6. If failed + rollbackOnFailure → attempt rollback.
   *   7. Return the execution record.
   */
  async execute(
    command: ConnectorCommand,
    options: ExecuteOptions = {},
  ): Promise<ExecutionRecord> {
    return this.executeGated(command, options);
  }

  /**
   * execute() itself. `asked` is the autonomy answer executeBatch already
   * obtained for this command (FOLLOW3-D14 review SEC-D14-1), so the authority
   * is still asked once per command; without it the authority is asked here.
   * Private: no caller outside this service can hand in an answer.
   */
  private async executeGated(
    command: ConnectorCommand,
    options: ExecuteOptions,
    asked?: AutonomyGateOutcome,
  ): Promise<ExecutionRecord> {
    return this.pipelineDelegate.executeGated(command, options, asked);
  }

  /**
   * Ask the autonomy authority once for one command (the canonical
   * orchestrator, else the legacy KEY Genome gate). Fail closed: a throw or an
   * unusable verdict refuses with `failedClosed` (FOLLOW3-D14 applies V1-02
   * isUsableAutonomyVerdict, as the legacy gate, the query pipeline and
   * flows/:id/execute do); a usable deny or a legacy BLOCK refuses that command.
   */
  private async evaluateAutonomyGate(command: ConnectorCommand): Promise<AutonomyGateOutcome> {
    return this.pipelineDelegate.evaluateAutonomyGate(command);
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
    return this.pipelineDelegate.executeBatch(commands, options);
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
    return this.pipelineDelegate.executeWithApproval(command);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 6 — requiresApproval()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Approval policy engine. Checks multiple layers:
   *   1. Action-level requiresApproval flag (from capability registry).
   *   2. Business autonomy settings (full / supervised / manual).
   *   3. User-specific approval preferences.
   *   4. Spending / action limits.
   *   5. Rate-limiting (max auto-executions per hour).
   */
  async requiresApproval(command: ConnectorCommand): Promise<boolean> {
    const { module, action, parameters, businessId, userId } = command;

    // ── 1. Fetch business policy ─────────────────────────────────────────────
    let policy: ApprovalPolicy;
    try {
      policy = await this.fetchApprovalPolicy(businessId, userId);
    } catch (__nfErr) { logNonFatalError('key-cortex-executor.service', __nfErr);
      // Default to supervised if we can't determine
      policy = {
        autonomyLevel: 'supervised',
        alwaysRequireApproval: ['delete_contact', 'delete_invoice', 'refund_payment', 'cancel_subscription', 'transfer_funds'],
        neverRequireApproval: ['get_contact', 'list_invoices', 'get_dashboard'],
        spendingThreshold: 1000,
        actionSpendingLimits: {},
        maxAutoExecutionsPerHour: 100,
        currentHourExecutionCount: 0,
      };
    }

    // ── 2. Never-require override ────────────────────────────────────────────
    const actionKey = `${module}.${action}`;
    if (policy.neverRequireApproval.includes(actionKey)) {
      return false;
    }

    // ── 3. Always-require override ───────────────────────────────────────────
    if (policy.alwaysRequireApproval.includes(actionKey)) {
      return true;
    }

    // ── 4. Action-level flag from capability registry ────────────────────────
    const capabilities = this.connector.getAllCapabilities();
    const cap = capabilities.find((c) => c.module === module);
    const actionDef = cap?.actions.find((a) => a.name === action);
    if (actionDef?.requiresApproval) {
      return true;
    }

    // ── 5. Business autonomy level ───────────────────────────────────────────
    switch (policy.autonomyLevel) {
      case 'manual':
        return true; // Everything needs approval
      case 'full':
        // Full autonomy — only alwaysRequireApproval blocks
        break;
      case 'supervised':
      default:
        // Check spending threshold
        if (this.exceedsSpendingLimit(parameters, policy, actionKey)) {
          return true;
        }
        break;
    }

    // ── 6. Rate limiting ─────────────────────────────────────────────────────
    if (policy.currentHourExecutionCount >= policy.maxAutoExecutionsPerHour) {
      this.logger.warn(
        `[requiresApproval] Rate limit hit for business ${businessId}: ${policy.currentHourExecutionCount}/${policy.maxAutoExecutionsPerHour}`,
      );
      return true;
    }

    return false;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 7 — logExecution()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Persist an execution record to the database for audit trail: one
   * ai_execution_logs row per execute, naming its actor.
   *
   * R0-09e-KEY-PLAN-ACTOR (R0-09c review ST-7): this wrote fields AiExecutionLog
   * does not have (traceId, parameters, commandJson, resultData,
   * executionTimeMs, rolledBack, rollbackResult, startedAt, finishedAt, source)
   * through an untyped client, so Prisma refused every row ("Unknown argument
   * `traceId`") and no execute was ever audited. It now writes only the model's
   * own columns, through the typed client so a column that does not exist no
   * longer compiles: the actor in `userId` (the command's actor when it names a
   * User row; null for a system actor such as 'key_cortex', which the foreign
   * key would refuse) and `actor` ('user', or 'system' for a system actor), the
   * command in `module`, `action` and `toolName`, the actor id as sent, the
   * parameters, source and trace in `inputSummary`, the result and rollback in
   * `outputSummary`, then `success`, `errorMessage`, `durationMs` and
   * `correlationId`.
   */
  async logExecution(record: ExecutionRecord): Promise<void> {
    const { command, result } = record;
    try {
      const humanActorId = await this.humanActorId(command.userId);
      await this.prisma.client.aiExecutionLog.create({
        data: {
          id: record.id,
          businessId: command.businessId,
          userId: humanActorId,
          actor: humanActorId ? 'user' : 'system',
          action: command.action,
          toolName: `${command.module}.${command.action}`,
          module: command.module,
          inputSummary: {
            actorId: typeof command.userId === 'string' ? command.userId : null,
            parameters: auditJson(command.parameters),
            source: command.source ?? null,
            traceId: record.traceId,
          },
          outputSummary: {
            data: auditJson(result.data),
            rolledBack: record.rolledBack,
            rollbackError: record.rollbackResult && !record.rollbackResult.success
              ? record.rollbackResult.error ?? null
              : null,
          },
          success: result.success,
          errorMessage: result.error ?? null,
          durationMs: record.durationMs,
          correlationId: command.correlationId ?? null,
        },
      });

      this.logger.debug(
        `[logExecution] Logged execution ${record.id} trace=${record.traceId}`,
      );
    } catch (err: any) {
      this.logger.error(
        `[logExecution] Failed to persist audit log: ${(err as Error).message}`,
      );
      throw err; // Let caller decide
    }
  }

  /**
   * Write `record`'s ai_execution_logs row, awaited, then hand the record back.
   * A failed write is logged, never thrown: the audit never changes what
   * execute() answers.
   *
   * R0-09e repair (review ST-1 / CR-1): execute() reaches this on EVERY path,
   * not only after the connector ran. The refusals return before the connector
   * (a blocked action, an autonomy-orchestrator deny, a legacy-gate BLOCK, a
   * gate error, approval pending) and used to leave no row, so the executes an
   * audit most needs, a member's refused command and a plan step stopped for
   * approval, were the ones with no trail.
   */
  private async audited(record: ExecutionRecord): Promise<ExecutionRecord> {
    try {
      await this.logExecution(record);
    } catch (err) {
      this.logger.error(`[execute] Audit log failed: ${(err as Error).message}`);
    }
    return record;
  }

  /**
   * The command's actor when it names a User row, else null: a system actor
   * ('key_cortex', 'system', KEY's own 'key_ai') is recorded as `actor:
   * 'system'` with no userId, which the AiExecutionLog -> User foreign key
   * requires.
   */
  private async humanActorId(userId: unknown): Promise<string | null> {
    if (typeof userId !== 'string' || userId.length === 0) return null;
    const user = await this.prisma.client.user.findUnique({ where: { id: userId }, select: { id: true } });
    return user ? user.id : null;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 8 — rollback()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Attempt to undo a failed action where a compensating transaction exists.
   * Not all actions are reversible — this is best-effort.
   *
   * Rollback map:
   *   • create_*   → delete_*   (if we have the created entity ID)
   *   • send_*     → cancel_*   (if supported by downstream)
   *   • update_*   → revert to previous state
   *   • delete_*   → recreate   (rare — usually irreversible)
   */
  async rollback(result: ConnectorResult): Promise<ConnectorResult> {
    return this.recoveryDelegate.rollback(result);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 9 — summarizeResults()
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Generate a human-friendly summary of a set of execution results.
   *
   * Examples:
   *   "Created 3 tasks, sent 2 messages, 1 action failed"
   *   "All 5 actions completed successfully"
   *   "1 invoice created, 1 email sent. Approval pending for payment."
   */
  summarizeResults(results: ConnectorResult[]): string {
    return this.recoveryDelegate.summarizeResults(results);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SECTION 10 — Internal Helpers
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * Execute a connector command with a hard timeout.
   * Clears the timeout after race resolves to prevent memory leak (Fix 4).
   */
  private async executeWithTimeout(
    command: ConnectorCommand,
    timeoutMs: number,
  ): Promise<ConnectorResult> {
    let timeout: NodeJS.Timeout;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error(`Execution timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
    });
    return Promise.race([
      this.connector.execute(command),
      timeoutPromise,
    ]).finally(() => {
      clearTimeout(timeout);
    }) as Promise<ConnectorResult>;
  }

  /**
   * Fetch the approval policy for a business + user from the database.
   *
   * R0-09e repair (review ST-3): the rate-limit count filtered on `startedAt`,
   * which AiExecutionLog does not have (its timestamp is `createdAt`), through
   * an untyped client, so Prisma refused the query, the catch below answered
   * the fallback policy, and the business's own BusinessSetting
   * (aiAutonomyLevel 'manual', aiAlwaysRequireApproval, the spending limits)
   * was never applied. Both reads now go through the typed client, so a column
   * that does not exist no longer compiles. A business that sets no spending
   * threshold keeps DEFAULT_SPENDING_THRESHOLD, the threshold every business
   * was in fact held to while the fallback answered.
   */
  private async fetchApprovalPolicy(
    businessId: string,
    _userId: string,
  ): Promise<ApprovalPolicy> {
    try {
      const setting = await this.prisma.client.businessSetting.findUnique({
        where: { businessId },
        select: {
          aiAutonomyLevel: true,
          aiAlwaysRequireApproval: true,
          aiNeverRequireApproval: true,
          aiSpendingThreshold: true,
          aiActionSpendingLimits: true,
          aiMaxAutoExecutionsPerHour: true,
        },
      });

      // Count recent auto-executions for rate-limiting
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const recentCount = await this.prisma.client.aiExecutionLog.count({
        where: {
          businessId,
          success: true,
          createdAt: { gte: oneHourAgo },
        },
      });

      const autonomyLevel = (setting?.aiAutonomyLevel as ApprovalPolicy['autonomyLevel']) ?? 'supervised';

      return {
        autonomyLevel,
        alwaysRequireApproval: this.parseStringArray(
          setting?.aiAlwaysRequireApproval,
        ),
        neverRequireApproval: this.parseStringArray(
          setting?.aiNeverRequireApproval,
        ),
        spendingThreshold:
          setting?.aiSpendingThreshold != null
            ? Number(setting.aiSpendingThreshold)
            : DEFAULT_SPENDING_THRESHOLD,
        actionSpendingLimits: this.parseRecord(
          setting?.aiActionSpendingLimits,
        ),
        maxAutoExecutionsPerHour:
          setting?.aiMaxAutoExecutionsPerHour ?? 100,
        currentHourExecutionCount: recentCount,
      };
    } catch (err) {
      this.logger.warn(
        `[fetchApprovalPolicy] Falling back to the default policy for ${businessId}: ${(err as Error).message}`,
      );
      // Fallback policy
      return {
        autonomyLevel: 'supervised',
        alwaysRequireApproval: [],
        neverRequireApproval: [],
        spendingThreshold: DEFAULT_SPENDING_THRESHOLD,
        actionSpendingLimits: {},
        maxAutoExecutionsPerHour: 100,
        currentHourExecutionCount: 0,
      };
    }
  }

  /**
   * Check if the command parameters exceed configured spending limits.
   */
  private exceedsSpendingLimit(
    parameters: Record<string, unknown>,
    policy: ApprovalPolicy,
    actionKey: string,
  ): boolean {
    return this.recoveryDelegate.exceedsSpendingLimit(parameters, policy, actionKey);
  }

  /**
   * Extract a monetary value from command parameters.
   */
  private extractMonetaryValue(
    parameters: Record<string, unknown>,
  ): number | undefined {
    return this.recoveryDelegate.extractMonetaryValue(parameters);
  }

  /**
   * Map an action to its compensating (undo) action.
   */
  private getCompensatingAction(action: string): string | null {
    return this.recoveryDelegate.getCompensatingAction(action);
  }

  /**
   * Build rollback-specific parameters from the original command.
   */
  private buildRollbackParameters(
    command: ConnectorCommand,
  ): Record<string, unknown> {
    return this.recoveryDelegate.buildRollbackParameters(command);
  }

  /**
   * Describe result data for human-friendly summaries.
   */
  private describeResultData(data: unknown): string | null {
    return this.recoveryDelegate.describeResultData(data);
  }

  /**
   * Summarize a command for the approval notification payload.
   */
  private summarizeCommandForNotification(
    command: ConnectorCommand,
  ): string {
    return this.recoveryDelegate.summarizeCommandForNotification(command);
  }

  /**
   * Log a batch execution as a single aggregated audit record.
   */
  private async logBatchExecution(batch: BatchResult): Promise<void> {
    try {
      await (this.prisma.client as any).aiExecutionLog.create({
        data: {
          id: randomUUID(),
          businessId:
            batch.results[0]?.command.businessId ?? 'unknown',
          userId: batch.results[0]?.command.userId ?? 'unknown',
          traceId: batch.traceId,
          correlationId: batch.traceId,
          module: 'batch',
          action: 'execute_batch',
          parameters: JSON.stringify({
            totalCommands: batch.totalCommands,
            succeeded: batch.succeededCount,
            failed: batch.failedCount,
            stoppedEarly: batch.stoppedEarly,
          }),
          commandJson: JSON.stringify({
            traceId: batch.traceId,
            results: batch.results.map((r) => ({
              module: r.command.module,
              action: r.command.action,
              success: r.result.success,
              durationMs: r.durationMs,
            })),
          }),
          success: batch.failedCount === 0,
          resultData: JSON.stringify({
            summary: batch.summary,
            succeeded: batch.succeededCount,
            failed: batch.failedCount,
          }),
          errorMessage:
            batch.failedCount > 0
              ? `${batch.failedCount} command(s) failed`
              : null,
          executionTimeMs: batch.durationMs,
          rolledBack: batch.rolledBackCount > 0,
          startedAt: batch.results[0]?.startedAt ?? new Date(),
          finishedAt: new Date(
            (batch.results[0]?.startedAt ?? new Date()).getTime() +
              batch.durationMs,
          ),
          source: 'key_cortex',
        },
      });
    } catch (err: any) {
      this.logger.error(
        `[logBatchExecution] Failed: ${(err as Error).message}`,
      );
    }
  }

  // ─── JSON Parsing Helpers ───────────────────────────────────────────────────

  private parseStringArray(value: unknown): string[] {
    if (Array.isArray(value)) return value as string[];
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch (__nfErr) { logNonFatalError('key-cortex-executor.service', __nfErr);
        return value.split(',').map((s) => s.trim());
      }
    }
    return [];
  }

  private parseRecord(value: unknown): Record<string, number> {
    if (typeof value === 'object' && value !== null) {
      return value as Record<string, number>;
    }
    if (typeof value === 'string') {
      try {
        return JSON.parse(value) as Record<string, number>;
      } catch (__nfErr) { logNonFatalError('key-cortex-executor.service', __nfErr);
        return {};
      }
    }
    return {};
  }

  private generateTraceId(prefix = 'exec'): string {
    const ts = Date.now().toString(36);
    const rand = Math.random().toString(36).substring(2, 6);
    return `${prefix}_${ts}_${rand}`;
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
    return this.pipelineDelegate.executeApprovedAction(businessId, approvalId);
  }
}
