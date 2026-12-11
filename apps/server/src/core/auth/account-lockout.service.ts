/**
 * LC-D41 Wave 4 (EG-017 / M02 & M04): Progressive Per-Account Lockout Service.
 *
 * Isolates brute-force lockout state STRICTLY per normalized account identifier
 * (email / userId) rather than a shared global IP bucket (mitigating Defect #3
 * shared-IP DoS lockout where one abusive client locks out legitimate tenants
 * behind a corporate NAT or mobile carrier CGNAT).
 *
 * Deterministic progressive backoff tiers:
 *   - 5..7 consecutive failures  ->  5 minutes locked
 *   - 8..9 consecutive failures  -> 15 minutes locked
 *   - 10+ consecutive failures   -> 60 minutes locked
 *
 * Zero third-party dependencies. Bounded memory footprint (LRU eviction).
 */

import { Inject, Injectable, Optional } from '@nestjs/common';

export const ACCOUNT_LOCKOUT_POLICY = 'ACCOUNT_LOCKOUT_POLICY';

export interface LockoutRecord {
  failures: number;
  lockedUntilMs: number | null;
  lastFailureAtMs: number;
}

export interface LockoutStatus {
  locked: boolean;
  failures: number;
  retryAfterSeconds: number;
  lockedUntilMs: number | null;
}

export interface LockoutPolicy {
  tier1Threshold: number;
  tier1DurationMs: number;
  tier2Threshold: number;
  tier2DurationMs: number;
  tier3Threshold: number;
  tier3DurationMs: number;
  /** Inactivity window after which prior failures decay back to 0. */
  decayWindowMs: number;
  /** Maximum tracked account keys in memory to guarantee bounded RAM. */
  maxEntries: number;
}

export const DEFAULT_LOCKOUT_POLICY: Readonly<LockoutPolicy> = Object.freeze({
  tier1Threshold: 5,
  tier1DurationMs: 5 * 60 * 1000,
  tier2Threshold: 8,
  tier2DurationMs: 15 * 60 * 1000,
  tier3Threshold: 10,
  tier3DurationMs: 60 * 60 * 1000,
  decayWindowMs: 24 * 60 * 60 * 1000,
  maxEntries: 50_000,
});

export function normalizeAccountKey(accountId: string): string {
  if (typeof accountId !== 'string') {
    throw new Error('Account identifier must be a non-empty string');
  }
  const normalized = accountId.trim().toLowerCase();
  if (!normalized || normalized.length > 320) {
    throw new Error('Account identifier must be between 1 and 320 characters');
  }
  return normalized;
}

@Injectable()
export class AccountLockoutService {
  private readonly records = new Map<string, LockoutRecord>();
  private readonly policy: LockoutPolicy;

  constructor(
    @Optional()
    @Inject(ACCOUNT_LOCKOUT_POLICY)
    policyOverrides?: Partial<LockoutPolicy>,
  ) {
    this.policy = { ...DEFAULT_LOCKOUT_POLICY, ...policyOverrides };
  }

  private evictIfNeeded(): void {
    while (this.records.size >= this.policy.maxEntries) {
      const oldestKey = this.records.keys().next().value;
      if (oldestKey === undefined) break;
      this.records.delete(oldestKey);
    }
  }

  private computeLockDurationMs(failures: number): number {
    if (failures >= this.policy.tier3Threshold) return this.policy.tier3DurationMs;
    if (failures >= this.policy.tier2Threshold) return this.policy.tier2DurationMs;
    if (failures >= this.policy.tier1Threshold) return this.policy.tier1DurationMs;
    return 0;
  }

  /**
   * Checks whether the account is currently locked without mutating failure counters.
   */
  checkStatus(accountId: string, nowMs = Date.now()): LockoutStatus {
    const key = normalizeAccountKey(accountId);
    const rec = this.records.get(key);
    if (!rec) {
      return { locked: false, failures: 0, retryAfterSeconds: 0, lockedUntilMs: null };
    }

    if (nowMs - rec.lastFailureAtMs > this.policy.decayWindowMs) {
      this.records.delete(key);
      return { locked: false, failures: 0, retryAfterSeconds: 0, lockedUntilMs: null };
    }

    if (rec.lockedUntilMs !== null && rec.lockedUntilMs > nowMs) {
      return {
        locked: true,
        failures: rec.failures,
        retryAfterSeconds: Math.ceil((rec.lockedUntilMs - nowMs) / 1000),
        lockedUntilMs: rec.lockedUntilMs,
      };
    }

    return {
      locked: false,
      failures: rec.failures,
      retryAfterSeconds: 0,
      lockedUntilMs: null,
    };
  }

  /**
   * Records a failed authentication attempt strictly for `accountId` and applies
   * progressive lockout when failure thresholds are reached.
   */
  recordFailure(accountId: string, nowMs = Date.now()): LockoutStatus {
    const key = normalizeAccountKey(accountId);
    const existing = this.records.get(key);

    let failures = 1;
    if (existing && nowMs - existing.lastFailureAtMs <= this.policy.decayWindowMs) {
      failures = existing.failures + 1;
    }

    const durationMs = this.computeLockDurationMs(failures);
    const lockedUntilMs = durationMs > 0 ? nowMs + durationMs : null;

    if (!existing) {
      this.evictIfNeeded();
    } else {
      // Refresh LRU insertion order.
      this.records.delete(key);
    }

    this.records.set(key, {
      failures,
      lockedUntilMs,
      lastFailureAtMs: nowMs,
    });

    return {
      locked: lockedUntilMs !== null,
      failures,
      retryAfterSeconds: durationMs > 0 ? Math.ceil(durationMs / 1000) : 0,
      lockedUntilMs,
    };
  }

  /**
   * Clears lockout state on verified successful authentication.
   */
  recordSuccess(accountId: string): void {
    const key = normalizeAccountKey(accountId);
    this.records.delete(key);
  }

  trackedCount(): number {
    return this.records.size;
  }
}
