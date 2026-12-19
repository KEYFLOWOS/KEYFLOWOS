import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { sha256Hex } from '@keyflow/shared';

export interface ConstitutionalAuditEntry {
  readonly sequence: number;
  readonly eventType: string;
  readonly action: string;
  readonly businessId: string;
  readonly actorId: string;
  readonly subjectType: string;
  readonly subjectId: string;
  readonly recordedAt: string;
  readonly prevHash: string;
  readonly entryHash: string;
}

export interface ConstitutionalAuditSummary {
  readonly active: boolean;
  readonly totalObserved: number;
  readonly bufferedCount: number;
  readonly byEventType: Record<string, number>;
  readonly lastEventAt: string | null;
  readonly headHash: string;
  readonly hashChainValid: boolean;
}

const MAX_AUDIT_BUFFER = 500;
const GENESIS_HASH = '0'.repeat(64);
const GOVERNANCE_EVENT_TYPES = new Set([
  'GOVERNANCE_DECISION',
  'ACTION_EXECUTED',
  'CONSTITUTIONAL_VIOLATION',
  'APPROVAL_REQUIRED',
  'EXECUTION_ROLLBACK',
]);

/**
 * Live Constitutional Governance Audit Listener (Wave D).
 *
 * Subscribes to EventEmitter2 governance events (`business_event.created` filtered for
 * GOVERNANCE_DECISION / ACTION_EXECUTED / CONSTITUTIONAL_VIOLATION, plus direct
 * `GOVERNANCE_DECISION`, `ACTION_EXECUTED`, `key.cortex.approval.required`, and
 * `key.cortex.execution.rollback` channels) and maintains a bounded, tamper-evident
 * SHA-256 hash-chained audit ring.
 */
@Injectable()
export class ConstitutionalAuditListenerService {
  private readonly logger = new Logger(ConstitutionalAuditListenerService.name);

  private readonly entries: ConstitutionalAuditEntry[] = [];
  private readonly countsByType = new Map<string, number>();
  private sequence = 0;
  private headHash = GENESIS_HASH;
  private lastEventAt: string | null = null;

  @OnEvent('business_event.created')
  handleBusinessEventCreated(payload: Record<string, unknown> | null | undefined): void {
    if (!payload || typeof payload !== 'object') return;
    const eventType = typeof payload.eventType === 'string' ? payload.eventType : '';
    if (!GOVERNANCE_EVENT_TYPES.has(eventType)) return;
    this.recordEvent({
      eventType,
      action: typeof payload.action === 'string' ? payload.action : 'recorded',
      businessId: typeof payload.businessId === 'string' ? payload.businessId : 'platform',
      actorId: typeof payload.actorId === 'string' ? payload.actorId : 'unknown',
      subjectType: typeof payload.subjectType === 'string' ? payload.subjectType : 'governance',
      subjectId: typeof payload.subjectId === 'string' ? payload.subjectId : 'unknown',
    });
  }

  @OnEvent('GOVERNANCE_DECISION')
  handleGovernanceDecision(payload: Record<string, unknown> | null | undefined): void {
    this.recordRawChannel('GOVERNANCE_DECISION', payload);
  }

  @OnEvent('ACTION_EXECUTED')
  handleActionExecuted(payload: Record<string, unknown> | null | undefined): void {
    this.recordRawChannel('ACTION_EXECUTED', payload);
  }

  @OnEvent('key.cortex.approval.required')
  handleApprovalRequired(payload: Record<string, unknown> | null | undefined): void {
    this.recordRawChannel('APPROVAL_REQUIRED', payload);
  }

  @OnEvent('key.cortex.execution.rollback')
  handleExecutionRollback(payload: Record<string, unknown> | null | undefined): void {
    this.recordRawChannel('EXECUTION_ROLLBACK', payload);
  }

  private recordRawChannel(eventType: string, payload: Record<string, unknown> | null | undefined): void {
    const p = payload && typeof payload === 'object' ? payload : {};
    this.recordEvent({
      eventType,
      action: typeof p.action === 'string' ? p.action : eventType.toLowerCase(),
      businessId: typeof p.businessId === 'string' ? p.businessId : 'platform',
      actorId: typeof p.actorId === 'string' ? p.actorId : 'key_ai',
      subjectType: typeof p.subjectType === 'string' ? p.subjectType : 'key_governance',
      subjectId: typeof p.subjectId === 'string' ? p.subjectId : String(p.proposalId ?? p.executionId ?? 'unknown'),
    });
  }

  recordEvent(input: {
    eventType: string;
    action: string;
    businessId: string;
    actorId: string;
    subjectType: string;
    subjectId: string;
    recordedAt?: string;
  }): ConstitutionalAuditEntry {
    this.sequence += 1;
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    const prevHash = this.headHash;
    const canonical = JSON.stringify({
      sequence: this.sequence,
      eventType: input.eventType,
      action: input.action,
      businessId: input.businessId,
      actorId: input.actorId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      recordedAt,
      prevHash,
    });
    const entryHash = sha256Hex(canonical);
    const entry: ConstitutionalAuditEntry = Object.freeze({
      sequence: this.sequence,
      eventType: input.eventType,
      action: input.action,
      businessId: input.businessId,
      actorId: input.actorId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      recordedAt,
      prevHash,
      entryHash,
    });

    this.entries.push(entry);
    if (this.entries.length > MAX_AUDIT_BUFFER) {
      this.entries.shift();
    }
    this.headHash = entryHash;
    this.lastEventAt = recordedAt;
    this.countsByType.set(input.eventType, (this.countsByType.get(input.eventType) ?? 0) + 1);
    if (input.eventType === 'CONSTITUTIONAL_VIOLATION') {
      this.logger.warn(
        `[ConstitutionalAudit] violation observed seq=${entry.sequence} subject=${entry.subjectType}:${entry.subjectId}`,
      );
    }
    return entry;
  }

  verifyHashChain(): boolean {
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (i > 0 && e.prevHash !== this.entries[i - 1].entryHash) {
        return false;
      }
      const recomputed = sha256Hex(
        JSON.stringify({
          sequence: e.sequence,
          eventType: e.eventType,
          action: e.action,
          businessId: e.businessId,
          actorId: e.actorId,
          subjectType: e.subjectType,
          subjectId: e.subjectId,
          recordedAt: e.recordedAt,
          prevHash: e.prevHash,
        }),
      );
      if (recomputed !== e.entryHash) {
        return false;
      }
    }
    return true;
  }

  getAuditSummary(): ConstitutionalAuditSummary {
    const byEventType: Record<string, number> = {};
    for (const [k, v] of this.countsByType.entries()) {
      byEventType[k] = v;
    }
    return {
      active: true,
      totalObserved: this.sequence,
      bufferedCount: this.entries.length,
      byEventType,
      lastEventAt: this.lastEventAt,
      headHash: this.headHash,
      hashChainValid: this.verifyHashChain(),
    };
  }

  getRecentEvents(limit = 25): readonly ConstitutionalAuditEntry[] {
    const safeLimit = Math.min(Math.max(1, limit), MAX_AUDIT_BUFFER);
    return this.entries.slice(-safeLimit).reverse();
  }
}
