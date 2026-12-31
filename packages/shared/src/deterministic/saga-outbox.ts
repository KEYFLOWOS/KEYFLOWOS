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
// Deterministic Canonical JSON (RFC 8785 JCS) + Pure-TS FIPS 180-4 SHA-256
// Zero third-party deps (D-403), isomorphic across Node, Edge, and Browser.
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        i += 1;
        code = 0x10000 + (((code & 0x3ff) << 10) | (low & 0x3ff));
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
      } else {
        out.push(0xef, 0xbf, 0xbd);
      }
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

/** Pure-TypeScript FIPS 180-4 SHA-256 returning 64 lowercase hex characters. */
export function deterministicSha256Hex(input: string): string {
  const msg = utf8Bytes(input);
  const bitLenHi = Math.floor((msg.length * 8) / 0x100000000);
  const bitLenLo = (msg.length * 8) >>> 0;
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg);
  padded[msg.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/** RFC 8785 (JCS) deterministic JSON serializer: sorted keys, strips undefined props, normalizes -0. */
export function canonicalJsonSerialize(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (typeof value === 'bigint') {
    return JSON.stringify(value.toString());
  }
  if (typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJsonSerialize(v)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonSerialize(record[k])}`).join(',')}}`;
}

export function canonicalJsonFingerprint(value: unknown): string {
  return deterministicSha256Hex(canonicalJsonSerialize(value));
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
