import { describe, it, expect, vi } from 'vitest';
import { crmRouter } from './crm';
import type { AppContext } from '../trpc';

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const BIZ = 'p283_biz';
const OWNER = 'p283_owner';
const STAFF_READ = 'p283_staff_read';
const STAFF_OWNED = 'p283_staff_owned';
const STAFF_NONE = 'p283_staff_none';
const STAFF_OTHER = 'p283_staff_other';
const MISSING_USER = 'p283_missing_user';

function matches(row: Row, where: Where | undefined, relations: Record<string, (r: Row) => Row[]>): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) throw new Error(`undefined filter at ${k}`);
    if (k === 'OR') {
      if (!(cond as Where[]).some((w) => matches(row, w, relations))) return false;
      continue;
    }
    if (k === 'AND') {
      const list = Array.isArray(cond) ? (cond as Where[]) : [cond as Where];
      if (!list.every((w) => matches(row, w, relations))) return false;
      continue;
    }
    if (k in relations) {
      const some = (cond as { some: Where }).some;
      if (!relations[k](row).some((r) => matches(r, some, {}))) return false;
      continue;
    }
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) {
      if ((row[k] ?? null) !== cond) return false;
      continue;
    }
    for (const [op, val] of Object.entries(cond as Where)) {
      if (op === 'in') {
        if (!(val as unknown[]).includes(row[k])) return false;
      } else {
        throw new Error(`unsupported op ${k}.${op}`);
      }
    }
  }
  return true;
}

function makeHarness() {
  const users: Row[] = [
    { id: OWNER, role: 'USER' },
    { id: STAFF_READ, role: 'USER' },
    { id: STAFF_OWNED, role: 'USER' },
    { id: STAFF_NONE, role: 'USER' },
    { id: STAFF_OTHER, role: 'USER' },
  ];
  const businesses: Row[] = [{ id: BIZ, ownerId: OWNER }];
  const memberships: Row[] = [
    { userId: OWNER, businessId: BIZ, role: 'OWNER', permissionScopes: null },
    { userId: STAFF_READ, businessId: BIZ, role: 'STAFF', permissionScopes: null },
    { userId: STAFF_OWNED, businessId: BIZ, role: 'STAFF', permissionScopes: { crm_view: 'owned' } },
    { userId: STAFF_NONE, businessId: BIZ, role: 'STAFF', permissionScopes: { crm: 'none' } },
    { userId: STAFF_OTHER, businessId: BIZ, role: 'STAFF', permissionScopes: null },
    // Membership row exists for MISSING_USER (passes assertBusinessAccess), but user record is absent.
    { userId: MISSING_USER, businessId: BIZ, role: 'STAFF', permissionScopes: null },
  ];
  const contacts: Row[] = [
    { id: 'c_priv_other', businessId: BIZ, ownerId: STAFF_OTHER, visibility: 'PRIVATE', deletedAt: null },
    { id: 'c_team_other', businessId: BIZ, ownerId: STAFF_OTHER, visibility: 'TEAM', deletedAt: null },
    { id: 'c_priv_mine', businessId: BIZ, ownerId: STAFF_OWNED, visibility: 'PRIVATE', deletedAt: null },
    { id: 'c_priv_shared', businessId: BIZ, ownerId: STAFF_OTHER, visibility: 'PRIVATE', deletedAt: null },
  ];
  const shares: Row[] = [{ businessId: BIZ, contactId: 'c_priv_shared', userId: STAFF_OWNED }];

  const relations = {
    business: { members: (b: Row) => memberships.filter((m) => m.businessId === b.id) },
    contact: { shares: (c: Row) => shares.filter((s) => s.contactId === c.id) },
  };

  const db = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: Where }) => users.find((u) => matches(u, where, {})) ?? null),
    },
    business: {
      findFirst: vi.fn(
        async ({ where }: { where?: Where } = {}) =>
          businesses.find((b) => matches(b, where, relations.business)) ?? null,
      ),
    },
    membership: {
      findUnique: vi.fn(async ({ where }: { where: Where }) => {
        const key = (where.userId_businessId as Where | undefined) ?? where;
        return memberships.find((m) => matches(m, key, {})) ?? null;
      }),
    },
    contact: {
      findFirst: vi.fn(
        async ({ where }: { where?: Where } = {}) =>
          contacts.find((c) => matches(c, where, relations.contact)) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where?: Where } = {}) =>
        contacts.filter((c) => matches(c, where, relations.contact)),
      ),
    },
    contactEvent: { findMany: vi.fn(async () => []) },
    contactNote: { findMany: vi.fn(async () => []) },
    contactTask: { findMany: vi.fn(async () => []) },
  };

  const callerFor = (userId: string) => {
    const ctx: AppContext = {
      db: db as unknown as AppContext['db'],
      eventBus: { emit: vi.fn() },
      user: { id: userId, email: `${userId}@p283.test` },
    };
    return crmRouter.createCaller(ctx) as unknown as {
      listContacts: (input: { businessId: string }) => Promise<Row[]>;
      contactDetail: (input: { businessId: string; contactId: string }) => Promise<{ contact: Row }>;
    };
  };

  return { db, callerFor };
}

describe('tRPC crmRouter listContacts & module-scope edge cases (P283)', () => {
  it('listContacts filters out another member PRIVATE contact for STAFF_READ and TEAM+PRIVATE for STAFF_OWNED', async () => {
    const { callerFor } = makeHarness();

    const ownerRows = await callerFor(OWNER).listContacts({ businessId: BIZ });
    expect(ownerRows.map((r) => r.id).sort()).toEqual([
      'c_priv_mine',
      'c_priv_other',
      'c_priv_shared',
      'c_team_other',
    ]);

    const staffReadRows = await callerFor(STAFF_READ).listContacts({ businessId: BIZ });
    expect(staffReadRows.map((r) => r.id)).toEqual(['c_team_other']);

    const staffOwnedRows = await callerFor(STAFF_OWNED).listContacts({ businessId: BIZ });
    expect(staffOwnedRows.map((r) => r.id).sort()).toEqual(['c_priv_mine', 'c_priv_shared']);
  });

  it('refuses crm: none members with FORBIDDEN on both contactDetail and listContacts before any contact read', async () => {
    const { db, callerFor } = makeHarness();

    await expect(
      callerFor(STAFF_NONE).contactDetail({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'No CRM access' });
    await expect(callerFor(STAFF_NONE).listContacts({ businessId: BIZ })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'No CRM access',
    });

    expect(db.contact.findFirst).not.toHaveBeenCalled();
    expect(db.contact.findMany).not.toHaveBeenCalled();
  });

  it('refuses a caller whose user record is missing with FORBIDDEN before any contact read', async () => {
    const { db, callerFor } = makeHarness();

    await expect(
      callerFor(MISSING_USER).contactDetail({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'User not found' });

    expect(db.contact.findFirst).not.toHaveBeenCalled();
  });
});
