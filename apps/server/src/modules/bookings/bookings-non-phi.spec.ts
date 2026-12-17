/**
 * E1 CAP-NON-PHI-GUARD — T3 per-surface specs for bookings (AC2, AC3, AC5; public part Q2=A):
 *   bookings.notes.update, bookings.create (staff) and bookings.public.create (the public
 *   booking page). A clinical note is refused with 422 before the surface reads on or writes,
 *   one REFUSED ComplianceBoundaryEvent is recorded (actor 'public' for the booking page,
 *   with a customer-safe message), and STANDARD workspaces pass the guard untouched.
 */
import { describe, it, expect, vi } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import { BookingsService } from './bookings.service';

type Mode = 'STANDARD' | 'NON_PHI_PRACTICE';

const CLINICAL = 'Hearing loss in left ear, 55 dB; Rx: Prednisone 20mg daily';

function bookingsOn(mode: Mode) {
  const events: Array<Record<string, unknown>> = [];
  const booking = {
    findFirst: vi.fn(async () => ({ id: 'bk_1', businessId: 'biz_1' })),
    update: vi.fn(async () => ({ id: 'bk_1' })),
  };
  const service = {
    findFirst: vi.fn(async () => {
      throw new Error('REACHED_SERVICE_LOOKUP');
    }),
    findFirstOrThrow: vi.fn(async () => {
      throw new Error('REACHED_SERVICE_LOOKUP');
    }),
  };
  const client = {
    business: {
      findUnique: vi.fn(async () => ({
        archetype: null,
        complianceData: {
          complianceMode: mode,
          archetypePackId: mode === 'NON_PHI_PRACTICE' ? 'audiology_practice_non_phi' : 'salon_studio',
        },
      })),
      findFirstOrThrow: vi.fn(async () => ({ id: 'biz_1', storeEnabled: true, metaData: {}, currency: 'TTD', slug: 'biz' })),
    },
    complianceBoundaryEvent: {
      count: vi.fn(async () => events.length),
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        events.push({ id: `cbe_${events.length + 1}`, ...args.data });
        return { id: `cbe_${events.length}` };
      }),
      findFirst: vi.fn(async () => null),
      update: vi.fn(),
    },
    booking,
    service,
  };
  const crm = { findOrCreateContact: vi.fn() };
  const svc = new BookingsService(
    { client } as never,
    { emit: vi.fn() } as never,
    crm as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { svc, events, booking, service, crm };
}

describe('E1 bookings.notes.update', () => {
  it('refuses a clinical note before updating the booking, with one event', async () => {
    const { svc, events, booking } = bookingsOn('NON_PHI_PRACTICE');
    await expect(svc.updateBookingNotes('biz_1', 'bk_1', CLINICAL)).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(booking.update).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'REFUSED', surface: 'bookings.notes.update', entityId: 'bk_1', violationPaths: ['notes'] });
  });

  it('records no event against a booking that does not exist (existence checked first)', async () => {
    const { svc, events, booking } = bookingsOn('NON_PHI_PRACTICE');
    booking.findFirst.mockResolvedValueOnce(null as never);
    await expect(svc.updateBookingNotes('biz_1', 'bk_missing', CLINICAL)).rejects.toThrow('Booking not found');
    expect(booking.update).not.toHaveBeenCalled();
    expect(events).toHaveLength(0);
  });

  it('saves an operational note in NON_PHI_PRACTICE and the clinical note in STANDARD, with no event', async () => {
    const nonPhi = bookingsOn('NON_PHI_PRACTICE');
    await nonPhi.svc.updateBookingNotes('biz_1', 'bk_1', 'Bring the 312 batteries; audiogram on file at ENT');
    expect(nonPhi.booking.update).toHaveBeenCalledTimes(1);
    expect(nonPhi.events).toHaveLength(0);

    const standard = bookingsOn('STANDARD');
    await standard.svc.updateBookingNotes('biz_1', 'bk_1', CLINICAL);
    expect(standard.booking.update).toHaveBeenCalledTimes(1);
    expect(standard.events).toHaveLength(0);
  });
});

describe('E1 bookings.create (staff booking)', () => {
  const base = {
    businessId: 'biz_1',
    contactId: 'ct_1',
    serviceId: 'svc_1',
    startTime: new Date('2027-01-10T14:00:00Z'),
    endTime: new Date('2027-01-10T15:00:00Z'),
  };

  it('refuses clinical notes before the service lookup', async () => {
    const { svc, events, service } = bookingsOn('NON_PHI_PRACTICE');
    await expect(svc.createBooking({ ...base, notes: CLINICAL, actorUserId: 'u_staff' })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(service.findFirst).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ surface: 'bookings.create', actorKind: 'member', actorUserId: 'u_staff' });
  });

  it('STANDARD passes the guard and goes on to the service lookup', async () => {
    const { svc, events } = bookingsOn('STANDARD');
    await expect(svc.createBooking({ ...base, notes: CLINICAL })).rejects.toThrow('REACHED_SERVICE_LOOKUP');
    expect(events).toHaveLength(0);
  });
});

describe('E1 bookings.public.create (public booking page, Q2=A)', () => {
  const base = {
    businessId: 'biz_1',
    serviceId: 'svc_1',
    startTime: new Date('2027-01-10T14:00:00Z'),
    contact: { firstName: 'Ada', email: 'ada@example.com' },
  };

  it('asks the customer to remove medical details and writes no contact, invoice or booking', async () => {
    const { svc, events, service, crm } = bookingsOn('NON_PHI_PRACTICE');
    const err = await svc.publicCreateBooking({ ...base, notes: CLINICAL }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = (err as UnprocessableEntityException).getResponse() as { message: string; code: string };
    expect(body.code).toBe('NON_PHI_BOUNDARY_VIOLATION');
    expect(body.message).toMatch(/Please remove medical details/);
    expect(body.message).not.toContain('55 dB');
    expect(service.findFirstOrThrow).not.toHaveBeenCalled();
    expect(crm.findOrCreateContact).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ surface: 'bookings.public.create', actorKind: 'public', actorUserId: null });
  });

  it('STANDARD passes the guard and goes on to the service lookup', async () => {
    const { svc, events } = bookingsOn('STANDARD');
    await expect(svc.publicCreateBooking({ ...base, notes: CLINICAL })).rejects.toThrow('REACHED_SERVICE_LOOKUP');
    expect(events).toHaveLength(0);
  });
});
