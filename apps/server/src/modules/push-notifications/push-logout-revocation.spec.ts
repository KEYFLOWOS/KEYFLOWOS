import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Request } from 'express';
import { IdentityController } from '../identity/identity.controller';
import { IdentityPasswordService } from '../identity/identity-password.service';
import { IdentityService } from '../identity/identity.service';
import { AdminAuthService } from '../admin-auth/admin-auth.service';
import { RiscService } from '../risc/risc.service';
import { PushNotificationService } from './push-notification.service';

const b64url = (obj: Record<string, unknown>) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
const makeJwt = (payload: Record<string, unknown>) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.sig`;

describe('P361 FG-PUSH-ROWS-ON-LOGOUT — server-side push subscription cleanup on logout & session revocation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('[P361-01] POST /identity/logout deletes all PushSubscription rows for userId and audits push_subscriptions failure without blocking logout', async () => {
    const userId = 'u_p361_logout';
    const order: string[] = [];
    const deleteMany = vi.fn(async () => {
      order.push('pushSubscription.deleteMany');
      return { count: 2 };
    });
    const audit = vi.fn(async () => undefined);
    const redis = {
      setex: vi.fn(async (k: string) => {
        order.push(`setex ${k}`);
        return 'OK';
      }),
      set: vi.fn(async (k: string) => {
        order.push(`set ${k}`);
        return 'OK';
      }),
    };
    const supabaseAdmin = {
      signOut: vi.fn(async () => {
        order.push('provider signOut');
        return true;
      }),
    };

    const ctrl = new IdentityController(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { audit } as never,
      {} as never,
      { client: { pushSubscription: { deleteMany } } } as never,
      supabaseAdmin as never,
      redis as never,
    );

    const token = makeJwt({ sub: userId, role: 'authenticated', iat: Math.floor(Date.now() / 1000) });
    const req = { ip: '127.0.0.1', headers: { authorization: `Bearer ${token}` }, socket: {} } as unknown as Request;
    const res = await ctrl.logout({ id: userId, email: 'u@example.com' } as never, req);

    expect(res).toEqual({ status: 'logged_out' });
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId } });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ event: 'logout', outcome: 'success', reason: undefined }));
    // Push cleanup runs alongside local revocation before provider signOut so external timeouts cannot prevent it.
    expect(order.indexOf('pushSubscription.deleteMany')).toBeGreaterThan(-1);
    expect(order.indexOf('pushSubscription.deleteMany')).toBeLessThan(order.indexOf('provider signOut'));

    // Failure leg: DB error is logged and named in audit reason, never thrown past logout.
    const failingDelete = vi.fn(async () => {
      throw new Error('db connection reset');
    });
    const auditFail = vi.fn(async () => undefined);
    const ctrlFail = new IdentityController(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { audit: auditFail } as never,
      {} as never,
      { client: { pushSubscription: { deleteMany: failingDelete } } } as never,
      { signOut: vi.fn(async () => true) } as never,
      redis as never,
    );
    await expect(ctrlFail.logout({ id: userId, email: 'u@example.com' } as never, req)).resolves.toEqual({
      status: 'logged_out',
    });
    expect(auditFail).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'logout',
        outcome: 'success',
        reason: 'revocation_incomplete: push_subscriptions',
      }),
    );
  });

  it('[P361-02] AdminAuthService.revokeAllTokens (POST /api/admin/auth/logout) deletes all PushSubscription rows for userId without losing token revocation on DB error', async () => {
    const userId = 'u_p361_admin';
    const deleteMany = vi.fn(async () => ({ count: 1 }));
    const redis = {
      set: vi.fn(async () => 'OK'),
      get: vi.fn(async () => null),
    };
    const svc = new AdminAuthService({ client: { pushSubscription: { deleteMany } } } as never, redis as never);

    await svc.revokeAllTokens(userId);

    expect(redis.set).toHaveBeenCalledWith(`admin:user:${userId}:revokedAt`, expect.stringMatching(/^\d+$/));
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId } });

    // DB failure during push cleanup does not undo or abort admin token revocation.
    const failingDelete = vi.fn(async () => {
      throw new Error('db error');
    });
    const svcFail = new AdminAuthService({ client: { pushSubscription: { deleteMany: failingDelete } } } as never, redis as never);
    await expect(svcFail.revokeAllTokens(userId)).resolves.toBeUndefined();
    expect(failingDelete).toHaveBeenCalledWith({ where: { userId } });
  });

  it('[P361-03] IdentityPasswordService.completeReset deletes all PushSubscription rows for userId alongside global revocation', async () => {
    const userId = 'u_p361_reset';
    const nowS = Math.floor(Date.now() / 1000);
    const recoveryToken = makeJwt({
      sub: userId,
      session_id: 'sess-p361',
      iat: nowS - 10,
      exp: nowS + 3600,
      amr: [{ method: 'recovery', timestamp: nowS - 10 }],
    });
    const deleteMany = vi.fn(async () => ({ count: 2 }));
    const store = new Map<string, string>();
    const redis = {
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      pttl: vi.fn(async () => -2),
      setex: vi.fn(async (k: string, _ttl: number, v: string) => {
        store.set(k, v);
        return 'OK';
      }),
      set: vi.fn(async (k: string, v: string, ...args: unknown[]) => {
        if (args.includes('NX') && store.has(k)) return null;
        store.set(k, v);
        return 'OK';
      }),
      del: vi.fn(async () => 1),
    };
    const svc = new IdentityPasswordService(
      {
        updateUserPassword: vi.fn(async () => undefined),
        signOut: vi.fn(async () => true),
      } as never,
      { getUserFromToken: vi.fn(async () => ({ id: userId, email: 'reset@example.com' })) } as never,
      { validate: vi.fn(async () => undefined) } as never,
      {
        client: {
          user: { findUnique: vi.fn(async () => ({ deletedAt: null, bannedAt: null, metaData: null })) },
          pushSubscription: { deleteMany },
        },
      } as never,
      redis as never,
    );

    await svc.completeReset(recoveryToken, 'StrongNewPassword!2026');

    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId } });
  });

  it('[P361-04] IdentityPasswordService.changePassword deletes all PushSubscription rows for userId so revoked other sessions stop receiving pushes', async () => {
    const userId = 'u_p361_chpw';
    const deleteMany = vi.fn(async () => ({ count: 1 }));
    const svc = new IdentityPasswordService(
      {
        updateUserPassword: vi.fn(async () => undefined),
        signOut: vi.fn(async () => true),
      } as never,
      {} as never,
      { validate: vi.fn(async () => undefined) } as never,
      {
        client: {
          user: { findUnique: vi.fn(async () => ({ deletedAt: null, bannedAt: null })) },
          pushSubscription: { deleteMany },
        },
      } as never,
      {} as never,
    );

    await svc.changePassword({
      userId,
      email: 'chpw@example.com',
      currentPassword: 'CurrentPassword!2026',
      newPassword: 'UpdatedPassword!2026',
      accessToken: makeJwt({ sub: userId }),
      verifyCurrent: vi.fn(async () => undefined),
    });

    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId } });
  });

  it('[P361-05] RiscService.terminateUserSessions deletes all PushSubscription rows for userId and isolates DB failure into failed legs', async () => {
    const userId = 'u_p361_risc';
    const deletePush = vi.fn(async () => ({ count: 3 }));
    const deleteSessions = vi.fn(async () => ({ count: 1 }));
    const client = {
      session: { deleteMany: deleteSessions },
      pushSubscription: { deleteMany: deletePush },
      user: {
        findUnique: vi.fn(async () => ({ id: userId, metaData: {} })),
        update: vi.fn(async () => undefined),
      },
      $queryRaw: vi.fn(async () => []),
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
    };
    const redis = {
      setex: vi.fn(async () => 'OK'),
      set: vi.fn(async () => 'OK'),
    };
    const svc = new RiscService(
      { client } as never,
      { isConfigured: vi.fn(() => false), getClient: vi.fn(() => null) } as never,
      { audit: vi.fn(async () => undefined) } as never,
      { on: vi.fn(), emit: vi.fn() } as never,
      redis as never,
    );

    const outcome = await (svc as any).terminateUserSessions(userId, { providerBan: false });

    expect(deleteSessions).toHaveBeenCalledWith({ where: { userId } });
    expect(deletePush).toHaveBeenCalledTimes(1);
    expect(deletePush).toHaveBeenCalledWith({ where: { userId } });
    expect(outcome.failed).toEqual([]);

    // Failure isolation: push_subscriptions error is reported in failed without aborting local_sessions.
    deletePush.mockRejectedValueOnce(new Error('push delete timeout'));
    const outcomeFail = await (svc as any).terminateUserSessions(userId, { providerBan: false });
    expect(outcomeFail.failed).toContain('push_subscriptions');
    expect(outcomeFail.failed).not.toContain('local_sessions');
  });

  it('[P361-06] IdentityService.removeTeamMember deletes PushSubscription rows for (removedUserId, businessId) without removing other businesses', async () => {
    const businessId = 'biz_p361_a';
    const removedUserId = 'u_p361_removed';
    const requesterId = 'u_p361_owner';
    const membershipId = 'mem_p361_1';

    const membershipDelete = vi.fn(async () => ({ id: membershipId }));
    const pushDeleteMany = vi.fn(async () => ({ count: 1 }));
    const tx = {
      membership: { delete: membershipDelete },
      pushSubscription: { deleteMany: pushDeleteMany },
    };
    const prisma = {
      client: {
        membership: {
          findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
            if ('userId_businessId' in where) {
              return { id: 'mem_owner', userId: requesterId, businessId, role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 };
            }
            return {
              id: membershipId,
              businessId,
              userId: removedUserId,
              role: 'STAFF',
              user: { email: 'removed@example.com' },
            };
          }),
          delete: membershipDelete,
        },
        user: { findUnique: vi.fn(async () => ({ id: requesterId, role: 'USER' })) },
        pushSubscription: { deleteMany: pushDeleteMany },
        auditLog: { create: vi.fn(async () => undefined) },
        $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      },
    };
    const svc = new IdentityService(prisma as never, {} as never, {} as never);
    // Bypass unrelated activity logging if it touches extra tables.
    vi.spyOn(svc as any, 'logTeamActivity').mockResolvedValue(undefined);

    await svc.removeTeamMember(businessId, membershipId, requesterId);

    expect(membershipDelete).toHaveBeenCalledWith({ where: { id: membershipId } });
    expect(pushDeleteMany).toHaveBeenCalledTimes(1);
    expect(pushDeleteMany).toHaveBeenCalledWith({
      where: { userId: removedUserId, businessId },
    });
  });

  it('[P361-07] PushNotificationService delivery queries exclude soft-deleted and banned users (defense-in-depth)', async () => {
    const findMany = vi.fn(async () => []);
    const svc = new PushNotificationService({ client: { pushSubscription: { findMany } } } as never);

    await svc.sendToUser('u_1', { title: 't', body: 'b' });
    await svc.sendToBusiness('biz_1', { title: 't', body: 'b' });
    await svc.sendToBusinessUsers('biz_1', ['u_1'], { title: 't', body: 'b' });

    expect(findMany).toHaveBeenCalledTimes(3);
    expect(findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { userId: 'u_1', user: { deletedAt: null, bannedAt: null } },
      }),
    );
    expect(findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { businessId: 'biz_1', user: { deletedAt: null, bannedAt: null } },
      }),
    );
    expect(findMany).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        where: { businessId: 'biz_1', userId: { in: ['u_1'] }, user: { deletedAt: null, bannedAt: null } },
      }),
    );
  });
});
