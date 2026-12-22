import { BadRequestException } from '@nestjs/common';
import { getContactEventCategory } from '@keyflow/shared';
import type { ContactEvent, Prisma } from '@prisma/client';

export const CONTACT_EVENTS_DEFAULT_LIMIT = 20;

export const CONTACT_EVENTS_MAX_LIMIT = 200;

export const MAX_CONTACT_EVENT_CURSOR_LENGTH = 512;

export function encodeContactEventCursor(event: { createdAt: Date; id: string }): string {
  return Buffer.from(
    JSON.stringify({ createdAt: event.createdAt.toISOString(), id: event.id }),
    'utf8',
  ).toString('base64url');
}

export function decodeContactEventCursor(raw: string): { createdAt: Date; id: string } {
  if (
    typeof raw !== 'string' ||
    raw.length === 0 ||
    raw.length > MAX_CONTACT_EVENT_CURSOR_LENGTH ||
    !/^[A-Za-z0-9_-]+$/.test(raw)
  ) {
    throw new BadRequestException('Invalid cursor');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException('Invalid cursor');
  }
  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== 2 || !Object.prototype.hasOwnProperty.call(obj, 'createdAt') || !Object.prototype.hasOwnProperty.call(obj, 'id')) {
    throw new BadRequestException('Invalid cursor');
  }
  if (typeof obj.createdAt !== 'string' || typeof obj.id !== 'string') {
    throw new BadRequestException('Invalid cursor');
  }
  // SEC-P66-2: reject empty/oversized IDs, ASCII C0/DEL control characters, and unpaired UTF-16 surrogates.
  if (
    obj.id.length === 0 ||
    obj.id.length > 128 ||
    // eslint-disable-next-line no-control-regex
    /[\x00-\x1f\x7f]/.test(obj.id) ||
    Buffer.from(obj.id, 'utf8').toString('utf8') !== obj.id
  ) {
    throw new BadRequestException('Invalid cursor');
  }
  // SEC-P66-1 / COR-P66-1: require strict 4-digit positive UTC ISO-8601 timestamp (reject ±YYYYYY and year 0000).
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(obj.createdAt)) {
    throw new BadRequestException('Invalid cursor');
  }
  const createdAt = new Date(obj.createdAt);
  if (
    Number.isNaN(createdAt.getTime()) ||
    createdAt.getUTCFullYear() < 1 ||
    createdAt.getUTCFullYear() > 9999 ||
    createdAt.toISOString() !== obj.createdAt
  ) {
    throw new BadRequestException('Invalid cursor');
  }
  // COR-P66-2: require exact canonical base64url + JSON framing (rejects len%4===1, non-zero trailing bits, invalid UTF-8, whitespace/reordered JSON).
  if (encodeContactEventCursor({ createdAt, id: obj.id }) !== raw) {
    throw new BadRequestException('Invalid cursor');
  }
  return { createdAt, id: obj.id };
}

export type TimelineEntry = {
  id: string;
  type: 'event' | 'note' | 'task' | 'invoice' | 'booking';
  contactId: string;
  contactName?: string;
  contactEmail?: string | null;
  title: string;
  description?: string;
  timestamp: Date;
  meta?: Record<string, unknown>;
};

/**
 * The contact a task list names (GET tasks/due, GET tasks): who it is and how
 * to reach them, never the stored row (notesInternal, custom fields, the stored
 * money fields). W9-CRM-RESIDUALS SEC-L81-3; V1-63 review repair SEC-OB-1 /
 * OB-COR-1 (D-37, D-63, D-90, D-100).
 */
export const CONTACT_TASK_SUMMARY_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  displayName: true,
  email: true,
  phone: true,
  status: true,
} as const satisfies Prisma.ContactSelect;

/**
 * The top-level ContactEvent data fields that carry an amount, as the copy
 * writers put them (an invoice or order total, a payment, a refund, a
 * storefront booking's deposit, a referral's invoice total).
 */
export const MONEY_DATA_KEYS = ['amount', 'total', 'subtotal', 'invoiceTotal', 'totalPaid', 'paymentAmount', 'refundAmount', 'depositAmount'] as const;

/**
 * W4-FEED-COPY-COMPLETE review SEC-FCC-1 (owner rulings D-90 and D-63, the
 * V1-84 timeline rule): the Activity category of a ContactEvent's CRM copy.
 *
 * A copy that carries money is COMMERCE, which canReadActivityRow
 * (timeline-visibility.ts) reads as a revenue row, so a member without revenue
 * read is not served its amount: every sales_revenue type (@keyflow/shared
 * getContactEventCategory), and any other type whose data carries an amount
 * (MONEY_DATA_KEYS: store_order.paid / refunded, checkout.*, payment.completed,
 * a storefront booking.created's deposit, a referral note.created's invoice
 * total). The map this replaces was keyed by category names @keyflow/shared no
 * longer uses ('revenue', 'booking', 'payment', ...), so every copy was CONTACT
 * and a member with crm read and revenue 'none' read those amounts.
 *
 * Every other copy stays CONTACT, as it has been written since those names
 * changed, so ?category=CONTACT keeps returning it (V55-12a parity).
 */
export function contactEventCopyCategory(type: string, data: unknown): 'COMMERCE' | 'CONTACT' {
  if (getContactEventCategory(type) === 'sales_revenue') return 'COMMERCE';
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const fields = data as Record<string, unknown>;
    if (MONEY_DATA_KEYS.some((key) => fields[key] !== null && fields[key] !== undefined)) return 'COMMERCE';
  }
  return 'CONTACT';
}

/**
 * A ContactEvent as the feed rule (canReadActivityRow, timeline-visibility.ts)
 * judges it: the row of its CRM copy (module crm, naming the contact; logEvent),
 * its type as action and type, its data. GET contacts/:contactId/events
 * (listContactEvents) and the highlights timeline (buildTimeline withoutMoney;
 * W10-MONEY-SIGNALS-REST review repair SEC-W10MSR-1, owner rulings D-100, D-90
 * and D-63) judge the same row.
 */
export function contactEventActivityRow(event: Pick<ContactEvent, 'type' | 'contactId' | 'data'>) {
  return { module: 'crm', action: event.type, type: event.type, contactId: event.contactId, data: event.data };
}

/** The ContactEvents buildTimeline reads: the 10 newest. */
export const TIMELINE_EVENTS = 10;

/** The batch buildTimeline reads money-free events in (eventsWithoutMoney). */
export const EVENT_SCAN_BATCH = 100;

export const NOTE_EVENT_PREVIEW_MAX = 120;

export function formatNoteEventPreview(body: string): string {
  const normalized = body.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const chars = Array.from(normalized);
  return chars.length > NOTE_EVENT_PREVIEW_MAX
    ? `${chars.slice(0, NOTE_EVENT_PREVIEW_MAX).join('')}…`
    : normalized;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
