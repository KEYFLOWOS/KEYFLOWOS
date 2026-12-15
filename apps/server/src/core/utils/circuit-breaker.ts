/**
 * Consolidated Circuit Breaker adapter backed by canonical Engine E09 (`@keyflow/shared`).
 *
 * Retains the existing `new CircuitBreaker(name, options)` and `CircuitBreakerError`
 * API used by `ModelGatewayService` and `ResilientEmitterService` while delegating
 * state-machine transitions (`CLOSED -> OPEN -> HALF_OPEN -> CLOSED`) to the single
 * shared Engine E09 `CircuitBreaker` kernel (eliminating duplicate breaker logic).
 */
import {
  CircuitBreaker as SharedE09CircuitBreaker,
  CircuitOpenError,
  type CircuitState,
} from '@keyflow/shared';

export type { CircuitState };

export interface CircuitBreakerOptions {
  /** Failures within window to trip the breaker (default 5) */
  failureThreshold?: number;
  /** Rolling window in ms (default 60_000) */
  windowMs?: number;
  /** Time before allowing a probe request after OPEN (default 30_000) */
  resetTimeoutMs?: number;
  /** Optional injected monotonic/deterministic clock for testing */
  clock?: () => number;
}

export class CircuitBreaker {
  readonly name: string;
  private readonly inner: SharedE09CircuitBreaker;
  private halfOpenPending = false;

  constructor(name: string, options: CircuitBreakerOptions = {}) {
    this.name = name;
    this.inner = new SharedE09CircuitBreaker({
      name,
      failureThreshold: options.failureThreshold ?? 5,
      windowMs: options.windowMs ?? 60_000,
      cooldownMs: options.resetTimeoutMs ?? 30_000,
      halfOpenSuccessThreshold: 1,
      clock: options.clock,
    });
  }

  getState(): CircuitState {
    return this.inner.getState();
  }

  snapshot() {
    return this.inner.snapshot();
  }

  reset(): void {
    this.halfOpenPending = false;
    this.inner.reset();
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const current = this.inner.getState();
    if (current === 'HALF_OPEN' && this.halfOpenPending) {
      throw new CircuitBreakerError(
        `Circuit breaker '${this.name}' is HALF_OPEN with pending probe`,
        this.name,
      );
    }
    const tookProbe = current === 'HALF_OPEN';
    if (tookProbe) this.halfOpenPending = true;
    try {
      return await this.inner.execute(fn);
    } catch (err: unknown) {
      if (err instanceof CircuitOpenError) {
        throw new CircuitBreakerError(`Circuit breaker '${this.name}' is OPEN`, this.name);
      }
      throw err;
    } finally {
      if (tookProbe) this.halfOpenPending = false;
    }
  }
}

export class CircuitBreakerError extends Error {
  readonly circuitName: string;
  constructor(message: string, circuitName: string) {
    super(message);
    this.name = 'CircuitBreakerError';
    this.circuitName = circuitName;
  }
}
