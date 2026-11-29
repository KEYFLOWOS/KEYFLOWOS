/**
 * P361 FG-PUSH-ROWS-ON-LOGOUT (D-331):
 * Real-Postgres + real-Redis integration proof verifying that server-side
 * logout, admin revocation, team member removal, and banned/soft-deleted user
 * states stop push notifications from ever being delivered to signed-out or
 * revoked devices, while keeping unrelated users and businesses intact.
 *
 * Fixture prefix: `v61p_` (registered in `fixture-prefixes.json`, cleaned up
 * with `sqlLikePrefix(P)`).
 */
import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { Request } from 'express';
import * as webpush from 'web-push';
import IORedis from 'ioredis';
import { db } from '@keyflow/db';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { IdentityController } from '../src/modules/identity/identity.controller';
import { IdentityService } from '../src/modules/identity/identity.service';
import { AdminAuthService } from '../src/modules/admin-auth/admin-auth.service';
import { PushNotificationService } from '../src/modules/push-notifications/push-notification.service';
import { sqlLikePrefix } from './helpers/sql-like.js';

const P = 'v61p_';

const ID = {
  owner: `${P}owner`,
  member: `${P}member`,
  bystander: `${P}bystander`,
  banned: `${P}banned`,
  deleted: `${P}deleted`,
  bizA: `${P}biz_a`,
  bizB: `${P}biz_b`,
  memOwnerA: `${P}mem_owner_a`,
  memMemberA: `${P}mem_member_a`,
  memMemberB: `${P}mem_member_b`,
};

async function cleanup(redis?: IORedis | null) {
  await db.$executeRawUnsafe(
    `DELETE FROM push_subscriptions WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
  );
  await db.$executeRawUnsafe(
    `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
  );
  await db.$executeRawUnsafe(`DELETE FROM memberships WHERE id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
  if (redis) {
    const keys = [
      `auth:revoked:user:${ID.owner}`,
      `auth:revoked:user:${ID.member}`,
      `admin:user:${ID.owner}:revokedAt`,
      `admin:user:${ID.member}:revokedAt`,
    ];
    await redis.del(...keys).catch(() => undefined);
  }
}

describe('P361 FG-PUSH-ROWS-ON-LOGOUT (real Postgres + Redis)', () => {
  let redis: IORedis;
  let prismaService: PrismaService;
  let pushService: PushNotificationService;
  let identityService: IdentityService;
  let identityController: IdentityController;
  let adminAuthService: AdminAuthService;
  let prevVapidPub: string | undefined;
  let prevVapidPriv: string | undefined;
  let prevVapidSub: string | undefined;

  beforeAll(async () => {
    prevVapidPub = process.env.VAPID_PUBLIC_KEY;
    prevVapidPriv = process.env.VAPID_PRIVATE_KEY;
    prevVapidSub = process.env.VAPID_SUBJECT;
    const keys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:security@keyflowos.com';

    redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: 2,
      lazyConnect: false,
    });
    await cleanup(redis);

    await db.user.createMany({
      data: [
        { id: ID.owner, email: `${P}owner@test.local`, name: 'Owner' },
        { id: ID.member, email: `${P}member@test.local`, name: 'Member' },
        { id: ID.bystander, email: `${P}bystander@test.local`, name: 'Bystander' },
        { id: ID.banned, email: `${P}banned@test.local`, name: 'Banned', bannedAt: new Date() },
        { id: ID.deleted, email: `${P}deleted@test.local`, name: 'Deleted', deletedAt: new Date() },
      ],
    });
    await db.business.createMany({
      data: [
        { id: ID.bizA, name: 'P361 Biz A', slug: `${P}biz-a`, ownerId: ID.owner },
        { id: ID.bizB, name: 'P361 Biz B', slug: `${P}biz-b`, ownerId: ID.owner },
      ],
    });
    await db.membership.createMany({
      data: [
        { id: ID.memOwnerA, userId: ID.owner, businessId: ID.bizA, role: 'OWNER' },
        { id: ID.memMemberA, userId: ID.member, businessId: ID.bizA, role: 'STAFF' },
        { id: ID.memMemberB, userId: ID.member, businessId: ID.bizB, role: 'STAFF' },
      ],
    });

    prismaService = { client: db } as unknown as PrismaService;
    pushService = new PushNotificationService(prismaService);
    identityService = new IdentityService(prismaService, {} as never, {} as never);
    adminAuthService = new AdminAuthService(prismaService, redis);
    identityController = new IdentityController(
      identityService,
      {} as never,
      {} as never,
      {} as never,
      { audit: vi.fn(async () => undefined) } as never,
      {} as never,
      prismaService,
      { signOut: vi.fn(async () => true) } as never,
      redis,
    );
  });

  afterAll(async () => {
    await cleanup(redis);
    await redis?.quit().catch(() => undefined);
    if (prevVapidPub === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = prevVapidPub;
    if (prevVapidPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = prevVapidPriv;
    if (prevVapidSub === undefined) delete process.env.VAPID_SUBJECT;
    else process.env.VAPID_SUBJECT = prevVapidSub;
  });

  it('[P361-INT-01] POST /identity/logout removes all PushSubscription rows for the logged-out user across all businesses while preserving bystander rows', async () => {
    const ownerEndpoint = `https://fcm.googleapis.com/fcm/send/${P}owner-device`;
    const bystanderEndpoint = `https://fcm.googleapis.com/fcm/send/${P}bystander-device`;

    await pushService.subscribeOwn(ID.owner, ID.bizA, {
      endpoint: ownerEndpoint,
      keys: { p256dh: 'owner-p256dh', auth: 'owner-auth' },
    });
    await pushService.subscribeOwn(ID.owner, ID.bizB, {
      endpoint: ownerEndpoint,
      keys: { p256dh: 'owner-p256dh', auth: 'owner-auth' },
    });
    await pushService.subscribeOwn(ID.bystander, ID.bizA, {
      endpoint: bystanderEndpoint,
      keys: { p256dh: 'bystander-p256dh', auth: 'bystander-auth' },
    });

    expect(await db.pushSubscription.count({ where: { userId: ID.owner } })).toBe(2);
    expect(await db.pushSubscription.count({ where: { userId: ID.bystander } })).toBe(1);

    const req = { ip: '127.0.0.1', headers: {}, socket: {} } as unknown as Request;
    const res = await identityController.logout({ id: ID.owner, email: `${P}owner@test.local` } as never, req);
    expect(res).toEqual({ status: 'logged_out' });

    expect(await db.pushSubscription.count({ where: { userId: ID.owner } })).toBe(0);
    expect(await db.pushSubscription.count({ where: { userId: ID.bystander } })).toBe(1);
  });

  it('[P361-INT-02] AdminAuthService.revokeAllTokens removes all PushSubscription rows for that user while keeping bystander rows intact', async () => {
    const ownerEndpoint = `https://fcm.googleapis.com/fcm/send/${P}owner-admin-device`;
    await pushService.subscribeOwn(ID.owner, ID.bizA, {
      endpoint: ownerEndpoint,
      keys: { p256dh: 'admin-p256dh', auth: 'admin-auth' },
    });
    expect(await db.pushSubscription.count({ where: { userId: ID.owner } })).toBe(1);

    await adminAuthService.revokeAllTokens(ID.owner);

    expect(await db.pushSubscription.count({ where: { userId: ID.owner } })).toBe(0);
    expect(await db.pushSubscription.count({ where: { userId: ID.bystander } })).toBe(1);
  });

  it('[P361-INT-03] IdentityService.removeTeamMember deletes only the removed business push rows and preserves the member other-business subscription', async () => {
    const memberEndpoint = `https://fcm.googleapis.com/fcm/send/${P}member-device`;
    await pushService.subscribeOwn(ID.member, ID.bizA, {
      endpoint: memberEndpoint,
      keys: { p256dh: 'mem-p256dh', auth: 'mem-auth' },
    });
    await pushService.subscribeOwn(ID.member, ID.bizB, {
      endpoint: memberEndpoint,
      keys: { p256dh: 'mem-p256dh', auth: 'mem-auth' },
    });

    await identityService.removeTeamMember(ID.bizA, ID.memMemberA, ID.owner);

    expect(await db.pushSubscription.count({ where: { userId: ID.member, businessId: ID.bizA } })).toBe(0);
    expect(await db.pushSubscription.count({ where: { userId: ID.member, businessId: ID.bizB } })).toBe(1);
  });

  it('[P361-INT-04] PushNotificationService never dispatches to banned or soft-deleted users even if rows exist in DB', async () => {
    const sendSpy = vi.spyOn(pushService as any, 'sendPushNotification').mockResolvedValue({ statusCode: 201 });
    try {
      await db.pushSubscription.createMany({
        data: [
          {
            userId: ID.banned,
            businessId: ID.bizA,
            endpoint: `https://fcm.googleapis.com/fcm/send/${P}banned-device`,
            p256dh: 'banned-p256dh',
            auth: 'banned-auth',
          },
          {
            userId: ID.deleted,
            businessId: ID.bizA,
            endpoint: `https://fcm.googleapis.com/fcm/send/${P}deleted-device`,
            p256dh: 'deleted-p256dh',
            auth: 'deleted-auth',
          },
        ],
      });

      expect(await pushService.sendToUser(ID.banned, { title: 't', body: 'b' })).toEqual({ sent: 0, failed: 0 });
      expect(await pushService.sendToUser(ID.deleted, { title: 't', body: 'b' })).toEqual({ sent: 0, failed: 0 });
      expect(
        await pushService.sendToBusinessUsers(ID.bizA, [ID.banned, ID.deleted], { title: 't', body: 'b' }),
      ).toEqual({ attempted: 0, sent: 0, failed: 0 });

      // sendToBusiness delivers ONLY to the active bystander in bizA, NOT banned or deleted.
      const bizRes = await pushService.sendToBusiness(ID.bizA, { title: 't', body: 'b' });
      expect(bizRes).toEqual({ sent: 1, failed: 0 });
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy.mock.calls[0]?.[0]?.endpoint).toContain(`${P}bystander-device`);
    } finally {
      sendSpy.mockRestore();
    }
  });
});
