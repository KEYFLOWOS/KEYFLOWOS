import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpException, HttpStatus, UnauthorizedException } from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AccountLockoutService } from '../../core/auth/account-lockout.service';
import { generateTotpCode, generateTotpSecret } from '../../core/auth/totp-mfa.util';

describe('AdminAuthController — LC-D41 Wave 36 (EG-017) lockout & TOTP MFA enforcement', () => {
  const originalTotpSecret = process.env.ADMIN_TOTP_SECRET;

  beforeEach(() => {
    delete process.env.ADMIN_TOTP_SECRET;
  });

  afterEach(() => {
    if (originalTotpSecret === undefined) {
      delete process.env.ADMIN_TOTP_SECRET;
    } else {
      process.env.ADMIN_TOTP_SECRET = originalTotpSecret;
    }
  });

  function makeAdminAuthMock(validEmail = 'admin@keyflowos.com', validPassword = 'correct-password') {
    return {
      validateCredentials: vi.fn(async (email: string, password: string) => {
        if (email.trim().toLowerCase() === validEmail && password === validPassword) {
          return { id: 'admin-1', email: validEmail, role: 'SUPER_ADMIN' };
        }
        return null;
      }),
      generateToken: vi.fn(() => 'signed.admin.token'),
      revokeAllTokens: vi.fn(async () => undefined),
    } as unknown as AdminAuthService;
  }

  it('enforces progressive per-account lockout after 5 failures without locking unrelated accounts', async () => {
    const adminAuth = makeAdminAuthMock();
    const lockout = new AccountLockoutService();
    const ctrl = new AdminAuthController(adminAuth, lockout);

    for (let i = 0; i < 5; i++) {
      await expect(
        ctrl.login({ email: 'admin@keyflowos.com', password: 'wrong-password' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }

    // 6th attempt must fail closed with HTTP 429 BEFORE touching validateCredentials.
    const callsBeforeLockout = (adminAuth.validateCredentials as ReturnType<typeof vi.fn>).mock.calls.length;
    try {
      await ctrl.login({ email: 'ADMIN@KEYFLOWOS.COM ', password: 'correct-password' });
      expect.unreachable('expected ACCOUNT_LOCKED 429');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      const body = (err as HttpException).getResponse() as Record<string, unknown>;
      expect(body.error).toBe('ACCOUNT_LOCKED');
      expect(Number(body.retryAfterSeconds)).toBeGreaterThan(0);
    }
    expect((adminAuth.validateCredentials as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBeforeLockout);

    // Unrelated account on the same instance must NOT be affected (shared-IP isolation).
    expect(lockout.checkStatus('other@keyflowos.com').locked).toBe(false);
  });

  it('clears prior lockout failures on successful login', async () => {
    const adminAuth = makeAdminAuthMock();
    const lockout = new AccountLockoutService();
    const ctrl = new AdminAuthController(adminAuth, lockout);

    for (let i = 0; i < 3; i++) {
      await expect(
        ctrl.login({ email: 'admin@keyflowos.com', password: 'bad' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
    expect(lockout.checkStatus('admin@keyflowos.com').failures).toBe(3);

    const res = await ctrl.login({ email: 'admin@keyflowos.com', password: 'correct-password' });
    expect(res.accessToken).toBe('signed.admin.token');
    expect(lockout.checkStatus('admin@keyflowos.com').failures).toBe(0);
  });

  it('requires valid RFC 6238 TOTP code with anti-replay protection when ADMIN_TOTP_SECRET is configured', async () => {
    vi.useFakeTimers();
    try {
      const fixedNow = Date.UTC(2026, 11, 11, 12, 0, 15);
      vi.setSystemTime(fixedNow);

      const secret = generateTotpSecret();
      process.env.ADMIN_TOTP_SECRET = secret;

      const adminAuth = makeAdminAuthMock();
      const lockout = new AccountLockoutService();
      const ctrl = new AdminAuthController(adminAuth, lockout);

      // Missing TOTP code -> rejected and counted as a failure.
      await expect(
        ctrl.login({ email: 'admin@keyflowos.com', password: 'correct-password' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(lockout.checkStatus('admin@keyflowos.com').failures).toBe(1);

      const validCode = generateTotpCode(secret, { timestampMs: fixedNow });
      const windowCodes = new Set([
        generateTotpCode(secret, { timestampMs: fixedNow - 30_000 }),
        validCode,
        generateTotpCode(secret, { timestampMs: fixedNow + 30_000 }),
      ]);
      const wrongCode = ['000000', '111111', '222222', '999999'].find((c) => !windowCodes.has(c))!;

      // Wrong TOTP code -> rejected and counted as a failure.
      await expect(
        ctrl.login({ email: 'admin@keyflowos.com', password: 'correct-password', totpCode: wrongCode }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(lockout.checkStatus('admin@keyflowos.com').failures).toBe(2);

      // Valid TOTP code -> succeeds and clears failure counter.
      const res = await ctrl.login({
        email: 'admin@keyflowos.com',
        password: 'correct-password',
        totpCode: validCode,
      });
      expect(res.accessToken).toBe('signed.admin.token');
      expect(lockout.checkStatus('admin@keyflowos.com').failures).toBe(0);

      // Replaying the exact same code within the same 30s step -> rejected (REPLAYED_STEP).
      await expect(
        ctrl.login({
          email: 'admin@keyflowos.com',
          password: 'correct-password',
          totpCode: validCode,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(lockout.checkStatus('admin@keyflowos.com').failures).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('remains backward-compatible when constructed without AccountLockoutService', async () => {
    const adminAuth = makeAdminAuthMock();
    const ctrl = new AdminAuthController(adminAuth);
    const res = await ctrl.login({ email: 'admin@keyflowos.com', password: 'correct-password' });
    expect(res.accessToken).toBe('signed.admin.token');
  });

  it('Wave 8 multi-pod Redis TOTP replay protection blocks reusing an accepted code on a second pod', async () => {
    vi.useFakeTimers();
    try {
      const fixedNow = Date.UTC(2026, 11, 11, 12, 5, 15);
      vi.setSystemTime(fixedNow);

      const secret = generateTotpSecret();
      process.env.ADMIN_TOTP_SECRET = secret;

      const store = new Map<string, string>();
      const sharedRedis = {
        get: vi.fn(async (k: string) => store.get(k) ?? null),
        set: vi.fn(async (k: string, v: string) => {
          store.set(k, v);
        }),
        setNx: vi.fn(async (k: string, v: string) => {
          if (store.has(k)) return false;
          store.set(k, v);
          return true;
        }),
      } as any;

      const podA = new AdminAuthController(makeAdminAuthMock(), new AccountLockoutService(), sharedRedis);
      const podB = new AdminAuthController(makeAdminAuthMock(), new AccountLockoutService(), sharedRedis);

      const validCode = generateTotpCode(secret, { timestampMs: fixedNow });
      const resA = await podA.login({
        email: 'admin@keyflowos.com',
        password: 'correct-password',
        totpCode: validCode,
      });
      expect(resA.accessToken).toBe('signed.admin.token');

      // Replaying the exact same OTP code on Pod B MUST fail closed via shared Redis state!
      await expect(
        podB.login({
          email: 'admin@keyflowos.com',
          password: 'correct-password',
          totpCode: validCode,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(sharedRedis.setNx).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
