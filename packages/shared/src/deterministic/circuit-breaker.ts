/**
 * Computational Capability Atlas — Engine E09 (CCA-013, MECH:M04, Zero-AI).
 *
 * Homeostasis & SRE Control Loop Kernel:
 *   1. Deterministic Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN -> CLOSED)
 *   2. CircuitBreakerRegistry for external providers & connectors
 *   3. Deterministic Exponential Backoff with seeded jitter
 *   4. Per-Tenant Token Bucket Fairness Limiter (prevents noisy-neighbor starvation)
 *   5. Google SRE Multi-Window Error-Budget Burn-Rate Evaluator
 *
 * Zero third-party dependencies. Zero LLM calls. Deterministic under injected clock.
 */

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerConfig {
  readonly name: string;
  readonly failureThreshold: number;
  readonly cooldownMs: number;
  /**
   * Optional rolling failure window in ms. When set (> 0), failures are tracked
   * as timestamps within `[now - windowMs, now]` and stale failures expire
   * automatically without resetting on interleaved successes. When omitted,
   * consecutive-failure semantics apply.
   */
  readonly windowMs?: number;
  readonly halfOpenSuccessThreshold?: number;
  readonly clock?: () => number;
}

export interface CircuitBreakerSnapshot {
  readonly name: string;
  readonly state: CircuitState;
  readonly consecutiveFailures: number;
  readonly windowMs: number | null;
  readonly windowFailureCount: number;
  readonly halfOpenSuccesses: number;
  readonly totalRequests: number;
  readonly totalFailures: number;
  readonly totalRejected: number;
  readonly openedAtMs: number | null;
  readonly cooldownMs: number;
}

export class CircuitOpenError extends Error {
  readonly code = 'CIRCUIT_OPEN' as const;
  readonly breakerName: string;
  readonly retryAfterMs: number;

  constructor(breakerName: string, retryAfterMs: number) {
    super(`Circuit breaker "${breakerName}" is OPEN; retry after ${retryAfterMs}ms`);
    this.name = 'CircuitOpenError';
    this.breakerName = breakerName;
    this.retryAfterMs = retryAfterMs;
  }
}

export class CircuitBreaker {
  private readonly name: string;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly windowMs: number | null;
  private readonly halfOpenSuccessThreshold: number;
  private readonly now: () => number;

  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private failureTimestamps: number[] = [];
  private halfOpenSuccesses = 0;
  private openedAtMs: number | null = null;
  private totalRequests = 0;
  private totalFailures = 0;
  private totalRejected = 0;

  constructor(config: CircuitBreakerConfig) {
    if (!config.name || !config.name.trim()) {
      throw new Error('CircuitBreaker requires a non-empty name');
    }
    if (!Number.isInteger(config.failureThreshold) || config.failureThreshold < 1) {
      throw new Error('CircuitBreaker failureThreshold must be an integer >= 1');
    }
    if (!Number.isFinite(config.cooldownMs) || config.cooldownMs < 0) {
      throw new Error('CircuitBreaker cooldownMs must be >= 0');
    }
    if (
      config.windowMs !== undefined &&
      (!Number.isFinite(config.windowMs) || config.windowMs <= 0)
    ) {
      throw new Error('CircuitBreaker windowMs must be a finite number > 0 when provided');
    }
    const halfOpenSuccessThreshold = config.halfOpenSuccessThreshold ?? 1;
    if (!Number.isInteger(halfOpenSuccessThreshold) || halfOpenSuccessThreshold < 1) {
      throw new Error('CircuitBreaker halfOpenSuccessThreshold must be an integer >= 1');
    }
    this.name = config.name;
    this.failureThreshold = config.failureThreshold;
    this.cooldownMs = config.cooldownMs;
    this.windowMs = config.windowMs ?? null;
    this.halfOpenSuccessThreshold = halfOpenSuccessThreshold;
    this.now = config.clock ?? (() => Date.now());
  }

  getState(): CircuitState {
    this.refreshState();
    return this.state;
  }

  private pruneWindow(nowMs: number): void {
    if (this.windowMs === null) return;
    const cutoff = nowMs - this.windowMs;
    // Retain only failures strictly inside the active rolling window (now - windowMs, now].
    let firstValid = 0;
    while (firstValid < this.failureTimestamps.length && this.failureTimestamps[firstValid]! <= cutoff) {
      firstValid += 1;
    }
    if (firstValid > 0) {
      this.failureTimestamps = this.failureTimestamps.slice(firstValid);
    }
  }

  private refreshState(): void {
    const nowMs = this.now();
    this.pruneWindow(nowMs);
    if (this.state === 'OPEN' && this.openedAtMs !== null) {
      if (nowMs - this.openedAtMs >= this.cooldownMs) {
        this.state = 'HALF_OPEN';
        this.halfOpenSuccesses = 0;
      }
    }
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.refreshState();
    this.totalRequests += 1;

    if (this.state === 'OPEN') {
      this.totalRejected += 1;
      const elapsed = this.openedAtMs !== null ? this.now() - this.openedAtMs : 0;
      const retryAfterMs = Math.max(0, this.cooldownMs - elapsed);
      throw new CircuitOpenError(this.name, retryAfterMs);
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }

  recordSuccess(): void {
    this.refreshState();
    if (this.state === 'HALF_OPEN') {
      this.halfOpenSuccesses += 1;
      if (this.halfOpenSuccesses >= this.halfOpenSuccessThreshold) {
        this.state = 'CLOSED';
        this.consecutiveFailures = 0;
        this.failureTimestamps = [];
        this.halfOpenSuccesses = 0;
        this.openedAtMs = null;
      }
    } else if (this.state === 'CLOSED') {
      this.consecutiveFailures = 0;
    }
  }

  recordFailure(): void {
    const nowMs = this.now();
    this.refreshState();
    this.totalFailures += 1;
    this.consecutiveFailures += 1;
    if (this.windowMs !== null) {
      this.failureTimestamps.push(nowMs);
      this.pruneWindow(nowMs);
    }
    const effectiveFailures =
      this.windowMs !== null ? this.failureTimestamps.length : this.consecutiveFailures;
    if (this.state === 'HALF_OPEN' || effectiveFailures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAtMs = nowMs;
      this.halfOpenSuccesses = 0;
    }
  }

  reset(): void {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.failureTimestamps = [];
    this.halfOpenSuccesses = 0;
    this.openedAtMs = null;
  }

  snapshot(): CircuitBreakerSnapshot {
    this.refreshState();
    return {
      name: this.name,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      windowMs: this.windowMs,
      windowFailureCount: this.windowMs !== null ? this.failureTimestamps.length : this.consecutiveFailures,
      halfOpenSuccesses: this.halfOpenSuccesses,
      totalRequests: this.totalRequests,
      totalFailures: this.totalFailures,
      totalRejected: this.totalRejected,
      openedAtMs: this.openedAtMs,
      cooldownMs: this.cooldownMs,
    };
  }
}

export class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>();
  private readonly defaults: Omit<CircuitBreakerConfig, 'name'>;

  constructor(defaults: Partial<Omit<CircuitBreakerConfig, 'name'>> = {}) {
    this.defaults = {
      failureThreshold: defaults.failureThreshold ?? 5,
      cooldownMs: defaults.cooldownMs ?? 30_000,
      windowMs: defaults.windowMs,
      halfOpenSuccessThreshold: defaults.halfOpenSuccessThreshold ?? 2,
      clock: defaults.clock,
    };
  }

  getOrCreate(name: string, override?: Partial<Omit<CircuitBreakerConfig, 'name'>>): CircuitBreaker {
    const existing = this.breakers.get(name);
    if (existing) return existing;
    const breaker = new CircuitBreaker({
      name,
      failureThreshold: override?.failureThreshold ?? this.defaults.failureThreshold,
      cooldownMs: override?.cooldownMs ?? this.defaults.cooldownMs,
      windowMs: override?.windowMs ?? this.defaults.windowMs,
      halfOpenSuccessThreshold:
        override?.halfOpenSuccessThreshold ?? this.defaults.halfOpenSuccessThreshold,
      clock: override?.clock ?? this.defaults.clock,
    });
    this.breakers.set(name, breaker);
    return breaker;
  }

  snapshots(): CircuitBreakerSnapshot[] {
    return [...this.breakers.values()].map((b) => b.snapshot());
  }
}

/**
 * Deterministic exponential backoff with bounded full/equal jitter (zero Math.random).
 */
export function computeExponentialBackoffMs(params: {
  readonly attempt: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly jitterSeed?: number;
}): number {
  const { attempt, baseDelayMs, maxDelayMs, jitterSeed = 0 } = params;
  if (!Number.isInteger(attempt) || attempt < 0) {
    throw new Error('attempt must be an integer >= 0');
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new Error('baseDelayMs must be >= 0');
  }
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < baseDelayMs) {
    throw new Error('maxDelayMs must be >= baseDelayMs');
  }
  const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.min(attempt, 30)));
  if (exp === 0) return 0;
  // Deterministic 32-bit mix for reproducible jitter in [0.5 * exp, exp]
  let h = (Math.imul(attempt + 1, 0x9e3779b1) ^ Math.imul(jitterSeed + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35) >>> 0;
  const u = ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
  return Math.round(exp * (0.5 + 0.5 * u));
}

export interface TokenBucketConfig {
  readonly capacity: number;
  readonly refillPerSecond: number;
  readonly clock?: () => number;
}

export interface FairnessDecision {
  readonly allowed: boolean;
  readonly remainingTokens: number;
  readonly retryAfterMs: number;
}

/**
 * Per-tenant Token Bucket Fairness Limiter:
 * Isolates traffic bursts per businessId so one noisy tenant cannot exhaust shared worker capacity.
 */
export class TokenBucketFairnessLimiter {
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, { tokens: number; lastRefillMs: number }>();

  constructor(config: TokenBucketConfig) {
    if (!Number.isFinite(config.capacity) || config.capacity <= 0) {
      throw new Error('TokenBucket capacity must be > 0');
    }
    if (!Number.isFinite(config.refillPerSecond) || config.refillPerSecond <= 0) {
      throw new Error('TokenBucket refillPerSecond must be > 0');
    }
    this.capacity = config.capacity;
    this.refillPerSecond = config.refillPerSecond;
    this.now = config.clock ?? (() => Date.now());
  }

  consume(businessId: string, cost = 1): FairnessDecision {
    if (!businessId || !businessId.trim()) {
      throw new Error('TokenBucketFairnessLimiter requires a non-empty businessId');
    }
    if (!Number.isFinite(cost) || cost <= 0) {
      throw new Error('TokenBucket consume cost must be > 0');
    }
    const nowMs = this.now();
    const existing = this.buckets.get(businessId);
    let tokens = existing ? existing.tokens : this.capacity;
    if (existing) {
      const elapsedSec = Math.max(0, (nowMs - existing.lastRefillMs) / 1000);
      tokens = Math.min(this.capacity, tokens + elapsedSec * this.refillPerSecond);
    }

    if (tokens >= cost) {
      const remaining = tokens - cost;
      this.buckets.set(businessId, { tokens: remaining, lastRefillMs: nowMs });
      return {
        allowed: true,
        remainingTokens: Number(remaining.toFixed(4)),
        retryAfterMs: 0,
      };
    }

    this.buckets.set(businessId, { tokens, lastRefillMs: nowMs });
    const deficit = cost - tokens;
    const retryAfterMs = Math.ceil((deficit / this.refillPerSecond) * 1000);
    return {
      allowed: false,
      remainingTokens: Number(tokens.toFixed(4)),
      retryAfterMs,
    };
  }

  tenantCount(): number {
    return this.buckets.size;
  }
}

export interface SloBurnRateInput {
  readonly sloTarget: number; // e.g. 0.999
  readonly shortWindowErrors: number;
  readonly shortWindowTotal: number;
  readonly longWindowErrors: number;
  readonly longWindowTotal: number;
}

export interface SloBurnRateResult {
  readonly errorBudget: number;
  readonly shortWindowErrorRate: number;
  readonly longWindowErrorRate: number;
  readonly shortBurnRate: number;
  readonly longBurnRate: number;
  readonly alertLevel: 'OK' | 'WARN' | 'PAGE';
  readonly reason: string;
}

/**
 * Google SRE Multi-Window Error-Budget Burn-Rate Evaluator (Zero-AI).
 * PAGE when both short & long windows burn >= 14.4x error budget;
 * WARN when both burn >= 6x error budget; otherwise OK.
 */
export function computeSloBurnRate(input: SloBurnRateInput): SloBurnRateResult {
  const { sloTarget, shortWindowErrors, shortWindowTotal, longWindowErrors, longWindowTotal } =
    input;
  if (!Number.isFinite(sloTarget) || sloTarget <= 0 || sloTarget >= 1) {
    throw new Error('sloTarget must be strictly in (0, 1)');
  }
  if (
    shortWindowErrors < 0 ||
    shortWindowTotal < 0 ||
    longWindowErrors < 0 ||
    longWindowTotal < 0 ||
    shortWindowErrors > shortWindowTotal ||
    longWindowErrors > longWindowTotal
  ) {
    throw new Error('Error counts must be non-negative and <= window totals');
  }

  const errorBudget = 1 - sloTarget;
  const shortRate = shortWindowTotal === 0 ? 0 : shortWindowErrors / shortWindowTotal;
  const longRate = longWindowTotal === 0 ? 0 : longWindowErrors / longWindowTotal;
  const shortBurn = shortRate / errorBudget;
  const longBurn = longRate / errorBudget;

  let alertLevel: 'OK' | 'WARN' | 'PAGE' = 'OK';
  let reason = 'Within error budget';

  if (shortBurn >= 14.4 && longBurn >= 14.4) {
    alertLevel = 'PAGE';
    reason = 'Critical fast error-budget burn (>=14.4x across both windows)';
  } else if (shortBurn >= 6 && longBurn >= 6) {
    alertLevel = 'WARN';
    reason = 'Elevated error-budget burn (>=6x across both windows)';
  }

  return {
    errorBudget: Number(errorBudget.toFixed(6)),
    shortWindowErrorRate: Number(shortRate.toFixed(6)),
    longWindowErrorRate: Number(longRate.toFixed(6)),
    shortBurnRate: Number(shortBurn.toFixed(3)),
    longBurnRate: Number(longBurn.toFixed(3)),
    alertLevel,
    reason,
  };
}
