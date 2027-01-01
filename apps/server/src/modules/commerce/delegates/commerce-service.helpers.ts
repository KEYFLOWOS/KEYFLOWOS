import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { Prisma, QuoteStatus as StoredQuoteStatus } from '@keyflow/db';
import { InvoiceStatus, balanceOfStoredRows, computeBalance, creditAwareBalance, isLegalTransition, roundMoney } from '../invoice-workflow.service';
import { fromCents, subtractMoney, sumMoney, toCents } from '../money';
import { normalizeCurrency } from '../../finance/posting.service';
import { isConvertedQuote } from '../quote-workflow';
import { isSystemActor } from '../../../core/auth/system-actor';
import { depositPosition, type SettlementInvoice } from '../booking-deposit-position';

/**
 * D-59 (W3-A10b): the code of a currency switch refused because it would net a
 * booking deposit across currencies; the same code BookingsService answers for
 * a final invoice it refuses (DEPOSIT_CURRENCY_MISMATCH in bookings.service).
 */
export const DEPOSIT_CURRENCY_MISMATCH = 'DEPOSIT_CURRENCY_MISMATCH';

/**
 * D-59 (W3-A10b review, SEC-A10b-3): the advisory-lock namespace a booking's
 * final invoice is drawn up under (FINAL_INVOICE_LOCK_NAMESPACE in
 * bookings.service, not imported: bookings.service imports this module). The
 * two strings must stay equal: the currency PATCH takes the same lock, so it
 * never reads a pair while BookingsService.issueFinalInvoice is drawing one up.
 */
export const BOOKING_FINAL_INVOICE_LOCK_NAMESPACE = 'booking-final-invoice:';

/**
 * The customer fields an operator invoice read discloses: the customer's name
 * and email, nothing of the Contact row's CRM fields (internal notes, phone,
 * owner, visibility). Exported so the invoice write routes project their HTTP
 * responses to the same fields (R0-CMF1 review SEC-CMF1-2, the R28-ST-01 class)
 * instead of keeping their own list.
 */
export const OPERATOR_INVOICE_CONTACT_SELECT = {
  firstName: true,
  lastName: true,
  email: true,
} as const;

/**
 * The full operator shape of an invoice: every payment row (reference, notes,
 * evidence, who recorded it), the customer's email and the business profile
 * with its document templates. Shared by `getInvoiceWithBusiness` (the
 * server-side callers: the email paths, the receipt listener, the token
 * route, the KEY adapter) and the tenant-bound `getInvoiceForBusiness`
 * (R0-QI-01) so the two reads cannot drift apart.
 */
export const OPERATOR_INVOICE_INCLUDE = Prisma.validator<Prisma.InvoiceInclude>()({
  contact: {
    select: OPERATOR_INVOICE_CONTACT_SELECT,
  },
  items: true,
  // Required by buildInvoiceEmailContext so amountPaid/remaining
  // render correctly on invoice/reminder/receipt emails — without
  // payments the customer-facing template falls back to 0 paid.
  // DEP-R3-OWN-ROW-READS (D-75): every reader of this include serves the
  // invoice's own-tenant rows only (readOperatorInvoice), never this raw list.
  payments: true,
  business: {
    select: {
      id: true,
      name: true,
      logoUrl: true,
      address: true,
      city: true,
      country: true,
      phone: true,
      email: true,
      website: true,
      primaryColor: true,
      secondaryColor: true,
      invoiceTemplate: true,
      quoteTemplate: true,
      facebook: true,
      instagram: true,
      twitter: true,
      whatsapp: true,
      vatNumber: true,
    },
  },
});

/**
 * The customer fields an operator quote read discloses: the customer's name
 * and email, nothing of the Contact row's CRM fields (internal notes, phone,
 * owner, visibility). Exported so the quote status route projects its HTTP
 * response to the same fields (R28-ST-01) instead of keeping its own list.
 */
export const OPERATOR_QUOTE_CONTACT_SELECT = {
  firstName: true,
  lastName: true,
  email: true,
} as const;

/**
 * The operator shape of a quote: the customer's name and email, every line
 * item, the invoice it was converted into and the business profile. Shared by
 * `getQuote` (the tenant-unbound server-side read) and the tenant-bound
 * `getQuoteForBusiness` (R0-PC-01) so the two reads cannot drift apart.
 *
 * R0-04 review (ST-R004-1): a nested include carries no tenant condition and
 * neither Prisma extension filters one, so the contact is joined with its
 * businessId and both readers pass the row through `toOperatorQuote`, which
 * serves the contact only when it belongs to the quote's tenant.
 */
export const OPERATOR_QUOTE_CONTACT_JOIN = { ...OPERATOR_QUOTE_CONTACT_SELECT, businessId: true } as const;

export type OperatorQuoteContactRow = Prisma.ContactGetPayload<{ select: typeof OPERATOR_QUOTE_CONTACT_JOIN }>;

export const OPERATOR_QUOTE_INCLUDE = Prisma.validator<Prisma.QuoteInclude>()({
  contact: {
    select: OPERATOR_QUOTE_CONTACT_JOIN,
  },
  items: true,
  invoice: true,
  business: {
    select: {
      id: true,
      name: true,
      logoUrl: true,
      address: true,
      phone: true,
      email: true,
      website: true,
      primaryColor: true,
      vatNumber: true,
    },
  },
});

/*
 * R0-04 review (ST-R004-1) and R0-CMF3 review (ST-CMF3-1/2/3, CR-CMF3-1): a
 * quote serves, and acts on, only a contact of its own tenant. createQuote and
 * updateQuote resolve contactId inside the path tenant and
 * convertQuoteToInvoice refuses a foreign contact (R0-27 review ST-27-2), but
 * a row written before those checks can still point at another tenant's
 * contact, and a nested include has no tenant condition (neither Prisma
 * extension filters one). Every reader in THIS service that joins a quote's
 * contact passes the row through the helpers below: the operator detail reads,
 * updateQuote, updateQuoteStatus (the status route, send-email and the public
 * accept/reject), listQuotes, getStaleQuotes, markQuoteFollowedUp and the
 * signed-token view. Readers in other modules are not covered; the manifest
 * scripts/proof-admission/manifests/quote-contact-tenant.json lists them.
 */

/** True when the quote's joined contact belongs to another tenant (a legacy row). */
export function hasForeignContact(quote: { businessId: string; contact?: { businessId: string } | null }): boolean {
  return !!quote.contact && quote.contact.businessId !== quote.businessId;
}

/**
 * The quote as served: a foreign contact reads as null, so this service never
 * serves its name, email or phone to the quote's tenant. contactId keeps the
 * stored value.
 */
export function withTenantContact<Q extends { businessId: string; contact: { businessId: string } | null }>(
  quote: Q,
): Omit<Q, 'contact'> & { contact: Q['contact'] | null } {
  return hasForeignContact(quote) ? { ...quote, contact: null } : quote;
}

/**
 * The quote an event or a timeline write carries: a foreign contact is
 * dropped together with its id, so no listener emails that customer
 * (flow.listener on quote.sent), names them in this tenant's activity feed, or
 * logs a ContactEvent under this tenant against them (the CRM listeners log
 * quote.contactId), and this service logs nothing against them either.
 * `row` is the quote as read (with its contact's businessId), `served` the
 * shape the event carries.
 */
export function forQuoteEvent<S extends { contactId: string | null; contact: unknown }>(
  row: { businessId: string; contact: { businessId: string } | null },
  served: S,
): Omit<S, 'contactId' | 'contact'> & { contactId: S['contactId'] | null; contact: S['contact'] | null } {
  return hasForeignContact(row) ? { ...served, contact: null, contactId: null } : served;
}

export type OperatorQuoteContact = Prisma.ContactGetPayload<{ select: typeof OPERATOR_QUOTE_CONTACT_SELECT }>;

/** A quote row as the status writers read and return it (V1-50 moveQuoteStatus). */
export type QuoteWithContactRow = Prisma.QuoteGetPayload<{ include: { contact: true } }>;

/**
 * What moveQuoteStatus compares and sets on: the status, token and link the
 * caller decided from, and (a terms-bound public accept) the updatedAt of the
 * read whose terms the customer's version matched.
 */
export type QuoteMoveSubject = { id: string; status: string; viewToken: string | null; invoiceId?: string | null; updatedAt?: Date };

/**
 * The served contact of a quote read: only OPERATOR_QUOTE_CONTACT_SELECT (name
 * and email), and null when the contact belongs to another tenant. Neither the
 * businessId it was joined with for the check nor any other field of a whole
 * Contact row is served. Used by the operator detail reads, the signed-token
 * view and the signed-token accept/reject response.
 */
export function toOperatorQuote<Q extends { businessId: string; contact: OperatorQuoteContactRow | null }>(
  quote: Q,
): Omit<Q, 'contact'> & { contact: OperatorQuoteContact | null } {
  const { contact, ...rest } = quote;
  if (!contact || hasForeignContact(quote)) return { ...rest, contact: null };
  return { ...rest, contact: { firstName: contact.firstName, lastName: contact.lastName, email: contact.email } };
}

/**
 * V1-52 review (SEC-V52-1): the quote as the operator READ routes serve it,
 * without its viewToken. The token is the customer's bearer credential: whoever
 * holds it can view, accept or reject the quote on the public routes. The
 * revenue:read reads (GET .../quotes, .../quotes/stale, .../quotes/:quoteId and
 * the KEY adapter's getQuoteStatus) used to serve it, so a member refused the
 * status route and the public-link route (both revenue:write) could still read
 * the link, share it or accept the quote themselves, and the list served a token
 * send-email reserved on a DRAFT. The link reaches an operator only through
 * POST .../quotes/:quoteId/public-link (revenue:write, never for a DRAFT).
 * Events and the signed-token routes keep the token (their readers build the
 * customer's link from it, or already hold it).
 */
export function withoutViewToken<Q extends { viewToken?: string | null }>(quote: Q): Omit<Q, 'viewToken'> {
  const served: Partial<Q> = { ...quote };
  delete served.viewToken;
  return served as Omit<Q, 'viewToken'>;
}

/** Older invoices stored subtotal 0 with priced items; derive it so totals render. */
export function withLegacySubtotal<
  T extends { subtotal: number | { toNumber(): number }; taxRate: number | null; taxAmount?: number | { toNumber(): number } | null; items: Array<{ total: number | { toNumber(): number } }> },
>(invoice: T): T {
  if ((!Number(invoice.subtotal ?? 0) || Number(invoice.subtotal ?? 0) === 0) && invoice.items?.length > 0) {
    const computedSubtotal = invoice.items.reduce((sum, item) => sum + Number(item.total ?? 0), 0);
    const computedTaxAmount = invoice.taxRate ? computedSubtotal * (invoice.taxRate / 100) : 0;
    return {
      ...invoice,
      subtotal: computedSubtotal,
      taxAmount: invoice.taxAmount != null ? Number(invoice.taxAmount) : computedTaxAmount,
    };
  }
  return invoice;
}

/**
 * V1-51: the 409 a convert answers for a quote already converted to an
 * invoice (a repeat, or the loser of two concurrent converts). It used to be a
 * plain Error (500). `quote_converted` is the code the V1-50 status route
 * answers for the same stored state.
 */
export function quoteAlreadyConverted(): ConflictException {
  return new ConflictException({
    code: 'quote_converted',
    message: 'This quote has already been converted to an invoice.',
  });
}

/**
 * V1-51 review (SEC-V51-2): the 409 an edit of an ACCEPTED quote answers. The
 * customer accepted its terms; convert {} invoices the quote's stored tax and
 * discount, so an edit after acceptance would invoice terms nobody accepted.
 * V1-50: a decision is final, a changed offer is a new quote.
 */
export function quoteAlreadyAccepted(): ConflictException {
  return new ConflictException({
    code: 'quote_accepted',
    message: 'This quote has been accepted and can no longer be edited. A changed offer is a new quote.',
  });
}

/**
 * V1-53: the 404 an edit, delete or convert answers for an unknown quote, a
 * quote of another tenant (looked up under the path tenant, so the two read
 * the same) or a deleted one. It was a plain Error, which
 * GlobalHttpExceptionFilter maps to 500.
 */
export function quoteNotFound(): NotFoundException {
  return new NotFoundException('Quote not found');
}

/**
 * V1-53: the 409 a convert answers for a quote the customer has not accepted
 * (DRAFT, SENT, REJECTED, EXPIRED). The message is the one the plain Error
 * (500) carried; `quoteStatus` reaches the client under `details`.
 */
export function quoteNotAccepted(status: string): ConflictException {
  return new ConflictException({
    code: 'quote_not_accepted',
    message: 'Only accepted quotes can be converted to invoices',
    quoteStatus: status,
  });
}

/**
 * V1-53: the 409 a delete answers for a converted quote, with the message the
 * plain Error (500) carried. `quote_converted` is the code the status route
 * (V1-50) and convert (V1-51) answer for the same stored state.
 */
export function quoteConvertedNotDeletable(): ConflictException {
  return new ConflictException({
    code: 'quote_converted',
    message: 'Cannot delete a quote that has been converted to an invoice',
  });
}

/**
 * V1-53: the 409 a create answers when its quoteNumber is already used in the
 * business (the unique index quotes_business_id_quote_number_key). The
 * index's P2002 answered 500, from the HTTP route and from KEY's
 * commerce_create_quote, whose count-based number can repeat.
 */
export function quoteNumberTaken(): ConflictException {
  return new ConflictException({
    code: 'quote_number_taken',
    message: 'A quote with this number already exists in this business.',
  });
}

/**
 * V1-45-DM-CREATE-IDEMPOTENCY (M22, owner ruling D-15): a retried invoice or
 * quote create carries the client's Idempotency-Key. The key is claimed on the
 * existing idempotency_keys table (unique on business and key; no migration)
 * under a namespaced slot, 'commerce.invoice.create:<key>' or
 * 'commerce.quote.create:<key>', so a key is scoped to its business and to the
 * kind of document. The slot remembers the request's hash and the document it
 * created: the same key with the same request answers that document, with a
 * different request a 409.
 */
export type CreateKind = 'invoice' | 'quote';

/** The transaction client of PrismaService's (extended) client, as bookings.service and gmail.service type it. */
export type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

export interface CreateClaim {
  slot: string;
  requestHash: string;
}

/** Longest client key a create accepts, as the storefront checkout (site.controller). */
export const CREATE_IDEMPOTENCY_KEY_MAX = 255;

/**
 * FOLLOW3-A1-D46-COMMERCE-WRITES (owner ruling D-55): the provider ids the
 * gateway doors match on, spelled exactly as they match (Prisma equality is
 * case-sensitive; payments.service.ts processStripeRefund matches provider
 * 'stripe'). A payment recordPayment writes by hand (the manual route, KEY's
 * processPayment) with one of these as its method is stored with provider
 * 'manual', so no gateway door can take it for a gateway payment: a hand row
 * naming another tenant's PaymentIntent made that tenant's platform-signed
 * refund ambiguous, and its books never showed it. The method is kept, so the
 * receipt still posts to the payment-processor account
 * (RevenuePostingService.depositSystemKey reads the method too). Exact
 * comparison, never case-folded: 'PayPal' (the web form) and 'PAYPAL' (an
 * evidence confirm) are stored as before.
 */
export const GATEWAY_PROVIDER_IDS: ReadonlySet<string> = new Set(['stripe', 'paypal', 'wipay']);

/**
 * FU-REFUND-GATEWAY-REFUSE (P96, owner ruling A2 on #80): gateway providers
 * that expose an API refund path (`POST /payments/businesses/:businessId/refunds`,
 * PaymentsOpsController). The manual bookkeeping route
 * (`POST /commerce/businesses/:businessId/payments/:paymentId/refund`) refuses
 * these with 409 Conflict unless an internal D-121 order-refund door passes
 * `allowApiGatewayBookkeeping: true`. WiPay has no refund API and remains
 * eligible for manual bookkeeping refunds.
 */
export const API_REFUNDABLE_GATEWAY_PROVIDERS: ReadonlySet<string> = new Set(['stripe', 'paypal']);

/**
 * The create's claim, or null when it carries no key (absent or blank, as the
 * base: every call creates). `material` is every field the caller sent, in a
 * fixed shape (absent is null), so its JSON is the same for the same request.
 */
export function createClaim(kind: CreateKind, key: unknown, material: Record<string, unknown>): CreateClaim | null {
  if (key == null) return null;
  if (typeof key !== 'string') throw new BadRequestException('Idempotency-Key must be a string');
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length > CREATE_IDEMPOTENCY_KEY_MAX) {
    throw new BadRequestException(`Idempotency-Key must be at most ${CREATE_IDEMPOTENCY_KEY_MAX} characters`);
  }
  return {
    slot: `commerce.${kind}.create:${trimmed}`,
    requestHash: createHash('sha256').update(JSON.stringify(material), 'utf8').digest('hex'),
  };
}

/**
 * V1-45b (V1-45 review SEC-V45-3): the acting member is part of the request,
 * as in the KEY tool registry's fingerprint (fingerprintToolRequest): another
 * member presenting the same key and body is a 409, never the first member's
 * replay. A create with no acting member (the internal callers) hashes as the
 * document fields alone, as before.
 */
export function createActorMaterial(actorUserId: string | undefined): Record<string, unknown> {
  return actorUserId ? { actor: actorUserId } : {};
}

/** A create's document lines in the fixed shape its request hash reads. */
export function createLinesMaterial(items: ReadonlyArray<{ description?: unknown; quantity?: unknown; unitPrice?: unknown; productId?: unknown; total?: unknown }> | undefined) {
  return Array.isArray(items)
    ? items.map((item) => ({
        description: item?.description ?? null,
        quantity: item?.quantity ?? null,
        unitPrice: item?.unitPrice ?? null,
        productId: item?.productId ?? null,
        total: item?.total ?? null,
      }))
    : null;
}

export function createDateMaterial(value: Date | string | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : value ?? null;
}

/**
 * Thrown inside a create's transaction when its slot is already taken: the
 * create rolls back, and the caller answers with the document that took it.
 */
export class CreateSlotTaken extends Error {}

/**
 * W3-V1-45c-EVENT-REPLAY (V1-45b review SEC-V45b-1 / CR-V45b-1; review
 * CR-V45c-1; D-15): the business event claim of each document a keyed create
 * answered, whichever door answered it: the create that wrote it, a keyed
 * replay, or a concurrent create that lost the slot. A WeakMap, not a field:
 * the document the caller gets is unchanged, and the claim goes with that
 * object only.
 */
export const createEventClaims = new WeakMap<object, () => Promise<boolean>>();

/**
 * The claim on the one invoice.create / quote.create business event of the
 * document a keyed create answered; undefined for a create without a key
 * (always a new document, audited as before). The HTTP create routes hand it
 * to the business event audit (auditOnClaim): of every request answered with
 * the document, the first to reach the audit writes the event and the others
 * write none, so a replay is not a second event and a create that failed
 * after its commit does not leave the document with none (CR-V45c-1).
 */
export function createEventClaim(document: unknown): (() => Promise<boolean>) | undefined {
  return typeof document === 'object' && document !== null ? createEventClaims.get(document) : undefined;
}

export function idempotencyKeyReused(kind: CreateKind): ConflictException {
  return new ConflictException({
    code: 'idempotency_key_reused',
    message: `This Idempotency-Key was already used for a different ${kind}; use a new key for a new ${kind}.`,
  });
}

export function idempotencyKeySpent(kind: CreateKind): ConflictException {
  return new ConflictException({
    code: 'idempotency_key_spent',
    message: `This Idempotency-Key was already used and its ${kind} no longer exists; use a new key.`,
  });
}

/**
 * V1-53 review (SEC-V53-2): the stored statuses isConvertedQuote reads as
 * converted (INVOICED, PAID, CONVERTED), derived from the enum so the delete's
 * conditional write and the V1-50 table cannot drift apart.
 */
export const CONVERTED_QUOTE_STATUSES = Object.values(StoredQuoteStatus).filter((status) => isConvertedQuote({ status }));

/**
 * V1-QUOTE-CHAIN-finish (review SEC-1): thrown inside the edit transaction
 * when the quote row's compare-and-set matches no row (an accept, a convert,
 * a delete or another edit committed after the quote was read). No line is
 * written; the catch answers from the quote as it now stands.
 */
export class QuoteEditRaceLost extends Error {
  constructor() {
    super('The quote changed while it was being edited');
  }
}

/**
 * V1-53 review (SEC-V53-2): thrown inside the convert transaction when the
 * quote's backlink write matches no row (a delete, or another convert,
 * committed after the quote was read). It rolls the invoice back; the catch
 * answers from the quote as it now stands.
 */
export class QuoteConvertRaceLost extends Error {
  constructor() {
    super('The quote changed while it was being converted');
  }
}

/** The distinct, non-empty productIds of a set of quote lines ('' and null are "no product"). */
export function lineProductIds(items: ReadonlyArray<{ productId?: string | null } | null | undefined>): string[] {
  return Array.from(
    new Set(
      items
        .map((item) => item?.productId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  );
}

/**
 * V1-51 review (SEC-V51-1 / CR51-1): the discount type a quote is priced with.
 * createQuote and updateQuote price any discount that is not FIXED as a
 * percentage, a stored discount with no type included, so that is the type its
 * value is checked (and carried by convert) as.
 */
export function quotePricedDiscountType(discountType: string | null | undefined): 'PERCENT' | 'FIXED' {
  return discountType === 'FIXED' ? 'FIXED' : 'PERCENT';
}

/**
 * The recordPayment transaction re-reads the invoice under its lock, writes the
 * payment, reconciles the status and posts to the ledger, and the first payment
 * of a fresh tenant also seeds its chart of accounts inside it (R0-D1). That can
 * pass Prisma's 5 s interactive-transaction default under load or against a
 * remote database, which aborts a genuine payment ("Transaction already closed").
 * The same bounded budget the profile patch uses, a little wider.
 */
export const RECORD_PAYMENT_TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

export type SerializedQuoteItem<T> = Omit<T, 'unitPrice' | 'total'> & { unitPrice: number; total: number };

export type SerializedQuote<T> = Omit<T, 'subtotal' | 'taxAmount' | 'discountValue' | 'discountAmount' | 'total' | 'items'> & {
  subtotal: number;
  taxAmount?: number | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  total: number;
} & (T extends { items: Array<infer I> }
  ? { items: Array<SerializedQuoteItem<I>> }
  : T extends { items?: Array<infer I> }
    ? { items?: Array<SerializedQuoteItem<I>> }
    : Record<never, never>);

export function serializeQuoteItem<T extends { unitPrice?: unknown; total?: unknown }>(item: T): SerializedQuoteItem<T> {
  const needsUnitPrice = item.unitPrice !== undefined && typeof item.unitPrice !== 'number';
  const needsTotal = item.total !== undefined && typeof item.total !== 'number';
  if (!needsUnitPrice && !needsTotal) {
    return item as unknown as SerializedQuoteItem<T>;
  }
  return {
    ...item,
    ...(item.unitPrice !== undefined ? { unitPrice: Number(item.unitPrice) } : {}),
    ...(item.total !== undefined ? { total: Number(item.total) } : {}),
  } as unknown as SerializedQuoteItem<T>;
}

export function serializeQuote<
  T extends {
    subtotal?: unknown;
    taxAmount?: unknown;
    discountValue?: unknown;
    discountAmount?: unknown;
    total?: unknown;
    items?: Array<{ unitPrice?: unknown; total?: unknown }>;
  },
>(quote: T): SerializedQuote<T> {
  const needsSubtotal = quote.subtotal !== undefined && typeof quote.subtotal !== 'number';
  const needsTax = quote.taxAmount !== undefined && quote.taxAmount !== null && typeof quote.taxAmount !== 'number';
  const needsDiscountVal =
    quote.discountValue !== undefined && quote.discountValue !== null && typeof quote.discountValue !== 'number';
  const needsDiscountAmt =
    quote.discountAmount !== undefined && quote.discountAmount !== null && typeof quote.discountAmount !== 'number';
  const needsTotal = quote.total !== undefined && typeof quote.total !== 'number';
  let serializedItems: Array<SerializedQuoteItem<{ unitPrice?: unknown; total?: unknown }>> | undefined;
  let itemsChanged = false;
  if (Array.isArray(quote.items)) {
    serializedItems = quote.items.map((item) => {
      const next = serializeQuoteItem(item);
      if (next !== (item as unknown)) itemsChanged = true;
      return next;
    });
  }
  if (!needsSubtotal && !needsTax && !needsDiscountVal && !needsDiscountAmt && !needsTotal && !itemsChanged) {
    return quote as unknown as SerializedQuote<T>;
  }
  return {
    ...quote,
    ...(quote.subtotal !== undefined ? { subtotal: Number(quote.subtotal) } : {}),
    ...(quote.taxAmount !== undefined ? { taxAmount: quote.taxAmount != null ? Number(quote.taxAmount) : null } : {}),
    ...(quote.discountValue !== undefined
      ? { discountValue: quote.discountValue != null ? Number(quote.discountValue) : null }
      : {}),
    ...(quote.discountAmount !== undefined
      ? { discountAmount: quote.discountAmount != null ? Number(quote.discountAmount) : null }
      : {}),
    ...(quote.total !== undefined ? { total: Number(quote.total) } : {}),
    ...(itemsChanged && serializedItems ? { items: serializedItems } : {}),
  } as unknown as SerializedQuote<T>;
}

export type SerializedPayment<T> = Omit<T, 'amount' | 'processorFee'> & {
  amount: number;
  processorFee?: number | null;
};

export function serializePayment<T extends { amount?: unknown; processorFee?: unknown }>(payment: T): SerializedPayment<T> {
  const needsAmount = payment.amount !== undefined && typeof payment.amount !== 'number';
  const needsFee =
    payment.processorFee !== undefined && payment.processorFee !== null && typeof payment.processorFee !== 'number';
  if (!needsAmount && !needsFee) {
    return payment as unknown as SerializedPayment<T>;
  }
  return {
    ...payment,
    ...(payment.amount !== undefined ? { amount: Number(payment.amount) } : {}),
    ...(payment.processorFee !== undefined
      ? { processorFee: payment.processorFee != null ? Number(payment.processorFee) : null }
      : {}),
  } as unknown as SerializedPayment<T>;
}

export type SerializedInvoiceItem<T> = Omit<T, 'unitPrice' | 'total'> & {
  unitPrice: number;
  total: number;
};

export type SerializedInvoice<T> = Omit<T, 'subtotal' | 'taxAmount' | 'discountValue' | 'discountAmount' | 'total' | 'items'> & {
  subtotal: number;
  taxAmount?: number | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  total: number;
} & (T extends { items: Array<infer I> }
  ? { items: Array<SerializedInvoiceItem<I>> }
  : T extends { items?: Array<infer I> }
    ? { items?: Array<SerializedInvoiceItem<I>> }
    : Record<never, never>);

export function serializeInvoiceItem<T extends { unitPrice?: unknown; total?: unknown }>(item: T): SerializedInvoiceItem<T> {
  const needsUnitPrice = item.unitPrice !== undefined && typeof item.unitPrice !== 'number';
  const needsTotal = item.total !== undefined && typeof item.total !== 'number';
  if (!needsUnitPrice && !needsTotal) {
    return item as unknown as SerializedInvoiceItem<T>;
  }
  return {
    ...item,
    ...(item.unitPrice !== undefined ? { unitPrice: Number(item.unitPrice) } : {}),
    ...(item.total !== undefined ? { total: Number(item.total) } : {}),
  } as unknown as SerializedInvoiceItem<T>;
}

export function serializeInvoice<
  T extends {
    subtotal?: unknown;
    taxAmount?: unknown;
    discountValue?: unknown;
    discountAmount?: unknown;
    total?: unknown;
    items?: Array<{ unitPrice?: unknown; total?: unknown }>;
  },
>(invoice: T): SerializedInvoice<T> {
  const needsSubtotal = invoice.subtotal !== undefined && typeof invoice.subtotal !== 'number';
  const needsTax = invoice.taxAmount !== undefined && invoice.taxAmount !== null && typeof invoice.taxAmount !== 'number';
  const needsDiscountVal =
    invoice.discountValue !== undefined && invoice.discountValue !== null && typeof invoice.discountValue !== 'number';
  const needsDiscountAmt =
    invoice.discountAmount !== undefined && invoice.discountAmount !== null && typeof invoice.discountAmount !== 'number';
  const needsTotal = invoice.total !== undefined && typeof invoice.total !== 'number';
  let serializedItems: Array<SerializedInvoiceItem<{ unitPrice?: unknown; total?: unknown }>> | undefined;
  let itemsChanged = false;
  if (Array.isArray(invoice.items)) {
    serializedItems = invoice.items.map((item) => {
      const next = serializeInvoiceItem(item);
      if (next !== (item as unknown)) itemsChanged = true;
      return next;
    });
  }
  if (!needsSubtotal && !needsTax && !needsDiscountVal && !needsDiscountAmt && !needsTotal && !itemsChanged) {
    return invoice as unknown as SerializedInvoice<T>;
  }
  return {
    ...invoice,
    ...(invoice.subtotal !== undefined ? { subtotal: Number(invoice.subtotal) } : {}),
    ...(invoice.taxAmount !== undefined ? { taxAmount: invoice.taxAmount != null ? Number(invoice.taxAmount) : null } : {}),
    ...(invoice.discountValue !== undefined
      ? { discountValue: invoice.discountValue != null ? Number(invoice.discountValue) : null }
      : {}),
    ...(invoice.discountAmount !== undefined
      ? { discountAmount: invoice.discountAmount != null ? Number(invoice.discountAmount) : null }
      : {}),
    ...(invoice.total !== undefined ? { total: Number(invoice.total) } : {}),
    ...(itemsChanged && serializedItems ? { items: serializedItems } : {}),
  } as unknown as SerializedInvoice<T>;
}

export function _static_computeInvoiceMoneySummary(invoice: { total: unknown; status: string; currency?: string | null; payments: ReadonlyArray<{ amount: number | string | { toNumber(): number }; status: string }> }, credited: number) {
    const total = Number(invoice.total ?? 0) || 0;
    const rowsBalance = balanceOfStoredRows(total, invoice.payments, invoice.currency);
    const balance = creditAwareBalance(rowsBalance, credited);
    const owedCap = Math.max(0, toCents(rowsBalance.total) - toCents(balance.credited));
    const cappedRemaining = fromCents(Math.min(toCents(balance.remaining), owedCap));
    const remaining =
      invoice.status === 'VOID' || invoice.status === 'FULLY_CREDITED' || invoice.status === 'PAID'
        ? 0
        : cappedRemaining;
    return {
      paidAmount: balance.net,
      creditedAmount: balance.credited,
      remaining,
    };
  }

export function _static_requireInvoiceBulkIds(ids: unknown): string[] {
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string' && id.length > 0)) {
      throw new BadRequestException({
        code: 'invoice_bulk_ids_required',
        message: 'ids must be a non-empty array of invoice ids.',
      });
    }
    return ids as string[];
  }

export async function _static_invoiceDeleteRefusal(tx: Prisma.TransactionClient, invoice: { id: string; businessId: string; status: string; total: number | { toNumber(): number }; currency: string | null }): Promise<string | null> {
    if (invoice.status === 'PAID' || invoice.status === 'PARTIALLY_PAID') {
      return 'Cannot delete a paid or partially paid invoice';
    }
    const payments = await tx.payment.findMany({
      where: { invoiceId: invoice.id, businessId: invoice.businessId },
      select: { amount: true, status: true },
    });
    const { net } = balanceOfStoredRows(Number(invoice.total), payments, invoice.currency);
    const holdsMoney = net > 0;
    const returnedToDraft = invoice.status === 'DRAFT' && (await _static_holdsIssuedMoney(tx, invoice));
    const deletableStatus = invoice.status === 'DRAFT' || invoice.status === 'VOID';
    if (deletableStatus && !holdsMoney && !returnedToDraft) return null;

    const article = /^[AEIOU]/.test(invoice.status) ? 'an' : 'a';
    const what = returnedToDraft ? 'an issued invoice returned to DRAFT' : `${article} ${invoice.status} invoice`;
    const mayVoid = invoice.status !== 'VOID' && isLegalTransition(invoice.status as InvoiceStatus, 'VOID');
    if (holdsMoney) {
      const received = `${normalizeCurrency(invoice.currency)} ${net.toFixed(2)}`;
      return `Cannot delete ${what}: it holds ${received} received; refund the money received first${mayVoid ? ', then void it' : ''}`;
    }
    if (returnedToDraft) {
      return `Cannot delete ${what}: its issued total is still on the books; void it first`;
    }
    return `Cannot delete ${what}: only DRAFT and VOID invoices can be deleted${mayVoid ? '; void it first' : ''}`;
  }

export function _static_markPaidRemaining(total: number, rows: Array<{ amount: number | { toNumber(): number }; status: string }>, currency?: string | null, credited = 0): number {
    const flippedRefund = rows.some((r) => r.status === 'REFUNDED' && Number(r.amount) > 0);
    const balance = creditAwareBalance(computeBalance(total, rows, currency ?? undefined), credited);
    const owedCents = Math.max(0, toCents(balance.total) - toCents(balance.credited));
    if (flippedRefund || toCents(balance.remaining) > owedCents) {
      throw new ConflictException(
        'Cannot mark an invoice paid after one of its payments was refunded; record the payment received instead',
      );
    }
    return balance.remaining;
  }

export function _static_manualProviderPaymentId(invoiceId: string, input: { amount: number; reference?: string; idempotencyKey?: string }, dedupeByReference: boolean): { value: string; keyedOn: 'key' | 'reference' | null } {
    const digest = (material: string) => createHash('sha256').update(material, 'utf8').digest('hex').slice(0, 32);
    const key = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
    if (key.length > 0) {
      return { value: `manual_${invoiceId}_key_${digest(key)}`, keyedOn: 'key' };
    }
    const reference = dedupeByReference && typeof input.reference === 'string' ? input.reference.trim() : '';
    if (reference.length > 0) {
      // V1-22: the amount as stored (cents); for a cent amount this is the same text as before.
      return { value: `manual_${invoiceId}_ref_${digest(`${reference}\n${roundMoney(input.amount).toFixed(2)}`)}`, keyedOn: 'reference' };
    }
    return { value: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, keyedOn: null };
  }

export async function _static_lockInvoiceForPayment(tx: Prisma.TransactionClient, invoiceId: string): Promise<{ status: string; businessId: string; deletedAt: Date | null } | null> {
    const rows = await tx.$queryRaw<Array<{ status: string; businessId: string; deletedAt: Date | null }>>`
      SELECT status::text AS "status", business_id AS "businessId", deleted_at AS "deletedAt"
      FROM invoices WHERE id = ${invoiceId} FOR NO KEY UPDATE`;
    return rows[0] ?? null;
  }

export async function _static_refundedAgainst(db: Prisma.TransactionClient, payment: { businessId: string; invoiceId: string; providerPaymentId: string }): Promise<number> {
    const rows = await db.payment.findMany({
      where: {
        businessId: payment.businessId,
        invoiceId: payment.invoiceId,
        status: 'REFUNDED',
        amount: { lt: 0 },
        reference: payment.providerPaymentId,
      },
      select: { amount: true },
    });
    return sumMoney(rows.map((r) => Math.abs(Number(r.amount))));
  }

export function _static_refundableOf(payment: { amount: number | { toNumber(): number }; provider: string; providerPaymentId: string; reference: string | null }, rows: ReadonlyArray<{ amount: number | { toNumber(): number }; status: string; provider: string; providerPaymentId: string; reference: string | null }>): { amount: number; refusal: string | null } {
    const isRefundRow = (r: { status: string; amount: number | { toNumber(): number } }) =>
      r.status === 'REFUNDED' && Number(r.amount) < 0;
    const linksTo = (
      refund: { provider: string; reference: string | null },
      original: { provider: string; providerPaymentId: string; reference: string | null },
    ) =>
      !!refund.reference &&
      (refund.reference === original.providerPaymentId ||
        (refund.provider === original.provider && refund.reference === original.reference));
    const refunds = rows.filter(isRefundRow);
    const originals = rows.filter((r) => !isRefundRow(r));
    const linked = sumMoney(refunds.filter((r) => linksTo(r, payment)).map((r) => Math.abs(Number(r.amount))));
    const leftLinked = subtractMoney(Number(payment.amount), linked);
    if (!(toCents(leftLinked) > 0)) return { amount: 0, refusal: 'Payment is already refunded' };
    const unmatched = sumMoney(
      refunds
        .filter((r) => r.provider === payment.provider && !originals.some((o) => linksTo(r, o)))
        .map((r) => Math.abs(Number(r.amount))),
    );
    const leftUnmatched = subtractMoney(leftLinked, unmatched);
    if (!(toCents(leftUnmatched) > 0)) {
      return {
        amount: 0,
        refusal: `Payment is already refunded: a ${payment.provider} refund on this invoice that cannot be matched to one payment covers it`,
      };
    }
    const net = balanceOfStoredRows(0, rows).net;
    if (!(toCents(net) > 0)) {
      return { amount: 0, refusal: 'Payment is already refunded: nothing received on this invoice is left to refund' };
    }
    return { amount: Math.min(leftUnmatched, net), refusal: null };
  }

export function _static_providerReportedRefundOf(payment: { provider: string; providerPaymentId: string }, rows: ReadonlyArray<{ amount: number | { toNumber(): number }; status: string; provider: string; providerPaymentId: string; reference: string | null }>, cents: number): string | null {
    const reported = rows.find(
      (r) =>
        r.status === 'REFUNDED' &&
        Number(r.amount) < 0 &&
        r.provider === payment.provider &&
        r.reference === payment.providerPaymentId &&
        !r.providerPaymentId.startsWith('manual_') &&
        Math.abs(toCents(Number(r.amount))) === cents,
    );
    return reported?.providerPaymentId ?? null;
  }

export async function _static_assertDepositPairKeepsCurrency(tx: PrismaTx, invoice: { id: string; businessId: string }, currency: string): Promise<void> {
    const pairedBookings = () =>
      tx.$queryRaw<Array<{ id: string; invoiceId: string | null; depositInvoiceId: string | null }>>`
        SELECT id, invoice_id AS "invoiceId", deposit_invoice_id AS "depositInvoiceId"
        FROM bookings
        WHERE business_id = ${invoice.businessId}
          AND (invoice_id = ${invoice.id} OR deposit_invoice_id = ${invoice.id})
        ORDER BY id`;
    const linked = await pairedBookings();
    if (linked.length === 0) return;
    // SEC-A10b-3: taken in id order, so two edits never wait on each other.
    for (const { id } of linked) {
      const key = `${BOOKING_FINAL_INVOICE_LOCK_NAMESPACE}${id}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    }
    // Re-read under the locks: a final linked meanwhile has committed.
    for (const booking of await pairedBookings()) {
      const final = await _static_readPairedInvoice(tx, invoice.businessId, booking.invoiceId);
      const deposit = await _static_readPairedInvoice(tx, invoice.businessId, booking.depositInvoiceId);
      if (!final || final.status === 'VOID') continue;
      if (!deposit || deposit.status === 'VOID' || depositPosition(deposit).coversCents <= 0) continue;
      const isDeposit = deposit.id === invoice.id;
      const depositCurrency = isDeposit ? currency : normalizeCurrency(deposit.currency);
      const invoiceCurrency = isDeposit ? normalizeCurrency(final.currency) : currency;
      if (depositCurrency === invoiceCurrency) continue;
      const message = isDeposit
        ? `Cannot change the currency of the deposit invoice ${deposit.invoiceNumber} to ${currency}: the final invoice ${final.invoiceNumber} nets it in ${invoiceCurrency}, and a deposit is never netted across currencies`
        : `Cannot change the currency of the final invoice ${final.invoiceNumber} to ${currency}: it nets the deposit invoice ${deposit.invoiceNumber} in ${depositCurrency}, and a deposit is never netted across currencies`;
      throw new ConflictException({
        code: DEPOSIT_CURRENCY_MISMATCH,
        message,
        depositInvoiceId: deposit.id,
        finalInvoiceId: final.id,
        depositCurrency,
        invoiceCurrency,
      });
    }
  }

export async function _static_readPairedInvoice(tx: PrismaTx, businessId: string, invoiceId: string | null): Promise<SettlementInvoice | null> {
    if (!invoiceId) return null;
    const rows = await tx.$queryRaw<Array<Pick<SettlementInvoice, 'id' | 'invoiceNumber' | 'status' | 'total' | 'currency'>>>`
      SELECT id, invoice_number AS "invoiceNumber", status::text AS "status", total, currency
      FROM invoices WHERE id = ${invoiceId} AND business_id = ${businessId}`;
    const row = rows[0];
    if (!row) return null;
    const payments = await tx.$queryRaw<SettlementInvoice['payments']>`
      SELECT amount, status FROM payments
      WHERE invoice_id = ${invoiceId} AND business_id = ${businessId}
      ORDER BY created_at ASC, id ASC`;
    const creditNotes = await tx.$queryRaw<SettlementInvoice['creditNotes']>`
      SELECT amount FROM credit_notes
      WHERE invoice_id = ${invoiceId} AND business_id = ${businessId} AND status = 'APPLIED'`;
    return { ...row, payments, creditNotes };
  }

export async function _static_holdsIssuedMoney(tx: Prisma.TransactionClient, invoice: { id: string; businessId: string }): Promise<boolean> {
    const businessId = invoice.businessId;
    const posting = await tx.financialTransaction.findFirst({
      where: { businessId, sourceType: 'Invoice', sourceId: invoice.id },
      select: { id: true },
    });
    if (posting) return true;
    const creditNote = await tx.creditNote.findFirst({ where: { businessId, invoiceId: invoice.id }, select: { id: true } });
    return Boolean(creditNote);
  }

export async function _static_assertTotalCoversHeldMoney(tx: Prisma.TransactionClient, invoice: { id: string; businessId: string; currency: string | null; total: number | { toNumber(): number } }, newTotal: number): Promise<void> {
    const storedCents = toCents(Number(invoice.total));
    if (toCents(newTotal) >= storedCents) return;
    const rows = await tx.$queryRaw<Array<{ amount: number; status: string }>>`
      SELECT amount, status FROM payments
      WHERE invoice_id = ${invoice.id} AND business_id = ${invoice.businessId}
        AND status IN ('SUCCESSFUL', 'REFUNDED')`;
    const balance = balanceOfStoredRows(newTotal, rows, invoice.currency);
    if (!balance.isOverpaid) return;
    const currency = normalizeCurrency(invoice.currency);
    const held = `${currency} ${balance.net.toFixed(2)}`;
    const floor = fromCents(Math.min(storedCents, toCents(balance.net)));
    throw new ConflictException(
      `Cannot set the total of this invoice below the money it holds: it holds ${held} received net of refunds, ` +
        `and the edit would make its total ${currency} ${balance.total.toFixed(2)}; refund the difference first, or keep the total at ${currency} ${floor.toFixed(2)} or more`,
    );
  }

export function _static_keyInitiatedBy(actorId: string | null | undefined, initiatedBy: string | null | undefined): string | null {
    return isSystemActor(actorId) && initiatedBy && !isSystemActor(initiatedBy) ? initiatedBy : null;
  }

export function _static_newPaymentLinkToken(): string {
    return randomBytes(24).toString('base64url');
  }

export function _static_paymentLinkExpiry(expiresInDays: unknown): Date | undefined {
    if (expiresInDays === undefined || expiresInDays === null) return undefined;
    const days = expiresInDays as number;
    const at = typeof days === 'number' && Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400000) : null;
    if (!at || !Number.isFinite(at.getTime())) {
      throw new BadRequestException('expiresInDays must be a positive number of days');
    }
    return at;
  }

export function _static_liveLinkWhere(): Prisma.PaymentLinkWhereInput {
    return { active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] };
  }
