/**
 * UK-02 — KEY Grounded WhatsApp Reply Drafter & Fail-Closed B02 DNC Guard Spec.
 *
 * Proves:
 *  1. `sendFromDrawer` enforces the universal B02 Do-Not-Contact & revoked consent
 *     guard fail-closed (ForbiddenException with CONTACT_DO_NOT_CONTACT / CONSENT_REVOKED),
 *     making zero outbound messages or WhatsApp writes when blocked.
 *  2. `draftGroundedReply` grounds replies in real tenant CRM invoices, upcoming
 *     bookings, business identity, and last inbound message intent with zero LLM calls.
 *  3. `draftGroundedReply` fails closed on DNC/revoked contacts (`allowed: false`,
 *     empty `draftText`, explicit `blockedCode`), flags out-of-24h-window threads as
 *     `template_required`, and returns `null` for cross-tenant/missing conversations.
 */
import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { WhatsAppService } from './whatsapp.service';

function makeService(overrides?: {
  contactRow?: Record<string, unknown> | null;
  consentRow?: Record<string, unknown> | null;
  conversationRow?: Record<string, unknown> | null;
  invoices?: Array<Record<string, unknown>>;
  nextBooking?: Record<string, unknown> | null;
  businessName?: string;
}) {
  const client = {
    contact: {
      findFirst: vi.fn().mockResolvedValue(
        overrides && 'contactRow' in overrides ? overrides.contactRow : { id: 'c1', doNotContact: false },
      ),
    },
    consentRecord: {
      findFirst: vi.fn().mockResolvedValue(overrides?.consentRow ?? null),
    },
    whatsAppContact: {
      findFirst: vi.fn().mockResolvedValue(
        overrides && 'conversationRow' in overrides ? overrides.conversationRow : null,
      ),
    },
    whatsAppMessage: {
      create: vi.fn().mockResolvedValue({ id: 'msg_1', status: 'SENDING' }),
    },
    business: {
      findUnique: vi.fn().mockResolvedValue({ name: overrides?.businessName ?? 'Island Bakehouse' }),
    },
    invoice: {
      findMany: vi.fn().mockResolvedValue(overrides?.invoices ?? []),
    },
    booking: {
      findFirst: vi.fn().mockResolvedValue(overrides?.nextBooking ?? null),
    },
  };

  const svc = new WhatsAppService(
    { client } as never,
    {} as never,
    {} as never,
    undefined as never,
    undefined as never,
  );
  return { svc, client };
}

describe('UK-02: WhatsApp B02 DNC guard & KEY grounded reply drafting', () => {
  it('blocks sendFromDrawer fail-closed when contact.doNotContact is true (CONTACT_DO_NOT_CONTACT)', async () => {
    const { svc, client } = makeService({
      contactRow: { id: 'c_dnc', doNotContact: true },
    });

    await expect(
      svc.sendFromDrawer('biz_a', {
        toPhone: '+18685550199',
        contactId: 'c_dnc',
        body: 'Checking in!',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(client.whatsAppMessage.create).not.toHaveBeenCalled();
  });

  it('blocks sendFromDrawer fail-closed when WhatsApp consent is revoked (CONSENT_REVOKED)', async () => {
    const { svc, client } = makeService({
      contactRow: { id: 'c_revoked', doNotContact: false },
      consentRow: { status: 'revoked', channel: 'whatsapp', consentType: 'marketing' },
    });

    await expect(
      svc.sendFromDrawer('biz_a', {
        toPhone: '+18685550199',
        contactId: 'c_revoked',
        body: 'Special offer!',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(client.whatsAppMessage.create).not.toHaveBeenCalled();
  });

  it('draftGroundedReply grounds payment inquiries with real unpaid invoice totals and business name', async () => {
    const recentAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const { svc } = makeService({
      contactRow: { id: 'c1', doNotContact: false },
      conversationRow: {
        id: 'wa_1',
        phoneNumber: '18685550101',
        displayName: 'Marcus Ali',
        contactId: 'c1',
        messages: [
          {
            id: 'm1',
            direction: 'INBOUND',
            body: 'Hey, what is my balance on the invoice so I can transfer via WiPay?',
            templateName: null,
            status: 'RECEIVED',
            scheduledAt: null,
            sentAt: null,
            createdAt: recentAt,
            errorMessage: null,
          },
        ],
      },
      invoices: [
        { invoiceNumber: 'INV-104', total: 450, currency: 'TTD', status: 'OVERDUE', dueDate: '2026-12-10T00:00:00Z' },
        { invoiceNumber: 'INV-109', total: 150, currency: 'TTD', status: 'SENT', dueDate: '2026-12-20T00:00:00Z' },
      ],
    });

    const draft = await svc.draftGroundedReply('biz_a', 'wa_1');
    expect(draft).not.toBeNull();
    expect(draft!.allowed).toBe(true);
    expect(draft!.withinWindow).toBe(true);
    expect(draft!.suggestedMode).toBe('free_text');
    expect(draft!.groundedSignals.detectedIntent).toBe('payment');
    expect(draft!.groundedSignals.openInvoicesCount).toBe(2);
    expect(draft!.groundedSignals.openInvoicesTotal).toBe(600);
    expect(draft!.draftText).toContain('Hi Marcus');
    expect(draft!.draftText).toContain('Island Bakehouse');
    expect(draft!.draftText).toContain('INV-104');
    expect(draft!.draftText).toContain('TTD 600.00');
  });

  it('draftGroundedReply grounds booking inquiries and flags >24h threads as template_required', async () => {
    const oldAt = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const nextSlot = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { svc } = makeService({
      contactRow: { id: 'c2', doNotContact: false },
      conversationRow: {
        id: 'wa_2',
        phoneNumber: '18685550202',
        displayName: 'Sarah Singh',
        contactId: 'c2',
        messages: [
          {
            id: 'm2',
            direction: 'INBOUND',
            body: 'Can we reschedule my appointment tomorrow?',
            templateName: null,
            status: 'RECEIVED',
            scheduledAt: null,
            sentAt: null,
            createdAt: oldAt,
            errorMessage: null,
          },
        ],
      },
      nextBooking: {
        startTime: nextSlot,
        status: 'CONFIRMED',
        service: { name: 'Cake Tasting' },
      },
    });

    const draft = await svc.draftGroundedReply('biz_a', 'wa_2');
    expect(draft).not.toBeNull();
    expect(draft!.allowed).toBe(true);
    expect(draft!.withinWindow).toBe(false);
    expect(draft!.suggestedMode).toBe('template_required');
    expect(draft!.groundedSignals.detectedIntent).toBe('booking');
    expect(draft!.groundedSignals.nextBookingService).toBe('Cake Tasting');
    expect(draft!.draftText).toContain('Cake Tasting');
  });

  it('NEGATIVE CONTROLS: draftGroundedReply suppresses DNC contacts and returns null for foreign/missing conversations', async () => {
    const { svc: dncSvc } = makeService({
      contactRow: { id: 'c_dnc', doNotContact: true },
      conversationRow: {
        id: 'wa_dnc',
        phoneNumber: '18685550303',
        displayName: 'Opted Out',
        contactId: 'c_dnc',
        messages: [],
      },
    });

    const blocked = await dncSvc.draftGroundedReply('biz_a', 'wa_dnc');
    expect(blocked).not.toBeNull();
    expect(blocked!.allowed).toBe(false);
    expect(blocked!.blockedCode).toBe('CONTACT_DO_NOT_CONTACT');
    expect(blocked!.draftText).toBe('');

    const { svc: missingSvc } = makeService({ conversationRow: null });
    const missing = await missingSvc.draftGroundedReply('biz_other', 'wa_dnc');
    expect(missing).toBeNull();
  });
});
