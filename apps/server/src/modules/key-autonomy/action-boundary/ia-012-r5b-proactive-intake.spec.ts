/**
 * IA-012 R5 Packet B RED -> GREEN proof suite (proactive delegation loops,
 * content approval gate, approval event minimization, integration oversight
 * fidelity, and message ingestion record_payment review fence).
 *
 * Immutable RED commit: every test in this file fails against the Packet B R4 base
 * for its named pre-fix reason and passes after the Packet B R5 FIX commit.
 */
import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { DelegationLoopService } from '../../autopilot/delegation-loop.service';
import { ApprovalController } from '../../approvals/approval.controller';
import { ApprovalRequestService } from '../../approvals/approval-request.service';
import { ContentRequestService } from '../../content-ops/content-request.service';
import { DriveIntakeOrchestrator } from '../../commerce/drive-intake-orchestrator.service';
import { IngestionOrchestrator } from '../../ingestion/ingestion-orchestrator.service';
import { KeyActionBoundaryService } from './key-action-boundary.service';

const BIZ_A = 'biz_r5b_1';
const OWNER_USER = 'usr_r5b_owner';
const EDITOR_USER = 'usr_r5b_editor';

function makeOversightAllowingTier1() {
  return {
    evaluate: vi.fn(async (_biz: string, tool: string) => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval: tool !== 'drive_intake_stage_pending_payment',
      requiresAdminApproval: false,
      tier: tool === 'drive_intake_stage_pending_payment' ? 1 : 2,
      reason: 'r5b-test-policy',
    })),
  };
}

describe('IA-012 R5 Packet B — Proactive Loops, Content Gate, Events, and Intake Hardening', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  // ── F1 + D-380 Ruling 1: never silently flip enabled=false on unapproved due loops ──
  it('F1/D-380-R1: unapproved due loops are skipped, advance nextRunAt, and flagged in stats + event WITHOUT flipping enabled=false', async () => {
    const loopUnapproved = {
      id: 'loop_unapproved_1',
      businessId: BIZ_A,
      loopType: 'weekly_hygiene',
      config: { archiveDraftsDays: 30 },
      stats: {},
      intervalMin: 60,
      riskTier: 2,
      enabled: true,
    };

    const loopUpdates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
    const runCreates: Array<Record<string, unknown>> = [];
    const events = { emit: vi.fn() };

    const prisma = {
      client: {
        delegationLoop: {
          findMany: vi.fn(async () => [loopUnapproved]),
          update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
            loopUpdates.push(args);
            return { ...loopUnapproved, ...args.data };
          }),
        },
        delegationLoopRun: {
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            runCreates.push(data);
            return { id: 'run_1', ...data };
          }),
        },
        keyActionProposal: {
          findFirst: vi.fn(async () => null),
        },
        membership: {
          findMany: vi.fn(async () => [{ userId: OWNER_USER }]),
        },
        notification: {
          create: vi.fn(async () => ({ id: 'notif_1' })),
        },
      },
    } as never;

    const boundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );

    const svc = new DelegationLoopService(
      prisma,
      makeOversightAllowingTier1() as never,
      { upsert: vi.fn(async () => undefined) } as never,
      { log: vi.fn(async () => 'log_1') } as never,
      {} as never,
      events as never,
      {} as never,
      null,
      {} as never,
      boundary,
      undefined,
    );

    await (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops();

    expect(runCreates).toHaveLength(0);
    expect(loopUpdates).toHaveLength(1);
    // Stored enabled setting MUST NEVER be silently flipped to false
    expect(loopUpdates[0].data.enabled).toBeUndefined();
    expect(loopUpdates[0].data.nextRunAt).toBeInstanceOf(Date);
    expect((loopUpdates[0].data.stats as Record<string, unknown>)?.approvalStatus).toBe(
      'approval_required',
    );
    expect(events.emit).toHaveBeenCalledWith(
      'autopilot.loop.approval_required',
      expect.objectContaining({
        businessId: BIZ_A,
        loopId: 'loop_unapproved_1',
        loopType: 'weekly_hygiene',
      }),
    );
  });

  // ── F1 + D-380 Ruling 1 & 2: approved loop recurs across ticks until settings change ──
  it('F1/D-380-R1+R2: owner self-approved loop recurs across multiple due ticks until settings change, then skips and flags without disabling', async () => {
    const loopState: Record<string, unknown> = {
      id: 'loop_recur_1',
      businessId: BIZ_A,
      loopType: 'weekly_hygiene',
      config: { archiveDraftsDays: 30 },
      stats: {},
      intervalMin: 60,
      riskTier: 2,
      enabled: true,
    };

    const proposals = new Map<string, Record<string, unknown>>();
    let seq = 0;
    const runCreates: Array<Record<string, unknown>> = [];
    const loopUpdates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
    const events = { emit: vi.fn() };

    const idempotencyKeys = new Set<string>();
    const tx: Record<string, unknown> = {
      $queryRaw: vi.fn(async () => []),
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      business: { findFirst: vi.fn(async () => ({ ownerId: OWNER_USER })) },
      membership: {
        findUnique: vi.fn(async ({ where }: { where: { userId_businessId: { userId: string } } }) =>
          where.userId_businessId.userId === OWNER_USER
            ? { id: 'mem_owner', role: 'OWNER', maxApprovalTier: 4, permissionScopes: null }
            : null,
        ),
        findMany: vi.fn(async () => [{ userId: OWNER_USER }]),
      },
      notification: {
        create: vi.fn(async () => ({ id: 'notif_1' })),
      },
      idempotencyKey: {
        create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
          const k = `${data.businessId}:${data.idempotencyKey}`;
          if (idempotencyKeys.has(k)) {
            const err = new Error('Unique constraint failed') as Error & { code?: string };
            err.code = 'P2002';
            throw err;
          }
          idempotencyKeys.add(k);
          return data;
        }),
      },
      businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      autopilotSettings: { findUnique: vi.fn(async () => ({ autonomyLevel: 4, approvalTimeoutHours: 24 })) },
      delegationLoop: {
        findFirst: vi.fn(async () => loopState),
        findMany: vi.fn(async () => [loopState]),
        update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
          loopUpdates.push(args);
          Object.assign(loopState, args.data);
          return loopState;
        }),
      },
      delegationLoopRun: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `run_${runCreates.length + 1}`, ...data };
          runCreates.push(row);
          return row;
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
        aggregate: vi.fn(async () => ({
          _count: runCreates.length,
          _sum: { actionsCreated: 0, itemsMatched: 0 },
        })),
      },
      keyActionProposal: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const id = `prop_loop_${++seq}`;
          const row = { id, createdAt: new Date(), ...data };
          proposals.set(id, row);
          return row;
        }),
        findMany: vi.fn(async () => [...proposals.values()]),
        findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          for (const p of proposals.values()) {
            if (where.id && p.id !== where.id) continue;
            if (where.businessId && p.businessId !== where.businessId) continue;
            if (where.status && typeof where.status === 'string' && p.status !== where.status) continue;
            if (where.capabilityName && p.capabilityName !== where.capabilityName) continue;
            if (where.actionFingerprint && p.actionFingerprint !== where.actionFingerprint) continue;
            return p;
          }
          return null;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = { ...(proposals.get(where.id) ?? {}), ...data };
          proposals.set(where.id, row);
          return row;
        }),
        updateMany: vi.fn(async ({ where, data }: { where: { id: string | { in?: string[] }; status?: string }; data: Record<string, unknown> }) => {
          if (typeof where.id === 'string') {
            const row = proposals.get(where.id);
            if (row && (!where.status || row.status === where.status)) {
              proposals.set(where.id, { ...row, ...data });
              return { count: 1 };
            }
            return { count: 0 };
          }
          let count = 0;
          for (const [id, row] of proposals.entries()) {
            if (where.id?.in && !where.id.in.includes(id)) continue;
            if (where.status && row.status !== where.status) continue;
            proposals.set(id, { ...row, ...data });
            count++;
          }
          return { count };
        }),
      },
      invoice: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      contact: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      quote: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      automation: { count: vi.fn(async () => 0) },
    };

    const prisma = {
      client: {
        ...tx,
        $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      },
    } as never;

    const boundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );
    const svc = new DelegationLoopService(
      prisma,
      makeOversightAllowingTier1() as never,
      { upsert: vi.fn(async () => undefined) } as never,
      { log: vi.fn(async () => 'log_1'), logToolExecution: vi.fn(async () => 'log_1') } as never,
      {} as never,
      events as never,
      {} as never,
      null,
      {} as never,
      boundary,
      undefined,
    );

    // 1. Solo owner proposes and self-approves loop
    const proposed = await svc.proposeLoopRun(BIZ_A, 'loop_recur_1', OWNER_USER);
    await boundary.recordEvidence(BIZ_A, proposed.actionId, OWNER_USER);

    // 2. Tick 1 executes; standing approval stays APPROVED
    await (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops();
    expect(runCreates).toHaveLength(1);
    expect(proposals.get(proposed.actionId)?.status).toBe('APPROVED');

    // 3. Tick 2 with unchanged settings executes AGAIN
    await (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops();
    expect(runCreates).toHaveLength(2);
    expect(loopState.enabled).toBe(true);

    // 4. Settings change invalidates standing approval -> Tick 3 skips & flags without disabling
    loopState.config = { archiveDraftsDays: 7 };
    await (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops();
    expect(runCreates).toHaveLength(2);
    expect(loopState.enabled).toBe(true);
    expect((loopState.stats as Record<string, unknown>)?.approvalStatus).toBe('approval_required');
  });

  // ── S2-R: generic POST /businesses/:businessId/approvals refuses content_delivery ──
  it('S2-R (Controller): POST /businesses/:businessId/approvals refuses requestType=content_delivery with 403 while admitting other types', async () => {
    const approvalsSvc = {
      assertMayCreateApprovalRequest: vi.fn(async () => ({ canDecide: true })),
      createRequest: vi.fn(async (input: Record<string, unknown>) => ({ id: 'ar_ok', ...input })),
    };
    const controller = new ApprovalController(approvalsSvc as never);
    const req = { user: { id: EDITOR_USER, role: 'USER' } } as never;

    await expect(
      controller.create(
        BIZ_A,
        {
          requestType: 'content_delivery',
          title: 'Forged content approval',
          payload: { contentRequestId: 'cr_1' },
          steps: [{ stepOrder: 0, approverId: EDITOR_USER }],
        } as never,
        req,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(approvalsSvc.createRequest).not.toHaveBeenCalled();

    // Control: expense approval still succeeds
    const ok = await controller.create(
      BIZ_A,
      {
        requestType: 'expense',
        title: 'Office supplies',
        payload: { amount: 50 },
        steps: [{ stepOrder: 0, approverId: OWNER_USER }],
      } as never,
      req,
    );
    expect((ok as { id: string }).id).toBe('ar_ok');
    expect(approvalsSvc.createRequest).toHaveBeenCalledTimes(1);
  });

  // ── S2-R: ContentRequestService binds to exact stored approvalRequestId, checks approver, and requires event.businessId ──
  it('S2-R (Service): ContentRequestService accepts only its own stored approvalRequestId, verifies step approver, and requires non-empty matching event.businessId', async () => {
    const contentRows = new Map<string, Record<string, unknown>>([
      [
        'cr_gate_1',
        {
          id: 'cr_gate_1',
          businessId: BIZ_A,
          requestedBy: OWNER_USER,
          status: 'user_review',
          approvalRequired: true,
          approvalRequestId: null,
          businessGoal: 'Launch campaign',
        },
      ],
    ]);
    const approvalRows = new Map<string, Record<string, unknown>>();

    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({ id: BIZ_A, metaData: {} })),
        },
        membership: {
          findMany: vi.fn(async ({ where }: { where: { businessId: string; role?: string } }) =>
            where.businessId === BIZ_A && where.role === 'OWNER'
              ? [{ userId: OWNER_USER, role: 'OWNER' }]
              : [],
          ),
        },
        contentRequest: {
          findUnique: vi.fn(async ({ where }: { where: { id: string } }) => contentRows.get(where.id) ?? null),
          findFirst: vi.fn(async ({ where }: { where: { id: string; businessId?: string } }) => {
            const r = contentRows.get(where.id);
            if (!r) return null;
            if (where.businessId && r.businessId !== where.businessId) return null;
            return r;
          }),
          update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const next = { ...(contentRows.get(where.id) ?? {}), ...data };
            contentRows.set(where.id, next);
            return next;
          }),
          updateMany: vi.fn(async ({ where, data }: { where: { id: string; businessId?: string; status?: string }; data: Record<string, unknown> }) => {
            const r = contentRows.get(where.id);
            if (!r) return { count: 0 };
            if (where.businessId && r.businessId !== where.businessId) return { count: 0 };
            if (where.status && r.status !== where.status) return { count: 0 };
            contentRows.set(where.id, { ...r, ...data });
            return { count: 1 };
          }),
        },
        approvalRequest: {
          findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
            for (const ar of approvalRows.values()) {
              if (where.id && ar.id !== where.id) continue;
              if (where.businessId && ar.businessId !== where.businessId) continue;
              if (where.requestType && ar.requestType !== where.requestType) continue;
              if (where.status && ar.status !== where.status) continue;
              return ar;
            }
            return null;
          }),
        },
        $queryRaw: vi.fn(async () => [{ id: 'cr_gate_1' }]),
        $transaction: vi.fn(),
      },
    } as never;
    const r5bClient3 = (prisma as unknown as { client: Record<string, unknown> }).client;
    (r5bClient3.$transaction as ReturnType<typeof vi.fn>).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(r5bClient3),
    );

    const approvals = {
      createRequest: vi.fn(async () => {
        const ar = {
          id: 'ar_legit_1',
          businessId: BIZ_A,
          requestType: 'content_delivery',
          status: 'pending',
          payload: { contentRequestId: 'cr_gate_1' },
          steps: [{ stepOrder: 0, approverId: OWNER_USER, status: 'pending', delegatedTo: null }],
        };
        approvalRows.set(ar.id, ar);
        return ar;
      }),
    };

    const svc = new ContentRequestService(prisma, { emit: vi.fn() } as never, approvals as never, undefined);

    // Non-designated editor clicks Approve -> creates ar_legit_1 and stores approvalRequestId on ContentRequest
    const pending = await svc.transitionStatus('cr_gate_1', 'approved', EDITOR_USER);
    expect(pending.status).toBe('user_review');
    expect(contentRows.get('cr_gate_1')?.approvalRequestId).toBe('ar_legit_1');

    // 1. Forged/unrelated ApprovalRequest naming cr_gate_1 MUST be rejected
    approvalRows.set('ar_forged_999', {
      id: 'ar_forged_999',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_gate_1' },
      steps: [{ stepOrder: 0, approverId: EDITOR_USER, status: 'approved', delegatedTo: null }],
    });
    await svc.onApprovalStepApproved({
      id: 'ar_forged_999',
      approvalRequestId: 'ar_forged_999',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_gate_1' },
    });
    expect(contentRows.get('cr_gate_1')?.status).toBe('user_review');

    // 2. Event missing businessId MUST be ignored even for ar_legit_1
    approvalRows.set('ar_legit_1', {
      id: 'ar_legit_1',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_gate_1' },
      steps: [{ stepOrder: 0, approverId: OWNER_USER, status: 'approved', delegatedTo: null }],
    });
    await svc.onApprovalStepApproved({
      id: 'ar_legit_1',
      approvalRequestId: 'ar_legit_1',
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_gate_1' },
    });
    expect(contentRows.get('cr_gate_1')?.status).toBe('user_review');

    // 3. Legitimate ar_legit_1 approved by designated approver WITH matching businessId commits 'approved'
    await svc.onApprovalStepApproved({
      id: 'ar_legit_1',
      approvalRequestId: 'ar_legit_1',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_gate_1' },
    });
    expect(contentRows.get('cr_gate_1')?.status).toBe('approved');
  });

  // ── F2 + D-380 Ruling 3: designated approver approves in 1 step; non-designated repeated clicks dedupe ──
  it('F2/D-380-R3: designated approver commits approved in one step; repeated non-designated clicks reuse pending ApprovalRequest without duplicates', async () => {
    const contentRows = new Map<string, Record<string, unknown>>([
      [
        'cr_direct',
        {
          id: 'cr_direct',
          businessId: BIZ_A,
          requestedBy: OWNER_USER,
          status: 'user_review',
          approvalRequired: true,
          approvalRequestId: null,
          businessGoal: 'Direct owner approve',
        },
      ],
      [
        'cr_wait',
        {
          id: 'cr_wait',
          businessId: BIZ_A,
          requestedBy: OWNER_USER,
          status: 'user_review',
          approvalRequired: true,
          approvalRequestId: null,
          businessGoal: 'Needs owner approve',
        },
      ],
    ]);
    const approvalRows = new Map<string, Record<string, unknown>>();
    let arSeq = 0;

    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({ id: BIZ_A, metaData: {} })),
        },
        membership: {
          findMany: vi.fn(async ({ where }: { where: { businessId: string; role?: string } }) =>
            where.businessId === BIZ_A && where.role === 'OWNER'
              ? [{ userId: OWNER_USER, role: 'OWNER' }]
              : [],
          ),
        },
        contentRequest: {
          findUnique: vi.fn(async ({ where }: { where: { id: string } }) => contentRows.get(where.id) ?? null),
          findFirst: vi.fn(async ({ where }: { where: { id: string; businessId?: string } }) => {
            const r = contentRows.get(where.id);
            if (!r) return null;
            if (where.businessId && r.businessId !== where.businessId) return null;
            return r;
          }),
          update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const next = { ...(contentRows.get(where.id) ?? {}), ...data };
            contentRows.set(where.id, next);
            return next;
          }),
          updateMany: vi.fn(async ({ where, data }: { where: { id: string; businessId?: string; status?: string }; data: Record<string, unknown> }) => {
            const r = contentRows.get(where.id);
            if (!r) return { count: 0 };
            if (where.businessId && r.businessId !== where.businessId) return { count: 0 };
            if (where.status && r.status !== where.status) return { count: 0 };
            contentRows.set(where.id, { ...r, ...data });
            return { count: 1 };
          }),
        },
        approvalRequest: {
          findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
            for (const ar of approvalRows.values()) {
              if (where.id && ar.id !== where.id) continue;
              if (where.businessId && ar.businessId !== where.businessId) continue;
              if (where.requestType && ar.requestType !== where.requestType) continue;
              if (where.status && ar.status !== where.status) continue;
              return ar;
            }
            return null;
          }),
        },
        $queryRaw: vi.fn(async () => [{ id: 'cr_wait' }]),
        $transaction: vi.fn(),
      },
    } as never;
    const r5bClient4 = (prisma as unknown as { client: Record<string, unknown> }).client;
    (r5bClient4.$transaction as ReturnType<typeof vi.fn>).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(r5bClient4),
    );

    const approvals = {
      createRequest: vi.fn(async (input: Record<string, unknown>) => {
        const id = `ar_${++arSeq}`;
        const ar = {
          id,
          businessId: input.businessId,
          requestType: input.requestType,
          status: 'pending',
          payload: input.payload,
          steps: [{ stepOrder: 0, approverId: OWNER_USER, status: 'pending', delegatedTo: null }],
        };
        approvalRows.set(id, ar);
        return ar;
      }),
      decideStep: vi.fn(async ({ approvalRequestId }: { approvalRequestId: string }) => {
        const ar = approvalRows.get(approvalRequestId);
        if (ar) {
          ar.status = 'approved';
          (ar.steps as Array<Record<string, unknown>>)[0].status = 'approved';
        }
        return ar;
      }),
    };

    const svc = new ContentRequestService(prisma, { emit: vi.fn() } as never, approvals as never, undefined);

    // 1. Designated approver (OWNER_USER === requestedBy) approves in ONE step
    const directRes = await svc.transitionStatus('cr_direct', 'approved', OWNER_USER, 'Ship it');
    expect(directRes.status).toBe('approved');
    expect(contentRows.get('cr_direct')?.status).toBe('approved');
    expect(contentRows.get('cr_direct')?.approvedBy).toBe(OWNER_USER);

    // 2. Non-designated editor clicks Approve twice -> only ONE pending ApprovalRequest created
    const createCountBefore = approvals.createRequest.mock.calls.length;
    const click1 = (await svc.transitionStatus('cr_wait', 'approved', EDITOR_USER)) as Record<string, unknown>;
    expect(click1.status).toBe('user_review');
    expect(click1.pendingApprovalRequestId).toBeTruthy();
    expect(approvals.createRequest).toHaveBeenCalledTimes(createCountBefore + 1);

    const click2 = (await svc.transitionStatus('cr_wait', 'approved', EDITOR_USER)) as Record<string, unknown>;
    expect(click2.status).toBe('user_review');
    expect(click2.pendingApprovalRequestId).toBe(click1.pendingApprovalRequestId);
    expect(approvals.createRequest).toHaveBeenCalledTimes(createCountBefore + 1);
  });

  // ── N2: approval.* events omit full request.payload and emit only contentRequestId when present ──
  it('N2: ApprovalRequestService emits minimal approval.* events without leaking full request.payload', async () => {
    const emitter = { emit: vi.fn() };
    const prisma = {
      client: {
        approvalRequest: {
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'ar_n2_1',
            ...data,
            steps: [],
          })),
        },
      },
    } as never;

    const svc = new ApprovalRequestService(prisma, emitter as never);
    await svc.createRequest({
      businessId: BIZ_A,
      requestType: 'content_delivery',
      requesterId: EDITOR_USER,
      title: 'Approve delivery',
      payload: {
        contentRequestId: 'cr_n2_1',
        secretMarginNote: 'CONFIDENTIAL_MARGIN_99%',
        bankRouting: 'SECRET_ROUTING_7744',
      },
      steps: [{ stepOrder: 0, approverId: OWNER_USER }],
    });

    expect(emitter.emit).toHaveBeenCalledWith('approval.created', expect.any(Object));
    const eventPayload = emitter.emit.mock.calls[0][1] as Record<string, unknown>;
    expect(eventPayload.contentRequestId).toBe('cr_n2_1');
    expect(eventPayload.payload).toBeUndefined();
    const serialized = JSON.stringify(eventPayload);
    expect(serialized).not.toContain('CONFIDENTIAL_MARGIN_99%');
    expect(serialized).not.toContain('SECRET_ROUTING_7744');
  });

  // ── N3: payments-actor.integration.test.ts uses real AiOversightService (not constant tier-1 allow) ──
  it('N3: payments-actor.integration.test.ts does not stub AiOversightService with a constant tier-1 allow verdict', () => {
    const testPath = path.resolve(
      __dirname,
      '../../../../test/payments-actor.integration.test.ts',
    );
    const src = fs.readFileSync(testPath, 'utf8');
    expect(src).not.toContain('test-tier1-allowed');
    expect(src).not.toMatch(/provide:\s*AiOversightService,\s*useValue:\s*\{[\s\S]*?allowed:\s*true[\s\S]*?tier:\s*1/);
  });

  // ── F4: IngestionOrchestrator keeps record_payment messages in review; DriveIntakeOrchestrator stages pending payment ──
  it('F4: DriveIntakeOrchestrator stages record_payment pending payments on system runs, while IngestionOrchestrator keeps record_payment message items in review', async () => {
    const boundaryPrisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      },
    } as never;
    const realBoundary = new KeyActionBoundaryService(
      boundaryPrisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );

    // 1. DriveIntakeOrchestrator stages record_payment pending payment at tier 1
    const recordPendingPayment = vi.fn(async () => ({ id: 'pay_stage_1' }));
    const driveOrch = new DriveIntakeOrchestrator(
      {
        client: {
          driveIntakeFile: {
            findFirst: vi.fn(async () => ({
              id: 'dif_f4',
              businessId: BIZ_A,
              status: 'reviewing',
              name: 'receipt.pdf',
              proposedActions: {
                intakeFileId: 'dif_f4',
                documentType: 'receipt',
                summary: 'Stage pending payment',
                actions: [{ type: 'record_payment', payload: { invoiceId: 'inv_1', amount: 100, method: 'cash' } }],
              },
            })),
            updateMany: vi.fn(async () => ({ count: 1 })),
            update: vi.fn(async () => ({})),
          },
          aiApprovalItem: { findFirst: vi.fn(async () => null) },
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      { resolveApproval: vi.fn() } as never,
      {} as never,
      {} as never,
      { assertMemberMayApply: vi.fn(async () => undefined) } as never,
      {} as never,
      { recordPendingPayment } as never,
      realBoundary,
    );
    const driveRes = await driveOrch.executePlan(BIZ_A, 'dif_f4', 'system');
    expect(driveRes.success).toBe(true);
    expect(recordPendingPayment).toHaveBeenCalledTimes(1);

    // 2. IngestionOrchestrator message item with record_payment MUST NOT auto-approve at tier 1
    const execMessageAction = vi.fn(async () => ({ type: 'record_payment', success: false }));
    const ingUpdate = vi.fn(async () => ({}));
    const ingItem = {
      id: 'ing_msg_f4',
      businessId: BIZ_A,
      sourceType: 'email',
      status: 'reviewing',
      proposedActions: [{ type: 'record_payment', label: 'Record payment', confidence: 0.99 }],
      extractedData: { _keyInboxThreadId: 'th_1', _keyInboxMessageId: 'm_1' },
    };
    const ingOrch = new IngestionOrchestrator(
      {
        client: {
          ingestionItem: {
            findUnique: vi.fn(async () => ingItem),
            update: ingUpdate,
          },
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { execute: execMessageAction } as never,
      realBoundary,
    );

    await expect(ingOrch.execute('ing_msg_f4', 'system')).rejects.toMatchObject({
      name: 'ActionNotClearedError',
      code: 'APPROVAL_REQUIRED',
    });
    expect(execMessageAction).not.toHaveBeenCalled();
    expect(ingUpdate).not.toHaveBeenCalled();
  });
});
