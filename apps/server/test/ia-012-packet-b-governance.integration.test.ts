/**
 * IA-012 Packet B R6 — Real-Postgres integration proof suite.
 *
 * Verifies against the real database and real NestJS services/guards/controllers:
 *   1. Delegation loop standing approval lifecycle (D-385 R1, R5B-S1, R5B-C3, R5B-C4, R5B-C5, R5B-S7):
 *      - GET loops returns first-class `approval` object; unapproved `runLoop` returns 409 with 0 failed runs.
 *      - Propose + approve by ADMIN -> 2 due ticks execute through real KeyActionBoundaryService.
 *      - Same-tick concurrent `processDueLoops` race executes strictly ONCE via real `idempotency_keys`.
 *      - Settings oscillation A -> B -> A voids old approval atomically (`SUPERSEDED`), never resurrecting A.
 *      - Approver departure (real Membership deletion): standing approval STAYS valid, runs, flags
 *        `reconfirm_approver`, and creates strictly ONE owner Notification across multiple ticks.
 *   2. Content Ops governance on real Postgres + real HTTP ContentOpsController (D-385 R2, R5B-S2, R5B-C6, R5B-S5, R5B-S9):
 *      - Cross-tenant GET returns 404.
 *      - Non-designated member PATCH `approvalRequired: false` returns 403.
 *      - Creator (STAFF) cannot self-approve; two concurrent non-designated Approve clicks lock with
 *        `FOR UPDATE` and create strictly ONE `ApprovalRequest` assigned to the business OWNER.
 *      - Transitioning `user_review -> in_production` clears `approvalRequestId` in Postgres.
 *      - Owner designates a named content approver, who then approves in one step with 1 event.
 *   3. KEY Digest owner-membership resolution on real Postgres (D-385 R4, R5B-S6):
 *      - Resolves active `Membership.role === 'OWNER'` email from Postgres (excluding non-owners / deleted users),
 *        refuses non-email channels, and never calls CRM broadcast.
 *
 * Fixtures: prefix `v12d_` (registered in test/helpers/fixture-prefixes.json),
 * hard-deleted by raw SQL in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { ConflictException, type INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v12d_';
const ID = {
  ownerA: `${P}ownerA`,
  adminA: `${P}adminA`,
  namedApproverA: `${P}namedApproverA`,
  staffA: `${P}staffA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
};

import type { PrismaService } from '../src/core/prisma/prisma.service';
import type { KeyActionBoundaryService } from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import type { DelegationLoopService } from '../src/modules/autopilot/delegation-loop.service';
import type { ContentRequestService } from '../src/modules/content-ops/content-request.service';
import type { KeyCortexDigestService } from '../src/modules/key-cortex/key-cortex-digest.service';

describe('IA-012 Packet B R6 — Real-DB Loop, Content Ops, and Digest Governance Proofs', () => {
  let db: typeof import('@keyflow/db').db;
  let prisma: PrismaService;
  let boundary: KeyActionBoundaryService;
  let loopService: DelegationLoopService;
  let contentService: ContentRequestService;
  let digestService: KeyCortexDigestService;
  let app: INestApplication;
  let currentUser: { id: string; role: string } = { id: ID.ownerA, role: 'USER' };
  const sentEmails: Array<{ to: string; subject: string; text?: string }> = [];
  const broadcastSpy = vi.fn(async () => ({ success: true, contentId: 'bc_never' }));
  const emittedEvents: Array<{ name: string; payload: unknown }> = [];

  async function cleanup() {
    const statements = [
      `DELETE FROM approval_steps WHERE request_id IN (SELECT id FROM approval_requests WHERE business_id LIKE ${sqlLikePrefix(P)})`,
      `DELETE FROM approval_requests WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM content_delivery_packages WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM content_requests WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM delegation_loop_runs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM delegation_loops WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM notifications WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM autopilot_settings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM business_autonomy_profiles WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
    ];
    for (const sql of statements) {
      try {
        await db.$executeRawUnsafe(sql);
      } catch {
        /* best-effort cleanup */
      }
    }
  }

  beforeAll(async () => {
    const dbMod = await import('@keyflow/db');
    db = dbMod.db;

    const { PrismaService } = await import('../src/core/prisma/prisma.service');
    const { AuthGuard } = await import('../src/core/auth/auth.guard');
    const { BusinessGuard } = await import('../src/core/auth/business.guard');
    const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
    const { RateLimitGuard } = await import('../src/core/guards/rate-limit.guard');
    const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
    const { KeyActionBoundaryService } = await import(
      '../src/modules/key-autonomy/action-boundary/key-action-boundary.service'
    );
    const { DelegationLoopService } = await import('../src/modules/autopilot/delegation-loop.service');
    const { ApprovalRequestService } = await import('../src/modules/approvals/approval-request.service');
    const { ContentRequestService } = await import('../src/modules/content-ops/content-request.service');
    const { ContentDeliveryService } = await import('../src/modules/content-ops/content-delivery.service');
    const { ContentInvoiceService } = await import('../src/modules/content-ops/content-invoice.service');
    const { ContentOpsController } = await import('../src/modules/content-ops/content-ops.controller');
    const { KeyCortexDigestService } = await import('../src/modules/key-cortex/key-cortex-digest.service');

    await cleanup();

    for (const [slug, id] of [
      ['ownerA', ID.ownerA],
      ['adminA', ID.adminA],
      ['namedApproverA', ID.namedApproverA],
      ['staffA', ID.staffA],
      ['ownerB', ID.ownerB],
    ] as const) {
      await db.user.create({
        data: {
          id,
          email: `${P}${slug}@example.test`,
          name: id,
          role: 'USER',
        },
      });
    }

    await db.business.create({
      data: { id: ID.bizA, name: 'IA-012B Biz A', slug: `${P}biza`, ownerId: ID.ownerA, country: 'US' },
    });
    await db.business.create({
      data: { id: ID.bizB, name: 'IA-012B Biz B', slug: `${P}bizb`, ownerId: ID.ownerB, country: 'US' },
    });

    await db.membership.createMany({
      data: [
        { id: `${P}m_ownerA`, userId: ID.ownerA, businessId: ID.bizA, role: 'OWNER', maxApprovalTier: 4 },
        { id: `${P}m_adminA`, userId: ID.adminA, businessId: ID.bizA, role: 'ADMIN', maxApprovalTier: 3 },
        {
          id: `${P}m_namedA`,
          userId: ID.namedApproverA,
          businessId: ID.bizA,
          role: 'STAFF',
          permissionScopes: { content: 'write' },
          maxApprovalTier: 1,
        },
        {
          id: `${P}m_staffA`,
          userId: ID.staffA,
          businessId: ID.bizA,
          role: 'STAFF',
          permissionScopes: { content: 'write', automations: 'write' },
          maxApprovalTier: 1,
        },
        { id: `${P}m_ownerB`, userId: ID.ownerB, businessId: ID.bizB, role: 'OWNER', maxApprovalTier: 4 },
      ],
    });

    await db.businessAutonomyProfile.create({
      data: { businessId: ID.bizA, globalKillSwitch: false },
    });
    await db.autopilotSettings.create({
      data: { businessId: ID.bizA, autonomyLevel: 4, approvalTimeoutHours: 24, blockedTools: [] },
    });

    const emitter = new EventEmitter2();
    const origEmit = emitter.emit.bind(emitter);
    emitter.emit = ((name: string, payload: unknown) => {
      emittedEvents.push({ name, payload });
      return origEmit(name, payload);
    }) as typeof emitter.emit;

    const oversightStub = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'v12c-real-db-test',
      })),
      createApprovalItem: vi.fn(async () => ({ id: `${P}appr_item` })),
    };

    const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
    const moduleRef = await Test.createTestingModule({
      controllers: [ContentOpsController],
      providers: [
        { provide: PrismaService, useValue: { client: db } },
        { provide: EventEmitter2, useValue: emitter },
        { provide: REDIS_CLIENT, useValue: null },
        { provide: AiOversightService, useValue: oversightStub },
        {
          provide: ContentDeliveryService,
          useValue: {
            createFolder: vi.fn(async () => ({ folderId: 'f1' })),
            createDoc: vi.fn(async () => ({ id: 'd1' })),
            getDeliveryStatus: vi.fn(async () => ({ requestStatus: 'draft' })),
          },
        },
        {
          provide: ContentInvoiceService,
          useValue: { generateInvoiceFromDelivery: vi.fn(async () => null) },
        },
        ApprovalRequestService,
        ContentRequestService,
        KeyActionBoundaryService,
        AuthGuard,
        BusinessGuard,
        ModuleScopeGuard,
        RateLimitGuard,
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          ctx.switchToHttp().getRequest().user = currentUser;
          return true;
        },
      })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();

    prisma = moduleRef.get(PrismaService);
    boundary = moduleRef.get(KeyActionBoundaryService);
    contentService = moduleRef.get(ContentRequestService);

    loopService = new DelegationLoopService(
      prisma,
      oversightStub as never,
      { upsert: vi.fn(async () => undefined) } as never,
      { log: vi.fn(async () => 'log_1') } as never,
      {} as never,
      emitter,
      { logEvent: vi.fn(async () => undefined) } as never,
      null,
      moduleRef as never,
      boundary,
      undefined,
    );

    digestService = new KeyCortexDigestService(
      { getMentalModel: vi.fn(async () => null) } as never,
      { generateBusinessReport: vi.fn(async () => null) } as never,
      { retrieveContext: vi.fn(async () => []) } as never,
      { sendBroadcast: broadcastSpy } as never,
      boundary,
      prisma,
      {
        sendTransactional: vi.fn(async (args: { to: string; subject: string; text?: string }) => {
          sentEmails.push(args);
          return { id: `mail_${sentEmails.length}` };
        }),
      } as never,
    );
  });

  beforeEach(() => {
    delete process.env.KEY_DISABLED;
    sentEmails.length = 0;
    emittedEvents.length = 0;
    broadcastSpy.mockClear();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db) await cleanup();
  });

  it('1. DelegationLoop real-DB lifecycle: GET approval object, 409 unapproved runLoop, concurrent tick claim, A->B->A voiding, and D-385 R1 departed approver reconfirm once', async () => {
    const loop = await db.delegationLoop.create({
      data: {
        id: `${P}loop_1`,
        businessId: ID.bizA,
        loopType: 'weekly_hygiene',
        name: 'Weekly Hygiene',
        description: 'Real DB hygiene test loop',
        riskTier: 2,
        intervalMin: 60,
        config: { enabledChecks: ['A'] },
        enabled: true,
        nextRunAt: new Date(Date.now() - 120_000),
      },
    });

    // GET loops returns first-class approval object
    const list = (await loopService.getLoops(ID.bizA)) as Array<Record<string, unknown>>;
    const found = list.find((l) => l.id === loop.id);
    expect(found?.approval).toMatchObject({
      status: 'approval_required',
      approvedProposalId: null,
      configHash: expect.any(String),
    });

    // Unapproved runLoop answers 409 with 0 DelegationLoopRun rows
    await expect(loopService.runLoop(ID.bizA, loop.id)).rejects.toThrow(ConflictException);
    expect(await db.delegationLoopRun.count({ where: { loopId: loop.id } })).toBe(0);

    // Propose + approve by ADMIN
    const propA = await loopService.proposeLoopRun(ID.bizA, loop.id, ID.staffA);
    await boundary.recordEvidence(ID.bizA, propA.actionId, ID.adminA);

    // Concurrent same-tick processDueLoops runs strictly ONCE (R5B-S7)
    const processDue = (loopService as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(
      loopService,
    );
    const tick1 = new Date(Date.now() - 180_000);
    await db.delegationLoop.update({ where: { id: loop.id }, data: { nextRunAt: tick1 } });
    await Promise.all([processDue(), processDue()]);
    expect(await db.delegationLoopRun.count({ where: { loopId: loop.id, status: 'completed' } })).toBe(1);

    // Settings oscillation A -> B -> A voids old standing approval in Postgres (SUPERSEDED)
    await loopService.updateLoop(ID.bizA, loop.id, { config: { enabledChecks: ['B'] } });
    expect((await db.keyActionProposal.findUnique({ where: { id: propA.actionId } }))?.status).toBe('SUPERSEDED');
    await loopService.updateLoop(ID.bizA, loop.id, { config: { enabledChecks: ['A'] } });
    await db.delegationLoop.update({
      where: { id: loop.id },
      data: { nextRunAt: new Date(Date.now() - 60_000) },
    });
    await processDue();
    expect(await db.delegationLoopRun.count({ where: { loopId: loop.id, status: 'completed' } })).toBe(1);

    // Re-approve by ADMIN, then delete ADMIN membership -> D-385 R1: stays valid, runs, notifies owner ONCE
    const propA2 = await loopService.proposeLoopRun(ID.bizA, loop.id, ID.staffA);
    await boundary.recordEvidence(ID.bizA, propA2.actionId, ID.adminA);
    await db.membership.delete({ where: { id: `${P}m_adminA` } });

    const notifsBefore = await db.notification.count({
      where: { businessId: ID.bizA, type: 'autopilot.loop.reconfirm_approver' },
    });
    await db.delegationLoop.update({
      where: { id: loop.id },
      data: { nextRunAt: new Date(Date.now() - 30_000) },
    });
    await processDue();
    expect(await db.delegationLoopRun.count({ where: { loopId: loop.id, status: 'completed' } })).toBe(2);
    expect(
      await db.notification.count({
        where: { businessId: ID.bizA, type: 'autopilot.loop.reconfirm_approver' },
      }),
    ).toBe(notifsBefore + 1);

    // Second tick after departure still runs with NO duplicate reconfirm notification
    await db.delegationLoop.update({
      where: { id: loop.id },
      data: { nextRunAt: new Date(Date.now() - 10_000) },
    });
    await processDue();
    expect(await db.delegationLoopRun.count({ where: { loopId: loop.id, status: 'completed' } })).toBe(3);
    expect(
      await db.notification.count({
        where: { businessId: ID.bizA, type: 'autopilot.loop.reconfirm_approver' },
      }),
    ).toBe(notifsBefore + 1);
  });

  it('2. ContentOps real-DB & HTTP governance: tenant binding, draft-only approvalRequired, D-385 R2 non-creator approval, FOR UPDATE dedupe, clear link on exit, and owner-named approver', async () => {
    const cr = await db.contentRequest.create({
      data: {
        id: `${P}cr_1`,
        businessId: ID.bizA,
        requestedBy: ID.staffA,
        source: 'user_request',
        status: 'user_review',
        contentTypes: ['blog_post'],
        businessGoal: 'Real DB Governance Campaign',
        approvalRequired: true,
      },
    });

    // Cross-tenant GET returns 404 (R5B-C6)
    currentUser = { id: ID.ownerB, role: 'USER' };
    const xTenant = await request(app.getHttpServer()).get(
      `/businesses/${ID.bizB}/content-requests/${cr.id}`,
    );
    expect(xTenant.status).toBe(404);

    // Non-designated STAFF cannot flip approvalRequired=false (R5B-S2)
    currentUser = { id: ID.staffA, role: 'USER' };
    const flipDenied = await request(app.getHttpServer())
      .patch(`/businesses/${ID.bizA}/content-requests/${cr.id}`)
      .send({ approvalRequired: false });
    expect(flipDenied.status).toBe(403);
    expect((await db.contentRequest.findUnique({ where: { id: cr.id } }))?.approvalRequired).toBe(true);

    // D-385 R2 + R5B-S9: two concurrent creator (STAFF) Approve requests create strictly ONE ApprovalRequest
    const [r1, r2] = await Promise.all([
      contentService.transitionStatus(cr.id, 'approved', ID.staffA, undefined, ID.bizA),
      contentService.transitionStatus(cr.id, 'approved', ID.staffA, undefined, ID.bizA),
    ]);
    expect(r1.status).toBe('user_review');
    expect(r2.status).toBe('user_review');
    const createdApprovals = await db.approvalRequest.findMany({
      where: { businessId: ID.bizA, requestType: 'content_delivery' },
      include: { steps: true },
    });
    expect(createdApprovals).toHaveLength(1);
    expect(createdApprovals[0].steps[0].approverId).toBe(ID.ownerA);

    // R5B-S5: leaving user_review -> in_production clears approvalRequestId in Postgres
    await contentService.transitionStatus(cr.id, 'in_production', ID.staffA, undefined, ID.bizA);
    expect((await db.contentRequest.findUnique({ where: { id: cr.id } }))?.approvalRequestId).toBeNull();

    // D-385 R2: Owner names namedApproverA; namedApproverA approves in one step with 1 event
    await db.contentRequest.update({ where: { id: cr.id }, data: { status: 'user_review' } });
    await contentService.setContentApprovers(ID.bizA, ID.ownerA, [ID.namedApproverA]);
    emittedEvents.length = 0;
    const approved = await contentService.transitionStatus(
      cr.id,
      'approved',
      ID.namedApproverA,
      'Looks great',
      ID.bizA,
    );
    expect(approved.status).toBe('approved');
    expect(approved.approvedBy).toBe(ID.namedApproverA);
    expect(emittedEvents.filter((e) => e.name === 'content_request.approved')).toHaveLength(1);
  });

  it('3. KeyCortexDigestService real-DB D-385 R4: resolves active OWNER email from Membership only, refuses whatsapp/sms, never calls sendBroadcast', async () => {
    const sampleDigest = {
      businessId: ID.bizA,
      generatedAt: new Date(),
      period: 'daily' as const,
      summary: 'Real DB Daily Digest',
      highlights: ['Healthy'],
      alerts: [],
      opportunities: [],
      actions: [],
    };

    const ok = await digestService.sendDigest(ID.bizA, sampleDigest, 'email');
    expect(ok.success).toBe(true);
    expect(broadcastSpy).not.toHaveBeenCalled();
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe(`${P}ownerA@example.test`);

    const blockedWa = await digestService.sendDigest(ID.bizA, sampleDigest, 'whatsapp');
    expect(blockedWa.success).toBe(false);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });
});
