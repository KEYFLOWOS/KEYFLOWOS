import { describe, it, expect, vi } from 'vitest';
import { crmRouter } from './crm';
import type { AppContext } from '../trpc';

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const BIZ = 'p283_biz';
const OTHER_BIZ = 'p283_other_biz';
const OWNER = 'p283_owner';
const OWNER_SCOPED_NONE = 'p283_owner_scoped_none';
const OWNER_SCOPED_READ = 'p283_owner_scoped_read';
const SUPER_ADMIN = 'p283_super_admin';
const ADMIN_DEFAULT = 'p283_admin_default';
const STAFF_READ = 'p283_staff_read';
const STAFF_WRITE_OWNED = 'p283_staff_write_owned';
const STAFF_OWNED_VIEW_ANY_DELETE = 'p283_staff_owned_view_any_delete';
const STAFF_OWNED = 'p283_staff_owned';
const STAFF_NONE = 'p283_staff_none';
const STAFF_ARRAY_SCOPES = 'p283_staff_array';
const STAFF_OTHER_MOD_ONLY = 'p283_staff_rev_only';
const STAFF_EMPTY_MAP = 'p283_staff_empty_map';
const STAFF_OTHER = 'p283_staff_other';
const MISSING_USER = 'p283_missing_user';
const NON_MEMBER_RACE = 'p283_non_member_race';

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
    const ops = cond as Where;
    for (const [op, val] of Object.entries(ops)) {
      if (op === 'mode') continue;
      if (op === 'in') {
        if (!(val as unknown[]).includes(row[k])) return false;
      } else if (op === 'contains') {
        const hay = typeof row[k] === 'string' ? (row[k] as string) : '';
        const needle = String(val);
        const match =
          ops.mode === 'insensitive'
            ? hay.toLowerCase().includes(needle.toLowerCase())
            : hay.includes(needle);
        if (!match) return false;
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
    { id: OWNER_SCOPED_NONE, role: 'USER' },
    { id: OWNER_SCOPED_READ, role: 'USER' },
    { id: SUPER_ADMIN, role: 'SUPER_ADMIN' },
    { id: ADMIN_DEFAULT, role: 'USER' },
    { id: STAFF_READ, role: 'USER' },
    { id: STAFF_WRITE_OWNED, role: 'USER' },
    { id: STAFF_OWNED_VIEW_ANY_DELETE, role: 'USER' },
    { id: STAFF_OWNED, role: 'USER' },
    { id: STAFF_NONE, role: 'USER' },
    { id: STAFF_ARRAY_SCOPES, role: 'USER' },
    { id: STAFF_OTHER_MOD_ONLY, role: 'USER' },
    { id: STAFF_EMPTY_MAP, role: 'USER' },
    { id: STAFF_OTHER, role: 'USER' },
    { id: NON_MEMBER_RACE, role: 'USER' },
  ];
  const businesses: Row[] = [
    { id: BIZ, ownerId: OWNER },
    { id: OTHER_BIZ, ownerId: STAFF_OTHER },
  ];
  const memberships: Row[] = [
    { userId: OWNER, businessId: BIZ, role: 'OWNER', permissionScopes: null },
    { userId: OWNER_SCOPED_NONE, businessId: BIZ, role: 'OWNER', permissionScopes: { crm: 'none', revenue: 'admin' } },
    { userId: OWNER_SCOPED_READ, businessId: BIZ, role: 'OWNER', permissionScopes: { crm: 'read' } },
    { userId: SUPER_ADMIN, businessId: BIZ, role: 'STAFF', permissionScopes: { crm: 'none' } },
    { userId: ADMIN_DEFAULT, businessId: BIZ, role: 'ADMIN', permissionScopes: null },
    { userId: STAFF_READ, businessId: BIZ, role: 'STAFF', permissionScopes: null },
    {
      userId: STAFF_WRITE_OWNED,
      businessId: BIZ,
      role: 'STAFF',
      permissionScopes: { crm: 'write', crm_view: 'all', crm_edit: 'owned', crm_delete: 'owned' },
    },
    {
      userId: STAFF_OWNED_VIEW_ANY_DELETE,
      businessId: BIZ,
      role: 'STAFF',
      permissionScopes: { crm: 'write', crm_view: 'owned', crm_delete: 'any' },
    },
    { userId: STAFF_OWNED, businessId: BIZ, role: 'STAFF', permissionScopes: { crm: 'read', crm_view: 'owned' } },
    { userId: STAFF_NONE, businessId: BIZ, role: 'STAFF', permissionScopes: { crm: 'none' } },
    { userId: STAFF_ARRAY_SCOPES, businessId: BIZ, role: 'STAFF', permissionScopes: ['crm'] },
    { userId: STAFF_OTHER_MOD_ONLY, businessId: BIZ, role: 'STAFF', permissionScopes: { revenue: 'read' } },
    { userId: STAFF_EMPTY_MAP, businessId: BIZ, role: 'STAFF', permissionScopes: {} },
    { userId: STAFF_OTHER, businessId: BIZ, role: 'STAFF', permissionScopes: null },
    { userId: MISSING_USER, businessId: BIZ, role: 'STAFF', permissionScopes: null },
  ];
  const contacts: Row[] = [
    {
      id: 'c_priv_other',
      businessId: BIZ,
      ownerId: STAFF_OTHER,
      visibility: 'PRIVATE',
      deletedAt: null,
      firstName: 'SecretAlpha',
      lastName: 'Private',
    },
    {
      id: 'c_team_other',
      businessId: BIZ,
      ownerId: STAFF_OTHER,
      visibility: 'TEAM',
      deletedAt: null,
      firstName: 'SecretAlpha',
      lastName: 'Team',
    },
    {
      id: 'c_priv_mine',
      businessId: BIZ,
      ownerId: STAFF_OWNED,
      visibility: 'PRIVATE',
      deletedAt: null,
      firstName: 'Mine',
      lastName: 'Private',
    },
    {
      id: 'c_priv_shared',
      businessId: BIZ,
      ownerId: STAFF_OTHER,
      visibility: 'PRIVATE',
      deletedAt: null,
      firstName: 'Shared',
      lastName: 'Private',
    },
    {
      id: 'c_owned_writer',
      businessId: BIZ,
      ownerId: STAFF_WRITE_OWNED,
      visibility: 'PRIVATE',
      deletedAt: null,
      firstName: 'Writer',
      lastName: 'Owned',
    },
    {
      id: 'c_deleted',
      businessId: BIZ,
      ownerId: OWNER,
      visibility: 'TEAM',
      deletedAt: new Date('2026-01-01T00:00:00Z'),
      firstName: 'Deleted',
      lastName: 'Row',
    },
    {
      id: 'c_other_biz',
      businessId: OTHER_BIZ,
      ownerId: STAFF_OTHER,
      visibility: 'TEAM',
      deletedAt: null,
      firstName: 'Foreign',
      lastName: 'Tenant',
    },
  ];
  const shares: Row[] = [
    { businessId: BIZ, contactId: 'c_priv_shared', userId: STAFF_OWNED },
    { businessId: BIZ, contactId: 'c_priv_shared', userId: STAFF_OWNED_VIEW_ANY_DELETE },
  ];

  const relations = {
    business: { members: (b: Row) => memberships.filter((m) => m.businessId === b.id) },
    contact: { shares: (c: Row) => shares.filter((s) => s.contactId === c.id) },
  };

  const db = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: Where }) => users.find((u) => matches(u, where, {})) ?? null),
    },
    business: {
      findFirst: vi.fn(async ({ where }: { where?: Where } = {}) => {
        // Simulate a business membership check passing for NON_MEMBER_RACE only to test membership-removal race.
        if ((where as any)?.members?.some?.userId === NON_MEMBER_RACE) return businesses[0];
        return businesses.find((b) => matches(b, where, relations.business)) ?? null;
      }),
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
      create: vi.fn(async ({ data }: { data: Row }) => ({ id: 'c_new', ...data })),
      update: vi.fn(async ({ where, data }: { where: Where; data: Row }) => ({ ...where, ...data })),
    },
    contactEvent: { findMany: vi.fn(async () => []) },
    contactNote: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: { data: Row }) => ({ id: 'n_new', ...data })),
    },
    contactTask: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: { data: Row }) => ({ id: 't_new', ...data })),
    },
  };

  const callerFor = (userId: string) => {
    const ctx: AppContext = {
      db: db as unknown as AppContext['db'],
      eventBus: { emit: vi.fn() },
      user: { id: userId, email: `${userId}@p283.test` },
    };
    return crmRouter.createCaller(ctx) as unknown as {
      listContacts: (input: { businessId: string; search?: string }) => Promise<Row[]>;
      contactDetail: (input: { businessId: string; contactId: string }) => Promise<{ contact: Row }>;
      createContact: (input: { businessId: string; firstName?: string }) => Promise<Row>;
      updateContact: (input: { businessId: string; contactId: string; firstName?: string }) => Promise<Row>;
      softDeleteContact: (input: { businessId: string; contactId: string }) => Promise<Row>;
      addNote: (input: { businessId: string; contactId: string; body: string }) => Promise<Row>;
      addTask: (input: { businessId: string; contactId: string; title: string }) => Promise<Row>;
    };
  };

  return { db, callerFor };
}

describe('tRPC crmRouter visibility, module-scope, and mutation authorization (P283)', () => {
  it('listContacts filters out PRIVATE contacts for STAFF_READ & non-owner ADMIN, and TEAM+PRIVATE for STAFF_OWNED — including when search is set', async () => {
    const { callerFor } = makeHarness();

    const ownerRows = await callerFor(OWNER).listContacts({ businessId: BIZ });
    expect(ownerRows.map((r) => r.id).sort()).toEqual([
      'c_owned_writer',
      'c_priv_mine',
      'c_priv_other',
      'c_priv_shared',
      'c_team_other',
    ]);

    const superRows = await callerFor(SUPER_ADMIN).listContacts({ businessId: BIZ });
    expect(superRows.map((r) => r.id).sort()).toEqual([
      'c_owned_writer',
      'c_priv_mine',
      'c_priv_other',
      'c_priv_shared',
      'c_team_other',
    ]);

    const adminRows = await callerFor(ADMIN_DEFAULT).listContacts({ businessId: BIZ });
    expect(adminRows.map((r) => r.id)).toEqual(['c_team_other']);

    const staffSearchRows = await callerFor(STAFF_READ).listContacts({
      businessId: BIZ,
      search: 'SecretAlpha',
    });
    expect(staffSearchRows.map((r) => r.id)).toEqual(['c_team_other']);

    const staffOwnedRows = await callerFor(STAFF_OWNED).listContacts({ businessId: BIZ });
    expect(staffOwnedRows.map((r) => r.id).sort()).toEqual(['c_priv_mine', 'c_priv_shared']);
  });

  it('refuses non-owner ADMIN on another member PRIVATE contactDetail with NOT_FOUND', async () => {
    const { db, callerFor } = makeHarness();
    await expect(
      callerFor(ADMIN_DEFAULT).contactDetail({ businessId: BIZ, contactId: 'c_priv_other' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Contact not found' });
    expect(db.contactEvent.findMany).not.toHaveBeenCalled();
  });

  it('refuses D-140 scoped OWNER, crm:none, array permissionScopes, empty map, and non-crm scope maps with FORBIDDEN before any contact read', async () => {
    const { db, callerFor } = makeHarness();
    for (const userId of [
      OWNER_SCOPED_NONE,
      STAFF_NONE,
      STAFF_ARRAY_SCOPES,
      STAFF_OTHER_MOD_ONLY,
      STAFF_EMPTY_MAP,
    ]) {
      await expect(
        callerFor(userId).contactDetail({ businessId: BIZ, contactId: 'c_team_other' }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'No CRM access' });
      await expect(callerFor(userId).listContacts({ businessId: BIZ })).rejects.toMatchObject({
        code: 'FORBIDDEN',
        message: 'No CRM access',
      });
    }
    expect(db.contact.findFirst).not.toHaveBeenCalled();
    expect(db.contact.findMany).not.toHaveBeenCalled();
  });

  it('refuses missing user (without querying membership), missing membership, and whitespace actorUserId before any contact read', async () => {
    const { db, callerFor } = makeHarness();

    await expect(
      callerFor(MISSING_USER).contactDetail({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'User not found' });
    expect(db.membership.findUnique).not.toHaveBeenCalled();

    await expect(
      callerFor(NON_MEMBER_RACE).contactDetail({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'Not a member of this business' });

    // Whitespace userId fails closed at assertBusinessAccess / resolveCrmContextForCaller
    await expect(
      callerFor('   ').contactDetail({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toThrow('Forbidden');

    expect(db.contact.findFirst).not.toHaveBeenCalled();
  });

  it('gates all five mutations on CRM write/delete scope, visibility, ownership, soft-delete, and tenant boundary', async () => {
    const { db, callerFor } = makeHarness();

    // Read-only STAFF cannot create, update, softDelete, addNote, or addTask
    await expect(callerFor(STAFF_READ).createContact({ businessId: BIZ, firstName: 'X' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      callerFor(STAFF_READ).updateContact({ businessId: BIZ, contactId: 'c_priv_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(STAFF_READ).softDeleteContact({ businessId: BIZ, contactId: 'c_priv_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(STAFF_READ).addNote({ businessId: BIZ, contactId: 'c_priv_other', body: 'hi' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(STAFF_READ).addTask({ businessId: BIZ, contactId: 'c_priv_other', title: 'todo' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // D-140: OWNER with explicit `{ crm: 'read' }` cannot create or softDelete
    await expect(
      callerFor(OWNER_SCOPED_READ).createContact({ businessId: BIZ, firstName: 'X' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(OWNER_SCOPED_READ).softDeleteContact({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Writer with crm_edit:'owned' & crm_delete:'owned':
    // - hidden PRIVATE contact -> NOT_FOUND
    await expect(
      callerFor(STAFF_WRITE_OWNED).updateContact({ businessId: BIZ, contactId: 'c_priv_other' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Contact not found' });
    // - soft-deleted contact -> NOT_FOUND
    await expect(
      callerFor(STAFF_WRITE_OWNED).updateContact({ businessId: BIZ, contactId: 'c_deleted' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Contact not found' });
    // - cross-tenant contact -> NOT_FOUND before creating note/task
    await expect(
      callerFor(STAFF_WRITE_OWNED).addNote({ businessId: BIZ, contactId: 'c_other_biz', body: 'cross' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Contact not found' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).addTask({ businessId: BIZ, contactId: 'c_other_biz', title: 'cross' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Contact not found' });
    // - visible TEAM contact owned by someone else -> FORBIDDEN (owned edit/delete/note/task scope)
    await expect(
      callerFor(STAFF_WRITE_OWNED).updateContact({ businessId: BIZ, contactId: 'c_team_other', firstName: 'Hack' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).softDeleteContact({ businessId: BIZ, contactId: 'c_team_other' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).addNote({ businessId: BIZ, contactId: 'c_team_other', body: 'hack' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).addTask({ businessId: BIZ, contactId: 'c_team_other', title: 'hack' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // 'my book' member (`crm_view: 'owned'`, `crm_delete: 'any'`) cannot soft-delete a shared contact owned by another member
    await expect(
      callerFor(STAFF_OWNED_VIEW_ANY_DELETE).softDeleteContact({ businessId: BIZ, contactId: 'c_priv_shared' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Contact not found' });

    expect(db.contact.create).not.toHaveBeenCalled();
    expect(db.contact.update).not.toHaveBeenCalled();
    expect(db.contactNote.create).not.toHaveBeenCalled();
    expect(db.contactTask.create).not.toHaveBeenCalled();

    // Positive controls: writer can create (sets ownerId) and update/delete/annotate their own contact
    const created = await callerFor(STAFF_WRITE_OWNED).createContact({ businessId: BIZ, firstName: 'New' });
    expect(created).toMatchObject({ businessId: BIZ, ownerId: STAFF_WRITE_OWNED, firstName: 'New' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).updateContact({ businessId: BIZ, contactId: 'c_owned_writer', firstName: 'Ok' }),
    ).resolves.toMatchObject({ id: 'c_owned_writer', firstName: 'Ok' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).addNote({ businessId: BIZ, contactId: 'c_owned_writer', body: 'ok' }),
    ).resolves.toMatchObject({ contactId: 'c_owned_writer', body: 'ok' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).addTask({ businessId: BIZ, contactId: 'c_owned_writer', title: 'ok' }),
    ).resolves.toMatchObject({ contactId: 'c_owned_writer', title: 'ok' });
    await expect(
      callerFor(STAFF_WRITE_OWNED).softDeleteContact({ businessId: BIZ, contactId: 'c_owned_writer' }),
    ).resolves.toMatchObject({ id: 'c_owned_writer' });
  });
});
