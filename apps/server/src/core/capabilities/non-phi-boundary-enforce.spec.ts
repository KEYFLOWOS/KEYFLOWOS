/**
 * E1 CAP-NON-PHI-GUARD — NonPhiBoundaryService.enforce over a stateful Prisma stub
 * (pattern of workspace-capability-store.spec.ts): AC3 one recorded refusal and one event,
 * AC4 / T4 nothing clinical in the 422 body, the row, the event or the log, AC5 STANDARD
 * writes nothing, AC16 status for businesses activated before this build, AC17 daily cap,
 * and the owner's events list (T9).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BadRequestException, InternalServerErrorException, Logger, UnprocessableEntityException } from '@nestjs/common';
import { NON_PHI_SURFACES, SANITISED_KEY_TOKEN } from '@keyflow/shared';
import {
  NON_PHI_DAILY_REFUSAL_CAP,
  NON_PHI_REFUSED_EVENT,
  NonPhiBoundaryService,
  decodeNonPhiEventsCursor,
  encodeNonPhiEventsCursor,
} from './non-phi-boundary.service';

interface EventRow {
  id: string;
  businessId: string;
  kind: string;
  surface: string | null;
  entityType: string | null;
  entityId: string | null;
  actorKind: string;
  actorUserId: string | null;
  violationKinds: string[];
  violationPaths: string[];
  modeFrom: string | null;
  modeTo: string | null;
  resolvedFrom: string | null;
  counts: unknown;
  requestId: string | null;
  createdAt: Date;
}

type Where = {
  businessId?: string;
  kind?: string;
  surface?: string;
  createdAt?: { gte?: Date };
  violationPaths?: { isEmpty?: boolean };
  OR?: Array<{ createdAt: Date | { lt: Date }; id?: { lt: string } }>;
};

function matches(r: EventRow, where: Where): boolean {
  if (where.businessId !== undefined && r.businessId !== where.businessId) return false;
  if (where.kind !== undefined && r.kind !== where.kind) return false;
  if (where.surface !== undefined && r.surface !== where.surface) return false;
  if (where.createdAt?.gte && r.createdAt < where.createdAt.gte) return false;
  if (where.violationPaths?.isEmpty !== undefined && (r.violationPaths.length === 0) !== where.violationPaths.isEmpty) {
    return false;
  }
  // The events list's keyset clause: (createdAt, id) strictly before the cursor row.
  if (
    where.OR &&
    !where.OR.some((c) =>
      c.createdAt instanceof Date
        ? r.createdAt.getTime() === c.createdAt.getTime() && c.id !== undefined && r.id < c.id.lt
        : r.createdAt < c.createdAt.lt,
    )
  ) {
    return false;
  }
  return true;
}

function makePrisma(complianceData: Record<string, unknown> | null, archetype: string | null = null) {
  const rows: EventRow[] = [];
  let seq = 0;
  const users = [{ id: 'u_staff', name: 'Front Desk', firstName: null, lastName: null }];
  const client = {
    business: {
      findUnique: async () => ({ archetype, complianceData }),
    },
    user: {
      findMany: async (args: { where: { id: { in: string[] } } }) => users.filter((u) => args.where.id.in.includes(u.id)),
    },
    complianceBoundaryEvent: {
      count: async (args: { where: Where }) => rows.filter((r) => matches(r, args.where)).length,
      create: async (args: { data: Partial<EventRow> }) => {
        seq += 1;
        const row: EventRow = {
          id: `cbe_${String(seq).padStart(6, '0')}`,
          businessId: '',
          kind: '',
          surface: null,
          entityType: null,
          entityId: null,
          actorKind: '',
          actorUserId: null,
          violationKinds: [],
          violationPaths: [],
          modeFrom: null,
          modeTo: null,
          resolvedFrom: null,
          counts: null,
          requestId: null,
          createdAt: new Date(),
          ...args.data,
        };
        rows.push(row);
        return { id: row.id };
      },
      findFirst: async (args: { where: Where }) => rows.find((r) => matches(r, args.where)) ?? null,
      update: async (args: { where: { id: string }; data: Partial<EventRow> }) => {
        const row = rows.find((r) => r.id === args.where.id);
        if (!row) throw new Error('not found');
        Object.assign(row, args.data);
        return { id: row.id };
      },
      findMany: async (args: { where: Where; take: number; cursor?: unknown; skip?: number }) => {
        // FU-L-006: the list pages by keyset in `where`, never by Prisma cursor+skip.
        expect(args.cursor).toBeUndefined();
        expect(args.skip).toBeUndefined();
        const list = rows
          .filter((r) => matches(r, args.where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
        return list.slice(0, args.take);
      },
    },
  };
  return { prisma: { client }, rows };
}

const NON_PHI = { complianceMode: 'NON_PHI_PRACTICE', archetypePackId: 'audiology_practice_non_phi' };

async function refusalOf(p: Promise<unknown>): Promise<UnprocessableEntityException> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(UnprocessableEntityException);
  return err as UnprocessableEntityException;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('E1 enforce() — AC3 refusal recorded once, AC5 STANDARD untouched', () => {
  it('refuses with 422 NON_PHI_BOUNDARY_VIOLATION, writes one REFUSED row and emits once', async () => {
    const { prisma, rows } = makePrisma(NON_PHI);
    const emit = vi.fn();
    const svc = new NonPhiBoundaryService(prisma as never, { emit } as never);

    const err = await refusalOf(
      svc.enforce({
        businessId: 'biz_1',
        surface: 'crm.note.update',
        payload: { body: 'Follow-up: dx: E11.9' },
        actor: { kind: 'member', userId: 'u_staff' },
        entity: { type: 'note', id: 'note_1' },
      }),
    );
    const body = err.getResponse() as Record<string, unknown>;
    expect(body.code).toBe('NON_PHI_BOUNDARY_VIOLATION');
    expect(body.kinds).toEqual(['ICD10_DIAGNOSIS_CODE']);
    expect(body.paths).toEqual(['body']);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      businessId: 'biz_1',
      kind: 'REFUSED',
      surface: 'crm.note.update',
      actorKind: 'member',
      actorUserId: 'u_staff',
      entityType: 'note',
      entityId: 'note_1',
      violationKinds: ['ICD10_DIAGNOSIS_CODE'],
      violationPaths: ['body'],
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(NON_PHI_REFUSED_EVENT, {
      businessId: 'biz_1',
      eventId: rows[0].id,
      surface: 'crm.note.update',
      kinds: ['ICD10_DIAGNOSIS_CODE'],
      actorKind: 'member',
    });
  });

  it('STANDARD: the same payload passes, no row, no event', async () => {
    const { prisma, rows } = makePrisma({ complianceMode: 'STANDARD', archetypePackId: 'hvac_field_service' });
    const emit = vi.fn();
    const svc = new NonPhiBoundaryService(prisma as never, { emit } as never);
    await expect(
      svc.enforce({ businessId: 'biz_1', surface: 'crm.note.update', payload: { body: 'dx: E11.9' } }),
    ).resolves.toBe('STANDARD');
    expect(rows).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
  });

  it('allow-fixture in NON_PHI_PRACTICE passes with no row', async () => {
    const { prisma, rows } = makePrisma(NON_PHI);
    const svc = new NonPhiBoundaryService(prisma as never, { emit: vi.fn() } as never);
    await expect(
      svc.enforce({
        businessId: 'biz_1',
        surface: 'bookings.create',
        payload: { notes: 'Rx: hearing aid order #1234; battery size 312; audiogram on file at ENT' },
      }),
    ).resolves.toBe('NON_PHI_PRACTICE');
    expect(rows).toHaveLength(0);
  });

  it('fails closed when the business cannot be read, and refuses an unregistered surface id', async () => {
    const svc = new NonPhiBoundaryService(
      { client: { business: { findUnique: async () => null } } } as never,
      { emit: vi.fn() } as never,
    );
    await refusalOf(svc.enforce({ businessId: 'biz_x', surface: 'crm.note.add', payload: { body: 'MRN: 00012345' } }));
    await expect(
      svc.enforce({ businessId: 'biz_x', surface: 'not.registered', payload: { body: 'hello' } }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('still refuses when the refusal cannot be recorded (no table / DB error)', async () => {
    const emit = vi.fn();
    const svc = new NonPhiBoundaryService(
      { client: { business: { findUnique: async () => ({ archetype: null, complianceData: NON_PHI }) } } } as never,
      { emit } as never,
    );
    await refusalOf(svc.enforce({ businessId: 'biz_1', surface: 'crm.note.add', payload: { body: 'MRN: 00012345' } }));
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0][1]).toMatchObject({ eventId: null });
  });

  it('public surfaces record actor public and answer with a customer-safe message', async () => {
    const { prisma, rows } = makePrisma(NON_PHI);
    const svc = new NonPhiBoundaryService(prisma as never, { emit: vi.fn() } as never);
    const err = await refusalOf(
      svc.enforce({ businessId: 'biz_1', surface: 'bookings.public.create', payload: { notes: 'Left 55 dB HL' } }),
    );
    const body = err.getResponse() as { message: string };
    expect(body.message).toMatch(/Please remove medical details/);
    expect(rows[0]).toMatchObject({ actorKind: 'public', actorUserId: null });
  });
});

describe('E1 AC4 / T4 — nothing clinical leaves the guard', () => {
  const FIXTURES: Array<{ name: string; surface: string; payload: unknown; secrets: string[] }> = [
    { name: 'clinical text in a value', surface: 'crm.note.add', payload: { body: 'Metformin 500mg PO' }, secrets: ['Metformin', '500mg'] },
    { name: 'clinical text in a key', surface: 'crm.contact.update', payload: { custom: { 'MRN: 00012345': 'x' } }, secrets: ['MRN:', '00012345'] },
    {
      name: 'clinical field name nested in custom field values',
      surface: 'crm.contact.create',
      payload: { customFieldValues: { intake: { 'Diagnosis (ICD-10: H90.3)': 'yes' } } },
      secrets: ['H90.3', 'Diagnosis (', 'intake'],
    },
    {
      name: 'clinical text as a lead-form data key',
      surface: 'leadForms.submit',
      payload: { data: { email: 'a@b.co', 'dx: E11.9 since 2019': 'true' } },
      secrets: ['E11.9', 'since 2019', 'a@b.co'],
    },
  ];

  for (const f of FIXTURES) {
    it(`${f.name}: response, row, event and log carry no clinical substring or caller key`, async () => {
      const { prisma, rows } = makePrisma(NON_PHI);
      const emit = vi.fn();
      const logged: string[] = [];
      vi.spyOn(Logger.prototype, 'warn').mockImplementation((msg: unknown) => {
        logged.push(String(msg));
      });
      vi.spyOn(Logger.prototype, 'error').mockImplementation((msg: unknown) => {
        logged.push(String(msg));
      });
      const svc = new NonPhiBoundaryService(prisma as never, { emit } as never);

      const err = await refusalOf(svc.enforce({ businessId: 'biz_1', surface: f.surface, payload: f.payload }));
      const surfaceFields = new Set(NON_PHI_SURFACES.find((s) => s.id === f.surface)?.fields ?? []);
      const captured = [
        JSON.stringify(err.getResponse()),
        err.message,
        JSON.stringify(rows),
        JSON.stringify(emit.mock.calls),
        logged.join('\n'),
      ].join('\n');
      for (const secret of f.secrets) {
        expect(captured).not.toContain(secret);
      }
      expect(rows).toHaveLength(1);
      for (const path of rows[0].violationPaths) {
        for (const seg of path.split('.')) {
          const name = seg.replace(/\[\d+\]/g, '');
          const ok = name === SANITISED_KEY_TOKEN || name === '$' || name === '' || surfaceFields.has(name);
          expect(ok, `path segment "${seg}" of "${path}" is not a registry field, index or [key]`).toBe(true);
        }
      }
    });
  }
});

describe('E1 AC17 — daily cap on REFUSED rows', () => {
  it(`${NON_PHI_DAILY_REFUSAL_CAP + 5} refusals give ${NON_PHI_DAILY_REFUSAL_CAP} rows plus one aggregate with overCap 5`, async () => {
    const { prisma, rows } = makePrisma(NON_PHI);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const svc = new NonPhiBoundaryService(prisma as never, { emit: vi.fn() } as never);
    for (let i = 0; i < NON_PHI_DAILY_REFUSAL_CAP + 5; i++) {
      await refusalOf(
        svc.enforce({ businessId: 'biz_cap', surface: 'leadForms.submit', payload: { data: { note: 'MRN: 00012345' } } }),
      );
    }
    const perRefusal = rows.filter((r) => r.violationPaths.length > 0);
    const aggregates = rows.filter((r) => r.violationPaths.length === 0);
    expect(perRefusal).toHaveLength(NON_PHI_DAILY_REFUSAL_CAP);
    expect(aggregates).toHaveLength(1);
    expect(aggregates[0]).toMatchObject({ kind: 'REFUSED', surface: 'leadForms.submit', counts: { overCap: 5 } });
  });
});

describe('E1 AC16 — status for businesses activated before this build', () => {
  it('activatedAt only: since = activatedAt, changedBy = null', async () => {
    const { prisma } = makePrisma({ ...NON_PHI, activatedAt: '2026-12-01T10:00:00.000Z' });
    const svc = new NonPhiBoundaryService(prisma as never);
    await expect(svc.getStatus('biz_1')).resolves.toEqual({
      mode: 'NON_PHI_PRACTICE',
      resolvedFrom: 'explicit',
      since: '2026-12-01T10:00:00.000Z',
      changedBy: null,
    });
  });

  it('no compliance data at all: STANDARD, since and changedBy null, no error', async () => {
    const { prisma } = makePrisma(null);
    const svc = new NonPhiBoundaryService(prisma as never);
    await expect(svc.getStatus('biz_1')).resolves.toEqual({
      mode: 'STANDARD',
      resolvedFrom: 'default',
      since: null,
      changedBy: null,
    });
  });

  it('a pack switches it on with resolvedFrom pack; modeChangedAt/By are reported when present', async () => {
    const { prisma } = makePrisma({
      archetypePackId: 'clinic_operations_non_phi',
      modeChangedAt: '2026-12-17T09:00:00.000Z',
      modeChangedBy: 'u_owner',
    });
    const svc = new NonPhiBoundaryService(prisma as never);
    await expect(svc.getStatus('biz_1')).resolves.toEqual({
      mode: 'NON_PHI_PRACTICE',
      resolvedFrom: 'pack',
      since: '2026-12-17T09:00:00.000Z',
      changedBy: 'u_owner',
    });
  });
});

describe('E1 events list (owner table data)', () => {
  it('pages newest first with the actor name and plain labels, and holds no clinical text', async () => {
    const { prisma } = makePrisma(NON_PHI);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const svc = new NonPhiBoundaryService(prisma as never, { emit: vi.fn() } as never);
    for (let i = 0; i < 3; i++) {
      await refusalOf(
        svc.enforce({
          businessId: 'biz_1',
          surface: 'crm.note.add',
          payload: { body: `MRN: 0001234${i}` },
          actor: { kind: 'member', userId: 'u_staff' },
        }),
      );
    }
    const first = await svc.listEvents('biz_1', { limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(first.items[0]).toMatchObject({
      kind: 'REFUSED',
      surface: 'crm.note.add',
      surfaceLabel: 'Contact note',
      actorName: 'Front Desk',
      kindLabels: ['a medical record number'],
    });
    const second = await svc.listEvents('biz_1', { limit: 2, cursor: first.nextCursor ?? undefined });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(JSON.stringify([first, second])).not.toContain('0001234');
  });

  it('keyset paging: a deleted boundary row does not end the list early, and a bad cursor is a 400', async () => {
    const { prisma, rows } = makePrisma(NON_PHI);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const svc = new NonPhiBoundaryService(prisma as never, { emit: vi.fn() } as never);
    for (let i = 0; i < 3; i++) {
      await refusalOf(
        svc.enforce({
          businessId: 'biz_1',
          surface: 'crm.note.add',
          payload: { body: `MRN: 0001234${i}` },
          actor: { kind: 'member', userId: 'u_staff' },
        }),
      );
    }
    rows.forEach((r) => (r.createdAt = new Date('2026-12-22T10:00:00.000Z'))); // ties broken by id
    const first = await svc.listEvents('biz_1', { limit: 1 });
    expect(first.items.map((i) => i.id)).toEqual(['cbe_000003']);
    rows.splice(
      rows.findIndex((r) => r.id === 'cbe_000003'),
      1,
    ); // the boundary row goes away between pages
    const second = await svc.listEvents('biz_1', { limit: 5, cursor: first.nextCursor ?? undefined });
    expect(second.items.map((i) => i.id)).toEqual(['cbe_000002', 'cbe_000001']);
    expect(decodeNonPhiEventsCursor(encodeNonPhiEventsCursor({ createdAt: new Date(5), id: 'x_1' }))).toEqual({
      createdAt: new Date(5),
      id: 'x_1',
    });
    await expect(svc.listEvents('biz_1', { cursor: 'cbe_000001' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
