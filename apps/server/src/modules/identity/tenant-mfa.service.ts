import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { decryptToken, encryptToken } from '../../core/crypto/token-crypto';
import {
  buildOtpAuthUri,
  consumeRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from '../../core/auth/totp-mfa.util';
import { AuthSecurityService } from './auth-security.service';

export interface StoredMfaRecord {
  enabled: boolean;
  encryptedSecret?: string | null;
  pendingEncryptedSecret?: string | null;
  recoveryCodeHashes?: string[];
  pendingRecoveryCodeHashes?: string[];
  lastAcceptedStep?: number | null;
  enrolledAt?: string | null;
}

export interface MfaRequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface TenantMfaStatus {
  enabled: boolean;
  pendingEnrollment: boolean;
  enrolledAt: string | null;
  recoveryCodesRemaining: number;
}

export interface TenantMfaEnrollmentStart {
  secret: string;
  otpauthUri: string;
  recoveryCodes: string[];
}

export interface TenantMfaLoginCredentials {
  totpCode?: string;
  recoveryCode?: string;
}

const MFA_ISSUER = 'KEYFLOWOS';

function asMetaObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) };
  }
  return {};
}

function readMfaRecord(metaData: unknown): StoredMfaRecord {
  const obj = asMetaObject(metaData);
  const raw = obj.mfa;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false };
  }
  const rec = raw as Record<string, unknown>;
  return {
    enabled: rec.enabled === true,
    encryptedSecret: typeof rec.encryptedSecret === 'string' ? rec.encryptedSecret : null,
    pendingEncryptedSecret:
      typeof rec.pendingEncryptedSecret === 'string' ? rec.pendingEncryptedSecret : null,
    recoveryCodeHashes: Array.isArray(rec.recoveryCodeHashes)
      ? rec.recoveryCodeHashes.filter((h): h is string => typeof h === 'string')
      : [],
    pendingRecoveryCodeHashes: Array.isArray(rec.pendingRecoveryCodeHashes)
      ? rec.pendingRecoveryCodeHashes.filter((h): h is string => typeof h === 'string')
      : [],
    lastAcceptedStep:
      typeof rec.lastAcceptedStep === 'number' && Number.isFinite(rec.lastAcceptedStep)
        ? rec.lastAcceptedStep
        : null,
    enrolledAt: typeof rec.enrolledAt === 'string' ? rec.enrolledAt : null,
  };
}

/**
 * LC-D41 Wave 41 (EG-017 / LIB-00421 / M01 & M02): Tenant TOTP MFA lifecycle & login gate.
 *
 * Uses zero-dependency RFC 6238 TOTP (`totp-mfa.util.ts`) with:
 *   - AES-256-GCM secret encryption at rest (`token-crypto.ts`)
 *   - Monotonic `lastAcceptedStep` replay protection
 *   - Single-use SHA-256 hashed recovery codes
 *   - Postgres-backed per-user verification rate limiting & append-only `AuthAuditLog`
 */
@Injectable()
export class TenantMfaService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuthSecurityService) private readonly authSec: AuthSecurityService,
  ) {}

  async getStatus(userId: string): Promise<TenantMfaStatus> {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, metaData: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const mfa = readMfaRecord(user.metaData);
    return {
      enabled: mfa.enabled,
      pendingEnrollment: !mfa.enabled && Boolean(mfa.pendingEncryptedSecret),
      enrolledAt: mfa.enabled ? (mfa.enrolledAt ?? null) : null,
      recoveryCodesRemaining: mfa.enabled ? (mfa.recoveryCodeHashes?.length ?? 0) : 0,
    };
  }

  async beginEnrollment(
    userId: string,
    fallbackEmail: string | undefined,
    meta: MfaRequestMeta = {},
  ): Promise<TenantMfaEnrollmentStart> {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, metaData: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const current = readMfaRecord(user.metaData);
    if (current.enabled) {
      throw new BadRequestException({
        code: 'mfa_already_enabled',
        message: 'Two-factor authentication is already enabled for this account.',
      });
    }

    const secret = generateTotpSecret();
    const encryptedSecret = encryptToken(secret);
    if (!encryptedSecret) {
      throw new BadRequestException('Unable to encrypt TOTP secret');
    }
    const recovery = generateRecoveryCodes(10);
    const accountName = user.email || fallbackEmail || user.id;
    const otpauthUri = buildOtpAuthUri({
      issuer: MFA_ISSUER,
      accountName,
      secretBase32: secret,
    });

    const nextMeta = asMetaObject(user.metaData);
    nextMeta.mfa = {
      enabled: false,
      encryptedSecret: null,
      pendingEncryptedSecret: encryptedSecret,
      recoveryCodeHashes: [],
      pendingRecoveryCodeHashes: recovery.hashedCodes,
      lastAcceptedStep: null,
      enrolledAt: null,
    } satisfies StoredMfaRecord;

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { metaData: nextMeta as never },
    });

    await this.authSec.audit({
      event: 'mfa_enroll_started',
      outcome: 'success',
      email: user.email,
      userId: user.id,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return {
      secret,
      otpauthUri,
      recoveryCodes: recovery.plaintextCodes,
    };
  }

  async confirmEnrollment(
    userId: string,
    code: string,
    meta: MfaRequestMeta = {},
    nowMs = Date.now(),
  ): Promise<TenantMfaStatus> {
    await this.authSec.enforce(AuthSecurityService.RULES.MFA_VERIFY_USER, userId);

    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, metaData: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const mfa = readMfaRecord(user.metaData);
    if (mfa.enabled) {
      throw new BadRequestException({
        code: 'mfa_already_enabled',
        message: 'Two-factor authentication is already enabled.',
      });
    }
    if (!mfa.pendingEncryptedSecret) {
      throw new BadRequestException({
        code: 'mfa_enrollment_not_started',
        message: 'No pending two-factor authentication enrollment found.',
      });
    }

    const secret = decryptToken(mfa.pendingEncryptedSecret);
    if (!secret) {
      throw new BadRequestException({
        code: 'mfa_secret_corrupted',
        message: 'Stored enrollment secret could not be decrypted. Please restart enrollment.',
      });
    }

    const result = verifyTotpCode(secret, code, {
      timestampMs: nowMs,
      lastAcceptedStep: mfa.lastAcceptedStep ?? null,
    });
    if (!result.valid) {
      await this.authSec.audit({
        event: 'mfa_challenge_failed',
        outcome: 'failure',
        email: user.email,
        userId: user.id,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        reason: `enroll_${result.reason.toLowerCase()}`,
      });
      throw new UnauthorizedException({
        code: 'mfa_invalid_code',
        message: 'Invalid two-factor authentication code.',
      });
    }

    const enrolledAt = new Date(nowMs).toISOString();
    const hashes = mfa.pendingRecoveryCodeHashes ?? [];
    const nextMeta = asMetaObject(user.metaData);
    nextMeta.mfa = {
      enabled: true,
      encryptedSecret: mfa.pendingEncryptedSecret,
      pendingEncryptedSecret: null,
      recoveryCodeHashes: hashes,
      pendingRecoveryCodeHashes: [],
      lastAcceptedStep: result.acceptedStep,
      enrolledAt,
    } satisfies StoredMfaRecord;

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { metaData: nextMeta as never },
    });

    await this.authSec.audit({
      event: 'mfa_enabled',
      outcome: 'success',
      email: user.email,
      userId: user.id,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return {
      enabled: true,
      pendingEnrollment: false,
      enrolledAt,
      recoveryCodesRemaining: hashes.length,
    };
  }

  /**
   * Verifies MFA for an authenticating tenant user by email.
   * No-op when the user has not enabled TOTP MFA. Fail-closed when MFA is enabled.
   */
  async verifyForLogin(
    email: string,
    credentials: TenantMfaLoginCredentials,
    meta: MfaRequestMeta = {},
    nowMs = Date.now(),
  ): Promise<{ required: boolean; method?: 'totp' | 'recovery_code' }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.client.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, email: true, metaData: true },
    });
    if (!user) {
      return { required: false };
    }

    const mfa = readMfaRecord(user.metaData);
    if (!mfa.enabled || !mfa.encryptedSecret) {
      return { required: false };
    }

    const method = await this.verifyActiveFactor(user, mfa, credentials, meta, nowMs, 'login');
    return { required: true, method };
  }

  async disable(
    userId: string,
    credentials: TenantMfaLoginCredentials,
    meta: MfaRequestMeta = {},
    nowMs = Date.now(),
  ): Promise<TenantMfaStatus> {
    await this.authSec.enforce(AuthSecurityService.RULES.MFA_VERIFY_USER, userId);

    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, metaData: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const mfa = readMfaRecord(user.metaData);
    if (!mfa.enabled || !mfa.encryptedSecret) {
      throw new BadRequestException({
        code: 'mfa_not_enabled',
        message: 'Two-factor authentication is not enabled.',
      });
    }

    await this.verifyActiveFactor(user, mfa, credentials, meta, nowMs, 'disable');

    const nextMeta = asMetaObject(user.metaData);
    nextMeta.mfa = {
      enabled: false,
      encryptedSecret: null,
      pendingEncryptedSecret: null,
      recoveryCodeHashes: [],
      pendingRecoveryCodeHashes: [],
      lastAcceptedStep: null,
      enrolledAt: null,
    } satisfies StoredMfaRecord;

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { metaData: nextMeta as never },
    });

    await this.authSec.audit({
      event: 'mfa_disabled',
      outcome: 'success',
      email: user.email,
      userId: user.id,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return {
      enabled: false,
      pendingEnrollment: false,
      enrolledAt: null,
      recoveryCodesRemaining: 0,
    };
  }

  async regenerateRecoveryCodes(
    userId: string,
    totpCode: string,
    meta: MfaRequestMeta = {},
    nowMs = Date.now(),
  ): Promise<{ recoveryCodes: string[] }> {
    await this.authSec.enforce(AuthSecurityService.RULES.MFA_VERIFY_USER, userId);

    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, metaData: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const mfa = readMfaRecord(user.metaData);
    if (!mfa.enabled || !mfa.encryptedSecret) {
      throw new BadRequestException({
        code: 'mfa_not_enabled',
        message: 'Two-factor authentication is not enabled.',
      });
    }

    const secret = decryptToken(mfa.encryptedSecret);
    if (!secret) {
      throw new UnauthorizedException({
        code: 'mfa_secret_unavailable',
        message: 'Stored MFA secret could not be decrypted.',
      });
    }

    const check = verifyTotpCode(secret, totpCode, {
      timestampMs: nowMs,
      lastAcceptedStep: mfa.lastAcceptedStep ?? null,
    });
    if (!check.valid) {
      await this.authSec.audit({
        event: 'mfa_challenge_failed',
        outcome: 'failure',
        email: user.email,
        userId: user.id,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        reason: `regen_${check.reason.toLowerCase()}`,
      });
      throw new UnauthorizedException({
        code: 'mfa_invalid_code',
        message: 'Invalid two-factor authentication code.',
      });
    }

    const recovery = generateRecoveryCodes(10);
    const nextMeta = asMetaObject(user.metaData);
    nextMeta.mfa = {
      ...mfa,
      recoveryCodeHashes: recovery.hashedCodes,
      lastAcceptedStep: check.acceptedStep,
    } satisfies StoredMfaRecord;

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { metaData: nextMeta as never },
    });

    await this.authSec.audit({
      event: 'mfa_recovery_regenerated',
      outcome: 'success',
      email: user.email,
      userId: user.id,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });

    return { recoveryCodes: recovery.plaintextCodes };
  }

  private async verifyActiveFactor(
    user: { id: string; email: string; metaData: unknown },
    mfa: StoredMfaRecord,
    credentials: TenantMfaLoginCredentials,
    meta: MfaRequestMeta,
    nowMs: number,
    context: 'login' | 'disable',
  ): Promise<'totp' | 'recovery_code'> {
    const totpCode = credentials.totpCode?.trim();
    const recoveryCode = credentials.recoveryCode?.trim();

    if (!totpCode && !recoveryCode) {
      throw new UnauthorizedException({
        code: 'mfa_required',
        message: 'Two-factor authentication code is required.',
      });
    }

    if (totpCode) {
      const secret = mfa.encryptedSecret ? decryptToken(mfa.encryptedSecret) : null;
      if (!secret) {
        throw new UnauthorizedException({
          code: 'mfa_secret_unavailable',
          message: 'Stored MFA secret could not be decrypted.',
        });
      }
      const check = verifyTotpCode(secret, totpCode, {
        timestampMs: nowMs,
        lastAcceptedStep: mfa.lastAcceptedStep ?? null,
      });
      if (!check.valid) {
        await this.authSec.audit({
          event: 'mfa_challenge_failed',
          outcome: 'failure',
          email: user.email,
          userId: user.id,
          ip: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          reason: `${context}_${check.reason.toLowerCase()}`,
        });
        throw new UnauthorizedException({
          code: check.reason === 'REPLAYED_STEP' ? 'mfa_code_replayed' : 'mfa_invalid_code',
          message:
            check.reason === 'REPLAYED_STEP'
              ? 'This two-factor code has already been used. Wait for the next code.'
              : 'Invalid two-factor authentication code.',
        });
      }

      if (context === 'login') {
        const nextMeta = asMetaObject(user.metaData);
        nextMeta.mfa = {
          ...mfa,
          lastAcceptedStep: check.acceptedStep,
        } satisfies StoredMfaRecord;
        await this.prisma.client.user.update({
          where: { id: user.id },
          data: { metaData: nextMeta as never },
        });
      }
      return 'totp';
    }

    const hashes = mfa.recoveryCodeHashes ?? [];
    const consumed = consumeRecoveryCode(recoveryCode ?? '', hashes);
    if (!consumed.valid) {
      await this.authSec.audit({
        event: 'mfa_challenge_failed',
        outcome: 'failure',
        email: user.email,
        userId: user.id,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        reason: `${context}_invalid_recovery_code`,
      });
      throw new UnauthorizedException({
        code: 'mfa_invalid_recovery_code',
        message: 'Invalid two-factor recovery code.',
      });
    }

    if (context === 'login') {
      const nextMeta = asMetaObject(user.metaData);
      nextMeta.mfa = {
        ...mfa,
        recoveryCodeHashes: consumed.remainingHashes,
      } satisfies StoredMfaRecord;
      await this.prisma.client.user.update({
        where: { id: user.id },
        data: { metaData: nextMeta as never },
      });
    }

    await this.authSec.audit({
      event: 'mfa_recovery_used',
      outcome: 'success',
      email: user.email,
      userId: user.id,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
      metadata: { context, remainingCodes: consumed.remainingHashes.length },
    });

    return 'recovery_code';
  }
}
