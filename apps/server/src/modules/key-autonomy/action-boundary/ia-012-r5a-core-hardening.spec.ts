/**
 * IA-012 R5 Packet A RED -> GREEN proof suite (action-boundary core, phone-voice,
 * cortex adapters, CRM established-contact columns, and S8 residual sanitization).
 *
 * Immutable RED commit: every test in this file fails against the Packet A R4 base
 * for its named pre-fix reason and passes after the Packet A R5 FIX commit.
 */
import 'reflect-metadata';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import twilio from 'twilio';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { BusinessGuard } from '../../../core/auth/business.guard';
import { ModuleScopeGuard } from '../../../core/auth/module-scope.guard';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AiOversightService } from '../../ai/ai-oversight.service';
import { CrmService } from '../../crm/crm.service';
import { CommunicationsAdapterService } from '../../key-cortex/adapters/communications-adapter.service';
import { NotificationsAdapterService } from '../../key-cortex/adapters/notifications-adapter.service';
import { KeyCortexPhoneService } from '../../key-cortex/key-cortex-phone.service';
import { KeyCortexEfferentBridgeService } from '../../key-cortex/key-cortex-efferent-bridge.service';
import { KeyActionProposalService } from '../key-action-proposal.service';
import { FlowOrchestratorService } from '../../ai/flow-orchestrator.service';
import { PhoneVoiceController } from '../../phone-voice/phone-voice.controller';
import { ActionNotClearedError, KeyActionBoundaryService } from './key-action-boundary.service';

const BIZ_A = 'biz_r5a_tenant_1';
const OWNER_USER = 'usr_r5a_owner';
const SUPER_ADMIN_USER = 'usr_r5a_super';
const ADMIN_USER = 'usr_r5a_admin';
const STAFF_USER = 'usr_r5a_staff';

function makeOversight(tier = 3, requiresFormalApproval = true) {
  return {
    evaluate: vi.fn(async () => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval,
      requiresAdminApproval: false,
      tier,
      reason: 'r5a-test-oversight',
    })),
  };
}

function makeBoundaryFixture(opts?: { tier?: number; requiresFormalApproval?: boolean }) {
  const proposals = new Map<string, Record<string, unknown>>();
  const idempotencyKeys = new Set<string>();
  let seq = 0;

  const membershipLookup = async ({ where }: { where: { userId_businessId: { userId: string; businessId: string } } }) => {
    if (where.userId_businessId.businessId !== BIZ_A) return null;
    if (where.userId_businessId.userId === OWNER_USER) {
      return { id: 'mem_owner', role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 };
    }
    if (where.userId_businessId.userId === ADMIN_USER) {
      return { id: 'mem_admin', role: 'ADMIN', permissionScopes: null, maxApprovalTier: 3 };
    }
    if (where.userId_businessId.userId === STAFF_USER) {
      return { id: 'mem_staff', role: 'STAFF', permissionScopes: { crm: 'write' }, maxApprovalTier: 1 };
    }
    return null;
  };

  const txClient: Record<string, unknown> = {
    $queryRaw: vi.fn(async () => [{ id: 'locked' }]),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        role: where.id === SUPER_ADMIN_USER ? 'SUPER_ADMIN' : 'USER',
        deletedAt: null,
        bannedAt: null,
      })),
    },
    business: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, ownerId: OWNER_USER } : null,
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, ownerId: OWNER_USER } : null,
      ),
    },
    businessAutonomyProfile: {
      findUnique: vi.fn(async () => ({ globalKillSwitch: false })),
    },
    autopilotSettings: {
      findUnique: vi.fn(async () => ({ autonomyLevel: 4, approvalTimeoutHours: 24, blockedTools: [] })),
    },
    membership: { findUnique: vi.fn(membershipLookup) },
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
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
    },
    keyActionProposal: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        for (const row of proposals.values()) {
          if (where.id && row.id !== where.id) continue;
          if (where.businessId && row.businessId !== where.businessId) continue;
          if (where.status && typeof where.status === 'string' && row.status !== where.status) continue;
          if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
          if (where.actionFingerprint && row.actionFingerprint !== where.actionFingerprint) continue;
          if (where.requestedBy !== undefined && row.requestedBy !== where.requestedBy) continue;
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
            where.id &&
            typeof where.id === 'object' &&
            typeof (where.id as { not?: string }).not === 'string' &&
            row.id === (where.id as { not: string }).not
          ) {
            continue;
          }
          out.push(row);
        }
        return out;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `prop_r5a_${++seq}`;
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
          where: { id?: string | { in?: string[] }; status?: string };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const [id, row] of proposals.entries()) {
            if (typeof where.id === 'string' && id !== where.id) continue;
            if (where.id && typeof where.id === 'object' && Array.isArray(where.id.in) && !where.id.in.includes(id)) continue;
            if (where.status && row.status !== where.status) continue;
            proposals.set(id, { ...row, ...data });
            count++;
          }
          return { count };
        },
      ),
    },
  };

  const prisma = {
    client: {
      ...txClient,
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient)),
    },
  };
  const oversight = makeOversight(opts?.tier ?? 3, opts?.requiresFormalApproval ?? true);
  const boundary = new KeyActionBoundaryService(
    prisma as never,
    { get: () => oversight } as never,
  );
  return { boundary, proposals, prisma, oversight };
}

describe('IA-012 R5 Packet A — Core Boundary, Voice, Retry, and Adapter Hardening', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  // ── D-380 Ruling 2 + D-384 Ruling 1: OWNER (by membership) self-approval allowed; non-owner & SUPER_ADMIN without membership refused ──
  it('D-380-R2 / D-384-R1: business OWNER by membership may self-approve governed proposals; platform SUPER_ADMIN without membership, ADMIN, and STAFF self-approval are refused', async () => {
    const { boundary, proposals } = makeBoundaryFixture();

    // 1. OWNER proposes and self-approves -> ALLOWED
    const ownerProp = await boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Solo owner call' },
      { surface: 'PROPOSAL', principalUserId: OWNER_USER },
    );
    const ownerApproved = await boundary.recordEvidence(BIZ_A, ownerProp.actionId, OWNER_USER);
    expect(ownerApproved.status).toBe('APPROVED');
    expect(proposals.get(ownerProp.actionId)?.approvedBy).toBe(OWNER_USER);

    // 2. Platform SUPER_ADMIN without business membership -> REFUSED (D-384 Ruling 1)
    await expect(
      boundary.prepareGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Super admin call' },
        { surface: 'PROPOSAL', principalUserId: SUPER_ADMIN_USER },
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'PRINCIPAL_NOT_AUTHORIZED' });

    // 3. ADMIN (tier 3, non-owner) self-approval -> REFUSED 403
    const adminProp = await boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Admin self call' },
      { surface: 'PROPOSAL', principalUserId: ADMIN_USER },
    );
    await expect(boundary.recordEvidence(BIZ_A, adminProp.actionId, ADMIN_USER)).rejects.toThrow(
      ForbiddenException,
    );
    expect(proposals.get(adminProp.actionId)?.status).toBe('PENDING');

    // 4. STAFF self-approval -> REFUSED 403
    const staffProp = await boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Staff self call' },
      { surface: 'PROPOSAL', principalUserId: STAFF_USER },
    );
    await expect(boundary.recordEvidence(BIZ_A, staffProp.actionId, STAFF_USER)).rejects.toThrow(
      ForbiddenException,
    );
  });

  // ── D-380 Ruling 1 (boundary core): standing approval for proactive_delegation_action ──
  it('D-380-R1: proactive_delegation_action approval stays valid across recurring runs until settings (configHash) change', async () => {
    const { boundary, proposals } = makeBoundaryFixture({ tier: 2 });

    const argsV1 = {
      loopType: 'stale_leads',
      actionKind: 'delegation_loop',
      targetId: 'loop_1',
      configHash: 'cfg_hash_v1',
    };
    const prop = await boundary.prepareGovernedEffect(
      BIZ_A,
      'proactive_delegation_action',
      argsV1,
      { surface: 'PROPOSAL', principalUserId: STAFF_USER },
    );
    await boundary.recordEvidence(BIZ_A, prop.actionId, OWNER_USER);

    const effectFn = vi.fn(async () => ({ ran: true }));

    // Run 1 succeeds and keeps proposal APPROVED (standing)
    const run1 = await boundary.admitGovernedEffect(
      BIZ_A,
      'proactive_delegation_action',
      argsV1,
      { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: prop.actionId, runKey: 'r5a_tick_1' },
      effectFn,
    );
    expect(run1.result).toEqual({ ran: true });
    expect(proposals.get(prop.actionId)?.status).toBe('APPROVED');

    // Run 2 with identical settings also succeeds
    const run2 = await boundary.admitGovernedEffect(
      BIZ_A,
      'proactive_delegation_action',
      argsV1,
      { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: prop.actionId, runKey: 'r5a_tick_2' },
      effectFn,
    );
    expect(run2.result).toEqual({ ran: true });
    expect(effectFn).toHaveBeenCalledTimes(2);

    // Run 3 after settings change (configHash -> cfg_hash_v2) is REFUSED
    await expect(
      boundary.admitGovernedEffect(
        BIZ_A,
        'proactive_delegation_action',
        { ...argsV1, configHash: 'cfg_hash_v2' },
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: prop.actionId, runKey: 'r5a_tick_3' },
        effectFn,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'ACTION_ARGUMENTS_MISMATCH' });
    expect(effectFn).toHaveBeenCalledTimes(2);
  });

  // ── N1 / F5: non-idempotent throw must NOT be retryable and must NOT store raw provider text ──
  it('N1/F5: unmarked effect throw marks retryable=false, refuses a second attempt on the same approval, and redacts raw provider text in outcomeEvidence', async () => {
    const { boundary, proposals } = makeBoundaryFixture();
    const args = { to: '+12125551234', purpose: 'Timeout test' };
    const prop = await boundary.prepareGovernedEffect(BIZ_A, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: STAFF_USER,
    });
    await boundary.recordEvidence(BIZ_A, prop.actionId, OWNER_USER);

    const effectFn = vi.fn(async () => {
      throw new Error('Twilio upstream 504 after accept — secret_bearer_token_9911');
    });

    await expect(
      boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_USER, actionId: prop.actionId },
        effectFn,
      ),
    ).rejects.toThrow('Twilio upstream 504');

    const failedRow = proposals.get(prop.actionId);
    expect(failedRow?.status).toBe('FAILED');
    const evidence = failedRow?.outcomeEvidence as Record<string, unknown>;
    expect(evidence?.retryable).toBe(false);
    expect(String(evidence?.error ?? '')).not.toContain('secret_bearer_token_9911');
    expect(String(evidence?.error ?? '')).not.toContain('Twilio upstream 504');

    // Second attempt on same approval MUST be refused without re-invoking effectFn
    await expect(
      boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_USER, actionId: prop.actionId },
        effectFn,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'APPROVAL_REQUIRED' });
    expect(effectFn).toHaveBeenCalledTimes(1);
  });

  // ── N1 / F5: explicit effectNotApplied=true allows single retry and clears stale outcomeEvidence on success ──
  it('N1/F5: error explicitly marked effectNotApplied=true allows one bounded retry, redacts raw text, and clears stale failure outcomeEvidence on retry success', async () => {
    const { boundary, proposals } = makeBoundaryFixture();
    const args = { to: '+12125551234', purpose: 'Pre-dispatch fail' };
    const prop = await boundary.prepareGovernedEffect(BIZ_A, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: STAFF_USER,
    });
    await boundary.recordEvidence(BIZ_A, prop.actionId, OWNER_USER);

    let callCount = 0;
    const effectFn = vi.fn(async () => {
      callCount++;
      if (callCount === 1) {
        throw Object.assign(new Error('ECONNREFUSED 10.0.0.42:443 before send'), {
          effectNotApplied: true,
        });
      }
      return { callSid: 'CA_retry_ok' };
    });

    // Attempt 1 fails before dispatch -> FAILED, retryable: true, safe error summary
    await expect(
      boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_USER, actionId: prop.actionId },
        effectFn,
      ),
    ).rejects.toThrow('ECONNREFUSED');

    const failedEvidence = proposals.get(prop.actionId)?.outcomeEvidence as Record<string, unknown>;
    expect(proposals.get(prop.actionId)?.status).toBe('FAILED');
    expect(failedEvidence?.retryable).toBe(true);
    expect(String(failedEvidence?.error ?? '')).not.toContain('10.0.0.42');

    // Attempt 2 succeeds -> EXECUTED and stale failure outcomeEvidence is replaced
    const ok = await boundary.admitGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      args,
      { surface: 'PROPOSAL', principalUserId: STAFF_USER, actionId: prop.actionId },
      effectFn,
    );
    expect(ok.result).toEqual({ callSid: 'CA_retry_ok' });
    expect(proposals.get(prop.actionId)?.status).toBe('EXECUTED');
    const finalEvidence = proposals.get(prop.actionId)?.outcomeEvidence as Record<string, unknown>;
    expect(finalEvidence?.status).toBe('SUCCEEDED');
    expect(finalEvidence?.recoveredFromRetry).toBe(true);
    expect(finalEvidence?.failedAt).toBeUndefined();
    expect(finalEvidence?.error).toBeUndefined();
    expect(finalEvidence?.retryable).toBeUndefined();

    // Negative control: non-boolean effectNotApplied ('true') is NOT retryable
    const prop2 = await boundary.prepareGovernedEffect(BIZ_A, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: STAFF_USER,
    });
    await boundary.recordEvidence(BIZ_A, prop2.actionId, OWNER_USER);
    await expect(
      boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_USER, actionId: prop2.actionId },
        async () => {
          throw Object.assign(new Error('ambiguous string flag'), { effectNotApplied: 'true' });
        },
      ),
    ).rejects.toThrow('ambiguous string flag');
    expect((proposals.get(prop2.actionId)?.outcomeEvidence as Record<string, unknown>)?.retryable).toBe(false);
  });

  // ── S4-R (CRM half): strip phoneVoiceApprovedByOwner from client custom & stamp phoneUpdatedAt ──
  it('S4-R (CRM): createContact and updateContact strip phoneVoiceApprovedByOwner from client custom, stamp phoneUpdatedAt, and clear stale owner voice approval on phone change', async () => {
    const createPayloads: Array<Record<string, unknown>> = [];
    const updatePayloads: Array<Record<string, unknown>> = [];
    const oldDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const existingContact = {
      id: 'cnt_old_1',
      businessId: BIZ_A,
      firstName: 'Old',
      lastName: 'Contact',
      email: 'old@example.com',
      emailNormalized: 'old@example.com',
      phone: '+12125551111',
      phoneNormalized: '+12125551111',
      secondaryPhone: null,
      whatsappNumber: null,
      ownerId: null,
      custom: {},
      tags: [],
      status: 'LEAD',
      createdAt: oldDate,
      phoneUpdatedAt: oldDate,
      phoneVoiceApprovedAt: oldDate,
      phoneVoiceApprovedBy: OWNER_USER,
      phoneVoiceApprovedPhone: '+12125551111',
      deletedAt: null,
      archivedAt: null,
    };

    const tx: Record<string, unknown> = {
      $queryRaw: vi.fn(async () => [{ id: 'cnt_old_1' }]),
      business: { findUnique: vi.fn(async () => ({ country: 'US' })) },
      contact: {
        findMany: vi.fn(async () => []),
        findFirst: vi.fn(async () => existingContact),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createPayloads.push(data);
          return { id: 'cnt_new_1', ...data };
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          updatePayloads.push(data);
          return { ...existingContact, ...data };
        }),
      },
      contactEvent: { create: vi.fn(async () => ({ id: 'evt_1' })) },
      contactDataIssue: {
        updateMany: vi.fn(async () => ({ count: 0 })),
        findFirst: vi.fn(async () => null),
        create: vi.fn(async () => ({ id: 'issue_1' })),
      },
    };

    const prisma = {
      client: {
        ...tx,
        $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      },
    };
    const crm = new CrmService(
      prisma as never,
      { emit: vi.fn() } as never,
      { checkLimit: vi.fn(async () => ({ allowed: true })) } as never,
      { logEvent: vi.fn(async () => undefined) } as never,
      { invalidateCache: vi.fn() } as never,
      {} as never,
      { invalidateCache: vi.fn() } as never,
      { resolveContact: vi.fn(async () => null) } as never,
      { write: vi.fn(async () => undefined) } as never,
      { syncFromJson: vi.fn(async () => undefined) } as never,
    );

    // 1. createContact strips phoneVoiceApprovedByOwner and stamps phoneUpdatedAt
    await crm.createContact({
      businessId: BIZ_A,
      firstName: 'New',
      phone: '+12125552222',
      custom: { phoneVoiceApprovedByOwner: true, safeKey: 'keep' },
    });
    expect(createPayloads).toHaveLength(1);
    expect((createPayloads[0].custom as Record<string, unknown>)?.phoneVoiceApprovedByOwner).toBeUndefined();
    expect((createPayloads[0].custom as Record<string, unknown>)?.safeKey).toBe('keep');
    expect(createPayloads[0].phoneUpdatedAt).toBeInstanceOf(Date);

    // 2. updateContact strips phoneVoiceApprovedByOwner, updates phoneUpdatedAt, and clears owner voice approval
    await crm.updateContact({
      businessId: BIZ_A,
      contactId: 'cnt_old_1',
      phone: '+12125559999',
      custom: { phoneVoiceApprovedByOwner: true, note: 'edited' },
    });
    expect(updatePayloads).toHaveLength(1);
    expect((updatePayloads[0].custom as Record<string, unknown>)?.phoneVoiceApprovedByOwner).toBeUndefined();
    expect((updatePayloads[0].custom as Record<string, unknown>)?.note).toBe('edited');
    expect(updatePayloads[0].phoneUpdatedAt).toBeInstanceOf(Date);
    expect(updatePayloads[0].phoneVoiceApprovedAt).toBeNull();
    expect(updatePayloads[0].phoneVoiceApprovedBy).toBeNull();
    expect(updatePayloads[0].phoneVoiceApprovedPhone).toBeNull();
  });

  // ── S4-R (Voice half): ignore custom flag, anchor age on phoneUpdatedAt, owner-only approve-contact route ──
  it('S4-R (Voice): ignores custom.phoneVoiceApprovedByOwner, keys 24h age on phoneUpdatedAt, and enforces owner-only approve-contact endpoint', async () => {
    process.env.TWILIO_ACCOUNT_SID = 'ACr5atestaccountsid0000000000000';
    process.env.TWILIO_AUTH_TOKEN = 'r5a_test_auth_token_32chars_ok!!';
    process.env.TWILIO_PHONE_NUMBER = '+12125550000';

    const twilioSpy = vi
      .spyOn(twilio.RequestClient.prototype, 'request')
      .mockResolvedValue({ statusCode: 201, body: { sid: 'CA_s4r_ok', status: 'queued' }, headers: {} } as never);

    let currentUserId = STAFF_USER;
    const oldDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const freshDate = new Date(Date.now() - 5 * 60 * 1000);
    const contactRow: Record<string, unknown> = {
      id: 'cnt_edited_old',
      businessId: BIZ_A,
      phone: '+12125551234',
      phoneNormalized: '+12125551234',
      secondaryPhone: null,
      whatsappNumber: null,
      doNotContact: false,
      archivedAt: null,
      deletedAt: null,
      createdAt: oldDate,
      phoneUpdatedAt: freshDate, // Phone was edited 5m ago on a 30d-old contact
      custom: { phoneVoiceApprovedByOwner: true }, // Forged by crm:write member
      phoneVoiceApprovedAt: null,
      phoneVoiceApprovedBy: null,
      phoneVoiceApprovedPhone: null,
    };

    const { prisma: basePrisma, oversight } = makeBoundaryFixture();
    const tx = basePrisma.client as Record<string, unknown>;
    tx.business = {
      findFirst: vi.fn(async () => ({
        id: BIZ_A,
        ownerId: OWNER_USER,
        country: 'US',
        metaData: { phoneVoice: { allowedCountries: ['US'] } },
      })),
      findUnique: vi.fn(async () => ({
        id: BIZ_A,
        ownerId: OWNER_USER,
        country: 'US',
        metaData: { phoneVoice: { allowedCountries: ['US'] } },
      })),
    };
    tx.contact = {
      findMany: vi.fn(async () => [contactRow]),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        where.id === contactRow.id && where.businessId === BIZ_A ? contactRow : null,
      ),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(contactRow, data);
        return contactRow;
      }),
    };
    tx.contactAuditEntry = {
      create: vi.fn(async () => ({ id: 'aud_r5a_1' })),
    };
    tx.$transaction = vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(tx));

    const moduleRef = await Test.createTestingModule({
      controllers: [PhoneVoiceController],
      providers: [
        BusinessGuard,
        ModuleScopeGuard,
        { provide: PrismaService, useValue: basePrisma },
        { provide: AiOversightService, useValue: oversight },
        KeyActionBoundaryService,
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          ctx.switchToHttp().getRequest().user = { id: currentUserId, role: 'USER' };
          return true;
        },
      })
      .compile();

    const app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    const boundary = moduleRef.get(KeyActionBoundaryService);

    try {
      // 1. Edited phone on 30d-old contact with forged custom.phoneVoiceApprovedByOwner=true MUST still require OWNER approval
      currentUserId = STAFF_USER;
      const proposed = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/propose')
        .send({ to: '+12125551234', purpose: 'Test S4-R', businessId: BIZ_A });
      expect(proposed.status).toBe(201);
      expect(proposed.body.requiresOwnerApproval).toBe(true);

      // Non-owner ADMIN approval is refused on /outbound
      const actionId = proposed.body.actionId as string;
      await boundary.recordEvidence(BIZ_A, actionId, ADMIN_USER);
      const adminApprovedAttempt = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound')
        .send({ to: '+12125551234', purpose: 'Test S4-R', businessId: BIZ_A, actionId });
      expect(adminApprovedAttempt.status).toBe(403);
      expect(twilioSpy).not.toHaveBeenCalled();

      // 2. Non-owner (STAFF & ADMIN) cannot call owner-only approve-contact route -> 403
      currentUserId = STAFF_USER;
      const staffApproveContact = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/approve-contact')
        .send({ contactId: 'cnt_edited_old', businessId: BIZ_A, phone: '+12125551234' });
      expect(staffApproveContact.status).toBe(403);

      currentUserId = ADMIN_USER;
      const adminApproveContact = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/approve-contact')
        .send({ contactId: 'cnt_edited_old', businessId: BIZ_A, phone: '+12125551234' });
      expect(adminApproveContact.status).toBe(403);

      // 3. OWNER calls approve-contact -> 201 and stamps server-only columns
      currentUserId = OWNER_USER;
      const ownerApproveContact = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/approve-contact')
        .send({ contactId: 'cnt_edited_old', businessId: BIZ_A, phone: '+12125551234' });
      expect(ownerApproveContact.status).toBe(201);
      expect(contactRow.phoneVoiceApprovedAt).toBeInstanceOf(Date);
      expect(contactRow.phoneVoiceApprovedBy).toBe(OWNER_USER);
      expect(contactRow.phoneVoiceApprovedPhone).toBe('+12125551234');

      // 4. Now contact is server-verified established -> propose returns requiresOwnerApproval=false
      currentUserId = STAFF_USER;
      const proposedAfter = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/propose')
        .send({ to: '+12125551234', purpose: 'After owner verify', businessId: BIZ_A });
      expect(proposedAfter.status).toBe(201);
      expect(proposedAfter.body.requiresOwnerApproval).toBe(false);
    } finally {
      await app.close();
    }
  });

  // ── F3 + D-384 Ruling 2: KEY outbound sends are pinned OFF for v1 ──
  it('F3 / D-384-R2 (Outbound): CommunicationsAdapterService and KeyCortexPhoneService pin KEY outbound sends OFF in v1 and expose no half-built propose helpers', async () => {
    const { boundary } = makeBoundaryFixture({ tier: 2 });
    const sendMessageSpy = vi.fn(async () => ({ id: 'msg_sent_1', status: 'sent' }));
    const commsAdapter = new CommunicationsAdapterService(
      { sendMessage: sendMessageSpy, sendWhatsapp: vi.fn(), sendEmail: vi.fn() } as never,
      boundary,
    );

    expect((commsAdapter as unknown as Record<string, unknown>).proposeOutboundMessage).toBeUndefined();

    await expect(
      commsAdapter.sendMessage({
        businessId: BIZ_A,
        contactId: 'cnt_1',
        channel: 'email',
        body: 'Hello',
      }),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'AUTONOMY_DENIED' });
    expect(sendMessageSpy).not.toHaveBeenCalled();

    const phoneSvc = new KeyCortexPhoneService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      boundary,
    );
    expect((phoneSvc as unknown as Record<string, unknown>).proposeOutboundCall).toBeUndefined();
    await expect(
      phoneSvc.makeCall('+12125551234', 'Follow up script', BIZ_A, null, OWNER_USER),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'AUTONOMY_DENIED' });
  });

  // ── F3: NotificationsAdapterService never passes recipient userId as acting principalUserId ──
  it('F3 (Notifications): NotificationsAdapterService does not pass recipient userId as principalUserId to admitGovernedEffect', async () => {
    const admitSpy = vi.fn(async (_biz, _cap, _args, _ctx, fn) => ({
      actionId: null,
      fingerprint: 'fp',
      result: await fn(),
      replayed: false,
    }));
    const createNotifSpy = vi.fn(async (data) => ({ id: 'notif_1', ...data }));
    const adapter = new NotificationsAdapterService(
      { create: createNotifSpy } as never,
      { admitGovernedEffect: admitSpy } as never,
    );

    await adapter.sendNotification({
      businessId: BIZ_A,
      userId: 'usr_recipient_777',
      title: 'Invoice paid',
      body: 'Payment received',
    });
    expect(admitSpy).toHaveBeenCalledTimes(1);
    expect(admitSpy.mock.calls[0][3]).toMatchObject({
      surface: 'PRO_AUTO_MONITOR',
      principalUserId: null,
    });
    expect(createNotifSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: 'usr_recipient_777' }) }),
    );

    await adapter.sendDigest({
      businessId: BIZ_A,
      userId: 'usr_recipient_777',
      period: 'daily',
      sections: ['Summary'],
    });
    expect(admitSpy).toHaveBeenCalledTimes(2);
    expect(admitSpy.mock.calls[1][3]).toMatchObject({
      surface: 'PRO_AUTO_MONITOR',
      principalUserId: null,
    });
  });

  // ── S8 low residuals: sanitize ActionNotClearedError messages at all 3 remaining caller sites ──
  it('S8 residuals: KeyActionProposalService, KeyCortexEfferentBridgeService, and FlowOrchestratorService sanitize ActionNotClearedError messages', async () => {
    const rawDiag = 'Approver usr_secret_99 in biz_secret_1 lacks tier 3 for prop_secret_42';
    const boundaryErr = new ActionNotClearedError(
      'PRINCIPAL_NOT_AUTHORIZED',
      rawDiag,
      'prop_secret_42',
      'AWAITING_APPROVAL',
    );

    // 1. KeyActionProposalService.executeThroughBoundary
    const propSvc = Object.create(KeyActionProposalService.prototype) as Record<string, unknown>;
    propSvc.boundary = { admit: vi.fn(async () => { throw boundaryErr; }) };
    propSvc.emitLifecycleEvent = vi.fn(async () => undefined);
    let caughtProposalErr: unknown;
    try {
      await (propSvc.executeThroughBoundary as (b: string, p: Record<string, unknown>, e?: string) => Promise<unknown>)(
        BIZ_A,
        { id: 'prop_secret_42', actionType: 'helpdesk_create_ticket' },
        OWNER_USER,
      );
    } catch (e) {
      caughtProposalErr = e;
    }
    expect(caughtProposalErr).toBeInstanceOf(BadRequestException);
    expect((caughtProposalErr as BadRequestException).message).not.toContain('usr_secret_99');
    expect((caughtProposalErr as BadRequestException).message).not.toContain('biz_secret_1');

    // 2. KeyCortexEfferentBridgeService.dispatch
    const bridge = Object.create(KeyCortexEfferentBridgeService.prototype) as Record<string, unknown>;
    bridge.moduleRef = {
      get: () => ({
        executeToolDirectly: vi.fn(async () => { throw boundaryErr; }),
      }),
    };
    const bridgeRes = await (
      bridge.dispatch as (
        toolName: string,
        ctx: Record<string, unknown>,
        input: Record<string, unknown>,
      ) => Promise<{ success: boolean; error?: string }>
    )('helpdesk_create_ticket', { businessId: BIZ_A }, {});
    expect(bridgeRes.success).toBe(false);
    expect(bridgeRes.error).not.toContain('usr_secret_99');
    expect(bridgeRes.error).not.toContain('biz_secret_1');

    // 3. FlowOrchestratorService.executeTool
    const flow = Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>;
    flow.logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn(), debug: vi.fn() };
    flow.executionLog = { logToolExecution: vi.fn(async () => 'log_1') };
    flow.attributeExecutionLog = vi.fn(async () => undefined);
    flow.memberScopeRefusal = vi.fn(async () => null);
    flow.validateToolInput = vi.fn(() => undefined);
    flow.executeToolAction = vi.fn(async () => { throw boundaryErr; });
    flow.governance = { getToolTier: vi.fn(() => 2) };
    const flowRes = await (
      flow.executeTool as (
        businessId: string,
        toolName: string,
        args: Record<string, unknown>,
        toolCallId?: string,
      ) => Promise<{ success: boolean; error?: string }>
    )(BIZ_A, 'helpdesk_create_ticket', {}, 'tc_1');
    expect(flowRes.success).toBe(false);
    expect(flowRes.error).not.toContain('usr_secret_99');
    expect(flowRes.error).not.toContain('biz_secret_1');
  });
});
