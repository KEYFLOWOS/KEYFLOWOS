import 'reflect-metadata';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { HttpException, HttpStatus, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AccountLockoutService, DEFAULT_LOCKOUT_POLICY } from '../../core/auth/account-lockout.service';
import { generateTotpCode } from '../../core/auth/totp-mfa.util';
import { IdentityController } from './identity.controller';
import { TenantMfaService } from './tenant-mfa.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuthSecurityService } from './auth-security.service';

function makeReq(ip = '203.0.113.10'): Request {
  return {
    ip,
    headers: { 'user-agent': 'vitest-agent/1.0' },
    socket: { remoteAddress: ip },
  } as unknown as Request;
}

describe('IdentityController.login per-account lockout + tenant MFA (LC-D41 Wave 41b / EG-017)', () => {
  let usersByEmail: Map<string, { id: string; email: string; metaData: Record<string, unknown> }>;
  let auditCalls: Array<Record<string, unknown>>;
  let signInMock: ReturnType<typeof vi.fn>;
  let lockout: AccountLockoutService;
  let tenantMfa: TenantMfaService;
  let controller: IdentityController;

  beforeEach(() => {
    usersByEmail = new Map([
      ['alice@keyflow.test', { id: 'usr_alice', email: 'alice@keyflow.test', metaData: {} }],
      ['bob@keyflow.test', { id: 'usr_bob', email: 'bob@keyflow.test', metaData: {} }],
    ]);
    auditCalls = [];

    const prisma = {
      client: {
        user: {
          findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
            if (where.email) {
              const u = usersByEmail.get(where.email);
              return u ? { ...u } : null;
            }
            if (where.id) {
              for (const u of usersByEmail.values()) {
                if (u.id === where.id) return { ...u };
              }
            }
            return null;
          }),
          update: vi.fn(async ({ where, data }: { where: { id: string }; data: { metaData: Record<string, unknown> } }) => {
            for (const [email, u] of usersByEmail.entries()) {
              if (u.id === where.id) {
                const updated = { ...u, metaData: data.metaData };
                usersByEmail.set(email, updated);
                return { ...updated };
              }
            }
            return null;
          }),
        },
      },
    } as unknown as PrismaService;

    const authSec = {
      enforce: vi.fn(async () => undefined),
      audit: vi.fn(async (entry: Record<string, unknown>) => {
        auditCalls.push(entry);
      }),
    } as unknown as AuthSecurityService;

    signInMock = vi.fn(async (email: string, password: string) => {
      if (password !== 'CorrectPassword123!') {
        throw new UnauthorizedException('Invalid login credentials');
      }
      return {
        accessToken: 'header.e30.sig',
        refreshToken: `refresh_${email}`,
      };
    });

    lockout = new AccountLockoutService({
      ...DEFAULT_LOCKOUT_POLICY,
      maxAttemptsBeforeLockout: 3,
      baseLockoutMs: 60_000,
    });
    tenantMfa = new TenantMfaService(prisma, authSec);

    controller = new IdentityController(
      {} as never,
      {} as never,
      {} as never,
      { signInWithPassword: signInMock } as never,
      authSec,
      {} as never,
      prisma,
      {} as never,
      {} as never,
      undefined,
      lockout,
      tenantMfa,
    );
  });

  it('locks a brute-forced account with HTTP 429 ACCOUNT_LOCKED without locking out a peer behind the same NAT IP', async () => {
    const sharedIpReq = makeReq('198.51.100.42');

    // 3 failed logins lock alice@keyflow.test
    for (let i = 0; i < 3; i++) {
      await expect(
        controller.login({ email: 'alice@keyflow.test', password: 'wrong' }, sharedIpReq),
      ).rejects.toThrow(UnauthorizedException);
    }
    expect(signInMock).toHaveBeenCalledTimes(3);

    // 4th attempt is blocked BEFORE contacting Supabase Auth with 429 ACCOUNT_LOCKED
    let lockedErr: unknown;
    try {
      await controller.login({ email: 'alice@keyflow.test', password: 'CorrectPassword123!' }, sharedIpReq);
    } catch (err) {
      lockedErr = err;
    }
    expect(lockedErr).toBeInstanceOf(HttpException);
    expect((lockedErr as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect((lockedErr as HttpException).getResponse()).toMatchObject({
      code: 'ACCOUNT_LOCKED',
    });
    expect(signInMock).toHaveBeenCalledTimes(3);
    expect(auditCalls.some((e) => e.event === 'account_locked' && e.email === 'alice@keyflow.test')).toBe(true);

    // Peer behind the exact same NAT IP logs in seamlessly (isolated per-account bucket)
    const bobRes = await controller.login(
      { email: 'bob@keyflow.test', password: 'CorrectPassword123!' },
      sharedIpReq,
    );
    expect(bobRes.status).toBe('authenticated');
    expect(bobRes.email).toBe('bob@keyflow.test');
  });

  it('enforces tenant TOTP MFA and single-use recovery codes on login without counting mfa_required prompts as lockout failures', async () => {
    const req = makeReq('198.51.100.77');

    // Enroll and confirm MFA for alice
    const enrolled = await tenantMfa.beginEnrollment('usr_alice', 'alice@keyflow.test');
    const enrollCode = generateTotpCode(enrolled.secret);
    await tenantMfa.confirmEnrollment('usr_alice', enrollCode);

    // Login without TOTP code -> fails closed with 401 mfa_required AND does not lock account
    for (let i = 0; i < 4; i++) {
      let err: unknown;
      try {
        await controller.login({ email: 'alice@keyflow.test', password: 'CorrectPassword123!' }, req);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(UnauthorizedException);
      expect((err as UnauthorizedException).getResponse()).toMatchObject({ code: 'mfa_required' });
    }
    expect(lockout.checkStatus('alice@keyflow.test').locked).toBe(false);

    // Wrong TOTP code -> rejected with mfa_invalid_code AND increments lockout counter
    await expect(
      controller.login(
        { email: 'alice@keyflow.test', password: 'CorrectPassword123!', totpCode: '000000' },
        req,
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(lockout.checkStatus('alice@keyflow.test').consecutiveFailures).toBe(1);

    // Valid single-use recovery code -> succeeds & resets lockout failures to 0
    const recovery = enrolled.recoveryCodes[0];
    const ok = await controller.login(
      { email: 'alice@keyflow.test', password: 'CorrectPassword123!', recoveryCode: recovery },
      req,
    );
    expect(ok.status).toBe('authenticated');
    expect(lockout.checkStatus('alice@keyflow.test').consecutiveFailures).toBe(0);

    // Reusing the consumed recovery code -> rejected
    await expect(
      controller.login(
        { email: 'alice@keyflow.test', password: 'CorrectPassword123!', recoveryCode: recovery },
        req,
      ),
    ).rejects.toThrow(UnauthorizedException);
  });
});
