/**
 * V1-AR-ACCESS-2a (AR-04; owner ruling D-379, clarifying D-374): an invoice id
 * alone never opens or pays an invoice for an anonymous or non-member caller,
 * whether or not the invoice has a live payment link. Only the link's token
 * does (the token routes). The bare-id routes (the invoice read, the status
 * poll, the gateway list and the generic checkout's invoice payables) answer
 * such a caller like an unknown id, and keep serving a viewer who could pass
 * the tenant routes for the invoice's business (revenue >= read).
 *
 * The commerce half is the read (getInvoiceForViewer); the payments half is
 * the generic checkout (createGenericCheckout), driven through a real
 * CommerceService gate so the two are pinned together. Each double models an
 * invoice WITH a live own-tenant link unless a case says otherwise: the link
 * is what must not matter.
 */
import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CommerceService } from './commerce.service';
import { PaymentsService } from '../payments/payments.service';

const INVOICE = 'inv_ar04';
const BIZ = 'biz_ar04';
const OPERATOR = { id: 'user_owner', role: 'USER' };
const NON_MEMBER = { id: 'user_not_a_member', role: 'USER' };
const NO_REVENUE = { id: 'user_revenue_none', role: 'USER' };

type LinkRow = { active: boolean; expiresAt: Date | null };
type MembershipRow = { role: string; permissionScopes: Record<string, string> | null };
type InvoiceRow = { businessId: string; status: string; campaignId: string | null };

const MEMBERSHIPS: Record<string, MembershipRow> = {
  [OPERATOR.id]: { role: 'OWNER', permissionScopes: null },
  [NO_REVENUE.id]: { role: 'STAFF', permissionScopes: { revenue: 'none' } },
};

const LIVE: LinkRow[] = [{ active: true, expiresAt: null }];
const OPERATOR_SHAPE = { id: INVOICE, status: 'SENT', payments: [] as unknown[] };
const PROJECTION = { id: INVOICE, status: 'SENT' };

function commerceWith(links: LinkRow[], invoice: InvoiceRow | null = { businessId: BIZ, status: 'SENT', campaignId: 'camp_1' }) {
  const prisma = {
    client: {
      invoice: { findUnique: vi.fn(async () => invoice) },
      paymentLink: { findMany: vi.fn(async () => links) },
      membership: {
        findUnique: vi.fn(async (args: { where: { userId_businessId: { userId: string; businessId: string } } }) =>
          args.where.userId_businessId.businessId === BIZ ? (MEMBERSHIPS[args.where.userId_businessId.userId] ?? null) : null,
        ),
      },
      eventAttendee: { findUnique: vi.fn(async (): Promise<{ id: string; businessId: string; paymentId: string | null } | null> => null) },
    },
  };
  const svc = Object.create(CommerceService.prototype) as CommerceService;
  (svc as unknown as { prisma: unknown }).prisma = prisma;
  const publicView = vi.spyOn(svc, 'getInvoicePublicView').mockResolvedValue(PROJECTION as never);
  const operatorView = vi.spyOn(svc, 'getInvoiceWithBusiness').mockResolvedValue(OPERATOR_SHAPE as never);
  return { svc, prisma, publicView, operatorView };
}

function paymentsWith(commerce: ReturnType<typeof commerceWith>) {
  const svc = Object.create(PaymentsService.prototype) as PaymentsService;
  const internals = svc as unknown as {
    prisma: unknown;
    commerceService: CommerceService;
    createInvoiceCheckout: (...args: unknown[]) => Promise<unknown>;
  };
  internals.prisma = commerce.prisma;
  internals.commerceService = commerce.svc;
  // The provider edge: everything past the gate (payable check, provider request).
  const provider = vi.fn(async (..._args: unknown[]) => ({ type: 'redirect' as const, redirectUrl: 'https://provider.test/session' }));
  internals.createInvoiceCheckout = provider;
  return { svc, provider };
}

const STRIPE = { gateway: 'stripe' as const, successUrl: 'https://app.test/ok', cancelUrl: 'https://app.test/no' };

describe('AR-04 (D-379, clarifies D-374): the invoice id alone opens nothing for an anonymous or non-member reader', () => {
  it('ARB-01: an invoice that never had a payment link answers an anonymous and a non-member reader null (the unknown-id answer)', async () => {
    const { svc } = commerceWith([]);
    expect(await svc.getInvoiceForViewer(INVOICE, null)).toBeNull();
    expect(await svc.getInvoiceForViewer(INVOICE, NON_MEMBER)).toBeNull();
  });

  it('ARB-02 RED-BEFORE: an invoice WITH a live link answers an anonymous reader, a non-member and a revenue:none member null too, and the public projection is not read for them', async () => {
    for (const viewer of [null, undefined, {}, NON_MEMBER, NO_REVENUE]) {
      const { svc, publicView, operatorView } = commerceWith(LIVE);
      expect(await svc.getInvoiceForViewer(INVOICE, viewer), JSON.stringify(viewer)).toBeNull();
      expect(publicView, JSON.stringify(viewer)).not.toHaveBeenCalled();
      expect(operatorView, JSON.stringify(viewer)).not.toHaveBeenCalled();
    }
  });

  it('ARB-02b control: an invoice whose links are all revoked or expired stays closed to them as well', async () => {
    for (const links of [[{ active: false, expiresAt: null }], [{ active: true, expiresAt: new Date(Date.now() - 86_400_000) }]]) {
      const { svc } = commerceWith(links);
      expect(await svc.getInvoiceForViewer(INVOICE, null)).toBeNull();
      expect(await svc.getInvoiceForViewer(INVOICE, NON_MEMBER)).toBeNull();
    }
  });

  it('ARB-03 control: the operator (a member with revenue >= read) and SUPER_ADMIN keep the operator shape by id, link or no link', async () => {
    for (const links of [LIVE, []]) {
      for (const viewer of [OPERATOR, { id: 'user_root', role: 'SUPER_ADMIN' }]) {
        const { svc, operatorView } = commerceWith(links);
        expect(await svc.getInvoiceForViewer(INVOICE, viewer)).toBe(OPERATOR_SHAPE);
        expect(operatorView).toHaveBeenCalledWith(INVOICE, true);
      }
    }
  });

  it('FU-L-020 (FU-BARE-ID-INVOICE-LIVE): a soft-deleted invoice is closed on bare-id reads and generic checkout for owner and SUPER_ADMIN alike', async () => {
    const deletedInvoice = { businessId: BIZ, status: 'SENT', campaignId: 'camp_1', deletedAt: new Date('2026-12-01T00:00:00.000Z') };
    for (const viewer of [OPERATOR, { id: 'user_root', role: 'SUPER_ADMIN' }]) {
      const commerce = commerceWith(LIVE, deletedInvoice as InvoiceRow);
      expect(await commerce.svc.getInvoiceForViewer(INVOICE, viewer)).toBeNull();
      expect(commerce.operatorView).not.toHaveBeenCalled();

      const { svc: paySvc, provider } = paymentsWith(commerce);
      await expect(
        paySvc.createGenericCheckout({ payableType: 'invoice', payableId: INVOICE, ...STRIPE }, viewer),
      ).rejects.toThrow(new NotFoundException('Invoice not found'));
      expect(provider).not.toHaveBeenCalled();
    }
  });
});

describe('AR-04 (D-379): the generic checkout does not pay an invoice by its id for an anonymous or non-member caller', () => {
  it('ARB-04 RED-BEFORE: an invoice payable with a live link is refused with the unknown-id 404 and no provider is called', async () => {
    for (const viewer of [undefined, null, NON_MEMBER, NO_REVENUE]) {
      const { svc, provider } = paymentsWith(commerceWith(LIVE));
      const refused = svc.createGenericCheckout({ payableType: 'invoice', payableId: INVOICE, ...STRIPE }, viewer);
      await expect(refused, JSON.stringify(viewer)).rejects.toThrow(new NotFoundException('Invoice not found'));
      expect(provider, JSON.stringify(viewer)).not.toHaveBeenCalled();
    }
  });

  it('ARB-05 RED-BEFORE: a mass-communication invoice with a live link answers them exactly what an unknown campaign invoice answers, and no provider is called', async () => {
    const unknown = paymentsWith(commerceWith([], null));
    const unknownAnswer = await unknown.svc
      .createGenericCheckout({ payableType: 'mass_comm', payableId: 'inv_unknown', ...STRIPE })
      .catch((e: unknown) => e);
    expect(unknownAnswer).toBeInstanceOf(BadRequestException);

    for (const viewer of [undefined, NON_MEMBER]) {
      const { svc, provider } = paymentsWith(commerceWith(LIVE));
      const answer = await svc.createGenericCheckout({ payableType: 'mass_comm', payableId: INVOICE, ...STRIPE }, viewer).catch((e: unknown) => e);
      expect(answer).toBeInstanceOf(BadRequestException);
      expect((answer as BadRequestException).getResponse()).toEqual((unknownAnswer as BadRequestException).getResponse());
      expect(provider).not.toHaveBeenCalled();
    }
  });

  it('ARB-06 RED-BEFORE: an event ticket whose invoice has a live link answers them exactly what an unknown attendee answers, and no provider is called', async () => {
    const unknown = paymentsWith(commerceWith([], null));
    const unknownAnswer = await unknown.svc
      .createGenericCheckout({ payableType: 'event_ticket', payableId: 'att_unknown', ...STRIPE })
      .catch((e: unknown) => e);
    expect(unknownAnswer).toBeInstanceOf(BadRequestException);

    for (const viewer of [undefined, NON_MEMBER]) {
      const commerce = commerceWith(LIVE);
      commerce.prisma.client.eventAttendee.findUnique.mockResolvedValue({ id: 'att_1', businessId: BIZ, paymentId: INVOICE });
      const { svc, provider } = paymentsWith(commerce);
      const answer = await svc.createGenericCheckout({ payableType: 'event_ticket', payableId: 'att_1', ...STRIPE }, viewer).catch((e: unknown) => e);
      expect(answer).toBeInstanceOf(BadRequestException);
      expect((answer as BadRequestException).getResponse()).toEqual((unknownAnswer as BadRequestException).getResponse());
      expect(provider).not.toHaveBeenCalled();
    }
  });

  it('ARB-07 control: the operator checks out all three invoice payables by id, link or no link, and the provider request names the invoice', async () => {
    for (const links of [LIVE, []]) {
      for (const [payableType, payableId] of [['invoice', INVOICE], ['mass_comm', INVOICE], ['event_ticket', 'att_1']] as const) {
        const commerce = commerceWith(links);
        commerce.prisma.client.eventAttendee.findUnique.mockResolvedValue({ id: 'att_1', businessId: BIZ, paymentId: INVOICE });
        const { svc, provider } = paymentsWith(commerce);
        const res = await svc.createGenericCheckout({ payableType, payableId, ...STRIPE }, OPERATOR);
        expect(res, payableType).toEqual({ type: 'redirect', redirectUrl: 'https://provider.test/session' });
        expect(provider, payableType).toHaveBeenCalledTimes(1);
        expect(provider.mock.calls[0]?.[0], payableType).toBe(INVOICE);
      }
    }
  });

  it('ARB-08: an operator of another business is a non-member for this one: an event ticket of this business whose invoice id is known is not checked out, and neither is a ticket whose invoice belongs to another business', async () => {
    // Attendee of BIZ, caller a member of nothing here.
    const foreign = commerceWith(LIVE);
    foreign.prisma.client.eventAttendee.findUnique.mockResolvedValue({ id: 'att_1', businessId: BIZ, paymentId: INVOICE });
    const a = paymentsWith(foreign);
    await expect(a.svc.createGenericCheckout({ payableType: 'event_ticket', payableId: 'att_1', ...STRIPE }, NON_MEMBER)).rejects.toThrow(BadRequestException);
    expect(a.provider).not.toHaveBeenCalled();

    // Attendee of BIZ (the operator's), but its paymentId names an invoice of another business: the invoice's own tenant decides.
    const crossed = commerceWith(LIVE, { businessId: 'biz_other', status: 'SENT', campaignId: null });
    crossed.prisma.client.eventAttendee.findUnique.mockResolvedValue({ id: 'att_1', businessId: BIZ, paymentId: 'inv_other' });
    const b = paymentsWith(crossed);
    await expect(b.svc.createGenericCheckout({ payableType: 'event_ticket', payableId: 'att_1', ...STRIPE }, OPERATOR)).rejects.toThrow(new NotFoundException('Invoice not found'));
    expect(b.provider).not.toHaveBeenCalled();
  });
});
