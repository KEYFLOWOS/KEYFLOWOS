import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Contact, Prisma } from '@prisma/client';
import { ContactDeletedPayload, ContactUpdatedPayload } from '../../core/event-bus/events.types';
import { PrismaService } from '../../core/prisma/prisma.service';
import { sanitize } from '../../core/utils/sanitize';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { CrmTimelineService } from './crm-timeline.service';
import { ContactCustomFieldValueService } from './contact-custom-field-value.service';
import { CrmStatsService, type ContactWithStats } from './crm-stats.service';
import { CrmListsService } from './crm-lists.service';
import { CrmFlowService } from './crm-flow.service';
import { ContactAuditService, type ContactAuditClient, type ContactAuditWriteOptions } from './privacy/contact-audit.service';
import { contactWhereBase, contactWhereWithId } from './crm.helpers';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { buildContactWhere } from './contact-filters.helper';
import { assertContactVisible, contactVisibilityFilter, resolveCrmAccess, visibilityClause, type CrmAccess } from './crm-permissions.helper';
import { resolveTimelineViewer } from '../timeline/timeline-visibility';
import { contactPhoneKey, normalizeEmail, livePhoneHolderIds } from './crm-duplicate.util';
import { contactPhoneForStorage, normalizeToE164, phoneFlagFor, phoneKeyReadsAs, severityFor, type PhoneFlagField } from './crm-data-quality.util';
import { EntityResolutionService } from '../../core/connectors/entity-resolution.service';
import { type AuditContext, type ContactCreatedEmit, type ContactListOptions, type ContactExtraAttributes, contactIdentityViolation, ContactPhoneHeldError, phoneIdentityKey, withoutListMoney, type AuditContactInput } from './delegates/crm-service.helpers';
import { CrmContactMergeDelegate } from './delegates/crm-contact-merge.delegate';
import { CrmContactBulkActionsDelegate } from './delegates/crm-contact-bulk-actions.delegate';

export { type AuditContext, type ContactCreatedEmit, type ContactListOptions, contactIdentityViolation, withoutStoredMoney, withoutListMoney } from './delegates/crm-service.helpers';

@Injectable()
export class CrmService {
  public readonly logger = new Logger(CrmService.name);

  private readonly nonPhiBoundary = new NonPhiBoundaryService();

  constructor(
    @Inject(PrismaService) public readonly prisma: PrismaService,
    @Inject(EventEmitter2) public readonly events: EventEmitter2,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
    @Inject(CrmTimelineService) public readonly timeline: CrmTimelineService,
    @Inject(CrmStatsService) public readonly stats: CrmStatsService,
    @Inject(CrmListsService) private readonly lists: CrmListsService,
    @Inject(CrmFlowService) public readonly flow: CrmFlowService,
    @Inject(EntityResolutionService) private readonly entityResolution: EntityResolutionService,
    @Inject(ContactAuditService) public readonly contactAudit: ContactAuditService,
    @Inject(ContactCustomFieldValueService) private readonly customFieldValues: ContactCustomFieldValueService,
  ) {}

  private _contactMergeDelegate?: CrmContactMergeDelegate;
  private _contactBulkActionsDelegate?: CrmContactBulkActionsDelegate;

  /**
   * Internal helper: write a per-contact audit entry.
   *
   * With `tx` (owner rulings D-25 & D-207: every contact write records a
   * ContactAuditEntry; TOF-CONTACT-AUDIT-AWAIT & FU-CONTACT-AUDIT-RESIDUAL)
   * the entry is written in that transaction, the contact write's own, and the
   * caller awaits it: when the entry cannot be written the error propagates,
   * the transaction rolls back with the contact rows and their ContactEvents,
   * and the request fails. Every contact write in CrmService (and note/task
   * writes inside CrmTimelineService) passes `tx` and writes its audit row
   * before any ContactEvent so a refused entry leaves no Activity feed copy
   * or crm.contact_event.logged announcement behind.
   */
  public auditContact(opts: AuditContactInput, tx?: ContactAuditClient): Promise<void> {
    if (tx) return this.contactAudit.write(this.auditEntry(opts), tx);
    void this.contactAudit.write(this.auditEntry(opts));
    return Promise.resolve();
  }

  private auditEntry(opts: AuditContactInput): ContactAuditWriteOptions {
    return {
      businessId: opts.businessId,
      contactId: opts.contactId,
      action: opts.action,
      entityType: opts.entityType,
      entityId: opts.entityId,
      before: opts.before,
      after: opts.after,
      actor: opts.ctx?.actor ?? { type: 'SYSTEM' },
      ip: opts.ctx?.ip ?? null,
      userAgent: opts.ctx?.userAgent ?? null,
      reason: opts.extraReason ?? opts.ctx?.reason ?? null,
    };
  }

  /**
   * ContactEvent actor fields for an explicit audit actor (a controller
   * passing the authenticated member). Callers that pass no context (system
   * jobs, automations, the KEY adapter) get nothing here and no user is
   * attributed; updateContact and softDeleteContact then record their events
   * as actorType 'SYSTEM', matching the SYSTEM ContactAuditEntry.
   */
  public eventActor(ctx?: AuditContext | null): { actorType?: string; actorId?: string } {
    const actor = ctx?.actor;
    if (!actor) return {};
    return { actorType: actor.type, actorId: actor.id ?? undefined };
  }

  /**
   * The audit context a contact mutation records. A call that names its
   * member only as actorUserId, with no audit actor (POST /contacts/:id/enrich
   * through ContactEnrichmentService), is that member's edit and records them
   * as USER on the ContactEvent and the ContactAuditEntry; only a call that
   * names no actor at all (the KEY adapter, automations) is SYSTEM.
   */
  public memberAuditContext(ctx: AuditContext | undefined, actorUserId?: string): AuditContext | undefined {
    if (ctx?.actor || !actorUserId) return ctx;
    return { ...ctx, actor: { type: 'USER', id: actorUserId } };
  }

  async healthPing(): Promise<void> {
    await this.prisma.client.$queryRaw`SELECT 1`;
  }

  private normalizeTags(tags?: string[] | null) {
    if (!tags) return [];
    return tags.map((tag) => tag.trim()).filter(Boolean);
  }

  private formatContactName(contact: {
    displayName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
  }) {
    if (contact.displayName && contact.displayName.trim()) return contact.displayName.trim();
    const full = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim();
    if (full) return full;
    if (contact.email) return contact.email;
    if (contact.phone) return contact.phone;
    return 'Unnamed';
  }

  private parseDateOrNull(input?: string | null) {
    if (!input) return null;
    const parsed = new Date(input);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  public async assertContact(businessId: string, contactId: string) {
    const contact = await this.prisma.client.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    return contact;
  }

  /**
   * W8-MONEY-SIGNALS (owner ruling D-100; CR-W7CMV-2): for a member without
   * revenue read (`actorUserId` whose module scopes do not read revenue, the
   * rule resolveTimelineViewer applies to every W7 money view) the revenue
   * sort (sortBy 'revenue', either sortOrder) and the revenue filters
   * (minRevenue, hasUnpaidInvoices) are ignored: the list keeps the order,
   * membership and cursor paging it has without them, so neither tells that
   * member who pays or who owes. Review repair SEC-W8MS-2 (D-100): so is the
   * score sort (sortBy 'score', either sortOrder): it orders by the stored
   * leadScore, which carries the invoice terms (+10 a paid, -5 an unpaid
   * invoice), so its order ranks the same thing. Its rows carry no revenue
   * field (withoutListMoney). The owner, a member with revenue read and a
   * caller that names no actor (KEY, internal jobs) are served as before.
   */
  async listContacts(input: ContactListOptions) {
    let access: CrmAccess | null = null;
    if (input.actorUserId) {
      access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
    }
    const visClause = access && input.actorUserId ? visibilityClause(access, input.actorUserId) : null;
    const readsRevenue = !input.actorUserId
      || (await resolveTimelineViewer(this.prisma, input.businessId, input.actorUserId)).readable.has('revenue');
    if (!readsRevenue) {
      const moneySort = input.sortBy === 'revenue' || input.sortBy === 'score';
      const { contacts, ...page } = await this.listContactRows({
        ...input,
        minRevenue: undefined,
        hasUnpaidInvoices: undefined,
        sortBy: moneySort ? undefined : input.sortBy,
        sortOrder: moneySort ? undefined : input.sortOrder,
      }, visClause);
      return { ...page, contacts: (contacts as ContactWithStats[]).map((contact) => withoutListMoney(contact)) };
    }
    return this.listContactRows(input, visClause);
  }

  async listContactRows(input: ContactListOptions, visClause: ReturnType<typeof visibilityClause> | null) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.listContactRows(input, visClause);
  }

  /**
   * Contact carries two tenant-scoped uniques over live rows,
   * `(business_id, email_normalized)` and `(business_id, phone_normalized)`,
   * each `WHERE deleted_at IS NULL` (SQL-only partial indexes, D-16, migration
   * 20261101000000_contact_partial_identity_uniques). A write that lands on one
   * of them raises Prisma P2002, which left alone surfaces as an opaque 500.
   * This turns it into a 409 that names the field and, when the actor may see
   * it, the tenant's existing live holder, so a client can link to or merge
   * with that contact. `meta.target` names the violated columns (the driver
   * adapter reads them from the error detail) or, failing that, the index; both
   * spellings are recognized. A violation of anything else, or any other error,
   * is rethrown untouched.
   *
   * The holder is looked up after the failed transaction, through the
   * soft-delete-aware client and, when `actorUserId` is given, under the same
   * M7 visibility clause the list and detail routes apply. The id is a working
   * key (it opens the contact's child routes), so a member who is denied GET
   * detail on the holder (a 'my book' STAFF, or a view-all STAFF against
   * another member's PRIVATE row) is not handed it here either. Whenever no
   * visible live holder exists, because the holder is outside the actor's
   * visibility or because it stopped being live between the failed write and
   * this read, the answer is still 409 with `existingContactId: null` and the
   * same message as the visible case: the response never says which of those
   * it is. A soft-deleted contact no longer holds either value, so it never
   * causes this 409. Callers with no actor (internal jobs) are tenant-scoped
   * only, as before.
   */
  public async rejectContactIdentityTaken(
    err: unknown,
    businessId: string,
    identity: { emailNormalized?: string | null; phoneNormalized?: string | null },
    actorUserId?: string | null,
  ): Promise<never> {
    // WA-E164-SERVER: a live holder of the same number under another key
    // (ContactPhoneHeldError, raised before the write) is the same conflict.
    const held = err instanceof ContactPhoneHeldError ? err : null;
    const field = held ? 'phone' : contactIdentityViolation(err);
    if (!field) throw err;

    const value = field === 'email' ? identity.emailNormalized : identity.phoneNormalized;
    let existing: { id: string } | null = null;
    if (held || value) {
      const where: Prisma.ContactWhereInput = held
        ? { ...contactWhereBase(businessId), id: { in: [...held.holderIds] } }
        : field === 'email'
          ? { ...contactWhereBase(businessId), emailNormalized: value }
          : { ...contactWhereBase(businessId), phoneNormalized: value };
      if (actorUserId) {
        const access = await resolveCrmAccess(this.prisma, businessId, actorUserId);
        const visClause = visibilityClause(access, actorUserId);
        if (visClause) where.AND = [visClause];
      }
      existing = await this.prisma.client.contact.findFirst({ where, select: { id: true } });
    }
    const label = field === 'email' ? 'email' : 'phone number';
    throw new ConflictException({
      code: field === 'email' ? 'contact_email_taken' : 'contact_phone_taken',
      message: `A contact with this ${label} already exists in this business`,
      existingContactId: existing?.id ?? null,
    });
  }

  /**
   * Business.country as written, the country a contact's phone typed without
   * its country code is read under (WA-E164-SERVER; unset reads as Trinidad
   * and Tobago, see resolvePhoneCountry). Read through the write's own client
   * (its transaction), so it is decided with the write.
   */
  public async businessPhoneCountry(
    client: Pick<PrismaService['client'], 'business'>,
    businessId: string,
  ): Promise<string | null> {
    const business = await client.business.findUnique({ where: { id: businessId }, select: { country: true } });
    return business?.country ?? null;
  }

  /**
   * The live contacts of the tenant, other than `exceptId`, that hold the
   * number `e164` under ANOTHER key (WA-E164-SERVER): a contact stored before
   * phones were kept in E.164 keeps the key of its spelling (no backfill in
   * v1), and that key is this number when it reads as it under the business's
   * country (review SEC-E164-1/2; livePhoneHolderIds): in Trinidad and Tobago
   * '7123401', '8687123401' and '18687123401' are +18687123401, and '7123401'
   * is not '+5927123401' or any other country's number ending in those
   * digits. A holder under the E.164 key itself is left to the identity unique
   * (the database decides; rejectContactIdentityTaken maps its P2002).
   * Tenant-wide: the caller bounds what it discloses.
   */
  public phoneHoldersUnderAnotherKey(
    client: Pick<PrismaService['client'], 'contact'>,
    businessId: string,
    e164: string,
    country: string | null,
    exceptId?: string,
  ): Promise<string[]> {
    return livePhoneHolderIds(client, businessId, e164, country, { exceptId, otherKeysOnly: true });
  }

  /**
   * The contact's phone flag (WA-E164-SERVER): a phone or WhatsApp number that
   * does not read under the business's country is kept as typed and flagged,
   * never dropped, as the open 'invalid_phone' data-quality issue the scan
   * writes for it (CrmDataQualityService keeps it). Written through the
   * write's own client, so it commits with the contact or not at all. When
   * the numbers written (`touched`) read, an open phone flag on those fields
   * is resolved.
   */
  public async syncPhoneFlag(
    client: Pick<PrismaService['client'], 'contactDataIssue'>,
    businessId: string,
    contact: { id: string; phone: string | null; whatsappNumber: string | null },
    country: string | null,
    touched: readonly PhoneFlagField[],
  ): Promise<void> {
    const flag = phoneFlagFor(contact, country);
    if (flag) {
      const fields = {
        severity: severityFor('invalid_phone'),
        field: flag.field,
        message: flag.message,
        recommendedFix: flag.recommendedFix as Prisma.InputJsonValue,
        status: 'open',
      };
      await client.contactDataIssue.upsert({
        where: { contactId_kind: { contactId: contact.id, kind: 'invalid_phone' } },
        create: { businessId, contactId: contact.id, kind: 'invalid_phone', ...fields },
        update: { ...fields, resolvedAt: null, resolvedBy: null },
      });
      return;
    }
    if (touched.length === 0) return;
    await client.contactDataIssue.updateMany({
      where: { businessId, contactId: contact.id, kind: 'invalid_phone', status: 'open', field: { in: [...touched] } },
      data: { status: 'resolved', resolvedAt: new Date(), resolvedBy: 'system' },
    });
  }

  /**
   * The member's CRM access, refusing a member who may not create contacts.
   * The same M7 edit scope updateContact enforces: a member whose crm_edit is
   * 'none' passes the module guard on crm:write but may not write contacts.
   * Callers run it before anything is written (createContact, and the import
   * routes before they open an import job, fetch a link or call the vision
   * model).
   */
  async assertCanCreateContacts(businessId: string, actorUserId: string): Promise<CrmAccess> {
    const access = await resolveCrmAccess(this.prisma, businessId, actorUserId);
    if (!access.isOwner && !access.isSuperAdmin && access.editScope === 'none') {
      throw new ForbiddenException('You do not have permission to create contacts');
    }
    return access;
  }

  /**
   * The contacts `actorUserId` may edit, as a where clause: visible to them
   * (the list and detail visibility clause) and inside their edit scope ('owned'
   * means owned by or shared with them). Null when they may edit every contact
   * of the tenant (OWNER, SUPER_ADMIN).
   */
  private editableContactClause(access: CrmAccess, actorUserId: string): Prisma.ContactWhereInput | null {
    if (access.isOwner || access.isSuperAdmin) return null;
    const clauses: Prisma.ContactWhereInput[] = [];
    const visClause = visibilityClause(access, actorUserId);
    if (visClause) clauses.push(visClause as Prisma.ContactWhereInput);
    if (access.editScope !== 'any') {
      clauses.push({ OR: [{ ownerId: actorUserId }, { shares: { some: { userId: actorUserId } } }] });
    }
    return clauses.length > 0 ? { AND: clauses } : null;
  }

  /**
   * True when `access` reaches only contacts the member owns or that are shared
   * with them (crm_edit 'owned', or crm_view 'owned'). An ownerless contact is
   * outside editableContactClause for such a member, so a contact they create
   * through an import is made theirs; otherwise they could not open, merge into
   * or re-import a contact they had just created.
   */
  private reachLimitedToOwned(access: CrmAccess): boolean {
    if (access.isOwner || access.isSuperAdmin) return false;
    return access.editScope !== 'any' || !access.viewAll;
  }

  async createContact(input: {
    businessId: string;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
    status?: string;
    source?: string | null;
    sourceDetail?: string | null;
    tags?: string[];
    custom?: any;
    customFieldValues?: Record<string, unknown>;
    /**
     * The member creating the contact. When provided, createContact enforces
     * that member's M7 CRM permissions (edit scope, assigning another owner)
     * and bounds the holder named in a duplicate-identity 409 to the member's
     * visibility. POST /crm/businesses/:businessId/contacts passes it, and so
     * do the import routes (through findOrCreateContact's actor argument).
     * Callers that omit it (cron, internal jobs, public intake) get none of
     * these checks and receive the tenant's holder unconditionally.
     */
    actorUserId?: string;
  } & ContactExtraAttributes, _audit?: AuditContext) {
    const start = Date.now();
    const complianceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      input.businessId,
    );
    this.nonPhiBoundary.assertPayloadAllowed(
      {
        custom: input.custom,
        customFieldValues: input.customFieldValues,
        sourceDetail: input.sourceDetail,
        tags: input.tags,
      },
      complianceMode,
      { businessId: input.businessId, surface: 'crm.createContact' },
    );
    if (input.actorUserId) {
      const access = await this.assertCanCreateContacts(input.businessId, input.actorUserId);
      const privileged = access.isOwner || access.isSuperAdmin;
      // Naming someone other than yourself as the owner assigns the contact
      // to them. That needs the permission updateContact and reassignContacts
      // require for an ownership change, and, as in reassignContacts, the
      // owner must be a member of this business. Both are checked before any
      // write.
      if (input.ownerId != null && input.ownerId !== input.actorUserId) {
        if (!privileged && !access.reassign) {
          throw new ForbiddenException('You do not have permission to assign contacts to another member');
        }
        await this.assertNewOwnerIsMember(input.businessId, input.ownerId, 'ownerId');
      }
    }
    const normalizeString = (value?: string | null) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed : null;
    };
    const firstName = sanitize(normalizeString(input.firstName));
    const lastName = sanitize(normalizeString(input.lastName));
    const email = normalizeString(input.email);
    const typedPhone = normalizeString(input.phone);
    const typedWhatsapp = normalizeString(input.whatsappNumber);
    const emailNormalized = normalizeEmail(email);
    // The phone key the write stores; set in the transaction, read by the 409 mapping.
    let phoneNormalized: string | null = null;
    const tags = this.normalizeTags(input.tags);

    const contact = await this.prisma.client.$transaction(async (tx) => {
      // WA-E164-SERVER: the phone and WhatsApp number are stored in E.164, read
      // under the business's country (contactPhoneForStorage); one that does
      // not read is kept as typed and flagged below.
      const country = typedPhone || typedWhatsapp ? await this.businessPhoneCountry(tx, input.businessId) : null;
      const phone = contactPhoneForStorage(typedPhone, country);
      const whatsapp = contactPhoneForStorage(typedWhatsapp, country);
      phoneNormalized = phoneIdentityKey(phone.value);
      if (phone.e164) {
        // A live contact holding this number under another key (stored before
        // E.164) is the same identity: refused before anything is written.
        const holders = await this.phoneHoldersUnderAnotherKey(tx, input.businessId, phone.e164, country);
        if (holders.length > 0) throw new ContactPhoneHeldError(holders);
      }
      const created = await tx.contact.create({
        data: {
          businessId: input.businessId,
          firstName,
          lastName,
          email,
          emailNormalized,
          phone: phone.value,
          phoneNormalized,
          status: input.status ?? 'LEAD',
          source: input.source ?? 'manual',
          tags,
          custom: input.custom ?? {},
          sourceDetail: normalizeString(input.sourceDetail),
          displayName: normalizeString(input.displayName),
          secondaryEmail: normalizeString(input.secondaryEmail),
          secondaryPhone: normalizeString(input.secondaryPhone),
          whatsappNumber: whatsapp.value,
          preferredChannel: normalizeString(input.preferredChannel),
          addressLine1: normalizeString(input.addressLine1),
          addressLine2: normalizeString(input.addressLine2),
          city: normalizeString(input.city),
          state: normalizeString(input.state),
          postalCode: normalizeString(input.postalCode),
          country: normalizeString(input.country),
          timezone: normalizeString(input.timezone),
          companyName: sanitize(normalizeString(input.companyName)),
          jobTitle: normalizeString(input.jobTitle),
          department: normalizeString(input.department),
          industry: normalizeString(input.industry),
          ownerId: input.ownerId ?? null,
          lifecycleStage: normalizeString(input.lifecycleStage),
          segment: normalizeString(input.segment),
          language: normalizeString(input.language),
          marketingOptIn: input.marketingOptIn ?? null,
          doNotContact: input.doNotContact ?? null,
          notesInternal: sanitize(input.notesInternal ?? null),
          ageGroup: normalizeString(input.ageGroup),
          relationshipType: normalizeString(input.relationshipType),
          pipelineStage: normalizeString(input.pipelineStage),
          relationshipHealth: normalizeString(input.relationshipHealth),
          nextActionAt: this.parseDateOrNull(input.nextActionAt),
          nextActionType: normalizeString(input.nextActionType),
          priority: normalizeString(input.priority),
          favorite: input.favorite ?? false,
          archivedAt: this.parseDateOrNull(input.archivedAt),
        },
      });
      // D-25 (TOF-CONTACT-AUDIT-AWAIT): the 'created' entry commits with the
      // contact or neither does, before its ContactEvent.
      await this.auditContact({
        businessId: input.businessId,
        contactId: created.id,
        action: 'created',
        after: created,
        ctx: _audit,
      }, tx);
      if (phone.unreadable || whatsapp.unreadable) {
        await this.syncPhoneFlag(tx, input.businessId, created, country, []);
      }

      // W3-V1-55c (CR-V155b-1, D-08): the feed's one row for this contact is
      // ActivityEventListener's 'New contact', from the contact.created emit
      // below, so this ContactEvent gets no Activity copy (V1-55b's
      // meta.feedCopy). crm-network.service.ts's referral, which emits no
      // contact.created, keeps its copy as its only row.
      await this.timeline.logEvent(input.businessId, created.id, 'contact.created', {
        firstName,
        lastName,
        email,
        source: input.source ?? 'manual',
      }, { ...this.eventActor(_audit), feedCopy: false }, tx);

      return created;
    }).catch((err: unknown) => this.rejectContactIdentityTaken(err, input.businessId, { emailNormalized, phoneNormalized }, input.actorUserId));
    if (contact) {
      // W3-V1-55c review (SEC-V55C-1, CR-V155c-1; D-90): the emit carries the
      // actor the contact.created ContactEvent above records, so the feed's
      // one row for the contact ('New contact') names who created it, as the
      // dropped Activity copy did.
      const payload: ContactCreatedEmit = {
        contact,
        businessId: input.businessId,
        ...this.eventActor(_audit),
      };
      this.events.emit('contact.created', payload);
    }
    if (contact && input.customFieldValues && Object.keys(input.customFieldValues).length > 0) {
      await this.customFieldValues.setValuesForContact(contact.id, input.customFieldValues).catch((err) => {
        this.logger.warn(`[CRM] Failed to save custom field values for contact ${contact.id}: ${(err as Error).message}`);
      });
    }
    this.stats.invalidateCache(input.businessId);
    this.flow.invalidateCache(input.businessId);
    const duration = Date.now() - start;
    this.logger.log(`[CRM] createContact businessId=${input.businessId} duration=${duration}ms`);
    if (duration > 1000) this.logger.warn(`[CRM] createContact slow businessId=${input.businessId} duration=${duration}ms`);
    return contact;
  }

  /**
   * Find the tenant's contact matching `input` (EntityResolutionService:
   * email, then phone) and merge the input's missing fields into it, or create
   * one.
   *
   * `actorUserId` is the member on whose behalf this runs (the import routes
   * pass the requesting member). With it, the member's M7 permissions apply:
   * a member who may not create contacts is refused 403 before anything is
   * read or written; a match is merged into, or returned, only when the member
   * may edit that contact (editableContactClause); otherwise the input goes to
   * createContact with the same actor, so a colliding email or phone answers
   * the bounded 409 POST /contacts gives (the holder named only when the member
   * can open it) and the existing contact is left untouched. The member is
   * also the audit actor, as on POST /contacts: a created contact's
   * contact.created event and audit entry name them, and a merge that changes
   * a contact writes an 'updated' audit entry naming them. A member whose reach
   * is limited to owned contacts (reachLimitedToOwned) owns the contact an
   * import creates, so re-importing the same row merges into it. Without an
   * actor (bookings, intake, store, KEY and other system-context callers) the
   * lookup is tenant-scoped only, the owner is left unset and no merge audit is
   * written, as before.
   */
  async findOrCreateContact(
    businessId: string,
    input: {
      firstName?: string | null;
      lastName?: string | null;
      email?: string | null;
      phone?: string | null;
      companyName?: string | null;
      source?: string | null;
      sourceDetail?: string | null;
      tags?: string[];
      status?: string;
      custom?: any;
    } & Partial<ContactExtraAttributes>,
    actorUserId?: string,
  ) {
    let access: CrmAccess | null = null;
    let editable: Prisma.ContactWhereInput | null = null;
    if (actorUserId) {
      access = await this.assertCanCreateContacts(businessId, actorUserId);
      editable = this.editableContactClause(access, actorUserId);
    }
    // The same actor the controller's userAuditContext records for POST /contacts.
    const audit: AuditContext | undefined = actorUserId ? { actor: { type: 'USER', id: actorUserId } } : undefined;
    const ownerId = input.ownerId ?? (actorUserId && access && this.reachLimitedToOwned(access) ? actorUserId : null);
    const scoped = (where: Prisma.ContactWhereInput): Prisma.ContactWhereInput =>
      (editable ? { ...where, AND: [editable] } : where);
    const normalizeString = (value?: string | null) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed : null;
    };
    const email = normalizeString(input.email);
    const typedPhone = normalizeString(input.phone);
    // WA-E164-SERVER: the phone as createContact stores it (E.164 under the
    // business's country, or as typed when it does not read), so the match
    // below and the contact created or merged into agree on one key.
    const phoneCountry = typedPhone ? await this.businessPhoneCountry(this.prisma.client, businessId) : null;
    const phoneRead = contactPhoneForStorage(typedPhone, phoneCountry);
    const phone = phoneRead.value;
    const emailNormalized = normalizeEmail(email);
    const phoneNormalized = phoneIdentityKey(phone);
    const tags = this.normalizeTags(input.tags);

    let matched = await this.entityResolution.findContactIdByMatch(businessId, {
      source: input.source ?? null,
      email,
      phone,
    });
    if (!matched && phoneRead.e164) {
      // A contact stored before E.164 under another spelling of this number
      // (no backfill in v1) is this customer, as createContact's identity
      // check reads it: merged into, not duplicated. EntityResolutionService
      // matches on the exact key; its default match order reads the phone
      // (configureMergeRules has no caller).
      const [holderId] = await this.phoneHoldersUnderAnotherKey(this.prisma.client, businessId, phoneRead.e164, phoneCountry);
      if (holderId) matched = { contactId: holderId, matchedOn: 'phone' };
    }

    return this.prisma.client.$transaction(async (tx) => {
      if (matched) {
        const existing = await tx.contact.findFirst({
          where: scoped({ ...contactWhereWithId(businessId, matched.contactId) }),
        });
        if (existing) {
          return this.mergeContactDetails(existing, businessId, {
            firstName: input.firstName,
            lastName: input.lastName,
            email,
            phone,
            phoneUnreadable: phoneRead.unreadable,
            phoneCountry,
            companyName: input.companyName,
            source: input.source,
            sourceDetail: input.sourceDetail,
            tags,
          }, audit);
        }
      }

      if (!email && !phoneNormalized && input.firstName && input.lastName && input.sourceDetail) {
        const recentMatch = await tx.contact.findFirst({
          where: scoped({
            ...contactWhereBase(businessId),
            firstName: input.firstName,
            lastName: input.lastName,
            source: input.source ?? 'manual',
            sourceDetail: input.sourceDetail,
            createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) },
          }),
          orderBy: { createdAt: 'desc' },
        });
        if (recentMatch) {
          return recentMatch;
        }
      }

      const { firstName: _fn, lastName: _ln, email: _em, phone: _ph, tags: _t, ...extraFields } = input;
      return this.createContact({
        businessId,
        firstName: input.firstName,
        lastName: input.lastName,
        email,
        phone,
        companyName: input.companyName ?? undefined,
        source: input.source ?? undefined,
        sourceDetail: input.sourceDetail ?? undefined,
        tags,
        ...extraFields,
        ...(ownerId ? { ownerId } : {}),
        ...(actorUserId ? { actorUserId } : {}),
      }, audit);
    }, { isolationLevel: 'Serializable' });
  }

  async mergeContactDetails(existing: Contact, businessId: string, input: {
      firstName?: string | null;
      lastName?: string | null;
      email?: string | null;
      /** As createContact stores it (findOrCreateContact reads it under the business's country). */
      phone?: string | null;
      /** The phone did not read under `phoneCountry`: it is kept as typed and flagged (WA-E164-SERVER). */
      phoneUnreadable?: boolean;
      phoneCountry?: string | null;
      companyName?: string | null;
      source?: string | null;
      sourceDetail?: string | null;
      tags?: string[];
    }, audit?: AuditContext) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.mergeContactDetails(existing, businessId, input, audit);
  }

  /**
   * The one contact-level edit check: updateContact and the enrichment route
   * (ContactEnrichmentService) both call it before they read or write the
   * contact, so the two cannot drift apart (R0-13c review CR-1).
   *
   * Returns the row the caller may reach: the tenant predicate and, with an
   * actor, the same M7 visibility clause GET detail applies (CrmStatsService
   * assertContact). A contact outside it answers exactly like an unknown id
   * (404), so a write path neither discloses nor edits a PRIVATE row the
   * caller cannot open. For a member who is not the owner or a super admin,
   * edit scope 'none' is refused 403 first, then a contact they cannot see is
   * 404, then a visible one outside edit scope 'owned' (owned by or shared
   * with them) is 403. Without an actor (KEY adapter, automation) the tenant
   * predicate alone applies and nothing is checked.
   */
  async assertCanEditContact(
    businessId: string,
    contactId: string,
    actorUserId?: string,
  ): Promise<{ access: CrmAccess | null; reachableWhere: Prisma.ContactWhereInput }> {
    const reachableWhere: Prisma.ContactWhereInput = { ...contactWhereWithId(businessId, contactId) };
    if (!actorUserId) return { access: null, reachableWhere };
    const access = await resolveCrmAccess(this.prisma, businessId, actorUserId);
    const visClause = visibilityClause(access, actorUserId);
    if (visClause) reachableWhere.AND = [visClause];
    if (!access.isOwner && !access.isSuperAdmin) {
      if (access.editScope === 'none') {
        throw new ForbiddenException('You do not have permission to edit contacts');
      }
      const visible = await this.prisma.client.contact.findFirst({ where: reachableWhere, select: { id: true } });
      if (!visible) {
        throw new NotFoundException('Contact not found');
      }
      if (access.editScope === 'owned') {
        const owned = await this.prisma.client.contact.findFirst({
          where: {
            ...reachableWhere,
            OR: [
              { ownerId: actorUserId },
              { shares: { some: { userId: actorUserId } } },
            ],
          },
          select: { id: true },
        });
        if (!owned) {
          throw new ForbiddenException('You can only edit contacts you own');
        }
      }
    }
    return { access, reachableWhere };
  }

  async updateContact(input: {
    businessId: string;
    contactId: string;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
    status?: string;
    source?: string | null;
    sourceDetail?: string | null;
    tags?: string[];
    custom?: any;
    customFieldValues?: Record<string, unknown>;
    actorUserId?: string;
  } & ContactExtraAttributes, _audit?: AuditContext) {
    const start = Date.now();
    const complianceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      input.businessId,
    );
    this.nonPhiBoundary.assertPayloadAllowed(
      {
        custom: input.custom,
        customFieldValues: input.customFieldValues,
        sourceDetail: input.sourceDetail,
        tags: input.tags,
      },
      complianceMode,
      { businessId: input.businessId, surface: 'crm.updateContact' },
    );
    const audit = this.memberAuditContext(_audit, input.actorUserId);
    // The row the caller may reach, also read under the lock below.
    const { access, reachableWhere } = await this.assertCanEditContact(input.businessId, input.contactId, input.actorUserId);
    const trimOptional = (value?: string | null) => {
      if (value === undefined) return undefined;
      const trimmed = value?.trim();
      return trimmed ? trimmed : null;
    };
    const email = trimOptional(input.email);
    // WA-E164-SERVER: the phone and WhatsApp number as typed; what is stored
    // (E.164 under the business's country) is decided in the transaction.
    const typedPhone = trimOptional(input.phone);
    const typedWhatsapp = trimOptional(input.whatsappNumber);
    const emailNormalized = email !== undefined ? normalizeEmail(email) : undefined;
    // The phone key the write stores; set in the transaction, read by the 409 mapping.
    let phoneNormalized: string | null | undefined;
    const tags = input.tags !== undefined ? this.normalizeTags(input.tags) : undefined;

    const sanitizeOptional = (value?: string | null) => {
      if (value === undefined) return undefined;
      return sanitize(value);
    };

    // When `relationshipHealth` is explicitly set via the API, we treat that as
    // a manual override so the daily auto-warn scheduler will preserve it. The
    // override metadata is stamped onto `Contact.custom`.
    let mergedCustom: any = input.custom ?? undefined;
    if (input.relationshipHealth !== undefined && input.relationshipHealth !== null) {
      const baseCustom =
        (input.custom as Record<string, unknown>) ??
        ((await this.prisma.client.contact.findFirst({
          where: reachableWhere,
          select: { custom: true },
        }))?.custom as Record<string, unknown>) ??
        {};
      mergedCustom = {
        ...baseCustom,
        relationshipHealthOverride: {
          manual: true,
          value: input.relationshipHealth,
          at: new Date().toISOString(),
        },
      };
    }

    const data: Prisma.ContactUpdateInput = {
      firstName: sanitizeOptional(trimOptional(input.firstName)),
      lastName: sanitizeOptional(trimOptional(input.lastName)),
      email,
      emailNormalized,
      status: input.status ?? undefined,
      source: input.source ?? undefined,
      tags,
      custom: mergedCustom,
      sourceDetail: trimOptional(input.sourceDetail),
      displayName: trimOptional(input.displayName),
      secondaryEmail: trimOptional(input.secondaryEmail),
      secondaryPhone: trimOptional(input.secondaryPhone),
      preferredChannel: trimOptional(input.preferredChannel),
      addressLine1: trimOptional(input.addressLine1),
      addressLine2: trimOptional(input.addressLine2),
      city: trimOptional(input.city),
      state: trimOptional(input.state),
      postalCode: trimOptional(input.postalCode),
      country: trimOptional(input.country),
      timezone: trimOptional(input.timezone),
      companyName: sanitizeOptional(trimOptional(input.companyName)),
      jobTitle: trimOptional(input.jobTitle),
      department: trimOptional(input.department),
      industry: trimOptional(input.industry),
      ownerId: input.ownerId ?? undefined,
      lifecycleStage: trimOptional(input.lifecycleStage),
      segment: trimOptional(input.segment),
      language: trimOptional(input.language),
      marketingOptIn: input.marketingOptIn ?? undefined,
      doNotContact: input.doNotContact ?? undefined,
      notesInternal: input.notesInternal !== undefined ? sanitize(input.notesInternal ?? null) ?? undefined : undefined,
      ageGroup: trimOptional(input.ageGroup),
      relationshipType: trimOptional(input.relationshipType),
      pipelineStage: trimOptional(input.pipelineStage),
      relationshipHealth: trimOptional(input.relationshipHealth),
      nextActionAt: input.nextActionAt !== undefined ? this.parseDateOrNull(input.nextActionAt) : undefined,
      nextActionType: trimOptional(input.nextActionType),
      priority: trimOptional(input.priority),
      favorite: input.favorite ?? undefined,
      archivedAt: input.archivedAt !== undefined ? this.parseDateOrNull(input.archivedAt) : undefined,
    };

    const { existing, updated } = await this.prisma.client.$transaction(async (tx) => {
      // Lock the row before reading it, so the checks below are decided on the
      // row this transaction writes: a reassignment committing concurrently is
      // waited for and seen, not overwritten by a request that resends the
      // owner it read before (which would skip the reassign permission and the
      // membership check below).
      await tx.$queryRaw`SELECT id FROM contacts WHERE id = ${input.contactId} AND business_id = ${input.businessId} FOR UPDATE`;
      const existingContact = await tx.contact.findFirst({
        where: reachableWhere,
      });
      if (!existingContact) {
        throw new NotFoundException('Contact not found');
      }
      // Changing the owner through PATCH is a reassignment and needs the same
      // permission as reassignContacts, and, as there, the new owner must be a
      // member of this business ('' and unknown ids included), for every
      // caller. Resending the current owner is not a reassignment. Checked
      // against the locked row read in this transaction, before any write.
      // (A null ownerId is written as "unchanged", see `data` above.)
      const changesOwner = input.ownerId != null && input.ownerId !== existingContact.ownerId;
      if (changesOwner && access && !access.isOwner && !access.isSuperAdmin && !access.reassign) {
        throw new ForbiddenException('You do not have permission to reassign contacts');
      }
      if (changesOwner) {
        await this.assertNewOwnerIsMember(input.businessId, input.ownerId as string, 'ownerId', tx);
      }

      // WA-E164-SERVER: a phone or WhatsApp number written is stored in E.164
      // under the business's country (one that does not read is kept as typed
      // and flagged below); a new phone a live contact holds under another key
      // (stored before E.164) is refused as contact_phone_taken before the write.
      const phonesTouched: PhoneFlagField[] = [];
      let phoneCountry: string | null = null;
      if (typedPhone !== undefined || typedWhatsapp !== undefined) {
        phoneCountry = await this.businessPhoneCountry(tx, input.businessId);
      }
      if (typedPhone !== undefined) {
        const phone = contactPhoneForStorage(typedPhone, phoneCountry);
        const nextKey = phoneIdentityKey(phone.value);
        let writesPhone = true;
        if (phone.e164 && nextKey !== existingContact.phoneNormalized) {
          if (phoneKeyReadsAs(existingContact.phoneNormalized, phone.e164, phoneCountry)) {
            // Review COR-E164-3: the contact's own number (its stored key,
            // read under the business's country), re-sent as the full edit
            // form does with every edit, would be re-keyed to E.164. When
            // another live contact holds that number too (two keys the base
            // allowed), re-keying would collide and refuse every edit of the
            // contact: the number did not change, so the phone and its key
            // stay as stored. With no other holder it is stored in E.164.
            const others = await livePhoneHolderIds(tx, input.businessId, phone.e164, phoneCountry, { exceptId: input.contactId });
            if (others.length > 0) writesPhone = false;
          } else {
            const holders = await this.phoneHoldersUnderAnotherKey(tx, input.businessId, phone.e164, phoneCountry, input.contactId);
            if (holders.length > 0) throw new ContactPhoneHeldError(holders);
          }
        }
        if (writesPhone) {
          phoneNormalized = nextKey;
          data.phone = phone.value;
          data.phoneNormalized = nextKey;
          phonesTouched.push('phone');
        }
      }
      if (typedWhatsapp !== undefined) {
        data.whatsappNumber = contactPhoneForStorage(typedWhatsapp, phoneCountry).value;
        phonesTouched.push('whatsappNumber');
      }

      const updatedContact = await tx.contact.update({
        where: { id: input.contactId },
        data,
      });
      if (phonesTouched.length > 0) {
        await this.syncPhoneFlag(tx, input.businessId, updatedContact, phoneCountry, phonesTouched);
      }
      // D-25 (TOF-CONTACT-AUDIT-AWAIT): the entry commits with the change or
      // neither does. An ownership change is a "reassigned" entry; everything
      // else is a generic "updated" entry with the diff.
      const reassigned = existingContact.ownerId !== updatedContact.ownerId;
      await this.auditContact({
        businessId: input.businessId,
        contactId: updatedContact.id,
        action: reassigned ? 'reassigned' : 'updated',
        before: existingContact as unknown as Record<string, unknown>,
        after: updatedContact as unknown as Record<string, unknown>,
        ctx: audit,
        extraReason: reassigned
          ? `owner ${existingContact.ownerId ?? 'none'} → ${updatedContact.ownerId ?? 'none'}`
          : undefined,
      }, tx);

      const updatedFields = Object.keys(data).filter(
        (key) => data[key as keyof Prisma.ContactUpdateInput] !== undefined,
      );
      if (updatedFields.length > 0) {
        await this.timeline.logEvent(
          input.businessId,
          input.contactId,
          'contact.updated',
          { updatedFields },
          { actorType: 'SYSTEM', source: 'crm', ...this.eventActor(audit) },
          tx,
        );
      }

      if (input.status && existingContact.status !== input.status) {
        await this.timeline.logEvent(
          input.businessId,
          input.contactId,
          'status.changed',
          { from: existingContact.status, to: input.status },
          { actorType: 'SYSTEM', source: 'crm', ...this.eventActor(audit) },
          tx,
        );
      }

      return { existing: existingContact, updated: updatedContact };
    }).catch((err: unknown) => this.rejectContactIdentityTaken(err, input.businessId, { emailNormalized, phoneNormalized }, input.actorUserId));

    const payload: ContactUpdatedPayload = {
      contact: updated,
      businessId: input.businessId,
      fromStatus: existing?.status,
      toStatus: updated.status,
    };
    this.events.emit('contact.updated', payload);

    if (input.customFieldValues && Object.keys(input.customFieldValues).length > 0) {
      await this.customFieldValues.setValuesForContact(input.contactId, input.customFieldValues).catch((err) => {
        this.logger.warn(`[CRM] Failed to save custom field values for contact ${input.contactId}: ${(err as Error).message}`);
      });
    }
    this.stats.invalidateCache(input.businessId);
    this.flow.invalidateCache(input.businessId);
    const duration = Date.now() - start;
    this.logger.log(`[CRM] updateContact businessId=${input.businessId} contactId=${input.contactId} duration=${duration}ms`);
    if (duration > 1000) this.logger.warn(`[CRM] updateContact slow businessId=${input.businessId} duration=${duration}ms`);
    return updated;
  }

  async advanceToClientOnInvoicePaid(input: {
    businessId: string;
    contactId: string;
    invoiceId: string;
    invoiceNumber?: string | null;
  }): Promise<Contact | null> {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.advanceToClientOnInvoicePaid(input);
  }

  async softDeleteContact(input: { businessId: string; contactId: string; actorUserId?: string }, _audit?: AuditContext) {
    const audit = this.memberAuditContext(_audit, input.actorUserId);
    // As in updateContact: with an actor, the row the caller may reach is the
    // tenant predicate plus the visibility clause GET detail applies, so a
    // contact the caller cannot see answers 404 exactly like an unknown id,
    // before any record-dependent refusal. Without an actor (KEY adapter,
    // compensation) the tenant predicate alone applies, as before.
    const reachableWhere: Prisma.ContactWhereInput = { ...contactWhereWithId(input.businessId, input.contactId) };
    let access: CrmAccess | null = null;
    if (input.actorUserId) {
      access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
      const visClause = visibilityClause(access, input.actorUserId);
      if (visClause) reachableWhere.AND = [visClause];
    }
    const contact = await this.prisma.client.contact.findFirst({ where: reachableWhere });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    if (input.actorUserId && access && !access.isOwner && !access.isSuperAdmin) {
      if (access.deleteScope === 'none') {
        throw new ForbiddenException('You do not have permission to delete contacts');
      }
      if (access.deleteScope === 'owned' && contact.ownerId !== input.actorUserId) {
        throw new ForbiddenException('You can only delete contacts you own');
      }
      if (!access.viewAll && contact.ownerId !== input.actorUserId) {
        // Defensive: a 'my book' member deletes only contacts they own.
        throw new NotFoundException('Contact not found');
      }
    }
    const deleted = await this.prisma.client.$transaction(async (tx) => {
      // Claim the live, still reachable row: the UPDATE re-checks
      // `deletedAt IS NULL` (and the visibility clause) under the row lock, so
      // of two concurrent deletes only one matches and the other is refused
      // like any already-deleted contact, writing no event.
      const claimed = await tx.contact.update({
        where: reachableWhere as Prisma.ContactWhereUniqueInput,
        data: { deletedAt: new Date() },
      }).catch((err: unknown) => {
        if ((err as { code?: unknown } | null)?.code === 'P2025') {
          throw new NotFoundException('Contact not found');
        }
        throw err;
      });
      // D-25 (TOF-CONTACT-AUDIT-AWAIT): the entry commits with the deletion
      // or neither does.
      await this.auditContact({
        businessId: input.businessId,
        contactId: input.contactId,
        action: 'deleted',
        before: { deletedAt: contact.deletedAt },
        after: { deletedAt: claimed.deletedAt },
        ctx: audit,
      }, tx);
      await this.timeline.logEvent(
        input.businessId,
        input.contactId,
        'contact.deleted',
        { name: `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() },
        { actorType: 'SYSTEM', source: 'crm', ...this.eventActor(audit) },
        tx,
      );
      return claimed;
    });
    const deletedPayload: ContactDeletedPayload = {
      contact: deleted,
      businessId: input.businessId,
    };
    this.events.emit('contact.deleted', deletedPayload);
    this.stats.invalidateCache(input.businessId);
    this.flow.invalidateCache(input.businessId);
    return deleted;
  }

  async undoContact(input: { businessId: string; contactId: string; actorId?: string | null }, _audit?: AuditContext) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.undoContact(input, _audit);
  }

  async bulkUpdateContacts(input: {
    businessId: string;
    contactIds: string[];
    status?: string;
    addTags?: string[];
    relationshipType?: string | null;
    priority?: string | null;
    favorite?: boolean;
    archived?: boolean;
    actorUserId?: string;
  }, _audit?: AuditContext) {
    if (!input.contactIds || input.contactIds.length === 0) {
      throw new BadRequestException('contactIds is required');
    }
    // A member named only as actorUserId (CrmController passes no audit
    // context) is recorded as USER on the audit entries and the events, as
    // updateContact records them; a call with no actor (the KEY
    // flow-orchestrator tool) stays a SYSTEM audit entry with no user on the
    // event, as bulkDeleteContacts records it.
    const audit = this.memberAuditContext(_audit, input.actorUserId);
    // Every caller, the owner and a call with no actor included, writes only
    // live contacts of this tenant: an id from another tenant is skipped, and
    // counted, exactly like a missing one, and gets no event or audit entry.
    // A member who is not the owner or a super admin is further limited to the
    // contacts they can see (the GET visibility clause) and may edit (their
    // edit scope), so a hidden id is skipped the same way and the answer never
    // reveals it.
    const scopedWhere: Prisma.ContactWhereInput = { ...contactWhereBase(input.businessId) };
    let limitedMember = false;
    if (input.actorUserId) {
      const access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
      if (!access.isOwner && !access.isSuperAdmin) {
        if (access.editScope === 'none') {
          throw new ForbiddenException('You do not have permission to edit contacts');
        }
        const editableClause = this.editableContactClause(access, input.actorUserId);
        if (editableClause) scopedWhere.AND = [editableClause];
        limitedMember = true;
      }
    }
    const contacts = await this.prisma.client.contact.findMany({
      where: { ...scopedWhere, id: { in: input.contactIds } },
      select: { id: true, tags: true },
    });
    if (limitedMember && contacts.length === 0) {
      throw new ForbiddenException('You cannot edit any of the selected contacts');
    }
    input = { ...input, contactIds: contacts.map((c) => c.id) };
    const auditAfter = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.addTags ? { addedTags: input.addTags } : {}),
      ...(input.relationshipType !== undefined ? { relationshipType: input.relationshipType } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(typeof input.favorite === 'boolean' ? { favorite: input.favorite } : {}),
      ...(typeof input.archived === 'boolean' ? { archived: input.archived } : {}),
    };
    // Audited in the write's own transaction, only for the rows it wrote and
    // before any of their events (D-25, TOF-CONTACT-AUDIT-AWAIT): a refused
    // entry rolls the whole call back and fails it.
    const auditWritten = async (writtenIds: string[], tx: ContactAuditClient) => {
      for (const cid of writtenIds) {
        await this.auditContact({
          businessId: input.businessId,
          contactId: cid,
          action: 'bulk_updated',
          after: auditAfter,
          ctx: audit,
        }, tx);
      }
    };
    const eventMeta = this.eventActor(audit);
    const data: Record<string, unknown> = {};
    if (input.status) data.status = input.status;
    if (input.relationshipType !== undefined) {
      data.relationshipType = input.relationshipType ?? null;
    }
    if (input.priority !== undefined) {
      data.priority = input.priority ?? null;
    }
    if (typeof input.favorite === 'boolean') {
      data.favorite = input.favorite;
    }
    if (typeof input.archived === 'boolean') {
      data.archivedAt = input.archived ? new Date() : null;
    }
    if (input.addTags && input.addTags.length > 0) {
      const results = await this.prisma.client.$transaction(async (tx) => {
        const updated = [];
        for (const c of contacts) {
          const merged = Array.from(new Set([...(c.tags ?? []), ...(input.addTags ?? [])]));
          const u = await tx.contact.update({ where: { id: c.id }, data: { ...data, tags: merged } });
          updated.push(u);
        }
        await auditWritten(updated.map((u) => u.id), tx);
        for (const c of contacts) {
          await this.timeline.logEvent(input.businessId, c.id, 'bulk.updated', {
            ...(input.status ? { status: input.status } : {}),
            ...(input.addTags ? { addedTags: input.addTags } : {}),
            ...(input.relationshipType !== undefined ? { relationshipType: input.relationshipType } : {}),
            ...(input.priority !== undefined ? { priority: input.priority } : {}),
            ...(typeof input.favorite === 'boolean' ? { favorite: input.favorite } : {}),
            ...(typeof input.archived === 'boolean' ? { archived: input.archived } : {}),
          }, eventMeta, tx);
        }
        return updated;
      });
      this.stats.invalidateCache(input.businessId);
      this.flow.invalidateCache(input.businessId);
      return { updated: results.length };
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No update fields provided');
    }
    const writtenIds = await this.prisma.client.$transaction(async (tx) => {
      // The same scope again at the write, which also says exactly which rows
      // this call wrote: only those get an audit entry and an event, so a row
      // deleted meanwhile leaves no trace either.
      const rows = await tx.contact.updateManyAndReturn({
        where: { ...scopedWhere, id: { in: input.contactIds } },
        data,
        select: { id: true },
      });
      await auditWritten(rows.map((row) => row.id), tx);
      for (const { id: cid } of rows) {
        await this.timeline.logEvent(input.businessId, cid, 'bulk.updated', {
          ...(input.status ? { status: input.status } : {}),
          ...(input.relationshipType !== undefined ? { relationshipType: input.relationshipType } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(typeof input.favorite === 'boolean' ? { favorite: input.favorite } : {}),
          ...(typeof input.archived === 'boolean' ? { archived: input.archived } : {}),
        }, eventMeta, tx);
      }
      return rows.map((row) => row.id);
    });
    this.stats.invalidateCache(input.businessId);
    this.flow.invalidateCache(input.businessId);
    return { updated: writtenIds.length };
  }

  async bulkDeleteContacts(input: { businessId: string; contactIds: string[]; actorUserId?: string }, _audit?: AuditContext) {
    if (!input.contactIds || input.contactIds.length === 0) {
      throw new BadRequestException('contactIds is required');
    }
    // With an actor, only rows the caller can see (the GET visibility clause)
    // are deleted: a hidden id is skipped exactly like a missing one.
    let visClause: Prisma.ContactWhereInput | null = null;
    if (input.actorUserId) {
      const access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
      visClause = visibilityClause(access, input.actorUserId);
      if (!access.isOwner && !access.isSuperAdmin) {
        if (access.deleteScope === 'none') {
          throw new ForbiddenException('You do not have permission to delete contacts');
        }
        if (access.deleteScope === 'owned') {
          const owned = await this.prisma.client.contact.findMany({
            where: {
              ...contactWhereBase(input.businessId),
              id: { in: input.contactIds },
              ownerId: input.actorUserId,
            },
            select: { id: true },
          });
          input = { ...input, contactIds: owned.map((c) => c.id) };
          if (input.contactIds.length === 0) {
            throw new ForbiddenException('You can only delete contacts you own');
          }
        }
      }
    }
    // Delete first, scoped to this tenant's live rows the caller can see, and
    // learn exactly which rows this call deleted. Only those get an audit
    // entry and an event: an id from another tenant, a missing or hidden id, or
    // one already deleted (including by a concurrent request) gets no trace.
    // Each entry is written in the deletion's own transaction (D-25,
    // TOF-CONTACT-AUDIT-AWAIT): a refused entry rolls every deletion back and
    // fails the call. The events follow the commit, best-effort as before.
    const deletedIds = await this.prisma.client.$transaction(async (tx) => {
      const deletedRows = await tx.contact.updateManyAndReturn({
        where: { id: { in: input.contactIds }, ...contactWhereBase(input.businessId), ...(visClause ? { AND: [visClause] } : {}) },
        data: { deletedAt: new Date() },
        select: { id: true },
      });
      for (const { id: cid } of deletedRows) {
        await this.auditContact({
          businessId: input.businessId,
          contactId: cid,
          action: 'bulk_deleted',
          ctx: _audit,
        }, tx);
      }
      return deletedRows.map((row) => row.id);
    });
    const eventMeta = this.eventActor(_audit);
    const eventOps = deletedIds.map((cid) =>
      this.timeline.logEvent(input.businessId, cid, 'contact.deleted', { bulk: true }, eventMeta),
    );
    await Promise.allSettled(eventOps);
    this.stats.invalidateCache(input.businessId);
    this.flow.invalidateCache(input.businessId);
    return { deleted: deletedIds.length };
  }

  /**
   * Refuses (400) a new contact owner who is not a member of `businessId`:
   * the one membership check reassignContacts, updateContact (a PATCH that
   * changes ownerId) and createContact (naming another owner) apply. An
   * unknown id or '' has no membership either. The message names `field`,
   * the body field the caller sent ('newOwnerId' for bulk reassign, 'ownerId'
   * for PATCH and POST). `client` is the transaction when the caller holds one.
   */
  private async assertNewOwnerIsMember(
    businessId: string,
    userId: string,
    field: 'ownerId' | 'newOwnerId',
    client: Pick<PrismaService['client'], 'membership'> = this.prisma.client,
  ): Promise<void> {
    const membership = await client.membership.findUnique({
      where: { userId_businessId: { userId, businessId } },
      select: { id: true },
    });
    if (!membership) {
      throw new BadRequestException(`${field} must belong to a member of this business`);
    }
  }

  /**
   * Reassign ownership of one or more contacts. Verifies that
   *   - the actor has crm_reassign permission (or is OWNER/SUPER_ADMIN);
   *   - the new owner is a member of the same business; and
   *   - every target contact lives in the business and is currently
   *     visible to the actor under their effective scope.
   * Writes a 'reassigned' ContactAuditEntry per contact it moved, from the old
   * owner to the new, in the ownership change's own transaction (D-25,
   * TOF-CONTACT-AUDIT-AWAIT; review repair SEC-CAA-2: an ownership change
   * widens what a 'my book' member can open, and it had no audit row): a
   * refused entry leaves every owner as it was and fails the call. The entry
   * names the member (actorUserId) as USER, as updateContact's 'reassigned'
   * entry does; a call with no actor is SYSTEM. A `contact.reassigned`
   * timeline event per contact follows the commit, as before.
   *
   * The owner each entry and event names as `from`, and whether the member may
   * still see the contact, are decided on the rows the transaction locks
   * (review repair SEC-TCAC-1), as updateContact decides on its locked row: the
   * read before the transaction only refuses early when nothing is eligible. A
   * concurrent ownership change that commits first is waited for and seen, so
   * the trail records the transition this reassign really made, and a contact
   * that has left a member's book in the meantime is not moved (when none is
   * left, 403 and nothing is written).
   */
  async reassignContacts(input: {
    businessId: string;
    contactIds: string[];
    newOwnerId: string;
    actorUserId?: string;
  }) {
    if (!input.contactIds || input.contactIds.length === 0) {
      throw new BadRequestException('contactIds is required');
    }

    if (input.actorUserId) {
      const access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
      if (!access.isOwner && !access.isSuperAdmin && !access.reassign) {
        throw new ForbiddenException('You do not have permission to reassign contacts');
      }
    }

    await this.assertNewOwnerIsMember(input.businessId, input.newOwnerId, 'newOwnerId');

    const eligibleWhere: any = {
      ...contactWhereBase(input.businessId),
      id: { in: input.contactIds },
    };
    if (input.actorUserId) {
      const access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
      const visClause = visibilityClause(access, input.actorUserId);
      if (visClause) {
        eligibleWhere.AND = [visClause];
      }
    }

    const eligible = await this.prisma.client.contact.findMany({
      where: eligibleWhere,
      select: { id: true, ownerId: true },
    });
    if (eligible.length === 0) {
      throw new ForbiddenException('No eligible contacts to reassign');
    }

    const eligibleIds = eligible.map((c) => c.id);
    const audit = this.memberAuditContext(undefined, input.actorUserId);
    const moved = await this.prisma.client.$transaction(async (tx) => {
      // Lock the rows first (in id order, so overlapping reassigns queue rather
      // than deadlock), then read them again under the lock with the same
      // tenant, liveness and visibility predicate: the owner each one moves
      // from, and whether the member may still see it, are those of the row
      // this transaction writes (SEC-TCAC-1).
      await tx.$queryRaw`SELECT id FROM contacts WHERE id = ANY(${eligibleIds}) AND business_id = ${input.businessId} AND deleted_at IS NULL ORDER BY id FOR UPDATE`;
      const locked = await tx.contact.findMany({
        where: { ...eligibleWhere, id: { in: eligibleIds } },
        select: { id: true, ownerId: true },
      });
      if (locked.length === 0) {
        throw new ForbiddenException('No eligible contacts to reassign');
      }
      await tx.contact.updateMany({
        where: { id: { in: locked.map((c) => c.id) }, ...contactWhereBase(input.businessId) },
        data: { ownerId: input.newOwnerId },
      });
      for (const { id: cid, ownerId } of locked) {
        const from = ownerId ?? null;
        await this.auditContact({
          businessId: input.businessId,
          contactId: cid,
          action: 'reassigned',
          before: { ownerId: from },
          after: { ownerId: input.newOwnerId },
          ctx: audit,
          extraReason: `owner ${from ?? 'none'} → ${input.newOwnerId}`,
        }, tx);
      }
      return locked;
    });

    await Promise.allSettled(
      moved.map((c) =>
        this.timeline.logEvent(input.businessId, c.id, 'contact.reassigned', {
          fromOwnerId: c.ownerId ?? null,
          toOwnerId: input.newOwnerId,
          actorUserId: input.actorUserId ?? null,
        }),
      ),
    );

    this.stats.invalidateCache(input.businessId);
    this.flow.invalidateCache(input.businessId);

    return { reassigned: moved.length, newOwnerId: input.newOwnerId };
  }

  async mergeContacts(input: { businessId: string; primaryId: string; duplicateId: string; fieldOverrides?: Record<string, unknown>; actorId?: string; actorType?: string }, _audit?: AuditContext) {
    if (!this._contactMergeDelegate) this._contactMergeDelegate = new CrmContactMergeDelegate(this);
    return this._contactMergeDelegate.mergeContacts(input, _audit);
  }

  async revertMerge(input: { businessId: string; mergeId: string; actorId?: string; actorType?: string }, _audit?: AuditContext) {
    if (!this._contactMergeDelegate) this._contactMergeDelegate = new CrmContactMergeDelegate(this);
    return this._contactMergeDelegate.revertMerge(input, _audit);
  }

  getContactsPollState(businessId: string) {
    return this.stats.getContactsPollState(businessId);
  }

  getContactStats(businessId: string) {
    return this.stats.getContactStats(businessId);
  }

  contactDetail(params: { businessId: string; contactId: string }) {
    return this.stats.contactDetail(params);
  }

  findDuplicates(businessId: string) {
    return this.stats.findDuplicates(businessId);
  }

  segmentSummary(input: { businessId: string }) {
    return this.stats.segmentSummary(input);
  }

  flowHighlights(input: { businessId: string }) {
    return this.stats.flowHighlights(input);
  }

  toggleFavorite(businessId: string, contactId: string) {
    return this.stats.toggleFavorite(businessId, contactId);
  }

  getFavorites(businessId: string) {
    return this.stats.getFavorites(businessId);
  }

  async addNote(input: { businessId: string; contactId: string; body: string; authorId?: string | null; source?: string }, _audit?: AuditContext) {
    return this.timeline.addNote(input, _audit);
  }

  /**
   * WEDGE-WA-INBOUND-CAPTURE (P46, D-263 wedge):
   * Normalizes a pasted customer WhatsApp number under Business.country
   * (WA-E164-SERVER), finds an existing visible contact by E.164 (or creates
   * one), saves the message verbatim as a plain-text ContactNote, and logs a
   * canonical `communication.whatsapp` ContactEvent (consumed by P41 timeline
   * channel filters). Never sends any outbound message and never invokes KEY.
   */
  async captureInboundWhatsApp(
    input: {
      businessId: string;
      phone: string;
      message: string;
      firstName?: string;
      lastName?: string;
      contactId?: string;
      actorUserId: string;
    },
    audit?: AuditContext,
  ) {
    const trimmedMessage = input.message.trim();
    if (!trimmedMessage) {
      throw new BadRequestException('Message text is required');
    }
    if (trimmedMessage.length > 10_000) {
      throw new BadRequestException('Message text exceeds the 10,000 character limit');
    }

    const country = await this.businessPhoneCountry(this.prisma.client, input.businessId);
    const phoneRead = normalizeToE164(input.phone, country);
    if (!phoneRead.ok || !phoneRead.e164) {
      throw new BadRequestException(
        'Phone number could not be normalised for this business country. Include the country code or check the digits.',
      );
    }
    const e164 = phoneRead.e164;

    const access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
    let contact: Contact;
    let created = false;

    if (input.contactId) {
      await assertContactVisible(this.prisma, input.businessId, input.contactId, input.actorUserId);
      const found = await this.prisma.client.contact.findFirst({
        where: contactWhereWithId(input.businessId, input.contactId),
      });
      if (!found) throw new NotFoundException('Contact not found');
      contact = found;
    } else {
      const phoneHolders = await livePhoneHolderIds(this.prisma.client, input.businessId, e164, country);
      const waTail = e164.replace(/\D/g, '').slice(-7);
      const waCandidates = waTail.length === 7
        ? await this.prisma.client.$queryRaw<Array<{ id: string; whatsappNumber: string | null }>>`
            SELECT id, whatsapp_number AS "whatsappNumber"
            FROM contacts
            WHERE business_id = ${input.businessId}
              AND deleted_at IS NULL
              AND whatsapp_number IS NOT NULL
              AND RIGHT(regexp_replace(whatsapp_number, '[^0-9]', '', 'g'), 7) = ${waTail}
            ORDER BY created_at ASC
            LIMIT 200
          `
        : [];
      const waHolders = waCandidates
        .filter((row) => phoneKeyReadsAs(contactPhoneKey(row.whatsappNumber), e164, country))
        .map((row) => row.id);
      const holderIds = Array.from(new Set([...phoneHolders, ...waHolders]));

      if (holderIds.length > 0) {
        const canOpen = await contactVisibilityFilter(
          this.prisma,
          input.businessId,
          access,
          input.actorUserId,
          holderIds,
        );
        const visibleId = holderIds.find((id) => !canOpen || canOpen(id));
        if (!visibleId) {
          throw new ConflictException({
            statusCode: 409,
            code: 'contact_phone_taken',
            message: 'A contact with this phone number already exists in this workspace.',
          });
        }
        const found = await this.prisma.client.contact.findFirst({
          where: contactWhereWithId(input.businessId, visibleId),
        });
        if (!found) throw new NotFoundException('Contact not found');
        contact = found;
      } else {
        const ownerId = this.reachLimitedToOwned(access) ? input.actorUserId : undefined;
        contact = await this.createContact(
          {
            businessId: input.businessId,
            firstName: input.firstName ?? null,
            lastName: input.lastName ?? null,
            phone: e164,
            whatsappNumber: e164,
            source: 'whatsapp_inbound',
            actorUserId: input.actorUserId,
            ...(ownerId ? { ownerId } : {}),
          },
          audit,
        );
        created = true;
      }
    }

    const note = await this.addNote(
      {
        businessId: input.businessId,
        contactId: contact.id,
        body: trimmedMessage,
        authorId: input.actorUserId,
        source: 'whatsapp_inbound',
      },
      audit,
    );

    const event = await this.timeline.logEvent(
      input.businessId,
      contact.id,
      'communication.whatsapp',
      {
        channel: 'whatsapp',
        direction: 'inbound',
        source: 'pasted_whatsapp',
        body: trimmedMessage,
        senderPhone: e164,
        noteId: note.id,
      },
      {
        source: 'whatsapp_inbound',
        actorType: 'USER',
        actorId: input.actorUserId,
      },
    );

    return {
      contact: {
        id: contact.id,
        businessId: contact.businessId,
        firstName: contact.firstName,
        lastName: contact.lastName,
        displayName: contact.displayName,
        email: contact.email,
        phone: contact.phone,
        whatsappNumber: contact.whatsappNumber,
        status: contact.status,
        source: contact.source,
      },
      created,
      normalizedPhone: e164,
      note,
      event,
    };
  }

  async addTask(input: {
    businessId: string;
    contactId: string;
    title: string;
    dueDate?: string | null;
    priority?: string | null;
    assigneeId?: string | null;
    remindAt?: string | null;
    creatorId?: string | null;
    source?: string | null;
  }, _audit?: AuditContext) {
    return this.timeline.addTask(input, _audit);
  }

  async updateNote(input: { businessId: string; noteId: string; body?: string; source?: string }, _audit?: AuditContext) {
    return this.timeline.updateNote(input, _audit);
  }

  async deleteNote(input: { businessId: string; noteId: string }, _audit?: AuditContext) {
    return this.timeline.deleteNote(input, _audit);
  }

  async updateTask(input: { businessId: string; taskId: string; title?: string; dueDate?: string; priority?: string; remindAt?: string }, _audit?: AuditContext) {
    return this.timeline.updateTask(input, _audit);
  }

  async deleteTask(input: { businessId: string; taskId: string }, _audit?: AuditContext) {
    return this.timeline.deleteTask(input, _audit);
  }

  async completeTask(input: { businessId: string; taskId: string }, _audit?: AuditContext) {
    return this.timeline.completeTask(input, _audit);
  }

  reopenTask(input: { businessId: string; taskId: string }, _audit?: AuditContext) {
    return this.timeline.reopenTask(input, _audit);
  }

  logCommunication(input: {
    businessId: string;
    contactId: string;
    channelType: string;
    outcome: string;
    duration?: number | null;
    notes?: string | null;
    actorId?: string | null;
  }) {
    return this.timeline.logCommunication(input);
  }

  logContactEvent(input: {
    businessId: string;
    contactId: string;
    type: string;
    data: any;
    actorType?: string;
    actorId?: string;
    source?: string;
    /** W4-FEED-COPY-COMPLETE (D-90): passed through to CrmTimelineService.logContactEvent (false: no Activity copy). */
    feedCopy?: boolean;
  }) {
    return this.timeline.logContactEvent(input);
  }

  listContactEvents(params: { businessId: string; contactId: string; limit?: number; viewerUserId?: string | null }) {
    return this.timeline.listContactEvents(params);
  }

  listContactEventsPage(params: Parameters<CrmTimelineService['listContactEventsPage']>[0]) {
    return this.timeline.listContactEventsPage(params);
  }

  listContactNotes(params: { businessId: string; contactId: string }) {
    return this.timeline.listContactNotes(params);
  }

  listContactTasks(input: { businessId: string; contactId?: string; status?: string; dueBefore?: Date }) {
    return this.timeline.listContactTasks(input);
  }

  getContactTimeline(businessId: string, contactId: string, limit?: number) {
    return this.timeline.getContactTimeline(businessId, contactId, limit);
  }

  async countContacts(input: { businessId: string; status?: string; tag?: string }) {
    const where = buildContactWhere(input.businessId, {
      status: input.status,
      tags: input.tag ? [input.tag] : undefined,
    });
    return this.prisma.client.contact.count({ where });
  }

  dueTasks(input: { businessId: string; windowDays?: number }) {
    return this.timeline.dueTasks(input);
  }

  async listNextActions(input: { businessId: string; windowDays?: number; limit?: number; visibility?: Prisma.ContactWhereInput | null }) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.listNextActions(input);
  }

  async completeNextAction(input: { businessId: string; contactId: string; actorId?: string | null }, _audit?: AuditContext) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.completeNextAction(input, _audit);
  }

  async snoozeNextAction(input: {
      businessId: string;
      contactId: string;
      snoozeUntil?: string | null;
      days?: number | null;
      actorId?: string | null;
    }, _audit?: AuditContext) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.snoozeNextAction(input, _audit);
  }

  approveAutopilotAction(input: { businessId: string; actionId: string }) {
    return this.timeline.approveAutopilotAction(input);
  }

  denyAutopilotAction(input: { businessId: string; actionId: string }) {
    return this.timeline.denyAutopilotAction(input);
  }

  listContactLists(businessId: string) {
    return this.lists.listContactLists(businessId);
  }

  createContactList(input: { businessId: string; name: string; description?: string; color?: string; type?: string; filters?: any; rules?: any; contactIds?: string[] }) {
    return this.lists.createContactList(input);
  }

  updateContactList(input: { businessId: string; listId: string; name?: string; description?: string; color?: string; type?: string; filters?: any; rules?: any; contactIds?: string[] }) {
    return this.lists.updateContactList(input);
  }

  deleteContactList(input: { businessId: string; listId: string }) {
    return this.lists.deleteContactList(input);
  }

  getContactListContacts(input: { businessId: string; listId: string; limit?: number; offset?: number }) {
    return this.lists.getContactListContacts(input);
  }

  addContactsToList(input: { businessId: string; listId: string; contactIds: string[] }) {
    return this.lists.addContactsToList(input);
  }

  removeContactFromList(input: { businessId: string; listId: string; contactId: string }) {
    return this.lists.removeContactFromList(input);
  }

  async checkDuplicates(businessId: string, contacts: Array<{ email?: string | null; phone?: string | null; firstName?: string | null; lastName?: string | null }>, actorUserId: string) {
    if (!this._contactBulkActionsDelegate) this._contactBulkActionsDelegate = new CrmContactBulkActionsDelegate(this);
    return this._contactBulkActionsDelegate.checkDuplicates(businessId, contacts, actorUserId);
  }
}
