import { ForbiddenException, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma, Payment } from '@keyflow/db';
import { InvoiceWorkflowService, InvoiceStatus, appliedCreditsOf, balanceOfStoredRows, computeBalance, creditAwareBalance, roundMoney } from '../invoice-workflow.service';
import { moneyEquals, toCents } from '../money';
import { isSystemActor } from '../../../core/auth/system-actor';
import { appUrl } from '../../../core/config/runtime-urls';
import { RetryableConflictException } from '../../../core/utils/retryable-conflict';
import type { CommerceService } from '../commerce.service';
import { serializePayment, serializeInvoice } from './commerce-service.helpers';

export class CommerceSettlementLinksDelegate {
  constructor(private readonly host: CommerceService) {}

  /**
   * @param businessId Tenant the caller believes this invoice belongs to.
   *   Optional for existing callers that reach this behind a BusinessGuard, and
   *   ENFORCED whenever supplied — the lookup below is by primary key alone, so
   *   a guard establishes who is asking without constraining what is touched.
   *   REQUIRED when the actor is KEY: a system actor's authority comes from the
   *   tenant scope its caller established, and there is nothing else to check.
   *   REQUIRED when there is no actor either (W10-MARKPAID-ACTOR-REQUIRED,
   *   D-05; RA-G16-01 service half): a call naming neither is refused (403).
   * @param options.initiatedBy W8-KEY-REVENUE-GATE (review SEC-W7KMP-1; D-88,
   *   D-90): the member KEY's commerce_mark_invoice_paid or bulk PAID ran for,
   *   kept beside KEY exactly as markInvoicePaidFor keeps it for
   *   commerce_update_invoice (SEC-W7IAR-2). Audit data, never authority;
   *   ignored unless the actor is KEY. Omitted, the call is the three-argument
   *   one it always was (RA-G16-01's census).
   */
  async markInvoicePaid(invoiceId: string, actorId?: string | null, businessId?: string, options: { initiatedBy?: string | null } = {}) {
    return this.markInvoicePaidFor(invoiceId, actorId, businessId, { initiatedBy: options.initiatedBy });
  }

  /**
   * markInvoicePaid's body. W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90):
   * `options.initiatedBy` is the member KEY's commerce_update_invoice ran for,
   * kept as data.initiatedBy on the payment's FINANCE row and its
   * invoice.payment_recorded entry (recordPayment's rule, PL07-ST-3) and on the
   * invoice.paid entry. Audit data, never authority; ignored unless the actor is
   * KEY, and never KEY itself. Private, so markInvoicePaid keeps its public
   * (invoice, actor, tenant) shape (RA-G16-01's census), with only the same
   * options beside it since W8-KEY-REVENUE-GATE (SEC-W7KMP-1); its only other
   * caller is updateInvoice, which always names the tenant.
   */
   async markInvoicePaidFor(
    invoiceId: string,
    actorId: string | null | undefined,
    businessId: string | undefined,
    options: { initiatedBy?: string | null },
  ) {
    // W10-MARKPAID-ACTOR-REQUIRED (D-05; RA-G16-01 service half): a call that
    // names neither an actor nor a tenant has nothing to check (no Membership)
    // and nothing to bind the by-id lookup below to, so it could mark any
    // invoice in any business paid. Refused here, before anything is read or
    // written, as KEY without a tenant is. No production caller passes that
    // shape (RA-G16-01 census: each names a tenant), and the legacy POST
    // /webhooks/stripe never calls this (it records through the Stripe ledger
    // door, R0-20b), so naming either one still reaches the lookup unchanged.
    if (!actorId && !businessId) {
      throw new ForbiddenException('Not authorized to update this invoice');
    }
    const initiatedBy = (this.host.constructor as typeof CommerceService).keyInitiatedBy(actorId, options.initiatedBy);
    const existingInvoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { businessId: true, status: true, total: true, currency: true },
    });
    // KF-REVENUE-AUTH-PROJECTION-001: these were plain `Error` throws, which the
    // global filter reports as 500 "Internal server error" — so a cross-tenant
    // attempt and a crash were indistinguishable to the caller and to the
    // error registry. They are HTTP errors now; the not-found/not-yours
    // collapse below is unchanged.
    if (!existingInvoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (businessId && existingInvoice.businessId !== businessId) {
      // Indistinguishable from "no such invoice" on purpose: a different error
      // for "exists but is not yours" confirms the id belongs to someone.
      throw new NotFoundException('Invoice not found');
    }
    if (isSystemActor(actorId)) {
      // KEY has no Membership by design — see core/auth/system-actor.ts. Its
      // authority is the tenant scope the caller proved, so demand that proof
      // rather than accepting the actor on its own word. Without this the
      // membership check below was the ONLY barrier on this path, and skipping
      // it for KEY would turn a tool that always failed into one that could
      // mark any invoice in any business paid.
      if (!businessId) {
        throw new ForbiddenException('Not authorized to update this invoice');
      }
    } else if (actorId) {
      // SEC-A1-1: a Membership holding revenue:write, not a Membership alone.
      await this.host.assertActorMayWriteRevenue(existingInvoice.businessId, actorId, 'invoice');
    }
    const reload = () =>
      this.host.prisma.client.invoice.findUnique({
        where: { id: invoiceId },
        include: { items: true, contact: true, booking: true },
      });
    // Idempotent: an invoice that is already PAID is returned as it is, and
    // nothing is written (no payment, posting, event or timeline entry).
    if (existingInvoice.status === 'PAID') {
      const paid = await reload();
      if (!paid) throw new NotFoundException('Invoice not found');
      return paid;
    }
    // W4-CREDIT-AWARE-READERS (CR-V44-1, D-28): a FULLY_CREDITED invoice owes
    // nothing and is never PAID (only credit notes move it): refused before
    // anything is written, as the payment reconcile refuses any money on it.
    if (existingInvoice.status === 'FULLY_CREDITED') {
      throw new ConflictException('Cannot mark a FULLY_CREDITED invoice paid: its credit notes leave nothing owing');
    }

    // R0-PL-04 (G2, PL-F05): the remaining balance is recorded as a payment
    // through recordPayment, so the payment row, its ledger posting, the
    // reconcile to PAID (paidAt, COGS) and invoice.paid commit together or not
    // at all (R0-PL-03), instead of a status flip plus a synthetic, unposted
    // payment row. A partially paid invoice gets one balancing payment, so a
    // later reconcile from the rows keeps it PAID. recordPayment owns the state
    // guard (DRAFT / VOID -> 409) and records the actor (R0-PL-07). The tenant
    // is the invoice's own, exactly as the synthetic row used; the authority
    // checks above are unchanged.
    // Trial-N round 2 (RC-DEP-2): the invoice's own-tenant rows (M31), as the
    // reconcile reads them (ownTenantPayments): a row of another business is
    // not money received, so it neither shrinks the payment recorded here nor
    // lets the status move to PAID with nothing recorded.
    const rows = await this.host.prisma.client.payment.findMany({
      where: { invoiceId, businessId: existingInvoice.businessId },
      select: { amount: true, status: true },
    });
    // W4-CREDIT-AWARE-READERS (V1-44 review CR-V44-1, reader half; D-13, D-75,
    // D-78): a PARTIALLY_CREDITED invoice owes what its own APPLIED credit
    // notes leave (appliedCreditsOf; 0 for any other status, whose reconcile
    // reads its payment rows alone). Mark-paid records exactly that, and the
    // invoice stays PARTIALLY_CREDITED (D-78: no credited invoice is PAID).
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, {
      id: invoiceId,
      businessId: existingInvoice.businessId,
      status: existingInvoice.status,
    });
    const balance = creditAwareBalance(computeBalance(Number(existingInvoice.total), rows, existingInvoice.currency), credited);
    if (balance.remaining > 0) {
      // R0-PL-04 review (CR-PL04-1): a balance mark-paid can not settle
      // truthfully (a manual refund on the invoice) is refused here, before
      // anything is written (see markPaidRemaining).
      const amount = (this.host.constructor as typeof CommerceService).markPaidRemaining(Number(existingInvoice.total), rows, existingInvoice.currency, credited);
      try {
        await this.host.recordPayment(
          invoiceId,
          existingInvoice.businessId,
          { amount, method: 'MANUAL' },
          {
            actorId: actorId ?? null,
            // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): the member KEY acted for.
            ...(initiatedBy ? { initiatedBy } : {}),
            provider: 'manual',
            expectRemaining: amount,
            // R0-PL-04 review (ST-PL04-1 / ST-PL04-2): a slot of mark-paid's
            // own, random and built here. No client idempotency key or
            // reference maps to it (those slots are manual_<inv>_key_ /
            // manual_<inv>_ref_), and nobody can predict it, so no client row
            // and no row the public WiPay callback writes can occupy it ahead
            // of this call. It keys no replay: two concurrent mark-paids are
            // serialized by the invoice lock, and the second finds the invoice
            // PAID (the 409 handled below) or its remaining changed.
            providerPaymentId: `manual_${invoiceId}_markpaid_${randomBytes(16).toString('hex')}`,
          },
        );
      } catch (err) {
        // A payment that settled the invoice committed while this one waited
        // for the invoice lock: the invoice is PAID, which is what was asked,
        // and this call wrote nothing. Any other refusal is the answer.
        // W4-CREDIT-AWARE-READERS (D-78): a part-credited invoice is settled
        // while PARTIALLY_CREDITED with nothing left owing.
        if (err instanceof ConflictException) {
          const now = await reload();
          if (now?.status === 'PAID') return serializeInvoice(now);
          if (now && (await this.isSettledPartiallyCredited(now))) return serializeInvoice(now);
        }
        throw err;
      }
    } else if (existingInvoice.status === 'PARTIALLY_CREDITED') {
      // W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): its payments and APPLIED
      // credit notes already cover the total. There is no PAID to move to (a
      // credited invoice leaves its state only by a credit note), so it is
      // returned as it is: nothing written, no invoice.paid entry.
      // W4-CREDIT-AWARE-READERS review SEC-CAR-1 (D-78; ST-PL04-1 / CR-PL04-2):
      // that decision came from the unlocked read above. A credit-note void
      // that committed since can leave the reloaded invoice owing again
      // (PARTIALLY_PAID), so the reloaded row is checked as the other two
      // paths check it: 200 only for an invoice settled now (PAID, or
      // PARTIALLY_CREDITED with nothing owing); anything else is the 409.
      const settled = await reload();
      if (!settled) throw new NotFoundException('Invoice not found');
      if (settled.status === 'PAID' || (await this.isSettledPartiallyCredited(settled))) return serializeInvoice(settled);
      throw new ConflictException(`Invoice is ${settled.status}, not PAID; reload it and try again`);
    } else {
      // Nothing left to collect (a zero-total invoice, or payment rows that
      // already cover the total): no payment is invented; only the status moves.
      try {
        await this.host.invoiceWorkflow.transition(invoiceId, 'PAID');
      } catch (err) {
        // V1-42 review (CR-V42-2): as the recordPayment branch above. Another
        // mark-paid won the compare-and-set while this one was in flight: the
        // invoice is PAID, which is what was asked, and this call wrote
        // nothing. Any other refusal is the answer.
        if (err instanceof ConflictException) {
          const now = await reload();
          if (now?.status === 'PAID') return serializeInvoice(now);
        }
        throw err;
      }
    }
    const invoice = await reload();
    if (!invoice) throw new NotFoundException('Invoice not found');
    // W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): the remainder of a
    // part-credited invoice was recorded and it stays PARTIALLY_CREDITED with
    // nothing owing. That is a 200; it is not PAID, so no invoice.paid entry
    // (the payment's own invoice.payment_recorded entry stands).
    if (await this.isSettledPartiallyCredited(invoice)) {
      return serializeInvoice(invoice);
    }
    // R0-PL-04 review (ST-PL04-1 / CR-PL04-2): mark-paid answers 200 and logs
    // invoice.paid only for an invoice that is PAID now. Anything else (the
    // write left a balance, or a refund reopened the invoice before this read)
    // is a 409, never a success with a false invoice.paid timeline entry.
    if (invoice.status !== 'PAID') {
      throw new ConflictException(`Invoice is ${invoice.status}, not PAID; reload it and try again`);
    }

    if (invoice.contactId) {
      await this.host.crm.logContactEvent({
        businessId: invoice.businessId,
        contactId: invoice.contactId,
        type: 'invoice.paid',
        data: {
          invoiceId: invoice.id,
          total: Number(invoice.total),
          currency: invoice.currency,
          paidAt: invoice.paidAt,
          bookingId: invoice.booking?.id,
          // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): beside KEY only.
          ...(initiatedBy ? { initiatedBy } : {}),
        },
        // R0-CMF1 review SEC-CMF1-4: KEY is a SYSTEM actor here as on
        // invoice.payment_recorded; it was labelled USER, so an audit that
        // filters actorType USER counted KEY's mark-paid as a person's.
        actorType: actorId && !isSystemActor(actorId) ? 'USER' : 'SYSTEM',
        actorId: actorId ?? undefined,
        source: 'commerce',
      });
    }
    
    return serializeInvoice(invoice);
  }

  /**
   * @param businessId Tenant the caller believes this invoice belongs to —
   *   same contract as markInvoicePaid: optional for existing callers,
   *   ENFORCED whenever supplied. The controller forwards the guard's tenant.
   */
  async markInvoicePaymentFailed(invoiceId: string, actorId?: string | null, reason?: string, businessId?: string) {
    const existingInvoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { businessId: true, status: true },
    });
    if (!existingInvoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (businessId && existingInvoice.businessId !== businessId) {
      // Indistinguishable from "no such invoice" on purpose — see markInvoicePaid.
      throw new NotFoundException('Invoice not found');
    }
    if (actorId) {
      // SEC-A1-1: a Membership holding revenue:write, not a Membership alone.
      await this.host.assertActorMayWriteRevenue(existingInvoice.businessId, actorId, 'invoice');
    }
    // V1-42 review (CR-V42-1): a failed attempt on an invoice that is already
    // FAILED (a second attempt failed, or a concurrent report of a failure won
    // the compare-and-set first) is answered with the invoice as it is: no
    // status write and no second invoice.payment_failed, since the workflow
    // refuses a same-status move 409 so that one mover emits. The attempt
    // itself is still logged on the timeline with its reason, as it was before
    // V1-42. Any other refusal is the answer.
    const reload = () =>
      this.host.prisma.client.invoice.findUnique({
        where: { id: invoiceId },
        include: { items: true, contact: true, booking: true },
      });
    const invoice =
      existingInvoice.status === 'FAILED'
        ? await reload()
        : await this.host.invoiceWorkflow.transition(invoiceId, 'FAILED').catch(async (err: unknown) => {
            if (err instanceof ConflictException) {
              const now = await reload();
              if (now?.status === 'FAILED') return now;
            }
            throw err;
          });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.contactId) {
      await this.host.crm.logContactEvent({
        businessId: invoice.businessId,
        contactId: invoice.contactId,
        type: 'invoice.payment_failed',
        data: { invoiceId: invoice.id, reason },
        actorType: actorId ? 'USER' : 'SYSTEM',
        actorId: actorId ?? undefined,
        source: 'commerce',
      });
    }
    return serializeInvoice(invoice);
  }

  async updateInvoiceStatus(params: {
    invoiceId: string;
    status: 'SENT' | 'OVERDUE' | 'VOID';
    actorId?: string | null;
    /**
     * W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): the member KEY's
     * commerce_update_invoice ran for, kept as data.initiatedBy on the
     * invoice.sent / .overdue / .void entry. Audit data, never authority;
     * ignored unless the actor is KEY, and never KEY itself.
     */
    initiatedBy?: string | null;
    sentAt?: Date | string;
    dueDate?: Date | string | null;
    /**
     * Tenant the caller believes this invoice belongs to.
     *
     * Optional for compatibility with existing callers that reach this behind a
     * BusinessGuard, but ENFORCED whenever supplied. A guard establishes which
     * tenant is asking; it does not constrain what a query touches, and the
     * lookup below is by primary key alone.
     *
     * This exists because the compensation handlers call this with an invoice id
     * lifted out of a saga payload and no tenant at all — so any id reaching
     * that path would void that invoice regardless of who owns it. Callers that
     * know the tenant should always pass it.
     */
    businessId?: string;
  }) {
    const existingInvoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: params.invoiceId },
      select: { businessId: true, status: true },
    });
    if (!existingInvoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (params.businessId && existingInvoice.businessId !== params.businessId) {
      // Indistinguishable from "no such invoice" on purpose: a different error
      // for "exists but is not yours" confirms the id belongs to someone.
      throw new NotFoundException('Invoice not found');
    }
    if (isSystemActor(params.actorId)) {
      // See markInvoicePaid: KEY's authority is the proven tenant scope, so the
      // scope must actually have been supplied and checked above.
      if (!params.businessId) {
        throw new ForbiddenException('Not authorized to update this invoice');
      }
    } else if (params.actorId) {
      // SEC-A1-1: a Membership holding revenue:write, not a Membership alone.
      await this.host.assertActorMayWriteRevenue(existingInvoice.businessId, params.actorId, 'invoice');
    }
    // V1-42-DM-LIFECYCLE-OWNER-CAS: asking for the status the invoice already
    // holds is answered idempotently (the send-email of a DRAFT that another
    // send issued meanwhile, a KEY compensation voiding a VOID invoice): no
    // status write, no posting, no invoice.* event, no timeline entry. The
    // workflow refuses a same-status transition 409 so that of two racing
    // moves exactly one wins and emits; this route only answers the request.
    // A sentAt / dueDate it carries is still applied, as the transition
    // applied it before.
    // V1-42c (VR-01): this is therefore not a reminder. A caller that wants
    // the customer reminded of a SENT or OVERDUE invoice uses
    // sendInvoiceReminder (POST .../invoices/:id/send-reminder), which emails
    // and logs invoice.payment_reminder_sent; the Collections panel does.
    const answerHeldStatus = async () => {
      const fields: { sentAt?: Date; dueDate?: Date } = {};
      if (params.sentAt) fields.sentAt = new Date(params.sentAt);
      if (params.dueDate) fields.dueDate = new Date(params.dueDate);
      if (Object.keys(fields).length > 0) {
        await this.host.prisma.client.invoice.update({ where: { id: params.invoiceId }, data: fields });
      }
      const current = await this.host.prisma.client.invoice.findUnique({
        where: { id: params.invoiceId },
        include: { items: true, contact: true, booking: true },
      });
      if (!current) throw new NotFoundException('Invoice not found');
      return current;
    };
    if (existingInvoice.status === params.status) {
      return answerHeldStatus();
    }
    // Route through the workflow so transitions like PAID -> SENT throw
    // 409 instead of silently corrupting the row.
    let invoice: Awaited<ReturnType<InvoiceWorkflowService['transition']>>;
    try {
      invoice = await this.host.invoiceWorkflow.transition(params.invoiceId, params.status, {
        sentAt: params.sentAt ? new Date(params.sentAt) : undefined,
        dueDate: params.dueDate ? new Date(params.dueDate) : undefined,
        // W7-INVOICE-ACTOR-RULES (SEC-CMF1-5, D-88): who sends or voids is
        // recorded on the ACCRUAL invoice_finalized posting and its reversal.
        actorId: params.actorId ?? null,
      });
    } catch (err) {
      // V1-42 review (CR-V42-2): the check above reads the status outside the
      // transition, so of two overlapping requests for the same status both
      // pass it and the loser is refused 409 by the compare-and-set (two
      // send-emails of one DRAFT, each answered only after Gmail accepted its
      // message). A request that lost to a move to the very status it asked
      // for gets the same idempotent answer as above; any other refusal is
      // the answer.
      if (err instanceof ConflictException) {
        const now = await this.host.prisma.client.invoice.findUnique({ where: { id: params.invoiceId }, select: { status: true } });
        if (now?.status === params.status) return answerHeldStatus();
      }
      throw err;
    }

    const statusInitiatedBy = (this.host.constructor as typeof CommerceService).keyInitiatedBy(params.actorId, params.initiatedBy);
    if (invoice.contactId) {
      await this.host.crm.logContactEvent({
        businessId: invoice.businessId,
        contactId: invoice.contactId,
        type: `invoice.${params.status.toLowerCase()}`,
        data: {
          invoiceId: invoice.id,
          total: Number(invoice.total),
          currency: invoice.currency,
          dueDate: invoice.dueDate,
          bookingId: invoice.booking?.id,
          // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): beside KEY only.
          ...(statusInitiatedBy ? { initiatedBy: statusInitiatedBy } : {}),
        },
        // R0-CMF1 review SEC-CMF1-4: KEY's invoice.sent / .overdue / .void are
        // SYSTEM entries (see markInvoicePaid), never a person's.
        actorType: params.actorId && !isSystemActor(params.actorId) ? 'USER' : 'SYSTEM',
        actorId: params.actorId ?? undefined,
        source: 'commerce',
      });
    }
    // (Event emission is handled inside InvoiceWorkflowService.transition.)

    this.host.statsCache.invalidateCache(existingInvoice.businessId);
    return serializeInvoice(invoice);
  }

  /** Mark that a receipt was (re)sent for an invoice. */
  async markReceiptSent(invoiceId: string, businessId: string) {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    const updated = await this.host.prisma.client.invoice.update({
      where: { id: invoiceId },
      data: { receiptSentAt: new Date() },
      select: { id: true, receiptSentAt: true },
    });
    if (invoice.contactId) {
      await this.host.crm.logContactEvent({
        businessId,
        contactId: invoice.contactId,
        type: 'invoice.receipt_resent',
        data: { invoiceId },
        actorType: 'USER',
        source: 'commerce',
      });
    }
    return updated;
  }

  /**
   * R0-D2: answer a duplicate submit with the payment it already recorded, in
   * the same envelope as a fresh record and with the current balance. Nothing
   * is written, reconciled, posted or logged. A key reused for a different
   * amount is a conflict, not a replay; so is a slot whose payment is no
   * longer SUCCESSFUL.
   */
   async replayRecordedPayment(existing: Payment, invoiceId: string, amount: number, keyedOn: 'key' | 'reference') {
    if (!moneyEquals(Number(existing.amount), amount)) {
      throw new ConflictException('Idempotency key already used on this invoice with a different amount');
    }
    // R0-D2 review (ST-D2-2): once the operator refunded the payment in this
    // slot, a later genuine receipt under the same key or reference + amount
    // is not a replay of a successful record. A silent 201 no-op would leave
    // that key/reference permanently dead on this invoice while the API
    // reports success and writes nothing; answer 409 so the operator records
    // the new receipt under a new key/reference.
    //
    // V1-29: a refund no longer flips the payment; it stays SUCCESSFUL beside
    // a linked refund row, so a refund against it is looked up as well.
    const slot = keyedOn === 'key' ? 'idempotency key' : 'reference and amount';
    const fresh = keyedOn === 'key' ? 'idempotency key' : 'reference';
    if (existing.status !== 'SUCCESSFUL') {
      throw new ConflictException(
        `A payment with this ${slot} was already recorded on this invoice and is now ${existing.status}` +
          (existing.status === 'REFUNDED' ? ' (refunded)' : '') +
          `; use a new ${fresh} to record another payment`,
      );
    }
    const refunded = await (this.host.constructor as typeof CommerceService).refundedAgainst(this.host.prisma.client as unknown as Prisma.TransactionClient, existing);
    if (toCents(refunded) > 0) {
      throw new ConflictException(
        `A payment with this ${slot} was already recorded on this invoice and was refunded; use a new ${fresh} to record another payment`,
      );
    }
    // DEP-R3-OWN-ROW-READS (D-75): the invoice's own-tenant rows (M31), so a
    // row of another business neither appears in the replay nor counts in its
    // paidAmount/remaining. `existing` was found under the caller's tenant and
    // this invoice (findRecordedPayment), so its businessId is the invoice's.
    const updatedInvoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: { where: { businessId: existing.businessId } }, contact: true, items: true },
    });
    // V1-29 (CF-17): the figures every balance reader serves (computeBalance):
    // paidAmount is what is received net of refunds, remaining is total - net.
    const balance = balanceOfStoredRows(Number(updatedInvoice?.total ?? 0), updatedInvoice?.payments ?? [], updatedInvoice?.currency);
    return {
      payment: serializePayment(existing),
      invoice: updatedInvoice ? serializeInvoice({ ...updatedInvoice, payments: updatedInvoice.payments.map(serializePayment) }) : updatedInvoice,
      paidAmount: balance.net,
      remaining: balance.remaining,
    };
  }

  /**
   * W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): a PARTIALLY_CREDITED invoice
   * whose own payment rows (balanceOfStoredRows, as its reconcile reads them)
   * and own APPLIED credit notes leave nothing owing: what mark-paid settles a
   * part-credited invoice to. It stays PARTIALLY_CREDITED; no credited invoice
   * is PAID.
   */
   async isSettledPartiallyCredited(invoice: { id: string; businessId: string; status: string; total: number | { toNumber(): number }; currency: string }): Promise<boolean> {
    if (invoice.status !== 'PARTIALLY_CREDITED') return false;
    const rows = await this.host.prisma.client.payment.findMany({
      where: { invoiceId: invoice.id, businessId: invoice.businessId },
      select: { amount: true, status: true },
    });
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, invoice);
    return creditAwareBalance(balanceOfStoredRows(Number(invoice.total), rows, invoice.currency), credited).remaining <= 0;
  }

  /**
   * Returns any payment link (active or not) for an invoice — used by flows
   * that need to surface a previously-issued public URL even when the invoice
   * is no longer eligible for new link creation (PAID / VOID). Most recent
   * link first.
   */
  async findAnyPaymentLink(invoiceId: string, businessId: string) {
    const link = await this.host.prisma.client.paymentLink.findFirst({
      where: { invoiceId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    // Every caller hands this token out again (resend, receipt email), so a
    // live legacy token is rotated first (ST-V48-1). A dead link is returned as is.
    return link ? this.reissueLink(link) : null;
  }

  /**
   * BOOKING-DEPOSIT-ISSUED (owner ruling D-402 (5), answering OQ-N-02): the
   * deposit invoice a public-page booking drew up is issued (SENT), so the
   * customer's link to it opens and a payment is taken for it. A DRAFT takes
   * none (assertInvoiceAcceptsPayment) and the token pages read it as absent.
   *
   * Only for the public booking path (BookingsService.publicCreateBooking,
   * after the booking is written, under that route's rate limits). Only the
   * deposit invoice of that booking, of that business, while it is a live
   * DRAFT; anything else is left as it is and answers false.
   *
   * No new notification: the move goes through the invoice workflow (the
   * compare-and-set and the accrual posting of a Send, with no actor), and the
   * invoice.sent event it queues is dropped. So none of its consumers runs for
   * it: the customer's invoice_sent email, automation playbooks and flows,
   * KEY's listener, the activity feed entry, the CRM revenue-event row, the
   * calendar projection and the business's outbound invoice.sent webhook. The
   * customer already has the link in the booking's answer; sentAt is stamped.
   * The deposit has no dueDate, so no overdue or due-soon reminder picks it up.
   */
  async issuePublicBookingDeposit(businessId: string, bookingId: string): Promise<boolean> {
    const booking = await this.host.prisma.client.booking.findFirst({
      where: { id: bookingId, businessId, deletedAt: null },
      select: { depositInvoiceId: true },
    });
    const invoiceId = booking?.depositInvoiceId;
    if (!invoiceId) return false;
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, status: 'DRAFT', deletedAt: null },
      select: { id: true },
    });
    if (!invoice) return false;
    const dropped: Array<{ name: string; payload: unknown }> = [];
    await this.host.invoiceWorkflow.transition(invoiceId, 'SENT', { eventBuffer: dropped });
    this.host.statsCache.invalidateCache(businessId);
    return true;
  }

  /**
   * The customer's public invoice URL, `<app>/public/invoice/<token>`: the
   * invoice's live pay link, minted when it has none (createPaymentLink). A
   * PAID or VOID invoice cannot get a new link, so the most recent one it was
   * given is handed out again (findAnyPaymentLink), or null when it never had
   * one. Any other refusal (unknown invoice, another tenant's, and since
   * FU-PAY-LINK-STATUS-GATE the 409 for a status no pay link may be issued
   * for: assertPayLinkStatus) is thrown.
   *
   * V1-46b-TOKEN-PAY-COMPLETE (CR-01; D-07: token links only): the single
   * place a customer-facing invoice URL is built. The operator's invoice
   * emails (send-email, reminder, resend-receipt in commerce.controller.ts)
   * use it directly (send-email through sendWithPublicInvoiceUrl, which
   * hands out the same link and removes one it wrote when the send did not
   * go out, R0-CMF4); the automated producers (overdue, due-soon and
   * payment-failed emails, KEY's invoice_sent, autopilot payment recovery)
   * go through automatedInvoiceUrl, which never mints a link for an invoice
   * whose links were all revoked or expired (V1-46b review SEC-V46B-1/2).
   * None of them emits a bare /pay/<invoiceId> URL any more.
   */
  async publicInvoiceUrl(invoiceId: string, businessId: string): Promise<string | null> {
    try {
      // FU-PAY-LINK-STATUS-GATE: a DRAFT is admitted (issuing) for the callers
      // that hand this link out as the invoice is issued (send-email, KEY's
      // commerce_send_invoice, the public booking create). The others (resend
      // receipt, the automated overdue, due-soon, payment-failed and recovery
      // emails) reach it as before, so one of them run for a DRAFT still gets
      // a link, as on main (not narrowed here). Any status the token pay page
      // does not take money for (PENDING, FAILED, FULLY_CREDITED) is a 409
      // thrown here.
      const link = await this.issuePaymentLink(invoiceId, businessId, undefined, true);
      return `${appUrl()}/public/invoice/${link.token}`;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      // Only the known "paid or voided" refusal is swallowed; the three callers
      // that match on this text are unchanged (R0-D3).
      if (!/paid or voided/i.test(msg)) throw err;
      const existing = await this.host.findAnyPaymentLink(invoiceId, businessId);
      return existing ? `${appUrl()}/public/invoice/${existing.token}` : null;
    }
  }

  /**
   * V1-46b review (SEC-V46B-1, SEC-V46B-2, CR-V46B-01): the customer invoice
   * URL for a message no operator asked for at that moment: the overdue,
   * due-soon and payment-failed emails (flow.listener), KEY's invoice_sent
   * (flow-orchestrator) and autopilot payment recovery (delegation-loop).
   *
   * It reuses the invoice's live link, and mints one only for an invoice that
   * has never had a link of its own tenant (publicInvoiceUrl). When every link
   * the invoice has is revoked or past its expiry it answers null: the
   * message goes without a pay button. Minting there would undo the
   * operator's revocation or expiry with a link that never expires and mail
   * the new token (the bare-id routes stay closed either way: D-379),
   * and an anonymous WiPay failure callback (payment.failed) could trigger
   * it. Only the operator's own send-email, reminder and payment-link routes
   * issue a new link for such an invoice (publicInvoiceUrl).
   */
  async automatedInvoiceUrl(invoiceId: string, businessId: string): Promise<string | null> {
    const links = await this.host.prisma.client.paymentLink.findMany({
      where: { invoiceId, businessId },
      select: { active: true, expiresAt: true },
    });
    const now = new Date();
    if (links.length > 0 && !links.some((l) => l.active && (!l.expiresAt || l.expiresAt > now))) return null;
    return this.host.publicInvoiceUrl(invoiceId, businessId);
  }

  /**
   * R0-CMF4-SEND-EMAIL-ORDER (COST-LEDGER-001 section 7 item 3): the
   * operator's invoice send-email, with the pay link publicInvoiceUrl would
   * hand out (D-07), where a send the provider did not accept leaves no new
   * PaymentLink row. `send` gets the URL to put in the message and resolves
   * once the provider accepted it.
   *
   * - The invoice has a live link (or is PAID or VOID, or unknown):
   *   publicInvoiceUrl, unchanged. It reuses that link (a live pre-V1-48
   *   token is still rotated before it goes out, ST-V48-1), surfaces the
   *   latest one, or throws its 404. No row is created, so a failed send
   *   leaves no new one.
   * - It has none: the row is written before the send, with the pending
   *   expiry PENDING_SEND_EXPIRY (R0-CMF4 review SEC-CMF4-3). It is live, so
   *   any request made while the message is with the provider (a second
   *   send-email, a reminder, POST payment-link, an automated email) hands
   *   out this one link instead of writing another, and reissueLink clears
   *   the pending expiry when it does. An accepted send clears it too
   *   (expiresAt null: exactly one live link, the one the message carries;
   *   a resend reuses it). A refused (503) or failed send deletes the row
   *   only while it is still pending and active, so it leaves no new
   *   PaymentLink unless another request handed the link out meanwhile
   *   (then it is that request's link too) or the operator revoked it.
   */
  async sendWithPublicInvoiceUrl<T>(
    invoiceId: string,
    businessId: string,
    send: (paymentUrl: string | null) => Promise<T>,
  ): Promise<T> {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      select: { status: true },
    });
    const mintable = !!invoice && invoice.status !== 'PAID' && invoice.status !== 'VOID';
    // FU-PAY-LINK-STATUS-GATE: an invoice in a status the token pay page does
    // not take money for (PENDING, FAILED, FULLY_CREDITED, any status added
    // later) is refused before a link row is
    // read, written or rotated and before the message is sent. A DRAFT is
    // admitted: this send issues it (the controller then moves it to SENT).
    if (mintable) (this.host.constructor as typeof CommerceService).assertPayLinkStatus(invoice.status, true);
    const live = mintable
      ? await this.host.prisma.client.paymentLink.findFirst({
          where: { invoiceId, businessId, ...(this.host.constructor as typeof CommerceService).liveLinkWhere() },
          select: { id: true },
        })
      : null;
    if (!mintable || live) return send(await this.host.publicInvoiceUrl(invoiceId, businessId));

    const link = await this.host.prisma.client.paymentLink.create({
      data: { invoiceId, businessId, token: (this.host.constructor as typeof CommerceService).newPaymentLinkToken(), expiresAt: (this.host.constructor as typeof CommerceService).PENDING_SEND_EXPIRY },
    });
    const pending = { id: link.id, expiresAt: (this.host.constructor as typeof CommerceService).PENDING_SEND_EXPIRY };
    let result: T;
    try {
      result = await send(`${appUrl()}/public/invoice/${link.token}`);
    } catch (err) {
      await this.host.prisma.client.paymentLink.deleteMany({ where: { ...pending, active: true } });
      throw err;
    }
    await this.host.prisma.client.paymentLink.updateMany({ where: pending, data: { expiresAt: null } });
    return result;
  }

  /**
   * An existing link about to be handed out again (POST .../payment-link,
   * send, reminder, resend, receipt), with `expiresAt` applied when given.
   *
   * ST-V48-1: a live link (active, not past its expiry) whose token is still a
   * pre-V1-48 cuid gets a crypto-random token in place, so no path keeps
   * re-issuing the guessable credential. The row (id, createdAt, expiry) is
   * kept and only the token changes: the cuid URL in an earlier email then
   * answers as unknown, and the message being sent carries the new one. The
   * swap is a compare-and-set on the old token, so of two concurrent callers
   * one rotates and the other reads that row back: both hand out one token.
   * A dead link and a token of any other shape are left as they are; the
   * customer view never rotates (it would break the URL being opened).
   *
   * R0-CMF4 review (SEC-CMF4-3): a live link whose send-email is still with
   * the provider (PENDING_SEND_EXPIRY) is claimed first: its pending expiry
   * is cleared, so a send that fails afterwards no longer removes the link
   * this caller hands out. It is read back; if that send already removed it,
   * the 409 asks the caller to try again rather than hand out a dead link.
   * FU-KEY-INVOICE-EMAIL-PAY-LINK (D-248, D-134): thrown as
   * RetryableConflictException (identical HTTP 409 status/body) so KEY's plan
   * queue and automated callers retry boundedly instead of sending a
   * button-less invoice email.
   */
   async reissueLink<T extends { id: string; token: string; active: boolean; expiresAt: Date | null }>(
    link: T,
    expiresAt?: Date,
  ) {
    if (link.active && link.expiresAt?.getTime() === (this.host.constructor as typeof CommerceService).PENDING_SEND_EXPIRY.getTime()) {
      await this.host.prisma.client.paymentLink.updateMany({
        where: { id: link.id, expiresAt: (this.host.constructor as typeof CommerceService).PENDING_SEND_EXPIRY },
        data: { expiresAt: null },
      });
      const claimed = await this.host.prisma.client.paymentLink.findUnique({ where: { id: link.id } });
      if (!claimed) throw new RetryableConflictException('The pay link was withdrawn while it was being handed out; try again.');
      link = { ...link, ...claimed };
    }
    const live = link.active && (!link.expiresAt || link.expiresAt > new Date());
    if (!live || !(this.host.constructor as typeof CommerceService).LEGACY_LINK_TOKEN.test(link.token)) {
      if (!expiresAt) return link;
      return this.host.prisma.client.paymentLink.update({ where: { id: link.id }, data: { expiresAt } });
    }
    const swapped = await this.host.prisma.client.paymentLink.updateMany({
      where: { id: link.id, token: link.token },
      data: { token: (this.host.constructor as typeof CommerceService).newPaymentLinkToken(), ...(expiresAt ? { expiresAt } : {}) },
    });
    if (swapped.count === 0 && expiresAt) {
      // A concurrent caller rotated it first; this caller's expiry still applies.
      return this.host.prisma.client.paymentLink.update({ where: { id: link.id }, data: { expiresAt } });
    }
    return this.host.prisma.client.paymentLink.findUniqueOrThrow({ where: { id: link.id } });
  }

  /**
   * One active link per invoice, reused. V1-48 (M34): a reusable link is
   * active and not past its expiry; an active link that has expired is never
   * handed out again (the customer would get a dead link), and a fresh one is
   * minted. A new `expiresInDays` is applied to the reused link, keeping its
   * token so links already sent keep working until the new expiry, unless
   * that token is a pre-V1-48 cuid, which is rotated (reissueLink, ST-V48-1).
   */
  async createPaymentLink(invoiceId: string, businessId: string, expiresInDays?: number) {
    return this.issuePaymentLink(invoiceId, businessId, expiresInDays, false);
  }

  /**
   * FU-PAY-LINK-STATUS-GATE (D-256, D-248): a pay link is minted, or a live one
   * handed out again (and rotated or given a new expiry), only for an invoice
   * in INTENT_PAYABLE_STATUSES, the statuses the token pay page shows and takes
   * money for. This is the share list, not the owed set: D-256 counts PENDING
   * as owed in every owed figure, and keeps share lists apart, so a PENDING
   * invoice gets no link here (the pay page would not open it either). `issuing` also admits a DRAFT, for the callers
   * that hand the link to the customer as the invoice is issued
   * (publicInvoiceUrl: the operator's send-email, which then moves it to SENT,
   * KEY's commerce_send_invoice, the public booking create). POST
   * .../payment-link is not one of them. Every other status, including one
   * added later, is refused here before a link row is read, written or
   * rotated; the 409 names the status only. PAID and VOID keep their own
   * refusal and text, which three callers match on (R0-D3). Another tenant's
   * id is the 404 of an unknown one, whatever its status.
   */
   async issuePaymentLink(invoiceId: string, businessId: string, expiresInDays: number | undefined, issuing: boolean) {
    const expiresAt = (this.host.constructor as typeof CommerceService).paymentLinkExpiry(expiresInDays);
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID' || invoice.status === 'VOID') {
      // R0-D3: a state guard is a 409, not a 500. The three callers that
      // swallow this refusal match on the message text, which is unchanged.
      throw new ConflictException('Cannot create payment link for a paid or voided invoice');
    }
    (this.host.constructor as typeof CommerceService).assertPayLinkStatus(invoice.status, issuing);

    const existing = await this.host.prisma.client.paymentLink.findFirst({
      where: { invoiceId, businessId, ...(this.host.constructor as typeof CommerceService).liveLinkWhere() },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return this.reissueLink(existing, expiresAt);

    return this.host.prisma.client.paymentLink.create({
      data: { invoiceId, businessId, token: (this.host.constructor as typeof CommerceService).newPaymentLinkToken(), expiresAt: expiresAt ?? null },
    });
  }

  /**
   * V1-INVOICE-SHARE-DOORS (FU-L-062; RND-D 3.8, journey E7): the receipt
   * link of a PAID invoice. The invoice's newest live link is handed out
   * again (a live legacy cuid token is rotated first, as every hand-out does:
   * reissueLink); only when it has none is one written, with no expiry. A
   * link of a PAID invoice is not a pay link: the token pay routes refuse PAID
   * (recordPublicPaymentIntent 409, the payments gate assertInvoicePayable),
   * so D-256 holds; the customer's /public/invoice/<token> opens the receipt.
   * It takes no money only while the invoice stays PAID: a refund that
   * reopens it (PARTIALLY_PAID, or SENT once all is refunded) makes the same
   * token payable for the balance, as the invoice's older pay link would be.
   * Every other status is a 409 naming the status alone (a pay link is
   * issuePaymentLink's); an unknown, deleted or other tenant's id the 404 of
   * an unknown one. The answer is the token and its expiry, no row ids.
   */
  async issueReceiptLink(invoiceId: string, businessId: string): Promise<{ token: string; expiresAt: Date | null }> {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      select: { status: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status !== 'PAID') {
      throw new ConflictException(`A receipt link is only issued for a paid invoice; this invoice is ${invoice.status}`);
    }
    const existing = await this.host.prisma.client.paymentLink.findFirst({
      where: { invoiceId, businessId, ...(this.host.constructor as typeof CommerceService).liveLinkWhere() },
      orderBy: { createdAt: 'desc' },
    });
    const link = existing
      ? await this.reissueLink(existing)
      : await this.host.prisma.client.paymentLink.create({
          data: { invoiceId, businessId, token: (this.host.constructor as typeof CommerceService).newPaymentLinkToken(), expiresAt: null },
        });
    return { token: link.token, expiresAt: link.expiresAt };
  }

  /**
   * V1-48-PUBLIC-TOKEN-VIEW (CF-18): paid and remaining for the public token
   * view, so the customer's link shows what has arrived and what is still
   * owed. The figures are computeBalance's `paid` and `remaining`, the same
   * the bare-id projection and the status route serve, over this invoice's
   * Payment rows of its own tenant: Payment sits outside the tenant
   * extension and has no FK to Business (M31), so a row carrying another
   * tenant's businessId is not this invoice's money. No row, reference or
   * amount per payment leaves here. `paidAt` only when the invoice is PAID.
   *
   * V1-29: a refund is a separate negative row (D-14), so `amountDue` is
   * total - net. FOLLOW3-A4-PUBLIC-PAID-NET (CR-29b-1): `amountPaid` is the
   * net received, max(0, balanceOfStoredRows(...).net), the figure the public
   * receipt states beside it on /public/invoice/[token] and the pay page and
   * the status poll serve. It was computeBalance's gross `paid`: 60 + 40 paid
   * with the 40 refunded showed "Paid 100" beside the receipt's "Received 60".
   */
  async getPaymentLinkBalance(invoiceId: string, businessId: string) {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId },
      select: {
        status: true,
        total: true,
        currency: true,
        paidAt: true,
        payments: { where: { businessId }, select: { amount: true, status: true } },
      },
    });
    if (!invoice) return null;
    // W4-CREDIT-AWARE-READERS (CR-V44-1; D-13, D-75, D-78): `amountDue` is
    // net of the invoice's own APPLIED credit notes, as the share gate admits a
    // PARTIALLY_CREDITED invoice (getInvoiceWithBusiness).
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, {
      id: invoiceId,
      businessId,
      status: invoice.status,
    });
    const balance = creditAwareBalance(balanceOfStoredRows(Number(invoice.total), invoice.payments, invoice.currency), credited);
    return {
      amountPaid: Math.max(0, balance.net),
      amountDue: balance.remaining,
      paidAt: invoice.status === 'PAID' ? invoice.paidAt ?? null : null,
    };
  }

  async getPaymentLinkByToken(token: string) {
    const link = await this.host.prisma.client.paymentLink.findUnique({
      where: { token },
      select: {
        id: true,
        token: true,
        active: true,
        expiresAt: true,
        invoiceId: true,
        businessId: true,
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            total: true,
            currency: true,
            status: true,
            businessId: true,
          },
        },
      },
    });
    if (!link || !link.active) return null;
    if (link.expiresAt && link.expiresAt < new Date()) return null;
    // V1-48 (M31): nothing ties a link's businessId to its invoice's, so a
    // link row of another tenant would open this invoice. It reads as unknown.
    const { businessId: invoiceBusinessId, ...invoice } = link.invoice;
    if (invoiceBusinessId !== link.businessId) return null;
    return { ...link, invoice };
  }

  /**
   * V1-46-PUB-PAY-LINK-TOKEN-GATE (M34, D-07: token links only, the bare-id
   * pay page is retired): the customer pay page's read, keyed by the pay-link
   * token. The projection is `getInvoicePublicView`, the one the bare-id
   * public read serves an anonymous caller (KF-REVENUE-AUTH-PROJECTION-001),
   * so the token page renders what the retired /pay/:invoiceId page rendered
   * and discloses nothing more. A link that is unknown, inactive, expired or
   * of another tenant, and an invoice the projection does not share (DRAFT,
   * VOID, FAILED, PENDING, deleted), read as absent.
   *
   * V1-46b-TOKEN-PAY-COMPLETE (review ST-1, TG-16): the read no longer
   * carries the invoice `id`. The page needed it only for the provider
   * checkouts, the gateway list and the PayPal capture, which are now keyed
   * by the token too (payments.controller.ts, public/invoice-link/:token/...),
   * so no JSON answer of the pay page or its token routes carries the id; the
   * bare-id routes open to no anonymous or non-member caller at all
   * (D-379, isBareIdAccessOpen). `businessId` stays: the tenant key is public
   * and the page's presence tracker reads it.
   *
   * Review SEC-V46B-4: this is not "the customer never learns the id". A
   * WiPay checkout hands it to WiPay as `order_id` (WiPay's hosted page and
   * callback are keyed by it), so it is in the WiPay redirect and comes back
   * on the return URL. Holding it gives nothing after the link is revoked or
   * expires: the bare-id routes answer 404 and no automated producer mints a
   * new link (automatedInvoiceUrl). The unsigned WiPay callback keyed by it is
   * TG-22 (M35, V1-05).
   */
  async getPayPageByToken(token: string) {
    const link = await this.host.getPaymentLinkByToken(token);
    if (!link) return null;
    const view = await this.host.getInvoicePublicView(link.invoiceId);
    if (!view || view.businessId !== link.businessId) return null;
    const projection: Omit<NonNullable<typeof view>, 'id'> & { id?: string } = { ...view };
    delete projection.id;
    return projection;
  }

  /**
   * V1-46 (M34): the customer's payment intent, keyed by the pay-link token.
   * The link is resolved before anything else, so a deactivated or expired
   * link answers 404 whatever the body says; behind a live link the intent is
   * exactly the R0-22 contract of `recordPublicPaymentIntent` (one PENDING
   * row on the invoice's own tenant, no status change, no posting). The 404
   * is the same body that method gives a non-payable invoice.
   */
  async recordPaymentIntentByToken(token: string, method: string, amount?: unknown) {
    const link = await this.host.getPaymentLinkByToken(token);
    if (!link) throw new NotFoundException('Invoice not found');
    return this.host.recordPublicPaymentIntent(link.invoiceId, method, amount);
  }

  async listPaymentLinks(businessId: string) {
    return this.host.prisma.client.paymentLink.findMany({
      where: { businessId, active: true },
      include: { invoice: { select: { id: true, invoiceNumber: true, total: true, currency: true, status: true, contact: { select: { firstName: true, lastName: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deactivatePaymentLink(id: string, businessId: string) {
    return this.host.prisma.client.paymentLink.updateMany({
      where: { id, businessId },
      data: { active: false },
    });
  }

  /**
   * CLAIM-LOOP (V1-65, P76): list active pending customer offline payment claims
   * for a business, collapsed to one invoice-level claim per invoice (matching
   * PI-05 where multiple methods may hold separate PENDING rows on one invoice).
   */
  async listPaymentClaims(businessId: string) {
    const pendingRows = await this.host.prisma.client.payment.findMany({
      where: {
        businessId,
        status: 'PENDING',
        provider: { in: [...(this.host.constructor as typeof CommerceService).OFFLINE_CLAIM_METHODS] },
        providerPaymentId: { startsWith: 'manual_' },
        invoice: {
          businessId,
          deletedAt: null,
          status: { in: [...(this.host.constructor as typeof CommerceService).INTENT_PAYABLE_STATUSES] as InvoiceStatus[] },
        },
      },
      select: {
        id: true,
        invoiceId: true,
        amount: true,
        currency: true,
        method: true,
        provider: true,
        providerPaymentId: true,
        reference: true,
        createdAt: true,
        invoice: {
          select: {
            id: true,
            contactId: true,
            invoiceNumber: true,
            status: true,
            total: true,
            currency: true,
            contact: { select: { firstName: true, lastName: true } },
            payments: { where: { businessId }, select: { amount: true, status: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    // Deduplicate to one claim per invoice (most recent pending offline intent row).
    const byInvoice = new Map<string, (typeof pendingRows)[number]>();
    for (const row of pendingRows) {
      if (!(this.host.constructor as typeof CommerceService).isOfflineClaimRow(row)) continue;
      if (!byInvoice.has(row.invoiceId)) {
        byInvoice.set(row.invoiceId, row);
      }
    }

    const claims: Array<{
      id: string;
      invoiceId: string;
      invoiceNumber: string;
      method: string;
      amount: number;
      declaredAmount: number;
      remaining: number;
      currency: string;
      contactId: string | null;
      customerName: string | null;
      reference: string | null;
      createdAt: string;
    }> = [];

    for (const row of byInvoice.values()) {
      const inv = row.invoice;
      const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, {
        id: inv.id,
        businessId,
        status: inv.status,
      });
      const balance = creditAwareBalance(
        balanceOfStoredRows(Number(inv.total), inv.payments, inv.currency),
        credited,
      );
      const remaining = Math.min(balance.remaining, balance.total);
      if (remaining <= 0) continue;

      const declaredAmount = Number(row.amount ?? 0);
      const amount = declaredAmount > 0 ? Math.min(declaredAmount, remaining) : remaining;
      const customerName =
        [inv.contact?.firstName, inv.contact?.lastName].filter(Boolean).join(' ').trim() || null;

      claims.push({
        id: row.id,
        invoiceId: row.invoiceId,
        invoiceNumber: inv.invoiceNumber,
        method: row.method ?? row.provider,
        amount,
        declaredAmount,
        remaining,
        currency: row.currency || inv.currency || 'TTD',
        contactId: inv.contactId ?? null,
        customerName,
        reference: row.reference ?? null,
        createdAt: row.createdAt.toISOString(),
      });
    }

    return claims;
  }

  /**
   * CLAIM-LOOP (V1-65, P76): confirm a pending customer payment claim by
   * recording the payment through `recordPayment` with `claim-confirm:<id>` as
   * the idempotency key and retiring all pending offline intent rows for that
   * invoice to `CONFIRMED`. A second confirm on the same claim id replays
   * idempotently without writing new payment/ledger rows or emitting events.
   */
  async confirmPaymentClaim(
    claimId: string,
    businessId: string,
    actorId: string | null,
    input: { amount?: unknown; reference?: string; notes?: string } = {},
  ) {
    let explicitAmount: number | undefined;
    if (input.amount !== undefined) {
      if (typeof input.amount !== 'number' || !Number.isFinite(input.amount)) {
        throw new BadRequestException('Payment amount must be a number');
      }
      if (input.amount <= 0) {
        throw new BadRequestException('Payment amount must be positive');
      }
      explicitAmount = roundMoney(input.amount);
      if (explicitAmount < 0.01) {
        throw new BadRequestException('Payment amount must be at least 0.01');
      }
    }

    const claim = await this.host.prisma.client.payment.findFirst({
      where: { id: claimId, businessId },
      select: {
        id: true,
        invoiceId: true,
        businessId: true,
        amount: true,
        currency: true,
        status: true,
        provider: true,
        method: true,
        providerPaymentId: true,
        reference: true,
        notes: true,
      },
    });
    if (!claim || !(this.host.constructor as typeof CommerceService).isOfflineClaimRow(claim)) {
      throw new NotFoundException('Payment claim not found');
    }

    const idempotencyKey = `claim-confirm:${claim.id}`;
    const keyed = (this.host.constructor as typeof CommerceService).manualProviderPaymentId(
      claim.invoiceId,
      { amount: explicitAmount ?? Number(claim.amount ?? 0), idempotencyKey },
      false,
    );

    // Idempotent replay: if this exact claim was already confirmed, return the
    // recorded payment without touching the ledger or emitting any event.
    if (claim.status === 'CONFIRMED') {
      const existingPayment = await this.host.findRecordedPayment(keyed.value, businessId, claim.invoiceId);
      if (existingPayment) {
        const replayed = await this.replayRecordedPayment(
          existingPayment,
          claim.invoiceId,
          explicitAmount ?? Number(existingPayment.amount),
          'key',
        );
        return { ...replayed, claimId: claim.id, idempotentReplay: true };
      }
      throw new ConflictException('This payment claim was already confirmed');
    }
    if (claim.status !== 'PENDING') {
      throw new ConflictException(`This payment claim was already ${claim.status.toLowerCase()}`);
    }

    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: claim.invoiceId, businessId, deletedAt: null },
      select: {
        id: true,
        status: true,
        total: true,
        currency: true,
        payments: { where: { businessId }, select: { amount: true, status: true } },
      },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, {
      id: invoice.id,
      businessId,
      status: invoice.status,
    });
    const balance = creditAwareBalance(
      balanceOfStoredRows(Number(invoice.total), invoice.payments, invoice.currency),
      credited,
    );
    const remaining = Math.min(balance.remaining, balance.total);
    if (remaining <= 0) {
      throw new ConflictException('Invoice is already paid');
    }

    let confirmAmount: number;
    if (explicitAmount !== undefined) {
      if (explicitAmount > remaining) {
        throw new BadRequestException(
          `Confirmed amount (${explicitAmount.toFixed(2)}) cannot exceed remaining balance (${remaining.toFixed(2)})`,
        );
      }
      confirmAmount = explicitAmount;
    } else {
      const declaredAmount = Number(claim.amount ?? 0);
      confirmAmount = declaredAmount > 0 ? Math.min(declaredAmount, remaining) : remaining;
    }

    const recorded = await this.host.recordPayment(
      claim.invoiceId,
      businessId,
      {
        amount: confirmAmount,
        method: (claim.method || claim.provider || 'bank_transfer').toUpperCase(),
        reference: typeof input.reference === 'string' && input.reference.trim() ? input.reference.trim() : claim.reference ?? undefined,
        notes: typeof input.notes === 'string' && input.notes.trim() ? input.notes.trim() : claim.notes ?? undefined,
        idempotencyKey,
      },
      { actorId, claimId: claim.id },
    );

    return {
      ...recorded,
      claimId: claim.id,
      idempotentReplay: Boolean((recorded as { idempotentReplay?: boolean }).idempotentReplay),
    };
  }
}
