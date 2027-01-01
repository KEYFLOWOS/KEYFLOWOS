import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Booking, BookingStatus, Invoice, Prisma } from '@prisma/client';
import { BookingCompletedPayload, BookingInvoiceCreatedPayload, BookingNoShowPayload } from '../../../core/event-bus/events.types';
import { WORK_OBLIGATION_RAISED, WORK_OBLIGATION_SETTLED, type ObligationRaisedPayload, type ObligationSettledPayload } from '@keyflow/shared';
import { normalizeCurrency } from '../../finance/posting.service';
import { assertBookingStatusTransition, type NativeBookingStatus } from '../booking-lifecycle-machine';
import { getTenantContext } from '../../../core/tenant/tenant-context';
import { DERIVATION_TX_TIMEOUT_MS, depositPosition, derivePaymentStatus, readSettlementInvoices, settlementInvoiceSelect, toCents } from '../booking-payment-status.listener';
import { CANCEL_INITIATORS, CancelInitiator } from '../dto/update-booking-status.dto';
import type { BookingsService } from '../bookings.service';
import { REBOOK_AFTER_DAYS, type RebookableBooking, type PrismaTx, SLOT_CLAIM_TX_OPTIONS, FINAL_INVOICE_LOCK_NAMESPACE, DEPOSIT_FORFEITED, depositCurrencyMismatch, type FinalInvoiceOutcome, type CompletionInvoicing, type DepositForfeit } from './bookings-service.helpers';

export class BookingsLifecycleInvoicingDelegate {
  constructor(private readonly host: BookingsService) {}

  /**
   * A finished appointment is a rebook this business owes the client.
   *
   * The first producer on the obligation contract, and chosen because it is the
   * most ordinary thing a small business forgets: the cut is done, the client
   * is happy, and nobody books the next one. A salon's rebook and an
   * accountant's VAT return are the same row on the same clock, and this is the
   * cheap half of proving that.
   *
   * REBOOK_AFTER_DAYS is hard-coded, and that is a deliberate, temporary lie
   * about how this should work. The right source is the genome — a barber's
   * interval is three weeks, a dentist's is six months, and the business itself
   * knows which it is. Until BusinessGenome carries a default clock, 42 days is
   * a stated placeholder rather than a silent one.
   *
   * Fire-and-forget: emit() on EventEmitter2 is synchronous dispatch to
   * listeners that return promises nobody awaits, so a slow or failing listener
   * cannot make marking a booking complete fail. The listener owns its own
   * errors; see obligation.listener.ts.
   */
   raiseRebookObligation(businessId: string, booking: RebookableBooking): void {
    if (!booking.contactId) return;

    const completedAt = booking.endTime ?? booking.startTime ?? new Date();
    const dueAt = new Date(completedAt.getTime() + REBOOK_AFTER_DAYS * 24 * 60 * 60 * 1000);
    // Contact has firstName/lastName, no `name`. Falling back to a generic
    // noun rather than rendering "Rebook null" or "Rebook undefined".
    const label = [booking.contact?.firstName, booking.contact?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    const who = label || 'this client';
    const what = booking.service?.name?.trim();

    const payload: ObligationRaisedPayload = {
      businessId,
      // The five-tuple. sourceId is the BOOKING, not the contact: a rebook is
      // owed once per completed appointment, and keying on the contact would
      // make every visit overwrite the last one's obligation.
      sourceModule: 'bookings',
      sourceType: 'booking',
      sourceId: booking.id,
      actionType: 'REBOOK',
      title: what ? `Rebook ${who} for ${what}` : `Rebook ${who}`,
      description: `Their last appointment completed ${completedAt.toISOString().slice(0, 10)}.`,
      category: 'SALES',
      dueAt,
      owedToType: 'CONTACT',
      owedToId: booking.contactId,
      owedToLabel: label || null,
      contactId: booking.contactId,
      entityType: 'booking',
      entityId: booking.id,
      priority: 55,
    };

    this.host.events.emit(WORK_OBLIGATION_RAISED, payload);
  }

  /**
   * A new booking for this client settles the rebook we owed them.
   *
   * The other half of `raiseRebookObligation`, and without it the loop never
   * closes: a completed appointment raises a REBOOK keyed on THAT appointment's
   * id, and this booking has no idea which prior appointment it fulfils — only
   * who it is for. So it settles BY PARTY. See ObligationSettledPayload.
   *
   * Missing until an audit found it. The listener existed with no emitter,
   * which made it a dead listener, and the visible symptom would have been a
   * "due this week" list slowly filling with rebooks that had already happened.
   */
   settleRebookObligation(businessId: string, contactId: string | null, bookingId: string): void {
    if (!contactId) return;
    const payload: ObligationSettledPayload = {
      businessId,
      actionType: 'REBOOK',
      owedToId: contactId,
      dischargeRef: `booking:${bookingId}`,
    };
    this.host.events.emit(WORK_OBLIGATION_SETTLED, payload);
  }

  /**
   * V1-84 (CR-V28-4, D-65): `cancelledBy` says who cancelled, and only a
   * CUSTOMER cancel forfeits a paid deposit (D-26). It defaults to BUSINESS, so
   * KEY bookings_cancel_booking, undo, saga compensation and the cortex
   * adapter, which call with three arguments, never forfeit. The operator
   * status route passes CUSTOMER when its body names no initiator (D-65).
   * FOLLOW3-D18 review: the cancel that moves the booking into CANCELLED
   * decides; a re-cancel forfeits nothing and records nothing new.
   */
  async updateBookingStatus(
    businessId: string,
    bookingId: string,
    status: BookingStatus,
    cancelledBy: CancelInitiator = 'BUSINESS',
  ) {
    if (!CANCEL_INITIATORS.includes(cancelledBy)) {
      throw new BadRequestException(`Invalid cancelledBy. Must be one of: ${CANCEL_INITIATORS.join(', ')}`);
    }
    const booking = await this.host.prisma.client.booking.findFirst({
      where: { id: bookingId, businessId, deletedAt: null },
    });
    if (!booking) {
      const { NotFoundException } = await import('@nestjs/common');
      throw new NotFoundException('Booking not found');
    }
    const allowed: BookingStatus[] = ['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'];
    if (!allowed.includes(status)) {
      const { BadRequestException } = await import('@nestjs/common');
      throw new BadRequestException(
        'Invalid status. Must be one of: PENDING, CONFIRMED, CANCELLED, COMPLETED, NO_SHOW',
      );
    }
    // U01 (Engine E01): enforce legal booking lifecycle transitions before any write.
    assertBookingStatusTransition(booking.status, status as NativeBookingStatus);
    // V1-16: back from CANCELLED or NO_SHOW, the booking takes its slot again,
    // through the claim (writeBookingStatus).
    // FOLLOW3-D18 review (SEC-D18-1, CR-D18-1): the cancel that moves the
    // booking into CANCELLED decides it. The write is conditional on the row
    // not being CANCELLED yet, so of two cancels (a KEY, undo or compensation
    // cancel and an operator's from a stale drawer) exactly one enters; the
    // other, and any cancel of a booking already CANCELLED, is a re-cancel: it
    // forfeits nothing and records nothing new (no booking.cancelled row or
    // event), whoever it names. A re-cancel turned a business cancel, which
    // keeps the deposit, into a customer forfeit.
    let entersCancelled = status === 'CANCELLED';
    const write = (db: Pick<PrismaTx, 'booking'>, where: Prisma.BookingWhereUniqueInput) =>
      db.booking.update({
        where: entersCancelled ? { ...where, status: { not: 'CANCELLED' } } : where,
        data: { status },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          service: { select: { id: true, name: true, duration: true, price: true } },
          staff: { select: { id: true, name: true } },
        },
      });
    let updated: Awaited<ReturnType<typeof write>>;
    try {
      updated = await this.host.writeBookingStatus(booking, status, write);
    } catch (err) {
      // P2025: the booking is CANCELLED already (read so, or cancelled meanwhile).
      if (!entersCancelled || (err as { code?: unknown } | null)?.code !== 'P2025') throw err;
      entersCancelled = false;
      updated = await this.host.writeBookingStatus(booking, status, write);
    }

    // D-26: a cancel after the deposit was paid forfeits it, recorded on the
    // booking. A booking brought back from CANCELLED takes the status its
    // invoices state again (V1-28 review, SEC-V28-3): DEPOSIT_PAID only while
    // the deposit still holds money; one refunded meanwhile leaves UNPAID.
    // Trial-N (N2-SEC): the reinstatement is read from the row as written, not
    // from the status read before the write: a cancel that committed between
    // that read and this write (its forfeit included) left a live booking
    // DEPOSIT_FORFEITED, which no invoice.paid could advance. It is written
    // only while the booking is still not CANCELLED.
    // Trial-N round 2 (recheck F4): the reinstatement reads the invoices and
    // writes the status in one transaction under the booking row lock (FOR NO
    // KEY UPDATE, the lock BookingPaymentStatusListener's derivations take,
    // RC-DEP-3). Read without it, a refund and its re-derivation could land
    // between the read and the write: the re-derivation found the booking still
    // DEPOSIT_FORFEITED (never overwritten) and wrote nothing, then this wrote
    // DEPOSIT_PAID with nothing held. Under the lock, that re-derivation waits
    // for this write and re-derives the booking from the refunded deposit.
    // V1-84 (D-65): only a customer cancel forfeits; a business cancel keeps
    // what the deposit holds (DEPOSIT_PAID stays) and writes no forfeit row.
    // FOLLOW3-D18 review: and only the cancel that moved the booking into
    // CANCELLED; a re-cancel leaves what the first cancel decided.
    let depositForfeit: DepositForfeit | null = null;
    if (status === 'CANCELLED') {
      if (entersCancelled && cancelledBy === 'CUSTOMER') depositForfeit = await this.forfeitPaidDeposit(businessId, booking);
      if (depositForfeit) updated.paymentStatus = DEPOSIT_FORFEITED;
    } else if (updated.paymentStatus === DEPOSIT_FORFEITED) {
      const reinstated = await this.host.prisma.client.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${booking.id} AND business_id = ${businessId} FOR NO KEY UPDATE`;
          const derived = derivePaymentStatus(await readSettlementInvoices(tx, businessId, updated));
          const restored = await tx.booking.updateMany({
            where: { id: booking.id, businessId, paymentStatus: DEPOSIT_FORFEITED, status: { not: 'CANCELLED' } },
            data: { paymentStatus: derived },
          });
          return restored.count > 0 ? derived : null;
        },
        { timeout: DERIVATION_TX_TIMEOUT_MS },
      );
      if (reinstated) updated.paymentStatus = reinstated;
    }

    if (status === 'CONFIRMED' && booking.contactId) {
      this.host.events.emit('booking.confirmed', {
        booking: updated,
        contact: updated.contact ?? undefined,
        businessId,
        eventName: 'booking.confirmed',
      });
      await this.host.crm.logContactEvent({
        businessId,
        contactId: booking.contactId,
        type: 'booking.confirmed',
        data: { bookingId, status },
        actorType: 'USER',
        source: 'bookings',
      });
    }

    // V1-28 (CF-43): the invoicing outcome is part of the completion answer.
    // A failure leaves the booking COMPLETED and says so (invoiceError); it
    // was logged and swallowed, so the operator could not tell an invoiced
    // booking from one that was not.
    let invoicing: CompletionInvoicing | null = null;
    if (status === 'COMPLETED' && booking.contactId) {
      this.host.events.emit('booking.completed', {
        booking: updated,
        contact: updated.contact ?? undefined,
        businessId,
      } as BookingCompletedPayload);
      await this.host.crm.logContactEvent({
        businessId,
        contactId: booking.contactId,
        type: 'booking.completed',
        data: { bookingId, status, serviceName: updated.service?.name },
        actorType: 'USER',
        source: 'bookings',
      });
      this.raiseRebookObligation(businessId, updated);
      invoicing = await this.host.autoGenerateInvoiceForCompletedBooking(updated, businessId);
    }

    // FOLLOW3-D18 review: a re-cancel emits and records nothing (the customer
    // heard of the cancel once). The row names the member whose request
    // cancelled, or SYSTEM (SEC-D18-2): a BUSINESS cancel waives the forfeit,
    // and the row claimed a USER with no actor.
    if (status === 'CANCELLED' && entersCancelled && booking.contactId) {
      this.host.events.emit('booking.cancelled', {
        booking: updated,
        contact: updated.contact ?? undefined,
        businessId,
      });
      await this.host.crm.logContactEvent({
        businessId,
        contactId: booking.contactId,
        type: 'booking.cancelled',
        data: { bookingId, status, cancelledBy },
        ...this.requestActor(businessId),
        source: 'bookings',
      });
    }

    if (status === 'NO_SHOW' && booking.contactId) {
      const payload: BookingNoShowPayload = {
        booking: updated,
        contact: updated.contact ?? undefined,
        businessId,
        markedAt: new Date(),
      };
      // Single source of truth: the event-bus subscriber (BookingNoShowListener
      // + RevenueEventListener) owns timeline + notification side-effects for
      // no-shows. Do not write to the timeline directly here.
      this.host.events.emit('booking.no_show', payload);
    }

    if (invoicing) {
      return {
        ...updated,
        invoiceId: invoicing.invoiceId ?? updated.invoiceId,
        invoicing,
        invoiceError: invoicing.status === 'FAILED' ? invoicing.error : null,
        invoiceErrorCode: invoicing.status === 'FAILED' ? invoicing.code : null,
      };
    }
    if (status === 'CANCELLED') return { ...updated, depositForfeit };
    return updated;
  }

  /**
   * D-26: a deposit is forfeit when the customer cancels after paying it. The
   * forfeit is recorded on the booking (paymentStatus DEPOSIT_FORFEITED) and
   * on the contact's timeline; nothing moves automatically: the deposit
   * invoice keeps its status, and no refund, credit note or posting is
   * written. The owner may refund it by hand through the refund path (a
   * negative refund row, D-14). What was paid is read from the live deposit
   * invoice in the table, not from Booking.paymentStatus, so a booking whose
   * paymentStatus was never written (before V1-28) is covered too.
   * Cancelling again records nothing new (updateBookingStatus calls this only
   * for the cancel that moved the booking into CANCELLED).
   *
   * V1-28 review: what is forfeit is the money the live deposit (not VOID,
   * not deleted) holds, by the rule the booking's status is derived from
   * (depositPosition): all of a PAID deposit nothing was refunded on, the net
   * received on one that was refunded, whether D-14 left it PAID or reopened
   * it to PARTIALLY_PAID or SENT, and nothing on a deposit still owed. So a
   * deposit refunded in full forfeits nothing, and one refunded in part
   * forfeits what it still holds. The timeline row names who cancelled (SEC-V28-2): the authenticated member
   * whose request this is (TenantInterceptor's context for this business), or
   * SYSTEM for a caller with none; it claimed USER with no actor. V1-84: only
   * a customer cancel reaches this (updateBookingStatus's cancelledBy), so a
   * KEY tool, undo or compensation, which cancel for the business, never do.
   *
   * Trial-N (N2-SEC): the forfeit is written only while the booking is still
   * CANCELLED. A reinstatement that committed between the cancel's status
   * write and this one left a live booking DEPOSIT_FORFEITED; now nothing is
   * forfeit on it. The deposit's payment rows are its own tenant's (N1-SEC).
   *
   * Trial-N round 2 (recheck F3): what the deposit holds is read and the
   * forfeit written in one transaction under the deposit's invoice row lock
   * (FOR NO KEY UPDATE, the lock every payment and refund of the invoice takes
   * first: CommerceService.lockInvoiceForPayment, PaymentsService.lockInvoice,
   * the reconcile). The compare-and-set on paymentStatus did not cover the
   * deposit read: a full refund that committed between the read and the write
   * (its re-derivation having moved the booking to UNPAID) was forfeit, and a
   * forfeit is never re-derived (D-26). Under the lock a payment or refund of
   * the deposit is before the read (and seen) or after the forfeit commits (the
   * owner's refund of a forfeit deposit, which leaves it forfeit). The invoice
   * is locked before the booking row the write locks, the order a contact
   * merge takes them in (invoices, then bookings).
   */
   async forfeitPaidDeposit(
    businessId: string,
    booking: Pick<Booking, 'id' | 'contactId' | 'depositInvoiceId'>,
  ): Promise<DepositForfeit | null> {
    const depositInvoiceId = booking.depositInvoiceId;
    if (!depositInvoiceId) return null;
    const decided = await this.host.prisma.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${depositInvoiceId} AND business_id = ${businessId} FOR NO KEY UPDATE`;
        const deposit = await tx.invoice.findFirst({
          where: { id: depositInvoiceId, businessId, deletedAt: null, status: { not: 'VOID' } },
          select: settlementInvoiceSelect(businessId),
        });
        if (!deposit) return null;
        const { heldCents } = depositPosition(deposit);
        if (heldCents <= 0) return null;
        const forfeit: DepositForfeit = {
          depositInvoiceId: deposit.id,
          invoiceNumber: deposit.invoiceNumber,
          amount: heldCents / 100,
          currency: deposit.currency,
        };
        const recorded = await tx.booking.updateMany({
          where: { id: booking.id, businessId, status: 'CANCELLED', paymentStatus: { in: ['UNPAID', 'DEPOSIT_PAID'] } },
          data: { paymentStatus: DEPOSIT_FORFEITED },
        });
        if (recorded.count === 0) {
          const current = await tx.booking.findUnique({ where: { id: booking.id }, select: { status: true, paymentStatus: true } });
          return current?.status === 'CANCELLED' && current.paymentStatus === DEPOSIT_FORFEITED ? { forfeit, recorded: false } : null;
        }
        return { forfeit, recorded: true };
      },
      { timeout: DERIVATION_TX_TIMEOUT_MS },
    );
    if (!decided) return null;
    const { forfeit } = decided;
    if (!decided.recorded) return forfeit;
    if (booking.contactId) {
      await this.host.crm.logContactEvent({
        businessId,
        contactId: booking.contactId,
        type: 'booking.deposit_forfeited',
        data: { bookingId: booking.id, ...forfeit },
        ...this.requestActor(businessId),
        source: 'bookings',
      });
    }
    return forfeit;
  }

  /**
   * The actor of a write made on a member's request: the authenticated user
   * TenantInterceptor bound for this business; with no request context, or
   * one for another business, SYSTEM (the crm-import convention).
   */
   requestActor(businessId: string): { actorType: 'USER'; actorId: string } | { actorType: 'SYSTEM' } {
    const context = getTenantContext();
    const actorId = context?.businessId === businessId ? context.userId : undefined;
    return actorId ? { actorType: 'USER', actorId } : { actorType: 'SYSTEM' };
  }

  /**
   * Public version of the auto-invoice helper that powers the booking-detail
   * "Create invoice" button. Idempotent: if the booking already has an invoice,
   * returns it unchanged; otherwise creates one from the booking's service and
   * links it via `Booking.invoiceId`.
   */
  async createInvoiceFromBooking(businessId: string, bookingId: string) {
    const booking = await this.host.prisma.client.booking.findFirst({
      where: { id: bookingId, businessId, deletedAt: null },
      select: { id: true },
    });
    if (!booking) {
      throw new BadRequestException('Booking not found');
    }
    // V1-28 (CF-43): the same final invoice completion draws up, net of the
    // deposit; it billed the full price again.
    const outcome = await this.issueFinalInvoice(businessId, bookingId);
    if (outcome.status === 'NOT_REQUIRED') {
      throw new BadRequestException(outcome.reason);
    }
    return {
      invoiceId: outcome.invoiceId,
      invoiceNumber: outcome.invoiceNumber,
      alreadyExisted: outcome.status === 'EXISTING',
      amount: outcome.amount,
      depositInvoiceId: outcome.depositInvoiceId,
    };
  }

  /**
   * V1-28 (CF-43): the booking's final invoice, drawn up once. It bills the
   * service price less the booking's live deposit invoice (integer cents,
   * D-13), and its line names the deposit invoice, so deposit + final ==
   * price; it billed the full price again, so a 100 service with a 25 deposit
   * was billed 125. A deposit that covers the price leaves nothing to bill.
   *
   * Under the booking's advisory lock: the booking is re-read inside it, so of
   * two callers racing (two completions, or a completion and the Create-invoice
   * button) one draws the invoice up and the other finds it. The invoice is
   * created through CommerceService (its own connection, committed); if the
   * link to the booking then fails, that DRAFT is withdrawn. A number
   * collision is retried by CommerceService's allocator (V1-43, SEC-V28-1).
   * W4-A10c-FINAL-LINK-WINDOW (SEC-A10b-3, D-59/D-91): with a deposit, the
   * final's currency is re-read under its row lock before the link, and a
   * final switched before the link is refused (assertLinkedFinalKeepsDepositCurrency);
   * review CR-A10c-1: that lock is taken before the booking row the link
   * writes, the order a contact merge takes them in (invoices, then bookings).
   */
   async issueFinalInvoice(businessId: string, bookingId: string): Promise<FinalInvoiceOutcome> {
    const key = `${FINAL_INVOICE_LOCK_NAMESPACE}${bookingId}`;
    // Assigned inside the transaction callback; declared through a cast so
    // the compiler does not narrow them to their initial undefined.
    let drawn = undefined as string | undefined;
    let created = undefined as { invoice: Invoice; booking: Booking } | undefined;
    let outcome: FinalInvoiceOutcome;
    try {
      outcome = await this.host.prisma.client.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
        const booking = await tx.booking.findFirst({ where: { id: bookingId, businessId, deletedAt: null } });
        if (!booking) throw new NotFoundException('Booking not found');
        const live = booking.depositInvoiceId
          ? await tx.invoice.findFirst({
              where: { id: booking.depositInvoiceId, businessId, deletedAt: null, status: { not: 'VOID' } },
              select: settlementInvoiceSelect(businessId),
            })
          : null;
        // V1-28 review (SEC-V28-3, CR-V28-2): the deposit nets out what it
        // covers of the price, not its face total: a refunded deposit holds
        // nothing and a credited one bills less (depositPosition).
        const depositCents = live ? depositPosition(live).coversCents : 0;
        const deposit = depositCents > 0 ? live : null;
        const depositPart = { depositInvoiceId: deposit?.id ?? null, depositAmount: depositCents / 100 };

        if (booking.invoiceId) {
          const existing = await tx.invoice.findFirst({
            where: { id: booking.invoiceId, businessId },
            select: { id: true, invoiceNumber: true, total: true, currency: true, status: true, deletedAt: true },
          });
          if (existing) {
            // D-59 after the fact (review SEC-A10-1): a DRAFT deposit or a
            // DRAFT final may still have its currency PATCHed once the final
            // has netted the deposit, so the pairing is re-checked here and a
            // cross-currency netting is refused, never reported as drawn up.
            // Nothing is written; a VOID or withdrawn final nets nothing.
            if (deposit && existing.status !== 'VOID' && !existing.deletedAt) {
              const depositCurrency = normalizeCurrency(deposit.currency);
              const finalCurrency = normalizeCurrency(existing.currency);
              if (depositCurrency !== finalCurrency) {
                throw depositCurrencyMismatch(deposit, depositCurrency, finalCurrency, existing);
              }
            }
            return {
              status: 'EXISTING' as const,
              invoiceId: existing.id,
              invoiceNumber: existing.invoiceNumber,
              amount: toCents(Number(existing.total)) / 100,
              ...depositPart,
            };
          }
        }
        const notRequired = (reason: string): FinalInvoiceOutcome => ({ status: 'NOT_REQUIRED', invoiceId: null, reason, ...depositPart });
        if (!booking.contactId || !booking.serviceId) return notRequired('Booking is missing a contact or service');
        const service = await tx.service.findFirst({ where: { id: booking.serviceId, businessId, deletedAt: null } });
        if (!service) return notRequired('Booking is missing a contact or service');
        if (Number(service.price ?? 0) <= 0) return notRequired('Service has no price configured');
        // D-59 (FOLLOW3-A10): the final invoice is drawn up in the business
        // currency (createInvoiceForService, D-13); a deposit it would net in
        // another currency (a DRAFT deposit PATCHed to USD, or the business
        // currency changed since booking) is refused, nothing written.
        if (deposit) {
          const business = await tx.business.findUnique({ where: { id: businessId }, select: { currency: true } });
          const invoiceCurrency = normalizeCurrency(business?.currency) || 'TTD';
          const depositCurrency = normalizeCurrency(deposit.currency);
          if (depositCurrency !== invoiceCurrency) {
            throw depositCurrencyMismatch(deposit, depositCurrency, invoiceCurrency);
          }
        }
        const finalCents = toCents(Number(service.price)) - depositCents;
        if (finalCents <= 0) return notRequired('The deposit covers the price; there is no balance to invoice');

        const amount = finalCents / 100;
        const contactId = booking.contactId;
        const options = deposit
          ? { kind: 'FULL' as const, amountOverride: amount, descriptionSuffix: ` (balance after deposit ${deposit.invoiceNumber})` }
          : undefined;
        // V1-43 (D-15): numbered by CommerceService's allocator, which retries a
        // number collision itself (the SEC-V28-1 retry that lived here).
        const invoice = await this.host.commerce.createInvoiceForService(businessId, contactId, service, options);
        if (!invoice) throw new BadRequestException('Failed to create invoice');
        drawn = invoice.id;
        // W4-A10c-FINAL-LINK-WINDOW review (CR-A10c-1): the final's row lock is
        // taken before the booking row the link writes (invoices, then bookings).
        if (deposit) await this.assertLinkedFinalKeepsDepositCurrency(tx, businessId, deposit, invoice);
        await tx.booking.update({ where: { id: booking.id }, data: { invoiceId: invoice.id } });
        created = { invoice: invoice as unknown as Invoice, booking: { ...booking, invoiceId: invoice.id } };
        return {
          status: 'CREATED' as const,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          amount,
          ...depositPart,
        };
      }, SLOT_CLAIM_TX_OPTIONS);
    } catch (err) {
      await this.host.withdrawDraftInvoices(businessId, [drawn]);
      throw err;
    }
    if (created) {
      // Single source of truth: RevenueEventListener subscribes to
      // `booking.invoice_created` and writes the canonical
      // `invoice.from_booking` row on the contact timeline. Do NOT also
      // call this.crm.logContactEvent here — that would bypass the bus
      // and risk duplicate timeline rows.
      const payload: BookingInvoiceCreatedPayload = { ...created, businessId };
      this.host.events.emit('booking.invoice_created', payload);
    }
    return outcome;
  }

  /**
   * W4-A10c-FINAL-LINK-WINDOW (review SEC-A10b-3, D-59 as built per D-91,
   * D-13): the final invoice is created through CommerceService on its own
   * connection and committed before this transaction links it to the booking
   * (Booking.invoiceId). A currency PATCH of the final in that window finds no
   * booking to pair it with (assertDepositPairKeepsCurrency reads committed
   * links), so it is not refused, and completion linked a USD final netting a
   * TTD deposit. Before the link, the final's row is taken with the lock every
   * invoice edit takes first (FOR NO KEY UPDATE, lockInvoiceForPayment) and its
   * currency re-read under it; the lock is held until this transaction commits:
   *  - an edit that committed before reads here as switched, and one that
   *    holds the row (it read no pair) is waited for and read the same way:
   *    the pairing is refused (DEPOSIT_CURRENCY_MISMATCH), this transaction
   *    rolls back with nothing linked and the caller withdraws the drawn DRAFT;
   *  - an edit that comes after waits for this transaction to commit, then
   *    reads the link, takes the booking's final-invoice lock and is refused.
   * So no committed state pairs the deposit with a final in another currency.
   * Lock order (review CR-A10c-1): this runs before the booking update that
   * writes the link, so the final's row is locked before the booking's, the
   * order a contact merge takes them in (CrmService.mergeContacts repoints
   * invoices, then bookings) and forfeitPaidDeposit's. Linking first took the
   * booking row, then waited on the final's row a merge held, and the merge's
   * booking repoint then waited on the link: a deadlock. An edit of this new
   * final takes the final-invoice advisory lock only for a link it reads
   * committed, which this one is not until the commit, so it never waits on
   * the advisory lock this transaction holds while holding the final's row.
   */
   async assertLinkedFinalKeepsDepositCurrency(
    tx: PrismaTx,
    businessId: string,
    deposit: { id: string; invoiceNumber: string | null; currency: string | null },
    final: { id: string; invoiceNumber: string | null },
  ): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ currency: string | null }>>`
      SELECT currency FROM invoices WHERE id = ${final.id} AND business_id = ${businessId} FOR NO KEY UPDATE`;
    if (!rows[0]) throw new BadRequestException('Failed to create invoice');
    const depositCurrency = normalizeCurrency(deposit.currency);
    const finalCurrency = normalizeCurrency(rows[0].currency);
    if (depositCurrency !== finalCurrency) {
      throw depositCurrencyMismatch(deposit, depositCurrency, finalCurrency, final);
    }
  }

  async updateBookingNotes(businessId: string, bookingId: string, notes: string) {
    const booking = await this.host.prisma.client.booking.findFirst({
      where: { id: bookingId, businessId, deletedAt: null },
    });
    if (!booking) {
      throw new BadRequestException('Booking not found');
    }
    return this.host.prisma.client.booking.update({
      where: { id: bookingId },
      data: { notes: notes || null },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        service: { select: { id: true, name: true, duration: true, price: true, bufferMins: true, leadTimeMins: true } },
        staff: { select: { id: true, name: true } },
        invoice: { select: { id: true, invoiceNumber: true, status: true, total: true } },
      },
    });
  }

  async updateBookingLocation(
    businessId: string,
    bookingId: string,
    input: {
      location?: string | null;
      locationPlaceId?: string | null;
      locationLatLng?: { lat: number; lng: number } | null;
    },
  ) {
    const booking = await this.host.prisma.client.booking.findFirst({
      where: { id: bookingId, businessId, deletedAt: null },
    });
    if (!booking) {
      throw new BadRequestException('Booking not found');
    }

    const data: Prisma.BookingUncheckedUpdateInput = {};
    if (input.location !== undefined) {
      const trimmed = typeof input.location === 'string' ? input.location.trim() : '';
      data.location = trimmed ? trimmed : null;
      if (!trimmed) {
        data.locationPlaceId = null;
        data.locationLatLng = Prisma.JsonNull;
      }
    }
    if (input.locationPlaceId !== undefined && data.locationPlaceId === undefined) {
      data.locationPlaceId = input.locationPlaceId || null;
    }
    if (input.locationLatLng !== undefined && data.locationLatLng === undefined) {
      data.locationLatLng = input.locationLatLng
        ? (input.locationLatLng as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;
    }

    return this.host.prisma.client.booking.update({
      where: { id: bookingId },
      data,
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        service: { select: { id: true, name: true, duration: true, price: true, bufferMins: true, leadTimeMins: true } },
        staff: { select: { id: true, name: true } },
        invoice: { select: { id: true, invoiceNumber: true, status: true, total: true } },
      },
    });
  }
}
