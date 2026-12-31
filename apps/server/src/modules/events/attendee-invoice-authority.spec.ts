/**
 * V1-AR-ACCESS-2 (C-5, C-7, AR-04 / D-374): event attendees.
 *
 * C-5: registering an attendee on a paid ticket issues an invoice, so it
 * needs what issuing an invoice needs: the member's revenue write and the
 * plan's invoice limit, both checked before anything is written (no slot,
 * attendee, contact or invoice). The invoice is sent with its businessId.
 *
 * D-374: the customer pays an invoice through its payment-link token, so the
 * ticket invoice is given a link the normal way (CommerceService.
 * createPaymentLink) as it is issued.
 *
 * C-7: EventAttendee.paymentId is server-owned: an update never writes it from
 * the request.
 */
import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AttendeeService } from './attendee.service';
import { ROLE_DEFAULT_SCOPES } from '../../core/authority/module-vocabulary';

const BIZ = 'biz_c5';
const EVENT = 'evt_c5';
const TICKET = 'tt_paid';

const MEMBERS: Record<string, { role: string; permissionScopes: unknown }> = {
  u_owner: { role: 'OWNER', permissionScopes: null },
  u_staff: { role: 'STAFF', permissionScopes: null }, // STAFF defaults: bookings write, revenue read
  u_staff_rev: { role: 'STAFF', permissionScopes: { ...ROLE_DEFAULT_SCOPES.STAFF, revenue: 'write' } },
};

function harness(opts: { planAllows?: boolean } = {}) {
  const attendeeCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'att_1', ...data, ticketType: null }));
  const attendeeUpdate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'att_1', ...data }));
  const slotUpdate = vi.fn(async () => ({}));
  const tx = {
    eventTicketType: {
      findUnique: vi.fn(async () => ({ id: TICKET, quantity: null, quantitySold: 0 })),
      update: slotUpdate,
    },
    eventAttendee: { create: attendeeCreate },
  };
  const prisma = {
    client: {
      event: { findFirst: vi.fn(async () => ({ id: EVENT, status: 'PUBLISHED', name: 'Gala' })) },
      eventTicketType: {
        findFirst: vi.fn(async () => ({
          id: TICKET, eventId: EVENT, isActive: true, price: 25, currency: 'TTD', name: 'General',
          salesStartAt: null, salesEndAt: null, quantity: null, quantitySold: 0,
        })),
      },
      eventAttendee: {
        update: attendeeUpdate,
        findFirst: vi.fn(async () => ({ id: 'att_1', eventId: EVENT, ticketTypeId: null, checkIns: [], ticketType: null })),
        delete: vi.fn(async () => ({})),
      },
      membership: {
        findUnique: vi.fn(async ({ where }: { where: { userId_businessId: { userId: string } } }) => MEMBERS[where.userId_businessId.userId] ?? null),
      },
      $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    },
  };
  const commerce = {
    createInvoice: vi.fn(async () => ({ id: 'inv_ticket' })),
    updateInvoiceStatus: vi.fn(async () => ({ id: 'inv_ticket', status: 'SENT' })),
    createPaymentLink: vi.fn(async () => ({ id: 'link_1', token: 'tok_1' })),
  };
  const crm = { findOrCreateContact: vi.fn(async () => ({ id: 'contact_1' })) };
  const subscriptions = {
    checkLimit: vi.fn(async () =>
      opts.planAllows === false
        ? { allowed: false, limit: 5, current: 5, upgradeTo: 'GROWTH' }
        : { allowed: true, limit: -1, current: 0, upgradeTo: 'GROWTH' }),
  };
  const svc = Object.create(AttendeeService.prototype) as AttendeeService;
  Object.assign(svc as unknown as Record<string, unknown>, { prisma, commerce, crm, subscriptions });
  return { svc, prisma, commerce, crm, subscriptions, attendeeCreate, attendeeUpdate, slotUpdate };
}

const DTO = { ticketTypeId: TICKET, email: 'guest@test.local', name: 'Guest One' };

describe('C-5: a paid-ticket attendee issues an invoice only with invoice authority', () => {
  it('ARB-17 RED-BEFORE: a member without revenue write (STAFF defaults) is refused 403 and nothing is written', async () => {
    const h = harness();
    await expect(h.svc.createAttendee(BIZ, EVENT, { ...DTO }, { id: 'u_staff', role: 'USER' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(h.slotUpdate).not.toHaveBeenCalled();
    expect(h.attendeeCreate).not.toHaveBeenCalled();
    expect(h.crm.findOrCreateContact).not.toHaveBeenCalled();
    expect(h.commerce.createInvoice).not.toHaveBeenCalled();
  });

  it('ARB-18 RED-BEFORE: a plan at its invoice limit is refused 403 PLAN_LIMIT_REACHED and nothing is written', async () => {
    const h = harness({ planAllows: false });
    let caught: unknown;
    try {
      await h.svc.createAttendee(BIZ, EVENT, { ...DTO }, { id: 'u_owner', role: 'USER' });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ForbiddenException);
    expect((caught as ForbiddenException).getResponse()).toMatchObject({ error: 'PLAN_LIMIT_REACHED', resource: 'invoices' });
    expect(h.subscriptions.checkLimit).toHaveBeenCalledWith(BIZ, 'invoices');
    expect(h.attendeeCreate).not.toHaveBeenCalled();
    expect(h.commerce.createInvoice).not.toHaveBeenCalled();
  });

  it('ARB-19 RED-BEFORE: with revenue write the invoice is sent with its businessId and given a payment link (D-374)', async () => {
    for (const user of ['u_owner', 'u_staff_rev']) {
      const h = harness();
      const res = await h.svc.createAttendee(BIZ, EVENT, { ...DTO }, { id: user, role: 'USER' });
      expect(res.paymentId, user).toBe('inv_ticket');
      expect(h.commerce.updateInvoiceStatus, user).toHaveBeenCalledWith(expect.objectContaining({ invoiceId: 'inv_ticket', status: 'SENT', businessId: BIZ }));
      expect(h.commerce.createPaymentLink, user).toHaveBeenCalledWith('inv_ticket', BIZ);
    }
  });

  it('ARB-19b control: a free registration (no ticket type) needs no revenue authority and issues nothing', async () => {
    const h = harness();
    const res = await h.svc.createAttendee(BIZ, EVENT, { email: 'free@test.local' }, { id: 'u_staff', role: 'USER' });
    expect(res.id).toBe('att_1');
    expect(h.commerce.createInvoice).not.toHaveBeenCalled();
    expect(h.subscriptions.checkLimit).not.toHaveBeenCalled();
  });
});

describe('C-7: EventAttendee.paymentId is server-owned', () => {
  it('ARB-20 RED-BEFORE: an update carrying paymentId does not write it', async () => {
    const h = harness();
    await h.svc.updateAttendee(BIZ, EVENT, 'att_1', { paymentId: 'inv_of_another_business', name: 'Renamed' } as never);
    expect(h.attendeeUpdate).toHaveBeenCalledTimes(1);
    const data = h.attendeeUpdate.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('paymentId');
    expect(data).toMatchObject({ name: 'Renamed' });
  });

  it('Wave 3C: refuses swapping an attendee onto a paid ticket via updateAttendee (prevents free->VIP unpaid bypass)', async () => {
    const h = harness();
    await expect(
      h.svc.updateAttendee(BIZ, EVENT, 'att_1', { ticketTypeId: TICKET }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(h.attendeeUpdate).not.toHaveBeenCalled();
  });

  it('Wave 3C: rejects concurrent oversell with ConflictException when atomic CAS updateMany returns count=0', async () => {
    const h = harness();
    const tx = {
      eventTicketType: {
        findUnique: vi.fn(async () => ({ id: TICKET, quantity: 10, quantitySold: 9 })),
        updateMany: vi.fn(async () => ({ count: 0 })),
        update: vi.fn(),
      },
      eventAttendee: { create: vi.fn() },
    };
    h.prisma.client.$transaction = vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx));
    await expect(
      h.svc.createAttendee(BIZ, EVENT, { ...DTO }, { id: 'u_owner', role: 'USER' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.eventAttendee.create).not.toHaveBeenCalled();
  });
});
