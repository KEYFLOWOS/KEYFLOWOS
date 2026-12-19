/**
 * E1 CAP-NON-PHI-GUARD — T3 per-surface specs for the CRM surfaces (AC2, AC3, AC5, AC6):
 *   crm.note.update (closes the edit bypass: refuses what crm.note.add refuses),
 *   crm.task.add / crm.task.update, crm.contact.create (notesInternal now scanned),
 *   crm.customField.definition.
 * Each refuse fixture answers 422, reaches no write of the surface's own table, and leaves
 * exactly one REFUSED ComplianceBoundaryEvent; each allow fixture / STANDARD workspace saves
 * with no event. Stateful Prisma stub as in workspace-capability-store.spec.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { CrmTimelineService } from './crm-timeline.service';
import { CrmService } from './crm.service';
import { CustomFieldDefinitionService } from './custom-field-definition.service';

type Mode = 'STANDARD' | 'NON_PHI_PRACTICE';

/** The boundary-event table and the business row the guard reads, shared by every stub below. */
function boundaryStub(mode: Mode) {
  const events: Array<Record<string, unknown>> = [];
  return {
    events,
    business: {
      findUnique: vi.fn(async () => ({
        archetype: mode === 'NON_PHI_PRACTICE' ? 'clinic_operations_non_phi' : 'hvac_field_service',
        complianceData: {
          complianceMode: mode,
          archetypePackId: mode === 'NON_PHI_PRACTICE' ? 'clinic_operations_non_phi' : 'hvac_field_service',
        },
      })),
    },
    complianceBoundaryEvent: {
      count: vi.fn(async () => events.length),
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        const row = { id: `cbe_${events.length + 1}`, ...args.data };
        events.push(row);
        return { id: row.id };
      }),
      findFirst: vi.fn(async () => null),
      update: vi.fn(),
    },
  };
}

async function expect422(p: Promise<unknown>): Promise<void> {
  await expect(p).rejects.toBeInstanceOf(UnprocessableEntityException);
}

function timelineOn(mode: Mode) {
  const b = boundaryStub(mode);
  const tx = {
    contactNote: {
      findFirst: vi.fn(async () => ({ id: 'note_1', contactId: 'ct_1', businessId: 'biz_1', body: 'old', source: 'manual' })),
      update: vi.fn(async (args: { data: { body?: string } }) => ({ id: 'note_1', body: args.data.body, source: 'manual' })),
    },
    contactTask: {
      findFirst: vi.fn(async () => ({ id: 'task_1', contactId: 'ct_1', businessId: 'biz_1', title: 'old' })),
      update: vi.fn(async () => ({ id: 'task_1', title: 'new' })),
    },
    contactEvent: { create: vi.fn(async () => ({ id: 'ce_1' })) },
  };
  const $transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  const prisma = {
    client: {
      business: b.business,
      complianceBoundaryEvent: b.complianceBoundaryEvent,
      contact: { findFirst: vi.fn(async () => ({ id: 'ct_1', businessId: 'biz_1' })) },
      $transaction,
    },
  };
  const emit = vi.fn();
  const audit = { write: vi.fn(async () => undefined) };
  const timeline = { recordEvent: vi.fn(async () => undefined) };
  const service = new CrmTimelineService(
    prisma as never,
    { emit } as never,
    timeline as never,
    {} as never,
    {} as never,
    audit as never,
  );
  return { service, b, $transaction, tx, emit };
}

describe('E1 crm.note.update — the edit bypass is closed (AC6)', () => {
  const CLINICAL = 'SOAP Note: ICD-10: E11.9 Rx: Metformin 500mg BID';

  it('updateNote refuses the body addNote refuses, before any transaction, with one recorded event', async () => {
    const { service, b, $transaction, emit } = timelineOn('NON_PHI_PRACTICE');

    await expect422(service.addNote({ businessId: 'biz_1', contactId: 'ct_1', body: CLINICAL }));
    await expect422(
      service.updateNote(
        { businessId: 'biz_1', noteId: 'note_1', body: CLINICAL },
        { actor: { type: 'USER', id: 'u_staff' } },
      ),
    );

    expect($transaction).not.toHaveBeenCalled();
    expect(b.events).toHaveLength(2);
    expect(b.events.map((e) => e.surface)).toEqual(['crm.note.add', 'crm.note.update']);
    expect(b.events[1]).toMatchObject({ kind: 'REFUSED', actorKind: 'member', actorUserId: 'u_staff', entityId: 'note_1' });
    expect(emit.mock.calls.filter((c: unknown[]) => c[0] === 'compliance.non_phi.refused')).toHaveLength(2);
  });

  it('an operational edit saves in NON_PHI_PRACTICE, and the clinical edit saves in STANDARD, with no event', async () => {
    const nonPhi = timelineOn('NON_PHI_PRACTICE');
    await nonPhi.service.updateNote({ businessId: 'biz_1', noteId: 'note_1', body: 'Prefers mornings; battery size 312' });
    expect(nonPhi.tx.contactNote.update).toHaveBeenCalledTimes(1);
    expect(nonPhi.b.events).toHaveLength(0);

    const standard = timelineOn('STANDARD');
    await standard.service.updateNote({ businessId: 'biz_1', noteId: 'note_1', body: CLINICAL });
    expect(standard.tx.contactNote.update).toHaveBeenCalledTimes(1);
    expect(standard.b.events).toHaveLength(0);
  });
});

describe('E1 crm.task.add / crm.task.update — task titles are guarded', () => {
  it('refuses a clinical task title on add and on update before any transaction', async () => {
    const { service, b, $transaction } = timelineOn('NON_PHI_PRACTICE');
    await expect422(service.addTask({ businessId: 'biz_1', contactId: 'ct_1', title: 'Refill Metformin 500mg twice a day' }));
    await expect422(service.updateTask({ businessId: 'biz_1', taskId: 'task_1', title: 'Chase MRN: 00012345' }));
    expect($transaction).not.toHaveBeenCalled();
    expect(b.events.map((e) => e.surface)).toEqual(['crm.task.add', 'crm.task.update']);
  });

  it('a date-only task update is never refused by the boundary', async () => {
    const { service, b } = timelineOn('NON_PHI_PRACTICE');
    const outcome = await service.updateTask({ businessId: 'biz_1', taskId: 'task_1', dueDate: '2027-01-10' }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(outcome).not.toBeInstanceOf(UnprocessableEntityException);
    expect(b.events).toHaveLength(0);
  });
});

describe('E1 crm.contact.create — internal notes and text attributes are scanned', () => {
  function crmOn(mode: Mode) {
    const b = boundaryStub(mode);
    const $transaction = vi.fn(async () => {
      throw new Error('REACHED_WRITE');
    });
    const prisma = {
      client: { business: b.business, complianceBoundaryEvent: b.complianceBoundaryEvent, $transaction },
    };
    const service = new CrmService(
      prisma as never,
      { emit: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { service, b, $transaction };
  }

  it('refuses clinical notesInternal with 422 and reaches no contact write', async () => {
    const { service, b, $transaction } = crmOn('NON_PHI_PRACTICE');
    await expect422(
      service.createContact({ businessId: 'biz_1', firstName: 'Ada', notesInternal: 'dx: E11.9, follow up' }),
    );
    expect($transaction).not.toHaveBeenCalled();
    expect(b.events).toHaveLength(1);
    expect(b.events[0]).toMatchObject({ surface: 'crm.contact.create', violationPaths: ['notesInternal'] });
  });

  it('STANDARD: the same contact reaches the write and records nothing', async () => {
    const { service, b, $transaction } = crmOn('STANDARD');
    await expect(
      service.createContact({ businessId: 'biz_1', firstName: 'Ada', notesInternal: 'dx: E11.9, follow up' }),
    ).rejects.toThrow('REACHED_WRITE');
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(b.events).toHaveLength(0);
  });
});

describe('E1 crm.contact.create / crm.contact.update — authority is checked before the guard', () => {
  function crmOn() {
    const b = boundaryStub('NON_PHI_PRACTICE');
    const $transaction = vi.fn(async () => {
      throw new Error('REACHED_WRITE');
    });
    const prisma = {
      client: { business: b.business, complianceBoundaryEvent: b.complianceBoundaryEvent, $transaction },
    };
    const service = new CrmService(
      prisma as never,
      { emit: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { service, b, $transaction };
  }

  it('a member who may not create contacts gets 403, not 422, and no REFUSED event', async () => {
    const { service, b, $transaction } = crmOn();
    vi.spyOn(service, 'assertCanCreateContacts').mockRejectedValue(
      new ForbiddenException('You do not have permission to create contacts'),
    );
    await expect(
      service.createContact({
        businessId: 'biz_1',
        firstName: 'Ada',
        notesInternal: 'dx: E11.9, follow up',
        actorUserId: 'u_viewer',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect($transaction).not.toHaveBeenCalled();
    expect(b.events).toHaveLength(0);
  });

  it('a member who may not edit the contact gets 403, not 422, and no REFUSED event', async () => {
    const { service, b, $transaction } = crmOn();
    vi.spyOn(service, 'assertCanEditContact').mockRejectedValue(
      new ForbiddenException('You do not have permission to edit contacts'),
    );
    await expect(
      service.updateContact({
        businessId: 'biz_1',
        contactId: 'ct_1',
        notesInternal: 'dx: E11.9, follow up',
        actorUserId: 'u_viewer',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect($transaction).not.toHaveBeenCalled();
    expect(b.events).toHaveLength(0);
  });

  it('a member who may create still has the clinical contact refused with one event', async () => {
    const { service, b, $transaction } = crmOn();
    vi.spyOn(service, 'assertCanCreateContacts').mockResolvedValue({
      isOwner: false,
      isSuperAdmin: false,
      editScope: 'any',
    } as never);
    await expect422(
      service.createContact({
        businessId: 'biz_1',
        firstName: 'Ada',
        notesInternal: 'dx: E11.9, follow up',
        actorUserId: 'u_staff',
      }),
    );
    expect($transaction).not.toHaveBeenCalled();
    expect(b.events).toHaveLength(1);
    expect(b.events[0]).toMatchObject({ surface: 'crm.contact.create', actorKind: 'member', actorUserId: 'u_staff' });
  });
});

describe('E1 crm.customField.definition — no field may invite clinical data', () => {
  function definitionsOn(mode: Mode) {
    const b = boundaryStub(mode);
    const create = vi.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'cfd_1', ...args.data }));
    const update = vi.fn(async () => ({ id: 'cfd_1' }));
    const prisma = {
      client: {
        business: b.business,
        complianceBoundaryEvent: b.complianceBoundaryEvent,
        customFieldDefinition: {
          create,
          update,
          findFirst: vi.fn(async () => ({ id: 'cfd_1', businessId: 'biz_1', name: 'preferred_time' })),
        },
      },
    };
    return { service: new CustomFieldDefinitionService(prisma as never), b, create, update };
  }

  it("refuses a 'Diagnosis' definition and a relabel to 'Current medications'", async () => {
    const { service, b, create, update } = definitionsOn('NON_PHI_PRACTICE');
    await expect422(service.createDefinition({ businessId: 'biz_1', name: 'Diagnosis', label: 'Diagnosis', type: 'TEXT' }));
    await expect422(service.updateDefinition('biz_1', 'cfd_1', { label: 'Current medications' }));
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(b.events.map((e) => e.surface)).toEqual(['crm.customField.definition', 'crm.customField.definition']);
  });

  it('allows operational definitions, archive, and every definition in STANDARD', async () => {
    const nonPhi = definitionsOn('NON_PHI_PRACTICE');
    await nonPhi.service.createDefinition({ businessId: 'biz_1', name: 'device_serial', label: 'Device serial', type: 'TEXT' });
    await nonPhi.service.archiveDefinition('biz_1', 'cfd_1');
    expect(nonPhi.create).toHaveBeenCalledTimes(1);
    expect(nonPhi.update).toHaveBeenCalledTimes(1);
    expect(nonPhi.b.events).toHaveLength(0);

    const standard = definitionsOn('STANDARD');
    await standard.service.createDefinition({ businessId: 'biz_1', name: 'Diagnosis', label: 'Diagnosis', type: 'TEXT' });
    expect(standard.create).toHaveBeenCalledTimes(1);
  });
});
