/**
 * Computational Capability Atlas — Engine E02 (CCA-002, MECH:M04, Zero-AI).
 *
 * Transactional Outbox, Durable Saga Execution & Universal Idempotency Kernel:
 *   1. Deterministic canonical JSON fingerprint (zero external crypto dependencies)
 *   2. Universal Idempotency Guard with payload-conflict rejection
 *   3. Durable Saga Runner with step checkpointing, crash-resume (zero duplicate step execution),
 *      and reverse-order LIFO compensation on failure
 *   4. Transactional Outbox Coordinator with deterministic retry backoff and dead-letter routing
 *
 * Zero third-party dependencies. Zero LLM calls.
 */

import { computeExponentialBackoffMs } from './circuit-breaker';

// ============================================================================
// Deterministic Canonical JSON Fingerprint (Zero-Dep FNV-1a 64-bit hex)
// ============================================================================

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(record[k])}`).join(',')}}`;
}

export function canonicalJsonFingerprint(value: unknown): string {
  const input = canonicalize(value);
  // Dual 32-bit FNV-1a for a fast, deterministic 16-hex-char fingerprint across runtimes
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xffff;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

// ============================================================================
// Universal Idempotency Guard
// ============================================================================

export type IdempotencyRecordStatus = 'pending' | 'completed' | 'failed';

export interface IdempotencyRecord<T = unknown> {
  readonly businessId: string;
  readonly idempotencyKey: string;
  readonly status: IdempotencyRecordStatus;
  readonly requestHash: string;
  readonly response?: T;
  readonly error?: string;
}

export interface IdempotencyStorePort {
  find(businessId: string, idempotencyKey: string): Promise<IdempotencyRecord | null>;
  claim(record: IdempotencyRecord): Promise<{ acquired: boolean; existing?: IdempotencyRecord }>;
  complete(businessId: string, idempotencyKey: string, response: unknown): Promise<void>;
  fail(businessId: string, idempotencyKey: string, error: string): Promise<void>;
}

export class IdempotencyConflictError extends Error {
  readonly code: 'IDEMPOTENCY_PAYLOAD_CONFLICT' | 'IDEMPOTENCY_IN_FLIGHT';
  readonly businessId: string;
  readonly idempotencyKey: string;

  constructor(
    code: 'IDEMPOTENCY_PAYLOAD_CONFLICT' | 'IDEMPOTENCY_IN_FLIGHT',
    businessId: string,
    idempotencyKey: string,
    message: string,
  ) {
    super(message);
    this.name = 'IdempotencyConflictError';
    this.code = code;
    this.businessId = businessId;
    this.idempotencyKey = idempotencyKey;
  }
}

export interface IdempotentExecutionResult<T> {
  readonly replayed: boolean;
  readonly requestHash: string;
  readonly response: T;
}

export async function executeIdempotent<T>(params: {
  readonly store: IdempotencyStorePort;
  readonly businessId: string;
  readonly idempotencyKey: string;
  readonly payload: unknown;
  readonly handler: () => Promise<T>;
}): Promise<IdempotentExecutionResult<T>> {
  const { store, businessId, payload, handler } = params;
  const key = params.idempotencyKey.trim();
  if (!businessId || !businessId.trim()) {
    throw new Error('executeIdempotent requires a non-empty businessId');
  }
  if (!key) {
    throw new Error('executeIdempotent requires a non-empty idempotencyKey');
  }

  const requestHash = canonicalJsonFingerprint(payload);
  const claimed = await store.claim({
    businessId,
    idempotencyKey: key,
    status: 'pending',
    requestHash,
  });

  if (!claimed.acquired) {
    const existing = claimed.existing ?? (await store.find(businessId, key));
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new IdempotencyConflictError(
          'IDEMPOTENCY_PAYLOAD_CONFLICT',
          businessId,
          key,
          `Idempotency key "${key}" was already used with a different payload hash`,
        );
      }
      if (existing.status === 'completed') {
        return {
          replayed: true,
          requestHash,
          response: existing.response as T,
        };
      }
      if (existing.status === 'pending') {
        throw new IdempotencyConflictError(
          'IDEMPOTENCY_IN_FLIGHT',
          businessId,
          key,
          `Idempotency key "${key}" is currently in flight`,
        );
      }
      throw new Error(existing.error ?? `Prior idempotent execution failed for key "${key}"`);
    }
    throw new IdempotencyConflictError(
      'IDEMPOTENCY_IN_FLIGHT',
      businessId,
      key,
      `Idempotency claim for key "${key}" was not acquired and no completed record is visible; refusing unguarded execution`,
    );
  }

  try {
    const response = await handler();
    await store.complete(businessId, key, response);
    return { replayed: false, requestHash, response };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await store.fail(businessId, key, msg);
    throw err;
  }
}

// ============================================================================
// Durable Saga Execution Engine (Crash-Resume + LIFO Compensation)
// ============================================================================

export type SagaStatus = 'running' | 'completed' | 'failed' | 'compensated';
export type SagaStepStatus = 'pending' | 'completed' | 'failed' | 'compensated';

export interface SagaStepCheckpoint {
  readonly stepIndex: number;
  readonly stepName: string;
  readonly status: SagaStepStatus;
  readonly output?: unknown;
  readonly error?: string;
}

export interface SagaRecord {
  readonly id: string;
  readonly businessId: string;
  readonly sagaType: string;
  readonly status: SagaStatus;
  readonly steps: SagaStepCheckpoint[];
}

export interface SagaStorePort {
  getOrCreateSaga(params: {
    readonly sagaId: string;
    readonly businessId: string;
    readonly sagaType: string;
  }): Promise<SagaRecord>;
  recordStepCompleted(sagaId: string, stepIndex: number, stepName: string, output: unknown): Promise<void>;
  recordStepFailed(sagaId: string, stepIndex: number, stepName: string, error: string): Promise<void>;
  recordStepCompensated(sagaId: string, stepIndex: number, stepName: string): Promise<void>;
  updateSagaStatus(sagaId: string, status: SagaStatus): Promise<void>;
}

export interface SagaStepDefinition<TCtx = Record<string, unknown>> {
  readonly name: string;
  readonly execute: (ctx: TCtx, priorOutputs: Readonly<Record<string, unknown>>) => Promise<unknown>;
  readonly compensate?: (ctx: TCtx, stepOutput: unknown) => Promise<void>;
}

export interface SagaRunResult {
  readonly sagaId: string;
  readonly status: SagaStatus;
  readonly executedSteps: string[];
  readonly skippedSteps: string[];
  readonly compensatedSteps: string[];
  readonly outputs: Record<string, unknown>;
  readonly error?: string;
}

export class DurableSagaRunner {
  constructor(private readonly store: SagaStorePort) {}

  async run<TCtx = Record<string, unknown>>(params: {
    readonly sagaId: string;
    readonly businessId: string;
    readonly sagaType: string;
    readonly context: TCtx;
    readonly steps: readonly SagaStepDefinition<TCtx>[];
  }): Promise<SagaRunResult> {
    const { sagaId, businessId, sagaType, context, steps } = params;
    if (!businessId || !businessId.trim()) {
      throw new Error('DurableSagaRunner requires a non-empty businessId');
    }
    if (steps.length === 0) {
      throw new Error('DurableSagaRunner requires at least one step');
    }

    const saga = await this.store.getOrCreateSaga({ sagaId, businessId, sagaType });
    const completedByIndex = new Map<number, SagaStepCheckpoint>();
    for (const s of saga.steps) {
      if (s.status === 'completed') {
        completedByIndex.set(s.stepIndex, s);
      }
    }

    const outputs: Record<string, unknown> = {};
    const executedSteps: string[] = [];
    const skippedSteps: string[] = [];
    const compensatedSteps: string[] = [];

    for (let i = 0; i < steps.length; i++) {
      const def = steps[i];
      const existing = completedByIndex.get(i);
      if (existing) {
        outputs[def.name] = existing.output;
        skippedSteps.push(def.name);
        continue;
      }

      try {
        const output = await def.execute(context, outputs);
        await this.store.recordStepCompleted(sagaId, i, def.name, output);
        outputs[def.name] = output;
        completedByIndex.set(i, {
          stepIndex: i,
          stepName: def.name,
          status: 'completed',
          output,
        });
        executedSteps.push(def.name);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        await this.store.recordStepFailed(sagaId, i, def.name, errorMsg);

        // LIFO reverse compensation across all previously completed steps
        let allCompensated = true;
        for (let j = i - 1; j >= 0; j--) {
          const prevDef = steps[j];
          const prevCp = completedByIndex.get(j);
          if (!prevCp || !prevDef.compensate) continue;
          try {
            await prevDef.compensate(context, prevCp.output);
            await this.store.recordStepCompensated(sagaId, j, prevDef.name);
            compensatedSteps.push(prevDef.name);
          } catch {
            allCompensated = false;
          }
        }

        const finalStatus: SagaStatus =
          compensatedSteps.length > 0 && allCompensated ? 'compensated' : 'failed';
        await this.store.updateSagaStatus(sagaId, finalStatus);

        return {
          sagaId,
          status: finalStatus,
          executedSteps,
          skippedSteps,
          compensatedSteps,
          outputs,
          error: errorMsg,
        };
      }
    }

    await this.store.updateSagaStatus(sagaId, 'completed');
    return {
      sagaId,
      status: 'completed',
      executedSteps,
      skippedSteps,
      compensatedSteps,
      outputs,
    };
  }
}

// ============================================================================
// Transactional Outbox Coordinator
// ============================================================================

export type OutboxStatus = 'pending' | 'delivered' | 'dead_letter';

export interface OutboxMessageEnvelope {
  readonly id: string;
  readonly businessId: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly eventType: string;
  readonly payload: unknown;
  readonly status: OutboxStatus;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly nextAttemptAtMs: number;
  readonly createdAtMs: number;
  readonly lastError?: string;
}

export interface OutboxStorePort {
  enqueue(msg: OutboxMessageEnvelope): Promise<void>;
  claimDue(nowMs: number, limit: number): Promise<OutboxMessageEnvelope[]>;
  markDelivered(id: string): Promise<void>;
  markRetry(id: string, attempts: number, nextAttemptAtMs: number, error: string): Promise<void>;
  markDeadLetter(id: string, attempts: number, error: string): Promise<void>;
}

export interface OutboxRelaySummary {
  readonly claimed: number;
  readonly delivered: number;
  readonly retried: number;
  readonly deadLettered: number;
}

export class TransactionalOutboxCoordinator {
  private readonly clock: () => number;
  private readonly baseRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;

  constructor(
    private readonly store: OutboxStorePort,
    options?: {
      readonly clock?: () => number;
      readonly baseRetryDelayMs?: number;
      readonly maxRetryDelayMs?: number;
    },
  ) {
    this.clock = options?.clock ?? (() => Date.now());
    this.baseRetryDelayMs = options?.baseRetryDelayMs ?? 1_000;
    this.maxRetryDelayMs = options?.maxRetryDelayMs ?? 60_000;
  }

  async enqueueEvent(params: {
    readonly id: string;
    readonly businessId: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly eventType: string;
    readonly payload: unknown;
    readonly maxAttempts?: number;
  }): Promise<OutboxMessageEnvelope> {
    if (!params.businessId || !params.businessId.trim()) {
      throw new Error('Outbox event requires a non-empty businessId');
    }
    const nowMs = this.clock();
    const envelope: OutboxMessageEnvelope = {
      id: params.id,
      businessId: params.businessId,
      aggregateType: params.aggregateType,
      aggregateId: params.aggregateId,
      eventType: params.eventType,
      payload: params.payload,
      status: 'pending',
      attempts: 0,
      maxAttempts: params.maxAttempts ?? 5,
      nextAttemptAtMs: nowMs,
      createdAtMs: nowMs,
    };
    await this.store.enqueue(envelope);
    return envelope;
  }

  async relayBatch(
    publish: (envelope: OutboxMessageEnvelope) => Promise<void>,
    limit = 50,
  ): Promise<OutboxRelaySummary> {
    const nowMs = this.clock();
    const batch = await this.store.claimDue(nowMs, limit);
    let delivered = 0;
    let retried = 0;
    let deadLettered = 0;

    for (const msg of batch) {
      try {
        await publish(msg);
        await this.store.markDelivered(msg.id);
        delivered += 1;
      } catch (err) {
        const nextAttempts = msg.attempts + 1;
        const errMsg = err instanceof Error ? err.message : String(err);
        if (nextAttempts >= msg.maxAttempts) {
          await this.store.markDeadLetter(msg.id, nextAttempts, errMsg);
          deadLettered += 1;
        } else {
          const delayMs = computeExponentialBackoffMs({
            attempt: nextAttempts,
            baseDelayMs: this.baseRetryDelayMs,
            maxDelayMs: this.maxRetryDelayMs,
            jitterSeed: nextAttempts * 31,
          });
          await this.store.markRetry(msg.id, nextAttempts, nowMs + delayMs, errMsg);
          retried += 1;
        }
      }
    }

    return {
      claimed: batch.length,
      delivered,
      retried,
      deadLettered,
    };
  }
}

// ============================================================================
// Reference In-Memory Deterministic Store (Testing & Local Replay)
// ============================================================================

export class InMemorySagaOutboxStore
  implements IdempotencyStorePort, SagaStorePort, OutboxStorePort
{
  readonly idempotency = new Map<string, IdempotencyRecord>();
  readonly sagas = new Map<string, SagaRecord>();
  readonly outbox = new Map<string, OutboxMessageEnvelope>();

  private idemKey(businessId: string, idempotencyKey: string): string {
    return `${businessId}::${idempotencyKey}`;
  }

  async find(businessId: string, idempotencyKey: string): Promise<IdempotencyRecord | null> {
    return this.idempotency.get(this.idemKey(businessId, idempotencyKey)) ?? null;
  }

  async claim(record: IdempotencyRecord): Promise<{ acquired: boolean; existing?: IdempotencyRecord }> {
    const k = this.idemKey(record.businessId, record.idempotencyKey);
    const existing = this.idempotency.get(k);
    if (existing) {
      return { acquired: false, existing };
    }
    this.idempotency.set(k, record);
    return { acquired: true };
  }

  async complete(businessId: string, idempotencyKey: string, response: unknown): Promise<void> {
    const k = this.idemKey(businessId, idempotencyKey);
    const cur = this.idempotency.get(k);
    if (cur) {
      this.idempotency.set(k, { ...cur, status: 'completed', response });
    }
  }

  async fail(businessId: string, idempotencyKey: string, error: string): Promise<void> {
    const k = this.idemKey(businessId, idempotencyKey);
    const cur = this.idempotency.get(k);
    if (cur) {
      this.idempotency.set(k, { ...cur, status: 'failed', error });
    }
  }

  async getOrCreateSaga(params: {
    readonly sagaId: string;
    readonly businessId: string;
    readonly sagaType: string;
  }): Promise<SagaRecord> {
    const existing = this.sagas.get(params.sagaId);
    if (existing) return existing;
    const created: SagaRecord = {
      id: params.sagaId,
      businessId: params.businessId,
      sagaType: params.sagaType,
      status: 'running',
      steps: [],
    };
    this.sagas.set(params.sagaId, created);
    return created;
  }

  async recordStepCompleted(
    sagaId: string,
    stepIndex: number,
    stepName: string,
    output: unknown,
  ): Promise<void> {
    const saga = this.sagas.get(sagaId);
    if (!saga) return;
    const filtered = saga.steps.filter((s) => s.stepIndex !== stepIndex);
    filtered.push({ stepIndex, stepName, status: 'completed', output });
    filtered.sort((a, b) => a.stepIndex - b.stepIndex);
    this.sagas.set(sagaId, { ...saga, steps: filtered });
  }

  async recordStepFailed(
    sagaId: string,
    stepIndex: number,
    stepName: string,
    error: string,
  ): Promise<void> {
    const saga = this.sagas.get(sagaId);
    if (!saga) return;
    const filtered = saga.steps.filter((s) => s.stepIndex !== stepIndex);
    filtered.push({ stepIndex, stepName, status: 'failed', error });
    filtered.sort((a, b) => a.stepIndex - b.stepIndex);
    this.sagas.set(sagaId, { ...saga, steps: filtered });
  }

  async recordStepCompensated(sagaId: string, stepIndex: number, stepName: string): Promise<void> {
    const saga = this.sagas.get(sagaId);
    if (!saga) return;
    const filtered = saga.steps.filter((s) => s.stepIndex !== stepIndex);
    filtered.push({ stepIndex, stepName, status: 'compensated' });
    filtered.sort((a, b) => a.stepIndex - b.stepIndex);
    this.sagas.set(sagaId, { ...saga, steps: filtered });
  }

  async updateSagaStatus(sagaId: string, status: SagaStatus): Promise<void> {
    const saga = this.sagas.get(sagaId);
    if (saga) {
      this.sagas.set(sagaId, { ...saga, status });
    }
  }

  async enqueue(msg: OutboxMessageEnvelope): Promise<void> {
    this.outbox.set(msg.id, msg);
  }

  async claimDue(nowMs: number, limit: number): Promise<OutboxMessageEnvelope[]> {
    return [...this.outbox.values()]
      .filter((m) => m.status === 'pending' && m.nextAttemptAtMs <= nowMs)
      .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id))
      .slice(0, limit);
  }

  async markDelivered(id: string): Promise<void> {
    const m = this.outbox.get(id);
    if (m) this.outbox.set(id, { ...m, status: 'delivered' });
  }

  async markRetry(
    id: string,
    attempts: number,
    nextAttemptAtMs: number,
    error: string,
  ): Promise<void> {
    const m = this.outbox.get(id);
    if (m) {
      this.outbox.set(id, { ...m, attempts, nextAttemptAtMs, lastError: error });
    }
  }

  async markDeadLetter(id: string, attempts: number, error: string): Promise<void> {
    const m = this.outbox.get(id);
    if (m) {
      this.outbox.set(id, { ...m, status: 'dead_letter', attempts, lastError: error });
    }
  }
}
