/**
 * IA-012 Packet B2 R7 — Immutable single-claim RED specification.
 *
 * Each `it(...)` proves one atomic Packet B2 R7 requirement (opaque IDs only — D-24):
 *   1.  R6B-C16: delegation-loop.service.ts removes useless `let runId = ''` assignment (server lint 0 errors).
 *   2.  R6B-C2 / R6B-S3: advisory/restricted oversight refusal advances nextRunAt without per-tick completed run spam.
 *   3.  R6B-C3 / R6B-S4: manual runLoop never writes reconfirmNotifiedProposalId so scheduler still notifies owner once.
 *   4.  R6B-C3 / R6B-S5: approving a second standing proposal atomically supersedes prior APPROVED proposals for the same target.
 *   5.  R6B-C3: DelegationLoopService selects active standing proposals newest-first consistently across runLoop, processDueLoops, and getLoops.
 *   6.  R6B-C4: owner governance notification writes strictly ONE row per event with active non-deleted/non-banned ownerUserIds.
 *   7.  R6B-C4: NotificationsController withholds autopilot.loop.approval_required and autopilot.loop.reconfirm_approver from non-owners.
 *   8.  R6B-C9: delegation-loop.service.ts, key-cortex-monitor-v2.service.ts, and key-cortex-digest.service.ts remove fail-open typeof shims and production any casts.
 *   9.  R6B-C11: no-op updateLoop({ enabled: true }) on an already-enabled loop preserves standing approvals.
 *  10.  R6B-S6: loop approval binds sendMode into configHash and includes loop settings in proposeLoop summary and getLoops.whatIsApproved.
 *  11.  R6B-S9: ProAutoMonitorService resolves active Membership.role === 'OWNER', never stale Business.ownerId.
 *  12.  R6B-S10: standing approval path in KeyActionBoundaryService fails closed when controlEvidence is null.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DelegationLoopService } from '../../autopilot/delegation-loop.service';
import { ProAutoMonitorService } from '../../ai/pro-auto-monitor.service';
import { NotificationsController } from '../../notifications/notifications.controller';
import { KeyActionBoundaryService } from './key-action-boundary.service';
import {
  buildGovernedEffectEnvelope,
  fingerprintGovernedEffectEnvelope,
} from './action-envelope';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const BIZ = 'biz_r7b2';
const OWNER_1 = 'usr_r7b2_owner1';
const OWNER_2 = 'usr_r7b2_owner2';
const OWNER_DELETED = 'usr_r7b2_owner_deleted';
const ADMIN_U = 'usr_r7b2_admin';
const STALE_OWNER = 'usr_r7b2_stale_owner';

describe('IA-012 Packet B2 R7 — single-claim RED proofs', () => {
  // 1. R6B-C16: server lint error fixed (no-useless-assignment on `let runId = ''`)
  it('R6B-C16: delegation-loop.service.ts has no useless `let runId = ""` assignment', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/autopilot/delegation-loop.service.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/\blet\s+runId\s*=\s*['"]['"]\s*;/);
  });

  // 2. R6B-C2 / R6B-S3: advisory/restricted oversight refusal advances nextRunAt & writes at most 1 blocked row across ticks
  it('R6B-C2 / R6B-S3: approved loop under advisory/restricted oversight advances nextRunAt and does not write a run row per tick', async () => {
    const past = new Date(Date.now() - 60_000);
    const loopState: Record<string, unknown> = {
      id: 'loop_adv_1',
      businessId: BIZ,
      loopType: 'payment_recovery',
      name: 'Payment Recovery',
      enabled: true,
      intervalMin: 60,
      riskTier: 2,
      config: { minOverdueDays: 3 },
      stats: {},
      nextRunAt: past,
    };

    const runCreates: Array<Record<string, unknown>> = [];
    const loopUpdates: Array<Record<string, unknown>> = [];

    const prismaClient = {
      delegationLoop: {
        findMany: vi.fn(async () => {
          const next = loopState.nextRunAt as Date;
          return next.getTime() <= Date.now() ? [{ ...loopState }] : [];
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          loopUpdates.push(data);
          Object.assign(loopState, data);
          return { ...loopState };
        }),
      },
      delegationLoopRun: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `run_${runCreates.length + 1}`, ...data };
          runCreates.push(row);
          return row;
        }),
        update: vi.fn(async () => ({})),
        aggregate: vi.fn(async () => ({
          _count: runCreates.length,
          _sum: { actionsCreated: 0, itemsMatched: 0 },
        })),
      },
      keyActionProposal: {
        findFirst: vi.fn(async () => ({
          id: 'prop_adv_1',
          businessId: BIZ,
          status: 'APPROVED',
          evidenceExpiresAt: new Date(Date.now() + 86_400_000),
        })),
      },
      notification: { create: vi.fn(async () => ({ id: 'notif_1' })) },
      membership: { findMany: vi.fn(async () => [{ userId: OWNER_1 }]) },
    };

    const governance = {
      evaluate: vi.fn(async () => ({
        allowed: false,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'Advisory mode: autonomous execution is disabled',
      })),
      createApprovalItem: vi.fn(async () => ({})),
    };

    const svc = new DelegationLoopService(
      { client: prismaClient } as never,
      governance as never,
      { upsert: vi.fn(async () => ({})) } as never,
      { log: vi.fn(async () => ({})) } as never,
      {} as never,
      { emit: vi.fn() } as never,
      {} as never,
      null,
      { get: vi.fn() } as never,
      { admitGovernedEffect: vi.fn() } as never,
      null,
    );

    const processDue = (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(svc);
    await processDue();
    await processDue();
    await processDue();

    // Must have advanced nextRunAt into the future on tick 1 so ticks 2 & 3 do not re-fire
    expect((loopState.nextRunAt as Date).getTime()).toBeGreaterThan(Date.now());
    expect(runCreates.length).toBeLessThanOrEqual(1);
    expect(loopUpdates.length).toBeGreaterThanOrEqual(1);
  });

  // 3. R6B-C3 / R6B-S4: manual runLoop after approver demotion must NOT suppress scheduler owner notification
  it('R6B-C3 / R6B-S4: manual runLoop after approver demotion does not write reconfirmNotifiedProposalId, so scheduler still notifies owner once', async () => {
    const loopState: Record<string, unknown> = {
      id: 'loop_reconf_1',
      businessId: BIZ,
      loopType: 'weekly_hygiene',
      name: 'Weekly Hygiene',
      enabled: true,
      intervalMin: 60,
      riskTier: 1,
      config: {},
      stats: {},
      nextRunAt: new Date(Date.now() - 60_000),
    };
    const notificationsCreated: Array<Record<string, unknown>> = [];

    const prismaClient = {
      delegationLoop: {
        findFirst: vi.fn(async () => ({ ...loopState })),
        findMany: vi.fn(async () => [{ ...loopState }]),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(loopState, data);
          return { ...loopState };
        }),
      },
      delegationLoopRun: {
        create: vi.fn(async () => ({ id: 'run_reconf_1' })),
        update: vi.fn(async () => ({})),
        aggregate: vi.fn(async () => ({
          _count: 1,
          _sum: { actionsCreated: 0, itemsMatched: 0 },
        })),
      },
      keyActionProposal: {
        findFirst: vi.fn(async () => ({
          id: 'prop_departed_1',
          businessId: BIZ,
          status: 'APPROVED',
          evidenceExpiresAt: new Date(Date.now() + 86_400_000),
        })),
      },
      contact: { findMany: vi.fn(async () => []) },
      invoice: { findMany: vi.fn(async () => []) },
      booking: { findMany: vi.fn(async () => []) },
      membership: {
        findMany: vi.fn(async () => [{ userId: OWNER_1 }]),
      },
      notification: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          notificationsCreated.push(data);
          return { id: `notif_${notificationsCreated.length}`, ...data };
        }),
      },
    };

    const governance = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: true,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 1,
        reason: 'ok',
      })),
    };

    const actionBoundary = {
      admitGovernedEffect: vi.fn(
        async (_b: string, _c: string, _a: unknown, _ctx: unknown, fn: () => Promise<unknown>) => ({
          actionId: 'prop_departed_1',
          fingerprint: 'fp_1',
          result: await fn(),
          replayed: false,
          approverNeedsReconfirmation: true,
        }),
      ),
    };

    const svc = new DelegationLoopService(
      { client: prismaClient } as never,
      governance as never,
      { upsert: vi.fn(async () => ({})) } as never,
      { log: vi.fn(async () => ({})) } as never,
      {} as never,
      { emit: vi.fn() } as never,
      {} as never,
      null,
      { get: vi.fn() } as never,
      actionBoundary as never,
      null,
    );

    // Manual run first -> must NOT stamp reconfirmNotifiedProposalId
    await svc.runLoop(BIZ, 'loop_reconf_1', 'prop_departed_1');
    const statsAfterManual = (loopState.stats ?? {}) as Record<string, unknown>;
    expect(statsAfterManual.reconfirmNotifiedProposalId).toBeUndefined();

    // Next scheduled tick MUST still emit the owner reconfirm notification
    loopState.nextRunAt = new Date(Date.now() - 60_000);
    const processDue = (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(svc);
    await processDue();
    expect(
      notificationsCreated.filter((n) => n.type === 'autopilot.loop.reconfirm_approver'),
    ).toHaveLength(1);
  });

  // 4. R6B-C3 / R6B-S5: approving a second standing proposal atomically supersedes prior APPROVED proposals for same target
  it('R6B-C3 / R6B-S5: recordEvidence approving a standing proposal supersedes prior APPROVED proposals for the same target in the same transaction', async () => {
    const env = buildGovernedEffectEnvelope({
      businessId: BIZ,
      capability: 'proactive_delegation_action',
      rawArgs: {
        loopType: 'payment_recovery',
        actionKind: 'delegation_loop',
        targetId: 'loop_reconfirm_target',
        configHash: 'cfg_hash_r7b2',
      },
    });
    const fp = fingerprintGovernedEffectEnvelope(env);

    const rows = new Map<string, Record<string, unknown>>([
      [
        'prop_old_approved',
        {
          id: 'prop_old_approved',
          businessId: BIZ,
          capabilityName: 'proactive_delegation_action',
          status: 'APPROVED',
          actionEnvelope: env,
          actionFingerprint: fp,
          requestedBy: ADMIN_U,
          approvedBy: ADMIN_U,
        },
      ],
      [
        'prop_new_pending',
        {
          id: 'prop_new_pending',
          businessId: BIZ,
          capabilityName: 'proactive_delegation_action',
          status: 'PENDING',
          actionEnvelope: env,
          actionFingerprint: fp,
          requestedBy: OWNER_1,
          approvedBy: null,
        },
      ],
    ]);

    const txClient = {
      $queryRaw: vi.fn(async () => [{ id: 'prop_new_pending' }]),
      keyActionProposal: {
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null),
        findMany: vi.fn(async ({ where }: { where: { status?: { in?: string[] } | string } }) => {
          const allowedStatuses =
            typeof where.status === 'string'
              ? [where.status]
              : Array.isArray(where.status?.in)
                ? where.status.in
                : [];
          return [...rows.values()].filter((r) => allowedStatuses.includes(String(r.status)));
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = rows.get(where.id);
          if (row) Object.assign(row, data);
          return row;
        }),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id?: { in?: string[]; not?: string }; status?: string | { in?: string[] } };
            data: Record<string, unknown>;
          }) => {
            let count = 0;
            for (const row of rows.values()) {
              if (where.id?.in && !where.id.in.includes(String(row.id))) continue;
              if (where.id?.not && row.id === where.id.not) continue;
              if (typeof where.status === 'string' && row.status !== where.status) continue;
              if (
                where.status &&
                typeof where.status === 'object' &&
                Array.isArray(where.status.in) &&
                !where.status.in.includes(String(row.status))
              ) {
                continue;
              }
              Object.assign(row, data);
              count++;
            }
            return { count };
          },
        ),
      },
      user: {
        findUnique: vi.fn(async () => ({ id: OWNER_1, role: 'USER', deletedAt: null, bannedAt: null })),
      },
      business: {
        findFirst: vi.fn(async () => ({ id: BIZ, ownerId: OWNER_1 })),
      },
      membership: {
        findUnique: vi.fn(async () => ({
          id: 'mem_owner1',
          role: 'OWNER',
          maxApprovalTier: 4,
          permissionScopes: null,
        })),
      },
      autopilotSettings: {
        findUnique: vi.fn(async () => ({ approvalTimeoutHours: 24 })),
      },
    };

    const prisma = {
      client: {
        $transaction: vi.fn(async <T>(fn: (tx: typeof txClient) => Promise<T>) => fn(txClient)),
      },
    };

    const boundary = new KeyActionBoundaryService(prisma as never, { get: vi.fn() } as never);
    await boundary.recordEvidence(BIZ, 'prop_new_pending', OWNER_1);

    expect(rows.get('prop_new_pending')?.status).toBe('APPROVED');
    expect(rows.get('prop_old_approved')?.status).toBe('SUPERSEDED');
  });

  // 5. R6B-C3: runLoop and processDueLoops order standing approvals newest-first (desc), matching getLoops
  it('R6B-C3: delegation-loop.service.ts uses descending createdAt ordering for active standing proposals in runLoop and processDueLoops', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/autopilot/delegation-loop.service.ts'),
      'utf8',
    );
    const runLoopIdx = src.indexOf('async runLoop(');
    const processDueIdx = src.indexOf('private async processDueLoops(');
    expect(runLoopIdx).toBeGreaterThan(-1);
    expect(processDueIdx).toBeGreaterThan(-1);
    const runLoopSlice = src.slice(runLoopIdx, runLoopIdx + 1200);
    const processDueSlice = src.slice(processDueIdx, processDueIdx + 1500);
    expect(runLoopSlice).not.toContain("orderBy: { createdAt: 'asc' }");
    expect(processDueSlice).not.toContain("orderBy: { createdAt: 'asc' }");
    expect(runLoopSlice).toContain("orderBy: { createdAt: 'desc' }");
    expect(processDueSlice).toContain("orderBy: { createdAt: 'desc' }");
  });

  // 6. R6B-C4: ONE notification row per event across 2 active owners, filtering deleted/banned owners
  it('R6B-C4: processDueLoops writes strictly ONE notification row per event with only active owners in ownerUserIds', async () => {
    const createdNotifs: Array<Record<string, unknown>> = [];
    const prismaClient = {
      delegationLoop: {
        findMany: vi.fn(async () => [
          {
            id: 'loop_unapproved_1',
            businessId: BIZ,
            loopType: 'payment_recovery',
            enabled: true,
            intervalMin: 60,
            riskTier: 2,
            config: {},
            stats: {},
            nextRunAt: new Date(Date.now() - 60_000),
          },
        ]),
        update: vi.fn(async () => ({})),
      },
      keyActionProposal: {
        findFirst: vi.fn(async () => null),
      },
      membership: {
        findMany: vi.fn(async (args: { where?: { user?: unknown } }) => {
          // If caller filters deleted/banned users in where clause, return only active owners;
          // otherwise return all 3 including deleted owner so test catches missing filter!
          if (args?.where?.user) {
            return [{ userId: OWNER_1 }, { userId: OWNER_2 }];
          }
          return [{ userId: OWNER_1 }, { userId: OWNER_2 }, { userId: OWNER_DELETED }];
        }),
      },
      notification: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createdNotifs.push(data);
          return { id: `notif_${createdNotifs.length}`, ...data };
        }),
      },
    };

    const governance = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: true,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'ok',
      })),
    };

    const svc = new DelegationLoopService(
      { client: prismaClient } as never,
      governance as never,
      {} as never,
      {} as never,
      {} as never,
      { emit: vi.fn() } as never,
      {} as never,
      null,
      { get: vi.fn() } as never,
      {} as never,
      null,
    );

    const processDue = (svc as unknown as { processDueLoops: () => Promise<void> }).processDueLoops.bind(svc);
    await processDue();

    expect(createdNotifs).toHaveLength(1);
    const data = createdNotifs[0].data as { ownerUserIds?: string[] };
    expect(data.ownerUserIds).toEqual([OWNER_1, OWNER_2]);
  });

  // 7. R6B-C4: NotificationsController withholds owner governance notifications from non-owners
  it('R6B-C4: NotificationsController.list withholds autopilot.loop.approval_required and autopilot.loop.reconfirm_approver from non-owners', async () => {
    const excludeCalls: Array<string[] | undefined> = [];
    const notificationsSvc = {
      listForBusiness: vi.fn(async (_biz: string, opts: { excludeTypes?: string[] }) => {
        excludeCalls.push(opts?.excludeTypes);
        return [];
      }),
    };
    const prismaMock = {
      client: {
        membership: {
          findUnique: vi.fn(async ({ where }: { where: { userId_businessId: { userId: string } } }) =>
            where.userId_businessId.userId === OWNER_1
              ? { role: 'OWNER', permissionScopes: null }
              : { role: 'ADMIN', permissionScopes: { revenue: 'write', automations: 'write' } },
          ),
        },
        user: {
          findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })),
        },
        business: {
          findUnique: vi.fn(async () => ({ id: BIZ, ownerId: OWNER_1 })),
        },
      },
    };

    const controller = new NotificationsController(
      notificationsSvc as never,
      {} as never,
      prismaMock as never,
    );

    await controller.list(BIZ, undefined, { user: { id: ADMIN_U } });
    await controller.list(BIZ, undefined, { user: { id: OWNER_1 } });

    expect(excludeCalls[0]).toEqual(
      expect.arrayContaining([
        'autopilot.loop.approval_required',
        'autopilot.loop.reconfirm_approver',
      ]),
    );
    expect(excludeCalls[1] ?? []).not.toContain('autopilot.loop.approval_required');
    expect(excludeCalls[1] ?? []).not.toContain('autopilot.loop.reconfirm_approver');
  });

  // 8. R6B-C9: B2 production files remove fail-open typeof-function shims and production any casts
  it('R6B-C9: delegation-loop, monitor-v2, and digest services remove fail-open typeof-function shims and dead send branch', () => {
    const loopSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/autopilot/delegation-loop.service.ts'),
      'utf8',
    );
    expect(loopSrc).not.toMatch(/typeof\s+this\.governance\?\.evaluate\s*===\s*['"]function['"]/);
    expect(loopSrc).not.toMatch(/typeof\s+prismaClient\.\$transaction\s*===\s*['"]function['"]/);
    expect(loopSrc).not.toMatch(/typeof\s+notificationDelegate\?\.create\s*===\s*['"]function['"]/);
    expect(loopSrc).not.toMatch(/typeof\s+runDelegate\.aggregate\s*===\s*['"]function['"]/);
    expect(loopSrc).not.toMatch(/stats:\s*(?:nextStats|{\s*\.\.\.prevStats[\s\S]*?})\s+as\s+any\b/);

    const monitorSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/key-cortex/key-cortex-monitor-v2.service.ts'),
      'utf8',
    );
    expect(monitorSrc).not.toMatch(/typeof\s+this\.delegationLoop\?\.voidLoopApprovals\s*===\s*['"]function['"]/);
    expect(monitorSrc).not.toMatch(/typeof\s+prismaClient\.\$transaction\s*===\s*['"]function['"]/);

    const digestSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/key-cortex/key-cortex-digest.service.ts'),
      'utf8',
    );
    expect(digestSrc).not.toMatch(/typeof\s+sender\?\.send\s*===\s*['"]function['"]/);
  });

  // 9. R6B-C11: no-op updateLoop({ enabled: true }) on an already-enabled loop does NOT void approvals
  it('R6B-C11: updateLoop with identical enabled value is a no-op and does not void standing approvals', async () => {
    const voidMock = vi.fn(async () => 0);
    const loopRow = {
      id: 'loop_noop_1',
      businessId: BIZ,
      loopType: 'payment_recovery',
      enabled: true,
      intervalMin: 60,
      riskTier: 2,
      config: { minOverdueDays: 3 },
      stats: { approvedProposalId: 'prop_keep_1' },
      nextRunAt: new Date(Date.now() + 60_000),
    };
    const tx = {
      delegationLoop: {
        update: vi.fn(async () => loopRow),
      },
    };
    const prismaClient = {
      delegationLoop: {
        findFirst: vi.fn(async () => loopRow),
        update: vi.fn(async () => loopRow),
      },
      $transaction: vi.fn(async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx)),
    };

    const svc = new DelegationLoopService(
      { client: prismaClient } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { emit: vi.fn() } as never,
      {} as never,
      null,
      { get: vi.fn() } as never,
      { voidStandingProposalsForTarget: voidMock } as never,
      null,
    );

    await svc.updateLoop(BIZ, 'loop_noop_1', { enabled: true });
    expect(voidMock).not.toHaveBeenCalled();
  });

  // 10. R6B-S6: sendMode bound into loop configHash and settings surfaced in proposeLoop summary & getLoops.whatIsApproved
  it('R6B-S6: proposeLoop changes configHash when sendMode changes and includes loop settings in proposal summary', async () => {
    const loopRow = {
      id: 'loop_sendmode_1',
      businessId: BIZ,
      loopType: 'payment_recovery',
      enabled: true,
      intervalMin: 120,
      riskTier: 2,
      config: { minOverdueDays: 7 },
      stats: {},
      nextRunAt: null,
    };

    const preparedCalls: Array<{ args: Record<string, unknown>; ctx: Record<string, unknown> }> = [];
    let requiresQuickConfirm = true;

    const prismaClient = {
      delegationLoop: {
        findFirst: vi.fn(async () => loopRow),
      },
    };
    const governance = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'ok',
      })),
    };
    const actionBoundary = {
      prepareGovernedEffect: vi.fn(
        async (_b: string, _c: string, args: Record<string, unknown>, ctx: Record<string, unknown>) => {
          preparedCalls.push({ args, ctx });
          return { actionId: `prop_${preparedCalls.length}`, fingerprint: 'fp', status: 'PENDING' };
        },
      ),
    };

    const svc = new DelegationLoopService(
      { client: prismaClient } as never,
      governance as never,
      {} as never,
      {} as never,
      {} as never,
      { emit: vi.fn() } as never,
      {} as never,
      null,
      { get: vi.fn() } as never,
      actionBoundary as never,
      null,
    );

    await svc.proposeLoopRun(BIZ, 'loop_sendmode_1', OWNER_1);
    requiresQuickConfirm = false;
    await svc.proposeLoopRun(BIZ, 'loop_sendmode_1', OWNER_1);

    expect(preparedCalls[0].args.configHash).not.toBe(preparedCalls[1].args.configHash);
    expect(String(preparedCalls[0].ctx.summary)).toContain('120');
    expect(String(preparedCalls[0].ctx.summary)).toContain('confirm_tasks');
    expect(String(preparedCalls[1].ctx.summary)).toContain('auto_execute');
  });

  // 11. R6B-S9: ProAutoMonitorService resolves active OWNER membership, never stale Business.ownerId
  it('R6B-S9: ProAutoMonitorService passes active OWNER membership userId, never stale Business.ownerId', async () => {
    const observedMembers: Array<string | null | undefined> = [];
    const prismaClient = {
      business: {
        findUnique: vi.fn(async () => ({ id: BIZ, ownerId: STALE_OWNER })),
      },
      membership: {
        findFirst: vi.fn(async () => null),
      },
    };
    const orchestrator = {
      autoExecuteToolForMonitoring: vi.fn(
        async (_b: string, _t: string, _a: unknown, ctx?: { memberId?: string | null }) => {
          observedMembers.push(ctx?.memberId);
          return { success: true, blocked: false, result: {} };
        },
      ),
    };
    const actionBoundary = {
      admitGovernedEffect: vi.fn(
        async (_b: string, _c: string, _a: unknown, _ctx: unknown, fn: () => Promise<unknown>) => ({
          actionId: 'act_pam_1',
          fingerprint: 'fp_pam_1',
          result: await fn(),
          replayed: false,
        }),
      ),
    };

    const monitor = new ProAutoMonitorService(
      { client: prismaClient } as never,
      {} as never,
      {} as never,
      { log: vi.fn(async () => ({})) } as never,
      orchestrator as never,
      undefined,
      undefined,
      actionBoundary as never,
    );

    await monitor.escalateInsights(
      BIZ,
      [
        {
          id: 'ins_1',
          category: 'overdue_invoices',
          severity: 'warning',
          title: 'Overdue invoices',
          description: 'Check overdue invoices',
          suggestedTool: 'fetch_revenue_risk',
          riskTier: 1,
          module: 'revenue',
          timestamp: new Date().toISOString(),
        },
      ],
      { mode: 'pro_auto', maxAutoTier: 1 } as never,
    );

    expect(observedMembers).toEqual([null]);
    expect(prismaClient.membership.findFirst).toHaveBeenCalled();
  });

  // 12. R6B-S10: standing approval fails closed when controlEvidence is null
  it('R6B-S10: admitGovernedEffect refuses an APPROVED standing proposal whose controlEvidence is null', async () => {
    const env = buildGovernedEffectEnvelope({
      businessId: BIZ,
      capability: 'proactive_delegation_action',
      rawArgs: {
        loopType: 'payment_recovery',
        actionKind: 'delegation_loop',
        targetId: 'loop_null_ev',
        configHash: 'cfg_null_ev',
      },
    });
    const fp = fingerprintGovernedEffectEnvelope(env);

    const prismaClient = {
      businessAutonomyProfile: {
        findUnique: vi.fn(async () => ({ globalKillSwitch: false })),
      },
      keyActionProposal: {
        findFirst: vi.fn(async () => ({
          id: 'prop_null_ev',
          businessId: BIZ,
          capabilityName: 'proactive_delegation_action',
          status: 'APPROVED',
          actionEnvelope: env,
          actionFingerprint: fp,
          approvedBy: OWNER_1,
          evidenceExpiresAt: new Date('2099-12-31T23:59:59.000Z'),
          controlEvidence: null,
        })),
      },
      user: {
        findUnique: vi.fn(async () => ({ id: OWNER_1, role: 'USER', deletedAt: null, bannedAt: null })),
      },
      business: {
        findFirst: vi.fn(async () => ({ id: BIZ, ownerId: OWNER_1 })),
      },
      membership: {
        findUnique: vi.fn(async () => ({
          id: 'mem_o1',
          role: 'OWNER',
          maxApprovalTier: 4,
          permissionScopes: null,
        })),
      },
      idempotencyKey: {
        create: vi.fn(async () => ({ id: 'idem_1' })),
      },
      $transaction: vi.fn(async <T>(fn: (tx: Record<string, unknown>) => Promise<T>) =>
        fn({
          idempotencyKey: { create: vi.fn(async () => ({ id: 'idem_1' })) },
          keyActionProposal: { updateMany: vi.fn(async () => ({ count: 1 })) },
        }),
      ),
    };

    const allowingOversight = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'allowed',
      })),
    };

    const boundary = new KeyActionBoundaryService(
      { client: prismaClient } as never,
      { get: vi.fn(() => allowingOversight) } as never,
    );
    const effectFn = vi.fn(async () => 'ran');

    await expect(
      boundary.admitGovernedEffect(
        BIZ,
        'proactive_delegation_action',
        {
          loopType: 'payment_recovery',
          actionKind: 'delegation_loop',
          targetId: 'loop_null_ev',
          configHash: 'cfg_null_ev',
        },
        {
          surface: 'PRO_AUTO_MONITOR',
          principalUserId: null,
          actionId: 'prop_null_ev',
          runKey: 'tick:1',
        },
        effectFn,
      ),
    ).rejects.toMatchObject({
      name: 'ActionNotClearedError',
      code: 'ACTION_ARGUMENTS_MISMATCH',
    });
    expect(effectFn).not.toHaveBeenCalled();
  });
});
