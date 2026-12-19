import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConnectorCommand, ConnectorResult } from '../key-cortex-connector.types';
import { EXECUTION_TIMEOUT_MS, type ApprovalPolicy } from '../key-cortex-executor.service';

export interface KeyCortexExecutorRecoveryHost {
  readonly logger: Logger;
  getCompensatingAction(action: string): string | null;
  buildRollbackParameters(command: ConnectorCommand): Record<string, unknown>;
  executeWithTimeout(command: ConnectorCommand, timeoutMs: number): Promise<ConnectorResult>;
  readonly eventEmitter: EventEmitter2;
  describeResultData(data: unknown): string | null;
  extractMonetaryValue(parameters: Record<string, unknown>): number | undefined;
}

export class KeyCortexExecutorRecoveryDelegate {
  constructor(private readonly host: KeyCortexExecutorRecoveryHost) {}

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
    const { command } = result;
    const startMs = Date.now();

    this.host.logger.log(
      `[rollback] Attempting rollback for ${command.module}.${command.action}`,
    );

    // Determine the compensating action
    const compensatingAction = this.host.getCompensatingAction(command.action);

    if (!compensatingAction) {
      this.host.logger.warn(
        `[rollback] No compensating action known for ${command.action}`,
      );
      return {
        success: false,
        error: `No rollback available for action "${command.action}"`,
        executionTimeMs: Date.now() - startMs,
        command,
      };
    }

    // Build rollback command
    const rollbackCommand: ConnectorCommand = {
      ...command,
      action: compensatingAction,
      parameters: this.host.buildRollbackParameters(command),
      correlationId: `${command.correlationId}_rollback`,
      timestamp: new Date(),
    };

    try {
      const rollbackResult = await this.host.executeWithTimeout(
        rollbackCommand,
        EXECUTION_TIMEOUT_MS,
      );

      this.host.logger.log(
        `[rollback] ${rollbackResult.success ? 'SUCCESS' : 'FAILED'} for ${command.module}.${command.action} in ${Date.now() - startMs}ms`,
      );

      // Emit rollback event
      this.host.eventEmitter.emit('key.cortex.execution.rollback', {
        originalCommand: command,
        rollbackCommand,
        result: rollbackResult,
        durationMs: Date.now() - startMs,
      });

      return rollbackResult;
    } catch (err: any) {
      this.host.logger.error(
        `[rollback] Rollback execution failed: ${(err as Error).message}`,
      );
      return {
        success: false,
        error: `Rollback failed: ${(err as Error).message}`,
        executionTimeMs: Date.now() - startMs,
        command: rollbackCommand,
      };
    }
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
    if (results.length === 0) {
      return 'No actions were executed.';
    }

    if (results.length === 1) {
      const r = results[0];
      if (r.success) {
        const dataDesc = this.host.describeResultData(r.data);
        return dataDesc
          ? `Done! ${dataDesc}`
          : `Action completed successfully.`;
      }
      if (r.error === 'Approval pending') {
        return 'Waiting for your approval before proceeding.';
      }
      return `Action failed: ${r.error ?? 'Unknown error'}`;
    }

    // ── Aggregate by (module, action) ────────────────────────────────────────
    const actionCounts = new Map<
      string,
      { success: number; failed: number; data: unknown[] }
    >();

    for (const r of results) {
      const key = `${r.command.module}.${r.command.action}`;
      const entry = actionCounts.get(key) ?? {
        success: 0,
        failed: 0,
        data: [],
      };
      if (r.success) {
        entry.success++;
        if (r.data) entry.data.push(r.data);
      } else {
        entry.failed++;
      }
      actionCounts.set(key, entry);
    }

    const parts: string[] = [];
    for (const [key, counts] of actionCounts) {
      const display = key.replace('.', ' ').replace(/_/g, ' ');
      if (counts.success > 0 && counts.failed === 0) {
        parts.push(
          counts.success === 1
            ? `${display} completed`
            : `${counts.success} ${display}s completed`,
        );
      } else if (counts.success > 0 && counts.failed > 0) {
        parts.push(
          `${counts.success} ${display}s completed, ${counts.failed} failed`,
        );
      } else {
        parts.push(
          counts.failed === 1
            ? `${display} failed`
            : `${counts.failed} ${display}s failed`,
        );
      }
    }

    const totalOk = results.filter((r) => r.success).length;
    const totalFail = results.length - totalOk;

    if (totalFail === 0) {
      return `All ${results.length} actions completed successfully. ${parts.join(', ')}.`;
    }

    if (totalOk === 0) {
      return `All ${results.length} actions failed. ${parts.join(', ')}.`;
    }

    return `${parts.join(', ')}.`;
  }

  /**
   * Check if the command parameters exceed configured spending limits.
   */
  exceedsSpendingLimit(
    parameters: Record<string, unknown>,
    policy: ApprovalPolicy,
    actionKey: string,
  ): boolean {
    // Extract monetary values from parameters
    const amount = this.host.extractMonetaryValue(parameters);
    if (amount === undefined) return false;

    // Check per-action spending limit
    const actionLimit = policy.actionSpendingLimits[actionKey];
    if (actionLimit !== undefined && amount > actionLimit) {
      this.host.logger.debug(
        `[exceedsSpendingLimit] Amount ${amount} exceeds action limit ${actionLimit}`,
      );
      return true;
    }

    // Check global spending threshold
    if (
      policy.spendingThreshold !== undefined &&
      amount > policy.spendingThreshold
    ) {
      this.host.logger.debug(
        `[exceedsSpendingLimit] Amount ${amount} exceeds threshold ${policy.spendingThreshold}`,
      );
      return true;
    }

    return false;
  }

  /**
   * Extract a monetary value from command parameters.
   */
  extractMonetaryValue(
    parameters: Record<string, unknown>,
  ): number | undefined {
    const moneyKeys = ['amount', 'price', 'total', 'value', 'cost', 'spend', 'budget'];
    for (const key of moneyKeys) {
      const val = parameters[key];
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const parsed = parseFloat(val.replace(/[$,]/g, ''));
        if (!isNaN(parsed)) return parsed;
      }
    }

    // Check nested items (e.g., invoice line items)
    const items = parameters.items;
    if (Array.isArray(items)) {
      return items.reduce((sum: number, item: unknown) => {
        if (typeof item === 'object' && item !== null) {
          const it = item as Record<string, unknown>;
          const amt =
            typeof it.amount === 'number'
              ? it.amount
              : typeof it.price === 'number'
                ? it.price
                : typeof it.total === 'number'
                  ? it.total
                  : 0;
          return sum + amt;
        }
        return sum;
      }, 0);
    }

    return undefined;
  }

  /**
   * Map an action to its compensating (undo) action.
   */
  getCompensatingAction(action: string): string | null {
    const compensations: Record<string, string> = {
      // CRM
      create_contact: 'delete_contact',
      update_contact: 'revert_contact_update',
      add_task: 'delete_task',
      // Commerce
      create_invoice: 'void_invoice',
      create_quote: 'delete_quote',
      create_order: 'cancel_order',
      create_product: 'delete_product',
      apply_discount: 'remove_discount',
      // Bookings
      create_appointment: 'cancel_appointment',
      // Content
      create_campaign: 'delete_campaign',
      schedule_post: 'unschedule_post',
      publish_post: 'unpublish_post',
      // Communications
      send_email: 'cancel_email',
      send_sms: 'cancel_sms',
      send_campaign: 'cancel_campaign',
      // Flow
      create_flow: 'delete_flow',
      enable_flow: 'disable_flow',
      // Projects
      create_project: 'delete_project',
      create_project_task: 'delete_project_task',
      // Notifications
      send_notification: 'cancel_notification',
      // Generic
      update: 'revert_update',
      create: 'delete',
      add: 'remove',
      assign: 'unassign',
      enable: 'disable',
      activate: 'deactivate',
    };

    // Direct match
    if (compensations[action]) {
      return compensations[action];
    }

    // Prefix-based match
    for (const [prefix, compensation] of Object.entries(compensations)) {
      if (action.startsWith(prefix)) {
        return action.replace(prefix, compensation);
      }
    }

    return null;
  }

  /**
   * Build rollback-specific parameters from the original command.
   */
  buildRollbackParameters(
    command: ConnectorCommand,
  ): Record<string, unknown> {
    const params: Record<string, unknown> = { ...command.parameters };

    // If the original result produced an ID, use it for rollback
    if (params.id) {
      params.targetId = params.id;
    }
    if (params.contactId) {
      params.targetId = params.contactId;
    }
    if (params.invoiceId) {
      params.targetId = params.invoiceId;
    }
    if (params.taskId) {
      params.targetId = params.taskId;
    }
    if (params.appointmentId) {
      params.targetId = params.appointmentId;
    }

    // Include the original action for context
    params._originalAction = command.action;
    params._rollbackReason = 'execution_failure';

    return params;
  }

  /**
   * Describe result data for human-friendly summaries.
   */
  describeResultData(data: unknown): string | null {
    if (!data) return null;

    try {
      const d = data as Record<string, unknown>;

      if (d.name && typeof d.name === 'string') {
        return `"${d.name}" was created successfully.`;
      }
      if (d.title && typeof d.title === 'string') {
        return `"${d.title}" was created successfully.`;
      }
      if (d.id && typeof d.id === 'string') {
        return `Record ${d.id} was created.`;
      }
      if (d.contactId && typeof d.contactId === 'string') {
        return `Contact ${d.contactId} updated.`;
      }
      if (d.invoiceId && typeof d.invoiceId === 'string') {
        return `Invoice ${d.invoiceId} processed.`;
      }
      if (d.email && typeof d.email === 'string') {
        return `Email sent to ${d.email}.`;
      }
      if (d.count && typeof d.count === 'number') {
        return `${d.count} item(s) affected.`;
      }
      if (d.message && typeof d.message === 'string') {
        return d.message;
      }

      return null;
    } catch (__nfErr) { logNonFatalError('key-cortex-executor.service', __nfErr);
      return null;
    }
  }

  /**
   * Summarize a command for the approval notification payload.
   */
  summarizeCommandForNotification(
    command: ConnectorCommand,
  ): string {
    const actionDisplay = command.action.replace(/_/g, ' ');
    const moduleDisplay = command.module;
    const paramHighlights: string[] = [];

    const p = command.parameters;
    if (p.name) paramHighlights.push(`name: ${p.name}`);
    if (p.title) paramHighlights.push(`title: ${p.title}`);
    if (p.amount) paramHighlights.push(`amount: $${p.amount}`);
    if (p.email) paramHighlights.push(`to: ${p.email}`);
    if (p.contactName || p.customerName)
      paramHighlights.push(`for: ${p.contactName ?? p.customerName}`);

    const paramStr =
      paramHighlights.length > 0
        ? ` (${paramHighlights.join(', ')})`
        : '';

    return `${moduleDisplay}: ${actionDisplay}${paramStr}`;
  }
}
