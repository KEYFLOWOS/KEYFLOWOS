/**
 * IA-012 Packet B1 R7 — Real-Postgres integration proof suite.
 *
 * Verifies against real Postgres + real NestJS controllers, guards, EventEmitter2,
 * ApprovalRequestService, ContentRequestService, IdentityService, DataInboxService,
 * IngestionOrchestrator, DriveIntakeOrchestrator, and KeyActionBoundaryService:
 *   1. R6B-C1 / R6B-S1: HTTP POST /businesses/:id/content-requests with approvalRequired=false
 *      refuses non-designated STAFF (403, zero rows persisted) and admits active OWNER (201).
 *   2. R6B-C5 / R6B-S7 / D-384: HTTP PUT /businesses/:id/content-approvers refuses ADMIN and
 *      platform SUPER_ADMIN without OWNER membership (403); active OWNER updates approvers
 *      under lockBusinessMeta; GET /businesses/:id/content-approvers returns ownerIds & namedIds;
 *      IdentityService.updateBusiness refuses metaData.contentOps (400 BUSINESS_METADATA_KEY_RESERVED).
 *   3. R6B-C6 / R6B-S8: Real content review lifecycle with real ApprovalRequestService +
 *      EventEmitter2: non-designated STAFF Approve holds user_review & creates pending
 *      ApprovalRequest assigned to namedApprover; PATCH content fields while in user_review is
 *      refused 400; namedApprover reject fires real approval.step_rejected returning request to
 *      in_production and clearing approvalRequestId; re-entering user_review and OWNER clicking
 *      Approve reassigns & decides the pending step (201, never 400) committing status='approved'
 *      and approvedBy=ownerA.
 *   4. R6B-S2 / R6B-C12: Real HTTP Data Inbox and Drive Intake GET planHash + POST approve:
 *      missing expectedPlanHash -> 400, mismatched expectedPlanHash -> 409, exact planHash -> 201.
 *
 * Fixtures: prefix `v12c_` (registered in test/helpers/fixture-prefixes.json),
 * hard-deleted by raw SQL in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { BadRequestException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v12c_';
const ID = {
  ownerA: `${P}ownerA`,
  adminA: `${P}adminA`,
  namedApprover: `${P}namedA`,
  staffA: `${P}staffA`,
  superAdmin: `${P}super`,
  bizA: `${P}bizA`,
  contactA: `${P}contactA`,
  intakeA: `${P}intakeA`,
  inboxItemA: `${P}inboxA`,
};

import type { ApprovalRequestService } from '../src/modules/approvals/approval-request.service';
import type { ContentRequestService } from '../src/modules/content-ops/content-request.service';
import type { IdentityService } from '../src/modules/identity/identity.service';

describe('IA-012 Packet B1 R7 — Real-DB Content Approvers, Review Lifecycle, and Plan-Hash Proofs', () => {
  let db: typeof import('@keyflow/db').db;
  let app: INestApplication;
  let approvals: ApprovalRequestService;
  let contentRequests: ContentRequestService;
  let identity: IdentityService;
  let currentUser: { id: string; role: string } = { id: ID.ownerA, role: 'USER' };
  const createdContacts: Array<Record<string, unknown>> = [];

  async function cleanup() {
    const statements = [
      `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM approval_steps WHERE approval_request_id IN (SELECT id FROM approval_requests WHERE business_id LIKE ${sqlLikePrefix(P)})`,
      `DELETE FROM approval_requests WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM content_requests WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM ingestion_items WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM drive_intake_files WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM business_autonomy_profiles WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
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
    const { ApprovalRequestService } = await import('../src/modules/approvals/approval-request.service');
    const { ContentOpsController } = await import('../src/modules/content-ops/content-ops.controller');
    const { ContentRequestService } = await import('../src/modules/content-ops/content-request.service');
    const { ContentDeliveryService } = await import('../src/modules/content-ops/content-delivery.service');
    const { ContentInvoiceService } = await import('../src/modules/content-ops/content-invoice.service');
    const { IdentityService } = await import('../src/modules/identity/identity.service');
    const { KeyActionBoundaryService } = await import(
      '../src/modules/key-autonomy/action-boundary/key-action-boundary.service'
    );
    const { DataInboxController } = await import('../src/modules/ingestion/data-inbox.controller');
    const { DataInboxService } = await import('../src/modules/ingestion/data-inbox.service');
    const { IngestionOrchestrator } = await import('../src/modules/ingestion/ingestion-orchestrator.service');
    const { DriveIntakeController } = await import('../src/modules/commerce/drive-intake.controller');
    const { DriveIntakeOrchestrator } = await import(
      '../src/modules/commerce/drive-intake-orchestrator.service'
    );
    const { ConnectorIntelligenceService } = await import(
      '../src/modules/ai/connector-intelligence.service'
    );
    const { EntityResolutionService } = await import('../src/core/connectors/entity-resolution.service');
    const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
    const { KeyInboxService } = await import('../src/modules/key-inbox/key-inbox.service');
    const { KeyInboxActionExecutorService } = await import(
      '../src/modules/key-inbox/key-inbox-action-executor.service'
    );
    const { CrmService } = await import('../src/modules/crm/crm.service');
    const { CrmCommunicationService } = await import('../src/modules/crm/crm-communication.service');
    const { TransactionalEmailService } = await import(
      '../src/modules/notifications/transactional-email.service'
    );
    const { CommerceService } = await import('../src/modules/commerce/commerce.service');
    const { InvoiceWorkflowService } = await import('../src/modules/commerce/invoice-workflow.service');
    const { CreditNoteService } = await import('../src/modules/finance/credit-note.service');
    const { TaskAssignmentService } = await import(
      '../src/modules/task-assignments/task-assignment.service'
    );
    const { PaymentEvidenceService } = await import('../src/modules/commerce/payment-evidence.service');
    const { BlueprintService } = await import('../src/modules/blueprint/blueprint.service');
    const { DefaultTriggersService } = await import('../src/modules/ai/default-triggers.service');

    await cleanup();

    for (const [slug, id, role] of [
      ['ownerA', ID.ownerA, 'USER'],
      ['adminA', ID.adminA, 'USER'],
      ['namedA', ID.namedApprover, 'USER'],
      ['staffA', ID.staffA, 'USER'],
      ['super', ID.superAdmin, 'SUPER_ADMIN'],
    ] as const) {
      await db.user.create({
        data: {
          id,
          email: `${P}${slug}@test.keyflow.local`,
          name: `Test ${slug}`,
          role,
        },
      });
    }

    await db.business.create({
      data: {
        id: ID.bizA,
        name: 'IA-012 B1 Business A',
        slug: `${P}biz-a`,
        ownerId: ID.ownerA,
        metaData: {},
      },
    });

    await db.membership.createMany({
      data: [
        {
          userId: ID.ownerA,
          businessId: ID.bizA,
          role: 'OWNER',
          maxApprovalTier: 4,
          permissionScopes: {
            content: 'write',
            operations: 'write',
            revenue: 'write',
            crm: 'write',
          },
        },
        {
          userId: ID.adminA,
          businessId: ID.bizA,
          role: 'ADMIN',
          maxApprovalTier: 3,
          permissionScopes: {
            content: 'write',
            operations: 'write',
            revenue: 'write',
            crm: 'write',
          },
        },
        {
          userId: ID.namedApprover,
          businessId: ID.bizA,
          role: 'ADMIN',
          maxApprovalTier: 3,
          permissionScopes: {
            content: 'write',
            operations: 'write',
            revenue: 'write',
          },
        },
        {
          userId: ID.staffA,
          businessId: ID.bizA,
          role: 'STAFF',
          maxApprovalTier: 1,
          permissionScopes: {
            content: 'write',
            operations: 'write',
            revenue: 'read',
          },
        },
      ],
    });

    const commerceStub = {
      createInvoice: vi.fn(async (input: Record<string, unknown>) => {
        createdContacts.push(input);
        return { id: `${P}inv_${createdContacts.length}`, invoiceNumber: 'INV-B1-1', total: 100 };
      }),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      controllers: [ContentOpsController, DataInboxController, DriveIntakeController],
      providers: [
        PrismaService,
        BusinessGuard,
        ModuleScopeGuard,
        KeyActionBoundaryService,
        ApprovalRequestService,
        ContentRequestService,
        IdentityService,
        DataInboxService,
        IngestionOrchestrator,
        DriveIntakeOrchestrator,
        { provide: ContentDeliveryService, useValue: {} },
        { provide: ContentInvoiceService, useValue: {} },
        { provide: ConnectorIntelligenceService, useValue: {} },
        { provide: EntityResolutionService, useValue: {} },
        { provide: AiOversightService, useValue: {} },
        { provide: KeyInboxService, useValue: {} },
        { provide: KeyInboxActionExecutorService, useValue: { execute: vi.fn(async () => ({ ok: true })) } },
        { provide: CrmService, useValue: { addTask: vi.fn(async () => ({ id: `${P}task_1` })) } },
        { provide: CrmCommunicationService, useValue: {} },
        { provide: TransactionalEmailService, useValue: {} },
        { provide: CommerceService, useValue: commerceStub },
        { provide: InvoiceWorkflowService, useValue: { transition: vi.fn(async () => ({})) } },
        { provide: CreditNoteService, useValue: {} },
        { provide: TaskAssignmentService, useValue: { assign: vi.fn(async () => ({})) } },
        { provide: PaymentEvidenceService, useValue: {} },
        { provide: BlueprintService, useValue: {} },
        { provide: DefaultTriggersService, useValue: {} },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          const req = ctx.switchToHttp().getRequest();
          req.user = { ...currentUser };
          return true;
        },
      })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: false }));
    await app.init();

    approvals = moduleRef.get(ApprovalRequestService);
    contentRequests = moduleRef.get(ContentRequestService);
    identity = moduleRef.get(IdentityService);
  });

  afterAll(async () => {
    await app?.close();
    await cleanup();
  });

  beforeEach(() => {
    currentUser = { id: ID.ownerA, role: 'USER' };
    createdContacts.length = 0;
  });

  it('1. R6B-C1 / R6B-S1: HTTP POST content-requests refuses approvalRequired=false from non-designated STAFF (403, 0 rows) and admits OWNER (201)', async () => {
    currentUser = { id: ID.staffA, role: 'USER' };
    const denied = await request(app.getHttpServer())
      .post(`/businesses/${ID.bizA}/content-requests`)
      .send({
        source: 'user_request',
        contentTypes: ['social_post'],
        businessGoal: 'Unauthorized no-approval campaign',
        approvalRequired: false,
      });
    expect(denied.status).toBe(403);

    const rowsAfterDeny = await db.contentRequest.findMany({ where: { businessId: ID.bizA } });
    expect(rowsAfterDeny).toHaveLength(0);

    currentUser = { id: ID.ownerA, role: 'USER' };
    const allowed = await request(app.getHttpServer())
      .post(`/businesses/${ID.bizA}/content-requests`)
      .send({
        source: 'user_request',
        contentTypes: ['social_post'],
        businessGoal: 'Owner-approved direct campaign',
        approvalRequired: false,
      });
    expect(allowed.status).toBe(201);
    expect(allowed.body.approvalRequired).toBe(false);
  });

  it('2. R6B-C5 / R6B-S7 / D-384: PUT content-approvers is active-OWNER only (refuses ADMIN & SUPER_ADMIN), persists under lockBusinessMeta, and profile PATCH reserves contentOps', async () => {
    currentUser = { id: ID.adminA, role: 'USER' };
    const adminRes = await request(app.getHttpServer())
      .put(`/businesses/${ID.bizA}/content-approvers`)
      .send({ userIds: [ID.namedApprover] });
    expect(adminRes.status).toBe(403);

    currentUser = { id: ID.superAdmin, role: 'SUPER_ADMIN' };
    const saRes = await request(app.getHttpServer())
      .put(`/businesses/${ID.bizA}/content-approvers`)
      .send({ userIds: [ID.namedApprover] });
    expect(saRes.status).toBe(403);

    currentUser = { id: ID.ownerA, role: 'USER' };
    const ownerPut = await request(app.getHttpServer())
      .put(`/businesses/${ID.bizA}/content-approvers`)
      .send({ userIds: [ID.namedApprover] });
    expect(ownerPut.status).toBe(200);
    expect(ownerPut.body).toMatchObject({
      ownerIds: [ID.ownerA],
      namedIds: [ID.namedApprover],
    });
    expect(ownerPut.body.approverIds).toEqual(expect.arrayContaining([ID.ownerA, ID.namedApprover]));

    currentUser = { id: ID.staffA, role: 'USER' };
    const getRes = await request(app.getHttpServer()).get(
      `/businesses/${ID.bizA}/content-approvers`,
    );
    expect(getRes.status).toBe(200);
    expect(getRes.body.namedIds).toEqual([ID.namedApprover]);
    expect(getRes.body.ownerIds).toEqual([ID.ownerA]);

    await expect(
      identity.updateBusiness(ID.bizA, {
        metaData: { contentOps: { approverUserIds: [ID.staffA] } },
      }),
    ).rejects.toThrow(BadRequestException);

    const bizRow = await db.business.findUnique({ where: { id: ID.bizA }, select: { metaData: true } });
    const meta = (bizRow?.metaData ?? {}) as { contentOps?: { approverUserIds?: string[] } };
    expect(meta.contentOps?.approverUserIds).toEqual([ID.namedApprover]);
  });

  it('3. R6B-C6 / R6B-S8: real review lifecycle locks edits in user_review, returns to in_production on rejection, and lets OWNER approve a pending step assigned to namedApprover', async () => {
    currentUser = { id: ID.ownerA, role: 'USER' };
    await request(app.getHttpServer())
      .put(`/businesses/${ID.bizA}/content-approvers`)
      .send({ userIds: [ID.namedApprover] })
      .expect(200);

    currentUser = { id: ID.staffA, role: 'USER' };
    const created = await request(app.getHttpServer())
      .post(`/businesses/${ID.bizA}/content-requests`)
      .send({
        source: 'user_request',
        contentTypes: ['social_post'],
        businessGoal: 'Q4 product launch posts',
        approvalRequired: true,
      })
      .expect(201);
    const requestId = created.body.id as string;

    // Move request through lifecycle into user_review via service
    await contentRequests.transitionStatus(requestId, 'submitted', ID.staffA, undefined, ID.bizA);
    await contentRequests.transitionStatus(requestId, 'assigned', ID.staffA, undefined, ID.bizA);
    await contentRequests.transitionStatus(requestId, 'in_production', ID.staffA, undefined, ID.bizA);
    await contentRequests.transitionStatus(requestId, 'internal_review', ID.staffA, undefined, ID.bizA);
    await contentRequests.transitionStatus(requestId, 'user_review', ID.staffA, undefined, ID.bizA);

    // Non-designated STAFF clicks Approve -> stays user_review with pending ApprovalRequest assigned to namedApprover
    const staffApprove = await request(app.getHttpServer())
      .post(`/businesses/${ID.bizA}/content-requests/${requestId}/review`)
      .send({ action: 'approve', comment: 'Looks good to me' })
      .expect(201);
    expect(staffApprove.body.status).toBe('user_review');
    expect(staffApprove.body.pendingApprovalRequestId).toBeTruthy();
    expect(staffApprove.body.pendingApproverId).toBe(ID.namedApprover);
    const firstApprovalId = staffApprove.body.pendingApprovalRequestId as string;

    // Editing content fields while locked in user_review is refused 400
    const tamperRes = await request(app.getHttpServer())
      .patch(`/businesses/${ID.bizA}/content-requests/${requestId}`)
      .send({ businessGoal: 'Tampered during review' });
    expect(tamperRes.status).toBe(400);
    const afterTamper = await db.contentRequest.findUnique({ where: { id: requestId } });
    expect(afterTamper?.businessGoal).toBe('Q4 product launch posts');

    // Named approver rejects in real ApprovalRequestService -> real EventEmitter2 transitions to in_production
    await approvals.decideStep({
      approvalRequestId: firstApprovalId,
      approverId: ID.namedApprover,
      decision: 'reject',
      comment: 'Needs brand voice revision',
    });

    // Allow async @OnEvent handler to settle
    await new Promise((r) => setTimeout(r, 100));
    const afterReject = await db.contentRequest.findUnique({ where: { id: requestId } });
    expect(afterReject?.status).toBe('in_production');
    expect(afterReject?.approvalRequestId).toBeNull();

    // Return to user_review, STAFF triggers new pending ApprovalRequest assigned to namedApprover
    await contentRequests.transitionStatus(requestId, 'internal_review', ID.staffA, undefined, ID.bizA);
    await contentRequests.transitionStatus(requestId, 'user_review', ID.staffA, undefined, ID.bizA);
    const secondStaffApprove = await request(app.getHttpServer())
      .post(`/businesses/${ID.bizA}/content-requests/${requestId}/review`)
      .send({ action: 'approve' })
      .expect(201);
    expect(secondStaffApprove.body.status).toBe('user_review');
    expect(secondStaffApprove.body.pendingApproverId).toBe(ID.namedApprover);

    // Active OWNER (distinct from namedApprover) clicks Approve -> reassigns & decides step, commits approved!
    currentUser = { id: ID.ownerA, role: 'USER' };
    const ownerApprove = await request(app.getHttpServer())
      .post(`/businesses/${ID.bizA}/content-requests/${requestId}/review`)
      .send({ action: 'approve', comment: 'Owner final sign-off' })
      .expect(201);
    expect(ownerApprove.body.status).toBe('approved');
    expect(ownerApprove.body.approvedBy).toBe(ID.ownerA);

    const finalRow = await db.contentRequest.findUnique({ where: { id: requestId } });
    expect(finalRow?.status).toBe('approved');
    expect(finalRow?.approvedBy).toBe(ID.ownerA);
  });

  it('4. R6B-S2 / R6B-C12: HTTP Data Inbox and Drive Intake return planHash on GET and enforce 400 missing / 409 mismatch / 201 exact on approve', async () => {
    const inboxActions = [
      { type: 'create_task', label: 'Follow up with client', confidence: 0.9, payload: { title: 'Call' } },
    ];
    await db.ingestionItem.create({
      data: {
        id: ID.inboxItemA,
        businessId: ID.bizA,
        sourceType: 'email',
        sourceConnectorType: 'gmail',
        status: 'reviewing',
        summary: 'Client inquiry',
        dedupeHash: `${P}dedupe_1`,
        extractedData: { _keyInboxThreadId: `${P}thread_1`, _keyInboxMessageId: `${P}msg_1` },
        proposedActions: inboxActions,
        rawPayload: {},
      },
    });

    currentUser = { id: ID.ownerA, role: 'USER' };
    const getInbox = await request(app.getHttpServer())
      .get(`/data-inbox/businesses/${ID.bizA}/items/${ID.inboxItemA}`)
      .expect(200);
    const inboxPlanHash = getInbox.body.planHash as string;
    expect(inboxPlanHash).toMatch(/^[a-f0-9]{64}$/);

    // Missing expectedPlanHash -> 400
    await request(app.getHttpServer())
      .post(`/data-inbox/businesses/${ID.bizA}/items/${ID.inboxItemA}/approve`)
      .send({})
      .expect(400);

    // Mismatched expectedPlanHash -> 409
    await request(app.getHttpServer())
      .post(`/data-inbox/businesses/${ID.bizA}/items/${ID.inboxItemA}/approve`)
      .send({ expectedPlanHash: '0'.repeat(64) })
      .expect(409);

    // Exact planHash -> 201
    const inboxOk = await request(app.getHttpServer())
      .post(`/data-inbox/businesses/${ID.bizA}/items/${ID.inboxItemA}/approve`)
      .send({ expectedPlanHash: inboxPlanHash })
      .expect(201);
    expect(inboxOk.body.status).toBe('approved');

    // Now Drive Intake HTTP surface
    const drivePlan = {
      intakeFileId: ID.intakeA,
      documentType: 'invoice',
      summary: 'Create invoice from Drive PDF',
      actions: [
        {
          type: 'create_invoice',
          payload: {
            currency: 'TTD',
            items: [{ description: 'Design sprint', quantity: 1, unitPrice: 100 }],
          },
        },
      ],
    };
    await db.driveIntakeFile.create({
      data: {
        id: ID.intakeA,
        businessId: ID.bizA,
        driveFileId: `${P}gdf_1`,
        name: 'invoice.pdf',
        mimeType: 'application/pdf',
        size: 128,
        modifiedTime: new Date(),
        status: 'reviewing',
        documentType: 'invoice',
        proposedActions: drivePlan,
      },
    });

    const getDrive = await request(app.getHttpServer())
      .get(`/drive/businesses/${ID.bizA}/intake`)
      .expect(200);
    const listed = (getDrive.body.items as Array<{ id: string; planHash?: string }>).find(
      (i) => i.id === ID.intakeA,
    );
    expect(listed?.planHash).toMatch(/^[a-f0-9]{64}$/);

    // Missing expectedPlanHash -> 400
    await request(app.getHttpServer())
      .post(`/drive/businesses/${ID.bizA}/intake/${ID.intakeA}/approve`)
      .send({})
      .expect(400);

    // Mismatched expectedPlanHash -> 409
    await request(app.getHttpServer())
      .post(`/drive/businesses/${ID.bizA}/intake/${ID.intakeA}/approve`)
      .send({ expectedPlanHash: 'f'.repeat(64) })
      .expect(409);

    // Exact planHash -> 201 and executes create_invoice
    const driveOk = await request(app.getHttpServer())
      .post(`/drive/businesses/${ID.bizA}/intake/${ID.intakeA}/approve`)
      .send({ expectedPlanHash: listed?.planHash })
      .expect(201);
    expect(Array.isArray(driveOk.body.results)).toBe(true);
    expect(createdContacts).toHaveLength(1);
    const driveRow = await db.driveIntakeFile.findUnique({ where: { id: ID.intakeA } });
    expect(driveRow?.status).toBe('approved');
  });
});
