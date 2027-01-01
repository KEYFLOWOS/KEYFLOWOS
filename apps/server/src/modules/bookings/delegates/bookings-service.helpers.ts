import { ConflictException, HttpException } from '@nestjs/common';
import { Booking, BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';

/** V1-64: the provider names a refused public booking's message uses. */
export const PUBLIC_BOOKING_PROVIDER_NAMES: Record<string, string> = { WIPAY: 'WiPay', PAYPAL: 'PayPal', STRIPE: 'Stripe' };

export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

export type BusinessHoursMap = Record<string, DayHours>;

export const REMINDER_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Placeholder until BusinessGenome carries a per-business rebook interval.
 * Named as a constant rather than buried inline so the day it moves, grep finds
 * exactly one site.
 */
export const REBOOK_AFTER_DAYS = 42;

/**
 * Structural, not `BookingWithRelations`.
 *
 * The completion path hands this helper a booking selected with a NARROW
 * contact (`id, firstName, lastName, email, phone`), so demanding the full
 * relation type would force a widening cast at the only call site — and a cast
 * there would silently accept a future caller whose select is narrower still.
 * Naming exactly the four fields used means the compiler checks the contract
 * rather than the shape.
 */
export type RebookableBooking = {
  id: string;
  contactId: string | null;
  startTime: Date | null;
  endTime: Date | null;
  contact?: { firstName: string | null; lastName: string | null } | null;
  service?: { name: string } | null;
};

export type BookingWithRelations = Prisma.BookingGetPayload<{
  include: { contact: true; service: true };
}>;

export type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

/** A booking's claim on a calendar: what assertSlotFree compares and claimSlot locks. */
export type SlotParams = {
  businessId: string;
  serviceId: string;
  staffId?: string | null;
  start: Date;
  end: Date;
  bufferMins?: number | null;
  excludeBookingId?: string;
  excludeBookingIds?: string[];
};

export const RELEASABLE_INVOICE_STATUSES: ReadonlySet<string> = new Set(['DRAFT', 'VOID']);

export const BLOCKING_PAYMENT_STATUSES: ReadonlySet<string> = new Set(['SUCCESSFUL', 'COMPLETED', 'PAID', 'PENDING']);

/** Minutes in a day on the business's clock: the picker's candidate starts stay below it. */
export const MINUTES_PER_DAY = 1440;

/**
 * V1-16 (M41): the slot claim's advisory lock. One transaction-scoped lock per
 * business and resource (the staff member, else the service: exactly what
 * assertSlotFree compares), so claims on one calendar commit one after another
 * and claims on different calendars do not wait for each other. Transaction
 * scoped because the pooler runs in transaction mode: Postgres releases it at
 * commit or rollback, on whichever connection the transaction had.
 */
export const SLOT_LOCK_NAMESPACE = 'booking-slot:';

export const SLOT_CLAIM_TX_OPTIONS = { maxWait: 5_000, timeout: 10_000 } as const;

/** Statuses that give the slot back: the ones assertSlotFree's `notIn` does not count. */
export const SLOT_RELEASING_STATUSES: BookingStatus[] = ['CANCELLED', 'NO_SHOW'];

export const holdsSlot = (status: BookingStatus) => !SLOT_RELEASING_STATUSES.includes(status);

/** What a status write needs to know about the booking to decide whether it claims a slot. */
export type StatusWriteTarget = Pick<Booking, 'id' | 'businessId' | 'serviceId' | 'staffId' | 'startTime' | 'endTime' | 'status'>;

/**
 * V1-28 (M42): the statuses a paid invoice confirms. Both hold the slot, as
 * CONFIRMED does, so the move is a conditional update and never a claim.
 */
export const AWAITING_CONFIRMATION: BookingStatus[] = ['PENDING', 'UNCONFIRMED'];

/**
 * V1-28 (CF-43): one booking's final invoice is drawn up under this lock, so
 * two completions (or a completion and the Create-invoice button) racing for
 * it draw up one; the second waits and finds it.
 */
export const FINAL_INVOICE_LOCK_NAMESPACE = 'booking-final-invoice:';

/** D-26: Booking.paymentStatus once a customer cancel has forfeited a paid deposit. */
export const DEPOSIT_FORFEITED = 'DEPOSIT_FORFEITED';

/** The completion answer's code for an invoice that was not drawn up (V1-28 review, SEC-V28-1). */
export const INVOICE_NOT_CREATED = 'INVOICE_NOT_CREATED';

/**
 * D-59 (FOLLOW3-A10): the code of a final invoice refused because the
 * booking's live deposit is in another currency than the final invoice (the
 * business currency). D-13 is one currency per business: a deposit is never
 * netted across currencies, nothing is written, the operator settles by hand.
 *
 * Shipped envelope (review CR-A10-1): POST create-invoice answers 409 with this
 * code. The status route keeps V1-28's contract (completion never fails on
 * its invoicing): the booking is COMPLETED and the answer carries invoicing
 * FAILED with this code, no final invoice. D-59's text ("completion refuses
 * with 409") is to be reconciled with this envelope in BUILD-MAP-001.
 */
export const DEPOSIT_CURRENCY_MISMATCH = 'DEPOSIT_CURRENCY_MISMATCH';

/**
 * D-59: the refusal of a final invoice that nets (or would net) the live
 * deposit in another currency. `final` is the final invoice already drawn up
 * when the pairing is re-checked after the fact (review SEC-A10-1).
 */
export function depositCurrencyMismatch(
  deposit: { id: string; invoiceNumber: string | null },
  depositCurrency: string,
  invoiceCurrency: string,
  final?: { id: string; invoiceNumber: string | null },
): ConflictException {
  const finalPart = final
    ? `the final invoice ${final.invoiceNumber} that nets it is in ${invoiceCurrency}`
    : `the final invoice would be in ${invoiceCurrency}`;
  return new ConflictException({
    code: DEPOSIT_CURRENCY_MISMATCH,
    message: `The deposit invoice ${deposit.invoiceNumber} is in ${depositCurrency} but ${finalPart}; a deposit is never netted across currencies. Settle the balance by hand.`,
    depositInvoiceId: deposit.id,
    depositCurrency,
    invoiceCurrency,
    ...(final ? { finalInvoiceId: final.id } : {}),
  });
}

/** The completion answer's code for a final invoice that was not drawn up: D-59's refusal keeps its own code. */
export function completionInvoiceCode(err: unknown): typeof INVOICE_NOT_CREATED | typeof DEPOSIT_CURRENCY_MISMATCH {
  const response = err instanceof ConflictException ? err.getResponse() : null;
  return response && typeof response === 'object' && (response as { code?: unknown }).code === DEPOSIT_CURRENCY_MISMATCH
    ? DEPOSIT_CURRENCY_MISMATCH
    : INVOICE_NOT_CREATED;
}

/**
 * V1-28 review (SEC-V28-1): the invoiceError an operator reads, at the level
 * GlobalHttpExceptionFilter would answer the same failure: a 4xx
 * HttpException's own message (a refusal meant for the caller); anything else
 * (a database or programming error, whose text carries server paths, source
 * excerpts and column names) a fixed sentence. The detail is logged.
 */
export function completionInvoiceError(err: unknown): string {
  // D-59: a refused pairing may concern a final invoice already drawn up
  // (review SEC-A10-1), so its lead does not say "could not be created".
  const lead = completionInvoiceCode(err) === DEPOSIT_CURRENCY_MISMATCH
    ? 'The booking is completed, but its final invoice is refused'
    : 'The booking is completed, but its invoice could not be created';
  if (err instanceof HttpException && err.getStatus() < 500 && err.message) return `${lead}: ${err.message}`;
  return `${lead}. Use Create invoice on the booking to try again.`;
}

/**
 * V1-28 (CF-43): what drawing up a booking's final invoice did. The final
 * invoice bills the price LESS what the booking's live deposit invoice (not
 * VOID, not deleted) covers of it (depositPosition): an unpaid deposit is
 * still owed on its own invoice and covers what it bills, a PAID one covers
 * the money it holds (less refunds), and a credited one only what it still
 * bills; so deposit + final == price. NOT_REQUIRED: nothing is owed beyond
 * the deposit, or there is nothing to bill (free service, no contact).
 */
export type FinalInvoiceOutcome =
  | {
      status: 'CREATED' | 'EXISTING';
      invoiceId: string;
      invoiceNumber: string | null;
      amount: number;
      depositInvoiceId: string | null;
      depositAmount: number;
    }
  | { status: 'NOT_REQUIRED'; invoiceId: null; reason: string; depositInvoiceId: string | null; depositAmount: number };

/** The completion response's invoicing outcome: FAILED is explicit, never swallowed (V1-28), and never the raw error text. */
export type CompletionInvoicing =
  | FinalInvoiceOutcome
  | { status: 'FAILED'; invoiceId: null; code: typeof INVOICE_NOT_CREATED | typeof DEPOSIT_CURRENCY_MISMATCH; error: string };

/** D-26: the forfeit recorded on a booking cancelled after its deposit was paid. */
export interface DepositForfeit {
  depositInvoiceId: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
}

/** An instant as a wall clock reads it: calendar day, weekday (0 = Sunday), minutes past midnight. */
export interface WallClock {
  year: number;
  month: number;
  day: number;
  weekday: number;
  minutes: number;
}

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const wallClockFormats = new Map<string, Intl.DateTimeFormat>();

/** Throws RangeError for a zone this runtime does not know. */
export function wallClockFormat(timeZone: string): Intl.DateTimeFormat {
  let format = wallClockFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
    wallClockFormats.set(timeZone, format);
  }
  return format;
}

/**
 * V1-16 (CF-44): `instant` on the business's clock. Opening hours and staff
 * hours are wall-clock times in Business.timezone; they were read with
 * getHours/getDay, the SERVER's clock, which in production (TZ unset) is UTC,
 * so a UTC-4 business's 13:00-17:00 was refused. No zone means the server's,
 * as before, through the same Date getters.
 */
export function wallClock(instant: Date, timeZone: string | undefined): WallClock {
  if (!timeZone) {
    return {
      year: instant.getFullYear(),
      month: instant.getMonth() + 1,
      day: instant.getDate(),
      weekday: instant.getDay(),
      minutes: instant.getHours() * 60 + instant.getMinutes(),
    };
  }
  const parts: Record<string, string> = {};
  for (const part of wallClockFormat(timeZone).formatToParts(instant)) parts[part.type] = part.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: WEEKDAY_NAMES.indexOf(parts.weekday),
    minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute),
  };
}

/**
 * The instant at which the business's clock reads `minutes` past midnight on
 * year-month-day: the UTC reading shifted by the zone's offset, taken twice so
 * a day that changes offset (DST) lands on the offset in force at that time.
 */
export function zonedInstant(year: number, month: number, day: number, minutes: number, timeZone: string | undefined): Date {
  if (!timeZone) return new Date(year, month - 1, day, 0, minutes);
  const asUtc = Date.UTC(year, month - 1, day, 0, minutes);
  const offsetAt = (ms: number) => {
    const clock = wallClock(new Date(ms), timeZone);
    return Date.UTC(clock.year, clock.month - 1, clock.day, 0, clock.minutes) - (ms - (ms % 60_000));
  };
  const first = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(first));
}
