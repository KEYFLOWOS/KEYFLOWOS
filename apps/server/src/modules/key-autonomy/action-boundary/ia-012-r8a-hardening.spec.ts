/**
 * IA-012 Packet A R8 — Tests-first immutable RED suite (one claim per test).
 *
 * Covers every R8 must-fix finding (D-384 R1, D-389, D-401(a), D-401(b)):
 *  1. R8A-01 (R7A-S1 / R7A-C1): resolvePrincipalAuthority takes membership tier when a SUPER_ADMIN
 *     holds a membership (STAFF tier 1 -> basis 'membership', tier 1), while keeping recorded
 *     platform override ('super_admin', tier 4) only when no membership exists (D-401(b)).
 *  2. R8A-02 (R7A-S1 / R7A-C1): AiOversightService.resolveApproval refuses a SUPER_ADMIN who holds
 *     a STAFF tier-1 membership on a tier-3 item (ForbiddenException), while allowing a
 *     membership-less SUPER_ADMIN platform override (D-401(b)).
 *  3. R8A-03 (R7A-C2 / R7A-S5): All 5 CommunicationsAdapterService send methods throw
 *     ActionNotClearedError with code OUTBOUND_PINNED_OFF_V1 (not AUTONOMY_DENIED).
 *  4. R8A-04 (R7A-C2 / R7A-S5): InboxAdapterService.sendReply, KeyCortexPhoneService.makeCall,
 *     and KeyInboxAdapterService.executeTool('key_inbox.send_reply') throw code OUTBOUND_PINNED_OFF_V1.
 *  5. R8A-05 (R7A-C2 / R7A-S5): KeyCortexConnectorService.execute and GlobalHttpExceptionFilter surface
 *     'KEY outbound sends are disabled in v1' (and code OUTBOUND_PINNED_OFF_V1 on HTTP 403),
 *     never 'Action is denied by business autonomy policy'.
 *  6. R8A-06 (R7A-S3 / R7A-C6, D-401(a)): Flow tool marketing_send_campaign throws
 *     OUTBOUND_PINNED_OFF_V1 with 0 calls to sendCampaign.
 *  7. R8A-07 (R7A-S3 / R7A-C6, D-401(a)): Flow tool queue_campaign throws OUTBOUND_PINNED_OFF_V1
 *     with 0 calls to queueCampaign.
 *  8. R8A-08 (R7A-S3 / R7A-C6, D-401(a)): Flow tool commerce_send_invoice throws
 *     OUTBOUND_PINNED_OFF_V1 with 0 emails and 0 status flips.
 *  9. R8A-09 (R7A-C2 / R7A-S5): Existing pinned Flow send tools (send_message_with_approval,
 *     comms_send_broadcast, inbox_reply_thread) throw OUTBOUND_PINNED_OFF_V1.
 * 10. R8A-10 (R7A-S3 / R7A-C6, D-401(a)): CommerceAdapterService pins send_invoice, send_quote,
 *     and create_invoice with sendImmediately:true using OUTBOUND_PINNED_OFF_V1 (while
 *     create_invoice with sendImmediately:false still creates the draft invoice).
 * 11. R8A-11 (R7A-S3 / R7A-C6, D-401(a)): None of the 6 pinned FLOW send tools is in V1_KEY_TOOLS
 *     or offered by selectToolsForRequest, and all 6 are unconditionally refused in v1 so no
 *     proposal / approval item can be created for them.
 * 12. R8A-12 (R7A-S4 / R7A-C4): PhoneVoiceController.approveOutboundContact writes its audit
 *     row through ContactAuditService.writeOrThrow with actor.type === 'USER' inside the tx.
 * 13. R8A-13 (R7A-S4 / R7A-C4): PhoneVoiceController.approveOutboundContact uses a
 *     transactional compare-and-set (updateMany) and throws HTTP 409 ConflictException with 0
 *     audit rows on a lost phone-change race.
 * 14. R8A-14 (R7A-S5 / R6A-C7): Deprecated alias isBusinessOwnerOrSuperAdmin is removed from
 *     KeyActionBoundaryService.
 */
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { resolvePrincipalAuthority } from './control-clearance';
import { ActionNotClearedError, KeyActionBoundaryService } from './key-action-boundary.service';
import { AiOversightService } from '../../ai/ai-oversight.service';
import { CommunicationsAdapterService } from '../../key-cortex/adapters/communications-adapter.service';
import { InboxAdapterService } from '../../key-cortex/adapters/inbox-adapter.service';
import { CommerceAdapterService } from '../../key-cortex/adapters/commerce-adapter.service';
import { KeyCortexPhoneService } from '../../key-cortex/key-cortex-phone.service';
import { KeyInboxAdapterService } from '../../key-cortex/organs/key-inbox-adapter.service';
import { KeyCortexConnectorService } from '../../key-cortex/key-cortex-connector.service';
import { GlobalHttpExceptionFilter } from '../../../core/filters/http-exception.filter';
import { FlowOrchestratorService } from '../../ai/flow-orchestrator.service';
import {
  V1_KEY_TOOLS,
  V1_UNCONDITIONALLY_DISABLED_FLOW_TOOLS,
  isToolAllowedInV1,
  v1ToolRefusalReason,
} from '../../ai/v1-tool-allowlist';
import { keyToolSightOf } from '../../ai/key-tool-sight';
import { PhoneVoiceController } from '../../phone-voice/phone-voice.controller';
import type { ConnectorCommand } from '../../key-cortex/key-cortex-connector.types';

const BIZ = 'biz_r8a_1';
const OWNER_ID = 'usr_r8a_owner';
const SUPER_MEMBER_ID = 'usr_r8a_super_staff';
const SUPER_NO_MEM_ID = 'usr_r8a_super_nomem';

const PINNED_FLOW_SEND_TOOLS = [
  'send_message_with_approval',
  'commerce_send_invoice',
  'marketing_send_campaign',
  'queue_campaign',
  'comms_send_broadcast',
  'inbox_reply_thread',
] as const;

function makeConnectorCommand(
  module: ConnectorCommand['module'],
  action: string,
  parameters: Record<string, unknown> = {},
): ConnectorCommand {
  return {
    module,
    action,
    parameters,
    businessId: BIZ,
    userId: OWNER_ID,
    source: 'key_cortex',
    timestamp: new Date(),
    correlationId: 'corr_r8a_1',
  };
}

describe('IA-012 Packet A R8 — RED suite (R7A-C1..C6, R7A-S1..S5, D-401)', () => {
  it('R8A-01 (R7A-S1 / R7A-C1 / D-401(b)): resolvePrincipalAuthority uses membership tier when SUPER_ADMIN holds a membership and super_admin override only without one', () => {
    const withMembership = resolvePrincipalAuthority({
      userId: SUPER_MEMBER_ID,
      user: { role: 'SUPER_ADMIN', deletedAt: null, bannedAt: null },
      business: { ownerId: OWNER_ID },
      membership: { id: 'mem_1', role: 'STAFF', maxApprovalTier: 1, permissionScopes: {} },
    });
    expect(withMembership.basis).toBe('membership');
    expect(withMembership.membershipId).toBe('mem_1');
    expect(withMembership.membershipRole).toBe('STAFF');
    expect(withMembership.approvalTier).toBe(1);

    const withoutMembership = resolvePrincipalAuthority({
      userId: SUPER_NO_MEM_ID,
      user: { role: 'SUPER_ADMIN', deletedAt: null, bannedAt: null },
      business: { ownerId: OWNER_ID },
      membership: null,
    });
    expect(withoutMembership.basis).toBe('super_admin');
    expect(withoutMembership.approvalTier).toBe(4);
  });

  it('R8A-02 (R7A-S1 / R7A-C1 / D-401(b)): AiOversightService.resolveApproval refuses SUPER_ADMIN holding a STAFF tier-1 membership on a tier-3 item, while keeping membership-less platform override', async () => {
    const finalizeResolution = vi.fn(async () => ({ id: 'appr_1', status: 'approved' }));
    const item = { id: 'appr_1', businessId: BIZ, status: 'pending', riskTier: 3, toolName: 'crm_delete_contact' };

    const makeOversight = (membership: { id: string; role: string; maxApprovalTier: number } | null): AiOversightService =>
      Object.assign(Object.create(AiOversightService.prototype) as Record<string, unknown>, {
        prisma: {
          client: {
            aiApprovalItem: { findFirst: vi.fn(async () => item) },
            user: {
              findUnique: vi.fn(async () => ({
                id: SUPER_MEMBER_ID,
                role: 'SUPER_ADMIN',
                deletedAt: null,
                bannedAt: null,
              })),
            },
            membership: { findFirst: vi.fn(async () => membership) },
          },
        },
        finalizeResolution,
      }) as unknown as AiOversightService;

    const withLowMembership = makeOversight({ id: 'mem_low', role: 'STAFF', maxApprovalTier: 1 });
    await expect(
      withLowMembership.resolveApproval('appr_1', BIZ, 'approved', SUPER_MEMBER_ID),
    ).rejects.toThrow(ForbiddenException);
    expect(finalizeResolution).not.toHaveBeenCalled();

    const withoutMembership = makeOversight(null);
    await expect(
      withoutMembership.resolveApproval('appr_1', BIZ, 'approved', SUPER_NO_MEM_ID),
    ).resolves.toMatchObject({ status: 'approved' });
    expect(finalizeResolution).toHaveBeenCalledTimes(1);
  });

  it('R8A-03 (R7A-C2 / R7A-S5): all 5 CommunicationsAdapterService send methods throw code OUTBOUND_PINNED_OFF_V1', async () => {
    const adapter = Object.create(CommunicationsAdapterService.prototype) as CommunicationsAdapterService;
    const calls: Array<() => Promise<unknown>> = [
      () => adapter.sendMessage({ businessId: BIZ, contactId: 'c1', channel: 'email', body: 'hi' }),
      () => adapter.sendWhatsapp({ businessId: BIZ, contactId: 'c1', body: 'hi' }),
      () => adapter.sendEmail({ businessId: BIZ, contactId: 'c1', subject: 'hi', body: 'hi' }),
      () => adapter.sendBroadcast({ businessId: BIZ, channel: 'email', body: 'hi', recipients: [] } as never),
      () => adapter.sendReply({ businessId: BIZ, conversationId: 'conv1', body: 'hi' } as never),
    ];

    for (const invoke of calls) {
      await expect(invoke()).rejects.toMatchObject({
        name: 'ActionNotClearedError',
        code: 'OUTBOUND_PINNED_OFF_V1',
      });
    }
  });

  it('R8A-04 (R7A-C2 / R7A-S5): InboxAdapterService.sendReply, KeyCortexPhoneService.makeCall, and KeyInboxAdapterService send_reply throw OUTBOUND_PINNED_OFF_V1', async () => {
    const inboxAdapter = Object.create(InboxAdapterService.prototype) as InboxAdapterService;
    await expect(
      inboxAdapter.sendReply({ businessId: BIZ, threadId: 't1', body: 'hello' }),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });

    const phoneService = Object.create(KeyCortexPhoneService.prototype) as KeyCortexPhoneService;
    await expect(
      phoneService.makeCall(BIZ, '+12125550100', 'follow-up', OWNER_ID),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });

    const organ = new KeyInboxAdapterService(
      { findAll: vi.fn(), findOne: vi.fn(), reply: vi.fn(), updateStatus: vi.fn() } as never,
      {} as never,
      {} as never,
    );
    await expect(
      organ.executeTool(
        'key_inbox.send_reply',
        { businessId: BIZ, userId: OWNER_ID, correlationId: 'corr_r8a_1' },
        { threadId: 't1', contentText: 'hello' },
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
  });

  it('R8A-05 (R7A-C2 / R7A-S5): KeyCortexConnectorService and GlobalHttpExceptionFilter surface OUTBOUND_PINNED_OFF_V1 message instead of autonomy-policy message', async () => {
    const commAdapter = Object.create(CommunicationsAdapterService.prototype) as CommunicationsAdapterService;
    const connector = Object.assign(Object.create(KeyCortexConnectorService.prototype) as Record<string, unknown>, {
      adapterMap: { communications: commAdapter },
      logger: { error: vi.fn(), warn: vi.fn(), log: vi.fn() },
    }) as unknown as KeyCortexConnectorService;

    const res = await connector.execute(
      makeConnectorCommand('communications', 'send_email', { contactId: 'c1', body: 'hi' }),
    );
    expect(res.success).toBe(false);
    expect(res.error).toBe('KEY outbound sends are disabled in v1');
    expect(res.error).not.toContain('autonomy policy');

    // Verify HTTP edge maps a real thrown pinned error to 403 + code OUTBOUND_PINNED_OFF_V1 + exact message
    let thrown: unknown = null;
    try {
      await commAdapter.sendEmail({ businessId: BIZ, contactId: 'c1', subject: 's', body: 'b' });
    } catch (err: unknown) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(ActionNotClearedError);

    const status = vi.fn();
    const json = vi.fn();
    status.mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status, headersSent: false, writableEnded: false }),
        getRequest: () => ({ method: 'POST', url: '/test', route: { path: '/test' }, headers: {} }),
      }),
    };
    const filter = new GlobalHttpExceptionFilter();
    filter.catch(thrown, host as never);
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 403,
        code: 'OUTBOUND_PINNED_OFF_V1',
        message: 'KEY outbound sends are disabled in v1',
      }),
    );
  });

  it('R8A-06 (R7A-S3 / D-401(a)): Flow tool marketing_send_campaign throws OUTBOUND_PINNED_OFF_V1 with 0 sendCampaign calls', async () => {
    const sendCampaign = vi.fn(async () => ({ sent: 5, gmailDelivered: 5, gmailFailed: 0, suppressed: 0 }));
    const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>, {
      getEmailMarketing: () => ({ sendCampaign }),
    }) as unknown as {
      executeToolAction: (b: string, t: string, a: Record<string, unknown>) => Promise<unknown>;
    };
    const run = orchestrator.executeToolAction(BIZ, 'marketing_send_campaign', { campaignId: 'camp_1' });

    await expect(run).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(sendCampaign).not.toHaveBeenCalled();
  });

  it('R8A-07 (R7A-S3 / D-401(a)): Flow tool queue_campaign throws OUTBOUND_PINNED_OFF_V1 with 0 queueCampaign calls', async () => {
    const queueCampaign = vi.fn(async () => ({ id: 'camp_1', name: 'Promo', status: 'QUEUED', scheduledAt: null }));
    const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>, {
      getEmailMarketing: () => ({ queueCampaign }),
    }) as unknown as {
      executeToolAction: (b: string, t: string, a: Record<string, unknown>) => Promise<unknown>;
    };
    const run = orchestrator.executeToolAction(BIZ, 'queue_campaign', { campaignId: 'camp_1' });

    await expect(run).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(queueCampaign).not.toHaveBeenCalled();
  });

  it('R8A-08 (R7A-S3 / D-401(a)): Flow tool commerce_send_invoice throws OUTBOUND_PINNED_OFF_V1 with 0 emails and 0 status flips', async () => {
    const send = vi.fn(async () => ({ status: 'SENT' }));
    const updateInvoiceStatus = vi.fn(async () => ({ id: 'inv_1', status: 'SENT' }));
    const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>, {
      prisma: {
        client: {
          invoice: {
            findFirst: vi.fn(async () => ({
              id: 'inv_1',
              status: 'DRAFT',
              invoiceNumber: 'INV-1',
              total: 100,
              currency: 'TTD',
              contact: { businessId: BIZ, firstName: 'Ada', email: 'ada@example.com', deletedAt: null },
            })),
          },
        },
      },
      getTransactionalEmail: () => ({ send }),
      getCommerce: () => ({ updateInvoiceStatus }),
      getActivityLog: () => ({ createActivity: vi.fn() }),
    }) as unknown as {
      executeToolAction: (b: string, t: string, a: Record<string, unknown>) => Promise<unknown>;
    };
    const run = orchestrator.executeToolAction(BIZ, 'commerce_send_invoice', { invoiceId: 'inv_1' });

    await expect(run).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });
    expect(send).not.toHaveBeenCalled();
    expect(updateInvoiceStatus).not.toHaveBeenCalled();
  });

  it('R8A-09 (R7A-C2 / R7A-S5): send_message_with_approval, comms_send_broadcast, and inbox_reply_thread throw OUTBOUND_PINNED_OFF_V1', async () => {
    const orchestrator = Object.create(FlowOrchestratorService.prototype) as unknown as {
      executeToolAction: (b: string, t: string, a: Record<string, unknown>) => Promise<unknown>;
    };
    const exec = (tool: string, args: Record<string, unknown>) =>
      orchestrator.executeToolAction(BIZ, tool, args);

    await expect(exec('send_message_with_approval', { contactId: 'c1', channel: 'email', body: 'hi' })).rejects.toMatchObject({
      name: 'ActionNotClearedError',
      code: 'OUTBOUND_PINNED_OFF_V1',
    });
    await expect(exec('comms_send_broadcast', { channel: 'email', body: 'hi' })).rejects.toMatchObject({
      name: 'ActionNotClearedError',
      code: 'OUTBOUND_PINNED_OFF_V1',
    });
    await expect(exec('inbox_reply_thread', { threadId: 't1', body: 'hi' })).rejects.toMatchObject({
      name: 'ActionNotClearedError',
      code: 'OUTBOUND_PINNED_OFF_V1',
    });
  });

  it('R8A-10 (R7A-S3 / D-401(a)): CommerceAdapterService pins send_invoice, send_quote, and create_invoice(sendImmediately:true) with OUTBOUND_PINNED_OFF_V1 while keeping draft create_invoice', async () => {
    const commerce = {
      createInvoice: vi.fn(async () => ({ id: 'inv_draft' })),
      bulkUpdateInvoices: vi.fn(async () => ({ sent: 1 })),
      bulkUpdateQuotes: vi.fn(async () => ({ sent: 1 })),
    };
    const adapter = new CommerceAdapterService(commerce as never);

    await expect(
      adapter.execute(makeConnectorCommand('commerce', 'send_invoice', { invoiceId: 'inv_1' })),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });

    await expect(
      adapter.execute(makeConnectorCommand('commerce', 'send_quote', { quoteId: 'q_1' })),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });

    await expect(
      adapter.execute(
        makeConnectorCommand('commerce', 'create_invoice', {
          contactId: 'c_1',
          items: [{ description: 'Item', quantity: 1, unitPrice: 50 }],
          sendImmediately: true,
        }),
      ),
    ).rejects.toMatchObject({ name: 'ActionNotClearedError', code: 'OUTBOUND_PINNED_OFF_V1' });

    expect(commerce.bulkUpdateInvoices).not.toHaveBeenCalled();
    expect(commerce.bulkUpdateQuotes).not.toHaveBeenCalled();
    expect(commerce.createInvoice).not.toHaveBeenCalled();

    // Draft invoice creation (sendImmediately: false) still works
    const draftRes = await adapter.execute(
      makeConnectorCommand('commerce', 'create_invoice', {
        contactId: 'c_1',
        items: [{ description: 'Item', quantity: 1, unitPrice: 50 }],
        sendImmediately: false,
      }),
    );
    expect(draftRes.success).toBe(true);
    expect(commerce.createInvoice).toHaveBeenCalledTimes(1);
  });

  it('R8A-11 (R7A-S3 / R7A-C6 / D-401(a)): pinned FLOW send tools are removed from V1_KEY_TOOLS, unconditionally disabled, never advertised to the model, and refused before creating approval items', async () => {
    for (const tool of PINNED_FLOW_SEND_TOOLS) {
      expect(V1_KEY_TOOLS.has(tool), `${tool} must not be in V1_KEY_TOOLS`).toBe(false);
      expect(V1_UNCONDITIONALLY_DISABLED_FLOW_TOOLS.has(tool), `${tool} must be unconditionally disabled`).toBe(true);
      expect(isToolAllowedInV1(tool), `${tool} must not be allowed in v1`).toBe(false);
      expect(v1ToolRefusalReason(tool), `${tool} must carry v1 refusal`).toBe('not available in this version');
    }

    const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype) as Record<string, unknown>, {
      resolveToolSight: async (businessId: string) => keyToolSightOf(businessId, () => 'full'),
      prisma: {
        client: {
          membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })) },
          user: { findUnique: vi.fn(async () => ({ role: 'USER' })) },
        },
      },
      logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
    }) as unknown as {
      selectToolsForRequest: (
        businessId: string,
        history: unknown[],
        message: string,
        context: unknown,
        userId: string,
      ) => Promise<Array<{ function: { name: string } }>>;
    };

    const offered = await orchestrator.selectToolsForRequest(
      BIZ,
      [],
      PINNED_FLOW_SEND_TOOLS.join(' '),
      undefined,
      OWNER_ID,
    );
    const offeredNames = offered.map((t) => t.function.name);

    for (const tool of PINNED_FLOW_SEND_TOOLS) {
      expect(offeredNames, `${tool} must never be advertised to the model`).not.toContain(tool);
    }

    // AiOversightService.createApprovalItem must refuse before creating any proposal row for a pinned tool
    const createApproval = vi.fn(async () => ({ id: 'should_not_create' }));
    const oversight = Object.assign(Object.create(AiOversightService.prototype) as Record<string, unknown>, {
      prisma: { client: { aiApprovalItem: { create: createApproval } } },
    }) as unknown as AiOversightService;
    for (const tool of PINNED_FLOW_SEND_TOOLS) {
      await expect(
        oversight.createApprovalItem(BIZ, {
          toolName: tool,
          module: 'communications',
          title: 'Send test',
          description: 'Send test',
          inputPayload: {},
        }),
      ).rejects.toThrow(/not available in this version/i);
    }
    expect(createApproval).not.toHaveBeenCalled();
  });

  it('R8A-12 (R7A-S4 / R7A-C4): PhoneVoiceController.approveOutboundContact writes audit via ContactAuditService.writeOrThrow with actor.type === "USER" inside tx', async () => {
    const phoneUpdatedAt = new Date('2026-12-01T00:00:00.000Z');
    const contactRow = {
      id: 'con_r8a_1',
      phone: '+12125551234',
      phoneNormalized: '+12125551234',
      secondaryPhone: null,
      whatsappNumber: null,
      doNotContact: false,
      phoneUpdatedAt,
      phoneVoiceApprovedAt: null,
      phoneVoiceApprovedBy: null,
      phoneVoiceApprovedPhone: null,
    };
    const tx = {
      contact: {
        findFirst: vi.fn(async () => contactRow),
        updateMany: vi.fn(async () => ({ count: 1 })),
        update: vi.fn(async () => contactRow),
      },
      contactAuditEntry: {
        create: vi.fn(async () => ({ id: 'audit_direct' })),
      },
    };
    const prisma = {
      client: {
        contact: { findFirst: vi.fn(async () => contactRow) },
        $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
      },
    };
    const actionBoundary = { isActiveBusinessOwner: vi.fn(async () => true) };
    const writeOrThrow = vi.fn(async () => ({ id: 'audit_service_row' }));
    const contactAudit = { writeOrThrow };

    const controller = Reflect.construct(PhoneVoiceController, [
      prisma,
      actionBoundary,
      undefined,
      contactAudit,
    ]) as PhoneVoiceController;

    const out = await controller.approveOutboundContact(
      { contactId: 'con_r8a_1', phone: '+12125551234' },
      BIZ,
      { user: { id: OWNER_ID } } as never,
    );

    expect(out.approvedPhone).toBe('+12125551234');
    expect(writeOrThrow).toHaveBeenCalledTimes(1);
    const [auditOpts, passedTx] = writeOrThrow.mock.calls[0] as unknown as [
      { actor?: { id?: string; type?: string }; reason?: string; businessId?: string; contactId?: string },
      unknown,
    ];
    expect(passedTx).toBe(tx);
    expect(auditOpts.actor).toEqual({ id: OWNER_ID, type: 'USER' });
    expect(auditOpts.reason).toBe('owner_outbound_voice_phone_approved');
    expect(tx.contactAuditEntry.create).not.toHaveBeenCalled();
  });

  it('R8A-13 (R7A-S4 / R7A-C4): PhoneVoiceController.approveOutboundContact throws 409 ConflictException and writes 0 audit rows on a lost phone-change race', async () => {
    const phoneUpdatedAt = new Date('2026-12-01T00:00:00.000Z');
    const contactRow = {
      id: 'con_r8a_race',
      phone: '+12125551234',
      phoneNormalized: '+12125551234',
      secondaryPhone: null,
      whatsappNumber: null,
      doNotContact: false,
      phoneUpdatedAt,
      phoneVoiceApprovedAt: null,
      phoneVoiceApprovedBy: null,
      phoneVoiceApprovedPhone: null,
    };
    const tx = {
      contact: {
        findFirst: vi.fn(async () => contactRow),
        updateMany: vi.fn(async () => ({ count: 0 })),
        update: vi.fn(async () => contactRow),
      },
      contactAuditEntry: {
        create: vi.fn(async () => ({ id: 'audit_should_not_exist' })),
      },
    };
    const prisma = {
      client: {
        contact: { findFirst: vi.fn(async () => contactRow) },
        $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
      },
    };
    const actionBoundary = { isActiveBusinessOwner: vi.fn(async () => true) };
    const writeOrThrow = vi.fn(async () => ({ id: 'audit_should_not_exist' }));
    const contactAudit = { writeOrThrow };

    const controller = Reflect.construct(PhoneVoiceController, [
      prisma,
      actionBoundary,
      undefined,
      contactAudit,
    ]) as PhoneVoiceController;

    await expect(
      controller.approveOutboundContact(
        { contactId: 'con_r8a_race', phone: '+12125551234' },
        BIZ,
        { user: { id: OWNER_ID } } as never,
      ),
    ).rejects.toThrow(ConflictException);

    expect(tx.contact.updateMany).toHaveBeenCalledTimes(1);
    expect(writeOrThrow).not.toHaveBeenCalled();
    expect(tx.contactAuditEntry.create).not.toHaveBeenCalled();
  });

  it('R8A-14 (R7A-S5 / R6A-C7): deprecated alias isBusinessOwnerOrSuperAdmin is removed from KeyActionBoundaryService', () => {
    expect('isBusinessOwnerOrSuperAdmin' in KeyActionBoundaryService.prototype).toBe(false);
  });
});
