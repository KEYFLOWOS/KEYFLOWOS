import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MODULE_SCOPE_KEY, ModuleScopeGuard } from '../../../core/auth/module-scope.guard';
import { AiOversightService } from '../../ai/ai-oversight.service';
import { ProAutoMonitorService } from '../../ai/pro-auto-monitor.service';
import { DelegationLoopService } from '../../autopilot/delegation-loop.service';
import { CommerceController } from '../../commerce/commerce.controller';
import { computeDrivePlanHash, DriveIntakeOrchestrator } from '../../commerce/drive-intake-orchestrator.service';
import { MessageIntakeController } from '../../communications/message-intake.controller';
import { MessageIntakeOrchestrator } from '../../communications/message-intake-orchestrator.service';
import { IngestionOrchestrator } from '../../ingestion/ingestion-orchestrator.service';
import { KeyCortexDigestService } from '../../key-cortex/key-cortex-digest.service';
import { BookingNoShowWatcherService } from '../../key-cortex/watchers/booking-no-show-watcher.service';
import { InvoiceOverdueWatcherService } from '../../key-cortex/watchers/invoice-overdue-watcher.service';
import { SentimentWatcherService } from '../../key-cortex/watchers/sentiment-watcher.service';
import * as actionEnvelope from './action-envelope';
import { ActionNotClearedError, KeyActionBoundaryService } from './key-action-boundary.service';

type GovernedBoundaryApi = {
  admitGovernedEffect: (
    businessId: string,
    capabilityName: string,
    rawArgs: Record<string, unknown>,
    ctx: Record<string, unknown>,
    effectFn: () => Promise<unknown>,
  ) => Promise<{ actionId: string; fingerprint: string; result: unknown; replayed: boolean }>;
  prepareGovernedEffect: (
    businessId: string,
    capabilityName: string,
    rawArgs: Record<string, unknown>,
    ctx: Record<string, unknown>,
  ) => Promise<{ actionId: string; capability: string; fingerprint: string; status: string }>;
};

function makeDenyingBoundary() {
  return {
    admitGovernedEffect: vi.fn(async () => {
      throw new ActionNotClearedError(
        'APPROVAL_REQUIRED',
        'Write refused: no boundary clearance',
        'prop_denied_1',
        'AWAITING_APPROVAL',
      );
    }),
  };
}

describe('IA-012 Action Boundary Unification — zero side effects without clearance (RED -> GREEN)', () => {
  afterEach(() => {
    delete process.env.KEY_DISABLED;
  });

  it('proactive watchers route eventBus.publish through KeyActionBoundaryService and emit zero events when denied, KEY_DISABLED, or kill-switched', async () => {
    const publish = vi.fn(async () => undefined);
    const eventBus = { publish } as never;
    const denyingBoundary = makeDenyingBoundary();

    const prismaActive = {
      client: {
        businessAutonomyProfile: {
          findUnique: vi.fn(async () => ({ globalKillSwitch: false })),
        },
        booking: {
          findMany: vi.fn(async () => [{ id: 'bk_1', contactId: 'c_1', startTime: new Date(0) }]),
        },
        invoice: {
          findMany: vi.fn(async () => [{ id: 'inv_1', contactId: 'c_1', total: 100, dueDate: new Date(0) }]),
        },
        keyInboxMessage: {
          findMany: vi.fn(async () => [
            {
              id: 'kim_1',
              channel: 'email',
              contentText: 'angry terrible refund complaint',
              direction: 'INBOUND',
              receivedAt: new Date(),
              createdAt: new Date(),
            },
          ]),
        },
        directMessage: { findMany: vi.fn(async () => []) },
        message: { findMany: vi.fn(async () => []) },
      },
    } as never;

    const noShow = new (BookingNoShowWatcherService as unknown as new (...args: unknown[]) => BookingNoShowWatcherService)(
      prismaActive,
      eventBus,
      denyingBoundary,
    );
    const overdue = new (InvoiceOverdueWatcherService as unknown as new (...args: unknown[]) => InvoiceOverdueWatcherService)(
      prismaActive,
      eventBus,
      denyingBoundary,
    );
    const sentiment = new (SentimentWatcherService as unknown as new (...args: unknown[]) => SentimentWatcherService)(
      prismaActive,
      eventBus,
      undefined,
      denyingBoundary,
    );

    expect(await noShow.scan('biz-1')).toBe(0);
    expect(await overdue.scan('biz-1')).toBe(0);
    expect(await sentiment.scan('biz-1')).toBe(0);
    expect(denyingBoundary.admitGovernedEffect).toHaveBeenCalledTimes(3);
    expect(publish).not.toHaveBeenCalled();

    // Real boundary with globalKillSwitch=true or KEY_DISABLED=true emits 0 events
    let killSwitch = true;
    const realBoundary = new KeyActionBoundaryService(
      {
        client: {
          businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: killSwitch })) },
          autopilotSettings: { findUnique: vi.fn(async () => ({ autonomyLevel: 4, blockedTools: [] })) },
        },
      } as never,
      { get: vi.fn(() => null) } as never,
    );

    expect(
      await new (BookingNoShowWatcherService as unknown as new (...args: unknown[]) => BookingNoShowWatcherService)(
        prismaActive,
        eventBus,
        realBoundary,
      ).scan('biz-1'),
    ).toBe(0);
    expect(publish).not.toHaveBeenCalled();

    killSwitch = false;
    process.env.KEY_DISABLED = 'true';
    expect(
      await new (InvoiceOverdueWatcherService as unknown as new (...args: unknown[]) => InvoiceOverdueWatcherService)(
        prismaActive,
        eventBus,
        realBoundary,
      ).scan('biz-1'),
    ).toBe(0);
    expect(publish).not.toHaveBeenCalled();
  });

  it('DelegationLoopService.executeLoop runs zero emails/mutations without boundary clearance', async () => {
    const emailSend = vi.fn(async () => undefined);
    const contactUpdate = vi.fn(async () => undefined);
    const taskCreate = vi.fn(async () => ({ id: 't_1' }));
    const prisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
        invoice: {
          findMany: vi.fn(async () => [
            {
              id: 'inv_1',
              invoiceNumber: 'INV-1',
              businessId: 'biz-1',
              status: 'SENT',
              total: 500,
              currency: 'TTD',
              dueDate: new Date(Date.now() - 86_400_000 * 5),
              contactId: 'c_1',
              contact: { id: 'c_1', firstName: 'Jane', email: 'jane@example.com', doNotContact: false },
            },
          ]),
          update: vi.fn(async () => ({})),
        },
        contact: { update: contactUpdate, findMany: vi.fn(async () => []) },
        autopilotTask: { findFirst: vi.fn(async () => null), create: taskCreate, update: vi.fn(async () => ({})) },
        business: { findUnique: vi.fn(async () => ({ id: 'biz-1', name: 'Test', currency: 'TTD', timezone: 'UTC' })) },
        delegationLoopRun: {
          create: vi.fn(async () => ({ id: 'run_1' })),
          update: vi.fn(async () => ({})),
          aggregate: vi.fn(async () => ({ _count: 1, _sum: { actionsCreated: 0, itemsMatched: 0 } })),
        },
        delegationLoop: {
          update: vi.fn(async () => ({})),
        },
        keyActionProposal: {
          findFirst: vi.fn(async () => null),
        },
      },
    } as never;
    const governance = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
      })),
    } as never;
    const boundary = makeDenyingBoundary();
    const service = new (DelegationLoopService as unknown as new (...args: unknown[]) => DelegationLoopService)(
      prisma,
      governance,
      { upsert: vi.fn(async () => undefined) },
      { log: vi.fn(async () => undefined) },
      { send: emailSend },
      { emit: vi.fn() },
      { logEvent: vi.fn(async () => undefined) },
      null,
      { get: vi.fn(() => ({ automatedInvoiceUrl: vi.fn(async () => 'https://app.test/public/invoice/tok') })) },
      boundary,
    );

    const loopRecord = {
      id: 'loop_1',
      businessId: 'biz-1',
      loopType: 'payment_recovery',
      config: { graceDays: 3, maxReminders: 3 },
      intervalMin: 60,
      riskTier: 2,
    };

    await expect(service.executeLoop(loopRecord)).rejects.toThrow(ActionNotClearedError);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledWith(
      'biz-1',
      'proactive_delegation_action',
      expect.objectContaining({
        loopType: 'payment_recovery',
        actionKind: 'delegation_loop',
        targetId: 'loop_1',
        configHash: expect.any(String),
      }),
      expect.objectContaining({ surface: 'PRO_AUTO_MONITOR', policyToolName: 'delegation_payment_recovery' }),
      expect.any(Function),
    );
    expect(emailSend).not.toHaveBeenCalled();
    expect(contactUpdate).not.toHaveBeenCalled();
    expect(taskCreate).not.toHaveBeenCalled();
  });

  it('DelegationLoopService end-to-end propose -> approve -> execute works and updateLoop invalidates prior approval', async () => {
    const proposals = new Map<string, Record<string, unknown>>();
    let seq = 0;
    const loopState = {
      id: 'loop_e2e_1',
      businessId: 'biz-1',
      loopType: 'weekly_hygiene',
      config: { archiveDraftsDays: 30, flagDuplicates: true },
      intervalMin: 10080,
      riskTier: 2,
      enabled: true,
      nextRunAt: new Date(),
    };

    const txClient: Record<string, unknown> = {
      $queryRaw: vi.fn(async () => [{ id: 'locked' }]),
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
      membership: {
        findUnique: vi.fn(async () => ({ id: 'mem_1', role: 'OWNER', maxApprovalTier: 4, permissionScopes: null })),
        findMany: vi.fn(async () => [{ userId: 'usr_owner', role: 'OWNER' }]),
      },
      notification: {
        create: vi.fn(async () => ({ id: 'notif_1' })),
      },
      idempotencyKey: {
        create: vi.fn(async () => ({ id: 'idem_dl' })),
      },
      autopilotSettings: { findUnique: vi.fn(async () => ({ autonomyLevel: 4, approvalTimeoutHours: 24, blockedTools: [] })) },
      keyActionProposal: {
        findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          for (const row of proposals.values()) {
            if (where.id && row.id !== where.id) continue;
            if (where.businessId && row.businessId !== where.businessId) continue;
            if (where.status && typeof where.status === 'string' && row.status !== where.status) continue;
            if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
            if (where.actionFingerprint && row.actionFingerprint !== where.actionFingerprint) continue;
            return row;
          }
          return null;
        }),
        findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          const out: Array<Record<string, unknown>> = [];
          for (const row of proposals.values()) {
            if (where.businessId && row.businessId !== where.businessId) continue;
            if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
            if (where.status && typeof where.status === 'string' && row.status !== where.status) continue;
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
          const id = `prop_dl_${++seq}`;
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
              id?: string | { in?: string[]; not?: string };
              businessId?: string;
              capabilityName?: string;
              status?: string | { in: string[] };
            };
            data: Record<string, unknown>;
          }) => {
            let count = 0;
            for (const [id, row] of proposals.entries()) {
              if (where.businessId && row.businessId !== where.businessId) continue;
              if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
              if (typeof where.id === 'string' && id !== where.id) continue;
              if (where.id && typeof where.id === 'object' && Array.isArray(where.id.in) && !where.id.in.includes(id)) continue;
              if (where.id && typeof where.id === 'object' && typeof where.id.not === 'string' && id === where.id.not) continue;
              if (typeof where.status === 'string' && row.status !== where.status) continue;
              if (where.status && typeof where.status === 'object' && Array.isArray(where.status.in) && !where.status.in.includes(String(row.status))) continue;
              proposals.set(id, { ...row, ...data });
              count++;
            }
            return { count };
          },
        ),
      },
      delegationLoop: {
        findFirst: vi.fn(async () => ({ ...loopState })),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (data.config) loopState.config = data.config as typeof loopState.config;
          return { ...loopState };
        }),
      },
    };

    const prisma = {
      client: {
        ...txClient,
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient)),
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
        delegationLoopRun: {
          create: vi.fn(async () => ({ id: `run_${++seq}` })),
          update: vi.fn(async () => ({})),
          aggregate: vi.fn(async () => ({ _count: 1, _sum: { actionsCreated: 0, itemsMatched: 0 } })),
        },
        invoice: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
        contact: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
        quote: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0), updateMany: vi.fn(async () => ({ count: 0 })) },
        automation: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
        booking: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
        autopilotTask: { findFirst: vi.fn(async () => null), create: vi.fn(async () => ({ id: 't1' })), count: vi.fn(async () => 0) },
      },
    } as never;

    const oversight = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 1,
        reason: 'ok',
      })),
    };

    const realBoundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => oversight) } as never,
    );
    const service = new (DelegationLoopService as unknown as new (...args: unknown[]) => DelegationLoopService)(
      prisma,
      oversight,
      { upsert: vi.fn(async () => undefined) },
      { log: vi.fn(async () => undefined) },
      { send: vi.fn(async () => undefined) },
      { emit: vi.fn() },
      { logEvent: vi.fn(async () => undefined) },
      null,
      { get: vi.fn(() => null) },
      realBoundary,
    ) as DelegationLoopService & {
      proposeLoopRun?: (businessId: string, loopId: string, userId: string) => Promise<{ actionId: string }>;
      runLoop: (businessId: string, loopId: string, actionId?: string) => Promise<{ status: string }>;
    };

    expect(typeof service.proposeLoopRun).toBe('function');

    // 1. Propose -> approve via real recordEvidence -> run succeeds
    const proposed1 = await service.proposeLoopRun!('biz-1', loopState.id, 'usr_requester');
    await realBoundary.recordEvidence('biz-1', proposed1.actionId, 'usr_owner');
    const ran = await service.runLoop('biz-1', loopState.id, proposed1.actionId);
    expect(ran.status).toBe('completed');

    // 2. Propose -> approve -> mutate config via updateLoop -> voids standing approval (SUPERSEDED)
    //    and runLoop answers clean 409 ConflictException (R5B-S1 / R5B-C5)
    const proposed2 = await service.proposeLoopRun!('biz-1', loopState.id, 'usr_requester');
    await realBoundary.recordEvidence('biz-1', proposed2.actionId, 'usr_owner');
    await service.updateLoop('biz-1', loopState.id, { config: { archiveDraftsDays: 1, flagDuplicates: false } });
    expect(proposals.get(proposed2.actionId)?.status).toBe('SUPERSEDED');

    await expect(service.runLoop('biz-1', loopState.id, proposed2.actionId)).rejects.toThrow(ConflictException);
  });

  it('DelegationLoopService.processMomentumSweeps routes runDailySweep through KeyActionBoundaryService', async () => {
    const runDailySweep = vi.fn(async () => ({ contactsProcessed: 3, recommendationsGenerated: 2 }));
    const boundary = makeDenyingBoundary();
    const prisma = {
      client: {
        business: { findMany: vi.fn(async () => [{ id: 'biz-1', timezone: 'UTC' }]) },
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      },
    } as never;
    const service = new (DelegationLoopService as unknown as new (...args: unknown[]) => DelegationLoopService)(
      prisma,
      { evaluate: vi.fn() },
      { upsert: vi.fn() },
      { log: vi.fn() },
      { send: vi.fn() },
      { emit: vi.fn() },
      { logEvent: vi.fn() },
      { runDailySweep },
      { get: vi.fn(() => null) },
      boundary,
    ) as unknown as {
      getLocalHourAndDate: () => { hour: number; dateKey: string };
      processMomentumSweeps: () => Promise<void>;
    };
    service.getLocalHourAndDate = () => ({ hour: 6, dateKey: '2026-11-30' });

    await service.processMomentumSweeps();
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledWith(
      'biz-1',
      'proactive_momentum_sweep',
      expect.objectContaining({ dateKey: '2026-11-30' }),
      expect.objectContaining({ surface: 'PRO_AUTO_MONITOR' }),
      expect.any(Function),
    );
    expect(runDailySweep).not.toHaveBeenCalled();
  });

  it('KeyCortexDigestService.sendDigest never delivers without boundary clearance and returns {success:false} on refusal (D-385 R4 / R5B-C10)', async () => {
    const sendBroadcast = vi.fn(async () => ({ success: true, contentId: 'bc_1' }));
    const sendEmail = vi.fn(async () => ({ id: 'mail_1' }));
    const boundary = makeDenyingBoundary();
    const prisma = {
      client: {
        membership: {
          findMany: vi.fn(async () => [
            {
              userId: 'usr_owner',
              role: 'OWNER',
              user: { id: 'usr_owner', email: 'owner@biz1.test', deletedAt: null, bannedAt: null },
            },
          ]),
        },
      },
    };
    const service = new (KeyCortexDigestService as unknown as new (...args: unknown[]) => KeyCortexDigestService)(
      { getMentalModel: vi.fn(async () => null) },
      { generateBusinessReport: vi.fn(async () => null) },
      { retrieveContext: vi.fn(async () => []) },
      { sendBroadcast },
      boundary,
      prisma,
      { sendTransactional: sendEmail },
    );

    const digest = {
      businessId: 'biz-1',
      period: 'daily' as const,
      generatedAt: new Date('2026-11-30T12:00:00.000Z'),
      summary: 'Daily summary',
      highlights: [],
      alerts: [],
      opportunities: [],
      actions: [],
    };
    const result = await service.sendDigest('biz-1', digest, 'email');
    expect(result.success).toBe(false);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendBroadcast).not.toHaveBeenCalled();
  });

  it('ProAutoMonitorService routes autoExecuteToolForMonitoring through boundary using the real suggestedTool (tier-1 tools auto-run at level 2)', async () => {
    const autoExec = vi.fn(async () => ({ success: true }));
    const boundary = makeDenyingBoundary();
    const prisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
        business: { findUnique: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
        membership: { findFirst: vi.fn(async () => ({ userId: 'usr_owner' })) },
        invoice: {
          findFirst: vi.fn(async () => ({
            id: 'inv_1',
            invoiceNumber: 'INV-1',
            contactId: 'c_1',
            total: 200,
            dueDate: new Date(Date.now() - 86_400_000 * 5),
          })),
        },
      },
    } as never;
    const service = new (ProAutoMonitorService as unknown as new (...args: unknown[]) => ProAutoMonitorService)(
      prisma,
      { getSnapshot: vi.fn(async () => ({})) },
      { evaluate: vi.fn(async () => ({ allowed: true, tier: 1 })) },
      { logToolExecution: vi.fn(async () => undefined) },
      { autoExecuteToolForMonitoring: autoExec },
      undefined,
      undefined,
      boundary,
    );

    await service.escalateInsights(
      'biz-1',
      [
        {
          id: 'ins_1',
          category: 'overdue_invoices',
          severity: 'warning',
          title: 'Overdue invoice',
          description: 'Invoice inv_1 is overdue',
          module: 'commerce',
          timestamp: '2026-11-30T12:00:00.000Z',
          riskTier: 1,
          suggestedTool: 'draft_payment_reminder',
          suggestedAction: 'Draft payment reminder',
        },
      ],
      { mode: 'pro_auto', maxAutoTier: 1, autonomyLevel: 2, dailyActionLimit: 100 } as never,
    );
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledWith(
      'biz-1',
      'pro_auto_monitor_write',
      expect.objectContaining({ toolName: 'draft_payment_reminder', category: 'overdue_invoices' }),
      expect.objectContaining({ surface: 'PRO_AUTO_MONITOR', policyToolName: 'draft_payment_reminder' }),
      expect.any(Function),
    );
    expect(autoExec).not.toHaveBeenCalled();

    // Real boundary + real AiOversightService.evaluate with autonomyLevel=2 (pro_auto, maxAutoTier=1):
    // evaluating the real tier-1 tool 'draft_payment_reminder' MUST admit (NOT fall back to tier 2 and refuse!).
    const realOversight = new AiOversightService(
      {
        client: {
          autopilotSettings: {
            findUnique: vi.fn(async () => ({
              businessId: 'biz-1',
              autonomyLevel: 2,
              blockedTools: [],
              approvedTools: [],
              approvalTimeoutHours: 24,
            })),
          },
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const realBoundary = new KeyActionBoundaryService(
      {
        client: {
          businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
          user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
          business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
          membership: { findUnique: vi.fn(async () => ({ id: 'm1', role: 'OWNER', maxApprovalTier: 4, permissionScopes: null })) },
        },
      } as never,
      { get: vi.fn(() => realOversight) } as never,
    ) as unknown as GovernedBoundaryApi;

    expect(typeof realBoundary.admitGovernedEffect).toBe('function');
    const admitted = await realBoundary.admitGovernedEffect(
      'biz-1',
      'pro_auto_monitor_write',
      { toolName: 'draft_payment_reminder', category: 'overdue_invoices' },
      { surface: 'PRO_AUTO_MONITOR', principalUserId: 'usr_owner', policyToolName: 'draft_payment_reminder' },
      async () => 'auto-ran',
    );
    expect(admitted.result).toBe('auto-ran');
  });

  it('DriveIntakeOrchestrator.executePlan routes through boundary, refuses system plans with real effects even with missing/escalated/deleted AiApprovalItem, and never runs side effects when denied', async () => {
    const createInvoice = vi.fn(async () => ({ id: 'inv_1' }));
    const sendEmail = vi.fn(async () => undefined);
    const taskAssign = vi.fn(async () => undefined);
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const boundary = makeDenyingBoundary();
    const drivePlan = {
      intakeFileId: 'dif_1',
      documentType: 'invoice',
      summary: 'Create invoice',
      actions: [{ type: 'create_invoice', payload: { items: [], currency: 'TTD' } }],
    };
    const prisma = {
      client: {
        membership: {
          findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: { revenue: 'write' } })),
        },
        driveIntakeFile: {
          findFirst: vi.fn(async () => ({
            id: 'dif_1',
            businessId: 'biz-1',
            status: 'reviewing',
            name: 'inv.pdf',
            proposedActions: drivePlan,
          })),
          updateMany,
          update: vi.fn(async () => ({})),
        },
        aiApprovalItem: { findMany: vi.fn(async () => []) },
      },
    } as never;
    const service = new (DriveIntakeOrchestrator as unknown as new (...args: unknown[]) => DriveIntakeOrchestrator)(
      prisma,
      {} as never,
      {} as never,
      { send: sendEmail } as never,
      { resolveApproval: vi.fn() } as never,
      { createInvoice } as never,
      { transition: vi.fn(async () => undefined) } as never,
      { assertMemberMayApply: vi.fn(async () => undefined) } as never,
      { assignTask: taskAssign } as never,
      { recordPendingPayment: vi.fn(async () => ({ id: 'pay_1' })) } as never,
      boundary,
    );

    await expect(
      service.executePlan('biz-1', 'dif_1', 'usr_1', undefined, computeDrivePlanHash(drivePlan)),
    ).rejects.toThrow(ActionNotClearedError);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(createInvoice).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(taskAssign).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();

    // Real boundary: 'system' with create_invoice plan MUST be refused APPROVAL_REQUIRED even when
    // zero AiApprovalItems exist (deleted/escalated/absent item never opens clearance!).
    const realBoundary = new KeyActionBoundaryService(
      {
        client: {
          businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
          autopilotSettings: { findUnique: vi.fn(async () => ({ autonomyLevel: 5, blockedTools: [] })) },
        },
      } as never,
      { get: vi.fn(() => null) } as never,
    );
    const serviceWithRealBoundary = new (DriveIntakeOrchestrator as unknown as new (...args: unknown[]) => DriveIntakeOrchestrator)(
      prisma,
      {} as never,
      {} as never,
      { send: sendEmail } as never,
      { resolveApproval: vi.fn() } as never,
      { createInvoice } as never,
      { transition: vi.fn(async () => undefined) } as never,
      { assertMemberMayApply: vi.fn(async () => undefined) } as never,
      { assignTask: taskAssign } as never,
      { recordPendingPayment: vi.fn(async () => ({ id: 'pay_1' })) } as never,
      realBoundary,
    );
    await expect(serviceWithRealBoundary.executePlan('biz-1', 'dif_1', 'system')).rejects.toMatchObject({
      code: 'APPROVAL_REQUIRED',
    });
    expect(createInvoice).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('MessageIntakeController enforces ModuleScopeGuard and MessageIntakeOrchestrator.executePlan runs zero side effects without boundary clearance', async () => {
    const classGuards = Reflect.getMetadata(GUARDS_METADATA, MessageIntakeController) as unknown[] | undefined;
    expect(classGuards ?? []).toContain(ModuleScopeGuard);
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, MessageIntakeController.prototype.list)).toEqual({
      module: 'crm',
      minLevel: 'read',
    });

    const sendReply = vi.fn(async () => ({ success: true }));
    const createCommand = vi.fn(async () => undefined);
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const boundary = makeDenyingBoundary();
    const prisma = {
      client: {
        messageIntake: {
          findFirst: vi.fn(async () => ({
            id: 'mi_1',
            businessId: 'biz-1',
            status: 'reviewing',
            sourceChannel: 'email',
            from: 'cust@example.com',
            contactId: 'cnt_1',
            body: 'Hello',
            proposedActions: {
              intakeId: 'mi_1',
              summary: 'Reply',
              intentType: 'inquiry',
              actions: [{ type: 'send_reply', payload: { channel: 'email', body: 'Hi' } }],
            },
          })),
          updateMany,
          update: vi.fn(async () => ({})),
        },
        aiApprovalItem: { findMany: vi.fn(async () => []) },
      },
    } as never;
    const service = new (MessageIntakeOrchestrator as unknown as new (...args: unknown[]) => MessageIntakeOrchestrator)(
      prisma,
      {} as never,
      {} as never,
      { resolveApproval: vi.fn() } as never,
      {} as never,
      {} as never,
      { createCommand } as never,
      {} as never,
      { sendMessage: sendReply } as never,
      {} as never,
      boundary,
    );

    await expect(service.executePlan('biz-1', 'mi_1', 'usr_1')).rejects.toThrow(ActionNotClearedError);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(sendReply).not.toHaveBeenCalled();
    expect(createCommand).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('IngestionOrchestrator.execute never runs keyInboxActionExecutor without boundary clearance and consistently refuses system message auto-execute', async () => {
    const execAction = vi.fn(async () => ({ success: true, actionType: 'send_reply' }));
    const boundary = makeDenyingBoundary();
    const itemRow = {
      id: 'ing_1',
      businessId: 'biz-1',
      sourceType: 'email',
      status: 'reviewing',
      proposedActions: [{ type: 'send_reply', label: 'Reply', confidence: 0.9 }],
      extractedData: { _keyInboxThreadId: 'th_1', _keyInboxMessageId: 'msg_1' },
    };
    const prisma = {
      client: {
        ingestionItem: {
          findUnique: vi.fn(async () => itemRow),
          update: vi.fn(async () => ({ ...itemRow, status: 'approved' })),
        },
      },
    } as never;
    const service = new (IngestionOrchestrator as unknown as new (...args: unknown[]) => IngestionOrchestrator)(
      prisma,
      {} as never,
      { resolveApproval: vi.fn() } as never,
      {} as never,
      {} as never,
      { execute: execAction } as never,
      boundary,
    );

    await expect(
      service.execute('ing_1', 'usr_1', service.computePlanHash(itemRow.proposedActions)),
    ).rejects.toThrow(ActionNotClearedError);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(execAction).not.toHaveBeenCalled();

    // Real boundary: 'system' message auto-execute is consistently refused APPROVAL_REQUIRED
    const realBoundary = new KeyActionBoundaryService(
      {
        client: {
          businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
          autopilotSettings: { findUnique: vi.fn(async () => ({ autonomyLevel: 5, blockedTools: [] })) },
        },
      } as never,
      { get: vi.fn(() => null) } as never,
    );
    const serviceWithRealBoundary = new (IngestionOrchestrator as unknown as new (...args: unknown[]) => IngestionOrchestrator)(
      prisma,
      {} as never,
      { resolveApproval: vi.fn() } as never,
      {} as never,
      {} as never,
      { execute: execAction } as never,
      realBoundary,
    );
    await expect(serviceWithRealBoundary.execute('ing_1', 'system')).rejects.toMatchObject({
      code: 'APPROVAL_REQUIRED',
    });
    expect(execAction).not.toHaveBeenCalled();
  });

  it('AiOversightService.escalateStaleApprovals never auto-approves stale items without a human clearer', async () => {
    const itemUpdates: Array<Record<string, unknown>> = [];
    const planStepUpdates: Array<Record<string, unknown>> = [];
    const prisma = {
      client: {
        aiApprovalItem: {
          findMany: vi.fn(async () => [
            {
              id: 'stale_1',
              businessId: 'biz-1',
              status: 'pending',
              riskTier: 1,
              planStepId: 'step_1',
              createdAt: new Date(Date.now() - 86_400_000 * 3),
            },
          ]),
          update: vi.fn(async (args: Record<string, unknown>) => {
            itemUpdates.push(args);
            return {};
          }),
        },
        autopilotSettings: {
          findUnique: vi.fn(async () => ({
            businessId: 'biz-1',
            autonomyLevel: 5,
            approvalTimeoutHours: 24,
          })),
        },
        aiPlanStep: {
          update: vi.fn(async (args: Record<string, unknown>) => {
            planStepUpdates.push(args);
            return {};
          }),
        },
      },
    } as never;

    const service = new (AiOversightService as unknown as new (...args: unknown[]) => AiOversightService)(
      prisma,
      { emit: vi.fn() },
    );
    await service.escalateStaleApprovals('biz-1');

    expect(itemUpdates).toHaveLength(1);
    const data = itemUpdates[0].data as Record<string, unknown>;
    expect(data.status).toBe('escalated');
    expect(data.status).not.toBe('approved');
    expect(planStepUpdates).toHaveLength(0);
  });

  it('CommerceController.sendQuoteFollowUp routes through KeyActionBoundaryService and never runs markQuoteFollowedUp when denied', async () => {
    const markQuoteFollowedUp = vi.fn(async () => ({ id: 'q_1', status: 'SENT', contact: null }));
    const approvalUpdateMany = vi.fn(async () => ({ count: 1 }));
    const boundary = makeDenyingBoundary();
    const ctrl = new (CommerceController as unknown as new (...args: unknown[]) => CommerceController)(
      { markQuoteFollowedUp },
      undefined,
      undefined,
      undefined,
      { client: { aiApprovalItem: { findMany: vi.fn(async () => []), updateMany: approvalUpdateMany } } },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      boundary,
    );

    await expect(
      ctrl.sendQuoteFollowUp('biz-1', 'q_1', { user: { id: 'usr_1', role: 'USER' } } as never),
    ).rejects.toThrow(ForbiddenException);
    expect(boundary.admitGovernedEffect).toHaveBeenCalledTimes(1);
    expect(markQuoteFollowedUp).not.toHaveBeenCalled();
    expect(approvalUpdateMany).not.toHaveBeenCalled();
  });

  it('Real-boundary human manual routes succeed even when KEY_DISABLED=true, globalKillSwitch=true, or KEY is in advisory/restricted mode, while refusing unauthorized principals', async () => {
    process.env.KEY_DISABLED = 'true';
    let memberScope: Record<string, string> | null = { revenue: 'write', crm: 'write', operations: 'write' };
    let memberExists = true;

    const boundaryPrisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: true })) },
        autopilotSettings: { findUnique: vi.fn(async () => ({ autonomyLevel: 0, blockedTools: [] })) },
        user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
        business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
        membership: {
          findUnique: vi.fn(async () =>
            memberExists
              ? { id: 'mem_staff', role: 'STAFF', maxApprovalTier: 0, permissionScopes: memberScope }
              : null,
          ),
        },
      },
    } as never;

    const advisoryOversight = {
      evaluate: vi.fn(async () => ({
        allowed: false,
        requiresQuickConfirm: false,
        requiresFormalApproval: true,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'AI is in advisory mode',
      })),
    };

    const realBoundary = new KeyActionBoundaryService(
      boundaryPrisma,
      { get: vi.fn(() => advisoryOversight) } as never,
    );

    // 1. Human quote follow-up (STAFF with revenue:write, schema default maxApprovalTier=0) succeeds
    //    even with KEY_DISABLED=true, globalKillSwitch=true, and advisory mode!
    const markQuoteFollowedUp = vi.fn(async () => ({ id: 'q_1', status: 'SENT', contact: null }));
    const ctrl = new (CommerceController as unknown as new (...args: unknown[]) => CommerceController)(
      { markQuoteFollowedUp },
      undefined,
      undefined,
      undefined,
      { client: { aiApprovalItem: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })) } } },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      realBoundary,
    );
    const quoteRes = await ctrl.sendQuoteFollowUp('biz-1', 'q_1', { user: { id: 'usr_staff', role: 'USER' } } as never);
    expect(quoteRes).toMatchObject({ success: true });
    expect(markQuoteFollowedUp).toHaveBeenCalledTimes(1);

    // 2. Human Drive intake approve succeeds with real boundary under KEY_DISABLED + killSwitch + advisory
    const recordPendingPayment = vi.fn(async () => ({ id: 'pay_1' }));
    const driveReceiptPlan = {
      intakeFileId: 'dif_1',
      documentType: 'receipt',
      summary: 'Record payment',
      actions: [{ type: 'record_payment', payload: { invoiceId: 'inv_1', amount: 50, method: 'cash' } }],
    };
    const driveService = new (DriveIntakeOrchestrator as unknown as new (...args: unknown[]) => DriveIntakeOrchestrator)(
      {
        client: {
          membership: { findUnique: vi.fn(async () => ({ role: 'STAFF', permissionScopes: { revenue: 'write' } })) },
          driveIntakeFile: {
            findFirst: vi.fn(async () => ({
              id: 'dif_1',
              businessId: 'biz-1',
              status: 'reviewing',
              name: 'rec.pdf',
              proposedActions: driveReceiptPlan,
            })),
            updateMany: vi.fn(async () => ({ count: 1 })),
            update: vi.fn(async () => ({})),
          },
          aiApprovalItem: { findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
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
    const driveRes = await driveService.executePlan(
      'biz-1',
      'dif_1',
      'usr_staff',
      undefined,
      computeDrivePlanHash(driveReceiptPlan),
    );
    expect(driveRes.success).toBe(true);
    expect(recordPendingPayment).toHaveBeenCalledTimes(1);

    // 3. Human Message intake approve succeeds with real boundary under KEY_DISABLED + killSwitch + advisory
    const sendMessage = vi.fn(async () => ({ success: true }));
    const msgService = new (MessageIntakeOrchestrator as unknown as new (...args: unknown[]) => MessageIntakeOrchestrator)(
      {
        client: {
          messageIntake: {
            findFirst: vi.fn(async () => ({
              id: 'mi_1',
              businessId: 'biz-1',
              status: 'reviewing',
              sourceChannel: 'email',
              from: 'a@b.com',
              contactId: 'cnt_1',
              intentType: 'inquiry',
              proposedActions: {
                intakeId: 'mi_1',
                summary: 'Reply',
                intentType: 'inquiry',
                actions: [{ type: 'send_reply', payload: { channel: 'email', body: 'Hello' } }],
              },
            })),
            updateMany: vi.fn(async () => ({ count: 1 })),
            update: vi.fn(async () => ({})),
          },
          aiApprovalItem: { findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
        },
      } as never,
      {} as never,
      {} as never,
      { resolveApproval: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { sendMessage } as never,
      { recordEvent: vi.fn(async () => undefined) } as never,
      realBoundary,
    );
    const msgRes = await msgService.executePlan('biz-1', 'mi_1', 'usr_staff');
    expect(msgRes.success).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);

    // 4. Unauthorized human (lacking module write scope or non-member) IS refused by the real boundary!
    memberScope = { crm: 'read' };
    await expect(msgService.executePlan('biz-1', 'mi_1', 'usr_staff')).rejects.toThrow(ActionNotClearedError);

    memberExists = false;
    await expect(
      ctrl.sendQuoteFollowUp('biz-1', 'q_1', { user: { id: 'usr_outsider', role: 'USER' } } as never),
    ).rejects.toThrow(ForbiddenException);
  });

  it('KeyActionBoundaryService.admitGovernedEffect enforces KEY_DISABLED, killSwitch, untrusted surface, principal authority, and single-use actionId evidence', async () => {
    const envApi = actionEnvelope as Record<string, unknown>;
    expect(typeof envApi.buildGovernedEffectEnvelope).toBe('function');
    expect(typeof envApi.fingerprintGovernedEffectEnvelope).toBe('function');

    const effectFn = vi.fn(async () => 'ran');
    let killSwitch = false;
    let proposalRow: Record<string, unknown> | null = null;
    let memberExists = true;

    const claimedKeys = new Set<string>();
    const tx = {
      businessAutonomyProfile: {
        findUnique: vi.fn(async () => ({ globalKillSwitch: killSwitch })),
      },
      user: {
        findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })),
      },
      business: {
        findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })),
      },
      membership: {
        findUnique: vi.fn(async () =>
          memberExists ? { id: 'm_1', role: 'OWNER', maxApprovalTier: 4, permissionScopes: null } : null,
        ),
      },
      idempotencyKey: {
        create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
          const k = `${data.businessId}:${data.idempotencyKey}`;
          if (claimedKeys.has(k)) {
            const dup = new Error('Unique constraint failed') as Error & { code?: string };
            dup.code = 'P2002';
            throw dup;
          }
          claimedKeys.add(k);
          return data;
        }),
      },
      keyActionProposal: {
        findFirst: vi.fn(async () => proposalRow),
        updateMany: vi.fn(async () => {
          if (proposalRow && proposalRow.status === 'APPROVED') {
            proposalRow = { ...proposalRow, status: 'EXECUTED' };
            return { count: 1 };
          }
          return { count: 0 };
        }),
      },
      autopilotSettings: {
        findUnique: vi.fn(async () => ({ autonomyLevel: 1, blockedTools: [] })),
      },
    };
    const prisma = {
      client: {
        ...tx,
        $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      },
    } as never;

    const oversight = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 3,
        reason: 'ok',
      })),
    } as never;

    const boundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => oversight) } as never,
    ) as unknown as GovernedBoundaryApi;
    expect(typeof boundary.admitGovernedEffect).toBe('function');

    // 1. KEY_DISABLED=true refuses with 503
    process.env.KEY_DISABLED = 'true';
    await expect(
      boundary.admitGovernedEffect('biz-1', 'phone_voice_outbound_call', { to: '+12125551234' }, { surface: 'PROPOSAL', principalUserId: 'usr_owner' }, effectFn),
    ).rejects.toThrow(ServiceUnavailableException);
    delete process.env.KEY_DISABLED;

    // 2. Per-business kill switch refuses with KILL_SWITCH_ACTIVE
    killSwitch = true;
    await expect(
      boundary.admitGovernedEffect('biz-1', 'phone_voice_outbound_call', { to: '+12125551234' }, { surface: 'PROPOSAL', principalUserId: 'usr_owner' }, effectFn),
    ).rejects.toMatchObject({ code: 'KILL_SWITCH_ACTIVE' });
    killSwitch = false;

    // 3. Untrusted surface refuses with UNTRUSTED_TENANT_BINDING
    await expect(
      boundary.admitGovernedEffect('biz-1', 'phone_voice_outbound_call', { to: '+12125551234' }, { surface: 'PHONE_STREAM', principalUserId: 'usr_owner' }, effectFn),
    ).rejects.toMatchObject({ code: 'UNTRUSTED_TENANT_BINDING' });

    // 4. Non-member refuses with PRINCIPAL_NOT_AUTHORIZED
    memberExists = false;
    await expect(
      boundary.admitGovernedEffect('biz-1', 'phone_voice_outbound_call', { to: '+12125551234' }, { surface: 'PROPOSAL', principalUserId: 'usr_outsider' }, effectFn),
    ).rejects.toMatchObject({ code: 'PRINCIPAL_NOT_AUTHORIZED' });
    memberExists = true;

    // 5. Missing approval refuses with APPROVAL_REQUIRED
    await expect(
      boundary.admitGovernedEffect('biz-1', 'phone_voice_outbound_call', { to: '+12125551234' }, { surface: 'PROPOSAL', principalUserId: 'usr_owner' }, effectFn),
    ).rejects.toMatchObject({ code: 'APPROVAL_REQUIRED' });

    const buildEnv = envApi.buildGovernedEffectEnvelope as (i: Record<string, unknown>) => unknown;
    const fpEnv = envApi.fingerprintGovernedEffectEnvelope as (e: unknown) => string;
    const validFingerprint = fpEnv(
      buildEnv({
        businessId: 'biz-1',
        capability: 'phone_voice_outbound_call',
        rawArgs: { to: '+12125551234', purpose: 'Reminder' },
      }),
    );

    // 6. Expired evidence refuses
    proposalRow = {
      id: 'prop_2',
      businessId: 'biz-1',
      status: 'APPROVED',
      capabilityName: 'phone_voice_outbound_call',
      actionFingerprint: validFingerprint,
      approvedBy: 'usr_owner',
      evidenceExpiresAt: new Date(Date.now() - 10_000),
      controlEvidence: {
        v: 1,
        kind: 'APPROVAL',
        fingerprint: validFingerprint,
        principalUserId: 'usr_owner',
        issuedAt: new Date(Date.now() - 20_000).toISOString(),
        expiresAt: new Date(Date.now() - 10_000).toISOString(),
        assumptions: { basis: 'membership', membershipId: 'm_1', approvalTier: 4 },
      },
    };
    await expect(
      boundary.admitGovernedEffect(
        'biz-1',
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Reminder' },
        { surface: 'PROPOSAL', principalUserId: 'usr_owner', actionId: 'prop_2' },
        effectFn,
      ),
    ).rejects.toMatchObject({ code: 'CONTROL_EVIDENCE_EXPIRED' });

    // 7. beforeClaim refusal (e.g. 429 or Twilio not configured) does NOT consume APPROVED status!
    proposalRow = {
      id: 'prop_3',
      businessId: 'biz-1',
      status: 'APPROVED',
      capabilityName: 'phone_voice_outbound_call',
      actionFingerprint: validFingerprint,
      approvedBy: 'usr_owner',
      evidenceExpiresAt: new Date(Date.now() + 60_000),
      controlEvidence: {
        v: 1,
        kind: 'APPROVAL',
        fingerprint: validFingerprint,
        principalUserId: 'usr_owner',
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        assumptions: { basis: 'membership', membershipId: 'm_1', approvalTier: 4 },
      },
    };
    await expect(
      boundary.admitGovernedEffect(
        'biz-1',
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Reminder' },
        {
          surface: 'PROPOSAL',
          principalUserId: 'usr_owner',
          actionId: 'prop_3',
          beforeClaim: async () => {
            throw new ServiceUnavailableException('Twilio not configured');
          },
        },
        effectFn,
      ),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(proposalRow.status).toBe('APPROVED');
    expect(effectFn).not.toHaveBeenCalled();

    // 8. Retry succeeds once and consumes APPROVED -> EXECUTED; replay is refused
    const cleared = await boundary.admitGovernedEffect(
      'biz-1',
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Reminder' },
      { surface: 'PROPOSAL', principalUserId: 'usr_owner', actionId: 'prop_3' },
      effectFn,
    );
    expect(cleared.result).toBe('ran');
    expect(effectFn).toHaveBeenCalledTimes(1);
    expect(proposalRow.status).toBe('EXECUTED');

    await expect(
      boundary.admitGovernedEffect(
        'biz-1',
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Reminder' },
        { surface: 'PROPOSAL', principalUserId: 'usr_owner', actionId: 'prop_3' },
        effectFn,
      ),
    ).rejects.toMatchObject({ code: 'APPROVAL_REQUIRED' });
  });
});
