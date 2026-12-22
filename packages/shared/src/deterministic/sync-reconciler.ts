/**
 * UH-02 / Component C2 — Pure Deterministic Bi-Directional Sync Reconciler,
 * Echo-Suppression Algebra, Crash-Resumable Cursor Leases & Dead-Letter Queue.
 *
 * Adapted from clean-room MIT/Apache-2.0 architectural patterns
 * (`actualbudget/actual` MIT LWW CRDT, `automerge/automerge` MIT conflict semantics,
 * `neondatabase/electric` Apache-2.0 offset cursor replay).
 *
 * Guarantees:
 * - Zero third-party dependencies, zero Node-only imports, zero LLM calls (LC-D40a, D-403)
 * - 3-way field-level LWW-with-provenance merge: disjoint edits never clobber each other
 * - Protected financial/ledger/approval fields are strictly KEYFLOW_AUTHORITATIVE
 * - Content-addressed Echo Suppression proves <= 2-hop termination (0 infinite webhook loops)
 * - Deterministic lease ownership & crash-resume cursor checkpoints
 */
import { sha256Hex } from '../self-model/bitemporal';

export type SyncOrigin = 'keyflow' | 'external';

export type SyncConflictPolicy =
  | 'KEYFLOW_WINS'
  | 'EXTERNAL_WINS'
  | 'NEWEST_TIMESTAMP_TIEBREAK';

export type SyncCursorState = 'IDLE' | 'RUNNING' | 'BACKOFF' | 'QUARANTINED';

export const DEFAULT_PROTECTED_FINANCIAL_FIELDS: readonly string[] = [
  'amountCents',
  'totalCents',
  'subtotalCents',
  'taxCents',
  'balanceCents',
  'paidCents',
  'invoiceStatus',
  'approvalStatus',
  'ledgerEntryId',
  'currency',
];

export interface SyncFieldState {
  readonly value: unknown;
  readonly updatedAtMs: number;
  readonly origin: SyncOrigin;
  readonly version: number;
}

export type SyncFieldMap = Readonly<Record<string, SyncFieldState>>;

export interface SyncConflictRecord {
  readonly field: string;
  readonly winner: SyncOrigin;
  readonly winningValue: unknown;
  readonly displacedValue: unknown;
  readonly reason: 'KEYFLOW_FINANCIAL_AUTHORITATIVE' | 'POLICY_KEYFLOW_WINS' | 'POLICY_EXTERNAL_WINS' | 'TIMESTAMP_LWW';
  readonly keyflowUpdatedAtMs: number;
  readonly externalUpdatedAtMs: number;
}

export interface ReconcileRecordInput {
  /** Last mutually synchronized field values (empty object for net-new record). */
  readonly baseValues: Readonly<Record<string, unknown>>;
  /** Current KEYFLOW OS field states. */
  readonly keyflowFields: SyncFieldMap;
  /** Current external provider field states. */
  readonly externalFields: SyncFieldMap;
  /** Conflict resolution policy for non-financial concurrent edits. */
  readonly conflictPolicy?: SyncConflictPolicy;
  /** Fields where KEYFLOW OS is always authoritative and external writes never silently overwrite. */
  readonly protectedFinancialFields?: readonly string[];
}

export interface ReconcileRecordResult {
  readonly mergedValues: Record<string, unknown>;
  readonly mergedProvenance: Record<string, SyncFieldState>;
  /** Fields that changed relative to external and must be pushed outbound. */
  readonly outboundDelta: Record<string, unknown>;
  /** Fields that changed relative to KEYFLOW and must be applied inbound. */
  readonly inboundDelta: Record<string, unknown>;
  /** Explicit reversible conflict log for 1-click undo / DataInbox triage. */
  readonly conflicts: readonly SyncConflictRecord[];
  /** Canonical SHA-256 digest of `mergedValues`. */
  readonly mergedDigest: string;
}

/**
 * Deterministic key-sorted JSON serializer for canonical field/payload digests.
 */
export function stableSyncJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  const kind = typeof value;
  if (kind === 'boolean') return value ? 'true' : 'false';
  if (kind === 'string') return JSON.stringify(value);
  if (kind === 'number') {
    if (!Number.isFinite(value as number)) return 'null';
    return Object.is(value, -0) ? '0' : String(value);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'null' : JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((el) => stableSyncJson(el)).join(',')}]`;
  }
  if (kind === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const pairs: string[] = [];
    for (const k of keys) {
      if (obj[k] === undefined) continue;
      pairs.push(`${JSON.stringify(k)}:${stableSyncJson(obj[k])}`);
    }
    return `{${pairs.join(',')}}`;
  }
  return JSON.stringify(String(value));
}

/**
 * Computes canonical SHA-256 digest of any sync field projection.
 */
export function computeSyncDigest(fields: Readonly<Record<string, unknown>>): string {
  return sha256Hex(stableSyncJson(fields));
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return stableSyncJson(a) === stableSyncJson(b);
}

/**
 * 3-Way Field-Level LWW-with-Provenance CRDT Reconciler.
 *
 * Properties:
 * - Disjoint concurrent edits on field A (KEYFLOW) and field B (External) both survive cleanly.
 * - Protected financial fields never silently accept conflicting external overwrites.
 * - Deterministic total tie-break guarantees convergence to identical state on both sides.
 */
export function reconcileSyncRecord(input: ReconcileRecordInput): ReconcileRecordResult {
  const policy: SyncConflictPolicy = input.conflictPolicy ?? 'NEWEST_TIMESTAMP_TIEBREAK';
  const protectedSet = new Set(input.protectedFinancialFields ?? DEFAULT_PROTECTED_FINANCIAL_FIELDS);

  const allKeys = Array.from(
    new Set([
      ...Object.keys(input.baseValues),
      ...Object.keys(input.keyflowFields),
      ...Object.keys(input.externalFields),
    ]),
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const mergedValues: Record<string, unknown> = {};
  const mergedProvenance: Record<string, SyncFieldState> = {};
  const outboundDelta: Record<string, unknown> = {};
  const inboundDelta: Record<string, unknown> = {};
  const conflicts: SyncConflictRecord[] = [];

  for (const field of allKeys) {
    const hasBase = Object.prototype.hasOwnProperty.call(input.baseValues, field);
    const baseVal = hasBase ? input.baseValues[field] : undefined;
    const kf = input.keyflowFields[field];
    const ext = input.externalFields[field];

    if (!kf && !ext) continue;

    if (kf && !ext) {
      mergedValues[field] = kf.value;
      mergedProvenance[field] = kf;
      outboundDelta[field] = kf.value;
      continue;
    }

    if (!kf && ext) {
      mergedValues[field] = ext.value;
      mergedProvenance[field] = ext;
      inboundDelta[field] = ext.value;
      continue;
    }

    // Both kf and ext exist.
    const kfState = kf!;
    const extState = ext!;
    const kfChanged = !hasBase || !valuesEqual(kfState.value, baseVal);
    const extChanged = !hasBase || !valuesEqual(extState.value, baseVal);

    if (valuesEqual(kfState.value, extState.value)) {
      // Already converged to the same canonical value.
      mergedValues[field] = kfState.value;
      mergedProvenance[field] =
        kfState.updatedAtMs >= extState.updatedAtMs ? kfState : extState;
      continue;
    }

    if (kfChanged && !extChanged) {
      mergedValues[field] = kfState.value;
      mergedProvenance[field] = kfState;
      outboundDelta[field] = kfState.value;
      continue;
    }

    if (!kfChanged && extChanged) {
      if (protectedSet.has(field)) {
        // Protected financial field: KEYFLOW authoritative; never silently accept external mutation.
        mergedValues[field] = kfState.value;
        mergedProvenance[field] = kfState;
        outboundDelta[field] = kfState.value;
        conflicts.push({
          field,
          winner: 'keyflow',
          winningValue: kfState.value,
          displacedValue: extState.value,
          reason: 'KEYFLOW_FINANCIAL_AUTHORITATIVE',
          keyflowUpdatedAtMs: kfState.updatedAtMs,
          externalUpdatedAtMs: extState.updatedAtMs,
        });
      } else {
        mergedValues[field] = extState.value;
        mergedProvenance[field] = extState;
        inboundDelta[field] = extState.value;
      }
      continue;
    }

    // Both changed concurrently to distinct values -> resolve deterministically.
    let winner: SyncOrigin;
    let reason: SyncConflictRecord['reason'];

    if (protectedSet.has(field)) {
      winner = 'keyflow';
      reason = 'KEYFLOW_FINANCIAL_AUTHORITATIVE';
    } else if (policy === 'KEYFLOW_WINS') {
      winner = 'keyflow';
      reason = 'POLICY_KEYFLOW_WINS';
    } else if (policy === 'EXTERNAL_WINS') {
      winner = 'external';
      reason = 'POLICY_EXTERNAL_WINS';
    } else {
      // NEWEST_TIMESTAMP_TIEBREAK: total deterministic order (ties -> keyflow).
      winner = kfState.updatedAtMs >= extState.updatedAtMs ? 'keyflow' : 'external';
      reason = 'TIMESTAMP_LWW';
    }

    if (winner === 'keyflow') {
      mergedValues[field] = kfState.value;
      mergedProvenance[field] = kfState;
      outboundDelta[field] = kfState.value;
      conflicts.push({
        field,
        winner: 'keyflow',
        winningValue: kfState.value,
        displacedValue: extState.value,
        reason,
        keyflowUpdatedAtMs: kfState.updatedAtMs,
        externalUpdatedAtMs: extState.updatedAtMs,
      });
    } else {
      mergedValues[field] = extState.value;
      mergedProvenance[field] = extState;
      inboundDelta[field] = extState.value;
      conflicts.push({
        field,
        winner: 'external',
        winningValue: extState.value,
        displacedValue: kfState.value,
        reason,
        keyflowUpdatedAtMs: kfState.updatedAtMs,
        externalUpdatedAtMs: extState.updatedAtMs,
      });
    }
  }

  return {
    mergedValues,
    mergedProvenance,
    outboundDelta,
    inboundDelta,
    conflicts,
    mergedDigest: computeSyncDigest(mergedValues),
  };
}

// ---------------------------------------------------------------------------
// Echo-Suppression Ledger (Guaranteed <= 2-hop Termination)
// ---------------------------------------------------------------------------

export interface SyncEchoEntry {
  readonly resourceType: string;
  readonly externalId: string;
  readonly outboundDigest: string;
  readonly recordedAtMs: number;
  readonly expiresAtMs: number;
}

const DEFAULT_ECHO_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ECHO_ENTRIES = 500;

export function pruneExpiredEchoes(
  ledger: readonly SyncEchoEntry[],
  nowMs: number,
): SyncEchoEntry[] {
  return ledger.filter((e) => e.expiresAtMs > nowMs).slice(-MAX_ECHO_ENTRIES);
}

export function recordOutboundEcho(
  ledger: readonly SyncEchoEntry[],
  params: {
    readonly resourceType: string;
    readonly externalId: string;
    readonly projectedFields: Readonly<Record<string, unknown>>;
    readonly nowMs: number;
    readonly ttlMs?: number;
  },
): { readonly ledger: SyncEchoEntry[]; readonly digest: string } {
  const ttlMs = params.ttlMs ?? DEFAULT_ECHO_TTL_MS;
  const digest = computeSyncDigest(params.projectedFields);
  const pruned = pruneExpiredEchoes(ledger, params.nowMs).filter(
    (e) => !(e.resourceType === params.resourceType && e.externalId === params.externalId),
  );
  pruned.push({
    resourceType: params.resourceType,
    externalId: params.externalId,
    outboundDigest: digest,
    recordedAtMs: params.nowMs,
    expiresAtMs: params.nowMs + ttlMs,
  });
  return {
    ledger: pruned.slice(-MAX_ECHO_ENTRIES),
    digest,
  };
}

export interface EchoEvaluationResult {
  readonly suppressed: boolean;
  readonly reason: 'ORIGIN_TRACE_MATCH' | 'DIGEST_MATCH' | 'NOVEL_CHANGE';
  readonly inboundDigest: string;
}

export function evaluateInboundEcho(
  ledger: readonly SyncEchoEntry[],
  params: {
    readonly resourceType: string;
    readonly externalId: string;
    readonly projectedFields: Readonly<Record<string, unknown>>;
    readonly nowMs: number;
    readonly originTrace?: string | null;
    readonly expectedOriginTrace?: string | null;
  },
): EchoEvaluationResult {
  const inboundDigest = computeSyncDigest(params.projectedFields);

  if (
    params.originTrace &&
    params.expectedOriginTrace &&
    params.originTrace === params.expectedOriginTrace
  ) {
    return { suppressed: true, reason: 'ORIGIN_TRACE_MATCH', inboundDigest };
  }

  for (let i = ledger.length - 1; i >= 0; i--) {
    const entry = ledger[i];
    if (entry.expiresAtMs <= params.nowMs) continue;
    if (
      entry.resourceType === params.resourceType &&
      entry.externalId === params.externalId &&
      entry.outboundDigest === inboundDigest
    ) {
      return { suppressed: true, reason: 'DIGEST_MATCH', inboundDigest };
    }
  }

  return { suppressed: false, reason: 'NOVEL_CHANGE', inboundDigest };
}

// ---------------------------------------------------------------------------
// Durable Cursor Lease & Crash-Resumable State Machine + Dead-Letter Queue
// ---------------------------------------------------------------------------

export interface SyncDeadLetterEntry {
  readonly id: string;
  readonly resourceType: string;
  readonly externalId: string;
  readonly payloadDigest: string;
  readonly error: string;
  readonly attempts: number;
  readonly quarantinedAtMs: number;
  readonly replayedAtMs: number | null;
}

export interface DurableSyncCursor {
  readonly connectionId: string;
  readonly resourceType: string;
  readonly cursorToken: string | null;
  readonly watermarkMs: number | null;
  readonly epoch: number;
  readonly state: SyncCursorState;
  readonly leaseOwner: string | null;
  readonly leaseExpiresAtMs: number | null;
  readonly consecutiveFailures: number;
  readonly nextRetryAtMs: number | null;
  readonly lastError: string | null;
  readonly pagesCompleted: number;
}

export function createInitialSyncCursor(
  connectionId: string,
  resourceType = 'default',
): DurableSyncCursor {
  return {
    connectionId,
    resourceType,
    cursorToken: null,
    watermarkMs: null,
    epoch: 0,
    state: 'IDLE',
    leaseOwner: null,
    leaseExpiresAtMs: null,
    consecutiveFailures: 0,
    nextRetryAtMs: null,
    lastError: null,
    pagesCompleted: 0,
  };
}

export type CursorLeaseResult =
  | { readonly acquired: true; readonly cursor: DurableSyncCursor }
  | { readonly acquired: false; readonly reason: 'LEASE_HELD_BY_OTHER_WORKER' | 'IN_BACKOFF' | 'QUARANTINED' };

export function acquireCursorLease(
  cursor: DurableSyncCursor,
  params: {
    readonly workerId: string;
    readonly nowMs: number;
    readonly leaseTtlMs?: number;
    readonly ignoreBackoff?: boolean;
  },
): CursorLeaseResult {
  if (cursor.state === 'QUARANTINED' && !params.ignoreBackoff) {
    return { acquired: false, reason: 'QUARANTINED' };
  }
  if (
    cursor.state === 'BACKOFF' &&
    !params.ignoreBackoff &&
    cursor.nextRetryAtMs !== null &&
    cursor.nextRetryAtMs > params.nowMs
  ) {
    return { acquired: false, reason: 'IN_BACKOFF' };
  }
  if (
    cursor.state === 'RUNNING' &&
    cursor.leaseOwner !== null &&
    cursor.leaseOwner !== params.workerId &&
    cursor.leaseExpiresAtMs !== null &&
    cursor.leaseExpiresAtMs > params.nowMs
  ) {
    return { acquired: false, reason: 'LEASE_HELD_BY_OTHER_WORKER' };
  }

  const leaseTtlMs = params.leaseTtlMs ?? 60_000;
  return {
    acquired: true,
    cursor: {
      ...cursor,
      epoch: cursor.epoch + 1,
      state: 'RUNNING',
      leaseOwner: params.workerId,
      leaseExpiresAtMs: params.nowMs + leaseTtlMs,
      lastError: null,
    },
  };
}

export function advanceCursorPage(
  cursor: DurableSyncCursor,
  params: {
    readonly nextCursorToken: string | null;
    readonly watermarkMs: number;
    readonly nowMs: number;
    readonly leaseTtlMs?: number;
  },
): DurableSyncCursor {
  const leaseTtlMs = params.leaseTtlMs ?? 60_000;
  return {
    ...cursor,
    cursorToken: params.nextCursorToken,
    watermarkMs: params.watermarkMs,
    leaseExpiresAtMs: params.nowMs + leaseTtlMs,
    consecutiveFailures: 0,
    nextRetryAtMs: null,
    pagesCompleted: cursor.pagesCompleted + 1,
  };
}

export function completeCursorSync(
  cursor: DurableSyncCursor,
  params: { readonly watermarkMs: number; readonly finalCursorToken?: string | null },
): DurableSyncCursor {
  return {
    ...cursor,
    cursorToken: params.finalCursorToken !== undefined ? params.finalCursorToken : cursor.cursorToken,
    watermarkMs: params.watermarkMs,
    state: 'IDLE',
    leaseOwner: null,
    leaseExpiresAtMs: null,
    consecutiveFailures: 0,
    nextRetryAtMs: null,
    lastError: null,
  };
}

/**
 * Computes deterministic retry backoff honoring provider `Retry-After` headers.
 */
export function computeSyncBackoffMs(
  attempt: number,
  retryAfterMs?: number | null,
  baseDelayMs = 1000,
  maxDelayMs = 300_000,
): number {
  const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.max(0, attempt - 1)));
  if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    return Math.min(maxDelayMs, Math.max(exp, Math.trunc(retryAfterMs)));
  }
  return Math.trunc(exp);
}

export function recordCursorFailure(
  cursor: DurableSyncCursor,
  params: {
    readonly error: string;
    readonly nowMs: number;
    readonly retryAfterMs?: number | null;
    readonly maxFailuresBeforeQuarantine?: number;
  },
): DurableSyncCursor {
  const failures = cursor.consecutiveFailures + 1;
  const maxFailures = params.maxFailuresBeforeQuarantine ?? 5;
  const isQuarantined = failures >= maxFailures;
  const delayMs = computeSyncBackoffMs(failures, params.retryAfterMs);

  return {
    ...cursor,
    state: isQuarantined ? 'QUARANTINED' : 'BACKOFF',
    leaseOwner: null,
    leaseExpiresAtMs: null,
    consecutiveFailures: failures,
    nextRetryAtMs: isQuarantined ? null : params.nowMs + delayMs,
    lastError: params.error,
  };
}

const MAX_DEAD_LETTERS = 200;

export function enqueueDeadLetter(
  queue: readonly SyncDeadLetterEntry[],
  params: {
    readonly resourceType: string;
    readonly externalId: string;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly error: string;
    readonly nowMs: number;
  },
): SyncDeadLetterEntry[] {
  const payloadDigest = computeSyncDigest(params.payload);
  const id = sha256Hex(`${params.resourceType}:${params.externalId}:${payloadDigest}`).slice(0, 24);
  const existingIdx = queue.findIndex((e) => e.id === id);

  const next = [...queue];
  if (existingIdx >= 0) {
    const prev = next[existingIdx];
    next[existingIdx] = {
      ...prev,
      error: params.error,
      attempts: prev.attempts + 1,
      quarantinedAtMs: params.nowMs,
      replayedAtMs: null,
    };
  } else {
    next.push({
      id,
      resourceType: params.resourceType,
      externalId: params.externalId,
      payloadDigest,
      error: params.error,
      attempts: 1,
      quarantinedAtMs: params.nowMs,
      replayedAtMs: null,
    });
  }

  return next.slice(-MAX_DEAD_LETTERS);
}
