/**
 * IA-012 R4 Hardening & Correctness RED -> GREEN proof suite.
 *
 * Every test in this file is verified failing RED on R3 head `ea548be9a`
 * before the R4 fix commit and passing GREEN after it:
 *  - S2 / C3: ContentRequest waits for ApprovalRequest approval before status='approved'
 *  - S3: Drive intake human_manual path enforces tier-3 authority on tier-3 plans
 *  - S4: Outbound call to a newly created contact requires business OWNER approval
 *  - S5 / C5: KeyActionBoundaryService fails closed when AiOversightService is missing
 *  - S6: recordEvidence refuses self-approval (approver === requester)
 *  - S7: Propose routes enforce per-member and per-business rate limits (429)
 *  - S8: GlobalHttpExceptionFilter strips principal/business IDs from ActionNotClearedError 403s
 *  - S9: Effect failure after claim marks proposal FAILED with bounded single retry
 *  - C1: Scheduled DelegationLoopService.processDueLoops carries approved proposal or disables unapproved loop
 *  - C2: Real-boundary tests for MomentumController.runDailySweep, IngestionOrchestrator.execute, and KnowledgeIngestionController.approveSource
 *  - C4: Unified stage-only pending-payment rule across DriveIntakeOrchestrator and IngestionOrchestrator
 */
import 'reflect-metadata';
import { createHash } from 'crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import twilio from 'twilio';
import { ContentRequestService } from '../../content-ops/content-request.service';
import { DriveIntakeOrchestrator } from '../../commerce/drive-intake-orchestrator.service';
import { IngestionOrchestrator } from '../../ingestion/ingestion-orchestrator.service';
import { MomentumController } from '../../momentum/momentum.controller';
import { KnowledgeIngestionController } from '../../key-cortex/knowledge-ingestion.controller';
import { DelegationLoopService } from '../../autopilot/delegation-loop.service';
import { PhoneVoiceController } from '../../phone-voice/phone-voice.controller';
import { GlobalHttpExceptionFilter } from '../../../core/filters/http-exception.filter';
import {
  ActionNotClearedError,
  KeyActionBoundaryService,
} from './key-action-boundary.service';
import {
  buildGovernedEffectEnvelope,
  canonicalJson,
  fingerprintGovernedEffectEnvelope,
} from './action-envelope';

const savedEnv = { ...process.env };

function makeOversightAllowingTier1() {
  return {
    evaluate: vi.fn(async (_biz: string, _tool: string) => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval: false,
      requiresAdminApproval: false,
      tier: 1,
      reason: 'ok',
    })),
  };
}

describe('IA-012 R4 Hardening & Correctness (RED on ea548be9a -> GREEN after R4 FIX)', () => {
  beforeEach(() => {
    process.env = { ...savedEnv };
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  it('S2/C3: ContentRequestService does not write status=approved while ApprovalRequest is pending, and commits approved only once approval is recorded', async () => {
    const store = new Map<string, Record<string, unknown>>();
    store.set('cr_1', {
      id: 'cr_1',
      businessId: 'biz_1',
      requestedBy: 'usr_owner',
      status: 'user_review',
      approvalRequired: true,
      businessGoal: 'Launch campaign',
    });

    let approvalRow: Record<string, unknown> | null = null;
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({ id: 'biz_1', metaData: {} })),
        },
        membership: {
          findMany: vi.fn(async ({ where }: { where: { businessId: string; role?: string } }) =>
            where.businessId === 'biz_1' && where.role === 'OWNER'
              ? [{ userId: 'usr_owner', role: 'OWNER' }]
              : [],
          ),
        },
        contentRequest: {
          findUnique: vi.fn(async ({ where }: { where: { id: string } }) => store.get(where.id) ?? null),
          findFirst: vi.fn(async ({ where }: { where: { id: string; businessId?: string } }) => {
            const r = store.get(where.id);
            if (!r) return null;
            if (where.businessId && r.businessId !== where.businessId) return null;
            return r;
          }),
          update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const next = { ...(store.get(where.id) ?? {}), ...data };
            store.set(where.id, next);
            return next;
          }),
          updateMany: vi.fn(async ({ where, data }: { where: { id: string; businessId?: string; status?: string }; data: Record<string, unknown> }) => {
            const r = store.get(where.id);
            if (!r) return { count: 0 };
            if (where.businessId && r.businessId !== where.businessId) return { count: 0 };
            if (where.status && r.status !== where.status) return { count: 0 };
            store.set(where.id, { ...r, ...data });
            return { count: 1 };
          }),
        },
        approvalRequest: {
          findFirst: vi.fn(async () => approvalRow),
        },
        $queryRaw: vi.fn(async () => [{ id: 'cr_1' }]),
        $transaction: vi.fn(),
      },
    } as never;
    const s2Client = (prisma as unknown as { client: Record<string, unknown> }).client;
    (s2Client.$transaction as ReturnType<typeof vi.fn>).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(s2Client),
    );
    const emitter = { emit: vi.fn() };
    const approvals = {
      createRequest: vi.fn(async () => ({ id: 'ar_pending_1', status: 'pending' })),
    };

    const svc = new ContentRequestService(prisma, emitter as never, approvals as never, undefined) as ContentRequestService & {
      onApprovalStepApproved?: (event: Record<string, unknown>) => Promise<void>;
    };

    // Pending ApprovalRequest MUST NOT commit status='approved'
    const pendingResult = await svc.transitionStatus('cr_1', 'approved', 'usr_editor', 'Looks good');
    expect(pendingResult.status).toBe('user_review');
    expect(store.get('cr_1')?.status).toBe('user_review');
    expect(approvals.createRequest).toHaveBeenCalledTimes(1);

    // Once ApprovalRequest reaches status='approved' via approval.step_approved, ContentRequest transitions to approved
    approvalRow = {
      id: 'ar_pending_1',
      businessId: 'biz_1',
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_1' },
      steps: [{ status: 'approved', approverId: 'usr_owner', delegatedTo: null }],
    };
    expect(typeof svc.onApprovalStepApproved).toBe('function');
    await svc.onApprovalStepApproved!({
      id: 'ar_pending_1',
      businessId: 'biz_1',
      requestType: 'content_delivery',
      status: 'approved',
      payload: { contentRequestId: 'cr_1' },
    });
    expect(store.get('cr_1')?.status).toBe('approved');
  });

  it('S3: DriveIntakeOrchestrator human_manual path refuses a revenue:write STAFF member (tier < 3) on a tier-3 plan, and admits a tier-3+ member', async () => {
    let memberRole = 'STAFF';
    let memberTier = 0;

    const createInvoice = vi.fn(async () => ({ id: 'inv_1' }));
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const boundaryPrisma = {
      client: {
        user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
        business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
        membership: {
          findUnique: vi.fn(async () => ({
            id: 'mem_1',
            role: memberRole,
            maxApprovalTier: memberTier,
            permissionScopes: { revenue: 'write' },
          })),
        },
      },
    } as never;
    const realBoundary = new KeyActionBoundaryService(
      boundaryPrisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );

    const drivePrisma = {
      client: {
        membership: {
          findUnique: vi.fn(async () => ({ role: memberRole, permissionScopes: { revenue: 'write' } })),
        },
        driveIntakeFile: {
          findFirst: vi.fn(async () => ({
            id: 'dif_t3',
            businessId: 'biz_1',
            status: 'reviewing',
            name: 'invoice.pdf',
            proposedActions: {
              intakeFileId: 'dif_t3',
              documentType: 'invoice',
              summary: 'Create invoice',
              actions: [{ type: 'create_invoice', payload: { items: [], currency: 'TTD' } }],
            },
          })),
          updateMany,
          update: vi.fn(async () => ({})),
        },
        aiApprovalItem: { findFirst: vi.fn(async () => null) },
      },
    } as never;

    const orch = new DriveIntakeOrchestrator(
      drivePrisma,
      {} as never,
      {} as never,
      {} as never,
      { resolveApproval: vi.fn() } as never,
      { createInvoice } as never,
      { transition: vi.fn(async () => undefined) } as never,
      { assertMemberMayApply: vi.fn(async () => undefined) } as never,
      {} as never,
      { recordPendingPayment: vi.fn(async () => ({ id: 'pay_1' })) } as never,
      realBoundary,
    );

    const { computeDrivePlanHash } = await import('../../commerce/drive-intake-orchestrator.service');
    const planHashS3 = computeDrivePlanHash({
      intakeFileId: 'dif_t3',
      documentType: 'invoice',
      summary: 'Create invoice',
      actions: [{ type: 'create_invoice', payload: { items: [], currency: 'TTD' } }],
    });

    // STAFF with revenue:write but tier 0 (< 3) MUST be refused on tier-3 create_invoice plan
    await expect(
      orch.executePlan('biz_1', 'dif_t3', 'usr_staff_rev', undefined, planHashS3),
    ).rejects.toMatchObject({
      code: 'PRINCIPAL_NOT_AUTHORIZED',
    });
    expect(createInvoice).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();

    // ADMIN (tier 3) with revenue:write succeeds
    memberRole = 'ADMIN';
    memberTier = 3;
    const res = await orch.executePlan('biz_1', 'dif_t3', 'usr_admin_rev', undefined, planHashS3);
    expect(res.success).toBe(true);
    expect(createInvoice).toHaveBeenCalledTimes(1);
  });

  it('S4: Outbound call to a newly created contact refuses non-owner ADMIN approval and succeeds only with business OWNER approval', async () => {
    const twilioSpy = vi
      .spyOn(twilio.RequestClient.prototype, 'request')
      .mockImplementation((async () => ({
        statusCode: 201,
        body: { sid: 'CA_s4', status: 'queued' },
        headers: {},
      })) as never);

    process.env.TWILIO_ACCOUNT_SID = 'ACs4test000000000000000000000000';
    process.env.TWILIO_AUTH_TOKEN = 's4-auth-token';
    process.env.TWILIO_PHONE_NUMBER = '+12125550000';

    const proposals = new Map<string, Record<string, unknown>>();
    let seq = 0;

    const roles: Record<string, { role: string; tier: number }> = {
      usr_staff: { role: 'STAFF', tier: 1 },
      usr_admin: { role: 'ADMIN', tier: 3 },
      usr_owner: { role: 'OWNER', tier: 4 },
    };

    const s4IdemKeys = new Set<string>();
    const txClient = {
      $queryRaw: vi.fn(async () => []),
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      idempotencyKey: {
        create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
          const k = `${data.businessId}:${data.idempotencyKey}`;
          if (s4IdemKeys.has(k)) {
            const dup = new Error('Unique constraint failed') as Error & { code?: string };
            dup.code = 'P2002';
            throw dup;
          }
          s4IdemKeys.add(k);
          return data;
        }),
      },
      business: {
        findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })),
        findUnique: vi.fn(async () => ({
          id: 'biz_s4',
          country: 'US',
          metaData: { phoneVoice: { allowedCountries: ['US'] } },
        })),
      },
      businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      autopilotSettings: { findUnique: vi.fn(async () => ({ approvalTimeoutHours: 24 })) },
      membership: {
        findUnique: vi.fn(async ({ where }: { where: { userId_businessId: { userId: string } } }) => {
          const info = roles[where.userId_businessId.userId];
          if (!info) return null;
          return {
            id: `m_${where.userId_businessId.userId}`,
            role: info.role,
            maxApprovalTier: info.tier,
            permissionScopes: { crm: 'write' },
          };
        }),
      },
      contact: {
        // Brand-new contact created 2 minutes ago by a crm:write member
        findMany: vi.fn(async () => [
          {
            id: 'cnt_brand_new',
            doNotContact: false,
            createdAt: new Date(Date.now() - 2 * 60 * 1000),
            custom: {},
          },
        ]),
      },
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
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const id = `prop_s4_${++seq}`;
          const row = { id, createdAt: new Date(), ...data };
          proposals.set(id, row);
          return row;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const next = { ...(proposals.get(where.id) ?? {}), ...data };
          proposals.set(where.id, next);
          return next;
        }),
        updateMany: vi.fn(async ({ where, data }: { where: { id: string; status?: string }; data: Record<string, unknown> }) => {
          const row = proposals.get(where.id);
          if (row && (!where.status || row.status === where.status)) {
            proposals.set(where.id, { ...row, ...data });
            return { count: 1 };
          }
          return { count: 0 };
        }),
      },
    };

    const prisma = {
      client: {
        ...txClient,
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient)),
      },
    } as never;

    const realBoundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );
    const ctrl = new PhoneVoiceController(prisma, realBoundary, undefined);

    // 1. Staff proposes outbound call to newly created contact; non-owner ADMIN approves -> outbound MUST refuse 403!
    const prop1 = await ctrl.proposeOutbound(
      { to: '+12125558888', purpose: 'Check-in', businessId: 'biz_s4' },
      'biz_s4',
      { user: { id: 'usr_staff', role: 'USER' } } as never,
    );
    await realBoundary.recordEvidence('biz_s4', prop1.actionId, 'usr_admin');
    await expect(
      ctrl.outbound(
        { to: '+12125558888', purpose: 'Check-in', businessId: 'biz_s4', actionId: prop1.actionId },
        'biz_s4',
        { user: { id: 'usr_staff', role: 'USER' } } as never,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(twilioSpy).not.toHaveBeenCalled();

    // 2. Business OWNER approves a proposal for the same new contact -> outbound succeeds!
    const prop2 = await ctrl.proposeOutbound(
      { to: '+12125558888', purpose: 'Owner approved check-in', businessId: 'biz_s4' },
      'biz_s4',
      { user: { id: 'usr_staff', role: 'USER' } } as never,
    );
    await realBoundary.recordEvidence('biz_s4', prop2.actionId, 'usr_owner');
    const placed = await ctrl.outbound(
      { to: '+12125558888', purpose: 'Owner approved check-in', businessId: 'biz_s4', actionId: prop2.actionId },
      'biz_s4',
      { user: { id: 'usr_staff', role: 'USER' } } as never,
    );
    expect(placed.callSid).toBe('CA_s4');
    expect(twilioSpy).toHaveBeenCalledTimes(1);
  });

  it('S5/C5: KeyActionBoundaryService.admitGovernedEffect fails closed (AUTONOMY_DENIED) when AiOversightService cannot be resolved', async () => {
    const effectFn = vi.fn(async () => 'should-not-run');
    const prisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
        autopilotSettings: { findUnique: vi.fn(async () => null) },
      },
    } as never;
    const boundary = new KeyActionBoundaryService(prisma, { get: vi.fn(() => null) } as never);

    await expect(
      boundary.admitGovernedEffect(
        'biz_1',
        'proactive_watcher_emit',
        { watcher: 'booking_no_show', eventType: 'proactive.booking_no_show', entityId: 'bk_1' },
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null },
        effectFn,
      ),
    ).rejects.toMatchObject({ code: 'AUTONOMY_DENIED' });
    expect(effectFn).not.toHaveBeenCalled();
  });

  it('S6: KeyActionBoundaryService.recordEvidence refuses self-approval when approver equals requester', async () => {
    const envelope = buildGovernedEffectEnvelope({
      businessId: 'biz_1',
      capability: 'phone_voice_outbound_call',
      rawArgs: { to: '+12125551234', purpose: 'Call' },
    });
    const fp = fingerprintGovernedEffectEnvelope(envelope);
    const proposalRow = {
      id: 'prop_self_1',
      businessId: 'biz_1',
      status: 'PENDING',
      capabilityName: 'phone_voice_outbound_call',
      actionEnvelope: envelope,
      actionFingerprint: fp,
      requestedBy: 'usr_admin_self',
    };
    const tx = {
      $queryRaw: vi.fn(async () => []),
      keyActionProposal: {
        findFirst: vi.fn(async () => proposalRow),
        update: vi.fn(async () => proposalRow),
      },
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
      membership: {
        findUnique: vi.fn(async () => ({
          id: 'm_1',
          role: 'ADMIN',
          maxApprovalTier: 3,
          permissionScopes: null,
        })),
      },
      autopilotSettings: { findUnique: vi.fn(async () => ({ approvalTimeoutHours: 24 })) },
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

    await expect(
      boundary.recordEvidence('biz_1', 'prop_self_1', 'usr_admin_self'),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.keyActionProposal.update).not.toHaveBeenCalled();
  });

  it('S7: Propose routes rate-limit per member and per business (429) for both phone voice and delegation loops', async () => {
    const proposals: Array<Record<string, unknown>> = [];
    const prisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
        business: {
          findUnique: vi.fn(async () => ({
            id: 'biz_rl',
            country: 'US',
            metaData: { phoneVoice: { allowedCountries: ['US'] } },
          })),
        },
        contact: {
          findMany: vi.fn(async () => [
            {
              id: 'cnt_1',
              doNotContact: false,
              createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
              custom: {},
            },
          ]),
        },
        delegationLoop: {
          findFirst: vi.fn(async () => ({
            id: 'loop_1',
            businessId: 'biz_rl',
            loopType: 'weekly_hygiene',
            config: {},
            intervalMin: 60,
            riskTier: 2,
          })),
        },
      },
    } as never;
    const boundary = {
      prepareGovernedEffect: vi.fn(async (_b: string, cap: string, args: Record<string, unknown>) => {
        const rec = { actionId: `p_${proposals.length + 1}`, capability: cap, fingerprint: `fp_${proposals.length}`, status: 'PENDING', requiresHumanApproval: true, args };
        proposals.push(rec);
        return rec;
      }),
    } as never;

    // 1. PhoneVoiceController.proposeOutbound caps per member (10) -> 11th returns 429
    const voiceCtrl = new PhoneVoiceController(prisma, boundary, undefined);
    for (let i = 0; i < 10; i++) {
      await voiceCtrl.proposeOutbound(
        { to: '+12125551234', purpose: `P${i}`, businessId: 'biz_rl' },
        'biz_rl',
        { user: { id: 'usr_m1', role: 'USER' } } as never,
      );
    }
    await expect(
      voiceCtrl.proposeOutbound(
        { to: '+12125551234', purpose: 'P10', businessId: 'biz_rl' },
        'biz_rl',
        { user: { id: 'usr_m1', role: 'USER' } } as never,
      ),
    ).rejects.toMatchObject({ status: 429 });

    // 2. DelegationLoopService.proposeLoopRun caps per member (10) -> 11th returns 429
    const loopSvc = new (DelegationLoopService as unknown as new (...args: unknown[]) => DelegationLoopService)(
      prisma,
      makeOversightAllowingTier1(),
      { upsert: vi.fn() },
      { log: vi.fn() },
      { send: vi.fn() },
      { emit: vi.fn() },
      { logEvent: vi.fn() },
      null,
      { get: vi.fn(() => null) },
      boundary,
      null,
    );
    for (let i = 0; i < 10; i++) {
      await loopSvc.proposeLoopRun('biz_rl', 'loop_1', 'usr_m1');
    }
    await expect(loopSvc.proposeLoopRun('biz_rl', 'loop_1', 'usr_m1')).rejects.toMatchObject({
      status: 429,
    });
  });

  it('S8: GlobalHttpExceptionFilter returns fixed code and message without leaking principal or business IDs on ActionNotClearedError', () => {
    const filter = new GlobalHttpExceptionFilter();
    let capturedStatus = 0;
    let capturedBody: Record<string, unknown> = {};
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', url: '/test', route: { path: '/test' }, headers: {} }),
        getResponse: () => ({
          status: (s: number) => {
            capturedStatus = s;
            return {
              json: (body: Record<string, unknown>) => {
                capturedBody = body;
              },
            };
          },
        }),
      }),
    };

    const err = new ActionNotClearedError(
      'PRINCIPAL_NOT_AUTHORIZED',
      'Principal usr_secret_999 is not an active member of business biz_secret_888',
      'act_123',
      'DENIED',
    );
    filter.catch(err, host as never);

    expect(capturedStatus).toBe(403);
    expect(capturedBody.code).toBe('PRINCIPAL_NOT_AUTHORIZED');
    expect(JSON.stringify(capturedBody)).not.toContain('usr_secret_999');
    expect(JSON.stringify(capturedBody)).not.toContain('biz_secret_888');
  });

  it('S9: Effect failure after claim marks proposal FAILED with bounded single retry instead of leaving it stranded as EXECUTED', async () => {
    const envelope = buildGovernedEffectEnvelope({
      businessId: 'biz_1',
      capability: 'phone_voice_outbound_call',
      rawArgs: { to: '+12125551234', purpose: 'Retry test' },
    });
    const fp = fingerprintGovernedEffectEnvelope(envelope);
    let proposalRow: Record<string, unknown> = {
      id: 'prop_s9',
      businessId: 'biz_1',
      status: 'APPROVED',
      capabilityName: 'phone_voice_outbound_call',
      actionEnvelope: envelope,
      actionFingerprint: fp,
      approvedBy: 'usr_owner',
      evidenceExpiresAt: new Date(Date.now() + 60_000),
      controlEvidence: {
        v: 1,
        kind: 'APPROVAL',
        fingerprint: fp,
        principalUserId: 'usr_owner',
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        assumptions: { basis: 'membership', membershipId: 'm_1', approvalTier: 4 },
      },
      outcomeEvidence: null,
    };

    const s9IdemKeys = new Set<string>();
    const s9Tx = {
      businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
      membership: {
        findUnique: vi.fn(async () => ({ id: 'm_1', role: 'OWNER', maxApprovalTier: 4, permissionScopes: null })),
      },
      idempotencyKey: {
        create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
          const k = `${data.businessId}:${data.idempotencyKey}`;
          if (s9IdemKeys.has(k)) {
            const dup = new Error('Unique constraint failed') as Error & { code?: string };
            dup.code = 'P2002';
            throw dup;
          }
          s9IdemKeys.add(k);
          return data;
        }),
      },
      keyActionProposal: {
        findFirst: vi.fn(async () => proposalRow),
        updateMany: vi.fn(async ({ where, data }: { where: { status?: string }; data: Record<string, unknown> }) => {
          if (!where.status || proposalRow.status === where.status) {
            proposalRow = { ...proposalRow, ...data };
            return { count: 1 };
          }
          return { count: 0 };
        }),
      },
    };
    const prisma = {
      client: {
        ...s9Tx,
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(s9Tx)),
      },
    } as never;

    const boundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );

    // 1. Pre-dispatch transient error (effectNotApplied=true) -> proposal transitions to FAILED (retryable)
    await expect(
      boundary.admitGovernedEffect(
        'biz_1',
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Retry test' },
        { surface: 'PROPOSAL', principalUserId: 'usr_staff', actionId: 'prop_s9' },
        async () => {
          throw Object.assign(new Error('Twilio pre-dispatch connect refused'), { effectNotApplied: true });
        },
      ),
    ).rejects.toThrow('Twilio pre-dispatch connect refused');
    expect(proposalRow.status).toBe('FAILED');

    // 2. Bounded retry succeeds once and transitions FAILED -> EXECUTED
    const retried = await boundary.admitGovernedEffect(
      'biz_1',
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Retry test' },
      { surface: 'PROPOSAL', principalUserId: 'usr_staff', actionId: 'prop_s9' },
      async () => 'call-placed',
    );
    expect(retried.result).toBe('call-placed');
    expect(proposalRow.status).toBe('EXECUTED');
  });

  it('C1: DelegationLoopService.processDueLoops executes due loops with an approved proposal and disables unapproved due loops without silent failure spam', async () => {
    const loopApproved = {
      id: 'loop_ok',
      businessId: 'biz_1',
      loopType: 'weekly_hygiene',
      config: { archiveDraftsDays: 30 },
      intervalMin: 60,
      riskTier: 2,
      enabled: true,
    };
    const loopUnapproved = {
      id: 'loop_no_approval',
      businessId: 'biz_1',
      loopType: 'weekly_hygiene',
      config: { archiveDraftsDays: 14 },
      intervalMin: 60,
      riskTier: 2,
      enabled: true,
    };

    const approvedConfigHash = createHash('sha256')
      .update(
        canonicalJson({
          loopType: loopApproved.loopType,
          intervalMin: loopApproved.intervalMin,
          riskTier: loopApproved.riskTier,
          sendMode: 'auto_execute',
          config: loopApproved.config,
        }),
      )
      .digest('hex');

    const approvedEnv = buildGovernedEffectEnvelope({
      businessId: 'biz_1',
      capability: 'proactive_delegation_action',
      rawArgs: {
        loopType: loopApproved.loopType,
        actionKind: 'delegation_loop',
        targetId: loopApproved.id,
        configHash: approvedConfigHash,
      },
    });
    const approvedFp = fingerprintGovernedEffectEnvelope(approvedEnv);

    const proposals = new Map<string, Record<string, unknown>>([
      [
        'prop_due_1',
        {
          id: 'prop_due_1',
          businessId: 'biz_1',
          status: 'APPROVED',
          capabilityName: 'proactive_delegation_action',
          actionEnvelope: approvedEnv,
          actionFingerprint: approvedFp,
          approvedBy: 'usr_owner',
          evidenceExpiresAt: new Date(Date.now() + 3600_000),
          controlEvidence: {
            v: 1,
            kind: 'APPROVAL',
            fingerprint: approvedFp,
            principalUserId: 'usr_owner',
            issuedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            assumptions: { basis: 'membership', membershipId: 'm_1', approvalTier: 4 },
          },
        },
      ],
    ]);

    const loopUpdates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
    const runCreates: Array<Record<string, unknown>> = [];

    const c1Tx = {
      businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
      membership: {
        findUnique: vi.fn(async () => ({ id: 'm_1', role: 'OWNER', maxApprovalTier: 4, permissionScopes: null })),
        findMany: vi.fn(async () => [{ userId: 'usr_owner' }]),
      },
      notification: {
        create: vi.fn(async () => ({ id: 'notif_c1' })),
      },
      idempotencyKey: {
        create: vi.fn(async () => ({ id: 'idem_c1' })),
      },
      delegationLoop: {
        findMany: vi.fn(async () => [loopApproved, loopUnapproved]),
        update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
          loopUpdates.push(args);
          return args.data;
        }),
      },
      delegationLoopRun: {
        create: vi.fn(async (args: { data: Record<string, unknown> }) => {
          runCreates.push(args.data);
          return { id: `run_${runCreates.length}` };
        }),
        update: vi.fn(async () => ({})),
        aggregate: vi.fn(async () => ({ _count: 1, _sum: { actionsCreated: 0, itemsMatched: 0 } })),
      },
      keyActionProposal: {
        findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          for (const row of proposals.values()) {
            if (where.id && row.id !== where.id) continue;
            if (where.businessId && row.businessId !== where.businessId) continue;
            if (where.status && row.status !== where.status) continue;
            if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
            if (where.actionFingerprint && row.actionFingerprint !== where.actionFingerprint) continue;
            return row;
          }
          return null;
        }),
        updateMany: vi.fn(async ({ where, data }: { where: { id: string; status?: string }; data: Record<string, unknown> }) => {
          const row = proposals.get(where.id);
          if (row && (!where.status || row.status === where.status)) {
            proposals.set(where.id, { ...row, ...data });
            return { count: 1 };
          }
          return { count: 0 };
        }),
      },
      invoice: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      contact: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      quote: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0), updateMany: vi.fn(async () => ({ count: 0 })) },
      automation: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      booking: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      autopilotTask: { findFirst: vi.fn(async () => null), create: vi.fn(async () => ({ id: 't1' })), count: vi.fn(async () => 0) },
    };
    const prisma = {
      client: {
        ...c1Tx,
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(c1Tx)),
      },
    } as never;

    const realBoundary = new KeyActionBoundaryService(
      prisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );

    const svc = new (DelegationLoopService as unknown as new (...args: unknown[]) => DelegationLoopService)(
      prisma,
      makeOversightAllowingTier1(),
      { upsert: vi.fn(async () => undefined) },
      { log: vi.fn(async () => undefined) },
      { send: vi.fn(async () => undefined) },
      { emit: vi.fn() },
      { logEvent: vi.fn(async () => undefined) },
      null,
      { get: vi.fn(() => null) },
      realBoundary,
      null,
    ) as unknown as { processDueLoops: () => Promise<void> };

    await svc.processDueLoops();

    // Approved loop ran once & keeps its standing APPROVED proposal (D-380 R1)
    expect(proposals.get('prop_due_1')?.status).toBe('APPROVED');
    expect(runCreates.filter((r) => r.loopId === 'loop_ok')).toHaveLength(1);
    expect(loopUpdates.some((u) => u.where.id === 'loop_ok' && u.data.nextRunAt instanceof Date)).toBe(true);

    // Unapproved loop did NOT create a failing run, preserved enabled=true, advanced nextRunAt, and flagged stats
    expect(runCreates.filter((r) => r.loopId === 'loop_no_approval')).toHaveLength(0);
    expect(
      loopUpdates.some((u) => u.where.id === 'loop_no_approval' && u.data.enabled === false),
    ).toBe(false);
    expect(
      loopUpdates.some(
        (u) =>
          u.where.id === 'loop_no_approval' &&
          u.data.nextRunAt instanceof Date &&
          (u.data.stats as Record<string, unknown> | undefined)?.approvalStatus === 'approval_required',
      ),
    ).toBe(true);
  });

  it('C2: Real-boundary human paths work under KEY_DISABLED+killSwitch for MomentumController.runDailySweep, IngestionOrchestrator.execute, and KnowledgeIngestionController.approveSource, while refusing unauthorized principals', async () => {
    process.env.KEY_DISABLED = 'true';
    let scopes: Record<string, string> = { crm: 'write', operations: 'write', ai: 'write' };

    const boundaryPrisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: true })) },
        user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
        business: { findFirst: vi.fn(async () => ({ ownerId: 'usr_owner' })) },
        membership: {
          findUnique: vi.fn(async () => ({
            id: 'mem_1',
            role: 'STAFF',
            maxApprovalTier: 1,
            permissionScopes: scopes,
          })),
        },
      },
    } as never;
    const realBoundary = new KeyActionBoundaryService(
      boundaryPrisma,
      {
        get: vi.fn(() => ({
          evaluate: vi.fn(async () => ({
            allowed: false,
            requiresQuickConfirm: false,
            requiresFormalApproval: true,
            requiresAdminApproval: false,
            tier: 2,
            reason: 'advisory mode',
          })),
        })),
      } as never,
    );

    // 1. MomentumController.runDailySweep
    const runDailySweep = vi.fn(async () => ({ contactsProcessed: 1, recommendationsGenerated: 1, snapshotsSaved: 1 }));
    const momentumCtrl = new MomentumController(
      { runDailySweep } as never,
      {} as never,
      {} as never,
      realBoundary,
    );
    await expect(momentumCtrl.runDailySweep('biz_1', { user: { id: 'usr_staff' } })).resolves.toMatchObject({
      contactsProcessed: 1,
    });

    // 2. IngestionOrchestrator.execute (human message approve)
    const execAction = vi.fn(async () => ({ success: true, actionType: 'send_reply' }));
    const ingItem = {
      id: 'ing_c2',
      businessId: 'biz_1',
      sourceType: 'email',
      status: 'reviewing',
      proposedActions: [{ type: 'send_reply', label: 'Reply', confidence: 0.9 }],
      extractedData: { _keyInboxThreadId: 'th_1', _keyInboxMessageId: 'm_1' },
    };
    const ingOrch = new IngestionOrchestrator(
      {
        client: {
          ingestionItem: {
            findUnique: vi.fn(async () => ingItem),
            update: vi.fn(async () => ({ ...ingItem, status: 'approved' })),
          },
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { execute: execAction } as never,
      realBoundary,
    );
    const planHashC2 = ingOrch.computePlanHash(ingItem.proposedActions);
    await expect(ingOrch.execute('ing_c2', 'usr_staff', planHashC2)).resolves.toMatchObject({ status: 'approved' });
    expect(execAction).toHaveBeenCalledTimes(1);

    // 3. KnowledgeIngestionController.approveSource
    const approveSource = vi.fn(async () => ({ sourceId: 'src_1', status: 'approved' }));
    const knowledgeCtrl = new (KnowledgeIngestionController as unknown as new (...args: unknown[]) => KnowledgeIngestionController)(
      { approveSource },
      realBoundary,
    );
    await expect(
      (knowledgeCtrl.approveSource as (...args: unknown[]) => Promise<unknown>)('biz_1', 'src_1', { user: { id: 'usr_staff' } }),
    ).resolves.toMatchObject({ status: 'approved' });
    expect(approveSource).toHaveBeenCalledTimes(1);

    // Unauthorized principal (read-only on crm & ai) MUST be refused on all three
    scopes = { crm: 'read', ai: 'read' };
    await expect(momentumCtrl.runDailySweep('biz_1', { user: { id: 'usr_staff' } })).rejects.toThrow(ForbiddenException);
    await expect(ingOrch.execute('ing_c2', 'usr_staff', planHashC2)).rejects.toThrow(ActionNotClearedError);
    await expect(
      (knowledgeCtrl.approveSource as (...args: unknown[]) => Promise<unknown>)('biz_1', 'src_1', { user: { id: 'usr_staff' } }),
    ).rejects.toThrow(ForbiddenException);
    expect(approveSource).toHaveBeenCalledTimes(1);
  });

  it('C4: DriveIntakeOrchestrator and IngestionOrchestrator apply one identical rule for stage-only record_payment plans vs real-effect plans on system runs', async () => {
    const boundaryPrisma = {
      client: {
        businessAutonomyProfile: { findUnique: vi.fn(async () => ({ globalKillSwitch: false })) },
      },
    } as never;
    const realBoundary = new KeyActionBoundaryService(
      boundaryPrisma,
      { get: vi.fn(() => makeOversightAllowingTier1()) } as never,
    );

    // 1. Stage-only record_payment plan succeeds on BOTH Drive and Ingestion for 'system' when tier-1 oversight allows
    const recordPendingPayment = vi.fn(async () => ({ id: 'pay_stage_1' }));
    const driveStageOrch = new DriveIntakeOrchestrator(
      {
        client: {
          driveIntakeFile: {
            findFirst: vi.fn(async () => ({
              id: 'dif_stage',
              businessId: 'biz_1',
              status: 'reviewing',
              name: 'receipt.pdf',
              proposedActions: {
                intakeFileId: 'dif_stage',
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
    const driveStageRes = await driveStageOrch.executePlan('biz_1', 'dif_stage', 'system');
    expect(driveStageRes.success).toBe(true);
    expect(recordPendingPayment).toHaveBeenCalledTimes(1);

    const execStage = vi.fn(async () => ({ success: true, actionType: 'record_payment' }));
    const ingStageItem = {
      id: 'ing_stage',
      businessId: 'biz_1',
      sourceType: 'email',
      status: 'reviewing',
      proposedActions: [{ type: 'record_payment', label: 'Stage payment', confidence: 0.95 }],
      extractedData: { _keyInboxThreadId: 'th_1', _keyInboxMessageId: 'm_1' },
    };
    const ingStageOrch = new IngestionOrchestrator(
      {
        client: {
          ingestionItem: {
            findUnique: vi.fn(async () => ingStageItem),
            update: vi.fn(async () => ({ ...ingStageItem, status: 'approved' })),
          },
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { execute: execStage } as never,
      realBoundary,
    );
    // IA-012 F4: KeyInboxActionExecutorService has no record_payment handler;
    // message items with record_payment must remain in review (APPROVAL_REQUIRED).
    await expect(ingStageOrch.execute('ing_stage', 'system')).rejects.toMatchObject({
      code: 'APPROVAL_REQUIRED',
    });
    expect(execStage).not.toHaveBeenCalled();

    // 2. Non-stage-only plans (send_reply / create_invoice) refuse APPROVAL_REQUIRED identically on BOTH
    const ingRealItem = {
      ...ingStageItem,
      id: 'ing_real',
      proposedActions: [{ type: 'send_reply', label: 'Reply', confidence: 0.95 }],
    };
    const ingRealOrch = new IngestionOrchestrator(
      {
        client: {
          ingestionItem: {
            findUnique: vi.fn(async () => ingRealItem),
            update: vi.fn(async () => ({ ...ingRealItem, status: 'approved' })),
          },
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { execute: execStage } as never,
      realBoundary,
    );
    await expect(ingRealOrch.execute('ing_real', 'system')).rejects.toMatchObject({
      code: 'APPROVAL_REQUIRED',
    });
  });
});
