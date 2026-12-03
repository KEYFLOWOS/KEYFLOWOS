/**
 * IA-012 R6 Packet A RED -> GREEN proof suite.
 *
 * Immutable RED commit: every test in this file fails against R5 Packet A head
 * (`df5a1ec9`) for its exact named pre-fix reason and passes after the R6 FIX commit.
 * Covers: D-384 Rulings 1-3, R5A-S1..S9, R5A-S12, retry attempt bound (< 2),
 * standing approval 2099 expiry + runKey claim + superseding, ContactAuditService
 * server-stamp exclusion, and Packet A standalone pins for R4 boundary controls.
 */
import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictException, ForbiddenException, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import twilio from 'twilio';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { BusinessGuard } from '../../../core/auth/business.guard';
import { ModuleScopeGuard } from '../../../core/auth/module-scope.guard';
import { GlobalHttpExceptionFilter } from '../../../core/filters/http-exception.filter';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AiOversightService } from '../../ai/ai-oversight.service';
import { CrmService } from '../../crm/crm.service';
import { ContactAuditService } from '../../crm/privacy/contact-audit.service';
import { CommunicationsAdapterService } from '../../key-cortex/adapters/communications-adapter.service';
import { InboxAdapterService } from '../../key-cortex/adapters/inbox-adapter.service';
import { KeyCortexConnectorService } from '../../key-cortex/key-cortex-connector.service';
import { KeyCortexPhoneService } from '../../key-cortex/key-cortex-phone.service';
import { PhoneVoiceController } from '../../phone-voice/phone-voice.controller';
import {
  ActionEnvelopeError,
  buildGovernedEffectEnvelope,
  safeBoundaryRefusalMessage,
} from './action-envelope';
import { ActionNotClearedError, KeyActionBoundaryService } from './key-action-boundary.service';

const BIZ_A = 'biz_r6a_1';
const OWNER_MEMBER = 'usr_r6a_owner';
const STALE_OWNER_ADMIN = 'usr_r6a_stale_owner_admin';
const STALE_OWNER_STAFF = 'usr_r6a_stale_owner_staff';
const SUPER_ADMIN_NO_MEM = 'usr_r6a_super_no_mem';
const ADMIN_USER = 'usr_r6a_admin';
const STAFF_A = 'usr_r6a_staff_a';
const STAFF_B = 'usr_r6a_staff_b';

function makeOversight(tier = 3, requiresFormalApproval = true) {
  return {
    evaluate: vi.fn(async () => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval,
      requiresAdminApproval: false,
      tier,
      reason: 'r6a-test-oversight',
    })),
  };
}

function makeBoundaryFixture(opts?: {
  ownerIdOnBusiness?: string;
  tier?: number;
  requiresFormalApproval?: boolean;
  oversightNull?: boolean;
  globalKillSwitch?: boolean;
  approverTierOverride?: Record<string, number>;
}) {
  const proposals = new Map<string, Record<string, unknown>>();
  const idempotencyKeys = new Set<string>();
  let seq = 0;
  let globalKillSwitch = opts?.globalKillSwitch ?? false;
  const approverTierOverride = { ...(opts?.approverTierOverride ?? {}) };

  const membershipLookup = async ({
    where,
  }: {
    where: { userId_businessId: { userId: string; businessId: string } };
  }) => {
    if (where.userId_businessId.businessId !== BIZ_A) return null;
    const uid = where.userId_businessId.userId;
    if (uid === OWNER_MEMBER) {
      return { id: 'mem_owner', role: 'OWNER', permissionScopes: null, maxApprovalTier: approverTierOverride[uid] ?? 4 };
    }
    if (uid === STALE_OWNER_ADMIN) {
      return { id: 'mem_stale_admin', role: 'ADMIN', permissionScopes: null, maxApprovalTier: approverTierOverride[uid] ?? 3 };
    }
    if (uid === STALE_OWNER_STAFF) {
      return { id: 'mem_stale_staff', role: 'STAFF', permissionScopes: { crm: 'write' }, maxApprovalTier: approverTierOverride[uid] ?? 1 };
    }
    if (uid === ADMIN_USER) {
      return { id: 'mem_admin', role: 'ADMIN', permissionScopes: null, maxApprovalTier: approverTierOverride[uid] ?? 3 };
    }
    if (uid === STAFF_A) {
      return { id: 'mem_staff_a', role: 'STAFF', permissionScopes: { crm: 'write' }, maxApprovalTier: approverTierOverride[uid] ?? 1 };
    }
    if (uid === STAFF_B) {
      return { id: 'mem_staff_b', role: 'STAFF', permissionScopes: { crm: 'write' }, maxApprovalTier: approverTierOverride[uid] ?? 1 };
    }
    // SUPER_ADMIN_NO_MEM has NO membership in BIZ_A
    return null;
  };

  const txClient: Record<string, unknown> = {
    $queryRaw: vi.fn(async () => [{ id: 'locked' }]),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        role: where.id === SUPER_ADMIN_NO_MEM ? 'SUPER_ADMIN' : 'USER',
        deletedAt: null,
        bannedAt: null,
      })),
    },
    business: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, ownerId: opts?.ownerIdOnBusiness ?? OWNER_MEMBER } : null,
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === BIZ_A ? { id: BIZ_A, ownerId: opts?.ownerIdOnBusiness ?? OWNER_MEMBER } : null,
      ),
    },
    businessAutonomyProfile: {
      findUnique: vi.fn(async () => ({ globalKillSwitch })),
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
      deleteMany: vi.fn(async ({ where }: { where: { businessId: string; idempotencyKey: string } }) => {
        const k = `${where.businessId}:${where.idempotencyKey}`;
        const had = idempotencyKeys.delete(k);
        return { count: had ? 1 : 0 };
      }),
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
        const out: Record<string, unknown>[] = [];
        for (const row of proposals.values()) {
          if (where.businessId && row.businessId !== where.businessId) continue;
          if (where.capabilityName && row.capabilityName !== where.capabilityName) continue;
          if (
            where.status &&
            typeof where.status === 'object' &&
            'in' in (where.status as Record<string, unknown>)
          ) {
            const allowed = (where.status as { in: string[] }).in;
            if (!allowed.includes(String(row.status))) continue;
          }
          out.push(row);
        }
        return out;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `prop_r6a_${++seq}`;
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
          where: { id?: string | { in: string[] }; businessId?: string; capabilityName?: string; status?: string | { in: string[] } };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const [id, row] of proposals.entries()) {
            if (typeof where.id === 'string' && id !== where.id) continue;
            if (where.id && typeof where.id === 'object' && Array.isArray(where.id.in) && !where.id.in.includes(id)) continue;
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
  };

  const prisma = {
    client: {
      ...txClient,
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient)),
    },
  };
  const oversight = opts?.oversightNull ? null : makeOversight(opts?.tier ?? 3, opts?.requiresFormalApproval ?? true);
  const boundary = new KeyActionBoundaryService(
    prisma as never,
    { get: () => oversight } as never,
  );
  return {
    boundary,
    proposals,
    idempotencyKeys,
    prisma,
    oversight,
    setKillSwitch: (v: boolean) => {
      globalKillSwitch = v;
    },
    setApproverTier: (uid: string, tier: number) => {
      approverTierOverride[uid] = tier;
    },
  };
}

describe('IA-012 R6 Packet A — Hardening, D-384 Rulings, and Mutation Pins', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.KEY_DISABLED;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  // ── D-384 Ruling 1 + R5A-S3 + R5A-S7: membership-role OWNER only; ZERO SUPER_ADMIN bypass ──
  it('D-384-R1 / R5A-S3 / R5A-S7: owner check uses Membership.role===OWNER only (ignores stale Business.ownerId) and refuses platform SUPER_ADMIN bypass without OWNER membership', async () => {
    // 1. Stale Business.ownerId holding ADMIN membership cannot self-approve
    const fxStale = makeBoundaryFixture({ ownerIdOnBusiness: STALE_OWNER_ADMIN });
    const staleProp = await fxStale.boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Stale owner attempt' },
      { surface: 'PROPOSAL', principalUserId: STALE_OWNER_ADMIN },
    );
    await expect(
      fxStale.boundary.recordEvidence(BIZ_A, staleProp.actionId, STALE_OWNER_ADMIN),
    ).rejects.toThrow(ForbiddenException);
    expect(await fxStale.boundary.isActiveBusinessOwner(BIZ_A, STALE_OWNER_ADMIN)).toBe(false);

    // 2. Stale Business.ownerId holding STAFF membership is NOT owner
    const fxStaleStaff = makeBoundaryFixture({ ownerIdOnBusiness: STALE_OWNER_STAFF });
    expect(await fxStaleStaff.boundary.isActiveBusinessOwner(BIZ_A, STALE_OWNER_STAFF)).toBe(false);

    // 3. Platform SUPER_ADMIN without membership cannot self-approve, approve, pass human_manual, or pass owner-approver check
    const fxSuper = makeBoundaryFixture();
    await expect(
      fxSuper.boundary.prepareGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Super admin call' },
        { surface: 'PROPOSAL', principalUserId: SUPER_ADMIN_NO_MEM },
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'PRINCIPAL_NOT_AUTHORIZED' });

    const staffProp = await fxSuper.boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Staff call' },
      { surface: 'PROPOSAL', principalUserId: STAFF_A },
    );
    await expect(
      fxSuper.boundary.recordEvidence(BIZ_A, staffProp.actionId, SUPER_ADMIN_NO_MEM),
    ).rejects.toThrow(ForbiddenException);
    expect(await fxSuper.boundary.isActiveBusinessOwner(BIZ_A, SUPER_ADMIN_NO_MEM)).toBe(false);

    await expect(
      fxSuper.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Human manual bypass' },
        { surface: 'PROPOSAL', principalUserId: SUPER_ADMIN_NO_MEM, actorOrigin: 'human_manual' },
        async () => 'should-not-run',
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'PRINCIPAL_NOT_AUTHORIZED' });

    // 4. Positive control: genuine Membership.role === 'OWNER' still self-approves and passes owner check
    expect(await fxSuper.boundary.isActiveBusinessOwner(BIZ_A, OWNER_MEMBER)).toBe(true);
    const ownerProp = await fxSuper.boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Genuine owner call' },
      { surface: 'PROPOSAL', principalUserId: OWNER_MEMBER },
    );
    const approved = await fxSuper.boundary.recordEvidence(BIZ_A, ownerProp.actionId, OWNER_MEMBER);
    expect(approved.status).toBe('APPROVED');
  });

  // ── D-384 Ruling 2 + F3 + R5A-S2 + R5A-S4 + R5A-S5: ALL 6 KEY outbound send paths pinned OFF for v1 ──
  it('D-384-R2 / F3 / R5A-S2 / R5A-S4 / R5A-S5: all 6 KEY outbound send paths (message, WhatsApp, email, broadcast, reply, makeCall) are pinned OFF in v1', async () => {
    const { boundary } = makeBoundaryFixture({ tier: 1, requiresFormalApproval: false });
    const commsMocks = {
      sendMessage: vi.fn(async () => ({ id: 'msg_1' })),
      sendWhatsapp: vi.fn(async () => ({ id: 'wa_1' })),
      sendEmail: vi.fn(async () => ({ id: 'em_1' })),
      sendBroadcast: vi.fn(async () => ({ id: 'bc_1' })),
      sendReply: vi.fn(async () => ({ id: 'rep_1' })),
    };
    const commsAdapter = new CommunicationsAdapterService(commsMocks as never, boundary);

    // No half-built propose helpers remain on adapters
    expect((commsAdapter as unknown as Record<string, unknown>).proposeOutboundMessage).toBeUndefined();

    // 1. sendMessage (direct + connector command)
    await expect(
      commsAdapter.sendMessage({ businessId: BIZ_A, contactId: 'c1', channel: 'email', body: 'hi' }),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    await expect(
      commsAdapter.execute({
        module: 'communications',
        action: 'send_message',
        businessId: BIZ_A,
        userId: OWNER_MEMBER,
        parameters: { contactId: 'c1', channel: 'email', body: 'hi' },
      } as never),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(commsMocks.sendMessage).not.toHaveBeenCalled();

    // 2. sendWhatsapp
    await expect(
      commsAdapter.sendWhatsapp({ businessId: BIZ_A, contactId: 'c1', body: 'hi' }),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(commsMocks.sendWhatsapp).not.toHaveBeenCalled();

    // 3. sendEmail
    await expect(
      commsAdapter.sendEmail({ businessId: BIZ_A, contactId: 'c1', subject: 's', body: 'hi' }),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(commsMocks.sendEmail).not.toHaveBeenCalled();

    // 4. sendBroadcast (R5A-S4: must NOT clear as tier-1 digest)
    await expect(
      commsAdapter.sendBroadcast({
        businessId: BIZ_A,
        segment: 'all',
        channel: 'email',
        body: 'blast',
        sender: { id: OWNER_MEMBER },
      } as never),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(commsMocks.sendBroadcast).not.toHaveBeenCalled();

    // 5. sendReply on BOTH CommunicationsAdapterService and InboxAdapterService (R5A-S5)
    await expect(
      commsAdapter.sendReply({ businessId: BIZ_A, conversationId: 'conv_1', body: 'reply' } as never),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(commsMocks.sendReply).not.toHaveBeenCalled();

    const addReplySpy = vi.fn(async () => ({ id: 'inbox_rep_1' }));
    const inboxAdapter = new InboxAdapterService({ addReply: addReplySpy } as never, {} as never, {} as never);
    await expect(
      inboxAdapter.sendReply({ businessId: BIZ_A, threadId: 'th_1', body: 'reply' }),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(addReplySpy).not.toHaveBeenCalled();

    // 6. KeyCortexPhoneService.makeCall pinned OFF in v1 (and proposeOutboundCall removed)
    const phoneSvc = new KeyCortexPhoneService({} as never, {} as never, {} as never, {} as never, boundary);
    expect((phoneSvc as unknown as Record<string, unknown>).proposeOutboundCall).toBeUndefined();
    await expect(
      phoneSvc.makeCall('+12125551234', 'Hello', BIZ_A, 'prop_any', OWNER_MEMBER),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
  });

  // ── R5A-S1 + D-384 Ruling 3: all phone mutations stamp phoneUpdatedAt & clear owner approval; null stamp fails closed; DB trigger present ──
  it('R5A-S1 / D-384-R3: secondaryPhone/whatsappNumber updateContact calls stamp phoneUpdatedAt and clear owner approval; migration installs Postgres trigger; null phoneUpdatedAt and mismatched approved phone require owner', async () => {
    // 1. Migration SQL installs BEFORE INSERT OR UPDATE trigger on "contacts"
    const migSql = fs.readFileSync(
      path.resolve(
        __dirname,
        '../../../../../../packages/db/prisma/migrations/20261202000000_ia012_r7_contact_phone_trigger/migration.sql',
      ),
      'utf8',
    );
    expect(migSql).toMatch(/CREATE TRIGGER\s+trg_contacts_stamp_phone_updated_at/i);
    expect(migSql).toMatch(/BEFORE INSERT OR UPDATE ON "contacts"/i);
    expect(migSql).toMatch(/NEW\.phone_updated_at\s*:=\s*\(NOW\(\)\s+AT\s+TIME\s+ZONE\s+'UTC'\)/i);
    expect(migSql).toMatch(/NEW\.phone_voice_approved_at\s*:=\s*NULL/i);

    // 2. CrmService.updateContact on secondaryPhone-only AND whatsappNumber-only changes resets phoneUpdatedAt + clears approval
    const updatePayloads: Array<Record<string, unknown>> = [];
    const oldDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const existingContact = {
      id: 'cnt_s1',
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
      phoneVoiceApprovedBy: OWNER_MEMBER,
      phoneVoiceApprovedPhone: '+12125551111',
      deletedAt: null,
      archivedAt: null,
    };

    const tx: Record<string, unknown> = {
      $queryRaw: vi.fn(async () => [{ id: 'cnt_s1' }]),
      business: { findUnique: vi.fn(async () => ({ country: 'US' })) },
      contact: {
        findMany: vi.fn(async () => []),
        findFirst: vi.fn(async () => existingContact),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          updatePayloads.push(data);
          return { ...existingContact, ...data };
        }),
      },
      contactEvent: { create: vi.fn(async () => ({ id: 'evt_1' })) },
      contactDataIssue: {
        updateMany: vi.fn(async () => ({ count: 0 })),
        findFirst: vi.fn(async () => null),
      },
    };
    const crm = new CrmService(
      { client: { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) } } as never,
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

    await crm.updateContact({ businessId: BIZ_A, contactId: 'cnt_s1', secondaryPhone: '+12125552222' });
    expect(updatePayloads[0].phoneUpdatedAt).toBeInstanceOf(Date);
    expect(updatePayloads[0].phoneVoiceApprovedAt).toBeNull();
    expect(updatePayloads[0].phoneVoiceApprovedPhone).toBeNull();

    await crm.updateContact({ businessId: BIZ_A, contactId: 'cnt_s1', whatsappNumber: '+12125553333' });
    expect(updatePayloads[1].phoneUpdatedAt).toBeInstanceOf(Date);
    expect(updatePayloads[1].phoneVoiceApprovedAt).toBeNull();

    // 3. PhoneVoiceController treats null phoneUpdatedAt as NOT established AND enforces exact phoneVoiceApprovedPhone match
    process.env.TWILIO_ACCOUNT_SID = 'ACr6atestaccountsid0000000000000';
    process.env.TWILIO_AUTH_TOKEN = 'r6a_test_auth_token_32chars_ok!!';
    process.env.TWILIO_PHONE_NUMBER = '+12125550000';
    vi.spyOn(twilio.RequestClient.prototype, 'request').mockResolvedValue({
      statusCode: 201,
      body: { sid: 'CA_r6a', status: 'queued' },
      headers: {},
    } as never);

    const { prisma: basePrisma, oversight } = makeBoundaryFixture();
    const pvTx = basePrisma.client as Record<string, unknown>;
    pvTx.business = {
      findFirst: vi.fn(async () => ({
        id: BIZ_A,
        ownerId: OWNER_MEMBER,
        country: 'US',
        metaData: { phoneVoice: { allowedCountries: ['US'] } },
      })),
      findUnique: vi.fn(async () => ({
        id: BIZ_A,
        ownerId: OWNER_MEMBER,
        country: 'US',
        metaData: { phoneVoice: { allowedCountries: ['US'] } },
      })),
    };
    const contactsList: Array<Record<string, unknown>> = [
      {
        id: 'cnt_null_stamp',
        businessId: BIZ_A,
        phone: '+12125554444',
        phoneNormalized: '+12125554444',
        secondaryPhone: null,
        whatsappNumber: null,
        doNotContact: false,
        archivedAt: null,
        deletedAt: null,
        createdAt: oldDate,
        phoneUpdatedAt: null, // Unstamped legacy/rogue row -> MUST fail closed (requiresOwnerApproval: true)
        phoneVoiceApprovedAt: null,
        phoneVoiceApprovedBy: null,
        phoneVoiceApprovedPhone: null,
      },
      {
        id: 'cnt_mismatch_approved',
        businessId: BIZ_A,
        phone: '+12125551111',
        phoneNormalized: '+12125551111',
        secondaryPhone: '+12125556666',
        whatsappNumber: null,
        doNotContact: false,
        archivedAt: null,
        deletedAt: null,
        createdAt: new Date(),
        phoneUpdatedAt: new Date(),
        phoneVoiceApprovedAt: new Date(),
        phoneVoiceApprovedBy: OWNER_MEMBER,
        phoneVoiceApprovedPhone: '+12125551111', // Approved for primary ONLY, NOT secondary +12125556666
      },
    ];
    pvTx.contact = {
      findMany: vi.fn(async ({ where }: { where: { OR?: Array<Record<string, unknown>> } }) => {
        const orList = where.OR ?? [];
        return contactsList.filter((c) =>
          orList.some((clause) => Object.entries(clause).every(([k, v]) => c[k] === v)),
        );
      }),
    };

    const mod = await Test.createTestingModule({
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
          ctx.switchToHttp().getRequest().user = { id: STAFF_A, role: 'USER' };
          return true;
        },
      })
      .compile();
    const app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    try {
      const nullStampRes = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/propose')
        .send({ to: '+12125554444', purpose: 'Null stamp', businessId: BIZ_A });
      expect(nullStampRes.status).toBe(201);
      expect(nullStampRes.body.requiresOwnerApproval).toBe(true);

      const mismatchRes = await request(app.getHttpServer())
        .post('/api/v1/cortex/phone/outbound/propose')
        .send({ to: '+12125556666', purpose: 'Secondary unapproved', businessId: BIZ_A });
      expect(mismatchRes.status).toBe(201);
      expect(mismatchRes.body.requiresOwnerApproval).toBe(true);
    } finally {
      await app.close();
    }
  });

  // ── R5A-S6 + R5A-S12: standing approval non-null configHash, 2099 expiry, runKey claim, superseding, requester-scoped dedupe ──
  it('R5A-S6 / R5A-S12: proactive_delegation_action requires non-empty configHash, sets >1yr standing expiry, claims runKey once per tick, supports voidStandingProposalsForTarget, and scopes propose dedupe by requester', async () => {
    // 1. Missing or empty configHash is rejected at envelope build
    expect(() =>
      buildGovernedEffectEnvelope({
        businessId: BIZ_A,
        capability: 'proactive_delegation_action',
        rawArgs: { loopType: 'weekly_hygiene', actionKind: 'delegation_loop', targetId: 'loop_1' },
      }),
    ).toThrow(ActionEnvelopeError);

    const { boundary, proposals } = makeBoundaryFixture({ tier: 2 });

    // 2. Propose dedupe is scoped by requestedBy (STAFF_A vs STAFF_B get distinct proposals)
    const propA = await boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Dedupe scope' },
      { surface: 'PROPOSAL', principalUserId: STAFF_A },
    );
    const propB = await boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Dedupe scope' },
      { surface: 'PROPOSAL', principalUserId: STAFF_B },
    );
    expect(propA.actionId).not.toBe(propB.actionId);

    // 3. Standing approval expiry is > 1 year (pins 2099 vs 24h)
    const loopArgs = {
      loopType: 'weekly_hygiene',
      actionKind: 'delegation_loop',
      targetId: 'loop_r6_1',
      configHash: 'sha256_cfg_v1',
    };
    const loopProp = await boundary.prepareGovernedEffect(
      BIZ_A,
      'proactive_delegation_action',
      loopArgs,
      { surface: 'PROPOSAL', principalUserId: OWNER_MEMBER },
    );
    const approved = await boundary.recordEvidence(BIZ_A, loopProp.actionId, OWNER_MEMBER);
    const oneYearFromNow = Date.now() + 365 * 24 * 60 * 60 * 1000;
    expect((approved.evidenceExpiresAt as Date).getTime()).toBeGreaterThan(oneYearFromNow);

    // 4. Standing run with runKey claims idempotency key so a concurrent worker on the same tick cannot run twice
    const effectFn = vi.fn(async () => ({ ran: true }));
    await boundary.admitGovernedEffect(
      BIZ_A,
      'proactive_delegation_action',
      loopArgs,
      { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: loopProp.actionId, runKey: 'tick_1' },
      effectFn,
    );
    await expect(
      boundary.admitGovernedEffect(
        BIZ_A,
        'proactive_delegation_action',
        loopArgs,
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: loopProp.actionId, runKey: 'tick_1' },
        effectFn,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'APPROVAL_REQUIRED' });
    expect(effectFn).toHaveBeenCalledTimes(1);

    // 5. voidStandingProposalsForTarget voids prior standing approvals so A -> B -> A cannot resurrect A
    const voided = await (
      boundary as unknown as {
        voidStandingProposalsForTarget: (
          businessId: string,
          capabilityName: string,
          targetId: string,
        ) => Promise<number>;
      }
    ).voidStandingProposalsForTarget(BIZ_A, 'proactive_delegation_action', 'loop_r6_1');
    expect(voided).toBe(1);
    expect(proposals.get(loopProp.actionId)?.status).toBe('SUPERSEDED');
  });

  // ── R5A-S8 + S8 source sanitization + safe informative helpdesk refusal messages ──
  it('R5A-S8 / S8: ActionNotClearedError sanitizes ID diagnostics at construction while keeping safe informative helpdesk refusals, and KeyCortexConnectorService + GlobalHttpExceptionFilter return safe messages', async () => {
    // 1. Raw ID diagnostic is sanitized at construction
    const rawDiagErr = new ActionNotClearedError(
      'PRINCIPAL_NOT_AUTHORIZED',
      'Approver usr_secret_99 in biz_secret_1 lacks tier 3',
      'prop_1',
      'AWAITING_APPROVAL',
    );
    expect(rawDiagErr.message).not.toContain('usr_secret_99');
    expect(rawDiagErr.message).not.toContain('biz_secret_1');

    // 2. Safe informative helpdesk messages (no user/business IDs) are preserved
    const helpdeskErr = new ActionNotClearedError(
      'CONTROL_EVIDENCE_REQUIRED',
      'Not executed: this ticket has been sent for approval (proposal prop_abc). Tier 3 required.',
      'prop_abc',
      'AWAITING_APPROVAL',
    );
    expect(helpdeskErr.message).toContain('sent for approval');
    expect(helpdeskErr.message).toContain('prop_abc');

    // 3. KeyCortexConnectorService returns safe refusal on ActionNotClearedError (R5A-S8)
    const connector = Object.create(KeyCortexConnectorService.prototype) as KeyCortexConnectorService;
    Object.assign(connector as unknown as Record<string, unknown>, {
      logger: { error: vi.fn() },
      adapterMap: {
        communications: {
          execute: vi.fn(async () => {
            throw new ActionNotClearedError(
              'PRINCIPAL_NOT_AUTHORIZED',
              'Principal usr_leak_1 is not an active member of business biz_leak_2',
              null,
              'DENIED',
            );
          }),
        },
      },
    });
    const res = await connector.execute({
      module: 'communications',
      action: 'send_message',
      businessId: BIZ_A,
      userId: STAFF_A,
      parameters: {},
    } as never);
    expect(res.success).toBe(false);
    expect(res.error).toBe(safeBoundaryRefusalMessage('PRINCIPAL_NOT_AUTHORIZED'));
    expect(res.error).not.toContain('usr_leak_1');
    expect(res.error).not.toContain('biz_leak_2');

    // 4. GlobalHttpExceptionFilter maps EXECUTION_FAILED & ActionNotClearedError cleanly without leaking IDs
    const filter = new GlobalHttpExceptionFilter();
    const jsonSpy = vi.fn();
    const statusSpy = vi.fn(() => ({ json: jsonSpy }));
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: statusSpy }),
        getRequest: () => ({ method: 'POST', url: '/test', headers: {} }),
      }),
    };
    filter.catch(
      new ActionNotClearedError('EXECUTION_FAILED', 'failed for usr_secret_1 in biz_secret_2', 'p1', 'DENIED'),
      host as never,
    );
    expect(statusSpy).toHaveBeenCalledWith(403);
    const body = jsonSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(String(body.message)).not.toContain('usr_secret_1');
    expect(String(body.message)).not.toContain('biz_secret_2');
    expect(body.message).toBe(safeBoundaryRefusalMessage('EXECUTION_FAILED'));
    expect(safeBoundaryRefusalMessage('EXECUTION_FAILED')).not.toBe(
      'Action is not cleared by the governance boundary',
    );
  });

  // ── R5A-S9: voidAction cannot overwrite an EXECUTED governed action ──
  it('R5A-S9: admitGovernedEffect takes the execution claim key so voidAction cannot overwrite an EXECUTED governed proposal', async () => {
    const { boundary, proposals, idempotencyKeys } = makeBoundaryFixture();
    const args = { to: '+12125551234', purpose: 'Race test' };
    const prop = await boundary.prepareGovernedEffect(BIZ_A, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: STAFF_A,
    });
    await boundary.recordEvidence(BIZ_A, prop.actionId, OWNER_MEMBER);

    await boundary.admitGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      args,
      { surface: 'PROPOSAL', principalUserId: STAFF_A, actionId: prop.actionId },
      async () => ({ sid: 'CA_1' }),
    );
    expect(proposals.get(prop.actionId)?.status).toBe('EXECUTED');
    expect(idempotencyKeys.size).toBe(1);

    // Attempting to void the executed governed action MUST throw ConflictException and preserve EXECUTED
    await expect(
      boundary.voidAction(BIZ_A, prop.actionId, 'CANCELLED', OWNER_MEMBER),
    ).rejects.toThrow(ConflictException);
    expect(proposals.get(prop.actionId)?.status).toBe('EXECUTED');
  });

  // ── Retry attempt bound (< 2) + Packet A standalone R4 pins (S5, KEY_DISABLED, killSwitch, live approver demotion) ──
  it('N1/F5 retry bound & Packet A standalone R4 pins: retry refuses 3rd attempt (attempts < 2), missing oversight fails closed, KEY_DISABLED & killSwitch refuse, and demoted approver is refused', async () => {
    // 1. Retry attempt bound: attempts=1 retryable, attempts=2 NOT retryable -> 3rd attempt refused
    const fxRetry = makeBoundaryFixture();
    const args = { to: '+12125551234', purpose: 'Retry bound' };
    const prop = await fxRetry.boundary.prepareGovernedEffect(BIZ_A, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: STAFF_A,
    });
    await fxRetry.boundary.recordEvidence(BIZ_A, prop.actionId, OWNER_MEMBER);

    const alwaysPreDispatchFail = vi.fn(async () => {
      throw Object.assign(new Error('pre-dispatch connect refused'), { effectNotApplied: true });
    });

    // Attempt 1 -> FAILED, retryable: true, attempts: 1
    await expect(
      fxRetry.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_A, actionId: prop.actionId },
        alwaysPreDispatchFail,
      ),
    ).rejects.toThrow('pre-dispatch connect refused');
    expect((fxRetry.proposals.get(prop.actionId)?.outcomeEvidence as Record<string, unknown>)?.retryable).toBe(true);

    // Attempt 2 -> FAILED, retryable: false, attempts: 2
    await expect(
      fxRetry.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_A, actionId: prop.actionId },
        alwaysPreDispatchFail,
      ),
    ).rejects.toThrow('pre-dispatch connect refused');
    expect((fxRetry.proposals.get(prop.actionId)?.outcomeEvidence as Record<string, unknown>)?.retryable).toBe(false);

    // Attempt 3 -> REFUSED (APPROVAL_REQUIRED), effectFn called strictly 2 times
    await expect(
      fxRetry.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_A, actionId: prop.actionId },
        alwaysPreDispatchFail,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'APPROVAL_REQUIRED' });
    expect(alwaysPreDispatchFail).toHaveBeenCalledTimes(2);

    // 2. S5: missing AiOversightService fails closed (AUTONOMY_DENIED)
    const fxNoOversight = makeBoundaryFixture({ oversightNull: true });
    const noOversightFn = vi.fn(async () => 'never');
    await expect(
      fxNoOversight.boundary.admitGovernedEffect(
        BIZ_A,
        'key_cortex_notification',
        { kind: 'INFO', title: 'Test' },
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null },
        noOversightFn,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'AUTONOMY_DENIED' });
    expect(noOversightFn).not.toHaveBeenCalled();

    // 3. KEY_DISABLED=true refuses 503 inside admitGovernedEffect
    const fxGuards = makeBoundaryFixture({ tier: 1, requiresFormalApproval: false });
    const guardedFn = vi.fn(async () => 'never');
    process.env.KEY_DISABLED = 'true';
    await expect(
      fxGuards.boundary.admitGovernedEffect(
        BIZ_A,
        'key_cortex_notification',
        { kind: 'INFO', title: 'Test' },
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null },
        guardedFn,
      ),
    ).rejects.toThrow(ServiceUnavailableException);
    delete process.env.KEY_DISABLED;

    // 4. globalKillSwitch=true refuses KILL_SWITCH_ACTIVE inside admitGovernedEffect
    fxGuards.setKillSwitch(true);
    await expect(
      fxGuards.boundary.admitGovernedEffect(
        BIZ_A,
        'key_cortex_notification',
        { kind: 'INFO', title: 'Test' },
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null },
        guardedFn,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'KILL_SWITCH_ACTIVE' });
    fxGuards.setKillSwitch(false);
    expect(guardedFn).not.toHaveBeenCalled();

    // 5. Live approver authority check: approver demoted after approval is refused
    const fxDemote = makeBoundaryFixture();
    const demoteProp = await fxDemote.boundary.prepareGovernedEffect(BIZ_A, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: STAFF_A,
    });
    await fxDemote.boundary.recordEvidence(BIZ_A, demoteProp.actionId, ADMIN_USER);
    fxDemote.setApproverTier(ADMIN_USER, 1); // Demoted from tier 3 -> tier 1 after approval!
    await expect(
      fxDemote.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: STAFF_A, actionId: demoteProp.actionId },
        guardedFn,
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'PRINCIPAL_NOT_AUTHORIZED' });
    expect(guardedFn).not.toHaveBeenCalled();
  });

  // ── ContactAuditService excludes server-only phone governance stamps ──
  it('ContactAuditService.diff skips phoneUpdatedAt and phoneVoiceApproved* server governance columns', () => {
    const auditSvc = new ContactAuditService({} as never);
    const diff = auditSvc.diff(
      {
        whatsappNumber: null,
        phoneUpdatedAt: null,
        phoneVoiceApprovedAt: new Date('2026-01-01T00:00:00Z'),
        phoneVoiceApprovedBy: OWNER_MEMBER,
        phoneVoiceApprovedPhone: '+12125551111',
      },
      {
        whatsappNumber: '+18687550145',
        phoneUpdatedAt: new Date('2026-12-01T00:00:00Z'),
        phoneVoiceApprovedAt: null,
        phoneVoiceApprovedBy: null,
        phoneVoiceApprovedPhone: null,
      },
    );
    expect(diff.changed).toEqual(['whatsappNumber']);
  });
});
