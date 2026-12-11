import { describe, expect, it } from 'vitest';
import { AccountLockoutService } from './account-lockout.service';

describe('AccountLockoutService progressive per-account isolation (LC-D41 EG-017 / Defect #3)', () => {
  it('applies progressive lockout tiers (5 -> 5m, 8 -> 15m, 10 -> 60m) and resets on success', () => {
    const svc = new AccountLockoutService();
    const t0 = 1_750_000_000_000;

    for (let i = 1; i <= 4; i++) {
      const s = svc.recordFailure('Owner@Example.com', t0 + i * 1000);
      expect(s.locked).toBe(false);
      expect(s.failures).toBe(i);
    }

    // 5th failure locks for 5 minutes (300s)
    const tier1 = svc.recordFailure('owner@example.com', t0 + 5_000);
    expect(tier1.locked).toBe(true);
    expect(tier1.retryAfterSeconds).toBe(300);

    // 8th failure locks for 15 minutes (900s)
    svc.recordFailure('owner@example.com', t0 + 6_000);
    svc.recordFailure('owner@example.com', t0 + 7_000);
    const tier2 = svc.recordFailure('owner@example.com', t0 + 8_000);
    expect(tier2.locked).toBe(true);
    expect(tier2.retryAfterSeconds).toBe(900);

    // 10th failure locks for 60 minutes (3600s)
    svc.recordFailure('owner@example.com', t0 + 9_000);
    const tier3 = svc.recordFailure('owner@example.com', t0 + 10_000);
    expect(tier3.locked).toBe(true);
    expect(tier3.retryAfterSeconds).toBe(3600);

    // After 60 minutes elapse, account is unlocked
    expect(svc.checkStatus('owner@example.com', t0 + 10_000 + 3_600_001).locked).toBe(false);

    // Successful auth clears counters completely
    svc.recordSuccess('owner@example.com');
    expect(svc.checkStatus('owner@example.com', t0 + 11_000)).toEqual({
      locked: false,
      failures: 0,
      retryAfterSeconds: 0,
      lockedUntilMs: null,
    });
  });

  it('Defect #3 negative control: brute-forcing one account never locks out another account', () => {
    const svc = new AccountLockoutService();
    const now = 1_750_000_000_000;

    for (let i = 0; i < 12; i++) {
      svc.recordFailure('victim@tenant-a.com', now + i * 100);
    }
    expect(svc.checkStatus('victim@tenant-a.com', now + 2000).locked).toBe(true);
    expect(svc.checkStatus('innocent@tenant-b.com', now + 2000).locked).toBe(false);
  });

  it('enforces bounded memory capacity via LRU eviction', () => {
    const svc = new AccountLockoutService({ maxEntries: 3 });
    const now = 1_750_000_000_000;
    svc.recordFailure('a@x.com', now);
    svc.recordFailure('b@x.com', now + 1);
    svc.recordFailure('c@x.com', now + 2);
    svc.recordFailure('d@x.com', now + 3);
    expect(svc.trackedCount()).toBe(3);
  });
});
