/**
 * ATLAS-E4 review (PR 709, major 1): an association membership names the person (member number,
 * joined / paid-through dates, suspension reason) and so do its committee seats. The contact-forget
 * purge deletes both (seats first) and counts them as erased; the GDPR export carries them; a
 * contact merge moves the membership to the primary and its revert moves it back (merging two
 * members is refused).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ContactPrivacyService } from './contact-privacy.service';

type Call = { model: string; op: string; args: unknown };

/** A client that answers every delegate call and records it. */
function recordingClient(calls: Call[], answers: (model: string, op: string) => unknown) {
  return new Proxy(
    {},
    {
      get(_t, model: string) {
        if (model === '$queryRaw') return async () => [];
        if (model === '$executeRaw') return async () => 0;
        if (model === 'then') return undefined;
        return new Proxy(
          {},
          {
            get: (_m, op: string) => async (args: unknown) => {
              calls.push({ model, op, args });
              return answers(model, op);
            },
          },
        );
      },
    },
  );
}

describe('ATLAS-E4: contact forget erases association memberships and committee seats', () => {
  it('deletes the seats then the member rows, tenant-bound, and counts them as erased', async () => {
    const calls: Call[] = [];
    const tx = recordingClient(calls, (model, op) => {
      if (op === 'updateMany') return { count: model === 'contact' ? 1 : 0 };
      if (op === 'deleteMany') return { count: model === 'committeeSeat' ? 3 : model === 'associationMember' ? 1 : 0 };
      if (op === 'findMany') return [];
      if (op === 'aggregate') return { _count: { _all: 0 } };
      return {};
    });
    const svc = new ContactPrivacyService({ client: {} } as never, { hashContact: () => 'hash' } as never);
    const erase = (svc as unknown as {
      eraseForgottenContact: (tx: unknown, p: Record<string, unknown>) => Promise<string[]>;
    }).eraseForgottenContact.bind(svc);

    await erase(tx, {
      requestId: 'req_1',
      businessId: 'biz_1',
      contactId: 'c_1',
      contactHash: 'hash',
      now: new Date('2026-12-18T00:00:00Z'),
      purgeStart: Date.now(),
    });

    const seats = calls.find((c) => c.model === 'committeeSeat' && c.op === 'deleteMany');
    const members = calls.find((c) => c.model === 'associationMember' && c.op === 'deleteMany');
    expect(seats?.args).toEqual({ where: { businessId: 'biz_1', member: { contactId: { in: ['c_1'] } } } });
    expect(members?.args).toEqual({ where: { contactId: { in: ['c_1'] }, businessId: 'biz_1' } });
    expect(calls.indexOf(seats!)).toBeLessThan(calls.indexOf(members!));

    const entry = calls.find((c) => c.model === 'contactAuditEntry' && c.op === 'create');
    const erased = (entry?.args as { data: { after: { erased: Record<string, number> } } }).data.after.erased;
    expect(erased).toMatchObject({ associationMembers: 1, committeeSeats: 3 });
  });

  it('carries the membership and its seats in the GDPR export bundle', async () => {
    const calls: Call[] = [];
    const membership = { id: 'mem_1', memberNumber: 'M-001', seats: [{ id: 'seat_1', committee: { name: 'Ethics' } }] };
    const client = recordingClient(calls, (model, op) => {
      if (model === 'contact' && op === 'findFirst') return { id: 'c_1', businessId: 'biz_1', deletedAt: null };
      if (model === 'associationMember' && op === 'findMany') return [membership];
      if (op === 'findMany') return [];
      return null;
    });
    const svc = new ContactPrivacyService({ client } as never, { hashContact: () => 'hash' } as never);
    const collect = (svc as unknown as {
      collectBundle: (b: string, c: string) => Promise<{ associationMemberships: unknown[] }>;
    }).collectBundle.bind(svc);

    const bundle = await collect('biz_1', 'c_1');
    expect(bundle.associationMemberships).toEqual([membership]);
    const read = calls.find((c) => c.model === 'associationMember' && c.op === 'findMany');
    expect((read?.args as { where: unknown }).where).toEqual({ contactId: 'c_1', businessId: 'biz_1' });
  });
});

describe('ATLAS-E4: contact merge moves the membership and its revert moves it back', () => {
  const src = readFileSync(join(__dirname, '..', 'crm.service.ts'), 'utf8');
  const mergeAt = src.indexOf('async mergeContacts(');
  const revertAt = src.indexOf('async revertMerge(');

  it('reads the merge and revert methods (not vacuous)', () => {
    expect(mergeAt).toBeGreaterThan(-1);
    expect(revertAt).toBeGreaterThan(mergeAt);
  });

  it('merge: refuses two members, then repoints the duplicate\'s membership by id', () => {
    const merge = src.slice(mergeAt, revertAt);
    expect(merge).toMatch(/tx\.associationMember\.findMany\(\{\s*where: \{ businessId: input\.businessId, contactId: input\.duplicateId \}/);
    expect(merge).toMatch(/throw new ConflictException\('Both contacts are association members/);
    expect(merge).toMatch(/repointByIds\('associationMembers',/);
    expect(merge).toMatch(/tx\.associationMember\.updateMany\(\{ where: \{ id: \{ in: ids \} \}, data: \{ contactId: input\.primaryId \} \}\)/);
  });

  it('revert: moves the repointed memberships back to the duplicate', () => {
    const revert = src.slice(revertAt);
    expect(revert).toMatch(
      /\['associationMembers', \(ids\) => tx\.associationMember\.updateMany\(\{ where: \{ id: \{ in: ids \} \}, data: \{ contactId: op\.duplicateId \} \}\)\]/,
    );
  });
});
