/**
 * FU-GUARD-DELEGATION-RETRY:
 * If a delegation tool's tier is raised so executeLoop queues an approval item
 * (or governance refuses with ForbiddenException), a policy/tool-sight refusal
 * from createApprovalItem must advance delegationLoop.nextRunAt by intervalMin
 * instead of leaving nextRunAt in the past and retrying every 5 minutes.
 *
 * Transient (non-ForbiddenException) failures must continue to fail the run
 * without advancing nextRunAt so the next 5-minute tick can retry them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { DelegationLoopService } from './delegation-loop.service';

const BIZ = 'biz_retry_1';

interface FakeLoopRow {
  id: string;
  businessId: string;
  loopType: string;
  config: Record<string, unknown> | null;
  intervalMin: number;
  riskTier: number;
  enabled: boolean;
  lastRunAt: Date | null;
  nextRunAt: Date;
}

function makeHarness(opts: {
  evaluateResult?: Record<string, unknown>;
  evaluateError?: Error;
  createApprovalError?: Error;
}) {
  const pastDue = new Date(Date.now() - 60_000);
  const loopRow: FakeLoopRow = {
    id: 'loop_1',
    businessId: BIZ,
    loopType: 'payment_recovery',
    config: {},
    intervalMin: 360,
    riskTier: 3,
    enabled: true,
    lastRunAt: null,
    nextRunAt: pastDue,
  };

  const runs: Array<Record<string, unknown>> = [];
  const emitted: Array<{ event: string; payload: unknown }> = [];

  const prisma = {
    client: {
      delegationLoop: {
        findMany: vi.fn(async ({ where }: { where: { enabled: boolean; nextRunAt: { lte: Date } } }) => {
          if (loopRow.enabled && loopRow.nextRunAt.getTime() <= where.nextRunAt.lte.getTime()) {
            return [{ ...loopRow }];
          }
          return [];
        }),
        update: vi.fn(async ({ data }: { where: { id: string }; data: Partial<FakeLoopRow> }) => {
          Object.assign(loopRow, data);
          return { ...loopRow };
        }),
      },
      delegationLoopRun: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const r = { id: `run_${runs.length + 1}`, ...data };
          runs.push(r);
          return r;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const r = runs.find((x) => x.id === where.id);
          if (r) Object.assign(r, data);
          return r;
        }),
        aggregate: vi.fn(async () => ({
          _count: runs.filter((r) => r.status === 'completed').length,
          _sum: { actionsCreated: 0, itemsMatched: 0 },
        })),
      },
    },
  };

  const governance = {
    evaluate: vi.fn(async () => {
      if (opts.evaluateError) throw opts.evaluateError;
      return (
        opts.evaluateResult ?? {
          allowed: true,
          requiresQuickConfirm: false,
          requiresFormalApproval: true,
          requiresAdminApproval: false,
          tier: 3,
          reason: 'Tier 3 requires formal approval',
        }
      );
    }),
    createApprovalItem: vi.fn(async () => {
      if (opts.createApprovalError) throw opts.createApprovalError;
      return { id: 'appr_1' };
    }),
  };

  const service = Object.assign(Object.create(DelegationLoopService.prototype), {
    prisma,
    governance,
    memory: { upsert: vi.fn(async () => undefined) },
    executionLog: { log: vi.fn(async () => undefined) },
    events: {
      emit: vi.fn((event: string, payload: unknown) => {
        emitted.push({ event, payload });
      }),
    },
    logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    adaptGovernanceFromHistory: vi.fn(async () => undefined),
  });

  return { service, loopRow, runs, emitted, prisma, governance };
}

describe('FU-GUARD-DELEGATION-RETRY: refusal in delegation loop does not retry every 5 minutes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('advances nextRunAt and records blocked outcome when createApprovalItem refuses with ForbiddenException', async () => {
    const before = Date.now();
    const h = makeHarness({
      createApprovalError: new ForbiddenException('Tool delegation_payment_recovery is not available in v1'),
    });

    await h.service.processDueLoops();

    expect(h.governance.createApprovalItem).toHaveBeenCalledTimes(1);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0].status).toBe('completed');
    expect(h.runs[0].actionsBlocked).toBe(1);
    expect(h.emitted.some((e) => e.event === 'delegation_loop.blocked')).toBe(true);
    expect(h.emitted.some((e) => e.event === 'delegation_loop.failed')).toBe(false);
    // nextRunAt moved forward by intervalMin (360 min = 6h), not left in the past
    expect(h.loopRow.nextRunAt.getTime()).toBeGreaterThanOrEqual(before + 360 * 60_000 - 1000);

    // Second 5-minute tick does NOT re-execute the refused loop
    await h.service.processDueLoops();
    expect(h.runs).toHaveLength(1);
    expect(h.governance.createApprovalItem).toHaveBeenCalledTimes(1);
  });

  it('still advances nextRunAt on an unexpected ForbiddenException thrown during evaluate', async () => {
    const before = Date.now();
    const h = makeHarness({
      evaluateError: new ForbiddenException('Delegation tool refused by policy'),
    });

    await h.service.processDueLoops();

    expect(h.runs).toHaveLength(1);
    expect(h.runs[0].status).toBe('failed');
    expect(h.loopRow.nextRunAt.getTime()).toBeGreaterThanOrEqual(before + 360 * 60_000 - 1000);

    // Next 5-minute tick does NOT retry immediately
    await h.service.processDueLoops();
    expect(h.runs).toHaveLength(1);
  });

  it('keeps nextRunAt due on transient non-refusal errors so the next tick retries', async () => {
    const h = makeHarness({
      createApprovalError: new Error('database connection reset'),
    });

    const originalNextRun = h.loopRow.nextRunAt.getTime();
    await h.service.processDueLoops();

    expect(h.runs).toHaveLength(1);
    expect(h.runs[0].status).toBe('failed');
    expect(h.emitted.some((e) => e.event === 'delegation_loop.failed')).toBe(true);
    expect(h.loopRow.nextRunAt.getTime()).toBe(originalNextRun);

    // Subsequent tick retries the transient failure
    await h.service.processDueLoops();
    expect(h.runs).toHaveLength(2);
  });
});
