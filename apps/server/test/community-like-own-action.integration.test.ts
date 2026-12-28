import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AuthMiddleware } from '../src/core/auth/auth.middleware';
import { SupabaseAuthService } from '../src/core/auth/supabase-auth.service';
import { AuthGuard } from '../src/core/auth/auth.guard';
import { BusinessGuard } from '../src/core/auth/business.guard';
import { ModuleScopeGuard } from '../src/core/auth/module-scope.guard';
import { PlanLimitGuard } from '../src/modules/subscriptions/plan-limit.guard';
import { CrmRateLimitGuard } from '../src/core/guards/crm-rate-limit.guard';
import { CommunityController } from '../src/modules/community/community.controller';
import { CommunityService } from '../src/modules/community/community.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { ReputationService } from '../src/modules/community/reputation.service';
import { BusinessMatchingService } from '../src/modules/ai/business-matching.service';
import { OpportunityService } from '../src/modules/community/opportunity.service';
import { PartnerProgramService } from '../src/modules/community/partner-program.service';
import { ResourceMarketplaceService } from '../src/modules/community/resource-marketplace.service';
import { NetworkActivityService } from '../src/modules/community/network-activity.service';
import { NetworkAnalyticsService } from '../src/modules/community/network-analytics.service';
import { sqlLikePrefix } from './helpers/sql-like.js';

const P = 'v98r_';

const ID = {
  userMemberA: `${P}usr_member_a`,
  userMemberA2: `${P}usr_member_a2`,
  userOutsider: `${P}usr_outsider`,
  bizListed: `${P}biz_listed`,
  bizUnlisted: `${P}biz_unlisted`,
  bizDeleted: `${P}biz_deleted`,
  postListed: `${P}post_listed`,
  postUnlisted: `${P}post_unlisted`,
  postDeleted: `${P}post_deleted`,
  postOfDeletedBiz: `${P}post_deleted_biz`,
};

function signJwt(payload: Record<string, unknown>, secret: string): string {
  const b64url = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString('base64url');
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({
    aud: 'authenticated',
    role: 'authenticated',
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Community post reaction own-action (D-216): real-HTTP + real-Postgres member idempotency & visibility', () => {
  let db: PrismaClient;
  let app: INestApplication;
  const savedEnv: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    'SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_JWT_SECRET',
    'KEYFLOW_DEV_AUTH_BYPASS',
    'AUTH_REQUIRE_EMAIL_VERIFICATION',
  ] as const;
  const JWT_SECRET = 'v98r-test-jwt-secret-key-32-chars!!';

  async function cleanup() {
    await db.$executeRawUnsafe(`DELETE FROM ai_memories WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM community_posts WHERE id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
  }

  beforeAll(async () => {
    for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.KEYFLOW_DEV_AUTH_BYPASS;
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = 'false';
    process.env.SUPABASE_JWT_SECRET = JWT_SECRET;

    db = new PrismaClient();
    await db.$connect();
    await cleanup();

    await db.user.createMany({
      data: [
        { id: ID.userMemberA, email: `${P}member_a@example.test`, name: 'Member A' },
        { id: ID.userMemberA2, email: `${P}member_a2@example.test`, name: 'Member A2' },
        { id: ID.userOutsider, email: `${P}outsider@example.test`, name: 'Outsider' },
      ],
    });

    await db.business.createMany({
      data: [
        {
          id: ID.bizListed,
          name: 'Listed Biz',
          slug: `${P}listed-biz`,
          ownerId: ID.userMemberA,
          publicListing: true,
        },
        {
          id: ID.bizUnlisted,
          name: 'Unlisted Biz',
          slug: `${P}unlisted-biz`,
          ownerId: ID.userMemberA,
          publicListing: false,
        },
        {
          id: ID.bizDeleted,
          name: 'Deleted Biz',
          slug: `${P}deleted-biz`,
          ownerId: ID.userMemberA,
          publicListing: true,
          deletedAt: new Date(),
        },
      ],
    });

    await db.membership.createMany({
      data: [
        { userId: ID.userMemberA, businessId: ID.bizListed, role: 'OWNER' },
        { userId: ID.userMemberA, businessId: ID.bizUnlisted, role: 'OWNER' },
        { userId: ID.userMemberA2, businessId: ID.bizUnlisted, role: 'STAFF' },
      ],
    });

    await db.communityPost.createMany({
      data: [
        {
          id: ID.postListed,
          businessId: ID.bizListed,
          title: 'Listed Post',
          content: 'Visible in public community',
          likes: 0,
        },
        {
          id: ID.postUnlisted,
          businessId: ID.bizUnlisted,
          title: 'Unlisted Post',
          content: 'Visible only to biz members',
          likes: 0,
        },
        {
          id: ID.postDeleted,
          businessId: ID.bizListed,
          title: 'Deleted Post',
          content: 'Soft deleted post',
          likes: 0,
          deletedAt: new Date(),
        },
        {
          id: ID.postOfDeletedBiz,
          businessId: ID.bizDeleted,
          title: 'Deleted Biz Post',
          content: 'Belongs to a deleted business',
          likes: 0,
        },
      ],
    });

    const prismaWrapper = { client: db } as unknown as PrismaService;
    const noopStub = {};

    const moduleRef = await Test.createTestingModule({
      controllers: [CommunityController],
      providers: [
        CommunityService,
        { provide: PrismaService, useValue: prismaWrapper },
        { provide: NotificationsService, useValue: noopStub },
        { provide: ReputationService, useValue: noopStub },
        { provide: BusinessMatchingService, useValue: noopStub },
        { provide: OpportunityService, useValue: noopStub },
        { provide: PartnerProgramService, useValue: noopStub },
        { provide: ResourceMarketplaceService, useValue: noopStub },
        { provide: NetworkActivityService, useValue: noopStub },
        { provide: NetworkAnalyticsService, useValue: noopStub },
        AuthGuard,
        BusinessGuard,
        ModuleScopeGuard,
        CrmRateLimitGuard,
      ],
    })
      .overrideGuard(PlanLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    const authMw = new AuthMiddleware(new SupabaseAuthService(), prismaWrapper, undefined as never);
    app.use((
      req: Parameters<AuthMiddleware['use']>[0],
      res: Parameters<AuthMiddleware['use']>[1],
      next: Parameters<AuthMiddleware['use']>[2],
    ) => authMw.use(req, res, next));
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db) {
      await cleanup();
      await db.$disconnect();
    }
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  const authFor = (userId: string, email: string) =>
    `Bearer ${signJwt({ sub: userId, email }, JWT_SECRET)}`;

  it('CL-01: unauthenticated caller is refused 401 and likes remain 0', async () => {
    const res = await request(app.getHttpServer())
      .post(`/community/posts/${ID.postListed}/like`)
      .send({});
    expect(res.status).toBe(401);
    const row = await db.communityPost.findUnique({ where: { id: ID.postListed } });
    expect(row?.likes).toBe(0);
  });

  it('CL-02: signed-in member likes a visible listed post once (idempotent even across repeated and concurrent requests); a second member increments to 2', async () => {
    const tokenOutsider = authFor(ID.userOutsider, `${P}outsider@example.test`);
    const tokenMemberA = authFor(ID.userMemberA, `${P}member_a@example.test`);

    // Concurrent duplicate likes from the same member must atomically increment only ONCE.
    const burst = await Promise.all([
      request(app.getHttpServer())
        .post(`/community/posts/${ID.postListed}/like`)
        .set('Authorization', tokenOutsider)
        .send({}),
      request(app.getHttpServer())
        .post(`/community/posts/${ID.postListed}/like`)
        .set('Authorization', tokenOutsider)
        .send({}),
      request(app.getHttpServer())
        .post(`/community/posts/${ID.postListed}/like`)
        .set('Authorization', tokenOutsider)
        .send({}),
    ]);

    for (const r of burst) {
      expect(r.status).toBe(201);
    }

    const afterFirstMember = await db.communityPost.findUnique({ where: { id: ID.postListed } });
    expect(afterFirstMember?.likes).toBe(1);

    // Sequential repeat from the same member remains idempotent (still 1).
    const repeat = await request(app.getHttpServer())
      .post(`/community/posts/${ID.postListed}/like`)
      .set('Authorization', tokenOutsider)
      .send({});
    expect(repeat.status).toBe(201);
    expect(repeat.body.likes).toBe(1);

    // Distinct member likes the same post -> increments to 2.
    const secondMember = await request(app.getHttpServer())
      .post(`/community/posts/${ID.postListed}/like`)
      .set('Authorization', tokenMemberA)
      .send({});
    expect(secondMember.status).toBe(201);
    expect(secondMember.body.likes).toBe(2);
  });

  it('CL-03: member of an unlisted business can like its own post (once), while an outsider who cannot see it is refused 404', async () => {
    const tokenOutsider = authFor(ID.userOutsider, `${P}outsider@example.test`);
    const tokenMemberA2 = authFor(ID.userMemberA2, `${P}member_a2@example.test`);

    // Outsider cannot see unlisted business's post -> 404, likes unchanged.
    const denied = await request(app.getHttpServer())
      .post(`/community/posts/${ID.postUnlisted}/like`)
      .set('Authorization', tokenOutsider)
      .send({});
    expect(denied.status).toBe(404);
    expect((await db.communityPost.findUnique({ where: { id: ID.postUnlisted } }))?.likes).toBe(0);

    // Member of the unlisted business CAN like it (and second call is idempotent).
    const ok1 = await request(app.getHttpServer())
      .post(`/community/posts/${ID.postUnlisted}/like`)
      .set('Authorization', tokenMemberA2)
      .send({});
    expect(ok1.status).toBe(201);
    expect(ok1.body.likes).toBe(1);

    const ok2 = await request(app.getHttpServer())
      .post(`/community/posts/${ID.postUnlisted}/like`)
      .set('Authorization', tokenMemberA2)
      .send({});
    expect(ok2.status).toBe(201);
    expect(ok2.body.likes).toBe(1);
  });

  it('CL-04: soft-deleted posts, posts of soft-deleted businesses, and unknown post IDs are refused 404', async () => {
    const tokenMemberA = authFor(ID.userMemberA, `${P}member_a@example.test`);

    for (const postId of [ID.postDeleted, ID.postOfDeletedBiz, `${P}nonexistent_post`]) {
      const res = await request(app.getHttpServer())
        .post(`/community/posts/${postId}/like`)
        .set('Authorization', tokenMemberA)
        .send({});
      expect(res.status, `expected 404 for ${postId}`).toBe(404);
    }

    expect((await db.communityPost.findUnique({ where: { id: ID.postDeleted } }))?.likes).toBe(0);
    expect((await db.communityPost.findUnique({ where: { id: ID.postOfDeletedBiz } }))?.likes).toBe(0);
  });
});
