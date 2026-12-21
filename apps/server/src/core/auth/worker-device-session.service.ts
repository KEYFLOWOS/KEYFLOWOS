import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { logoutRevocationKey } from './auth.middleware';

export const WORKER_SESSION_ROLLING_TTL_DAYS = 90;
export const WORKER_SESSION_REVOCATION_TTL_SECONDS = 60 * 60 * 24 * 90;

export function workerSessionRevocationKey(businessId: string, userId: string): string {
  return `auth:worker_session:revoked:${businessId}:${userId}`;
}

export interface IssueWorkerDeviceSessionInput {
  businessId: string;
  userId: string;
  membershipId: string;
  deviceId: string;
  deviceLabel?: string | null;
}

export interface IssuedWorkerDeviceSession {
  sessionId: string;
  businessId: string;
  userId: string;
  membershipId: string;
  deviceId: string;
  tokenFamilyId: string;
  refreshToken: string;
  expiresAt: Date;
  rotationCount: number;
}

export interface RotateWorkerDeviceSessionInput {
  businessId: string;
  deviceId: string;
  refreshToken: string;
}

export interface RotatedWorkerDeviceSession extends IssuedWorkerDeviceSession {
  role: string;
}

export interface VerifyWorkerDeviceSessionInput {
  businessId: string;
  userId: string;
  membershipId: string;
  deviceSessionId?: string | null;
}

export interface VerifiedWorkerSession {
  userId: string;
  membershipId: string;
  role: string;
  deviceSessionId: string | null;
}

export interface RevokeWorkerSessionsInput {
  businessId: string;
  membershipId: string;
  userId?: string;
  revokedByUserId: string;
  reason: string;
}

/**
 * D-414 Ruling #5 (OQ-E3-02):
 * Persistent, device-bound rotating refresh sessions for signed-in workers.
 *
 * Workers stay automatically signed in across shifts via rolling token rotation
 * on their bound device UNTIL an owner/admin manually removes or suspends them
 * (or revokes the device), at which point both database rows and Redis revocation
 * cutoffs immediately invalidate the session and block/nullify any subsequent work
 * completion attempts.
 */
@Injectable()
export class WorkerDeviceSessionService {
  private readonly logger = new Logger(WorkerDeviceSessionService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  private constantTimeHashEquals(a: string | null | undefined, b: string): boolean {
    if (!a || a.length !== b.length) return false;
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }

  private mintRawRefreshToken(): string {
    return `kf_wds_${randomBytes(32).toString('base64url')}`;
  }

  private mintFamilyId(): string {
    return `wdf_${randomBytes(16).toString('hex')}`;
  }

  private nextRollingExpiry(now: Date): Date {
    return new Date(now.getTime() + WORKER_SESSION_ROLLING_TTL_DAYS * 24 * 60 * 60 * 1000);
  }

  private async readRevocationCutoffEpochSec(businessId: string, userId: string): Promise<number | null> {
    if (!this.redis || typeof this.redis.get !== 'function') return null;
    try {
      const [globalRaw, bizRaw] = await Promise.all([
        this.redis.get(logoutRevocationKey(userId)),
        this.redis.get(workerSessionRevocationKey(businessId, userId)),
      ]);
      const parsed: number[] = [];
      for (const raw of [globalRaw, bizRaw]) {
        if (typeof raw === 'string' && raw.trim() !== '') {
          const n = Number(raw);
          if (Number.isFinite(n) && n > 0) {
            parsed.push(n);
          } else {
            // Unparseable legacy/corrupt revocation marker fails closed to "revoked now".
            parsed.push(Math.floor(Date.now() / 1000));
          }
        }
      }
      return parsed.length > 0 ? Math.max(...parsed) : null;
    } catch (err) {
      this.logger.warn(
        `Redis revocation cutoff lookup failed for business=${businessId} user=${userId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return null;
    }
  }

  private async stampRevocationCutoff(businessId: string, userId: string, epochSec: number): Promise<void> {
    if (!this.redis || typeof this.redis.set !== 'function') return;
    try {
      await this.redis.set(
        workerSessionRevocationKey(businessId, userId),
        String(epochSec),
        'EX',
        WORKER_SESSION_REVOCATION_TTL_SECONDS,
      );
    } catch (err) {
      this.logger.warn(
        `Redis worker-session revocation write failed for business=${businessId} user=${userId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /**
   * Issue or re-bind a persistent device session for a verified active business member.
   * Only the SHA-256 hash of the refresh secret is persisted; raw secret is returned once.
   */
  async issueDeviceSession(input: IssueWorkerDeviceSessionInput): Promise<IssuedWorkerDeviceSession> {
    const deviceId = input.deviceId.trim();
    if (!deviceId || deviceId.length > 191) {
      throw new BadRequestException('deviceId must be a non-empty string up to 191 characters');
    }

    const membership = await this.prisma.client.membership.findFirst({
      where: {
        id: input.membershipId,
        businessId: input.businessId,
        userId: input.userId,
      },
      select: { id: true, businessId: true, userId: true, role: true },
    });
    if (!membership) {
      throw new ForbiddenException('Active business membership is required to establish a persistent worker session.');
    }

    const now = new Date();
    const expiresAt = this.nextRollingExpiry(now);
    const rawRefreshToken = this.mintRawRefreshToken();
    const tokenHash = this.hashToken(rawRefreshToken);
    const tokenFamilyId = this.mintFamilyId();

    const row = await this.prisma.client.workerDeviceSession.upsert({
      where: {
        businessId_membershipId_deviceId: {
          businessId: input.businessId,
          membershipId: input.membershipId,
          deviceId,
        },
      },
      create: {
        businessId: input.businessId,
        userId: input.userId,
        membershipId: input.membershipId,
        deviceId,
        deviceLabel: input.deviceLabel?.trim() || null,
        tokenHash,
        tokenFamilyId,
        previousTokenHash: null,
        rotationCount: 0,
        status: 'ACTIVE',
        revokedAt: null,
        revokedByUserId: null,
        revokeReason: null,
        lastSeenAt: now,
        expiresAt,
      },
      update: {
        userId: input.userId,
        deviceLabel: input.deviceLabel?.trim() || null,
        tokenHash,
        tokenFamilyId,
        previousTokenHash: null,
        rotationCount: 0,
        status: 'ACTIVE',
        revokedAt: null,
        revokedByUserId: null,
        revokeReason: null,
        lastSeenAt: now,
        expiresAt,
      },
    });

    return {
      sessionId: row.id,
      businessId: row.businessId,
      userId: row.userId,
      membershipId: row.membershipId,
      deviceId: row.deviceId,
      tokenFamilyId: row.tokenFamilyId,
      refreshToken: rawRefreshToken,
      expiresAt: row.expiresAt,
      rotationCount: row.rotationCount,
    };
  }

  /**
   * Auto-sign-in / silent refresh rotation for a bound worker device.
   *
   * Security invariants:
   *  - Replaying a previously rotated refresh token triggers immediate family revocation.
   *  - Any manually revoked/suspended session, expired session, mismatched deviceId,
   *    deleted Membership, or Redis logout/member-removal cutoff fails closed (401).
   */
  async rotateDeviceSession(input: RotateWorkerDeviceSessionInput): Promise<RotatedWorkerDeviceSession> {
    const deviceId = input.deviceId.trim();
    const rawToken = input.refreshToken.trim();
    if (!deviceId || !rawToken) {
      throw new UnauthorizedException('Invalid worker device session credentials.');
    }

    const presentedHash = this.hashToken(rawToken);
    const now = new Date();

    const session = await this.prisma.client.workerDeviceSession.findFirst({
      where: {
        businessId: input.businessId,
        OR: [{ tokenHash: presentedHash }, { previousTokenHash: presentedHash }],
      },
      include: {
        membership: { select: { id: true, role: true, businessId: true, userId: true } },
      },
    });

    if (!session) {
      throw new UnauthorizedException('Worker device session not found or revoked.');
    }

    // Reuse detection: presenting the previous rotated token compromises the whole family!
    if (
      !this.constantTimeHashEquals(session.tokenHash, presentedHash) &&
      this.constantTimeHashEquals(session.previousTokenHash, presentedHash)
    ) {
      await this.prisma.client.workerDeviceSession.updateMany({
        where: { businessId: input.businessId, tokenFamilyId: session.tokenFamilyId },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          revokeReason: 'token_reuse_detected',
        },
      });
      await this.stampRevocationCutoff(input.businessId, session.userId, Math.floor(now.getTime() / 1000));
      throw new UnauthorizedException('Worker device session revoked due to refresh token reuse.');
    }

    if (session.deviceId !== deviceId) {
      throw new UnauthorizedException('Worker device binding mismatch.');
    }

    if (session.status !== 'ACTIVE' || session.revokedAt !== null) {
      throw new UnauthorizedException('Worker device session has been revoked or suspended.');
    }

    if (session.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedException('Worker device session expired.');
    }

    if (
      !session.membership ||
      session.membership.businessId !== input.businessId ||
      session.membership.userId !== session.userId
    ) {
      await this.prisma.client.workerDeviceSession.updateMany({
        where: { id: session.id, businessId: input.businessId },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          revokeReason: 'membership_missing',
        },
      });
      throw new UnauthorizedException('Worker membership is no longer active for this business.');
    }

    const cutoffSec = await this.readRevocationCutoffEpochSec(input.businessId, session.userId);
    const issuedOrSeenSec = Math.floor(Math.max(session.createdAt.getTime(), session.lastSeenAt.getTime()) / 1000);
    if (cutoffSec !== null && issuedOrSeenSec <= cutoffSec) {
      await this.prisma.client.workerDeviceSession.updateMany({
        where: { id: session.id, businessId: input.businessId },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          revokeReason: 'revocation_cutoff_exceeded',
        },
      });
      throw new UnauthorizedException('Worker device session invalidated by revocation cutoff.');
    }

    const nextRawToken = this.mintRawRefreshToken();
    const nextHash = this.hashToken(nextRawToken);
    const nextExpiry = this.nextRollingExpiry(now);

    const updated = await this.prisma.client.workerDeviceSession.update({
      where: { id: session.id },
      data: {
        previousTokenHash: session.tokenHash,
        tokenHash: nextHash,
        rotationCount: { increment: 1 },
        lastSeenAt: now,
        expiresAt: nextExpiry,
      },
    });

    return {
      sessionId: updated.id,
      businessId: updated.businessId,
      userId: updated.userId,
      membershipId: updated.membershipId,
      deviceId: updated.deviceId,
      tokenFamilyId: updated.tokenFamilyId,
      refreshToken: nextRawToken,
      expiresAt: updated.expiresAt,
      rotationCount: updated.rotationCount,
      role: session.membership.role,
    };
  }

  /**
   * Verify that a worker currently holds an active business membership AND (when
   * a deviceSessionId is attached) an active, unrevoked WorkerDeviceSession.
   */
  async verifyActiveWorkerSession(input: VerifyWorkerDeviceSessionInput): Promise<VerifiedWorkerSession> {
    if (!input.userId || !input.membershipId) {
      throw new ForbiddenException('Authenticated worker session is required.');
    }

    const membership = await this.prisma.client.membership.findFirst({
      where: {
        id: input.membershipId,
        businessId: input.businessId,
        userId: input.userId,
      },
      select: { id: true, role: true, userId: true, businessId: true },
    });
    if (!membership) {
      throw new ForbiddenException('Worker membership is inactive or removed; action nullified.');
    }

    const deviceSessionId = input.deviceSessionId?.trim() || null;
    if (deviceSessionId) {
      const now = new Date();
      const session = await this.prisma.client.workerDeviceSession.findFirst({
        where: {
          id: deviceSessionId,
          businessId: input.businessId,
          userId: input.userId,
          membershipId: input.membershipId,
        },
        select: { id: true, status: true, revokedAt: true, expiresAt: true, createdAt: true, lastSeenAt: true },
      });
      if (!session || session.status !== 'ACTIVE' || session.revokedAt !== null || session.expiresAt.getTime() <= now.getTime()) {
        throw new ForbiddenException('Worker device session is revoked, suspended, or expired; action nullified.');
      }
      const cutoffSec = await this.readRevocationCutoffEpochSec(input.businessId, input.userId);
      const issuedOrSeenSec = Math.floor(Math.max(session.createdAt.getTime(), session.lastSeenAt.getTime()) / 1000);
      if (cutoffSec !== null && issuedOrSeenSec <= cutoffSec) {
        throw new ForbiddenException('Worker device session was invalidated by revocation cutoff; action nullified.');
      }
    }

    return {
      userId: membership.userId,
      membershipId: membership.id,
      role: membership.role,
      deviceSessionId,
    };
  }

  /**
   * Immediately revoke every persistent device session for a member (called on manual
   * removal, suspension, or admin sign-out) and write the Redis cutoff marker.
   */
  async revokeSessionsForMember(input: RevokeWorkerSessionsInput): Promise<{ revokedCount: number }> {
    const now = new Date();
    const existing = await this.prisma.client.workerDeviceSession.findMany({
      where: {
        businessId: input.businessId,
        membershipId: input.membershipId,
        status: { not: 'REVOKED' },
      },
      select: { id: true, userId: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });

    const result = await this.prisma.client.workerDeviceSession.updateMany({
      where: {
        businessId: input.businessId,
        membershipId: input.membershipId,
        status: { not: 'REVOKED' },
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
        revokedByUserId: input.revokedByUserId,
        revokeReason: input.reason.trim() || 'manual_revocation',
      },
    });

    const userIds = new Set<string>();
    if (input.userId) userIds.add(input.userId);
    for (const row of existing) userIds.add(row.userId);
    const cutoffSec = Math.floor(now.getTime() / 1000);
    await Promise.all([...userIds].map((uid) => this.stampRevocationCutoff(input.businessId, uid, cutoffSec)));

    return { revokedCount: result.count };
  }

  /**
   * Suspend all active persistent device sessions for a member without deleting them,
   * blocking auto-sign-in and work completion until explicitly re-issued.
   */
  async suspendSessionsForMember(input: RevokeWorkerSessionsInput): Promise<{ suspendedCount: number }> {
    const now = new Date();
    const result = await this.prisma.client.workerDeviceSession.updateMany({
      where: {
        businessId: input.businessId,
        membershipId: input.membershipId,
        status: 'ACTIVE',
      },
      data: {
        status: 'SUSPENDED',
        revokedAt: now,
        revokedByUserId: input.revokedByUserId,
        revokeReason: input.reason.trim() || 'member_suspended',
      },
    });
    if (input.userId) {
      await this.stampRevocationCutoff(input.businessId, input.userId, Math.floor(now.getTime() / 1000));
    }
    return { suspendedCount: result.count };
  }

  async listActiveSessions(businessId: string, membershipId?: string, take = 50) {
    const clampedTake = Math.max(1, Math.min(200, take));
    return this.prisma.client.workerDeviceSession.findMany({
      where: {
        businessId,
        status: 'ACTIVE',
        ...(membershipId ? { membershipId } : {}),
      },
      select: {
        id: true,
        businessId: true,
        userId: true,
        membershipId: true,
        deviceId: true,
        deviceLabel: true,
        status: true,
        rotationCount: true,
        lastSeenAt: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: clampedTake,
    });
  }
}
