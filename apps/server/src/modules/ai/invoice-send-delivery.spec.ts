/**
 * The second version of a fix, reinstating the bug the first version fixed.
 *
 * `commerce_send_invoice` originally flipped the invoice to SENT, logged
 * "Invoice INV-001 sent to Ada", and called no mail service at all. That was
 * fixed by adding the send.
 *
 * The fix was wrong. TransactionalEmailService.send() reports failure by RETURN
 * VALUE — 'SENT' | 'QUEUED' | 'FAILED' — it does not throw. The handler awaited
 * it and discarded the result, so on every failure path execution fell straight
 * through to the status flip, the activity log and `emailedTo`. Identical
 * behaviour to the original defect, now with a mail call in the middle of it.
 *
 * And worse in one specific way. `send()` returns FAILED when the contact is
 * marked do-not-contact — a guard added to that service in the same session as
 * this handler. So KEY would refuse to email someone on compliance grounds and
 * then report that it had emailed them. A guard nobody reads is not a guard.
 *
 * The tests that shipped with the broken fix were readFileSync + string-index
 * assertions: "the handler mentions getTransactionalEmail", "send appears
 * before status: 'SENT'". Both were true of the broken code. Source order is
 * not control flow, and only running the thing can tell the difference.
 */
import { describe, it, expect, vi } from 'vitest';
import { FlowOrchestratorService } from './flow-orchestrator.service';

const BIZ = 'biz_1';

function makeOrchestrator(deliveryStatus: 'SENT' | 'QUEUED' | 'FAILED') {
  const send = vi.fn(async () => ({ status: deliveryStatus }));
  const updateInvoiceStatus = vi.fn(async () => ({ id: 'inv_1', status: 'SENT' }));
  const createActivity = vi.fn(async () => ({}));

  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    prisma: {
      client: {
        invoice: {
          findFirst: vi.fn(async () => ({
            id: 'inv_1',
            // FU-PAY-LINK-STATUS-GATE: a stored invoice always has a status, and KEY's send now
            // refuses one no pay link may be issued for; a DRAFT is what this send issues.
            status: 'DRAFT',
            invoiceNumber: 'INV-001',
            total: 500,
            currency: 'TTD',
            contactId: 'con_1',
            contact: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
          })),
        },
      },
    },
    getTransactionalEmail: () => ({ send }),
    getCommerce: () => ({ updateInvoiceStatus }),
    getActivityLog: () => ({ createActivity }),
  });

  const run = () => (orchestrator as any).executeToolAction(BIZ, 'commerce_send_invoice', { invoiceId: 'inv_1' });
  return { run, send, updateInvoiceStatus, createActivity };
}

describe('D-401(a): KEY commerce_send_invoice is pinned OFF for v1', () => {
  it('refuses with OUTBOUND_PINNED_OFF_V1 before sending any email, flipping status, or writing activity logs', async () => {
    for (const deliveryStatus of ['FAILED', 'SENT', 'QUEUED'] as const) {
      const { run, send, updateInvoiceStatus, createActivity } = makeOrchestrator(deliveryStatus);

      await expect(run()).rejects.toMatchObject({
        name: 'ActionNotClearedError',
        code: 'OUTBOUND_PINNED_OFF_V1',
      });
      expect(send).not.toHaveBeenCalled();
      expect(updateInvoiceStatus).not.toHaveBeenCalled();
      expect(createActivity).not.toHaveBeenCalled();
    }
  });
});
