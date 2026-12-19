/**
 * ATLAS-E2 review (PR 707, major 1): the contact-forget purge erases the
 * person's recall / maintenance records. A cadence enrollment stores a
 * snapshot of the contact's name (subject_label) and their equipment its
 * serial and site, so eraseForgottenContact deletes both (completions follow
 * their enrollment by FK cascade) and counts them in the forget_purged entry.
 */
import { describe, it, expect } from 'vitest';
import { ContactPrivacyService } from './contact-privacy.service';

type Call = { model: string; op: string; args: unknown };

/** A transaction client that answers every delegate call and records it. */
function recordingTx(calls: Call[]) {
  const answer = (model: string, op: string, args: unknown) => {
    calls.push({ model, op, args });
    if (op === 'updateMany') return { count: model === 'contact' ? 1 : 0 };
    if (op === 'deleteMany') return { count: model === 'cadenceEnrollment' ? 2 : model === 'serviceEquipment' ? 1 : 0 };
    if (op === 'findMany') return [];
    if (op === 'aggregate') return { _count: { _all: 0 } };
    return {};
  };
  return new Proxy(
    {},
    {
      get(_t, model: string) {
        if (model === '$queryRaw') return async () => [];
        if (model === '$executeRaw') return async () => 0;
        if (model === 'then') return undefined;
        return new Proxy(
          {},
          { get: (_m, op: string) => async (args: unknown) => answer(model, op, args) },
        );
      },
    },
  );
}

describe('ATLAS-E2: contact forget erases cadence enrollments and service equipment', () => {
  it('deletes the contact\'s enrollments and equipment, tenant-bound, and counts them as erased', async () => {
    const calls: Call[] = [];
    const svc = new ContactPrivacyService({ client: {} } as never, { hashContact: () => 'hash' } as never);
    const erase = (svc as unknown as {
      eraseForgottenContact: (tx: unknown, p: Record<string, unknown>) => Promise<string[]>;
    }).eraseForgottenContact.bind(svc);

    await erase(recordingTx(calls), {
      requestId: 'req_1',
      businessId: 'biz_1',
      contactId: 'c_1',
      contactHash: 'hash',
      now: new Date('2026-12-18T00:00:00Z'),
      purgeStart: Date.now(),
    });

    const byContact = { contactId: { in: ['c_1'] }, businessId: 'biz_1' };
    const enrollments = calls.find((c) => c.model === 'cadenceEnrollment' && c.op === 'deleteMany');
    const equipment = calls.find((c) => c.model === 'serviceEquipment' && c.op === 'deleteMany');
    expect(enrollments?.args).toEqual({ where: byContact });
    expect(equipment?.args).toEqual({ where: byContact });
    // Enrollments go first: an equipment enrollment names the equipment's contact.
    expect(calls.indexOf(enrollments!)).toBeLessThan(calls.indexOf(equipment!));

    const entry = calls.find((c) => c.model === 'contactAuditEntry' && c.op === 'create');
    const erased = (entry?.args as { data: { after: { erased: Record<string, number> } } }).data.after.erased;
    expect(erased).toMatchObject({ cadenceEnrollments: 2, serviceEquipment: 1 });
  });
});
