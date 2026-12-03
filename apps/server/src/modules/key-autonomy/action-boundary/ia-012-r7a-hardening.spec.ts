/**
 * IA-012 Packet A R7 — Tests-first RED suite (one claim per test).
 *
 * Covers every R6 review finding assigned to Packet A R7:
 *  1. R6A-C1 / R6A-S2 (D-384 R1): SUPER_ADMIN with STAFF tier-1 membership refused on recordEvidence (tier 3)
 *  2. R6A-C1 / R6A-S2 (D-384 R1): SUPER_ADMIN with STAFF tier-1 membership refused on human_manual tier-3 admit
 *  3. R6A-C1 / R6A-S2 (D-384 R1): SUPER_ADMIN demoted to STAFF tier-1 refused on live approver re-check at admit
 *  4. R6A-S1 / R6A-C2 (D-389): KeyInboxAdapterService tool `key_inbox.send_reply` pinned OFF for v1
 *  5. R6A-S1 / R6A-C2 (D-389): FlowOrchestratorService tool `send_message_with_approval` pinned OFF for v1
 *  6. R6A-S1 / R6A-C2 (D-389): FlowOrchestratorService tool `comms_send_broadcast` pinned OFF for v1
 *  7. R6A-S1 / R6A-C2 (D-389): FlowOrchestratorService tool `inbox_reply_thread` pinned OFF for v1
 *  8. R6A-S3 / R6A-S4 / R6A-S6 / R6A-C6: R5 migration restored cleanly; new R7 migration creates UTC + INSERT-hardened trigger
 *  9. R6A-S5: POST /outbound/approve-contact refuses missing phone (400) and writes ContactAuditEntry on approval
 * 10. R6A-S7: Standing governed capability refuses admitGovernedEffect when runKey is omitted/blank
 * 11. R6A-S8: Dead `key_cortex_outbound_message` capability removed from GOVERNED_EFFECT_CAPABILITIES
 * 12. R6A-S9 / R6A-C5: sanitizeActionNotClearedMessage scrubs CUIDs and preserves legitimate ID-free messages
 * 13. R6A-C7: No mock fallback in production voidStandingProposalsForTarget and no dead buildOutboundTwiml
 * 14. R6B-C7: phone-voice-outbound-boundary.spec.ts restores KEY_DISABLED in afterEach (no env leak)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GOVERNED_EFFECT_CAPABILITIES,
  sanitizeActionNotClearedMessage,
} from './action-envelope';
import { ActionNotClearedError, KeyActionBoundaryService } from './key-action-boundary.service';
import { KeyInboxAdapterService } from '../../key-cortex/organs/key-inbox-adapter.service';
import { FlowOrchestratorService } from '../../ai/flow-orchestrator.service';
import { PhoneVoiceController } from '../../phone-voice/phone-voice.controller';

const BIZ_A = 'biz_r7a_1';
const STAFF_REQ = 'usr_r7a_staff_req';
const SUPER_ADMIN_STAFF = 'usr_r7a_super_staff';
const OWNER_USER = 'usr_r7a_owner';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');

function buildGovernedFixture(opts?: {
  superAdminMembershipRole?: 'STAFF' | 'ADMIN' | 'OWNER';
  superAdminMaxTier?: number | null;
}) {
  let superRole = opts?.superAdminMembershipRole ?? 'STAFF';
  let superTier = opts?.superAdminMaxTier !== undefined ? opts.superAdminMaxTier : 1;
  let seq = 0;
  const proposals = new Map<string, Record<string, unknown>>();
  const idempotencyKeys = new Set<string>();

  const tx: Record<string, unknown> = {
    $queryRaw: vi.fn(async () => [{ id: BIZ_A }]),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        role: where.id === SUPER_ADMIN_STAFF ? 'SUPER_ADMIN' : 'USER',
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
    membership: {
      findUnique: vi.fn(async ({ where }: { where: { userId_businessId: { userId: string; businessId: string } } }) => {
        const { userId, businessId } = where.userId_businessId;
        if (businessId !== BIZ_A) return null;
        if (userId === OWNER_USER) {
          return { id: 'mem_owner', role: 'OWNER', maxApprovalTier: 4, permissionScopes: {} };
        }
        if (userId === STAFF_REQ) {
          return { id: 'mem_staff', role: 'STAFF', maxApprovalTier: 1, permissionScopes: { crm: 'write' } };
        }
        if (userId === SUPER_ADMIN_STAFF) {
          return {
            id: 'mem_super_staff',
            role: superRole,
            maxApprovalTier: superTier,
            permissionScopes: { crm: 'write', automations: 'write' },
          };
        }
        return null;
      }),
    },
    idempotencyKey: {
      create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
        const key = `${data.businessId}:${data.idempotencyKey}`;
        if (idempotencyKeys.has(key)) {
          const dup = new Error('Unique constraint failed') as Error & { code?: string };
          dup.code = 'P2002';
          throw dup;
        }
        idempotencyKeys.add(key);
        return data;
      }),
      deleteMany: vi.fn(async ({ where }: { where: { businessId: string; idempotencyKey: string } }) => {
        const key = `${where.businessId}:${where.idempotencyKey}`;
        const deleted = idempotencyKeys.delete(key);
        return { count: deleted ? 1 : 0 };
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
        const id = `prop_r7a_${++seq}`;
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
        async ({ where, data }: { where: { id?: string | { in: string[] }; status?: string | { in: string[] } }; data: Record<string, unknown> }) => {
          let count = 0;
          for (const [id, row] of proposals.entries()) {
            if (typeof where.id === 'string' && id !== where.id) continue;
            if (where.id && typeof where.id === 'object' && 'in' in where.id && !where.id.in.includes(id)) continue;
            if (typeof where.status === 'string' && row.status !== where.status) continue;
            if (where.status && typeof where.status === 'object' && 'in' in where.status && !where.status.in.includes(String(row.status))) continue;
            proposals.set(id, { ...row, ...data });
            count += 1;
          }
          return { count };
        },
      ),
    },
    aiExecutionLog: { create: vi.fn(async () => ({})) },
  };

  const prisma = {
    client: {
      ...tx,
      $transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(tx)),
    },
  };

  const oversight = {
    evaluate: vi.fn(async () => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval: false,
      requiresAdminApproval: false,
      tier: 4,
      reason: 'Full autonomy',
    })),
  };

  const moduleRef = {
    get: vi.fn((token: unknown) => {
      if (token === oversight || String((token as { name?: string })?.name) === 'AiOversightService') {
        return oversight;
      }
      return undefined;
    }),
  };

  const boundary = new KeyActionBoundaryService(prisma as never, moduleRef as never);
  return {
    boundary,
    proposals,
    setSuperMembership(role: 'STAFF' | 'ADMIN' | 'OWNER', tier: number | null) {
      superRole = role;
      superTier = tier;
    },
  };
}

describe('IA-012 Packet A R7 — single-claim RED proofs', () => {
  afterEach(() => {
    delete process.env.KEY_DISABLED;
  });

  // 1. R6A-C1 / R6A-S2: recordEvidence with SUPER_ADMIN + STAFF tier-1 membership
  it('R6A-C1 / R6A-S2 (recordEvidence): SUPER_ADMIN holding STAFF tier-1 membership is refused approving tier-3 phone_voice_outbound_call', async () => {
    const fx = buildGovernedFixture({ superAdminMembershipRole: 'STAFF', superAdminMaxTier: 1 });
    const prop = await fx.boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Follow-up' },
      { surface: 'PROPOSAL', principalUserId: STAFF_REQ },
    );
    await expect(fx.boundary.recordEvidence(BIZ_A, prop.actionId, SUPER_ADMIN_STAFF)).rejects.toThrow(
      ForbiddenException,
    );
  });

  // 2. R6A-C1 / R6A-S2: human_manual tier-3 admitGovernedEffect with SUPER_ADMIN + STAFF tier-1 membership
  it('R6A-C1 / R6A-S2 (human_manual): SUPER_ADMIN holding STAFF tier-1 membership is refused tier-3 human_manual execution', async () => {
    const fx = buildGovernedFixture({ superAdminMembershipRole: 'STAFF', superAdminMaxTier: 1 });
    const effect = vi.fn(async () => 'ran');
    await expect(
      fx.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Follow-up' },
        { surface: 'PROPOSAL', principalUserId: SUPER_ADMIN_STAFF, actorOrigin: 'human_manual' },
        effect,
      ),
    ).rejects.toMatchObject({ code: 'PRINCIPAL_NOT_AUTHORIZED' });
    expect(effect).not.toHaveBeenCalled();
  });

  // 3. R6A-C1 / R6A-S2: live approver re-check when SUPER_ADMIN approver is demoted from ADMIN to STAFF tier 1
  it('R6A-C1 / R6A-S2 (live approver): SUPER_ADMIN demoted from ADMIN to STAFF tier-1 after approving is refused at admission', async () => {
    const fx = buildGovernedFixture({ superAdminMembershipRole: 'ADMIN', superAdminMaxTier: 3 });
    const prop = await fx.boundary.prepareGovernedEffect(
      BIZ_A,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Follow-up' },
      { surface: 'PROPOSAL', principalUserId: STAFF_REQ },
    );
    await fx.boundary.recordEvidence(BIZ_A, prop.actionId, SUPER_ADMIN_STAFF);

    // Demote SUPER_ADMIN_STAFF to STAFF tier 1 before admission
    fx.setSuperMembership('STAFF', 1);
    const effect = vi.fn(async () => 'ran');
    await expect(
      fx.boundary.admitGovernedEffect(
        BIZ_A,
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Follow-up' },
        { surface: 'PROPOSAL', principalUserId: STAFF_REQ, actionId: prop.actionId },
        effect,
      ),
    ).rejects.toMatchObject({ code: 'PRINCIPAL_NOT_AUTHORIZED' });
    expect(effect).not.toHaveBeenCalled();
  });

  // 4. R6A-S1 / R6A-C2 / D-389: key_inbox.send_reply pinned OFF for v1
  it('R6A-S1 / R6A-C2 / D-389: key_inbox.send_reply organ tool is pinned OFF for v1 and never calls inbox.addReply', async () => {
    const addReply = vi.fn(async () => ({ message: { id: 'msg_1' }, sendResult: { success: true } }));
    const adapter = new KeyInboxAdapterService(
      { addReply } as never,
      {} as never,
      { subscribe: vi.fn(), emit: vi.fn() } as never,
    );
    const sendTool = adapter.listTools().find((t) => t.name === 'key_inbox.send_reply');
    expect(sendTool).toBeDefined();
    await expect(
      sendTool!.handler(
        { businessId: BIZ_A, userId: OWNER_USER } as never,
        { threadId: 'thr_1', contentText: 'Hello customer', mode: 'send' },
      ),
    ).rejects.toBeInstanceOf(ActionNotClearedError);
    expect(addReply).not.toHaveBeenCalled();
  });

  // 5. R6A-S1 / R6A-C2 / D-389: FlowOrchestratorService send_message_with_approval pinned OFF for v1
  it('R6A-S1 / R6A-C2 / D-389: flow tool send_message_with_approval is pinned OFF for v1 and never calls messageSender.sendMessage', async () => {
    const sendMessage = vi.fn(async () => ({ success: true, messageId: 'm_1' }));
    const orchestrator = Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>;
    orchestrator.prisma = {
      client: {
        contact: { findFirst: vi.fn(async () => ({ id: 'cnt_1', firstName: 'A', lastName: 'B', email: 'a@b.com' })) },
      },
    };
    orchestrator.messageSender = { sendMessage };
    orchestrator.getCrm = () => ({ addNote: vi.fn(async () => ({})) });
    orchestrator.getActivityLog = () => ({ createActivity: vi.fn(async () => ({})) });

    const exec = (
      orchestrator as {
        executeToolAction: (biz: string, toolName: string, args: Record<string, unknown>) => Promise<unknown>;
      }
    ).executeToolAction.bind(orchestrator);

    await expect(
      exec(BIZ_A, 'send_message_with_approval', {
        contactId: 'cnt_1',
        channel: 'email',
        subject: 'Hi',
        body: 'Hello',
      }),
    ).rejects.toBeInstanceOf(ActionNotClearedError);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  // 6. R6A-S1 / R6A-C2 / D-389: FlowOrchestratorService comms_send_broadcast pinned OFF for v1
  it('R6A-S1 / R6A-C2 / D-389: flow tool comms_send_broadcast is pinned OFF for v1 and never calls communications.sendBroadcast', async () => {
    const sendBroadcast = vi.fn(async () => ({ queued: 1 }));
    const orchestrator = Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>;
    orchestrator.contactBindMember = vi.fn(async () => OWNER_USER);
    orchestrator.getCommunications = () => ({ sendBroadcast });

    const exec = (
      orchestrator as {
        executeToolAction: (biz: string, toolName: string, args: Record<string, unknown>) => Promise<unknown>;
      }
    ).executeToolAction.bind(orchestrator);

    await expect(
      exec(BIZ_A, 'comms_send_broadcast', {
        segment: 'all',
        channel: 'email',
        body: 'Promo',
      }),
    ).rejects.toBeInstanceOf(ActionNotClearedError);
    expect(sendBroadcast).not.toHaveBeenCalled();
  });

  // 7. R6A-S1 / R6A-C2 / D-389: FlowOrchestratorService inbox_reply_thread pinned OFF for v1
  it('R6A-S1 / R6A-C2 / D-389: flow tool inbox_reply_thread is pinned OFF for v1 and never calls keyInbox.addReply', async () => {
    const addReply = vi.fn(async () => ({ message: { id: 'msg_1' }, sendResult: { success: true } }));
    const orchestrator = Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>;
    orchestrator.getKeyInbox = () => ({ addReply });

    const exec = (
      orchestrator as {
        executeToolAction: (biz: string, toolName: string, args: Record<string, unknown>) => Promise<unknown>;
      }
    ).executeToolAction.bind(orchestrator);

    await expect(
      exec(BIZ_A, 'inbox_reply_thread', {
        threadId: 'thr_1',
        body: 'Reply from KEY',
      }),
    ).rejects.toBeInstanceOf(ActionNotClearedError);
    expect(addReply).not.toHaveBeenCalled();
  });

  // 8. R6A-S3 / R6A-S4 / R6A-S6 / R6A-C6: R5 migration untouched; new R7 migration has UTC + INSERT hardening
  it('R6A-S3 / R6A-S4 / R6A-S6 / R6A-C6: R5 migration is column-only and a separate R7 migration defines the UTC INSERT-hardened trigger', () => {
    const r5Path = path.join(
      REPO_ROOT,
      'packages/db/prisma/migrations/20261201000000_ia012_r5_governance_columns/migration.sql',
    );
    const r7Path = path.join(
      REPO_ROOT,
      'packages/db/prisma/migrations/20261202000000_ia012_r7_contact_phone_trigger/migration.sql',
    );
    const r5Sql = fs.readFileSync(r5Path, 'utf8');
    expect(r5Sql).not.toContain('CREATE TRIGGER');
    expect(fs.existsSync(r7Path)).toBe(true);
    const r7Sql = fs.readFileSync(r7Path, 'utf8');
    expect(r7Sql).toMatch(/NOW\(\)\s+AT\s+TIME\s+ZONE\s+'UTC'/i);
    expect(r7Sql).not.toMatch(/:=\s*NOW\(\)\s*;/i);
    // INSERT branch must clear supplied approval columns too (R6A-S4)
    const insertBlock = r7Sql.slice(r7Sql.indexOf("TG_OP = 'INSERT'"), r7Sql.indexOf('RETURN NEW;'));
    expect(insertBlock).toContain('NEW.phone_voice_approved_at := NULL');
    expect(insertBlock).toContain('NEW.phone_voice_approved_by := NULL');
    expect(insertBlock).toContain('NEW.phone_voice_approved_phone := NULL');
  });

  // 9a. R6A-S5: approve-contact refuses missing phone (400)
  it('R6A-S5 (missing phone): approveOutboundContact refuses 400 when phone is omitted instead of silently picking a number', async () => {
    const auditCreate = vi.fn(async () => ({ id: 'aud_1' }));
    const contactUpdate = vi.fn(async () => ({}));
    const tx = {
      contact: { update: contactUpdate },
      contactAuditEntry: { create: auditCreate },
    };
    const prisma = {
      client: {
        contact: {
          findFirst: vi.fn(async () => ({
            id: 'cnt_1',
            phone: '+12125551234',
            phoneNormalized: '+12125551234',
            secondaryPhone: null,
            whatsappNumber: null,
            doNotContact: false,
            phoneVoiceApprovedAt: null,
            phoneVoiceApprovedBy: null,
            phoneVoiceApprovedPhone: null,
          })),
          update: contactUpdate,
        },
        contactAuditEntry: { create: auditCreate },
        $transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(tx)),
      },
    };
    const boundary = {
      isActiveBusinessOwner: vi.fn(async () => true),
      isBusinessOwnerOrSuperAdmin: vi.fn(async () => true),
    };
    const controller = new PhoneVoiceController(prisma as never, boundary as never);

    await expect(
      controller.approveOutboundContact(
        { contactId: 'cnt_1', businessId: BIZ_A },
        BIZ_A,
        { user: { id: OWNER_USER } } as never,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(contactUpdate).not.toHaveBeenCalled();
  });

  // 9b. R6A-S5: approve-contact writes ContactAuditEntry on explicit matching phone
  it('R6A-S5 (audit trail): approveOutboundContact writes ContactAuditEntry recording who approved which phone and when', async () => {
    const auditCreate = vi.fn(async () => ({ id: 'aud_1' }));
    const contactUpdate = vi.fn(async () => ({}));
    const tx = {
      contact: {
        update: contactUpdate,
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      contactAuditEntry: { create: auditCreate },
    };
    const prisma = {
      client: {
        contact: {
          findFirst: vi.fn(async () => ({
            id: 'cnt_1',
            phone: '+12125551234',
            phoneNormalized: '+12125551234',
            secondaryPhone: null,
            whatsappNumber: null,
            doNotContact: false,
            phoneVoiceApprovedAt: null,
            phoneVoiceApprovedBy: null,
            phoneVoiceApprovedPhone: null,
          })),
          update: contactUpdate,
        },
        contactAuditEntry: { create: auditCreate },
        $transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(tx)),
      },
    };
    const boundary = {
      isActiveBusinessOwner: vi.fn(async () => true),
      isBusinessOwnerOrSuperAdmin: vi.fn(async () => true),
    };
    const controller = new PhoneVoiceController(prisma as never, boundary as never);

    const res = await controller.approveOutboundContact(
      { contactId: 'cnt_1', businessId: BIZ_A, phone: '+12125551234' },
      BIZ_A,
      { user: { id: OWNER_USER } } as never,
    );
    expect(res.approvedPhone).toBe('+12125551234');
    expect(auditCreate).toHaveBeenCalledTimes(1);
    const auditArg = (auditCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(auditArg.businessId).toBe(BIZ_A);
    expect(auditArg.contactId).toBe('cnt_1');
    expect(auditArg.changedFields).toEqual(
      expect.arrayContaining(['phoneVoiceApprovedPhone', 'phoneVoiceApprovedBy']),
    );
  });

  // 10. R6A-S7: standing governed capability refuses omitted/blank runKey
  it('R6A-S7: standing governed capability refuses admitGovernedEffect when runKey is omitted', async () => {
    const fx = buildGovernedFixture();
    const prop = await fx.boundary.prepareGovernedEffect(
      BIZ_A,
      'proactive_delegation_action',
      { targetId: 'loop_1', configHash: 'hash_abc' },
      { surface: 'PROPOSAL', principalUserId: OWNER_USER },
    );
    await fx.boundary.recordEvidence(BIZ_A, prop.actionId, OWNER_USER);

    const effect = vi.fn(async () => 'ran');
    await expect(
      fx.boundary.admitGovernedEffect(
        BIZ_A,
        'proactive_delegation_action',
        { targetId: 'loop_1', configHash: 'hash_abc' },
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: prop.actionId },
        effect,
      ),
    ).rejects.toBeInstanceOf(ActionNotClearedError);
    expect(effect).not.toHaveBeenCalled();
  });

  // 11. R6A-S8: dead key_cortex_outbound_message removed
  it('R6A-S8: dead key_cortex_outbound_message capability is removed from GOVERNED_EFFECT_CAPABILITIES', () => {
    expect('key_cortex_outbound_message' in GOVERNED_EFFECT_CAPABILITIES).toBe(false);
  });

  // 12. R6A-S9 / R6A-C5: sanitizeActionNotClearedMessage scrubs CUIDs and keeps legitimate messages
  it('R6A-S9 / R6A-C5: sanitizeActionNotClearedMessage scrubs Prisma CUIDs while preserving legitimate ID-free refusal text', () => {
    const cuidMsg = sanitizeActionNotClearedMessage(
      'PRINCIPAL_NOT_AUTHORIZED',
      'failed for clx9f2k3a0001qw8zj5h7d2e4 in cm1a2b3c4d0000abcdefgh1234',
    );
    expect(cuidMsg).not.toContain('clx9f2k3a0001qw8zj5h7d2e4');
    expect(cuidMsg).not.toContain('cm1a2b3c4d0000abcdefgh1234');

    const legitimateTier = 'Approver no longer holds tier 3 authority';
    expect(sanitizeActionNotClearedMessage('PRINCIPAL_NOT_AUTHORIZED', legitimateTier)).toBe(legitimateTier);

    const legitimateMember = 'Principal is not an active member of this business';
    expect(sanitizeActionNotClearedMessage('PRINCIPAL_NOT_AUTHORIZED', legitimateMember)).toBe(legitimateMember);
  });

  // 13. R6A-C7: no mock fallback in production voidStandingProposalsForTarget and no dead buildOutboundTwiml
  it('R6A-C7: production boundary carries no unit-test mock fallback in voidStandingProposalsForTarget and KeyCortexPhoneService removes dead buildOutboundTwiml', () => {
    const boundarySrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/key-autonomy/action-boundary/key-action-boundary.service.ts'),
      'utf8',
    );
    expect(boundarySrc).not.toContain('Minimal unit-test mock fallback');

    const phoneSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/key-cortex/key-cortex-phone.service.ts'),
      'utf8',
    );
    expect(phoneSrc).not.toContain('buildOutboundTwiml');
  });

  // 14. R6B-C7: phone-voice-outbound-boundary.spec.ts cleans up KEY_DISABLED in afterEach
  it('R6B-C7: phone-voice-outbound-boundary.spec.ts restores KEY_DISABLED in afterEach so it never leaks across shuffled unit specs', () => {
    const specSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/server/src/modules/phone-voice/phone-voice-outbound-boundary.spec.ts'),
      'utf8',
    );
    expect(specSrc).toMatch(/afterEach\s*\([\s\S]{0,200}KEY_DISABLED/);
  });
});
