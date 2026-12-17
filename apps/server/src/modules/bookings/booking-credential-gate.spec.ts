/**
 * ATLAS-E3 (LC-D57d E3, CAP-CREDENTIALS-RESOURCES-COMMISSIONS; packet Claude-RSCH-20261217-E3-r3
 * AC1, AC2, AC3, AC5; owner answer OQ1 = A, hard block everywhere).
 *
 * The staff credential gate is part of BookingsService.assertSlotFree, so the slot picker, every
 * early read and the re-read inside claimSlot apply one rule on all four claim paths: createBooking,
 * publicCreateBooking, rescheduleBooking and a status write that reinstates a cancelled or no-show
 * booking. These cases run the real service against a Prisma stand-in that records the order of
 * calls (the harness of booking-overlap.spec.ts, with credential rows); a refused claim writes
 * nothing.
 */
import { describe, it, expect, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { BookingsService, CREDENTIAL_REQUIRED } from './bookings.service';

const BIZ = 'biz_1';
const SERVICE = 'svc_1';
const STAFF = 'staff_1';
const START = new Date('2026-12-15T14:00:00.000Z'); // 10:00 on the 15th in Port of Spain (UTC-4)
const HOUR = 3_600_000;

type CredRow = { staffMemberId: string; code: string; expiresOn: Date | null; verifiedAt: Date | null };

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`); // how Prisma returns a DATE column
const valid = (expires: string | null): CredRow => ({
  staffMemberId: STAFF,
  code: 'lic',
  expiresOn: expires ? day(expires) : null,
  verifiedAt: new Date('2026-01-01T00:00:00.000Z'),
});

function credentialFinder(rows: CredRow[], calls: string[], label: string) {
  return vi.fn(async ({ where }: { where: { businessId: string; staffMemberId: string; code: { in: string[] } } }) => {
    calls.push(label);
    return rows
      .filter((r) => where.businessId === BIZ && r.staffMemberId === where.staffMemberId && where.code.in.includes(r.code))
      .map(({ code, expiresOn, verifiedAt }) => ({ code, expiresOn, verifiedAt }));
  });
}

function harness(
  opts: {
    requiredCodes?: string[];
    /** Rows the early read sees, and rows the claim's transaction sees (defaults to the same). */
    credentials?: CredRow[];
    credentialsInClaim?: CredRow[];
    status?: string;
    staffId?: string | null;
    timezone?: string;
    /** A booking update outside the claim (a move between slot-holding statuses) is written. */
    outsideUpdateWrites?: boolean;
  } = {},
) {
  const calls: string[] = [];
  const requiredQualificationCodes = opts.requiredCodes ?? ['lic'];
  const existing = {
    id: 'bk_existing', businessId: BIZ, serviceId: SERVICE, staffId: opts.staffId === undefined ? STAFF : opts.staffId, contactId: 'contact_1',
    status: opts.status ?? 'CONFIRMED', startTime: START, endTime: new Date(START.getTime() + HOUR), service: { duration: 60 },
  };
  const tx = {
    $executeRaw: vi.fn(async () => {
      calls.push('tx:lock');
      return 1;
    }),
    booking: {
      findFirst: vi.fn(async () => {
        calls.push('tx:check');
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        calls.push('tx:create');
        return { id: 'bk_new', createdAt: new Date(), contact: null, ...data };
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        calls.push('tx:update');
        return { ...existing, ...data, contact: null, service: null, staff: null };
      }),
    },
    staffCredential: { findMany: credentialFinder(opts.credentialsInClaim ?? opts.credentials ?? [], calls, 'tx:credentials') },
  };
  const serviceRow = {
    id: SERVICE, businessId: BIZ, name: 'Fitting', duration: 60, price: 0,
    bufferMins: null, leadTimeMins: null, invoiceTiming: 'COMPLETION', requiredQualificationCodes,
  };
  const timezone = opts.timezone ?? 'America/Port_of_Spain';
  const prisma = {
    client: {
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
        calls.push('tx:begin');
        const result = await fn(tx);
        calls.push('tx:commit');
        return result;
      }),
      business: {
        findFirstOrThrow: vi.fn(async () => ({ id: BIZ, businessHours: null, timezone })),
        findUnique: vi.fn(async () => ({ businessHours: null, timezone })),
      },
      service: {
        findFirstOrThrow: vi.fn(async () => serviceRow),
        findFirst: vi.fn(async () => serviceRow),
        findUnique: vi.fn(async () => serviceRow),
      },
      staffMember: { findFirst: vi.fn(async () => ({ id: STAFF })) },
      contact: { findFirst: vi.fn(async () => ({ id: 'contact_1' })) },
      // The staff member works all day, every day, so only the credential decides.
      availability: {
        findMany: vi.fn(async () =>
          [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: '00:00', endTime: '24:00' })),
        ),
      },
      booking: {
        findFirst: vi.fn(async ({ where }: { where: { id?: unknown } }) => {
          if (typeof where.id === 'string') return existing;
          calls.push('check');
          return null;
        }),
        findUnique: vi.fn(async ({ where }: { where: { id?: unknown } }) => (where.id === existing.id ? existing : null)),
        create: vi.fn(async () => {
          throw new Error('a booking write outside the claim');
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (opts.outsideUpdateWrites) {
            calls.push('update');
            return { ...existing, ...data, contact: null, service: null, staff: null };
          }
          throw new Error('a booking write outside the claim');
        }),
      },
      staffCredential: { findMany: credentialFinder(opts.credentials ?? [], calls, 'credentials') },
      invoice: { updateMany: vi.fn(async () => ({ count: 1 })) },
    },
  };
  const events = { emit: vi.fn() };
  const service = new BookingsService(
    prisma as never,
    events as never,
    { findOrCreateContact: vi.fn(async () => ({ id: 'contact_1' })), logContactEvent: vi.fn() } as never,
    { computeServiceDeposit: vi.fn(() => 0), createInvoiceForService: vi.fn() } as never,
    { record: vi.fn() } as never,
    {} as never,
    {} as never,
    { logStorefrontEvent: vi.fn(), backstitchVisitor: vi.fn() } as never,
    {} as never,
  );
  return { service, calls, prisma, tx, events };
}

const create = (h: ReturnType<typeof harness>, start = START, staffId: string | undefined = STAFF) =>
  h.service.createBooking({
    businessId: BIZ, contactId: 'contact_1', serviceId: SERVICE, staffId,
    startTime: start, endTime: new Date(start.getTime() + HOUR),
  });

async function refusal(p: Promise<unknown>): Promise<Record<string, unknown>> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err, 'the booking must be refused').toBeInstanceOf(ConflictException);
  const body = (err as ConflictException).getResponse() as Record<string, unknown>;
  expect(body.code).toBe(CREDENTIAL_REQUIRED);
  expect(body.statusCode).toBe(409);
  // Codes only: never a date or another staff member's record (AC3).
  expect(JSON.stringify(body)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  return body;
}

describe('ATLAS-E3 AC1: a staff member without a valid required credential cannot be booked on any claim path', () => {
  const failing: Array<[string, CredRow[]]> = [
    ['missing', []],
    ['expired before the booking start', [valid('2026-12-14')]],
    ['unverified', [{ ...valid('2027-12-31'), verifiedAt: null }]],
    ['held by another staff member only', [{ ...valid('2027-12-31'), staffMemberId: 'staff_2' }]],
  ];

  for (const [label, credentials] of failing) {
    it(`createBooking refuses (${label}) before anything is written`, async () => {
      const h = harness({ credentials });
      const body = await refusal(create(h));
      expect(body.blockingCodes).toEqual(['lic']);
      expect(h.calls).toEqual(['check', 'credentials']);
      expect(h.tx.booking.create).not.toHaveBeenCalled();
      expect(h.events.emit).not.toHaveBeenCalled();
    });
  }

  it('the claim re-checks inside its transaction: a credential revoked after the early read refuses and writes nothing', async () => {
    const h = harness({ credentials: [valid('2027-12-31')], credentialsInClaim: [] });
    await refusal(create(h));
    expect(h.calls).toEqual(['check', 'credentials', 'tx:begin', 'tx:lock', 'tx:check', 'tx:credentials']);
    expect(h.tx.booking.create).not.toHaveBeenCalled();
  });

  it('a valid verified credential books through the claim', async () => {
    const h = harness({ credentials: [valid('2027-12-31')] });
    const booking = await create(h);
    expect(booking.id).toBe('bk_new');
    expect(h.calls).toEqual(['check', 'credentials', 'tx:begin', 'tx:lock', 'tx:check', 'tx:credentials', 'tx:create', 'tx:commit']);
  });

  it('publicCreateBooking refuses a staff member without the credential, and a booking with no staff member (fail closed)', async () => {
    const h = harness({ credentials: [] });
    await refusal(
      h.service.publicCreateBooking({ businessId: BIZ, serviceId: SERVICE, staffId: STAFF, startTime: START, contact: { email: 'a@example.com' } }),
    );
    expect(h.tx.booking.create).not.toHaveBeenCalled();

    const noStaff = harness({ credentials: [valid('2027-12-31')] });
    await refusal(
      noStaff.service.publicCreateBooking({ businessId: BIZ, serviceId: SERVICE, startTime: START, contact: { email: 'a@example.com' } }),
    );
    expect(noStaff.tx.booking.create).not.toHaveBeenCalled();
    expect(noStaff.prisma.client.staffCredential.findMany).not.toHaveBeenCalled();
  });

  it('rescheduleBooking refuses a move to a day after the credential expires, and allows a move within it', async () => {
    const creds = [valid('2026-12-16')];
    const late = harness({ credentials: creds });
    await refusal(late.service.rescheduleBooking(BIZ, 'bk_existing', new Date(START.getTime() + 48 * HOUR)));
    expect(late.tx.booking.update).not.toHaveBeenCalled();

    const ok = harness({ credentials: creds });
    await ok.service.rescheduleBooking(BIZ, 'bk_existing', new Date(START.getTime() + 24 * HOUR));
    expect(ok.tx.booking.update).toHaveBeenCalledTimes(1);
  });

  it('reinstating a cancelled or no-show booking whose staff member lost the credential is refused inside the claim', async () => {
    for (const [status, target] of [['CANCELLED', 'CONFIRMED'], ['NO_SHOW', 'PENDING']] as const) {
      const h = harness({ status, credentials: [valid('2026-12-01')] });
      await refusal(h.service.updateBookingStatus(BIZ, 'bk_existing', target));
      expect(h.calls).toEqual(['tx:begin', 'tx:lock', 'tx:check', 'tx:credentials']);
      expect(h.tx.booking.update).not.toHaveBeenCalled();
      expect(h.events.emit).not.toHaveBeenCalled();
    }
    const ok = harness({ status: 'CANCELLED', credentials: [valid('2027-12-31')] });
    await ok.service.updateBookingStatus(BIZ, 'bk_existing', 'CONFIRMED');
    expect(ok.tx.booking.update).toHaveBeenCalledTimes(1);
  });

  it('a move between slot-holding statuses is not a claim and is not re-gated', async () => {
    const h = harness({ status: 'PENDING', credentials: [], outsideUpdateWrites: true });
    await h.service.updateBookingStatus(BIZ, 'bk_existing', 'CONFIRMED');
    expect(h.calls).toEqual(['update']);
    expect(h.prisma.client.staffCredential.findMany).not.toHaveBeenCalled();
    expect(h.prisma.client.$transaction).not.toHaveBeenCalled();
  });
});

describe('ATLAS-E3 AC2: expiry day D allows a booking starting on D and refuses D+1, on the business clock', () => {
  it('Port of Spain: expiring on the 15th allows the 15th and refuses the 16th', async () => {
    await expect(create(harness({ credentials: [valid('2026-12-15')] }))).resolves.toMatchObject({ id: 'bk_new' });
    await refusal(create(harness({ credentials: [valid('2026-12-15')] }), new Date(START.getTime() + 24 * HOUR)));
  });

  it('west of UTC: 02:00Z on the 16th is still the 15th in Port of Spain, so a credential expiring on the 15th allows it', async () => {
    const h = harness({ credentials: [valid('2026-12-15')], timezone: 'America/Port_of_Spain' });
    await expect(create(h, new Date('2026-12-16T02:00:00.000Z'))).resolves.toMatchObject({ id: 'bk_new' });
  });

  it('east of UTC: 23:00Z on the 14th is already the 15th in Tokyo, so a credential expiring on the 14th refuses it', async () => {
    const h = harness({ credentials: [valid('2026-12-14')], timezone: 'Asia/Tokyo' });
    await refusal(create(h, new Date('2026-12-14T23:00:00.000Z')));
    // The same instant in a UTC business is still the 14th: allowed.
    const utc = harness({ credentials: [valid('2026-12-14')], timezone: 'UTC' });
    await expect(create(utc, new Date('2026-12-14T23:00:00.000Z'))).resolves.toMatchObject({ id: 'bk_new' });
  });
});

describe('ATLAS-E3 AC3: the slot picker never offers a slot the write would refuse', () => {
  // A day far enough ahead that no candidate is in the past whenever this runs.
  const pickerDay = new Date(2030, 5, 12);

  it('offers no slot for a staff member without the credential, and the full day for one with it', async () => {
    const without = harness({ credentials: [] });
    const none = await without.service.getAvailableSlots({ businessId: BIZ, serviceId: SERVICE, date: pickerDay, staffId: STAFF });
    expect(none.slots).toEqual([]);
    expect(without.prisma.client.staffCredential.findMany).toHaveBeenCalled();

    const holder = harness({ credentials: [valid('2031-01-01')] });
    const some = await holder.service.getAvailableSlots({ businessId: BIZ, serviceId: SERVICE, date: pickerDay, staffId: STAFF });
    expect(some.slots.length).toBeGreaterThan(0);
  });

  it('offers no slot when no staff member is chosen for a service that requires a credential', async () => {
    const h = harness({ credentials: [valid('2031-01-01')] });
    const res = await h.service.getAvailableSlots({ businessId: BIZ, serviceId: SERVICE, date: pickerDay });
    expect(res.slots).toEqual([]);
  });
});

describe('ATLAS-E3 AC5: a service with no required credentials behaves exactly as before', () => {
  it('books without reading any credential, on the same claim sequence as before', async () => {
    const h = harness({ requiredCodes: [], credentials: [] });
    await expect(create(h)).resolves.toMatchObject({ id: 'bk_new' });
    expect(h.calls).toEqual(['check', 'tx:begin', 'tx:lock', 'tx:check', 'tx:create', 'tx:commit']);
    expect(h.prisma.client.staffCredential.findMany).not.toHaveBeenCalled();
    expect(h.tx.staffCredential.findMany).not.toHaveBeenCalled();
  });

  it('a service row without the column (an older read) is treated as no requirement', async () => {
    const h = harness({ credentials: [] });
    h.prisma.client.service.findFirst.mockImplementation(async () => ({ bufferMins: null, leadTimeMins: null }) as never);
    await expect(create(h)).resolves.toMatchObject({ id: 'bk_new' });
    expect(h.prisma.client.staffCredential.findMany).not.toHaveBeenCalled();
  });
});
