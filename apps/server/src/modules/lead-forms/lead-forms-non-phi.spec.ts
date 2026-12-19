/**
 * E1 CAP-NON-PHI-GUARD — T3 for leadForms.submit (AC2, AC3, AC4, AC6; Q2=A).
 * A public lead form whose submitted data carries clinical details (in a value or in a
 * field key) is refused before any LeadFormSubmission or Contact row is written; one
 * REFUSED event with actor 'public' is recorded whose paths never copy the form's keys.
 */
import { describe, it, expect, vi } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import { LeadFormsService } from './lead-forms.service';

type Mode = 'STANDARD' | 'NON_PHI_PRACTICE';

function leadFormsOn(mode: Mode) {
  const events: Array<Record<string, unknown>> = [];
  const tx = {
    contact: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'ct_new' })),
      update: vi.fn(),
    },
    leadFormSubmission: { create: vi.fn(async () => ({ id: 'sub_1' })) },
  };
  const $transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  const client = {
    leadForm: {
      findFirst: vi.fn(async () => ({ id: 'form_1', businessId: 'biz_1', name: 'Hearing check', fields: [], isActive: true })),
    },
    business: {
      findUnique: vi.fn(async () => ({
        archetype: null,
        complianceData: mode === 'NON_PHI_PRACTICE' ? { archetypePackId: 'audiology_practice_non_phi' } : { complianceMode: 'STANDARD' },
      })),
    },
    complianceBoundaryEvent: {
      count: vi.fn(async () => events.length),
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        events.push({ id: `cbe_${events.length + 1}`, ...args.data });
        return { id: `cbe_${events.length}` };
      }),
      findFirst: vi.fn(async () => null),
      update: vi.fn(),
    },
    $transaction,
  };
  const emit = vi.fn();
  const svc = new LeadFormsService({ client } as never, { emit } as never);
  return { svc, events, $transaction, tx, emit };
}

describe('E1 leadForms.submit', () => {
  it('refuses clinical text in a value before any submission or contact row is written', async () => {
    const { svc, events, $transaction, tx } = leadFormsOn('NON_PHI_PRACTICE');
    await expect(
      svc.submitForm('form_1', { email: 'ada@example.com', message: 'My audiogram shows 50 dB HL in both ears' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect($transaction).not.toHaveBeenCalled();
    expect(tx.contact.create).not.toHaveBeenCalled();
    expect(tx.leadFormSubmission.create).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'REFUSED',
      surface: 'leadForms.submit',
      actorKind: 'public',
      actorUserId: null,
      entityType: 'lead_form',
      entityId: 'form_1',
      violationPaths: ['data.[key]'],
    });
  });

  it('refuses clinical text used as a field key and never stores that key', async () => {
    const { svc, events, $transaction } = leadFormsOn('NON_PHI_PRACTICE');
    await expect(svc.submitForm('form_1', { email: 'ada@example.com', 'MRN: 00012345': 'yes' })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect($transaction).not.toHaveBeenCalled();
    expect(JSON.stringify(events)).not.toContain('00012345');
    expect(JSON.stringify(events)).not.toContain('ada@example.com');
  });

  it('an operational submission is saved in NON_PHI_PRACTICE, and the clinical one in STANDARD, with no event', async () => {
    const nonPhi = leadFormsOn('NON_PHI_PRACTICE');
    await nonPhi.svc.submitForm('form_1', { email: 'ada@example.com', message: 'Hearing aid battery size 312, mornings please' });
    expect(nonPhi.tx.leadFormSubmission.create).toHaveBeenCalledTimes(1);
    expect(nonPhi.events).toHaveLength(0);

    const standard = leadFormsOn('STANDARD');
    await standard.svc.submitForm('form_1', { email: 'ada@example.com', message: 'My audiogram shows 50 dB HL in both ears' });
    expect(standard.tx.leadFormSubmission.create).toHaveBeenCalledTimes(1);
    expect(standard.events).toHaveLength(0);
  });
});
