/**
 * ATLAS-E3 (LC-D57d E3; PR 706 review): the credential gate on the booking writers outside
 * BookingsService. The waitlist offer (its placeholder is a create), the waitlist convert (it makes
 * the placeholder the customer's appointment) and the calendar write-back (a move or a
 * reinstatement) apply the gate BookingsService.assertSlotFree applies (booking-credential-gate.ts),
 * so none of them books a staff member whose required credential is missing, expired, unverified or
 * revoked. A service with no required codes reads no credential. Prisma stand-ins; no database.
 */
import { describe, it, expect, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { BookingWaitlistService, WAITLIST_STATUSES, assertBookingSlotFree } from './booking-waitlist.service';
import { CREDENTIAL_REQUIRED, credentialGateZone } from './booking-credential-gate';
import { CalendarProjectionService } from '../calendar/calendar-projection.service';

const BIZ = 'biz_1';
const STAFF = 'staff_1';
const START = new Date('2026-12-15T14:00:00.000Z');
const END = new Date('2026-12-15T15:00:00.000Z');

type CredRow = { code: string; expiresOn: Date | null; verifiedAt: Date | null };
const VALID: CredRow = { code: 'lic', expiresOn: new Date('2027-12-31T00:00:00.000Z'), verifiedAt: new Date('2026-01-01T00:00:00.000Z') };
const EXPIRED: CredRow = { ...VALID, expiresOn: new Date('2026-12-01T00:00:00.000Z') };

async function expectCredentialRefusal(p: Promise<unknown>): Promise<void> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err, 'the write must be refused').toBeInstanceOf(ConflictException);
  expect(((err as ConflictException).getResponse() as { code: string }).code).toBe(CREDENTIAL_REQUIRED);
}

describe('ATLAS-E3: the shared slot guard gates credentials', () => {
  const db = (rows: CredRow[]) => ({
    booking: { findFirst: vi.fn(async () => null) },
    staffCredential: { findMany: vi.fn(async () => rows) },
  });
  const claim = { businessId: BIZ, serviceId: 'svc_1', staffId: STAFF, start: START, end: END, timeZone: 'UTC' };

  it('refuses a staff member without the code, allows one with it, and reads nothing for a service with no codes', async () => {
    await expectCredentialRefusal(assertBookingSlotFree(db([]) as never, { ...claim, requiredCredentialCodes: ['lic'] }));
    await expectCredentialRefusal(assertBookingSlotFree(db([EXPIRED]) as never, { ...claim, requiredCredentialCodes: ['lic'] }));
    await expect(assertBookingSlotFree(db([VALID]) as never, { ...claim, requiredCredentialCodes: ['lic'] })).resolves.toBeUndefined();
    const none = db([]);
    await expect(assertBookingSlotFree(none as never, { ...claim, requiredCredentialCodes: [] })).resolves.toBeUndefined();
    expect(none.staffCredential.findMany).not.toHaveBeenCalled();
  });

  it('an unknown business time zone falls back to the server zone, as business hours do', () => {
    const server = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(credentialGateZone('Not/AZone')).toBe(server);
    expect(credentialGateZone(null)).toBe(server);
    expect(credentialGateZone('Asia/Tokyo')).toBe('Asia/Tokyo');
  });
});

function waitlistHarness(opts: { rows: CredRow[]; codes?: string[] }) {
  const codes = opts.codes ?? ['lic'];
  const client = {
    bookingWaitlistEntry: {
      findFirst: vi.fn(async () => null as unknown),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'entry_1', ...data })),
    },
    booking: {
      findFirst: vi.fn(async ({ where }: { where: { id?: unknown } }) =>
        where.id === 'hold_1'
          ? { status: 'UNCONFIRMED', startTime: START, endTime: END, serviceId: 'svc_1', staffId: STAFF, deletedAt: null }
          : null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'hold_1', ...data })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'hold_1', ...data })),
    },
    service: { findUnique: vi.fn(async () => ({ bufferMins: null })) },
    staffCredential: { findMany: vi.fn(async () => opts.rows) },
    $executeRaw: vi.fn(async () => 0),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
  };
  const emit = vi.fn();
  const service = new BookingWaitlistService({ client } as never, { emit } as never);
  return { service, client, emit, codes };
}

const waitingEntry = (codes: string[]) => ({
  id: 'entry_1', businessId: BIZ, contactId: 'contact_1', serviceId: 'svc_1', preferredStaffId: STAFF,
  status: WAITLIST_STATUSES.WAITING, notes: null,
  business: { id: BIZ, timezone: 'UTC' },
  contact: { id: 'contact_1', firstName: 'Jane', lastName: 'Doe' },
  service: { id: 'svc_1', name: 'Fitting', duration: 60, bufferMins: null, requiredQualificationCodes: codes },
  preferredStaff: { id: STAFF, name: 'Sam' },
});

const offeredEntry = (codes: string[]) => ({
  id: 'entry_1', businessId: BIZ, status: WAITLIST_STATUSES.OFFERED, offeredBookingId: 'hold_1', deletedAt: null,
  business: { timezone: 'UTC' },
  offeredBooking: {
    id: 'hold_1', businessId: BIZ, serviceId: 'svc_1', staffId: STAFF, status: 'UNCONFIRMED',
    service: { requiredQualificationCodes: codes },
  },
});

describe('ATLAS-E3: waitlist offer and convert apply the credential gate', () => {
  it('offerSlot refuses a placeholder for a staff member without the credential and writes nothing', async () => {
    const h = waitlistHarness({ rows: [] });
    h.client.bookingWaitlistEntry.findFirst.mockResolvedValueOnce(waitingEntry(h.codes));
    await expectCredentialRefusal(h.service.offerSlot('entry_1', { startTime: START, endTime: END, serviceId: 'svc_1', staffId: STAFF }));
    expect(h.client.booking.create).not.toHaveBeenCalled();
    expect(h.emit).not.toHaveBeenCalled();
  });

  it('offerSlot with a service that requires nothing reads no credential', async () => {
    const h = waitlistHarness({ rows: [], codes: [] });
    h.client.bookingWaitlistEntry.findFirst.mockResolvedValueOnce(waitingEntry(h.codes));
    await h.service.offerSlot('entry_1', { startTime: START, endTime: END, serviceId: 'svc_1', staffId: STAFF }).catch(() => undefined);
    expect(h.client.booking.create).toHaveBeenCalledTimes(1);
    expect(h.client.staffCredential.findMany).not.toHaveBeenCalled();
  });

  it('convertWaitlistEntry refuses to confirm a hold whose staff member lost the credential, even while it holds its slot', async () => {
    const h = waitlistHarness({ rows: [EXPIRED] });
    h.client.bookingWaitlistEntry.findFirst.mockResolvedValueOnce(offeredEntry(h.codes));
    await expectCredentialRefusal(h.service.convertWaitlistEntry(BIZ, 'entry_1'));
    expect(h.client.booking.update).not.toHaveBeenCalled();
    expect(h.emit).not.toHaveBeenCalled();
  });

  it('convertWaitlistEntry confirms a hold whose staff member holds the credential', async () => {
    const h = waitlistHarness({ rows: [VALID] });
    h.client.bookingWaitlistEntry.findFirst.mockResolvedValueOnce(offeredEntry(h.codes));
    await h.service.convertWaitlistEntry(BIZ, 'entry_1');
    expect(h.client.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CONFIRMED' } }));
  });
});

function calendarHarness(opts: { rows: CredRow[]; codes?: string[]; currentStatus?: string }) {
  const client = {
    booking: {
      findFirst: vi.fn(async ({ select }: { select?: Record<string, unknown> }) => {
        if (select?.serviceId) {
          return {
            serviceId: 'svc_1', staffId: STAFF,
            service: { bufferMins: null, requiredQualificationCodes: opts.codes ?? ['lic'] },
            business: { timezone: 'UTC' },
          };
        }
        if (select?.status) return { status: opts.currentStatus ?? 'CONFIRMED', startTime: START, endTime: END };
        return null; // the overlap read: the slot is free
      }),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    staffCredential: { findMany: vi.fn(async () => opts.rows) },
    $executeRaw: vi.fn(async () => 0),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
  };
  return { service: new CalendarProjectionService({ client } as never), client };
}

const move = (h: ReturnType<typeof calendarHarness>, status?: 'CONFIRMED') =>
  h.service.applyPatchToSource({
    businessId: BIZ,
    sourceType: 'booking',
    sourceId: 'bk_1',
    patch: status
      ? { status }
      : { startAt: new Date('2026-12-16T14:00:00.000Z'), endAt: new Date('2026-12-16T15:00:00.000Z') },
  });

describe('ATLAS-E3: the calendar write-back applies the credential gate on a move or a reinstatement', () => {
  it('a drag to another window is refused for a staff member without the credential, writing nothing', async () => {
    const h = calendarHarness({ rows: [EXPIRED] });
    await expectCredentialRefusal(move(h));
    expect(h.client.booking.updateMany).not.toHaveBeenCalled();
  });

  it('bringing a cancelled booking back is refused the same way', async () => {
    const h = calendarHarness({ rows: [], currentStatus: 'CANCELLED' });
    await expectCredentialRefusal(move(h, 'CONFIRMED'));
    expect(h.client.booking.updateMany).not.toHaveBeenCalled();
  });

  it('a move with a valid credential, or for a service with no codes, is written', async () => {
    const ok = calendarHarness({ rows: [VALID] });
    await move(ok);
    expect(ok.client.booking.updateMany).toHaveBeenCalledTimes(1);

    const free = calendarHarness({ rows: [], codes: [] });
    await move(free);
    expect(free.client.booking.updateMany).toHaveBeenCalledTimes(1);
    expect(free.client.staffCredential.findMany).not.toHaveBeenCalled();
  });
});
