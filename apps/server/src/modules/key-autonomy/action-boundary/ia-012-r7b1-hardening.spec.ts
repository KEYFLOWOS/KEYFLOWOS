/**
 * IA-012 R7 Packet B1 — Immutable RED proof suite (single claim per test).
 *
 * Covers every R6 review finding assigned to Packet B1 (content, approvals, intake, Drive):
 *  1. R6B-C1 / R6B-S1 (create): non-designated member refused createRequest with approvalRequired=false
 *  2. R6B-C1 / R6B-S1 (chat tool): FlowOrchestrator content_create_request passes acting actorUserId (not hardcoded 'key_ai') and enforces approvalRequired=false
 *  3. R6B-C5 / R6B-S7 (route): ContentOpsController exposes GET and PUT businesses/:businessId/content-approvers
 *  4. R6B-C5 / R6B-S7 (profile PATCH & census): 'contentOps' reserved in PROFILE_PATCH_RESERVED_META_KEYS and OWNER_ONLY_META_KEYS
 *  5. R6B-C6 / R6B-S8 (owner override): OWNER clicking Approve succeeds even when pending ApprovalRequest step is assigned to another named approver
 *  6. R6B-C6 / R6B-S8 (rejection): approval.step_rejected moves ContentRequest out of user_review to in_production and clears approvalRequestId
 *  7. R6B-S8 (delegation): step delegated to a non-designated user is NOT accepted by onApprovalStepApproved
 *  8. R6B-S8 (content binding): updateRequest refuses mutating content fields while status === 'user_review'
 *  9. R6B-S8 (approvedBy honesty): non-designated click on already-approved link records the approving designated actor, not the clicker
 * 10. R6B-S2 / R6B-C12 (DataInbox): IngestionOrchestrator.execute refuses omitted/blank expectedPlanHash with BadRequestException
 * 11. R6B-S2 / R6B-C12 (Drive): DriveIntakeOrchestrator.executePlan refuses omitted/blank expectedPlanHash (400) and mismatched hash (409)
 * 12. R6B-C9 (no shims / any): B1 production files remove fail-open typeof-function shims, approval.step_decided, and production any
 * 13. R6B-C10 (test honesty): PA-16q title in payments-actor.integration.test.ts and payments-actor.json accurately states D-385 R3
 * 14. R6B-C14 (stale comment): drive-intake-orchestrator.service.ts removes stale "PA-18b's auto-execute is unchanged" comment
 */
import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ContentOpsController } from '../../content-ops/content-ops.controller';
import { ContentRequestService } from '../../content-ops/content-request.service';
import { DriveIntakeOrchestrator } from '../../commerce/drive-intake-orchestrator.service';
import { IngestionOrchestrator } from '../../ingestion/ingestion-orchestrator.service';
import { PROFILE_PATCH_RESERVED_META_KEYS } from '../../identity/identity.service';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const BIZ_A = 'biz_r7b1_a';
const OWNER_U = 'usr_r7b1_owner';
const NAMED_A = 'usr_r7b1_named_a';
const STAFF_S = 'usr_r7b1_staff';
const OUTSIDER_X = 'usr_r7b1_outsider';

interface MockContentRow {
  id: string;
  businessId: string;
  requestedBy: string;
  source: string;
  status: string;
  contentTypes: string[];
  businessGoal: string;
  approvalRequired: boolean;
  approvalRequestId: string | null;
  approvedBy: string | null;
}

interface MockApprovalStepRow {
  id: string;
  stepOrder: number;
  status: string;
  approverId: string;
  delegatedTo: string | null;
}

interface MockApprovalRow {
  id: string;
  businessId: string;
  requestType: string;
  status: string;
  currentStep: number;
  payload: Record<string, unknown>;
  steps: MockApprovalStepRow[];
}

function buildContentFixture(opts?: {
  namedApprovers?: string[];
  initialContent?: Partial<MockContentRow>;
  initialApproval?: MockApprovalRow | null;
}) {
  const namedApprovers = opts?.namedApprovers ?? [NAMED_A];
  const contentRows = new Map<string, MockContentRow>();
  const approvalRows = new Map<string, MockApprovalRow>();
  const emitted: Array<{ event: string; payload: unknown }> = [];

  if (opts?.initialContent) {
    const row: MockContentRow = {
      id: opts.initialContent.id ?? 'cr_r7b1_1',
      businessId: opts.initialContent.businessId ?? BIZ_A,
      requestedBy: opts.initialContent.requestedBy ?? STAFF_S,
      source: opts.initialContent.source ?? 'manual',
      status: opts.initialContent.status ?? 'user_review',
      contentTypes: opts.initialContent.contentTypes ?? ['social_post'],
      businessGoal: opts.initialContent.businessGoal ?? 'Launch Q4 offer',
      approvalRequired: opts.initialContent.approvalRequired ?? true,
      approvalRequestId: opts.initialContent.approvalRequestId ?? null,
      approvedBy: opts.initialContent.approvedBy ?? null,
    };
    contentRows.set(row.id, row);
  }
  if (opts?.initialApproval) {
    approvalRows.set(opts.initialApproval.id, opts.initialApproval);
  }

  let savedMeta: Record<string, unknown> = { contentOps: { approverUserIds: namedApprovers } };

  const client: Record<string, unknown> = {
    membership: {
      findMany: vi.fn(async ({ where }: { where: { businessId: string; role?: string; userId?: { in: string[] } } }) => {
        const all = [
          { userId: OWNER_U, role: 'OWNER' },
          { userId: NAMED_A, role: 'ADMIN' },
          { userId: STAFF_S, role: 'STAFF' },
        ];
        if (where.businessId !== BIZ_A) return [];
        if (where.role) return all.filter((m) => m.role === where.role);
        if (where.userId?.in) return all.filter((m) => where.userId!.in.includes(m.userId));
        return all;
      }),
    },
    business: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, metaData: savedMeta } : null,
      ),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, metaData: savedMeta } : null,
      ),
      update: vi.fn(async ({ data }: { data: { metaData: Record<string, unknown> } }) => {
        savedMeta = data.metaData;
        return { id: BIZ_A, metaData: savedMeta };
      }),
    },
    contentRequest: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `cr_${contentRows.size + 1}`;
        const row: MockContentRow = {
          id,
          businessId: String(data.businessId),
          requestedBy: String(data.requestedBy),
          source: String(data.source),
          status: String(data.status ?? 'draft'),
          contentTypes: (data.contentTypes as string[]) ?? [],
          businessGoal: String(data.businessGoal ?? ''),
          approvalRequired: Boolean(data.approvalRequired),
          approvalRequestId: null,
          approvedBy: null,
        };
        contentRows.set(id, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => contentRows.get(where.id) ?? null),
      findFirst: vi.fn(async ({ where }: { where: { id: string; businessId?: string } }) => {
        const r = contentRows.get(where.id);
        if (!r) return null;
        if (where.businessId && r.businessId !== where.businessId) return null;
        return r;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockContentRow> }) => {
        const cur = contentRows.get(where.id);
        if (!cur) throw new Error('not found');
        const next = { ...cur, ...data };
        contentRows.set(where.id, next);
        return next;
      }),
      updateMany: vi.fn(
        async ({ where, data }: { where: { id: string; businessId?: string; status?: string }; data: Partial<MockContentRow> }) => {
          const cur = contentRows.get(where.id);
          if (!cur) return { count: 0 };
          if (where.businessId && cur.businessId !== where.businessId) return { count: 0 };
          if (where.status && cur.status !== where.status) return { count: 0 };
          contentRows.set(where.id, { ...cur, ...data });
          return { count: 1 };
        },
      ),
    },
    approvalRequest: {
      findFirst: vi.fn(
        async ({ where }: { where: { id?: string; businessId?: string; requestType?: string; status?: string } }) => {
          const row = where.id ? approvalRows.get(where.id) : null;
          if (!row) return null;
          if (where.businessId && row.businessId !== where.businessId) return null;
          if (where.requestType && row.requestType !== where.requestType) return null;
          if (where.status && row.status !== where.status) return null;
          return row;
        },
      ),
    },
    approvalStep: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockApprovalStepRow> }) => {
        for (const ar of approvalRows.values()) {
          const step = ar.steps.find((s) => s.id === where.id);
          if (step) {
            Object.assign(step, data);
            return step;
          }
        }
        throw new Error('step not found');
      }),
    },
    $queryRaw: vi.fn(async () => [{ id: 'cr_r7b1_1' }]),
    $transaction: vi.fn(async <T>(fn: (tx: Record<string, unknown>) => Promise<T>) => fn(client)),
  };

  const approvals = {
    createRequest: vi.fn(async (input: { businessId: string; requestType: string; payload?: Record<string, unknown>; steps: Array<{ stepOrder: number; approverId: string }> }) => {
      const id = `ar_${approvalRows.size + 1}`;
      const ar: MockApprovalRow = {
        id,
        businessId: input.businessId,
        requestType: input.requestType,
        status: 'pending',
        currentStep: 0,
        payload: input.payload ?? {},
        steps: input.steps.map((s, idx) => ({
          id: `st_${id}_${idx}`,
          stepOrder: s.stepOrder,
          status: 'pending',
          approverId: s.approverId,
          delegatedTo: null,
        })),
      };
      approvalRows.set(id, ar);
      return ar;
    }),
    decideStep: vi.fn(async (input: { approvalRequestId: string; approverId: string; decision: 'approve' | 'reject' }) => {
      const ar = approvalRows.get(input.approvalRequestId);
      if (!ar) throw new BadRequestException('Approval request not found');
      if (ar.status !== 'pending') throw new BadRequestException(`Request is already ${ar.status}`);
      const step = ar.steps.find((s) => s.stepOrder === ar.currentStep && (s.status === 'pending' || s.status === 'delegated'));
      if (!step) throw new BadRequestException('No pending step found');
      const authorized =
        step.status === 'delegated'
          ? step.delegatedTo === input.approverId
          : step.approverId === input.approverId || step.delegatedTo === input.approverId;
      if (!authorized) {
        throw new BadRequestException('You are not authorized to decide this step');
      }
      step.status = input.decision === 'approve' ? 'approved' : 'rejected';
      ar.status = input.decision === 'approve' ? 'approved' : 'rejected';
      return ar;
    }),
  };

  const emitter = {
    emit: vi.fn((event: string, payload: unknown) => {
      emitted.push({ event, payload });
    }),
  };

  const service = new ContentRequestService(
    { client } as never,
    emitter as never,
    approvals as never,
    undefined,
  );

  return { service, client, approvals, contentRows, approvalRows, emitted };
}

describe('IA-012 Packet B1 R7 — single-claim RED proofs', () => {
  // 1. R6B-C1 / R6B-S1: createRequest refuses approvalRequired=false from non-designated member
  it('R6B-C1 / R6B-S1 (create): non-designated member is refused createRequest with approvalRequired=false', async () => {
    const fx = buildContentFixture();
    await expect(
      fx.service.createRequest({
        businessId: BIZ_A,
        requestedBy: STAFF_S,
        source: 'manual',
        contentTypes: ['social_post'],
        businessGoal: 'Bypass test',
        approvalRequired: false,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(fx.contentRows.size).toBe(0);
  });

  // 2. R6B-C1 / R6B-S1: chat tool content_create_request forwards acting member instead of hardcoded 'key_ai'
  it('R6B-C1 / R6B-S1 (chat tool): FlowOrchestrator content_create_request passes actorUserId instead of hardcoded key_ai', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/ai/flow-orchestrator.service.ts'),
      'utf8',
    );
    const start = src.indexOf("case 'content_create_request':");
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, start + 650);
    expect(block).toContain('actorUserId');
    expect(block).not.toMatch(/requestedBy:\s*['"]key_ai['"]\s*,/);
  });

  // 3. R6B-C5 / R6B-S7: ContentOpsController exposes GET and PUT businesses/:businessId/content-approvers
  it('R6B-C5 / R6B-S7 (routes): ContentOpsController exposes GET and PUT businesses/:businessId/content-approvers', () => {
    const proto = ContentOpsController.prototype as unknown as Record<string, unknown>;
    const methodNames = Object.getOwnPropertyNames(proto).filter((n) => n !== 'constructor');
    const paths = methodNames
      .map((name) => ({
        name,
        routePath: Reflect.getMetadata(PATH_METADATA, proto[name] as object) as string | undefined,
        method: Reflect.getMetadata(METHOD_METADATA, proto[name] as object) as number | undefined,
      }))
      .filter((r) => typeof r.routePath === 'string' && r.routePath.includes('content-approvers'));

    const hasGet = paths.some((p) => p.routePath === 'businesses/:businessId/content-approvers' && p.method === 0);
    const hasPut = paths.some((p) => p.routePath === 'businesses/:businessId/content-approvers' && p.method === 2);
    expect(hasGet).toBe(true);
    expect(hasPut).toBe(true);
  });

  // 4. R6B-C5 / R6B-S7: contentOps is reserved on profile PATCH and listed in OWNER_ONLY_META_KEYS
  it('R6B-C5 / R6B-S7 (reserve): contentOps is reserved in PROFILE_PATCH_RESERVED_META_KEYS and OWNER_ONLY_META_KEYS', () => {
    expect(PROFILE_PATCH_RESERVED_META_KEYS).toContain('contentOps');
    const d11SpecSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/core/config/d11-owner-writes.spec.ts'),
      'utf8',
    );
    expect(d11SpecSrc).toMatch(/OWNER_ONLY_META_KEYS[\s\S]{0,400}'contentOps'/);
  });

  // 5. R6B-C6 / R6B-S8: OWNER clicking Approve succeeds even when pending ApprovalRequest step is assigned to NAMED_A
  it('R6B-C6 / R6B-S8 (owner override): OWNER clicking Approve succeeds when pending ApprovalRequest step was assigned to another named approver', async () => {
    const fx = buildContentFixture({
      namedApprovers: [NAMED_A],
      initialContent: {
        id: 'cr_r7b1_1',
        status: 'user_review',
        approvalRequired: true,
        approvalRequestId: 'ar_pending_named',
      },
      initialApproval: {
        id: 'ar_pending_named',
        businessId: BIZ_A,
        requestType: 'content_delivery',
        status: 'pending',
        currentStep: 0,
        payload: { contentRequestId: 'cr_r7b1_1' },
        steps: [{ id: 'st_1', stepOrder: 0, status: 'pending', approverId: NAMED_A, delegatedTo: null }],
      },
    });

    const updated = await fx.service.transitionStatus('cr_r7b1_1', 'approved', OWNER_U, 'Owner approves directly', BIZ_A);
    expect(updated?.status).toBe('approved');
    expect(updated?.approvedBy).toBe(OWNER_U);
  });

  // 6. R6B-C6 / R6B-S8: approval.step_rejected transitions ContentRequest out of user_review to in_production and clears approvalRequestId
  it('R6B-C6 / R6B-S8 (rejection): approval.step_rejected moves ContentRequest from user_review to in_production and clears approvalRequestId', async () => {
    const fx = buildContentFixture({
      initialContent: {
        id: 'cr_r7b1_1',
        status: 'user_review',
        approvalRequired: true,
        approvalRequestId: 'ar_rej_1',
      },
      initialApproval: {
        id: 'ar_rej_1',
        businessId: BIZ_A,
        requestType: 'content_delivery',
        status: 'rejected',
        currentStep: 0,
        payload: { contentRequestId: 'cr_r7b1_1' },
        steps: [{ id: 'st_rej', stepOrder: 0, status: 'rejected', approverId: NAMED_A, delegatedTo: null }],
      },
    });

    const handler = (fx.service as unknown as {
      onApprovalStepRejected?: (event: Record<string, unknown>) => Promise<void>;
    }).onApprovalStepRejected;
    expect(typeof handler).toBe('function');
    await handler!.call(fx.service, {
      id: 'ar_rej_1',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'rejected',
      payload: { contentRequestId: 'cr_r7b1_1' },
    });

    const after = fx.contentRows.get('cr_r7b1_1');
    expect(after?.status).toBe('in_production');
    expect(after?.approvalRequestId).toBeNull();
  });

  // 7. R6B-S8: step delegated to a non-designated user is refused by onApprovalStepApproved
  it('R6B-S8 (delegation): onApprovalStepApproved refuses an approval step delegated to a non-designated user', async () => {
    const fx = buildContentFixture({
      namedApprovers: [NAMED_A],
      initialContent: {
        id: 'cr_r7b1_1',
        status: 'user_review',
        approvalRequired: true,
        approvalRequestId: 'ar_deleg_bad',
      },
      initialApproval: {
        id: 'ar_deleg_bad',
        businessId: BIZ_A,
        requestType: 'content_delivery',
        status: 'approved',
        currentStep: 0,
        payload: { contentRequestId: 'cr_r7b1_1' },
        steps: [{ id: 'st_d', stepOrder: 0, status: 'approved', approverId: NAMED_A, delegatedTo: OUTSIDER_X }],
      },
    });

    await fx.service.onApprovalStepApproved({
      id: 'ar_deleg_bad',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_r7b1_1' },
    });

    expect(fx.contentRows.get('cr_r7b1_1')?.status).toBe('user_review');
  });

  // 8. R6B-S8: updateRequest refuses mutating content fields while status === 'user_review'
  it('R6B-S8 (content binding): updateRequest refuses changing content fields while request is in user_review', async () => {
    const fx = buildContentFixture({
      initialContent: {
        id: 'cr_r7b1_1',
        status: 'user_review',
        approvalRequired: true,
        approvalRequestId: 'ar_pending_1',
      },
    });

    await expect(
      fx.service.updateRequest(
        'cr_r7b1_1',
        { businessGoal: 'Tampered goal after review submission' },
        STAFF_S,
        BIZ_A,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(fx.contentRows.get('cr_r7b1_1')?.businessGoal).toBe('Launch Q4 offer');
  });

  // 9. R6B-S8: non-designated click on already-approved link records the approving designated actor, not the clicker
  it('R6B-S8 (approvedBy honesty): non-designated click on already-approved link records the designated approver in approvedBy', async () => {
    const fx = buildContentFixture({
      namedApprovers: [NAMED_A],
      initialContent: {
        id: 'cr_r7b1_1',
        status: 'user_review',
        approvalRequired: true,
        approvalRequestId: 'ar_already_ok',
      },
      initialApproval: {
        id: 'ar_already_ok',
        businessId: BIZ_A,
        requestType: 'content_delivery',
        status: 'approved',
        currentStep: 0,
        payload: { contentRequestId: 'cr_r7b1_1' },
        steps: [{ id: 'st_ok', stepOrder: 0, status: 'approved', approverId: NAMED_A, delegatedTo: null }],
      },
    });

    const updated = await fx.service.transitionStatus('cr_r7b1_1', 'approved', STAFF_S, 'Click after approval', BIZ_A);
    expect(updated?.status).toBe('approved');
    expect(updated?.approvedBy).toBe(NAMED_A);
  });

  // 10. R6B-S2 / R6B-C12: IngestionOrchestrator.execute requires non-empty expectedPlanHash for human approvals
  it('R6B-S2 / R6B-C12 (DataInbox): IngestionOrchestrator.execute refuses omitted or blank expectedPlanHash with BadRequestException', async () => {
    const prisma = {
      client: {
        ingestionItem: {
          findUnique: vi.fn(async () => ({
            id: 'ing_r7b1_1',
            businessId: BIZ_A,
            sourceType: 'gmail',
            status: 'reviewing',
            proposedActions: [{ type: 'create_task', payload: { title: 'Follow up' } }],
          })),
        },
      },
    };
    const orchestrator = new IngestionOrchestrator(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { admitGovernedEffect: vi.fn() } as never,
    );

    await expect(orchestrator.execute('ing_r7b1_1', OWNER_U)).rejects.toThrow(BadRequestException);
    await expect(orchestrator.execute('ing_r7b1_1', OWNER_U, '   ')).rejects.toThrow(BadRequestException);
  });

  // 11. R6B-S2 / R6B-C12: DriveIntakeOrchestrator.executePlan requires expectedPlanHash and rejects mismatches with 409
  it('R6B-S2 / R6B-C12 (Drive): DriveIntakeOrchestrator.executePlan refuses missing expectedPlanHash (400) and mismatched hash (409)', async () => {
    const prisma = {
      client: {
        membership: {
          findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: { revenue: 'write' } })),
        },
        driveIntakeFile: {
          findFirst: vi.fn(async () => ({
            id: 'dif_r7b1_1',
            businessId: BIZ_A,
            status: 'reviewing',
            proposedActions: {
              summary: 'Invoice draft',
              contactId: 'cnt_1',
              actions: [{ type: 'create_invoice', payload: { items: [], currency: 'TTD' } }],
            },
          })),
        },
      },
    };
    const orch = new DriveIntakeOrchestrator(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { admitGovernedEffect: vi.fn() } as never,
    );

    await expect(orch.executePlan(BIZ_A, 'dif_r7b1_1', OWNER_U)).rejects.toThrow(BadRequestException);
    await expect(
      (orch.executePlan as (b: string, i: string, u: string, o?: unknown, h?: string) => Promise<unknown>)(
        BIZ_A,
        'dif_r7b1_1',
        OWNER_U,
        undefined,
        'wrong_plan_hash_0000',
      ),
    ).rejects.toThrow(ConflictException);
  });

  // 12. R6B-C9: B1 production files remove fail-open typeof-function shims, approval.step_decided, and production any
  it('R6B-C9: content-request.service.ts, data-inbox.service.ts, and approval-request.service.ts remove fail-open shims and dead branches', () => {
    const contentSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/content-ops/content-request.service.ts'),
      'utf8',
    );
    expect(contentSrc).not.toMatch(/typeof\s+[^;]*===\s*['"]function['"]/);
    expect(contentSrc).not.toMatch(/\bas\s+any\b|:\s*any\b/);

    const inboxSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/ingestion/data-inbox.service.ts'),
      'utf8',
    );
    expect(inboxSrc).not.toMatch(/typeof\s+this\.orchestrator\?\.computePlanHash\s*===\s*['"]function['"]/);

    const approvalSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/approvals/approval-request.service.ts'),
      'utf8',
    );
    expect(approvalSrc).not.toContain("'approval.step_decided'");
  });

  // 13. R6B-C10: PA-16q title in payments-actor.json and payments-actor.integration.test.ts accurately reflects D-385 R3
  it('R6B-C10: PA-16q title in payments-actor.json and payments-actor.integration.test.ts reflects D-385 R3 instead of retired claim', () => {
    const manifestSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'scripts/proof-admission/manifests/payments-actor.json'),
      'utf8',
    );
    const testSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/test/payments-actor.integration.test.ts'),
      'utf8',
    );
    const retiredPhrase = 'V approves a drive intake whose plan creates an invoice';
    expect(manifestSrc).not.toContain(retiredPhrase);
    expect(testSrc).not.toContain(retiredPhrase);
    expect(manifestSrc).toContain('D-385');
    expect(testSrc).toContain('D-385');
  });

  // 14. R6B-C14: stale comment removed from drive-intake-orchestrator.service.ts
  it('R6B-C14: drive-intake-orchestrator.service.ts removes stale PA-18b auto-execute comment', () => {
    const driveSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/commerce/drive-intake-orchestrator.service.ts'),
      'utf8',
    );
    expect(driveSrc).not.toContain("PA-18b's auto-execute is unchanged");
  });
});
