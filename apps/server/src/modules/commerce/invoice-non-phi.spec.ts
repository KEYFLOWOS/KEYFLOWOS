/**
 * E1 CAP-NON-PHI-GUARD — T3 for commerce.invoice.create / commerce.invoice.update (AC2, AC3, AC5).
 * Invoice notes and free-text line descriptions are person-linked text: a clinical one is
 * refused with 422 before any invoice row is written, and one REFUSED event is recorded.
 * Amounts are not scanned (they are integers, not text). STANDARD passes the guard.
 */
import { describe, it, expect, vi } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import { CommerceService } from './commerce.service';

type Mode = 'STANDARD' | 'NON_PHI_PRACTICE';

function commerceOn(mode: Mode) {
  const events: Array<Record<string, unknown>> = [];
  const invoice = {
    findFirst: vi.fn(async () => ({ id: 'inv_1', businessId: 'biz_1', status: 'DRAFT' })),
    create: vi.fn(),
    update: vi.fn(),
  };
  const client = {
    business: {
      findUnique: vi.fn(async () => ({
        archetype: mode === 'NON_PHI_PRACTICE' ? 'medical_distribution' : 'retail_shop',
        complianceData: null,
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
    invoice,
    $transaction: vi.fn(),
  };
  const svc = new CommerceService(
    { client } as never,
    { emit: vi.fn() } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { svc, events, invoice, client };
}

const CLINICAL_LINE = { description: 'Fitting after audiogram: 45 dB HL bilateral', quantity: 1, unitPrice: 150000 };
const PRODUCT_LINE = { description: 'Metformin 500mg tablet pack of 30', quantity: 2, unitPrice: 2500 };

describe('E1 commerce.invoice.create', () => {
  it('refuses a clinical line description or note before any write, with one event', async () => {
    const { svc, events, invoice, client } = commerceOn('NON_PHI_PRACTICE');
    await expect(
      svc.createInvoice({ businessId: 'biz_1', contactId: 'ct_1', items: [PRODUCT_LINE, CLINICAL_LINE], actorUserId: 'u_staff' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      svc.createInvoice({ businessId: 'biz_1', items: [PRODUCT_LINE], notes: 'MRN: 00012345' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(invoice.create).not.toHaveBeenCalled();
    expect(client.$transaction).not.toHaveBeenCalled();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      surface: 'commerce.invoice.create',
      actorKind: 'member',
      actorUserId: 'u_staff',
      violationPaths: ['items[1].description'],
    });
    expect(events[1]).toMatchObject({ violationPaths: ['notes'] });
  });

  it('a product strength on a line (AC7) is not refused, and STANDARD records nothing', async () => {
    for (const mode of ['NON_PHI_PRACTICE', 'STANDARD'] as const) {
      const { svc, events } = commerceOn(mode);
      const items = mode === 'STANDARD' ? [CLINICAL_LINE] : [PRODUCT_LINE];
      const outcome = await svc.createInvoice({ businessId: 'biz_1', items }).then(
        () => null,
        (e: unknown) => e,
      );
      // Past the guard the hand-built service has no collaborators; whatever stops it, it is not the boundary.
      expect(outcome).not.toBeInstanceOf(UnprocessableEntityException);
      expect(events).toHaveLength(0);
    }
  });
});

describe('E1 commerce.invoice.update', () => {
  it('refuses a clinical note on edit before the invoice is updated', async () => {
    const { svc, events, invoice } = commerceOn('NON_PHI_PRACTICE');
    await expect(
      svc.updateInvoice({ invoiceId: 'inv_1', businessId: 'biz_1', notes: 'Chief Complaint: tinnitus' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(invoice.update).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ surface: 'commerce.invoice.update', entityId: 'inv_1', violationPaths: ['notes'] });
  });

  it('records the HTTP actor (the actorId argument) as the refused member', async () => {
    const { svc, events } = commerceOn('NON_PHI_PRACTICE');
    await expect(
      svc.updateInvoice({ invoiceId: 'inv_1', businessId: 'biz_1', notes: 'Chief Complaint: tinnitus' }, 'u_http'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorKind: 'member', actorUserId: 'u_http' });
  });

  it('an edit that changes neither notes nor lines is never refused by the boundary', async () => {
    const { svc, events } = commerceOn('NON_PHI_PRACTICE');
    const outcome = await svc.updateInvoice({ invoiceId: 'inv_1', businessId: 'biz_1', dueDate: '2027-02-01' }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(outcome).not.toBeInstanceOf(UnprocessableEntityException);
    expect(events).toHaveLength(0);
  });
});
