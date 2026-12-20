import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { LeadFormsService } from './lead-forms.service';

interface ContactRow {
  id: string;
  businessId: string;
  email: string | null;
  emailNormalized: string | null;
  phone: string | null;
  phoneNormalized: string | null;
  firstName: string | null;
  lastName: string | null;
  ageGroup: string | null;
  deletedAt: Date | null;
}

function makeHarness(initialContacts: ContactRow[], country: string | null = 'Trinidad and Tobago') {
  const contacts: ContactRow[] = initialContacts.map((c) => ({ ...c }));
  const submissions: Array<Record<string, unknown>> = [];
  const executedSql: string[] = [];
  let failCreateOnceWithP2002 = false;
  let racedContactOnP2002: ContactRow | null = null;
  let nextId = 1;

  const matchesWhere = (row: ContactRow, where: Record<string, unknown> | undefined): boolean => {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((clause) => matchesWhere(row, clause as Record<string, unknown>))) return false;
        continue;
      }
      if (k === 'AND' && Array.isArray(v)) {
        if (!v.every((clause) => matchesWhere(row, clause as Record<string, unknown>))) return false;
        continue;
      }
      if (k === 'id' && v && typeof v === 'object' && 'not' in (v as Record<string, unknown>)) {
        if (row.id === (v as { not: string }).not) return false;
        continue;
      }
      if (k === 'phoneNormalized' && v && typeof v === 'object') {
        const cond = v as { endsWith?: string; not?: string };
        if (cond.endsWith && (!row.phoneNormalized || !row.phoneNormalized.endsWith(cond.endsWith))) return false;
        if (cond.not !== undefined && row.phoneNormalized === cond.not) return false;
        continue;
      }
      const field = (row as unknown as Record<string, unknown>)[k];
      if (field !== v) return false;
    }
    return true;
  };

  const txContact = {
    findFirst: vi.fn(async (args?: { where?: Record<string, unknown> }) => {
      return contacts.find((c) => matchesWhere(c, args?.where)) ?? null;
    }),
    findMany: vi.fn(async (args?: { where?: Record<string, unknown> }) => {
      return contacts.filter((c) => matchesWhere(c, args?.where));
    }),
    update: vi.fn(async (args: { where: { id: string }; data: Partial<ContactRow> }) => {
      const target = contacts.find((c) => c.id === args.where.id);
      if (!target) throw new Error('contact not found');
      Object.assign(target, args.data);
      return target;
    }),
    create: vi.fn(async (args: { data: Omit<ContactRow, 'id' | 'deletedAt'> & { source?: string; sourceDetail?: string; status?: string } }) => {
      if (failCreateOnceWithP2002) {
        failCreateOnceWithP2002 = false;
        if (racedContactOnP2002) contacts.push(racedContactOnP2002);
        const err = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        throw err;
      }
      const row: ContactRow = {
        id: `c_new_${nextId++}`,
        businessId: args.data.businessId,
        email: args.data.email ?? null,
        emailNormalized: args.data.emailNormalized ?? null,
        phone: args.data.phone ?? null,
        phoneNormalized: args.data.phoneNormalized ?? null,
        firstName: args.data.firstName ?? null,
        lastName: args.data.lastName ?? null,
        ageGroup: args.data.ageGroup ?? null,
        deletedAt: null,
      };
      contacts.push(row);
      return row;
    }),
  };

  const txLeadFormSubmission = {
    create: vi.fn(async (args: { data: Record<string, unknown> }) => {
      const row = { id: `sub_${submissions.length + 1}`, ...args.data };
      submissions.push(row);
      return row;
    }),
  };

  const tx = {
    contact: txContact,
    leadFormSubmission: txLeadFormSubmission,
    $executeRawUnsafe: vi.fn(async (sql: string) => {
      executedSql.push(sql);
      return 0;
    }),
  };

  const prisma = {
    client: {
      leadForm: {
        findFirst: vi.fn(async () => ({
          id: 'form_1',
          businessId: 'biz_1',
          name: 'Website Inquiry',
          isActive: true,
          deletedAt: null,
          fields: [],
          settings: { thankYouMessage: 'Thanks!' },
        })),
      },
      business: {
        findUnique: vi.fn(async () => ({ country })),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
  } as unknown as PrismaService;

  const events = {
    emit: vi.fn(),
  } as unknown as EventEmitter2;

  const service = new LeadFormsService(prisma, events);

  return {
    service,
    contacts,
    submissions,
    executedSql,
    txContact,
    events,
    injectP2002Race(winner: ContactRow) {
      failCreateOnceWithP2002 = true;
      racedContactOnP2002 = winner;
    },
  };
}

describe('LeadFormsService — FU-LEAD-FORM-DUPLICATE-RULE', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reuses an existing contact on a phone-only submission (no email) matching under the business country', async () => {
    const h = makeHarness([
      {
        id: 'c_existing_phone',
        businessId: 'biz_1',
        email: 'aria@example.com',
        emailNormalized: 'aria@example.com',
        phone: '+18685550102',
        phoneNormalized: '+18685550102',
        firstName: 'Aria',
        lastName: 'Persad',
        ageGroup: null,
        deletedAt: null,
      },
    ]);

    await h.service.submitForm('form_1', {
      firstName: 'Aria',
      phone: '868-555-0102',
    });

    expect(h.txContact.create).not.toHaveBeenCalled();
    expect(h.contacts).toHaveLength(1);
    expect(h.submissions[0]?.contactId).toBe('c_existing_phone');
  });

  it('reuses an existing contact when a submission uses a second email with the same phone number', async () => {
    const h = makeHarness([
      {
        id: 'c_existing_1',
        businessId: 'biz_1',
        email: 'primary@example.com',
        emailNormalized: 'primary@example.com',
        phone: '+18685550199',
        phoneNormalized: '+18685550199',
        firstName: 'Devon',
        lastName: 'Singh',
        ageGroup: null,
        deletedAt: null,
      },
    ]);

    await h.service.submitForm('form_1', {
      firstName: 'Devon',
      email: 'devon.alt@example.com',
      phone: '(868) 555-0199',
    });

    expect(h.txContact.create).not.toHaveBeenCalled();
    expect(h.contacts).toHaveLength(1);
    expect(h.submissions[0]?.contactId).toBe('c_existing_1');
  });

  it('creates a new contact with E.164 phone and phoneNormalized on a brand-new phone-only submission', async () => {
    const h = makeHarness([]);

    await h.service.submitForm('form_1', {
      firstName: 'Kerry',
      phone: '868-555-0244',
    });

    expect(h.txContact.create).toHaveBeenCalledTimes(1);
    expect(h.contacts).toHaveLength(1);
    expect(h.contacts[0]).toMatchObject({
      email: null,
      emailNormalized: null,
      phone: '+18685550244',
      phoneNormalized: '+18685550244',
    });
    expect(h.submissions[0]?.contactId).toBe(h.contacts[0]?.id);
  });

  it('does not collide across country calling codes (D-211 negative control)', async () => {
    const h = makeHarness([
      {
        id: 'c_tt',
        businessId: 'biz_1',
        email: null,
        emailNormalized: null,
        phone: '+18685550102',
        phoneNormalized: '+18685550102',
        firstName: 'Local',
        lastName: 'Customer',
        ageGroup: null,
        deletedAt: null,
      },
    ]);

    await h.service.submitForm('form_1', {
      firstName: 'Overseas',
      phone: '+44 868 555 0102',
    });

    expect(h.txContact.create).toHaveBeenCalledTimes(1);
    expect(h.contacts).toHaveLength(2);
    expect(h.submissions[0]?.contactId).toBe('c_new_1');
  });

  it('uses SAVEPOINT and ROLLBACK TO SAVEPOINT on P2002 race so phone-key recovery never hits Postgres 25P02', async () => {
    const h = makeHarness([]);
    h.injectP2002Race({
      id: 'c_raced_winner',
      businessId: 'biz_1',
      email: null,
      emailNormalized: null,
      phone: '+18685550333',
      phoneNormalized: '+18685550333',
      firstName: 'Winner',
      lastName: null,
      ageGroup: null,
      deletedAt: null,
    });

    await h.service.submitForm('form_1', {
      firstName: 'Racer',
      email: 'racer@example.com',
      phone: '868-555-0333',
    });

    expect(h.executedSql).toEqual([
      'SAVEPOINT sp_lead_form_contact',
      'ROLLBACK TO SAVEPOINT sp_lead_form_contact',
      'RELEASE SAVEPOINT sp_lead_form_contact',
    ]);
    expect(h.submissions[0]?.contactId).toBe('c_raced_winner');
  });

  it('matches by normalized email and backfills missing ageGroup without creating a duplicate', async () => {
    const h = makeHarness([
      {
        id: 'c_email_1',
        businessId: 'biz_1',
        email: 'Nadia@Example.com',
        emailNormalized: 'nadia@example.com',
        phone: null,
        phoneNormalized: null,
        firstName: 'Nadia',
        lastName: null,
        ageGroup: null,
        deletedAt: null,
      },
    ]);

    await h.service.submitForm('form_1', {
      email: '  NADIA@example.com ',
      ageGroup: '25_34',
    });

    expect(h.txContact.create).not.toHaveBeenCalled();
    expect(h.contacts[0]?.ageGroup).toBe('25_34');
    expect(h.submissions[0]?.contactId).toBe('c_email_1');
  });

  it('records submission with contactId=null when neither email nor phone is supplied', async () => {
    const h = makeHarness([]);

    await h.service.submitForm('form_1', { firstName: 'Anonymous' });

    expect(h.txContact.create).not.toHaveBeenCalled();
    expect(h.submissions[0]?.contactId).toBeNull();
  });
});
