import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { contactPhoneForStorage, phoneKeyReadsAs } from '../../crm/crm-data-quality.util';
import { CommerceService } from '../../commerce/commerce.service';
import { settlementInvoiceSelect } from '../booking-payment-status.listener';
import { MAX_PUBLIC_RELEASE_BOOKING_IDS } from '../dto/public-create-booking.dto';
import { PAYMENT_METHOD_NOT_OFFERED, STOREFRONT_CHECKOUT_METHODS, anyCheckoutMethodOffered, isOfflineCheckoutMethod, normalizeStorefrontMethod, nothingOfferedRefusal, offlineMethodRefusal, storePaypalCredentials, storeStripeCredentials, storefrontMethodUnsupported } from '../../payments/storefront-checkout-methods';
import { paypalTakesCurrency } from '../../payments/paypal-currency';
import { resolveWipayMerchant, wipayMerchantComplete, wipayTakesCurrency } from '../../../core/connectors/implementations/wipay-merchant';
import type { BookingsService } from '../bookings.service';
import { PUBLIC_BOOKING_PROVIDER_NAMES, type PrismaTx, RELEASABLE_INVOICE_STATUSES, BLOCKING_PAYMENT_STATUSES, DEPOSIT_CURRENCY_MISMATCH, completionInvoiceCode, completionInvoiceError, type CompletionInvoicing } from './bookings-service.helpers';

export class BookingsPublicCheckoutDelegate {
  constructor(private readonly host: BookingsService) {}

  /**
   * V1-64 (SWP-BOOKING-PAYMENT-GATE, BUG-037; owner rulings D-138, D-106,
   * D-105, D-69, D-18): the payment method a public booking names, checked for
   * the business being booked before anything is written. The method is only
   * checked: it is not stored on the booking and starts no provider session.
   *
   * The storefront checkout-method rule (storefront-checkout-methods.ts): no
   * method is always taken; CASH, MANUAL and BANK_TRANSFER start no provider
   * and are taken where Settings > Getting paid offers them
   * (CHECKOUT-GETTING-PAID); WIPAY,
   * PAYPAL and STRIPE only where the storefront gateway list offers them for
   * this business in its own currency (PaymentsService.getStorefrontGateways
   * with no payable currency, what GET /site/storefront/public/:slug/gateways
   * answers), read here from the same settings by the same functions:
   *   WIPAY   the business's own WiPay merchant pair (D-105) and a TTD business (D-69);
   *   PAYPAL  the business's own complete PayPal pair (D-138) and a currency PayPal supports (D-106);
   *   STRIPE  the business's own complete Stripe set (D-138).
   * The platform env never stands in for a business and is never mixed in, and
   * only the settings of the business in the route are read.
   *
   * Review SEC-BPG-1 / COR-BPG-6 (the packet: the route needs a slug, and no
   * new unauthenticated read by business id): the gateway list is published by
   * slug only, so a provider method is taken only when the body's
   * storefrontSlug is this business's own slug, compared exactly and as sent
   * (review SEC2-BPG-1: not the copy sanitizeString rewrote, which strips
   * tokens a real slug holds, such as '--'; the slug route reads its param
   * unsanitised too). By id alone,
   * with another store's slug, or for a business with no slug, every provider
   * method is refused, and every refusal of a method is one body (the method's
   * name, nothing of why), so the route tells a caller without the slug nothing
   * about what the business holds. A caller with the slug learns only what the
   * slug's gateway list already publishes.
   *
   * A known method not offered is 400 PAYMENT_METHOD_NOT_OFFERED; any other
   * name is 400 PAYMENT_METHOD_UNSUPPORTED and a method that is not a string is
   * 400 (the controller refuses both first; refused here too, for a caller
   * that is not the controller: review SEC-BPG-3). No refusal carries a key or
   * a setting value.
   *
   * At 5c17e7b4 the route took no method: a booking naming PAYPAL at a TTD
   * business with no PayPal was written PENDING / UNPAID and confirmed to the
   * customer as "Payment: PayPal".
   */
   assertPublicPaymentMethodOffered(
    business: { metaData?: unknown; currency?: string | null; slug?: string | null },
    rawMethod: unknown,
    storefrontSlug: string | null | undefined,
  ): void {
    if (rawMethod !== undefined && rawMethod !== null && typeof rawMethod !== 'string') {
      throw new BadRequestException('paymentMethod must be a string');
    }
    const method = normalizeStorefrontMethod(rawMethod);
    if (method === null) return;
    // CHECKOUT-GETTING-PAID (FU-L-061, RND-D section 3.1; D-18, D-388): CASH and MANUAL only where Settings >
    // Getting paid offers cash, BANK_TRANSFER only where it offers bank transfer (offlineMethodRefusal, the reading
    // the storefront gateway list and the store checkout share). They need no slug: the public business read already
    // publishes what Getting paid offers. A business that never saved Getting paid is offered cash (owner question
    // OQ-JRN-03, recommended default). At 1be773a82 CASH and MANUAL were taken from anyone.
    if (isOfflineCheckoutMethod(method)) {
      const refused = offlineMethodRefusal(business.metaData, method);
      if (refused) throw new BadRequestException(refused);
      return;
    }
    if (!STOREFRONT_CHECKOUT_METHODS.includes(method)) {
      throw new BadRequestException(storefrontMethodUnsupported(rawMethod as string));
    }

    // The settings as the gateway list reads them (PaymentsService.listGateways).
    const meta = (business.metaData as Record<string, unknown>) || {};
    const currency = business.currency ?? null;
    const throughOwnLink =
      typeof business.slug === 'string' && business.slug !== '' && typeof storefrontSlug === 'string' && storefrontSlug === business.slug;

    let offered = false;
    if (method === 'WIPAY') {
      offered = wipayMerchantComplete(resolveWipayMerchant(meta)) && wipayTakesCurrency(currency);
    } else if (method === 'PAYPAL') {
      offered = storePaypalCredentials(meta) !== null && paypalTakesCurrency(currency);
    } else if (method === 'STRIPE') {
      offered = storeStripeCredentials(meta) !== null;
    }
    // A method added to STOREFRONT_CHECKOUT_METHODS with no rule above stays not offered: refused, not booked.
    if (throughOwnLink && offered) return;

    const name = PUBLIC_BOOKING_PROVIDER_NAMES[method] ?? method;
    throw new BadRequestException({
      code: PAYMENT_METHOD_NOT_OFFERED,
      message: `${name} is not offered by this business: choose another payment method`,
    });
  }

  /**
   * CHECKOUT-GETTING-PAID review repair (CGP CR-2; owner question OQ-JRN-03, recommended default): every method off, a
   * booking with a deposit cannot be placed. A service that needs a deposit (as publicCreateBooking draws its DEPOSIT
   * invoice: a price above 0 and computeServiceDeposit above 0) at a business offering no way to pay in its own currency
   * (anyCheckoutMethodOffered: the storefront gateway list's reading) is refused with 400 PAYMENT_METHOD_NOT_OFFERED,
   * called before anything is written: no contact, storefront event, deposit invoice or booking. A booking with no
   * deposit still books with no method, and the business sends its invoice. A named method passed its own gate
   * (assertPublicPaymentMethodOffered), so something is offered.
   */
   assertDepositPayable(
    business: { metaData?: unknown; currency?: string | null },
    service: Parameters<CommerceService['computeServiceDeposit']>[0],
  ): void {
    if (Number(service.price) > 0 && this.host.commerce.computeServiceDeposit(service) > 0 && !anyCheckoutMethodOffered(business.metaData, business.currency ?? null)) {
      throw new BadRequestException(nothingOfferedRefusal('deposit booking'));
    }
  }

  /**
   * V1-92 / P228 (FU-PUBLIC-BOOKING-RELEASE-ON-REBOOK): deduplicate and bound
   * candidate prior booking IDs passed by a public checkout retry/rebook.
   */
   collectReleaseBookingIds(
    replaceBookingId?: string | null,
    releaseBookingIds?: string[] | null,
  ): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const push = (raw: string | null | undefined) => {
      if (typeof raw !== 'string') return;
      const trimmed = raw.trim();
      if (!trimmed || trimmed.length > 200 || seen.has(trimmed) || out.length >= MAX_PUBLIC_RELEASE_BOOKING_IDS) return;
      seen.add(trimmed);
      out.push(trimmed);
    };
    push(replaceBookingId);
    if (Array.isArray(releaseBookingIds)) {
      for (const id of releaseBookingIds) push(id);
    }
    return out;
  }

  /**
   * Fail-closed payment/settlement guard (R1-SEC-02, CR-P228-4): only an
   * unpaid PENDING booking whose attached invoices (if any) are DRAFT or VOID,
   * carry zero settled or pending own-tenant payments, and carry zero APPLIED
   * credit notes may be released on rebook.
   */
   isBookingUnpaidAndReleasable(row: {
    status: BookingStatus;
    paymentStatus: string | null;
    deletedAt: Date | null;
    invoice: { id: string; status: string; payments: Array<{ status: string }>; creditNotes: Array<{ amount: unknown }> } | null;
    depositInvoice: { id: string; status: string; payments: Array<{ status: string }>; creditNotes: Array<{ amount: unknown }> } | null;
  }): boolean {
    if (row.deletedAt !== null) return false;
    if (row.status !== 'PENDING') return false;
    if (row.paymentStatus !== 'UNPAID') return false;
    for (const inv of [row.invoice, row.depositInvoice]) {
      if (!inv) continue;
      if (!RELEASABLE_INVOICE_STATUSES.has(inv.status)) return false;
      if (inv.payments.some((p) => BLOCKING_PAYMENT_STATUSES.has(p.status))) return false;
      if (inv.creditNotes.length > 0) return false;
    }
    return true;
  }

  /**
   * Unified customer-identity verification shared by pre-check and `beforeCheck(tx)`
   * (R1-SEC-03, CR-P228-1):
   * - Never allows phone-fallback to cancel a booking whose stored email
   *   contradicts the caller's normalized email.
   * - Matches case-insensitive email, or falls back to E.164 phone comparison
   *   (under `businessCountry`) when either side has no email.
   */
   contactMatchesRebookCaller(
    stored: { email?: string | null; phone?: string | null; phoneNormalized?: string | null } | null,
    caller: { email?: string | null; phone?: string | null },
    businessCountry?: string | null,
  ): boolean {
    if (!stored) return false;
    const callerEmail = caller.email?.trim().toLowerCase() || null;
    const storedEmail = stored.email?.trim().toLowerCase() || null;
    if (storedEmail && callerEmail && storedEmail !== callerEmail) return false;
    if (storedEmail && callerEmail && storedEmail === callerEmail) return true;
    const callerPhone = caller.phone?.trim() || null;
    if (!callerPhone) return false;
    const parsedCaller = contactPhoneForStorage(callerPhone, businessCountry);
    const storedKeys = [stored.phoneNormalized, stored.phone].filter((v): v is string => !!v?.trim());
    if (parsedCaller.e164) {
      return storedKeys.some((k) => phoneKeyReadsAs(k, parsedCaller.e164!, businessCountry));
    }
    return storedKeys.some((k) => k.trim() === callerPhone);
  }

  /**
   * Read-only pre-check for early `assertSlotFree` so a customer retrying their
   * own slot is not blocked by their own unpaid PENDING hold. Authoritative
   * locking, re-verification, cancellation, and DRAFT invoice withdrawal run
   * atomically inside `claimSlot`.
   */
   async findPreCheckReleasableBookingIds(
    businessId: string,
    candidateIds: string[],
    contactInput: { email?: string | null; phone?: string | null },
    businessCountry?: string | null,
  ): Promise<string[]> {
    if (candidateIds.length === 0) return [];
    const invSelect = settlementInvoiceSelect(businessId);
    const rows = await this.host.prisma.client.booking.findMany({
      where: {
        id: { in: candidateIds },
        businessId,
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        deletedAt: null,
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        deletedAt: true,
        contact: { select: { email: true, phone: true, phoneNormalized: true } },
        invoice: { select: invSelect },
        depositInvoice: { select: invSelect },
      },
    });
    return rows
      .filter(
        (row) =>
          this.host.isBookingUnpaidAndReleasable(row) &&
          this.host.contactMatchesRebookCaller(row.contact, contactInput, businessCountry),
      )
      .map((row) => row.id);
  }

  /**
   * Authoritative in-transaction P228 hold release (R1-SEC-01, CR-P228-2):
   * locks linked invoices `FOR UPDATE` first (canonical `invoices -> bookings`
   * order matching `bookings.service.ts:1004`), locks candidate bookings
   * `FOR NO KEY UPDATE`, re-reads status/payments/creditNotes/contact under
   * those locks, cancels verified unpaid PENDING holds, and soft-deletes their
   * DRAFT invoices inside the same `claimSlot` transaction so any slot conflict
   * rolls back both booking cancellation and invoice withdrawal atomically.
   */
   async releaseRebookHoldsInTx(
    tx: PrismaTx,
    params: {
      businessId: string;
      contactId: string;
      candidateIds: string[];
      callerContact: { email?: string | null; phone?: string | null };
      businessCountry?: string | null;
    },
  ): Promise<void> {
    if (params.candidateIds.length === 0) return;

    const initial = await tx.booking.findMany({
      where: {
        id: { in: params.candidateIds },
        businessId: params.businessId,
        contactId: params.contactId,
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        deletedAt: null,
      },
      orderBy: { id: 'asc' },
      select: { id: true, invoiceId: true, depositInvoiceId: true },
    });
    if (initial.length === 0) return;

    const sortedBookingIds = initial.map((r) => r.id).sort();
    const sortedInvoiceIds = [
      ...new Set(
        initial
          .flatMap((r) => [r.invoiceId, r.depositInvoiceId])
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    ].sort();

    if (sortedInvoiceIds.length > 0) {
      await tx.$queryRaw`
        SELECT id FROM invoices
        WHERE business_id = ${params.businessId} AND id IN (${Prisma.join(sortedInvoiceIds)})
        ORDER BY id ASC
        FOR UPDATE
      `;
    }
    await tx.$queryRaw`
      SELECT id FROM bookings
      WHERE business_id = ${params.businessId} AND id IN (${Prisma.join(sortedBookingIds)})
      ORDER BY id ASC
      FOR NO KEY UPDATE
    `;

    const invSelect = settlementInvoiceSelect(params.businessId);
    const locked = await tx.booking.findMany({
      where: {
        id: { in: sortedBookingIds },
        businessId: params.businessId,
        contactId: params.contactId,
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        deletedAt: null,
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        deletedAt: true,
        contact: { select: { email: true, phone: true, phoneNormalized: true } },
        invoice: { select: invSelect },
        depositInvoice: { select: invSelect },
      },
    });

    for (const row of locked) {
      if (
        !this.host.isBookingUnpaidAndReleasable(row) ||
        !this.host.contactMatchesRebookCaller(row.contact, params.callerContact, params.businessCountry)
      ) {
        continue;
      }
      const cancelled = await tx.booking.updateMany({
        where: {
          id: row.id,
          businessId: params.businessId,
          contactId: params.contactId,
          status: 'PENDING',
          paymentStatus: 'UNPAID',
          deletedAt: null,
        },
        data: { status: 'CANCELLED' },
      });
      if (cancelled.count === 1) {
        const draftInvoiceIds = [row.invoice, row.depositInvoice]
          .filter((inv): inv is NonNullable<typeof inv> => !!inv && inv.status === 'DRAFT')
          .map((inv) => inv.id);
        if (draftInvoiceIds.length > 0) {
          await tx.invoice.updateMany({
            where: {
              id: { in: draftInvoiceIds },
              businessId: params.businessId,
              status: 'DRAFT',
              deletedAt: null,
            },
            data: { deletedAt: new Date() },
          });
        }
      }
    }
  }

  /**
   * BOOKING-DEPOSIT-ISSUED (owner ruling D-402 (5), answering OQ-N-02): the
   * deposit invoice this public booking drew up is issued (SENT) through
   * CommerceService.issuePublicBookingDeposit, with no new notification. This
   * public create is its only caller, under the route's existing rate limits.
   * Best effort, as customerInvoiceUrl below: the booking is written, so a
   * deposit that cannot be issued stays a DRAFT, as before, for the owner to
   * send, rather than failing a committed booking's answer.
   */
   async issueDepositInvoice(businessId: string, bookingId: string, invoiceId: string): Promise<void> {
    try {
      await this.host.commerce.issuePublicBookingDeposit(businessId, bookingId);
    } catch (e) {
      // A race the workflow refused (another move won) or a row gone meanwhile
      // is expected; anything else is a fault the owner's logs should show.
      const message = `Deposit invoice ${invoiceId} of booking ${bookingId} was not issued: ${(e as Error).message}`;
      if (e instanceof ConflictException || e instanceof NotFoundException) this.host.logger.warn(message);
      else this.host.logger.error(message);
    }
  }

  /**
   * The customer's pay-link URL for an invoice the public create just drew
   * up, through CommerceService.publicInvoiceUrl (the one place such a URL is
   * built). Best effort: the booking is written, so a link that cannot be
   * issued leaves the answer without one rather than failing it.
   *
   * FU-KEY-INVOICE-EMAIL-PAY-LINK (D-248): intentionally unchanged — this
   * caller invokes publicInvoiceUrl (not automatedInvoiceUrl) for brand-new
   * invoices just created inside createPublicBooking after the booking, slot
   * claim, booking.created event, storefront event, and revenue attribution
   * are already committed, and sends no email. Propagating a 409 here would
   * fail a committed public HTTP booking response.
   */
   async customerInvoiceUrl(businessId: string, invoiceId: string): Promise<string | undefined> {
    try {
      return (await this.host.commerce.publicInvoiceUrl(invoiceId, businessId)) ?? undefined;
    } catch (e) {
      this.host.logger.warn(`No customer link for invoice ${invoiceId}: ${(e as Error).message}`);
      return undefined;
    }
  }

  /**
   * The final invoice of a booking just completed (issueFinalInvoice, net of
   * the deposit), as an outcome: a failure is FAILED with a code and a
   * sentence, which the status route returns as invoiceErrorCode and
   * invoiceError (V1-28). It was swallowed; the raw error text is only logged
   * (SEC-V28-1).
   */
   async autoGenerateInvoiceForCompletedBooking(
    booking: { id: string },
    businessId: string,
  ): Promise<CompletionInvoicing> {
    try {
      const outcome = await this.host.issueFinalInvoice(businessId, booking.id);
      if (outcome.status === 'CREATED') {
        this.host.logger.log(`Auto-generated invoice ${outcome.invoiceId} for completed booking ${booking.id}`);
      }
      return outcome;
    } catch (err) {
      // V1-28 review (SEC-V28-1): the detail is logged; the answer carries a
      // code and a sentence fit for any member (completionInvoiceError).
      // D-59's refusal is policy, not a fault: a warning, with no stack.
      const code = completionInvoiceCode(err);
      if (code === DEPOSIT_CURRENCY_MISMATCH) {
        this.host.logger.warn(`No final invoice for booking ${booking.id}: ${(err as Error).message}`);
      } else {
        this.host.logger.error(
          `Failed to auto-generate invoice for booking ${booking.id}: ${(err as Error)?.message || 'Unknown error'}`,
          (err as Error)?.stack,
        );
      }
      return {
        status: 'FAILED',
        invoiceId: null,
        code,
        error: completionInvoiceError(err),
      };
    }
  }
}
