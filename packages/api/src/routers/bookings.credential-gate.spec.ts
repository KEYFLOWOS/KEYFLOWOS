/**
 * ATLAS-E3 (LC-D57d E3; PR 706 review): tRPC bookings.createBooking (served only with
 * TRPC_ENABLED=1) cannot apply the server's staff credential gate, so it refuses a service that
 * requires credentials (fail closed, OQ1 = A) and writes nothing; a service with no required codes
 * books as before. ctx.db is a stand-in.
 */
import { describe, it, expect, vi } from 'vitest';
import { bookingsRouter } from './bookings';
import type { AppContext } from '../trpc';

type CreateCaller = {
  createBooking: (input: {
    businessId: string;
    contactId: string;
    serviceId: string;
    staffId: string;
    startTime: Date;
    endTime: Date;
  }) => Promise<{ id: string }>;
};

function harness(codes: string[]) {
  const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'bk_new', businessId: 'biz_1', ...data }));
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    booking: { findFirst: vi.fn(async () => null), create },
  };
  const db = {
    business: { findFirst: vi.fn(async () => ({ id: 'biz_1' })) },
    service: { findFirst: vi.fn(async () => ({ bufferMins: null, requiredQualificationCodes: codes })) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const ctx: AppContext = {
    db: db as unknown as AppContext['db'],
    eventBus: { emit: vi.fn() },
    user: { id: 'user_1', email: 'user_1@example.test' },
  };
  const caller = bookingsRouter.createCaller(ctx) as unknown as CreateCaller;
  return { caller, create, db };
}

const input = {
  businessId: 'biz_1',
  contactId: 'contact_1',
  serviceId: 'svc_1',
  staffId: 'staff_1',
  startTime: new Date('2026-12-15T14:00:00.000Z'),
  endTime: new Date('2026-12-15T15:00:00.000Z'),
};

describe('ATLAS-E3: tRPC createBooking and the staff credential gate', () => {
  it('refuses a service that requires credentials, before any transaction or write', async () => {
    const h = harness(['lic']);
    await expect(h.caller.createBooking(input)).rejects.toThrow('CREDENTIAL_REQUIRED');
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('books a service with no required codes as before', async () => {
    const h = harness([]);
    await expect(h.caller.createBooking(input)).resolves.toMatchObject({ id: 'bk_new' });
    expect(h.create).toHaveBeenCalledTimes(1);
  });
});
