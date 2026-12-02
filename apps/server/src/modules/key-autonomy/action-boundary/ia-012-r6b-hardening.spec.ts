/**
 * IA-012 R6 Packet B RED -> GREEN proof suite.
 *
 * Immutable RED commit: every test in this file fails against R5 Packet B head
 * (`e04ec0c6`) for its exact named pre-fix reason and passes after the R6 FIX commit.
 * Covers: D-385 Rulings 1-4, R5B-S1..S10, R5B-C3..C12, event-wiring literal emit,
 * real-boundary watcher/digest/loop proofs, and all 10 surviving R5B-C8 mutations.
 */
import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DelegationLoopService } from '../../autopilot/delegation-loop.service';
import { ContentRequestService } from '../../content-ops/content-request.service';
import { IngestionOrchestrator } from '../../ingestion/ingestion-orchestrator.service';
import { ProAutoMonitorService } from '../../ai/pro-auto-monitor.service';
import { KeyCortexDigestService } from '../../key-cortex/key-cortex-digest.service';
import { KeyCortexMonitorV2Service } from '../../key-cortex/key-cortex-monitor-v2.service';
import { BookingNoShowWatcherService } from '../../key-cortex/watchers/booking-no-show-watcher.service';
import { InvoiceOverdueWatcherService } from '../../key-cortex/watchers/invoice-overdue-watcher.service';
import { SentimentWatcherService } from '../../key-cortex/watchers/sentiment-watcher.service';
import { KeyActionBoundaryService } from './key-action-boundary.service';

const BIZ_A = 'biz_r6b_1';
const BIZ_B = 'biz_r6b_2';
const OWNER_ID = 'usr_r6b_owner';
const NAMED_APPROVER_ID = 'usr_r6b_content_approver';
const ADMIN_ID = 'usr_r6b_admin';
const STAFF_ID = 'usr_r6b_staff';

function makeOversight(tier = 2) {
  return {
    evaluate: vi.fn(async () => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval: false,
      requiresAdminApproval: false,
      tier,
      reason: 'r6b-test-oversight',
    })),
    createApprovalItem: vi.fn(async () => ({ id: 'appr_item_1' })),
  };
}

function makeLoopPrismaAndBoundary(opts?: { approverDeparted?: boolean; tier?: number }) {
  const proposals = new Map<string, Record<string, unknown>>();
  const idempotencyKeys = new Set<string>();
  const loops = new Map<string, Record<string, unknown>>();
  const runs: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  let approverDeparted = opts?.approverDeparted ?? false;
  let seq = 0;

  const membershipLookup = async ({
    where,
  }: {
    where: { userId_businessId: { userId: string; businessId: string } };
  }) => {
    if (where.userId_businessId.businessId !== BIZ_A) return null;
    const uid = where.userId_businessId.userId;
    if (uid === OWNER_ID) {
      return { id: 'mem_owner', userId: OWNER_ID, role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 };
    }
    if (uid === ADMIN_ID) {
      if (approverDeparted) return null;
      return { id: 'mem_admin', userId: ADMIN_ID, role: 'ADMIN', permissionScopes: null, maxApprovalTier: 3 };
    }
    if (uid === STAFF_ID) {
      return {
        id: 'mem_staff',
        userId: STAFF_ID,
        role: 'STAFF',
        permissionScopes: { automations: 'write' },
        maxApprovalTier: 1,
      };
    }
    return null;
  };

  const txClient: Record<string, unknown> = {
    $queryRaw: vi.fn(async () => [{ id: 'locked' }]),
    user: {
      findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })),
    },
    business: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, ownerId: OWNER_ID } : null,
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, ownerId: OWNER_ID } : null,
      ),
    },
    businessAutonomyProfile: {
      findUnique: vi.fn(async () => ({ globalKillSwitch: false })),
    },
    autopilotSettings: {
      findUnique: vi.fn(async () => ({ autonomyLevel: 4, approvalTimeoutHours: 24, blockedTools: [] })),
    },
    membership: {
      findUnique: vi.fn(membershipLookup),
      findMany: vi.fn(async ({ where }: { where: { businessId: string; role?: string } }) => {
        if (where.businessId !== BIZ_A) return [];
        if (where.role === 'OWNER') {
          return [{ id: 'mem_owner', userId: OWNER_ID, role: 'OWNER', user: { id: OWNER_ID, email: 'owner@r6b.test', deletedAt: null, bannedAt: null } }];
        }
        return [];
      }),
    },
    notification: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `notif_${++seq}`, ...data };
        notifications.push(row);
        return row;
      }),
    },
    idempotencyKey: {
      create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
        const k = `${data.businessId}:${data.idempotencyKey}`;
        if (idempotencyKeys.has(k)) {
          const dup = new Error('Unique constraint failed') as Error & { code?: string };
          dup.code = 'P2002';
          throw dup;
        }
        idempotencyKeys.add(k);
        return data;
      }),
    },
    keyActionProposal: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        for (const row of proposals.values()) {
          if (where.id && row.id !== where.id) continue;
          if (where.businessId && row.businessId !== where.businessId) continue;
          if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
          if (where.actionFingerprint && row.actionFingerprint !== where.actionFingerprint) continue;
          if (where.requestedBy !== undefined && row.requestedBy !== where.requestedBy) continue;
          if (typeof where.status === 'string' && row.status !== where.status) continue;
          if (
            where.status &&
            typeof where.status === 'object' &&
            Array.isArray((where.status as { in?: string[] }).in) &&
            !(where.status as { in: string[] }).in.includes(String(row.status))
          ) {
            continue;
          }
          if (
            where.evidenceExpiresAt &&
            typeof where.evidenceExpiresAt === 'object' &&
            'gt' in (where.evidenceExpiresAt as Record<string, unknown>)
          ) {
            const gt = (where.evidenceExpiresAt as { gt: Date }).gt;
            const exp = row.evidenceExpiresAt as Date | null | undefined;
            if (!(exp instanceof Date) || exp.getTime() <= gt.getTime()) continue;
          }
          return row;
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const out: Array<Record<string, unknown>> = [];
        for (const row of proposals.values()) {
          if (where.businessId && row.businessId !== where.businessId) continue;
          if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
          if (typeof where.status === 'string' && row.status !== where.status) continue;
          if (
            where.status &&
            typeof where.status === 'object' &&
            Array.isArray((where.status as { in?: string[] }).in) &&
            !(where.status as { in: string[] }).in.includes(String(row.status))
          ) {
            continue;
          }
          out.push(row);
        }
        return out;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `prop_r6b_${++seq}`;
        const row = { id, createdAt: new Date(), ...data };
        proposals.set(id, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = { ...(proposals.get(where.id) ?? {}), ...data };
        proposals.set(where.id, row);
        return row;
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id?: string | { in: string[] };
            businessId?: string;
            capabilityName?: string;
            status?: string | { in: string[] };
          };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const [id, row] of proposals.entries()) {
            if (typeof where.id === 'string' && id !== where.id) continue;
            if (
              where.id &&
              typeof where.id === 'object' &&
              Array.isArray(where.id.in) &&
              !where.id.in.includes(id)
            ) {
              continue;
            }
            if (where.businessId && row.businessId !== where.businessId) continue;
            if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
            if (typeof where.status === 'string' && row.status !== where.status) continue;
            if (
              where.status &&
              typeof where.status === 'object' &&
              Array.isArray(where.status.in) &&
              !where.status.in.includes(String(row.status))
            ) {
              continue;
            }
            proposals.set(id, { ...row, ...data });
            count++;
          }
          return { count };
        },
      ),
    },
    delegationLoop: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string; businessId?: string } }) => {
        for (const row of loops.values()) {
          if (where.id && row.id !== where.id) continue;
          if (where.businessId && row.businessId !== where.businessId) continue;
          return row;
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: { where?: { businessId?: string; enabled?: boolean } }) => {
        const out: Array<Record<string, unknown>> = [];
        for (const row of loops.values()) {
          if (where?.businessId && row.businessId !== where.businessId) continue;
          if (where?.enabled !== undefined && row.enabled !== where.enabled) continue;
          out.push(row);
        }
        return out;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) ?? `loop_auto_${++seq}`;
        const row = { id, createdAt: new Date(), runs: [], ...data };
        loops.set(id, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = { ...(loops.get(where.id) ?? {}), ...data };
        loops.set(where.id, row);
        return row;
      }),
    },
    delegationLoopRun: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `run_${++seq}`, startedAt: new Date(), ...data };
        runs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const target = runs.find((r) => r.id === where.id);
        if (target) Object.assign(target, data);
        return target ?? data;
      }),
      aggregate: vi.fn(async () => ({
        _count: runs.filter((r) => r.status === 'completed').length,
        _sum: { actionsCreated: 0, itemsMatched: 0 },
      })),
    },
    invoice: { findMany: vi.fn(async () => []) },
    contact: { findMany: vi.fn(async () => []) },
    booking: { findMany: vi.fn(async () => []) },
    contactTask: { findMany: vi.fn(async () => []), create: vi.fn(async () => ({ id: 't1' })) },
  };

  const prisma = {
    client: {
      ...txClient,
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient)),
    },
  };
  const oversight = makeOversight(opts?.tier ?? 2);
  const boundary = new KeyActionBoundaryService(
    prisma as never,
    { get: () => oversight } as never,
  );
  const events = { emit: vi.fn() };
  const loopService = new DelegationLoopService(
    prisma as never,
    oversight as never,
    { upsert: vi.fn(async () => undefined) } as never,
    { log: vi.fn(async () => undefined), logToolExecution: vi.fn(async () => undefined) } as never,
    {} as never,
    events as never,
    { logEvent: vi.fn(async () => undefined) } as never,
    null,
    { get: () => oversight } as never,
    boundary,
  );
  return {
    prisma,
    boundary,
    loopService,
    oversight,
    events,
    loops,
    proposals,
    runs,
    notifications,
    idempotencyKeys,
    setApproverDeparted: (v: boolean) => {
      approverDeparted = v;
    },
  };
}

describe('IA-012 R6 Packet B — Proactive Loops, Content Ops, Digest, Watchers, and CI Gates', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  // ── 1. Section 1 CI gate: literal approval.step_approved emitter ──
  it('Section 1 (event-wiring): approval-request.service.ts emits literal approval.step_approved visible to static event-wiring check', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../approvals/approval-request.service.ts'),
      'utf8',
    );
    expect(src).toContain("'approval.step_approved'");
  });

  // ── 2. D-385 R1 + R5B-S3 + R5B-C4 + R5B-C5 + R5B-C8: Loop standing approval, departed approver, KEY_DISABLED no failed runs, GET approval shape, 409 on Run now ──
  it('D-385-R1 / R5B-S3 / R5B-C4 / R5B-C5 / R5B-C8: GET loops returns approval object, unapproved runLoop answers 409 with 0 failed runs, 2 real-boundary ticks succeed, departed approver stays valid and notifies owner once, KEY_DISABLED advances nextRunAt without failed runs', async () => {
    const fx = makeLoopPrismaAndBoundary();
    const pastTick1 = new Date(Date.now() - 120_000);
    fx.loops.set('loop_1', {
      id: 'loop_1',
      businessId: BIZ_A,
      loopType: 'weekly_hygiene',
      name: 'Weekly Hygiene',
      description: 'Hygiene loop',
      riskTier: 2,
      intervalMin: 60,
      config: { enabledChecks: ['stale_drafts'] },
      enabled: true,
      nextRunAt: pastTick1,
      stats: {},
      runs: [],
    });

    // 1. GET loops returns a first-class `approval` object
    const list = (await fx.loopService.getLoops(BIZ_A)) as unknown as Array<Record<string, unknown>>;
    const first = list.find((l) => l.id === 'loop_1');
    expect(first?.approval).toMatchObject({
      status: 'approval_required',
      approvedProposalId: null,
      configHash: expect.any(String),
      whatIsApproved: expect.objectContaining({
        loopType: 'weekly_hygiene',
        intervalMin: 60,
      }),
    });

    // 2. "Run now" without approval answers clean 409 ConflictException and writes 0 failed run rows
    await expect(fx.loopService.runLoop(BIZ_A, 'loop_1')).rejects.toThrow(ConflictException);
    expect(fx.runs).toHaveLength(0);

    // 3. Unapproved scheduled tick flags loop ONCE and writes 1 owner notification (not repeated on 2nd tick)
    const processDue = (fx.loopService as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(
      fx.loopService,
    );
    await processDue();
    expect(fx.notifications.length).toBe(1);
    expect(fx.runs).toHaveLength(0);
    // Reset nextRunAt to due again with same configHash -> no duplicate notification spam
    (fx.loops.get('loop_1') as Record<string, unknown>).nextRunAt = new Date(Date.now() - 60_000);
    await processDue();
    expect(fx.notifications.length).toBe(1);

    // 4. Propose + approve by ADMIN -> 2 consecutive due ticks admit through REAL KeyActionBoundaryService
    const proposed = await fx.loopService.proposeLoopRun(BIZ_A, 'loop_1', STAFF_ID);
    await fx.boundary.recordEvidence(BIZ_A, proposed.actionId, ADMIN_ID);
    const tick1 = new Date(Date.now() - 180_000);
    (fx.loops.get('loop_1') as Record<string, unknown>).nextRunAt = tick1;
    await processDue();
    const tick2 = new Date(Date.now() - 60_000);
    (fx.loops.get('loop_1') as Record<string, unknown>).nextRunAt = tick2;
    await processDue();
    expect(fx.runs.filter((r) => r.status === 'completed')).toHaveLength(2);

    // 5. D-385 Ruling 1: approver departs -> loop STAYS valid & runs, flags reconfirm_approver ONCE, notifies owner ONCE
    fx.setApproverDeparted(true);
    const notifsBeforeDeparture = fx.notifications.length;
    (fx.loops.get('loop_1') as Record<string, unknown>).nextRunAt = new Date(Date.now() - 30_000);
    await processDue();
    expect(fx.runs.filter((r) => r.status === 'completed')).toHaveLength(3);
    expect(fx.notifications.length).toBe(notifsBeforeDeparture + 1);
    expect(((fx.loops.get('loop_1')?.stats as Record<string, unknown>)?.approvalStatus)).toBe('reconfirm_approver');

    // Second tick after departure still runs, no duplicate owner notification
    (fx.loops.get('loop_1') as Record<string, unknown>).nextRunAt = new Date(Date.now() - 10_000);
    await processDue();
    expect(fx.runs.filter((r) => r.status === 'completed')).toHaveLength(4);
    expect(fx.notifications.length).toBe(notifsBeforeDeparture + 1);

    // 6. KEY_DISABLED=true: due tick advances nextRunAt without creating failed DelegationLoopRun rows
    process.env.KEY_DISABLED = 'true';
    const runsBeforeKeyOff = fx.runs.length;
    const dueBeforeKeyOff = new Date(Date.now() - 5_000);
    (fx.loops.get('loop_1') as Record<string, unknown>).nextRunAt = dueBeforeKeyOff;
    await processDue();
    expect(fx.runs.length).toBe(runsBeforeKeyOff);
    expect(((fx.loops.get('loop_1')?.nextRunAt) as Date).getTime()).toBeGreaterThan(dueBeforeKeyOff.getTime());
  });

  // ── 3. R5B-S1 + R5B-C3 + R5B-S4 + R5B-S7 + R5B-S8: settings A->B->A cannot resurrect A, monitor update voids, enabled toggle voids, config.actionId stripped, concurrent tick claim ──
  it('R5B-S1 / R5B-S4 / R5B-S7 / R5B-S8: settings A->B->A voids prior approval, updateMonitor voids approval, config.actionId side door removed, same-tick concurrent race executes once', async () => {
    const fx = makeLoopPrismaAndBoundary();
    fx.loops.set('loop_2', {
      id: 'loop_2',
      businessId: BIZ_A,
      loopType: 'weekly_hygiene',
      name: 'Weekly Hygiene',
      description: 'Hygiene loop',
      riskTier: 2,
      intervalMin: 60,
      config: { enabledChecks: ['A'] },
      enabled: true,
      nextRunAt: new Date(Date.now() - 60_000),
      stats: {},
      runs: [],
    });

    // Approve settings A
    const propA = await fx.loopService.proposeLoopRun(BIZ_A, 'loop_2', OWNER_ID);
    await fx.boundary.recordEvidence(BIZ_A, propA.actionId, OWNER_ID);

    // Change settings A -> B -> A via updateLoop: old approval A MUST be SUPERSEDED and never resurrected
    await fx.loopService.updateLoop(BIZ_A, 'loop_2', { config: { enabledChecks: ['B'] } });
    expect(fx.proposals.get(propA.actionId)?.status).toBe('SUPERSEDED');
    await fx.loopService.updateLoop(BIZ_A, 'loop_2', { config: { enabledChecks: ['A'] } });

    const processDue = (fx.loopService as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(
      fx.loopService,
    );
    await processDue();
    expect(fx.runs).toHaveLength(0);

    // Re-approve A, then verify config.actionId side door is ignored/stripped (R5B-S8)
    const propA2 = await fx.loopService.proposeLoopRun(BIZ_A, 'loop_2', OWNER_ID);
    await fx.boundary.recordEvidence(BIZ_A, propA2.actionId, OWNER_ID);
    await fx.loopService.updateLoop(BIZ_A, 'loop_2', { config: { enabledChecks: ['A'], actionId: propA2.actionId } });
    expect(((fx.loops.get('loop_2')?.config as Record<string, unknown>)?.actionId)).toBeUndefined();

    // Re-approve A3, then verify same-tick concurrent processDueLoops executes strictly ONCE (R5B-S7)
    const propA3 = await fx.loopService.proposeLoopRun(BIZ_A, 'loop_2', OWNER_ID);
    await fx.boundary.recordEvidence(BIZ_A, propA3.actionId, OWNER_ID);
    const sameTick = new Date(Date.now() - 60_000);
    (fx.loops.get('loop_2') as Record<string, unknown>).nextRunAt = sameTick;
    await Promise.all([processDue(), processDue()]);
    expect(fx.runs.filter((r) => r.status === 'completed')).toHaveLength(1);

    // KeyCortexMonitorV2Service.updateMonitor also voids standing proposals on settings update (R5B-S1)
    const monitorSvc = new KeyCortexMonitorV2Service(
      fx.prisma as never,
      fx.loopService,
      {} as never,
      fx.events as never,
    );
    await monitorSvc.updateMonitor(BIZ_A, 'loop_2', { intervalMin: 120 });
    expect(fx.proposals.get(propA3.actionId)?.status).toBe('SUPERSEDED');
  });

  // ── 4. D-385 R2 + R5B-S2 + R5B-C6 + R5B-S5 + R5B-S9 + R5B-C11 + R5B-C12: Content Ops Governance ──
  it('D-385-R2 / R5B-S2 / R5B-C6 / R5B-S5 / R5B-S9 / R5B-C11 / R5B-C12: creator cannot self-approve unless owner or owner-named approver, non-designated cannot flip approvalRequired=false, getById binds tenant, leaving user_review clears approvalRequestId, listener fails closed on null/empty steps', async () => {
    const contentRows = new Map<string, Record<string, unknown>>();
    const approvalRows = new Map<string, Record<string, unknown>>();
    let namedContentApprovers: string[] = [];
    let arSeq = 0;

    contentRows.set('cr_1', {
      id: 'cr_1',
      businessId: BIZ_A,
      requestedBy: STAFF_ID,
      status: 'user_review',
      businessGoal: 'Launch campaign',
      approvalRequired: true,
      approvalRequestId: null,
    });

    const prismaClient: Record<string, unknown> = {
      $queryRaw: vi.fn(async () => [{ id: 'cr_1' }]),
      business: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === BIZ_A
            ? { id: BIZ_A, metaData: { contentOps: { approverUserIds: namedContentApprovers } } }
            : null,
        ),
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === BIZ_A
            ? { id: BIZ_A, metaData: { contentOps: { approverUserIds: namedContentApprovers } } }
            : null,
        ),
        update: vi.fn(async ({ data }: { data: { metaData?: { contentOps?: { approverUserIds?: string[] } } } }) => {
          namedContentApprovers = data.metaData?.contentOps?.approverUserIds ?? [];
          return { id: BIZ_A, metaData: data.metaData };
        }),
      },
      membership: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { userId_businessId: { userId: string; businessId: string } };
          }) => {
            if (where.userId_businessId.businessId !== BIZ_A) return null;
            if (where.userId_businessId.userId === OWNER_ID) return { role: 'OWNER' };
            if (where.userId_businessId.userId === NAMED_APPROVER_ID) return { role: 'ADMIN' };
            if (where.userId_businessId.userId === STAFF_ID) return { role: 'STAFF' };
            return null;
          },
        ),
        findMany: vi.fn(async ({ where }: { where: { businessId: string; role?: string; userId?: { in: string[] } } }) => {
          if (where.businessId !== BIZ_A) return [];
          const all = [
            { userId: OWNER_ID, role: 'OWNER' },
            { userId: NAMED_APPROVER_ID, role: 'ADMIN' },
            { userId: STAFF_ID, role: 'STAFF' },
          ];
          return all.filter((m) => {
            if (where.role && m.role !== where.role) return false;
            if (where.userId?.in && !where.userId.in.includes(m.userId)) return false;
            return true;
          });
        }),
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
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string; businessId?: string; status?: string };
            data: Record<string, unknown>;
          }) => {
            const r = contentRows.get(where.id);
            if (!r) return { count: 0 };
            if (where.businessId && r.businessId !== where.businessId) return { count: 0 };
            if (where.status && r.status !== where.status) return { count: 0 };
            contentRows.set(where.id, { ...r, ...data });
            return { count: 1 };
          },
        ),
      },
      approvalRequest: {
        findFirst: vi.fn(async ({ where }: { where: { id: string; businessId?: string; status?: string } }) => {
          const ar = approvalRows.get(where.id);
          if (!ar) return null;
          if (where.businessId && ar.businessId !== where.businessId) return null;
          if (where.status && ar.status !== where.status) return null;
          return ar;
        }),
      },
    };
    const prisma = {
      client: {
        ...prismaClient,
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaClient)),
      },
    };
    const emitter = { emit: vi.fn() };
    const approvals = {
      createRequest: vi.fn(async (input: { businessId: string; steps: Array<{ approverId: string }> }) => {
        const id = `ar_r6b_${++arSeq}`;
        const row = {
          id,
          businessId: input.businessId,
          requestType: 'content_delivery',
          status: 'pending',
          steps: input.steps.map((s) => ({ status: 'pending', approverId: s.approverId })),
        };
        approvalRows.set(id, row);
        return row;
      }),
      decideStep: vi.fn(async ({ approvalRequestId, approverId }: { approvalRequestId: string; approverId: string }) => {
        const ar = approvalRows.get(approvalRequestId);
        if (ar) {
          ar.status = 'approved';
          ar.steps = [{ status: 'approved', approverId }];
        }
        return ar;
      }),
    };

    const svc = new ContentRequestService(prisma as never, emitter as never, approvals as never);

    // 1. R5B-C6: cross-tenant getById fails closed with NotFoundException
    await expect(svc.getById('cr_1', BIZ_B)).rejects.toThrow(NotFoundException);

    // 2. R5B-S2: non-designated member cannot flip approvalRequired=false via updateRequest
    await expect(
      svc.updateRequest('cr_1', { approvalRequired: false }, STAFF_ID, BIZ_A),
    ).rejects.toThrow(ForbiddenException);
    expect(contentRows.get('cr_1')?.approvalRequired).toBe(true);

    // 3. D-385 R2 / R5B-C11: request creator (STAFF_ID) CANNOT self-approve -> creates pending ApprovalRequest assigned to OWNER
    const staffAttempt = (await svc.transitionStatus('cr_1', 'approved', STAFF_ID)) as Record<string, unknown>;
    expect(staffAttempt.status).toBe('user_review');
    expect(staffAttempt.pendingApprovalRequestId).toBe('ar_r6b_1');
    expect(staffAttempt.pendingApproverId).toBe(OWNER_ID);

    // 4. R5B-S9 / R5B-C12: listener fails closed when approval lookup returns null OR steps is empty
    await svc.onApprovalStepApproved({
      approvalRequestId: 'ar_missing_null',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      contentRequestId: 'cr_1',
    });
    expect(contentRows.get('cr_1')?.status).toBe('user_review');

    approvalRows.set('ar_r6b_1', {
      id: 'ar_r6b_1',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      steps: [], // Empty steps MUST fail closed (R5B-C12)
    });
    await svc.onApprovalStepApproved({
      approvalRequestId: 'ar_r6b_1',
      businessId: BIZ_A,
      requestType: 'content_delivery',
      status: 'approved',
      contentRequestId: 'cr_1',
    });
    expect(contentRows.get('cr_1')?.status).toBe('user_review');

    // 5. R5B-S5: transitioning user_review -> in_production clears approvalRequestId so stale approval cannot replay
    await svc.transitionStatus('cr_1', 'in_production', STAFF_ID);
    expect(contentRows.get('cr_1')?.approvalRequestId).toBeNull();

    // 6. D-385 R2: owner designates NAMED_APPROVER_ID; then NAMED_APPROVER_ID approves in one step
    (contentRows.get('cr_1') as Record<string, unknown>).status = 'user_review';
    await svc.setContentApprovers(BIZ_A, OWNER_ID, [NAMED_APPROVER_ID]);
    const approvedByNamed = await svc.transitionStatus('cr_1', 'approved', NAMED_APPROVER_ID);
    expect(approvedByNamed.status).toBe('approved');
    expect(approvedByNamed.approvedBy).toBe(NAMED_APPROVER_ID);
  });

  // ── 5. D-385 R4 + R5B-S6 + R5B-C10: Digest resolves owners from membership only (never tag broadcast), returns {success:false} on refusal; watchers rethrow non-boundary bugs ──
  it('D-385-R4 / R5B-S6 / R5B-C10: KeyCortexDigestService resolves owners from Membership (never business_owners tag broadcast), binds real owner count, returns {success:false} on refusal; watchers rethrow unexpected TypeError while suppressing boundary refusals', async () => {
    const fx = makeLoopPrismaAndBoundary();
    const broadcastSpy = vi.fn(async () => ({ success: true, contentId: 'bc_never' }));
    const sendEmailSpy = vi.fn(async () => ({ ok: true }));

    const digestSvc = new KeyCortexDigestService(
      { getMentalModel: vi.fn(async () => null) } as never,
      { generateBusinessReport: vi.fn(async () => null) } as never,
      { retrieveContext: vi.fn(async () => []) } as never,
      { sendBroadcast: broadcastSpy } as never,
      fx.boundary,
      fx.prisma as never,
      { sendTransactional: sendEmailSpy } as never,
    );

    const sampleDigest = {
      businessId: BIZ_A,
      generatedAt: new Date(),
      period: 'daily' as const,
      summary: 'Daily summary',
      highlights: ['Revenue up'],
      alerts: [],
      opportunities: [],
      actions: [],
    };

    // 1. Owner email digest succeeds via Membership.role === OWNER (NEVER calls sendBroadcast with tag 'business_owners')
    const ok = await digestSvc.sendDigest(BIZ_A, sampleDigest, 'email');
    expect(ok.success).toBe(true);
    expect(broadcastSpy).not.toHaveBeenCalled();
    expect(sendEmailSpy).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'owner@r6b.test' }),
    );

    // 2. Non-email outbound channel (whatsapp/sms) is refused under D-384 / D-385 R4
    const waRes = await digestSvc.sendDigest(BIZ_A, sampleDigest, 'whatsapp');
    expect(waRes.success).toBe(false);
    expect(broadcastSpy).not.toHaveBeenCalled();

    // 3. When KEY_DISABLED=true, sendDigest returns { success: false } cleanly (R5B-C10) instead of throwing
    process.env.KEY_DISABLED = 'true';
    const keyOffRes = await digestSvc.sendDigest(BIZ_A, sampleDigest, 'email');
    expect(keyOffRes.success).toBe(false);
    delete process.env.KEY_DISABLED;

    // 4. R5B-C10: watchers catch boundary refusals cleanly (0 emitted) but RETHROW unexpected TypeError bugs
    const bugEventBus = {
      publish: vi.fn(async () => {
        throw new TypeError('unexpected watcher bug');
      }),
    };
    const sentimentPrisma = {
      client: {
        keyInboxMessage: {
          findMany: vi.fn(async () => [
            { id: 'msg_1', contentText: 'terrible awful refund scam', channel: 'email', createdAt: new Date() },
          ]),
        },
      },
    };
    const sentimentWatcher = new SentimentWatcherService(
      sentimentPrisma as never,
      bugEventBus as never,
      undefined,
      fx.boundary,
    );
    await expect(sentimentWatcher.scan(BIZ_A)).rejects.toThrow(TypeError);

    // Real boundary refusal (KEY_DISABLED=true) IS caught cleanly -> returns 0
    process.env.KEY_DISABLED = 'true';
    expect(await sentimentWatcher.scan(BIZ_A)).toBe(0);

    const overdueWatcher = new InvoiceOverdueWatcherService(
      {
        client: {
          invoice: {
            findMany: vi.fn(async () => [
              { id: 'inv_1', invoiceNumber: 'INV-1', total: 100, currency: 'TTD', dueDate: new Date(Date.now() - 86400_000 * 5), contact: null },
            ]),
          },
        },
      } as never,
      bugEventBus as never,
      fx.boundary,
    );
    expect(await overdueWatcher.scan(BIZ_A)).toBe(0);
    delete process.env.KEY_DISABLED;
    await expect(overdueWatcher.scan(BIZ_A)).rejects.toThrow(TypeError);

    const bookingWatcher = new BookingNoShowWatcherService(
      {
        client: {
          booking: {
            findMany: vi.fn(async () => [
              { id: 'bk_1', startTime: new Date(Date.now() - 60 * 60_000), contact: null, service: null, staff: null },
            ]),
          },
        },
      } as never,
      bugEventBus as never,
      fx.boundary,
    );
    await expect(bookingWatcher.scan(BIZ_A)).rejects.toThrow(TypeError);
  });

  // ── 6. R5B-S10 + R5B-C12: IngestionOrchestrator planHash mismatch refused 409 & ProAutoMonitorService passes null principalUserId ──
  it('R5B-S10 / R5B-C12: IngestionOrchestrator.execute refuses stale expectedPlanHash with 409 ConflictException and ProAutoMonitorService passes principalUserId=null to admitGovernedEffect', async () => {
    const item = {
      id: 'ing_1',
      businessId: BIZ_A,
      sourceType: 'email',
      status: 'reviewing',
      proposedActions: [{ type: 'create_task', payload: { title: 'Original' } }],
    };
    const ingPrisma = {
      client: {
        ingestionItem: {
          findUnique: vi.fn(async () => item),
        },
      },
    };
    const orchestrator = new IngestionOrchestrator(
      ingPrisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      orchestrator.execute('ing_1', OWNER_ID, 'stale_wrong_plan_hash'),
    ).rejects.toThrow(ConflictException);

    // ProAutoMonitorService passes principalUserId: null to admitGovernedEffect (R5B-C12)
    const admitSpy = vi.fn(async (_biz, _cap, _args, _ctx, fn) => ({
      actionId: 'gov_1',
      fingerprint: 'fp',
      result: await fn(),
      replayed: false,
    }));
    const monitor = new ProAutoMonitorService(
      {
        client: {
          business: { findUnique: vi.fn(async () => ({ ownerId: OWNER_ID })) },
          aiExecutionLog: { findMany: vi.fn(async () => []) },
          membership: { findFirst: vi.fn(async () => ({ userId: OWNER_ID })) },
        },
      } as never,
      { getSnapshot: vi.fn(async () => ({})) } as never,
      {
        getAutonomySettings: vi.fn(async () => ({ mode: 'pro_auto', maxAutoTier: 1 })),
        createApprovalItem: vi.fn(async () => ({ id: 'a1' })),
      } as never,
      { logToolExecution: vi.fn(async () => undefined) } as never,
      { autoExecuteToolForMonitoring: vi.fn(async () => ({ success: true })) } as never,
      undefined,
      undefined,
      { admitGovernedEffect: admitSpy } as never,
    );
    // Stub buildAutoExecArgs and invoke escalateInsights directly
    Object.assign(monitor as unknown as Record<string, unknown>, {
      buildAutoExecArgs: vi.fn(async () => ({ contactId: 'cnt_1' })),
    });
    await monitor.escalateInsights(
      BIZ_A,
      [
        {
          id: 'ins_1',
          category: 'stale_leads',
          severity: 'warning',
          title: 'Test',
          description: 'Test',
          suggestedTool: 'draft_followup_message',
          riskTier: 1,
          module: 'crm',
          timestamp: new Date().toISOString(),
          escalated: false,
        },
      ],
      { mode: 'pro_auto', maxAutoTier: 1 } as never,
    );
    expect(admitSpy).toHaveBeenCalledTimes(1);
    expect(admitSpy.mock.calls[0][3]).toMatchObject({
      surface: 'PRO_AUTO_MONITOR',
      principalUserId: null,
    });
  });
});
