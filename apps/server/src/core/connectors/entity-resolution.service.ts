import { Injectable, Logger, Inject } from '@nestjs/common';
import { runForTenant } from '../tenant/tenant-context';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import {
  buildEntityBlockingKeys,
  evaluateEntityResolution,
  normalizeCanonicalEmail,
  normalizePhoneE164,
  resolveDefaultDialCode,
  type EntityPairScore,
  type EntityRecord,
  type EntityResolutionDecision,
} from '@keyflow/shared';
import { PrismaService } from '../prisma/prisma.service';
import { contactPhoneRead, livePhoneKeyHolderIds } from '../../modules/crm/crm-duplicate.util';

export interface ExternalEntity {
  source: string;
  externalId?: string;
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  taxId?: string;
  dateOfBirth?: string;
  metadata?: Record<string, unknown>;
}

export interface ResolvedEntity {
  contactId: string;
  isNew: boolean;
  merged: boolean;
  matchedOn: string;
  decision?: EntityResolutionDecision;
  confidence?: number;
  reviewCandidates?: readonly EntityPairScore[];
}

export interface ResolvedPayment {
  paymentId: string | null;
  contactId: string | null;
  found: boolean;
  matchedOn: string;
}

export interface ResolvedBooking {
  bookingId: string | null;
  contactId: string | null;
  found: boolean;
  matchedOn: string;
}

export interface ResolvedInvoice {
  invoiceId: string | null;
  contactId: string | null;
  found: boolean;
  matchedOn: string;
}

export type MergeFieldPrecedence = 'keep_existing' | 'prefer_newest' | 'prefer_source';

export interface MergeRuleConfig {
  fieldPrecedence: MergeFieldPrecedence;
  matchOrder: Array<'external_id' | 'email' | 'phone'>;
  autoCreateContacts: boolean;
  trustedSources: string[];
}

const DEFAULT_MERGE_RULES: MergeRuleConfig = {
  fieldPrecedence: 'keep_existing',
  matchOrder: ['external_id', 'email', 'phone'],
  autoCreateContacts: true,
  trustedSources: [],
};

/**
 * Sources whose phone is always an international number, delivered without its '+'
 * (FU-PHONE-COUNTRY-DUPLICATES): a WhatsApp sender is its wa_id, the country code and number
 * ('447911123456', Meta), never a local number of the business's country. Twilio's WhatsApp
 * address ('whatsapp:+18685550101') carries its '+' and is read the same way from any source.
 */
const INTERNATIONAL_PHONE_SOURCES: ReadonlySet<string> = new Set(['whatsapp']);

/** A phone as a contact write stores it (contactPhoneRead), with the country it was read under. */
type ReadPhone = ReturnType<typeof contactPhoneRead> & { country: string | null };

/** A unique violation (P2002): another writer took the email or phone key meanwhile. */
function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === 'P2002';
}

@Injectable()
export class EntityResolutionService {
  private readonly logger = new Logger(EntityResolutionService.name);
  private mergeRules: MergeRuleConfig = { ...DEFAULT_MERGE_RULES };

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  configureMergeRules(rules: Partial<MergeRuleConfig>): void {
    this.mergeRules = { ...this.mergeRules, ...rules };
    this.logger.log(`Merge rules updated: fieldPrecedence=${this.mergeRules.fieldPrecedence}, matchOrder=${this.mergeRules.matchOrder.join(',')}`);
  }

  getMergeRules(): MergeRuleConfig {
    return { ...this.mergeRules };
  }

  /**
   * The phone as a contact write stores it (FU-PHONE-COUNTRY-DUPLICATES, owner ruling D-211): read
   * under the business's country (Business.country; unset is Trinidad and Tobago) by the reading
   * POST .../contacts uses (contactPhoneRead), so a variant spelling of a live contact's number is
   * that contact here too. A WhatsApp sender (INTERNATIONAL_PHONE_SOURCES, or Twilio's
   * 'whatsapp:' address) is an international number written without its '+'. Null with no phone.
   */
  private async readPhone(businessId: string, source: string | null | undefined, phone: string | null | undefined): Promise<ReadPhone | null> {
    let typed = phone?.trim();
    if (!typed) return null;
    let international = !!source && INTERNATIONAL_PHONE_SOURCES.has(source);
    if (/^whatsapp:/i.test(typed)) {
      typed = typed.replace(/^whatsapp:/i, '').trim();
      international = true;
    }
    if (international && /^\d/.test(typed)) typed = `+${typed}`;
    const business = await this.prisma.client.business.findUnique({ where: { id: businessId }, select: { country: true } });
    const country = business?.country ?? null;
    return { ...contactPhoneRead(typed, country), country };
  }

  /**
   * The live contact holding the phone (the oldest): its E.164 key, or a key stored before E.164
   * that reads as it under the business's country (livePhoneKeyHolderIds); a number that does not
   * read, by exactly its key. A contact this resolver created before D-211 kept no key: it is
   * found by the E.164 number it stored in `phone`.
   */
  private async phoneHolderId(businessId: string, phone: ReadPhone): Promise<string | null> {
    const [holderId] = await livePhoneKeyHolderIds(this.prisma.client, businessId, phone, phone.country);
    if (holderId) return holderId;
    if (!phone.e164) return null;
    const keyless = await this.prisma.client.contact.findFirst({
      where: { businessId, deletedAt: null, phoneNormalized: null, phone: phone.e164 },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return keyless?.id ?? null;
  }

  /** The live contact holding the email (its key, or the address as stored before keys were written). */
  private async emailHolderId(businessId: string, email: string): Promise<string | null> {
    const byEmail = await this.prisma.client.contact.findFirst({
      where: { businessId, deletedAt: null, OR: [{ emailNormalized: email }, { email }] },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return byEmail?.id ?? null;
  }

  async findContactIdByMatch(
    businessId: string,
    input: { externalId?: string | null; source?: string | null; email?: string | null; phone?: string | null },
  ): Promise<{ contactId: string; matchedOn: 'external_id' | 'email' | 'phone' } | null> {
    const normalizedEmail = input.email ? input.email.trim().toLowerCase() : null;
    let phone: ReadPhone | null | undefined;
    for (const matchType of this.mergeRules.matchOrder) {
      if (matchType === 'external_id' && input.externalId && input.source) {
        const byExternalId = await this.findByExternalId(businessId, input.source, input.externalId);
        if (byExternalId) return { contactId: byExternalId.id, matchedOn: 'external_id' };
      }
      if (matchType === 'email' && normalizedEmail) {
        const byEmail = await this.emailHolderId(businessId, normalizedEmail);
        if (byEmail) return { contactId: byEmail, matchedOn: 'email' };
      }
      if (matchType === 'phone' && input.phone) {
        // D-211: the number read in the business's country, matched against its live holders.
        phone ??= await this.readPhone(businessId, input.source, input.phone);
        const holderId = phone ? await this.phoneHolderId(businessId, phone) : null;
        if (holderId) return { contactId: holderId, matchedOn: 'phone' };
      }
    }
    return null;
  }

  /** In-flight promise serialization per canonical tenant identity key (prevents concurrent webhook race duplicates). */
  private readonly inflightLocks = new Map<string, Promise<unknown>>();

  private async withResolutionLock<T>(lockKey: string | null, fn: () => Promise<T>): Promise<T> {
    if (!lockKey) return fn();
    const prev = this.inflightLocks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.catch(() => undefined).then(() => next);
    this.inflightLocks.set(lockKey, chained);
    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.inflightLocks.get(lockKey) === chained) {
        this.inflightLocks.delete(lockKey);
      }
    }
  }

  private buildCanonicalLockKey(
    businessId: string,
    entity: ExternalEntity,
    dialCode: string,
    phone: ReadPhone | null,
  ): string | null {
    const canonEmail = normalizeCanonicalEmail(entity.email).canonical;
    if (canonEmail) return `${businessId}:email:${canonEmail}`;
    const e164 = phone?.e164 ?? normalizePhoneE164(entity.phone, dialCode).e164;
    if (e164) return `${businessId}:phone:${e164}`;
    if (entity.externalId) return `${businessId}:ext:${entity.source.toLowerCase()}:${entity.externalId}`;
    return null;
  }

  async resolveContact(businessId: string, entity: ExternalEntity): Promise<ResolvedEntity> {
    const normalizedEmail = entity.email?.toLowerCase().trim() || null;
    // FU-PHONE-COUNTRY-DUPLICATES (D-211): the phone as the CRM write stores it, and its key.
    const phone = await this.readPhone(businessId, entity.source, entity.phone);
    const dialCode = resolveDefaultDialCode(phone?.country ?? null);
    const lockKey = this.buildCanonicalLockKey(businessId, entity, dialCode, phone);

    return this.withResolutionLock(lockKey, async () => {
      const matched = await this.matchExisting(businessId, entity, normalizedEmail, phone);
      if (matched) return matched;

      // UH-03 Stage 2-4: Bounded O(n) blocking + Fellegi-Sunter 3-tier probabilistic evaluation
      const probabilistic = await this.matchProbabilistic(businessId, entity, dialCode);
      if (probabilistic?.decision === 'AUTO_LINK' && probabilistic.matchedContactId) {
        await this.enrichContact(probabilistic.matchedContactId, entity);
        if (entity.externalId) {
          await this.storeExternalMapping(businessId, probabilistic.matchedContactId, entity.source, entity.externalId);
        }
        return {
          contactId: probabilistic.matchedContactId,
          isNew: false,
          merged: false,
          matchedOn: 'fellegi_sunter',
          decision: 'AUTO_LINK',
          confidence: probabilistic.confidence,
        };
      }

      if (probabilistic?.decision === 'HUMAN_REVIEW') {
        this.events.emit('entity.resolution.review_required', {
          businessId,
          source: entity.source,
          entity,
          reviewCandidates: probabilistic.reviewCandidates,
          blockingKeys: probabilistic.blockingKeys,
        });
      }

      if (!this.mergeRules.autoCreateContacts) {
        return {
          contactId: '',
          isNew: false,
          merged: false,
          matchedOn: 'none',
          decision: probabilistic?.decision ?? 'CREATE_NEW',
          confidence: probabilistic?.confidence,
          reviewCandidates: probabilistic?.reviewCandidates,
        };
      }

      let newContact;
      try {
        // The identity keys a contact write stores (emailNormalized, phoneNormalized), so the
        // identity uniques and every later write see this contact (D-211; it kept neither before).
        newContact = await this.prisma.client.contact.create({
          data: {
            businessId,
            email: normalizedEmail,
            emailNormalized: normalizedEmail,
            phone: phone?.phone ?? null,
            phoneNormalized: phone?.phoneNormalized ?? null,
            firstName: entity.firstName || null,
            lastName: entity.lastName || null,
            companyName: entity.companyName || null,
            source: entity.source,
            status: 'LEAD',
          },
        });
      } catch (err: unknown) {
        // Another writer created the holder of this email or number since the match: it is this contact.
        if (!isUniqueViolation(err)) throw err;
        const raced = await this.matchExisting(businessId, entity, normalizedEmail, phone);
        if (raced) return raced;
        throw err;
      }

      if (entity.externalId) {
        await this.storeExternalMapping(businessId, newContact.id, entity.source, entity.externalId);
      }

      this.events.emit('contact.created', {
        contact: newContact,
        businessId,
      });

      this.logger.log(`Created new contact ${newContact.id} from ${entity.source} for business ${businessId}`);

      return {
        contactId: newContact.id,
        isNew: true,
        merged: false,
        matchedOn: 'none',
        decision: probabilistic?.decision ?? 'CREATE_NEW',
        confidence: probabilistic?.confidence,
        reviewCandidates: probabilistic?.reviewCandidates,
      };
    });
  }

  /**
   * UH-03: Bounded blocking query + Fellegi-Sunter probabilistic scoring.
   * Safe against partial test mocks where contact.findMany may not be provided.
   */
  private async matchProbabilistic(
    businessId: string,
    entity: ExternalEntity,
    dialCode: string,
  ): Promise<{
    decision: EntityResolutionDecision;
    matchedContactId: string | null;
    confidence: number;
    reviewCandidates: readonly EntityPairScore[];
    blockingKeys: readonly string[];
  } | null> {
    if (typeof this.prisma.client?.contact?.findMany !== 'function') return null;

    const incoming: EntityRecord = {
      source: entity.source,
      externalId: entity.externalId ?? null,
      email: entity.email ?? null,
      phone: entity.phone ?? null,
      firstName: entity.firstName ?? null,
      lastName: entity.lastName ?? null,
      companyName: entity.companyName ?? null,
      taxId: entity.taxId ?? null,
      dateOfBirth: entity.dateOfBirth ?? null,
    };
    const blockingKeys = buildEntityBlockingKeys(incoming, dialCode);
    if (blockingKeys.length === 0) return null;

    const orClauses: Array<Record<string, unknown>> = [];
    const emailNorm = normalizeCanonicalEmail(entity.email);
    if (emailNorm.domain) {
      orClauses.push({ email: { endsWith: `@${emailNorm.domain}`, mode: 'insensitive' } });
    }
    const phoneNorm = normalizePhoneE164(entity.phone, dialCode);
    if (phoneNorm.last7) {
      orClauses.push({ phone: { endsWith: phoneNorm.last7 } });
      orClauses.push({ phoneNormalized: { endsWith: phoneNorm.last7 } });
    }
    if (entity.lastName?.trim()) {
      orClauses.push({ lastName: { equals: entity.lastName.trim(), mode: 'insensitive' } });
    }
    if (entity.companyName?.trim()) {
      orClauses.push({ companyName: { contains: entity.companyName.trim().split(/\s+/)[0], mode: 'insensitive' } });
    }
    if (orClauses.length === 0) return null;

    const rows =
      (await this.prisma.client.contact.findMany({
        where: {
          businessId,
          deletedAt: null,
          OR: orClauses,
        },
        select: {
          id: true,
          email: true,
          phone: true,
          firstName: true,
          lastName: true,
          companyName: true,
        },
        take: 50,
      })) ?? [];

    if (!Array.isArray(rows) || rows.length === 0) return null;

    const candidates: EntityRecord[] = rows.map((r) => ({
      id: r.id,
      email: r.email,
      phone: r.phone,
      firstName: r.firstName,
      lastName: r.lastName,
      companyName: r.companyName,
    }));

    const evaluation = evaluateEntityResolution(incoming, candidates, {
      defaultCountryCode: dialCode,
    });

    return {
      decision: evaluation.decision,
      matchedContactId: evaluation.decision === 'AUTO_LINK' ? evaluation.topMatch?.candidateId ?? null : null,
      confidence: evaluation.topMatch?.posterior ?? 0,
      reviewCandidates: evaluation.reviewCandidates,
      blockingKeys: evaluation.blockingKeys,
    };
  }

  /**
   * The existing contact `entity` is, in the merge rules' order (external id, email, phone),
   * enriched and linked to the source's external id as before; null when none is.
   */
  private async matchExisting(
    businessId: string,
    entity: ExternalEntity,
    normalizedEmail: string | null,
    phone: ReadPhone | null,
  ): Promise<ResolvedEntity | null> {
    for (const matchType of this.mergeRules.matchOrder) {
      if (matchType === 'external_id' && entity.externalId) {
        const byExternalId = await this.findByExternalId(businessId, entity.source, entity.externalId);
        if (byExternalId) {
          await this.enrichContact(byExternalId.id, entity);
          return { contactId: byExternalId.id, isNew: false, merged: false, matchedOn: 'external_id', decision: 'AUTO_LINK', confidence: 1 };
        }
      }

      if (matchType === 'email' && normalizedEmail) {
        const byEmail = await this.emailHolderId(businessId, normalizedEmail);
        if (byEmail) {
          await this.enrichContact(byEmail, entity);
          if (entity.externalId) {
            await this.storeExternalMapping(businessId, byEmail, entity.source, entity.externalId);
          }
          return { contactId: byEmail, isNew: false, merged: false, matchedOn: 'email', decision: 'AUTO_LINK', confidence: 0.99 };
        }
      }

      if (matchType === 'phone' && phone) {
        const byPhone = await this.phoneHolderId(businessId, phone);
        if (byPhone) {
          await this.enrichContact(byPhone, entity);
          if (entity.externalId) {
            await this.storeExternalMapping(businessId, byPhone, entity.source, entity.externalId);
          }
          return { contactId: byPhone, isNew: false, merged: false, matchedOn: 'phone', decision: 'AUTO_LINK', confidence: 0.99 };
        }
      }
    }
    return null;
  }

  async resolvePayment(
    businessId: string,
    opts: { externalId?: string; invoiceId?: string; contactId?: string; payerEmail?: string; amount: number; currency: string; method: string },
  ): Promise<ResolvedPayment> {
    if (opts.externalId) {
      const existing = await this.prisma.client.payment.findFirst({
        where: { businessId, providerPaymentId: opts.externalId },
        include: { invoice: { select: { contactId: true } } },
      });
      if (existing) {
        return { paymentId: existing.id, contactId: existing.invoice?.contactId ?? null, found: true, matchedOn: 'transaction_id' };
      }
    }

    if (opts.invoiceId) {
      const byInvoice = await this.prisma.client.payment.findFirst({
        where: { businessId, invoiceId: opts.invoiceId },
        orderBy: { createdAt: 'desc' },
        include: { invoice: { select: { contactId: true } } },
      });
      if (byInvoice) {
        return { paymentId: byInvoice.id, contactId: byInvoice.invoice?.contactId ?? null, found: true, matchedOn: 'invoice_id' };
      }
    }

    let contactId = opts.contactId ?? null;
    if (!contactId && opts.payerEmail) {
      const resolved = await this.resolveContact(businessId, {
        source: opts.method.toLowerCase(),
        email: opts.payerEmail,
      });
      contactId = resolved.contactId || null;
    }

    return { paymentId: null, contactId, found: false, matchedOn: 'none' };
  }

  async resolveBooking(
    businessId: string,
    opts: { externalId?: string; contactId?: string; clientEmail?: string; clientName?: string },
  ): Promise<ResolvedBooking> {
    if (opts.externalId) {
      const existing = await this.prisma.client.booking.findFirst({
        where: { businessId, calendarEventId: opts.externalId },
      });
      if (existing) {
        return { bookingId: existing.id, contactId: existing.contactId, found: true, matchedOn: 'calendar_event_id' };
      }
    }

    let contactId = opts.contactId ?? null;
    if (!contactId && opts.clientEmail) {
      const resolved = await this.resolveContact(businessId, {
        source: 'booking',
        email: opts.clientEmail,
        firstName: opts.clientName?.split(' ')[0],
        lastName: opts.clientName?.split(' ').slice(1).join(' ') || undefined,
      });
      contactId = resolved.contactId || null;

      if (contactId) {
        const byContact = await this.prisma.client.booking.findFirst({
          where: { businessId, contactId, status: { in: ['CONFIRMED', 'PENDING'] } },
          orderBy: { startTime: 'desc' },
        });
        if (byContact) {
          return { bookingId: byContact.id, contactId, found: true, matchedOn: 'contact_email' };
        }
      }
    }

    return { bookingId: null, contactId, found: false, matchedOn: 'none' };
  }

  async resolveInvoice(
    businessId: string,
    opts: { externalId?: string; invoiceNumber?: string; contactId?: string; clientEmail?: string },
  ): Promise<ResolvedInvoice> {
    if (opts.invoiceNumber) {
      const existing = await this.prisma.client.invoice.findFirst({
        where: { businessId, invoiceNumber: opts.invoiceNumber },
      });
      if (existing) {
        return { invoiceId: existing.id, contactId: existing.contactId, found: true, matchedOn: 'invoice_number' };
      }
    }

    let contactId = opts.contactId ?? null;
    if (!contactId && opts.clientEmail) {
      const resolved = await this.resolveContact(businessId, {
        source: 'invoice',
        email: opts.clientEmail,
      });
      contactId = resolved.contactId || null;

      if (contactId) {
        const byContact = await this.prisma.client.invoice.findFirst({
          where: { businessId, contactId, status: { in: ['DRAFT', 'SENT', 'PARTIAL'] } },
          orderBy: { createdAt: 'desc' },
        });
        if (byContact) {
          return { invoiceId: byContact.id, contactId, found: true, matchedOn: 'contact_email' };
        }
      }
    }

    return { invoiceId: null, contactId, found: false, matchedOn: 'none' };
  }

  async resolveCompany(businessId: string, companyName: string, domain?: string): Promise<{ companyId: string; isNew: boolean }> {
    if (domain) {
      const byDomain = await this.prisma.client.contact.findFirst({
        where: {
          businessId,
          email: { endsWith: `@${domain}` },
          companyName: { not: null },
          deletedAt: null,
        },
        select: { companyName: true },
      });
      if (byDomain?.companyName) {
        return { companyId: byDomain.companyName, isNew: false };
      }
    }

    return { companyId: companyName, isNew: true };
  }

  private async findByExternalId(businessId: string, source: string, externalId: string) {
    const mapping = await this.prisma.client.contactExternalMapping.findUnique({
      where: {
        businessId_source_externalId: { businessId, source, externalId },
      },
      include: { contact: true },
    });
    return mapping?.contact ?? null;
  }

  private async storeExternalMapping(businessId: string, contactId: string, source: string, externalId: string) {
    try {
      await this.prisma.client.contactExternalMapping.upsert({
        where: {
          businessId_source_externalId: { businessId, source, externalId },
        },
        create: { businessId, contactId, source, externalId },
        update: { contactId },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to store external mapping: ${message}`);
    }
  }

  private async enrichContact(contactId: string, entity: ExternalEntity) {
    if (!entity.firstName && !entity.lastName && !entity.companyName) return;

    const existing = await this.prisma.client.contact.findUnique({
      where: { id: contactId },
      select: { firstName: true, lastName: true, companyName: true },
    });
    if (!existing) return;

    const data: { firstName?: string; lastName?: string; companyName?: string } = {};

    const isTrusted = this.mergeRules.trustedSources.includes(entity.source);
    const shouldOverwrite = this.mergeRules.fieldPrecedence === 'prefer_newest' ||
      (this.mergeRules.fieldPrecedence === 'prefer_source' && isTrusted);

    if (entity.firstName && (!existing.firstName || shouldOverwrite)) data.firstName = entity.firstName;
    if (entity.lastName && (!existing.lastName || shouldOverwrite)) data.lastName = entity.lastName;
    if (entity.companyName && (!existing.companyName || shouldOverwrite)) data.companyName = entity.companyName;

    if (Object.keys(data).length > 0) {
      await this.prisma.client.contact.update({
        where: { id: contactId },
        data,
      });
    }
  }

  /**
   * Consumer for UH-03 Fellegi-Sunter HUMAN_REVIEW candidates (RR-DEAD-EVENT-CENSUS).
   * Logs structured tenant-scoped audit details without auto-merging ambiguous records.
   */
  @OnEvent('entity.resolution.review_required')
  handleReviewRequired(payload: {
    businessId: string;
    source: string;
    reviewCandidates?: readonly EntityPairScore[];
    blockingKeys?: readonly string[];
  }): void {
    runForTenant(payload.businessId, () => {
      const candidateCount = payload.reviewCandidates?.length ?? 0;
      const topScore = payload.reviewCandidates?.[0]?.posterior ?? 0;
      this.logger.warn(
        `[UH-03] Entity resolution review required for business=${payload.businessId} source=${payload.source} candidates=${candidateCount} topPosterior=${topScore.toFixed(4)}`,
      );
    });
  }
}
