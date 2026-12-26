/**
 * D-414 Ruling #5 (OQ-E3-02): Persistent device-bound rotating worker sessions
 * with auto-sign-in rotation, replay/reuse detection, and instant revocation on
 * manual member removal, suspension, or logout cutoff.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import {
  WorkerDeviceSessionService,
  workerSessionRevocationKey,
} from './worker-device-session.service';
import { logoutRevocationKey } from './auth.middleware';

interface StoredSession {
  id: string;
  businessId: string;
  userId: string;
  membershipId: string;
  deviceId: string;
  deviceLabel: string | null;
  tokenHash: string;
  tokenFamilyId: string;
  previousTokenHash: string | null;
  rotationCount: number;
  status: string;
  revokedAt: Date | null;
  revokedByUserId: string | null;
  revokeReason: string | null;
  lastSeenAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredMembership {
  id: string;
  businessId: string;
  userId: string;
  role: string;
}

function createHarness() {
  const memberships: StoredMembership[] = [
    { id: 'mem_worker_1', businessId: 'biz_1', userId: 'user_worker_1', role: 'STAFF' },
    { id: 'mem_admin_1', businessId: 'biz_1', userId: 'user_admin_1', role: 'ADMIN' },
  ];
  const sessions: StoredSession[] = [];
  const redisStore = new Map<string, string>();
  let seq = 1;

  const prismaClient = {
    membership: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (
          memberships.find(
            (m) =>
              (!where.id || m.id === where.id) &&
              (!where.businessId || m.businessId === where.businessId) &&
              (!where.userId || m.userId === where.userId),
          ) ?? null
        );
      }),
    },
    workerDeviceSession: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { businessId_membershipId_deviceId: { businessId: string; membershipId: string; deviceId: string } };
          create: Omit<StoredSession, 'id' | 'createdAt' | 'updatedAt'>;
          update: Partial<StoredSession>;
        }) => {
          const key = where.businessId_membershipId_deviceId;
          const idx = sessions.findIndex(
            (s) => s.businessId === key.businessId && s.membershipId === key.membershipId && s.deviceId === key.deviceId,
          );
          const now = new Date();
          if (idx >= 0) {
            sessions[idx] = { ...sessions[idx], ...update, updatedAt: now };
            return sessions[idx];
          }
          const created: StoredSession = {
            id: `wds_${seq++}`,
            ...create,
            createdAt: now,
            updatedAt: now,
          };
          sessions.push(created);
          return created;
        },
      ),
      findFirst: vi.fn(
        async ({
          where,
          include,
        }: {
          where: {
            id?: string;
            businessId?: string;
            userId?: string;
            membershipId?: string;
            OR?: Array<{ tokenHash?: string; previousTokenHash?: string }>;
          };
          include?: { membership?: unknown };
        }) => {
          const found = sessions.find((s) => {
            if (where.id && s.id !== where.id) return false;
            if (where.businessId && s.businessId !== where.businessId) return false;
            if (where.userId && s.userId !== where.userId) return false;
            if (where.membershipId && s.membershipId !== where.membershipId) return false;
            if (where.OR) {
              const matched = where.OR.some(
                (cond) =>
                  (cond.tokenHash !== undefined && s.tokenHash === cond.tokenHash) ||
                  (cond.previousTokenHash !== undefined && s.previousTokenHash === cond.previousTokenHash),
              );
              if (!matched) return false;
            }
            return true;
          });
          if (!found) return null;
          if (include?.membership) {
            const mem = memberships.find((m) => m.id === found.membershipId) ?? null;
            return { ...found, membership: mem };
          }
          return found;
        },
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return sessions.filter((s) => {
          if (where.businessId && s.businessId !== where.businessId) return false;
          if (where.membershipId && s.membershipId !== where.membershipId) return false;
          if (typeof where.status === 'string' && s.status !== where.status) return false;
          if (
            where.status &&
            typeof where.status === 'object' &&
            'not' in where.status &&
            s.status === (where.status as { not: string }).not
          ) {
            return false;
          }
          return true;
        });
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const idx = sessions.findIndex((s) => s.id === where.id);
          if (idx < 0) throw new Error('session not found');
          const cur = sessions[idx];
          const nextRotation =
            data.rotationCount && typeof data.rotationCount === 'object' && 'increment' in data.rotationCount
              ? cur.rotationCount + Number((data.rotationCount as { increment: number }).increment)
              : cur.rotationCount;
          sessions[idx] = {
            ...cur,
            ...(data as Partial<StoredSession>),
            rotationCount: nextRotation,
            updatedAt: new Date(),
          };
          return sessions[idx];
        },
      ),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<StoredSession> }) => {
        let count = 0;
        for (let i = 0; i < sessions.length; i += 1) {
          const s = sessions[i];
          if (where.id && s.id !== where.id) continue;
          if (where.businessId && s.businessId !== where.businessId) continue;
          if (where.membershipId && s.membershipId !== where.membershipId) continue;
          if (where.tokenFamilyId && s.tokenFamilyId !== where.tokenFamilyId) continue;
          if (typeof where.status === 'string' && s.status !== where.status) continue;
          if (
            where.status &&
            typeof where.status === 'object' &&
            'not' in where.status &&
            s.status === (where.status as { not: string }).not
          ) {
            continue;
          }
          sessions[i] = { ...s, ...data, updatedAt: new Date() };
          count += 1;
        }
        return { count };
      }),
    },
  };

  const redis = {
    get: vi.fn(async (key: string) => redisStore.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      redisStore.set(key, value);
      return 'OK';
    }),
  };

  const service = new WorkerDeviceSessionService({ client: prismaClient } as never, redis as never);
  return { service, memberships, sessions, redisStore };
}

describe('WorkerDeviceSessionService (D-414 Ruling #5)', () => {
  it('issues a persistent device session storing only SHA-256 hash and supports rolling auto-sign-in rotation', async () => {
    const { service, sessions } = createHarness();

    const issued = await service.issueDeviceSession({
      businessId: 'biz_1',
      userId: 'user_worker_1',
      membershipId: 'mem_worker_1',
      deviceId: 'device_van_tablet_01',
      deviceLabel: 'Field Tablet #1',
    });

    expect(issued.refreshToken.startsWith('kf_wds_')).toBe(true);
    expect(sessions).toHaveLength(1);
    const expectedHash = createHash('sha256').update(issued.refreshToken, 'utf8').digest('hex');
    expect(sessions[0].tokenHash).toBe(expectedHash);
    expect(sessions[0].tokenHash).not.toBe(issued.refreshToken);

    const rotated = await service.rotateDeviceSession({
      businessId: 'biz_1',
      deviceId: 'device_van_tablet_01',
      refreshToken: issued.refreshToken,
    });
    expect(rotated.rotationCount).toBe(1);
    expect(rotated.role).toBe('STAFF');
    expect(rotated.refreshToken).not.toBe(issued.refreshToken);

    const verified = await service.verifyActiveWorkerSession({
      businessId: 'biz_1',
      userId: 'user_worker_1',
      membershipId: 'mem_worker_1',
      deviceSessionId: rotated.sessionId,
    });
    expect(verified).toMatchObject({ userId: 'user_worker_1', membershipId: 'mem_worker_1', role: 'STAFF' });
  });

  it('revokes the entire token family immediately when a rotated refresh token is replayed', async () => {
    const { service, sessions, redisStore } = createHarness();

    const issued = await service.issueDeviceSession({
      businessId: 'biz_1',
      userId: 'user_worker_1',
      membershipId: 'mem_worker_1',
      deviceId: 'device_phone_02',
    });
    const rotated = await service.rotateDeviceSession({
      businessId: 'biz_1',
      deviceId: 'device_phone_02',
      refreshToken: issued.refreshToken,
    });

    // Replay old token -> immediate family revocation!
    await expect(
      service.rotateDeviceSession({
        businessId: 'biz_1',
        deviceId: 'device_phone_02',
        refreshToken: issued.refreshToken,
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(sessions[0].status).toBe('REVOKED');
    expect(sessions[0].revokeReason).toBe('token_reuse_detected');
    expect(redisStore.has(workerSessionRevocationKey('biz_1', 'user_worker_1'))).toBe(true);

    // Even the newer rotated token is now rejected!
    await expect(
      service.rotateDeviceSession({
        businessId: 'biz_1',
        deviceId: 'device_phone_02',
        refreshToken: rotated.refreshToken,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects device binding mismatch and blocks non-members from issuing sessions', async () => {
    const { service } = createHarness();

    await expect(
      service.issueDeviceSession({
        businessId: 'biz_1',
        userId: 'outsider',
        membershipId: 'mem_outsider',
        deviceId: 'device_x',
      }),
    ).rejects.toThrow(ForbiddenException);

    const issued = await service.issueDeviceSession({
      businessId: 'biz_1',
      userId: 'user_worker_1',
      membershipId: 'mem_worker_1',
      deviceId: 'device_original',
    });

    await expect(
      service.rotateDeviceSession({
        businessId: 'biz_1',
        deviceId: 'device_cloned',
        refreshToken: issued.refreshToken,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('immediately invalidates auto-sign-in and work completion on manual member revocation, suspension, or Redis logout cutoff', async () => {
    const { service, redisStore } = createHarness();

    const issued = await service.issueDeviceSession({
      businessId: 'biz_1',
      userId: 'user_worker_1',
      membershipId: 'mem_worker_1',
      deviceId: 'device_field_03',
    });

    const rev = await service.revokeSessionsForMember({
      businessId: 'biz_1',
      membershipId: 'mem_worker_1',
      userId: 'user_worker_1',
      revokedByUserId: 'user_admin_1',
      reason: 'manual_removal',
    });
    expect(rev.revokedCount).toBe(1);

    await expect(
      service.rotateDeviceSession({
        businessId: 'biz_1',
        deviceId: 'device_field_03',
        refreshToken: issued.refreshToken,
      }),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      service.verifyActiveWorkerSession({
        businessId: 'biz_1',
        userId: 'user_worker_1',
        membershipId: 'mem_worker_1',
        deviceSessionId: issued.sessionId,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Re-issue session after re-hire, then verify global Redis logout cutoff fails closed too
    redisStore.clear();
    const reissued = await service.issueDeviceSession({
      businessId: 'biz_1',
      userId: 'user_worker_1',
      membershipId: 'mem_worker_1',
      deviceId: 'device_field_03',
    });
    redisStore.set(logoutRevocationKey('user_worker_1'), String(Math.floor(Date.now() / 1000) + 10));

    await expect(
      service.verifyActiveWorkerSession({
        businessId: 'biz_1',
        userId: 'user_worker_1',
        membershipId: 'mem_worker_1',
        deviceSessionId: reissued.sessionId,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
