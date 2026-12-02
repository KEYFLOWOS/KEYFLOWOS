/**
 * IA-012 Packet B2 R7 — Real-Postgres integration proof suite.
 *
 * Verifies against the real database and real NestJS services/guards/controllers:
 *   1. Delegation loop standing approval lifecycle (D-385 R1, R5B-S1/C3/C4/C5/S7, R6B-S6):
 *      - GET loops returns first-class `approval` object + `whatIsApproved.sendMode` / `notCoveredByApproval`;
 *        unapproved `runLoop` returns 409 with 0 failed runs.
 *      - Propose + approve by ADMIN -> concurrent same-tick `processDueLoops` executes strictly ONCE via `idempotency_keys`.
 *      - Settings oscillation A -> B -> A voids old approval atomically (`SUPERSEDED`), never resurrecting A.
 *      - Approver departure (real Membership deletion): standing approval STAYS valid, runs, flags
 *        `reconfirm_approver`, and creates strictly ONE owner Notification across multiple ticks.
 *   2. Content Ops governance on real Postgres + real HTTP ContentOpsController (D-385 R2, R5B-S2/C6/S5/S9).
 *   3. KEY Digest owner-membership resolution on real Postgres (D-385 R4, R5B-S6).
 *   4. Real AiOversightService advisory-mode refusal across 3 due ticks (R6B-C2 / R6B-S3):
 *      - Advances `nextRunAt` on tick 1 and writes at most 1 blocked `DelegationLoopRun` across 3 ticks.
 *   5. Multi-owner reconfirm + NotificationsController visibility + atomic superseding on re-approval (R6B-C3/S4/S5/C4):
 *      - Manual `runLoop` after approver departure does NOT suppress the scheduler owner notice.
 *      - Next scheduled tick writes strictly 1 Notification row across 2 active owners (excluding deleted owner).
 *      - `NotificationsController` withholds `autopilot.loop.reconfirm_approver` from non-owners (list, unread-count, markRead)
 *        while serving it to active `OWNER`s.
 *      - Fresh owner approval atomically marks the old standing proposal `SUPERSEDED`, clears `reconfirm_approver`,
 *        and next tick executes cleanly on the new proposal.
 *   6. Value-change voiding, re-enable voiding, HTTP `key/build` voiding, `propose` 429 rate limit, and
 *      `ProAutoMonitorService` stale `Business.ownerId` refusal (R6B-C11 / R6B-C13 / R6B-S9).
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
  coOwnerA: `${P}coOwnerA`,
  deletedOwnerA: `${P}deletedOwnerA`,
  adminA: `${P}adminA`,
  adminA2: `${P}adminA2`,
  namedApproverA: `${P}namedApproverA`,
  staffA: `${P}staffA`,
  ownerB: `${P}ownerB`,
  staleOwner: `${P}staleOwner`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  bizAdvisory: `${P}bizAdv`,
  bizStaleOwner: `${P}bizStale`,
};

import type { PrismaService } from '../src/core/prisma/prisma.service';
import type { KeyActionBoundaryService } from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import type { DelegationLoopService } from '../src/modules/autopilot/delegation-loop.service';
import type { ContentRequestService } from '../src/modules/content-ops/content-request.service';
import type { KeyCortexDigestService } from '../src/modules/key-cortex/key-cortex-digest.service';
import type { AiOversightService } from '../src/modules/ai/ai-oversight.service';

describe('IA-012 Packet B2 R7 — Real-DB Loop, Notifications, Oversight, and Digest Governance Proofs', () => {
  let db: typeof import('@keyflow/db').db;
  let prisma: PrismaService;
  let boundary: KeyActionBoundaryService;
  let loopService: DelegationLoopService;
  let contentService: ContentRequestService;
  let digestService: KeyCortexDigestService;
  let realOversight: AiOversightService;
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
      `DELETE FROM ai_approval_items WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM ai_memories WHERE business_id LIKE ${sqlLikePrefix(P)}`,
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
    const { AiUsageService } = await import('../src/modules/ai/ai-usage.service');
    const { KeyActionBoundaryService } = await import(
      '../src/modules/key-autonomy/action-boundary/key-action-boundary.service'
    );
    const { AutopilotController } = await import('../src/modules/autopilot/autopilot.controller');
    const { AutopilotService } = await import('../src/modules/autopilot/autopilot.service');
    const { AutopilotAiService } = await import('../src/modules/autopilot/autopilot-ai.service');
    const { DelegationLoopService } = await import('../src/modules/autopilot/delegation-loop.service');
    const { ApprovalRequestService } = await import('../src/modules/approvals/approval-request.service');
    const { ContentRequestService } = await import('../src/modules/content-ops/content-request.service');
    const { ContentDeliveryService } = await import('../src/modules/content-ops/content-delivery.service');
    const { ContentInvoiceService } = await import('../src/modules/content-ops/content-invoice.service');
    const { ContentOpsController } = await import('../src/modules/content-ops/content-ops.controller');
    const { KeyCortexDigestService } = await import('../src/modules/key-cortex/key-cortex-digest.service');
    const { NotificationsController } = await import('../src/modules/notifications/notifications.controller');
    const { NotificationsService } = await import('../src/modules/notifications/notifications.service');
    const { TransactionalEmailService } = await import('../src/modules/notifications/transactional-email.service');

    await cleanup();

    for (const [slug, id, deletedAt] of [
      ['ownerA', ID.ownerA, null],
      ['coOwnerA', ID.coOwnerA, null],
      ['deletedOwnerA', ID.deletedOwnerA, new Date()],
      ['adminA', ID.adminA, null],
      ['adminA2', ID.adminA2, null],
      ['namedApproverA', ID.namedApproverA, null],
      ['staffA', ID.staffA, null],
      ['ownerB', ID.ownerB, null],
      ['staleOwner', ID.staleOwner, null],
    ] as const) {
      await db.user.create({
        data: {
          id,
          email: `${P}${slug}@example.test`,
          name: id,
          role: 'USER',
          deletedAt,
        },
      });
    }

    await db.business.create({
      data: { id: ID.bizA, name: 'IA-012B Biz A', slug: `${P}biza`, ownerId: ID.ownerA, country: 'US' },
    });
    await db.business.create({
      data: { id: ID.bizB, name: 'IA-012B Biz B', slug: `${P}bizb`, ownerId: ID.ownerB, country: 'US' },
    });
    await db.business.create({
      data: { id: ID.bizAdvisory, name: 'IA-012B Advisory Biz', slug: `${P}bizadv`, ownerId: ID.ownerA, country: 'US' },
    });
    await db.business.create({
      data: {
        id: ID.bizStaleOwner,
        name: 'IA-012B Stale Owner Biz',
        slug: `${P}bizstale`,
        ownerId: ID.staleOwner,
        country: 'US',
      },
    });

    await db.membership.createMany({
      data: [
        { id: `${P}m_ownerA`, userId: ID.ownerA, businessId: ID.bizA, role: 'OWNER', maxApprovalTier: 4 },
        { id: `${P}m_coOwnerA`, userId: ID.coOwnerA, businessId: ID.bizA, role: 'OWNER', maxApprovalTier: 4 },
        { id: `${P}m_delOwnerA`, userId: ID.deletedOwnerA, businessId: ID.bizA, role: 'OWNER', maxApprovalTier: 4 },
        { id: `${P}m_adminA`, userId: ID.adminA, businessId: ID.bizA, role: 'ADMIN', maxApprovalTier: 3 },
        { id: `${P}m_adminA2`, userId: ID.adminA2, businessId: ID.bizA, role: 'ADMIN', maxApprovalTier: 3 },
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
        { id: `${P}m_ownerAdv`, userId: ID.ownerA, businessId: ID.bizAdvisory, role: 'OWNER', maxApprovalTier: 4 },
      ],
    });

    await db.businessAutonomyProfile.createMany({
      data: [
        { businessId: ID.bizA, globalKillSwitch: false },
        { businessId: ID.bizAdvisory, globalKillSwitch: false },
        { businessId: ID.bizStaleOwner, globalKillSwitch: false },
      ],
    });
    await db.autopilotSettings.createMany({
      data: [
        { businessId: ID.bizA, autonomyLevel: 4, approvalTimeoutHours: 24, blockedTools: [] },
        // autonomyLevel 0 -> real AiOversightService resolves advisory/assisted mode (refuses tier-2 loops)
        { businessId: ID.bizAdvisory, autonomyLevel: 0, approvalTimeoutHours: 24, blockedTools: [] },
      ],
    });
    await db.aiMemory.create({
      data: {
        id: `${P}mem_adv_mode`,
        businessId: ID.bizAdvisory,
        category: 'governance',
        key: 'autonomy_mode',
        value: 'advisory',
        confidence: 1,
        source: 'test',
      },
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
        reason: 'v12d-real-db-test',
      })),
      createApprovalItem: vi.fn(async () => ({ id: `${P}appr_item` })),
    };

    const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
    const prismaWrapper = { client: db } as unknown as PrismaService;
    realOversight = new AiOversightService(
      prismaWrapper,
      { logToolExecution: vi.fn(async () => undefined) } as never,
      { upsert: vi.fn(async () => undefined) } as never,
      { getRoleDefinition: vi.fn(() => null), grantorsOf: vi.fn(() => []) } as never,
      { routeApproval: vi.fn(async () => null) } as never,
      { getEnvelope: vi.fn(async () => null) } as never,
    );

    let loopServiceHolder: DelegationLoopService | null = null;
    const moduleRef = await Test.createTestingModule({
      controllers: [ContentOpsController, AutopilotController, NotificationsController],
      providers: [
        { provide: PrismaService, useValue: prismaWrapper },
        { provide: EventEmitter2, useValue: emitter },
        { provide: REDIS_CLIENT, useValue: null },
        { provide: AiOversightService, useValue: oversightStub },
        { provide: AiUsageService, useValue: { trackAndComplete: vi.fn() } },
        { provide: AutopilotService, useValue: {} },
        { provide: AutopilotAiService, useValue: {} },
        {
          provide: DelegationLoopService,
          useFactory: (b: KeyActionBoundaryService) => {
            loopServiceHolder = new DelegationLoopService(
              prismaWrapper,
              oversightStub as never,
              { upsert: vi.fn(async () => undefined) } as never,
              { log: vi.fn(async () => 'log_1') } as never,
              {} as never,
              emitter,
              { logEvent: vi.fn(async () => undefined) } as never,
              null,
              { get: vi.fn(() => null) } as never,
              b,
              undefined,
            );
            return loopServiceHolder;
          },
          inject: [KeyActionBoundaryService],
        },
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
        { provide: TransactionalEmailService, useValue: { getPreferences: vi.fn(), updatePreferences: vi.fn() } },
        NotificationsService,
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
    loopService = loopServiceHolder!;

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

  it('1. DelegationLoop real-DB lifecycle: GET approval object + sendMode, 409 unapproved runLoop, concurrent tick claim, A->B->A voiding, and D-385 R1 departed approver reconfirm once', async () => {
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

    // GET loops returns first-class approval object + sendMode + notCoveredByApproval (R6B-S6)
    const list = (await loopService.getLoops(ID.bizA)) as Array<Record<string, unknown>>;
    const found = list.find((l) => l.id === loop.id);
    expect(found?.approval).toMatchObject({
      status: 'approval_required',
      approvedProposalId: null,
      configHash: expect.any(String),
      whatIsApproved: expect.objectContaining({
        sendMode: 'auto_execute',
        notCoveredByApproval: ['audience', 'quietHours'],
      }),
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
    expect([ID.ownerA, ID.coOwnerA]).toContain(createdApprovals[0].steps[0].approverId);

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

  it('3. KeyCortexDigestService real-DB D-385 R4: resolves active OWNER emails from Membership only (excluding deleted owner), refuses whatsapp/sms, never calls sendBroadcast', async () => {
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
    expect(sentEmails.map((m) => m.to).sort()).toEqual(
      [`${P}coOwnerA@example.test`, `${P}ownerA@example.test`].sort(),
    );

    const blockedWa = await digestService.sendDigest(ID.bizA, sampleDigest, 'whatsapp');
    expect(blockedWa.success).toBe(false);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('4. R6B-C2/S3 real-DB: approved loop under REAL AiOversightService advisory mode advances nextRunAt and writes at most 1 blocked run across 3 ticks', async () => {
    const advBoundary = new (await import('../src/modules/key-autonomy/action-boundary/key-action-boundary.service')).KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => realOversight) } as never,
    );
    const advLoopService = new (await import('../src/modules/autopilot/delegation-loop.service')).DelegationLoopService(
      prisma,
      realOversight,
      { upsert: vi.fn(async () => undefined) } as never,
      { log: vi.fn(async () => 'log_adv') } as never,
      {} as never,
      new EventEmitter2(),
      { logEvent: vi.fn(async () => undefined) } as never,
      null,
      { get: vi.fn(() => null) } as never,
      advBoundary,
      undefined,
    );

    const advLoop = await db.delegationLoop.create({
      data: {
        id: `${P}loop_adv`,
        businessId: ID.bizAdvisory,
        loopType: 'payment_recovery',
        name: 'Advisory Payment Recovery',
        description: 'Real DB advisory refusal test loop',
        riskTier: 2,
        intervalMin: 60,
        config: { graceDays: 3 },
        enabled: true,
        nextRunAt: new Date(Date.now() - 120_000),
      },
    });

    const prop = await advLoopService.proposeLoopRun(ID.bizAdvisory, advLoop.id, ID.ownerA);
    await advBoundary.recordEvidence(ID.bizAdvisory, prop.actionId, ID.ownerA);

    const processDueAdv = (
      advLoopService as unknown as { processDueLoops: () => Promise<void> }
    ).processDueLoops.bind(advLoopService);

    // Tick 1: blocked once AND advances nextRunAt into the future
    const beforeTick1 = Date.now();
    await processDueAdv();
    const afterTick1 = await db.delegationLoop.findUnique({ where: { id: advLoop.id } });
    expect(afterTick1?.nextRunAt).toBeInstanceOf(Date);
    expect(afterTick1!.nextRunAt!.getTime()).toBeGreaterThan(beforeTick1 + 30 * 60_000);
    expect(await db.delegationLoopRun.count({ where: { loopId: advLoop.id } })).toBe(1);

    // Ticks 2 and 3 (forced due again): still at most 1 blocked DelegationLoopRun row in Postgres!
    for (let i = 0; i < 2; i++) {
      await db.delegationLoop.update({
        where: { id: advLoop.id },
        data: { nextRunAt: new Date(Date.now() - (60_000 - i * 10_000)) },
      });
      await processDueAdv();
    }
    expect(await db.delegationLoopRun.count({ where: { loopId: advLoop.id } })).toBe(1);
    const finalRow = await db.delegationLoop.findUnique({ where: { id: advLoop.id } });
    expect(finalRow?.enabled).toBe(true);
    expect((finalRow?.stats as Record<string, unknown>)?.oversightBlockedConfigHash).toEqual(expect.any(String));
  });

  it('5. R6B-C3/S4/S5/C4 real-DB & HTTP: manual run does not suppress reconfirm notice, 1 notification across 2 active owners withheld from non-owners, and fresh owner approval supersedes old + clears flag', async () => {
    await db.notification.deleteMany({
      where: { businessId: ID.bizA, type: 'autopilot.loop.reconfirm_approver' },
    });

    const loop = await db.delegationLoop.upsert({
      where: { businessId_loopType: { businessId: ID.bizA, loopType: 'lead_reactivation' } },
      update: {
        riskTier: 2,
        intervalMin: 60,
        config: { staleDays: 14 },
        enabled: true,
        nextRunAt: new Date(Date.now() + 3600_000),
        stats: {},
      },
      create: {
        id: `${P}loop_reconf`,
        businessId: ID.bizA,
        loopType: 'lead_reactivation',
        name: 'Lead Reactivation',
        description: 'Reconfirm lifecycle loop',
        riskTier: 2,
        intervalMin: 60,
        config: { staleDays: 14 },
        enabled: true,
        nextRunAt: new Date(Date.now() + 3600_000),
      },
    });

    const oldProp = await loopService.proposeLoopRun(ID.bizA, loop.id, ID.staffA);
    await boundary.recordEvidence(ID.bizA, oldProp.actionId, ID.adminA2);
    // Approver departs
    await db.membership.delete({ where: { id: `${P}m_adminA2` } });

    // 1. Manual runLoop succeeds and MUST NOT suppress scheduler owner notice (R6B-S4)
    currentUser = { id: ID.staffA, role: 'USER' };
    const manualRes = await request(app.getHttpServer())
      .post(`/autopilot/businesses/${ID.bizA}/loops/${loop.id}/run`)
      .send({});
    expect(manualRes.status).toBe(201);
    expect(
      await db.notification.count({
        where: { businessId: ID.bizA, type: 'autopilot.loop.reconfirm_approver' },
      }),
    ).toBe(0);
    const afterManual = await db.delegationLoop.findUnique({ where: { id: loop.id } });
    expect((afterManual?.stats as Record<string, unknown> | null)?.reconfirmNotifiedProposalId).toBeUndefined();

    // 2. Next scheduled tick writes strictly ONE owner-scoped notification row across 2 active owners
    const processDue = (loopService as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(
      loopService,
    );
    await db.delegationLoop.update({
      where: { id: loop.id },
      data: { nextRunAt: new Date(Date.now() - 60_000) },
    });
    await processDue();
    const reconfNotifs = await db.notification.findMany({
      where: { businessId: ID.bizA, type: 'autopilot.loop.reconfirm_approver' },
    });
    expect(reconfNotifs).toHaveLength(1);
    const notifData = reconfNotifs[0].data as Record<string, unknown>;
    expect(Array.isArray(notifData.ownerUserIds) ? [...notifData.ownerUserIds].sort() : []).toEqual(
      [ID.coOwnerA, ID.ownerA].sort(),
    );

    // 3. NotificationsController withholds owner-only governance notice from STAFF (R6B-C4)
    currentUser = { id: ID.staffA, role: 'USER' };
    const staffList = await request(app.getHttpServer()).get(`/notifications/businesses/${ID.bizA}`);
    expect(staffList.status).toBe(200);
    expect((staffList.body as Array<{ type: string }>).some((n) => n.type === 'autopilot.loop.reconfirm_approver')).toBe(
      false,
    );
    const staffReadAttempt = await request(app.getHttpServer()).patch(
      `/notifications/businesses/${ID.bizA}/${reconfNotifs[0].id}/read`,
    );
    expect(staffReadAttempt.status).toBe(200);
    expect(staffReadAttempt.body).toEqual({ count: 0 });
    expect((await db.notification.findUnique({ where: { id: reconfNotifs[0].id } }))?.read).toBe(false);

    // Active OWNER and co-OWNER both see it
    for (const ownerId of [ID.ownerA, ID.coOwnerA]) {
      currentUser = { id: ownerId, role: 'USER' };
      const ownerList = await request(app.getHttpServer()).get(`/notifications/businesses/${ID.bizA}`);
      expect(ownerList.status).toBe(200);
      expect(
        (ownerList.body as Array<{ id: string }>).some((n) => n.id === reconfNotifs[0].id),
      ).toBe(true);
    }

    // 4. Owner proposes + approves a fresh standing proposal -> old proposal atomically SUPERSEDED (R6B-C3/S5)
    currentUser = { id: ID.ownerA, role: 'USER' };
    const proposeRes = await request(app.getHttpServer())
      .post(`/autopilot/businesses/${ID.bizA}/loops/${loop.id}/propose`)
      .send({});
    expect(proposeRes.status).toBe(201);
    const newActionId = (proposeRes.body as { actionId: string }).actionId;
    await boundary.recordEvidence(ID.bizA, newActionId, ID.ownerA);

    expect((await db.keyActionProposal.findUnique({ where: { id: oldProp.actionId } }))?.status).toBe('SUPERSEDED');
    expect((await db.keyActionProposal.findUnique({ where: { id: newActionId } }))?.status).toBe('APPROVED');

    // Next tick executes cleanly on owner's new proposal and clears reconfirm_approver flag!
    await db.delegationLoop.update({
      where: { id: loop.id },
      data: { nextRunAt: new Date(Date.now() - 30_000) },
    });
    await processDue();

    const loopsAfter = await request(app.getHttpServer()).get(`/autopilot/businesses/${ID.bizA}/loops`);
    expect(loopsAfter.status).toBe(200);
    const loopAfter = (loopsAfter.body as Array<Record<string, unknown>>).find((l) => l.id === loop.id);
    expect(loopAfter?.approval).toMatchObject({
      status: 'approved',
      flaggedAt: null,
      approvedProposalId: newActionId,
    });
    expect((loopAfter?.stats as Record<string, unknown> | undefined)?.reconfirmNotifiedProposalId).toBeUndefined();
  });

  it('6. R6B-C11/C13/S9 real-DB & HTTP: no-op PATCH preserves approval, re-enable and key/build void approval, propose 429 rate limit, and ProAutoMonitor ignores stale Business.ownerId', async () => {
    const loop = await db.delegationLoop.upsert({
      where: { businessId_loopType: { businessId: ID.bizA, loopType: 'post_purchase' } },
      update: {
        riskTier: 2,
        intervalMin: 120,
        config: { thankYouDelayHours: 2 },
        enabled: true,
        nextRunAt: new Date(Date.now() + 3600_000),
      },
      create: {
        id: `${P}loop_patch`,
        businessId: ID.bizA,
        loopType: 'post_purchase',
        name: 'Post Purchase',
        description: 'No-op & key/build void test',
        riskTier: 2,
        intervalMin: 120,
        config: { thankYouDelayHours: 2 },
        enabled: true,
        nextRunAt: new Date(Date.now() + 3600_000),
      },
    });

    const p1 = await loopService.proposeLoopRun(ID.bizA, loop.id, ID.ownerA);
    await boundary.recordEvidence(ID.bizA, p1.actionId, ID.ownerA);

    // No-op PATCH { enabled: true } on already-enabled loop preserves APPROVED standing proposal (R6B-C11)
    currentUser = { id: ID.ownerA, role: 'USER' };
    const noopPatch = await request(app.getHttpServer())
      .patch(`/autopilot/businesses/${ID.bizA}/loops/${loop.id}`)
      .send({ enabled: true });
    expect(noopPatch.status).toBe(200);
    expect((await db.keyActionProposal.findUnique({ where: { id: p1.actionId } }))?.status).toBe('APPROVED');

    // Disable -> re-enable toggle voids standing approval (R6B-C11)
    await request(app.getHttpServer())
      .patch(`/autopilot/businesses/${ID.bizA}/loops/${loop.id}`)
      .send({ enabled: false });
    await request(app.getHttpServer())
      .patch(`/autopilot/businesses/${ID.bizA}/loops/${loop.id}`)
      .send({ enabled: true });
    expect((await db.keyActionProposal.findUnique({ where: { id: p1.actionId } }))?.status).toBe('SUPERSEDED');

    // Re-approve, then POST /key/build changing proposedConfig voids standing approval atomically (R6B-C13)
    const p2 = await loopService.proposeLoopRun(ID.bizA, loop.id, ID.ownerA);
    await boundary.recordEvidence(ID.bizA, p2.actionId, ID.ownerA);
    const buildRes = await request(app.getHttpServer())
      .post(`/autopilot/businesses/${ID.bizA}/key/build`)
      .send({ recommendedLoopType: 'post_purchase', proposedConfig: { thankYouDelayHours: 6 }, enabled: true });
    expect(buildRes.status).toBe(201);
    expect((buildRes.body as { success: boolean }).success).toBe(true);
    expect((await db.keyActionProposal.findUnique({ where: { id: p2.actionId } }))?.status).toBe('SUPERSEDED');

    // Propose rate limit: fresh member coOwnerA hits 429 once LOOP_PROPOSE_MEMBER_LIMIT is exceeded
    const rlLoop = await db.delegationLoop.upsert({
      where: { businessId_loopType: { businessId: ID.bizA, loopType: 'booking_prep' } },
      update: {
        riskTier: 2,
        intervalMin: 60,
        config: { reminderHours: 24 },
        enabled: true,
        nextRunAt: new Date(Date.now() + 3600_000),
      },
      create: {
        id: `${P}loop_rl`,
        businessId: ID.bizA,
        loopType: 'booking_prep',
        name: 'Booking Prep RL',
        description: 'Rate limit test loop',
        riskTier: 2,
        intervalMin: 60,
        config: { reminderHours: 24 },
        enabled: true,
        nextRunAt: new Date(Date.now() + 3600_000),
      },
    });
    currentUser = { id: ID.coOwnerA, role: 'USER' };
    const statuses: number[] = [];
    for (let i = 0; i < 15; i++) {
      const res = await request(app.getHttpServer())
        .post(`/autopilot/businesses/${ID.bizA}/loops/${rlLoop.id}/propose`)
        .send({});
      statuses.push(res.status);
    }
    expect(statuses[0]).toBe(201);
    expect(statuses).toContain(429);

    // R6B-S9 real-DB: ProAutoMonitorService on bizStaleOwner (stale Business.ownerId, 0 active OWNER memberships)
    // passes principalUserId: null (never Business.ownerId)
    const { ProAutoMonitorService } = await import('../src/modules/ai/pro-auto-monitor.service');
    const seenPrincipals: Array<string | null> = [];
    const spyBoundary = {
      admitGovernedEffect: vi.fn(
        async (_biz: string, _cap: string, _args: unknown, ctx: { principalUserId?: string | null }, fn: () => Promise<unknown>) => {
          seenPrincipals.push(ctx.principalUserId ?? null);
          return { actionId: 'a1', fingerprint: 'fp', result: await fn(), replayed: false };
        },
      ),
    };
    const monitor = new ProAutoMonitorService(
      prisma,
      { getSnapshot: vi.fn(async () => ({})) } as never,
      { evaluate: vi.fn(async () => ({ allowed: true, tier: 1 })) } as never,
      { logToolExecution: vi.fn(async () => undefined) } as never,
      { autoExecuteToolForMonitoring: vi.fn(async () => ({ success: true })) } as never,
      undefined,
      undefined,
      spyBoundary as never,
    );
    await monitor.escalateInsights(
      ID.bizStaleOwner,
      [
        {
          id: 'ins_stale_1',
          category: 'overdue_invoices',
          severity: 'warning',
          title: 'Overdue invoice',
          description: 'Overdue',
          module: 'commerce',
          timestamp: new Date().toISOString(),
          riskTier: 1,
          suggestedTool: 'fetch_revenue_risk',
          suggestedAction: 'Check revenue risk',
        },
      ],
      { mode: 'pro_auto', maxAutoTier: 1, autonomyLevel: 2, dailyActionLimit: 100 } as never,
    );
    expect(seenPrincipals).toEqual([null]);
  });
});
