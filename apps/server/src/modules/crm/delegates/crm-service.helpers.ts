import type { Contact, Prisma } from '@prisma/client';
import { ContactCreatedPayload } from '../../../core/event-bus/events.types';
import { type ContactStatus } from '../crm.constants';
import { type ContactMeta, type ContactWithStats } from '../crm-stats.service';
import { ContactAuditActor, type ContactAuditWriteOptions } from '../privacy/contact-audit.service';
import { normalizePhone } from '../crm-duplicate.util';

/**
 * Optional request-scoped audit context that controllers can plumb
 * through to mutation methods so per-contact audit entries capture
 * actor/IP/UA. All fields are optional; when omitted the audit entry
 * is recorded with a SYSTEM actor.
 */
export interface AuditContext {
  actor?: ContactAuditActor | null;
  ip?: string | null;
  userAgent?: string | null;
  reason?: string | null;
}

/**
 * W3-V1-55c review (SEC-V55C-1, CR-V155c-1; owner ruling D-90, on D-08): the
 * contact.created bus payload createContact emits. Beside ContactCreatedPayload
 * it carries the actor the contact's contact.created ContactEvent records
 * (eventActor of the audit context: USER and the member for POST /contacts,
 * none for a caller that names no actor). Since that ContactEvent has no
 * Activity copy (meta.feedCopy=false), ActivityEventListener's 'New contact'
 * is the create's one feed row, and it names this actor as the copy did.
 */
export type ContactCreatedEmit = ContactCreatedPayload & { actorType?: string; actorId?: string };

export type ContactSortBy = 'name' | 'newest' | 'oldest' | 'revenue' | 'score' | 'lastInteraction';

export type ContactListOptions = {
  businessId: string;
  status?: string;
  search?: string;
  hasUnpaidInvoices?: boolean;
  hasUpcomingBookings?: boolean;
  hasOpenDeals?: boolean;
  dealStageIds?: string[];
  staleDays?: number;
  newThisWeek?: boolean;
  tags?: string[];
  ownerId?: string;
  lifecycleStage?: string;
  companyName?: string;
  industry?: string;
  city?: string;
  country?: string;
  segment?: string;
  doNotContact?: boolean;
  ageGroups?: string[];
  relationshipTypes?: string[];
  priorities?: string[];
  relationshipHealth?: string[];
  pipelineStages?: string[];
  favorite?: boolean;
  includeArchived?: boolean;
  bestChannels?: string[];
  bestTimeNow?: boolean;
  bestTimeNowIds?: string[];
  skip?: number;
  take?: number;
  cursor?: string;
  includeStats?: boolean;
  sortBy?: ContactSortBy;
  sortOrder?: 'asc' | 'desc';
  minRevenue?: number;
  /**
   * When provided, applies M7 ownership/visibility scoping based on the
   * caller's effective CRM permissions. Server callers (cron, internal
   * jobs) can omit this to bypass scoping.
   */
  actorUserId?: string;
  /**
   * Restrict the result set to contacts owned by `actorUserId`. Used by
   * the "My Book" smart view in the web UI.
   */
  ownedByActor?: boolean;
};

export type ContactExtraAttributes = {
  displayName?: string | null;
  secondaryEmail?: string | null;
  secondaryPhone?: string | null;
  whatsappNumber?: string | null;
  preferredChannel?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  timezone?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  industry?: string | null;
  ownerId?: string | null;
  lifecycleStage?: string | null;
  sourceDetail?: string | null;
  segment?: string | null;
  language?: string | null;
  marketingOptIn?: boolean | null;
  doNotContact?: boolean | null;
  notesInternal?: string | null;
  ageGroup?: string | null;
  relationshipType?: string | null;
  pipelineStage?: string | null;
  relationshipHealth?: string | null;
  nextActionAt?: string | null;
  nextActionType?: string | null;
  priority?: string | null;
  favorite?: boolean | null;
  archivedAt?: string | null;
};

/**
 * What a Prisma P2002 `meta.target` may say when a contact write lands on an
 * identity unique: the identity column, the SQL-only partial index over live
 * rows (D-16), or the full index it replaced (a database the migration has not
 * reached yet).
 */
export const CONTACT_IDENTITY_UNIQUE: Record<'email' | 'phone', readonly string[]> = {
  email: ['email_normalized', 'contacts_business_id_email_normalized_live_key', 'contacts_business_id_email_normalized_key'],
  phone: ['phone_normalized', 'contacts_business_id_phone_normalized_live_key', 'contacts_business_id_phone_normalized_key'],
};

/**
 * The identity field a Prisma P2002 landed on ('email' or 'phone'), or null
 * when `err` is not a P2002 on a contact identity unique. Exported for the
 * other un-delete of a contact, ContactPrivacyService.cancelForget
 * (FOLLOW3-D8).
 */
export function contactIdentityViolation(err: unknown): 'email' | 'phone' | null {
  const known = err as { code?: unknown; meta?: { target?: unknown } } | null;
  if (!known || typeof known !== 'object' || known.code !== 'P2002') return null;
  const target = known.meta?.target;
  const names = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return names.some((n) => CONTACT_IDENTITY_UNIQUE.email.includes(n)) ? 'email'
    : names.some((n) => CONTACT_IDENTITY_UNIQUE.phone.includes(n)) ? 'phone'
      : null;
}

/**
 * A contact write whose phone a live contact of the tenant already holds under
 * another key (WA-E164-SERVER): a number stored before phones were kept in
 * E.164 ('868-555-0160', key '8685550160') is the same number as the E.164 key
 * the write would store ('+18685550160'), but the identity unique only sees
 * equal keys. Raised inside the write's transaction, before anything is
 * written; rejectContactIdentityTaken answers it as the same bounded 409
 * contact_phone_taken a P2002 on the phone unique gets.
 */
export class ContactPhoneHeldError extends Error {
  constructor(readonly holderIds: readonly string[]) {
    super('contact_phone_taken');
    this.name = 'ContactPhoneHeldError';
  }
}

/**
 * The identity key a contact write stores for its phone (Contact.phoneNormalized,
 * normalizePhone's digits-and-'+'), or null when the phone has no digit
 * (WA-E164-SERVER): such a phone ('ask at the front desk') is kept as typed
 * and flagged, and its key was '', which the identity unique read as one
 * number, so a second contact so written answered 409.
 */
export function phoneIdentityKey(phone: string | null | undefined): string | null {
  const key = normalizePhone(phone);
  return key && /\d/.test(key) ? key : null;
}

/**
 * PR196-CRM-LIFECYCLE (owner ruling D-81): the statuses a paid invoice moves
 * to CLIENT. Forward-only: every other status (CLIENT, LOST, ...) is left as it is.
 */
export const PAID_INVOICE_MOVES_FROM: readonly ContactStatus[] = ['LEAD', 'PROSPECT'];

/** The source of the D-81 status event and follow-up task (as PR #196 named it). */
export const LIFECYCLE_SOURCE = 'lifecycle-automation';

/** The D-81 follow-up task: its title (as PR #196 named it) and when it is due (7 days after the move). */
export const LIFECYCLE_FOLLOW_UP_TITLE = 'Post-payment customer check-in & follow-up';

export const LIFECYCLE_FOLLOW_UP_DUE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * W8-MONEY-SIGNALS (owner ruling D-100; CR-W7CMV-2): the stored Contact
 * riskFlags / opportunities entries derived from the contact's invoices and
 * quotes (revenue rows, D-63), which GET contacts/:contactId already withholds
 * from a member without revenue read (CrmStatsService.contactDetail,
 * REVENUE_RISK_FLAGS / REVENUE_OPPORTUNITIES in crm-stats.service.ts,
 * SEC-W7CMV-3). The list withholds the same entries;
 * test/money-signals.integration.test.ts pins the two reads to agree.
 */
export const LIST_REVENUE_RISK_FLAGS: ReadonlySet<string> = new Set(['unpaid_invoices', 'poor_payment_history', 'declining_engagement']);

export const LIST_REVENUE_OPPORTUNITIES: ReadonlySet<string> = new Set(['pending_quotes', 'upsell_ready']);

/** A stored riskFlags / opportunities list without the `revenue` entries; any other stored value as it is. */
export function withoutRevenueEntries(value: Prisma.JsonValue | null, revenue: ReadonlySet<string>): Prisma.JsonValue | null {
  return Array.isArray(value) ? value.filter((entry) => !(typeof entry === 'string' && revenue.has(entry))) : value;
}

/**
 * W8-MONEY-SIGNALS (owner ruling D-100): a stored Contact row as a member
 * without revenue read is served it. Every stored field worked out from the
 * contact's invoices or quotes is withheld:
 * - CR-W7CMV-2 (GET contacts/:contactId's rule, V55-13h / V55-13i): the stored
 *   amounts (lifetimeValue, averageSpend) and the paid / total invoice score
 *   (paymentReliability) null, riskFlags / opportunities without their revenue
 *   entries;
 * - review repair SEC-W8MS-1: the stored leadScore, which carries the invoice
 *   terms (CrmStatsService.attachContactStats writes +10 a paid and -5 an
 *   unpaid invoice; ContactInsightService.computeContactIntelligenceFields
 *   scores the paid total), is `moneyFreeLeadScore`: the score worked out with
 *   no invoice read (meta.leadScore of the same response), or null where the
 *   response has none, so `leadScore - meta.leadScore` gives nothing back;
 * - review repair SEC-W8MS-4: the other fields computeContactIntelligenceFields
 *   works out from the invoices (nextBestAction 'Send invoice reminder' and
 *   followUpPriority 'URGENT' for an unpaid invoice, conversionProbability its
 *   lead score, referralLikelihood and responsivenessScore with paid-total and
 *   paid-invoice terms) null.
 * Every other stored field is served as it is.
 */
export function withoutStoredMoney<T extends Contact>(contact: T, moneyFreeLeadScore: number | null): T {
  return {
    ...contact,
    lifetimeValue: null,
    averageSpend: null,
    paymentReliability: null,
    riskFlags: withoutRevenueEntries(contact.riskFlags, LIST_REVENUE_RISK_FLAGS),
    opportunities: withoutRevenueEntries(contact.opportunities, LIST_REVENUE_OPPORTUNITIES),
    leadScore: moneyFreeLeadScore,
    conversionProbability: null,
    nextBestAction: null,
    followUpPriority: null,
    referralLikelihood: null,
    responsivenessScore: null,
  };
}

/**
 * W8-MONEY-SIGNALS (owner ruling D-100; CR-W7CMV-2): a GET contacts row as a
 * member without revenue read is served it: the stored fields as
 * withoutStoredMoney serves them, and, with includeStats, meta's invoice
 * figures 0 (null for the oldest unpaid due date) and its lead score without
 * the invoice terms (+10 a paid, -5 an unpaid invoice), as the detail's meta
 * is worked out with no invoice read; the row's leadScore is that score
 * (review repair SEC-W8MS-1), null without includeStats. Deal figures (open
 * deals, top open deal) are CRM pipeline rows the deal routes serve on crm
 * read and stay. Also the rows of GET .../highlights' segments (SEC-W8MS-3,
 * crm.controller.ts).
 */
export function withoutListMoney(contact: ContactWithStats): ContactWithStats {
  const meta: ContactMeta | undefined = contact.meta
    ? {
        ...contact.meta,
        leadScore: contact.meta.leadScore - contact.meta.paidInvoices * 10 + contact.meta.unpaidInvoices * 5,
        outstandingBalance: 0,
        unpaidInvoices: 0,
        paidInvoices: 0,
        oldestUnpaidInvoiceDueAt: null,
        totalRevenue: 0,
        invoiceCount: 0,
      }
    : undefined;
  const served = withoutStoredMoney(contact, meta ? meta.leadScore : null);
  if (meta) served.meta = meta;
  return served;
}

/** What CrmService's audit helpers record for one contact (actor, ip and user agent from `ctx`). */
export interface AuditContactInput {
  businessId: string;
  contactId: string;
  action: ContactAuditWriteOptions['action'];
  before?: unknown;
  after?: unknown;
  entityType?: ContactAuditWriteOptions['entityType'];
  entityId?: string | null;
  ctx?: AuditContext | null;
  extraReason?: string | null;
}
