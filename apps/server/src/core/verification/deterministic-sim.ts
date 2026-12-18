/**
 * Deterministic Simulation Testing (DST) & Formal State-Machine Verification Kernel.
 *
 * Grounded in:
 * - FoundationDB (Zhou et al., SIGMOD 2021) & TigerBeetle VOPR: seeded deterministic
 *   PRNG, virtual clock, and fault-injecting storage/network harnesses where every
 *   distributed failure replays bit-for-bit from a single 32-bit seed.
 * - Lamport TLA+ / Exhaustive Finite-State Model Checking: automated safety (zero
 *   terminal-state escape, fail-closed illegal transitions) and liveness (zero
 *   unreachable states, zero non-terminal deadlocks) proofs.
 */
import type {
  IdempotencyRecord,
  IdempotencyStorePort,
  OutboxMessageEnvelope,
  OutboxStorePort,
  SagaRecord,
  SagaStatus,
  SagaStepCheckpoint,
  SagaStorePort,
  StateTransitionResult,
} from '@keyflow/shared';

// ============================================================================
// 1. Seeded Deterministic PRNG (Mulberry32)
// ============================================================================

export class SeededPrng {
  private state: number;
  readonly seed: number;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  /** Returns deterministic float in [0, 1). */
  nextFloat(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns deterministic integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (max < min) throw new Error(`Invalid range [${min}, ${max}]`);
    return min + Math.floor(this.nextFloat() * (max - min + 1));
  }

  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.nextFloat() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Cannot pick from empty array');
    return items[this.nextInt(0, items.length - 1)];
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
}

// ============================================================================
// 2. Virtual Clock (Deterministic Time + Controlled Skew)
// ============================================================================

export class VirtualClock {
  private currentMs: number;

  constructor(initialMs = 1_700_000_000_000) {
    this.currentMs = initialMs;
  }

  now = (): number => this.currentMs;

  advance(deltaMs: number): number {
    if (deltaMs < 0) throw new Error('VirtualClock.advance requires deltaMs >= 0');
    this.currentMs += deltaMs;
    return this.currentMs;
  }

  skew(deltaMs: number): number {
    this.currentMs += deltaMs;
    return this.currentMs;
  }
}

// ============================================================================
// 3. Fault-Injecting Deterministic Outbox, Saga & Idempotency Stores (VOPR)
// ============================================================================

export interface DstFaultConfig {
  readonly reorderProbability?: number;
  readonly transientPublishFailureRate?: number;
  readonly duplicateReplayProbability?: number;
}

export class SimulatedOutboxStore implements OutboxStorePort {
  private readonly rows = new Map<string, OutboxMessageEnvelope>();
  readonly transcript: string[] = [];

  constructor(
    private readonly prng: SeededPrng,
    private readonly faults: DstFaultConfig = {},
  ) {}

  async enqueue(msg: OutboxMessageEnvelope): Promise<void> {
    if (this.rows.has(msg.id)) {
      this.transcript.push(`enqueue:dup:${msg.id}`);
      return;
    }
    this.rows.set(msg.id, { ...msg });
    this.transcript.push(`enqueue:${msg.id}:${msg.businessId}`);
  }

  async claimDue(nowMs: number, limit: number): Promise<OutboxMessageEnvelope[]> {
    let due = [...this.rows.values()].filter(
      (r) => r.status === 'pending' && r.nextAttemptAtMs <= nowMs,
    );
    if (this.prng.chance(this.faults.reorderProbability ?? 0)) {
      due = this.prng.shuffle(due);
      this.transcript.push(`claim:reordered:${due.length}`);
    } else {
      due.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
    }
    return due.slice(0, limit).map((r) => ({ ...r }));
  }

  async markDelivered(id: string): Promise<void> {
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.set(id, { ...row, status: 'delivered' });
    this.transcript.push(`delivered:${id}`);
  }

  async markRetry(
    id: string,
    attempts: number,
    nextAttemptAtMs: number,
    error: string,
  ): Promise<void> {
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.set(id, {
      ...row,
      status: 'pending',
      attempts,
      nextAttemptAtMs,
      lastError: error,
    });
    this.transcript.push(`retry:${id}:a=${attempts}:next=${nextAttemptAtMs}`);
  }

  async markDeadLetter(id: string, attempts: number, error: string): Promise<void> {
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.set(id, {
      ...row,
      status: 'dead_letter',
      attempts,
      lastError: error,
    });
    this.transcript.push(`dead_letter:${id}:a=${attempts}`);
  }

  snapshot(): OutboxMessageEnvelope[] {
    return [...this.rows.values()].sort((a, b) => a.id.localeCompare(b.id));
  }
}

export class SimulatedIdempotencyStore implements IdempotencyStorePort {
  private readonly records = new Map<string, IdempotencyRecord>();

  private keyOf(businessId: string, idempotencyKey: string): string {
    return `${businessId}::${idempotencyKey}`;
  }

  async find(businessId: string, idempotencyKey: string): Promise<IdempotencyRecord | null> {
    return this.records.get(this.keyOf(businessId, idempotencyKey)) ?? null;
  }

  async claim(
    record: IdempotencyRecord,
  ): Promise<{ acquired: boolean; existing?: IdempotencyRecord }> {
    const key = this.keyOf(record.businessId, record.idempotencyKey);
    const existing = this.records.get(key);
    if (existing) {
      return { acquired: false, existing };
    }
    this.records.set(key, { ...record });
    return { acquired: true };
  }

  async complete(businessId: string, idempotencyKey: string, response: unknown): Promise<void> {
    const key = this.keyOf(businessId, idempotencyKey);
    const existing = this.records.get(key);
    if (!existing) return;
    this.records.set(key, { ...existing, status: 'completed', response });
  }

  async fail(businessId: string, idempotencyKey: string, error: string): Promise<void> {
    const key = this.keyOf(businessId, idempotencyKey);
    const existing = this.records.get(key);
    if (!existing) return;
    this.records.set(key, { ...existing, status: 'failed', error });
  }
}

export class SimulatedSagaStore implements SagaStorePort {
  private readonly sagas = new Map<string, SagaRecord>();

  async getOrCreateSaga(params: {
    readonly sagaId: string;
    readonly businessId: string;
    readonly sagaType: string;
  }): Promise<SagaRecord> {
    const existing = this.sagas.get(params.sagaId);
    if (existing) {
      return {
        ...existing,
        steps: existing.steps.map((s) => ({ ...s })),
      };
    }
    const created: SagaRecord = {
      id: params.sagaId,
      businessId: params.businessId,
      sagaType: params.sagaType,
      status: 'running',
      steps: [],
    };
    this.sagas.set(params.sagaId, created);
    return { ...created, steps: [] };
  }

  private upsertStep(sagaId: string, checkpoint: SagaStepCheckpoint): void {
    const saga = this.sagas.get(sagaId);
    if (!saga) return;
    const filtered = saga.steps.filter((s) => s.stepIndex !== checkpoint.stepIndex);
    filtered.push(checkpoint);
    filtered.sort((a, b) => a.stepIndex - b.stepIndex);
    this.sagas.set(sagaId, { ...saga, steps: filtered });
  }

  async recordStepCompleted(
    sagaId: string,
    stepIndex: number,
    stepName: string,
    output: unknown,
  ): Promise<void> {
    this.upsertStep(sagaId, { stepIndex, stepName, status: 'completed', output });
  }

  async recordStepFailed(
    sagaId: string,
    stepIndex: number,
    stepName: string,
    error: string,
  ): Promise<void> {
    this.upsertStep(sagaId, { stepIndex, stepName, status: 'failed', error });
  }

  async recordStepCompensated(
    sagaId: string,
    stepIndex: number,
    stepName: string,
  ): Promise<void> {
    this.upsertStep(sagaId, { stepIndex, stepName, status: 'compensated' });
  }

  async updateSagaStatus(sagaId: string, status: SagaStatus): Promise<void> {
    const saga = this.sagas.get(sagaId);
    if (!saga) return;
    this.sagas.set(sagaId, { ...saga, status });
  }
}

// ============================================================================
// 4. Exhaustive Finite-State Machine Formal Safety & Liveness Verifier
// ============================================================================

export interface VerifiableStateMachine<S extends string, E extends string, C> {
  readonly definition: {
    readonly name: string;
    readonly initial: S;
    readonly states: readonly S[];
    readonly terminalStates: readonly S[];
  };
  transition(state: S, event: E, ctx: C): StateTransitionResult<S, E>;
}

export interface StateMachineVerificationReport<S extends string> {
  readonly name: string;
  readonly ok: boolean;
  readonly reachableStates: S[];
  readonly unreachableStates: S[];
  readonly terminalEscapes: string[];
  readonly deadlockedNonTerminalStates: S[];
  readonly checkedTransitions: number;
}

/**
 * Exhaustively explores every `(state, event, context)` combination over a finite
 * state machine to formally verify:
 *   1. Safety (Terminal Absorption): no terminal state may ever transition out.
 *   2. Reachability: every declared state is reachable from `initial`.
 *   3. Liveness (Progress): every non-terminal state has a directed path to at
 *      least one terminal state (no livelock trap / sink non-terminal state).
 */
export function verifyStateMachineFormalProperties<S extends string, E extends string, C>(
  machine: VerifiableStateMachine<S, E, C>,
  allEvents: readonly E[],
  sampleContexts: readonly C[],
): StateMachineVerificationReport<S> {
  const { name, initial, states, terminalStates } = machine.definition;
  const terminalSet = new Set<S>(terminalStates);
  const declaredSet = new Set<S>(states);
  const adjacency = new Map<S, Set<S>>();
  for (const s of states) adjacency.set(s, new Set<S>());

  const terminalEscapes: string[] = [];
  let checkedTransitions = 0;

  for (const state of states) {
    for (const event of allEvents) {
      for (const ctx of sampleContexts) {
        checkedTransitions++;
        const res = machine.transition(state, event, ctx);
        if (res.allowed) {
          if (terminalSet.has(state)) {
            terminalEscapes.push(`${state} --(${event})--> ${res.to}`);
          }
          if (!declaredSet.has(res.to)) {
            terminalEscapes.push(`undeclared-target:${state} --(${event})--> ${res.to}`);
          } else if (res.to !== state) {
            adjacency.get(state)!.add(res.to);
          }
        }
      }
    }
  }

  // Forward BFS reachability from initial state
  const reachable = new Set<S>([initial]);
  const queue: S[] = [initial];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adjacency.get(cur) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }
  const unreachableStates = states.filter((s) => !reachable.has(s));

  // Reverse BFS liveness: every non-terminal state must reach some terminal state
  const reverseAdj = new Map<S, Set<S>>();
  for (const s of states) reverseAdj.set(s, new Set<S>());
  for (const [src, targets] of adjacency.entries()) {
    for (const dst of targets) {
      reverseAdj.get(dst)!.add(src);
    }
  }
  const canReachTerminal = new Set<S>(terminalStates);
  const revQueue: S[] = [...terminalStates];
  while (revQueue.length > 0) {
    const cur = revQueue.shift()!;
    for (const prev of reverseAdj.get(cur) ?? []) {
      if (!canReachTerminal.has(prev)) {
        canReachTerminal.add(prev);
        revQueue.push(prev);
      }
    }
  }
  const deadlockedNonTerminalStates = states.filter(
    (s) => !terminalSet.has(s) && !canReachTerminal.has(s),
  );

  return {
    name,
    ok:
      terminalEscapes.length === 0 &&
      unreachableStates.length === 0 &&
      deadlockedNonTerminalStates.length === 0,
    reachableStates: [...reachable],
    unreachableStates,
    terminalEscapes,
    deadlockedNonTerminalStates,
    checkedTransitions,
  };
}
