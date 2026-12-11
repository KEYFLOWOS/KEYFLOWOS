import 'reflect-metadata';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { generateTotpCode } from '../../core/auth/totp-mfa.util';
import { isTokenEncrypted } from '../../core/crypto/token-crypto';
import { TenantMfaService } from './tenant-mfa.service';
import { TenantMfaController } from './tenant-mfa.controller';
import { AuthGuard } from '../../core/auth/auth.guard';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuthSecurityService } from './auth-security.service';

describe('TenantMfaService (LC-D41 Wave 41a / EG-017)', () => {
  let userRow: { id: string; email: string; metaData: Record<string, unknown> };
  let prisma: PrismaService;
  let authSec: AuthSecurityService;
  let auditCalls: Array<Record<string, unknown>>;
  let enforceCalls: Array<{ scope: string; subject: string }>;
  let service: TenantMfaService;

  beforeEach(() => {
    userRow = {
      id: 'usr_mfa_1',
      email: 'owner@keyflow.test',
      metaData: { theme: 'dark' },
    };
    auditCalls = [];
    enforceCalls = [];

    prisma = {
      client: {
        user: {
          findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
            if (where.id && where.id === userRow.id) return { ...userRow };
            if (where.email && where.email === userRow.email) return { ...userRow };
            return null;
          }),
          update: vi.fn(async ({ where, data }: { where: { id: string }; data: { metaData: Record<string, unknown> } }) => {
            if (where.id === userRow.id) {
              userRow = { ...userRow, metaData: data.metaData };
            }
            return { ...userRow };
          }),
        },
      },
    } as unknown as PrismaService;

    authSec = {
      enforce: vi.fn(async (rule: { scope: string }, subject: string) => {
        enforceCalls.push({ scope: rule.scope, subject });
      }),
      audit: vi.fn(async (entry: Record<string, unknown>) => {
        auditCalls.push(entry);
      }),
    } as unknown as AuthSecurityService;

    service = new TenantMfaService(prisma, authSec);
  });

  it('encrypts TOTP secret at rest, preserves existing user metaData, and confirms enrollment', async () => {
    const initial = await service.getStatus(userRow.id);
    expect(initial).toEqual({
      enabled: false,
      pendingEnrollment: false,
      enrolledAt: null,
      recoveryCodesRemaining: 0,
    });

    const start = await service.beginEnrollment(userRow.id, userRow.email, { ip: '127.0.0.1' });
    expect(start.secret).toMatch(/^[A-Z2-7]+$/);
    expect(start.otpauthUri).toContain('otpauth://totp/KEYFLOWOS');
    expect(start.recoveryCodes).toHaveLength(10);

    // Stored secret must be encrypted (never plaintext) and unrelated metaData preserved
    const storedPending = (userRow.metaData.mfa as Record<string, unknown>).pendingEncryptedSecret as string;
    expect(isTokenEncrypted(storedPending)).toBe(true);
    expect(storedPending).not.toContain(start.secret);
    expect(userRow.metaData.theme).toBe('dark');

    const pendingStatus = await service.getStatus(userRow.id);
    expect(pendingStatus.enabled).toBe(false);
    expect(pendingStatus.pendingEnrollment).toBe(true);

    // Reject wrong TOTP code during confirmation
    const t0 = 1_800_000_000_000;
    await expect(service.confirmEnrollment(userRow.id, '000000', {}, t0)).rejects.toThrow(
      UnauthorizedException,
    );

    // Confirm with valid TOTP code
    const validCode = generateTotpCode(start.secret, { timestampMs: t0 });
    const confirmed = await service.confirmEnrollment(userRow.id, validCode, { ip: '127.0.0.1' }, t0);
    expect(confirmed.enabled).toBe(true);
    expect(confirmed.pendingEnrollment).toBe(false);
    expect(confirmed.recoveryCodesRemaining).toBe(10);
    expect(enforceCalls.length).toBeGreaterThanOrEqual(2);
    expect(auditCalls.some((e) => e.event === 'mfa_enabled' && e.outcome === 'success')).toBe(true);
  });

  it('enforces MFA on login, blocks TOTP replay within the same step, and consumes single-use recovery codes', async () => {
    // Before enrollment, login requires no MFA
    const pre = await service.verifyForLogin(userRow.email, {});
    expect(pre).toEqual({ required: false });

    const t0 = 1_800_000_000_000;
    const start = await service.beginEnrollment(userRow.id, userRow.email);
    const enrollCode = generateTotpCode(start.secret, { timestampMs: t0 });
    await service.confirmEnrollment(userRow.id, enrollCode, {}, t0);

    // Missing factor -> fail closed with mfa_required
    await expect(service.verifyForLogin(userRow.email, {}, {}, t0 + 30_000)).rejects.toThrow(
      UnauthorizedException,
    );

    // Replaying the exact enrollment step code -> rejected (REPLAYED_STEP)
    await expect(
      service.verifyForLogin(userRow.email, { totpCode: enrollCode }, {}, t0),
    ).rejects.toThrow(UnauthorizedException);

    // Next 30s window valid TOTP -> accepted
    const t1 = t0 + 30_000;
    const nextCode = generateTotpCode(start.secret, { timestampMs: t1 });
    const okTotp = await service.verifyForLogin(userRow.email, { totpCode: nextCode }, {}, t1);
    expect(okTotp).toEqual({ required: true, method: 'totp' });

    // Replaying nextCode in same window -> rejected
    await expect(
      service.verifyForLogin(userRow.email, { totpCode: nextCode }, {}, t1),
    ).rejects.toThrow(UnauthorizedException);

    // Single-use recovery code works once and shrinks remaining count 10 -> 9
    const firstRecovery = start.recoveryCodes[0];
    const okRecovery = await service.verifyForLogin(
      userRow.email,
      { recoveryCode: firstRecovery },
      {},
      t1 + 30_000,
    );
    expect(okRecovery).toEqual({ required: true, method: 'recovery_code' });
    expect((await service.getStatus(userRow.id)).recoveryCodesRemaining).toBe(9);

    // Reusing the same recovery code -> rejected
    await expect(
      service.verifyForLogin(userRow.email, { recoveryCode: firstRecovery }, {}, t1 + 60_000),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('regenerates recovery codes and disables MFA only with valid factor', async () => {
    const t0 = 1_800_000_000_000;
    const start = await service.beginEnrollment(userRow.id, userRow.email);
    await service.confirmEnrollment(
      userRow.id,
      generateTotpCode(start.secret, { timestampMs: t0 }),
      {},
      t0,
    );

    // Re-enrolling while already enabled fails
    await expect(service.beginEnrollment(userRow.id, userRow.email)).rejects.toThrow(
      BadRequestException,
    );

    // Regenerate recovery codes with next TOTP step
    const t1 = t0 + 30_000;
    const regen = await service.regenerateRecoveryCodes(
      userRow.id,
      generateTotpCode(start.secret, { timestampMs: t1 }),
      {},
      t1,
    );
    expect(regen.recoveryCodes).toHaveLength(10);
    expect(regen.recoveryCodes[0]).not.toBe(start.recoveryCodes[0]);

    // Disable with fresh recovery code
    const disabled = await service.disable(
      userRow.id,
      { recoveryCode: regen.recoveryCodes[0] },
      {},
      t1 + 30_000,
    );
    expect(disabled.enabled).toBe(false);
    expect(disabled.recoveryCodesRemaining).toBe(0);
    expect(auditCalls.some((e) => e.event === 'mfa_disabled' && e.outcome === 'success')).toBe(true);
  });

  it('protects TenantMfaController class with AuthGuard (fail-closed)', () => {
    const guards = Reflect.getMetadata('__guards__', TenantMfaController) as unknown[] | undefined;
    expect(guards).toBeDefined();
    expect(guards).toContain(AuthGuard);
  });
});
