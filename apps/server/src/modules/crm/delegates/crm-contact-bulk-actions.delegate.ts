import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Contact, Prisma } from '@prisma/client';
import { ContactUpdatedPayload } from '../../../core/event-bus/events.types';
import { sanitize } from '../../../core/utils/sanitize';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, TASK_PRIORITY, TASK_STATUS, type ContactStatus } from '../crm.constants';
import { ContactAuditActor } from '../privacy/contact-audit.service';
import { contactWhereBase, contactWhereWithId } from '../crm.helpers';
import { buildContactWhere, findSearchTags } from '../contact-filters.helper';
import { visibilityClause } from '../crm-permissions.helper';
import { normalizeEmail, findExistingBulk, findPhoneKeyMatch } from '../crm-duplicate.util';
import { contactPhoneForStorage, phoneKeyReadsAs } from '../crm-data-quality.util';
import { CONTACT_EVENT } from '@keyflow/shared';
import type { CrmService } from '../crm.service';
import { type AuditContext, type ContactListOptions, phoneIdentityKey, PAID_INVOICE_MOVES_FROM, LIFECYCLE_SOURCE, LIFECYCLE_FOLLOW_UP_TITLE, LIFECYCLE_FOLLOW_UP_DUE_MS } from './crm-service.helpers';

export class CrmContactBulkActionsDelegate {
  constructor(private readonly host: CrmService) {}

  /** The list as listContacts reads it; `visClause` is the actor's CRM visibility clause (none: tenant only). */
   async listContactRows(input: ContactListOptions, visClause: ReturnType<typeof visibilityClause> | null) {
    const ownerFilter = input.ownedByActor && input.actorUserId
      ? input.actorUserId
      : input.ownerId;

    let revenueContactIds: string[] | undefined;
    if (input.minRevenue && input.minRevenue > 0) {
      const highRevContacts = await this.host.prisma.client.$queryRaw<Array<{ contact_id: string }>>`
        SELECT i.contact_id
        FROM invoices i
        WHERE i.business_id = ${input.businessId}
          AND i.status = 'PAID'
          AND i.deleted_at IS NULL
        GROUP BY i.contact_id
        HAVING SUM(i.total) >= ${input.minRevenue}
      `;
      revenueContactIds = highRevContacts.map((r) => r.contact_id);
      if (revenueContactIds.length === 0) {
        return { contacts: [], total: 0, page: input.skip ? Math.floor(input.skip / (input.take ?? DEFAULT_PAGE_SIZE)) + 1 : 1, pageSize: input.take ?? DEFAULT_PAGE_SIZE, totalPages: 0 };
      }
    }

    // SWP-CRM-SEARCH (BUG-081): the full-text hits (search_vector, filled only where the archived
    // trigger still runs) are added to the field search, never put in its place, and the field
    // search matches a tag by any part of it, in any case (findSearchTags).
    let searchContactIds: string[] | undefined;
    let searchTags: string[] | undefined;
    let phoneCountry: string | null | undefined;
    if (input.search?.trim()) {
      const tsIds = await this.searchContactIdsByTsvector(input.businessId, input.search.trim());
      if (tsIds.length > 0) {
        searchContactIds = tsIds;
      }
      searchTags = await findSearchTags(this.host.prisma, input.businessId, input.search);
      // D-211 (FU-PHONE-COUNTRY-DUPLICATES): a phone searched is read in the business's country only.
      phoneCountry = await this.host.businessPhoneCountry(this.host.prisma.client, input.businessId);
    }

    const where: any = buildContactWhere(input.businessId, {
      status: input.status,
      search: input.search,
      hasUnpaidInvoices: input.hasUnpaidInvoices,
      hasUpcomingBookings: input.hasUpcomingBookings,
      hasOpenDeals: input.hasOpenDeals,
      dealStageIds: input.dealStageIds,
      staleDays: input.staleDays,
      newThisWeek: input.newThisWeek,
      tags: input.tags,
      ownerId: ownerFilter,
      lifecycleStage: input.lifecycleStage,
      companyName: input.companyName,
      industry: input.industry,
      city: input.city,
      country: input.country,
      segment: input.segment,
      doNotContact: input.doNotContact,
      ageGroups: input.ageGroups,
      relationshipTypes: input.relationshipTypes,
      priorities: input.priorities,
      relationshipHealth: input.relationshipHealth,
      pipelineStages: input.pipelineStages,
      favorite: input.favorite,
      includeArchived: input.includeArchived,
    }, { searchTags, phoneCountry });

    if (searchContactIds) {
      where.OR = [...(where.OR ?? []), { id: { in: searchContactIds } }];
    }

    if (revenueContactIds) {
      where.id = { in: revenueContactIds };
    }
    if (input.bestChannels && input.bestChannels.length > 0) {
      where.bestChannel = { in: input.bestChannels };
    }
    if (input.bestTimeNow && Array.isArray(input.bestTimeNowIds)) {
      if (input.bestTimeNowIds.length === 0) {
        where.id = { in: ['__none__'] };
      } else {
        where.id = { in: input.bestTimeNowIds };
      }
    }

    if (visClause) {
      where.AND = [...(where.AND ?? []), visClause];
    }

    const take = Math.min(input.take ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);

    const sortBy = input.sortBy;
    const needsPostSort = sortBy === 'revenue';

    const sortDir = input.sortOrder;
    const orderBy =
      !sortBy || needsPostSort
        ? [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
        : sortBy === 'score'
          ? [{ leadScore: sortDir ?? ('desc' as const) }, { id: sortDir ?? ('desc' as const) }]
          : sortBy === 'name'
            ? [
                { firstName: sortDir ?? ('asc' as const) },
                { lastName: sortDir ?? ('asc' as const) },
                { id: sortDir ?? ('asc' as const) },
              ]
            : sortBy === 'newest'
              ? [{ createdAt: sortDir ?? ('desc' as const) }, { id: sortDir ?? ('desc' as const) }]
              : sortBy === 'oldest'
                ? [{ createdAt: sortDir ?? ('asc' as const) }, { id: sortDir ?? ('asc' as const) }]
                : sortBy === 'lastInteraction'
                  ? [{ updatedAt: sortDir ?? ('desc' as const) }, { id: sortDir ?? ('desc' as const) }]
                  : [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

    if (needsPostSort) {
      const skip = input.skip ?? 0;
      const allContacts = await this.host.prisma.client.contact.findMany({
        where,
        orderBy,
        take: 500,
      });
      if (allContacts.length === 0) return { contacts: [], nextCursor: null, hasMore: false };
      const withStats = await this.host.stats.attachContactStats(input.businessId, allContacts);
      const dir = input.sortOrder ?? 'desc';
      withStats.sort((a, b) => {
        const aVal = a.meta?.totalRevenue ?? 0;
        const bVal = b.meta?.totalRevenue ?? 0;
        return dir === 'asc' ? aVal - bVal : bVal - aVal;
      });
      const sliced = withStats.slice(skip, skip + take);
      return { contacts: sliced, nextCursor: null, hasMore: skip + take < withStats.length };
    }

    const supportsCursor =
      !sortBy || sortBy === 'newest' || sortBy === 'oldest' || sortBy === 'lastInteraction';

    if (supportsCursor && input.cursor) {
      const cursorContact = await this.host.prisma.client.contact.findUnique({
        where: { id: input.cursor },
        select: { createdAt: true, updatedAt: true, id: true },
      });
      if (cursorContact) {
        const isDescending =
          sortBy === 'oldest'
            ? sortDir === 'desc'
            : sortBy === 'newest' || sortBy === 'lastInteraction'
              ? sortDir !== 'asc'
              : true;
        const cursorOp = isDescending ? 'lt' : 'gt';
        const cursorField = sortBy === 'lastInteraction' ? 'updatedAt' : 'createdAt';
        const cursorValue = cursorField === 'updatedAt' ? cursorContact.updatedAt : cursorContact.createdAt;
        const cursorWhere = {
          OR: [
            { [cursorField]: { [cursorOp]: cursorValue } },
            { [cursorField]: cursorValue, id: { [cursorOp]: cursorContact.id } },
          ],
        };
        where.AND = [...(where.AND ?? []), cursorWhere];
      }
    }

    const skip = supportsCursor && input.cursor ? 0 : (input.skip ?? 0);

    const contacts = await this.host.prisma.client.contact.findMany({
      where,
      orderBy,
      skip,
      take: take + 1,
    });

    const hasMore = contacts.length > take;
    const sliced = hasMore ? contacts.slice(0, take) : contacts;
    const nextCursor = supportsCursor && hasMore && sliced.length > 0 ? sliced[sliced.length - 1].id : null;

    if (!input.includeStats || sliced.length === 0) {
      return { contacts: sliced, nextCursor, hasMore };
    }
    const withStats = await this.host.stats.attachContactStats(input.businessId, sliced);
    return { contacts: withStats, nextCursor, hasMore };
  }

  async searchContactIdsByTsvector(businessId: string, searchValue: string): Promise<string[]> {
    try {
      const rows = await this.host.prisma.client.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM contacts
        WHERE business_id = ${businessId}
          AND deleted_at IS NULL
          AND search_vector @@ plainto_tsquery('english', ${searchValue})
        ORDER BY ts_rank(search_vector, plainto_tsquery('english', ${searchValue})) DESC
        LIMIT 1000
      `;
      return rows.map((r) => r.id);
    } catch (err: any) {
      this.host.logger.warn(`TSVector search failed: ${(err as Error).message}`);
      return [];
    }
  }

  /**
   * Undo an AI-created contact. If the contact has no related activity,
   * soft-delete it; otherwise revert it to LEAD for human review.
   */
  async undoContact(
    input: { businessId: string; contactId: string; actorId?: string | null },
    _audit?: AuditContext,
  ) {
    const audit = this.host.memberAuditContext(_audit, input.actorId ?? undefined);
    const contact = await this.host.prisma.client.contact.findUnique({
      where: { id: input.contactId },
      include: {
        _count: { select: { bookings: true, invoices: true, tasks: true } },
      },
    });
    if (!contact || contact.businessId !== input.businessId) {
      throw new NotFoundException('Contact not found');
    }

    const totalActivity =
      (contact._count.bookings ?? 0) +
      (contact._count.invoices ?? 0) +
      (contact._count.tasks ?? 0);

    if (totalActivity === 0) {
      const deleted = await this.host.prisma.client.$transaction(async (tx) => {
        const row = await tx.contact.update({
          where: { id: input.contactId },
          data: { deletedAt: new Date() },
        });
        await this.host.auditContact(
          {
            businessId: input.businessId,
            contactId: input.contactId,
            action: 'deleted',
            before: { deletedAt: contact.deletedAt },
            after: { deletedAt: row.deletedAt },
            ctx: audit,
            extraReason: 'undo contact',
          },
          tx,
        );
        return row;
      });
      this.host.events.emit('contact.deleted', { contact: deleted, businessId: input.businessId });
      this.host.stats.invalidateCache(input.businessId);
      this.host.flow.invalidateCache(input.businessId);
      return { id: input.contactId, status: 'deleted' };
    }

    const updated = await this.host.prisma.client.$transaction(async (tx) => {
      const row = await tx.contact.update({
        where: { id: input.contactId },
        data: { status: 'LEAD' },
      });
      await this.host.auditContact(
        {
          businessId: input.businessId,
          contactId: input.contactId,
          action: 'updated',
          before: { status: contact.status },
          after: { status: row.status },
          ctx: audit,
          extraReason: 'undo contact',
        },
        tx,
      );
      return row;
    });
    this.host.events.emit('contact.updated', { contact: updated, businessId: input.businessId });
    this.host.stats.invalidateCache(input.businessId);
    this.host.flow.invalidateCache(input.businessId);
    return { id: input.contactId, status: 'reverted_to_lead' };
  }

  /**
   * Fill `existing`'s empty fields from `input` (and union the tags). With an
   * audit context (findOrCreateContact on behalf of a member), a merge that
   * changes the contact writes an 'updated' audit entry naming that actor, as
   * updateContact does, in one transaction with the change (D-25,
   * TOF-CONTACT-AUDIT-AWAIT): a refused entry leaves the contact as it was and
   * fails the import. System-context merges write no entry, as before.
   */
   async mergeContactDetails(
    existing: Contact,
    businessId: string,
    input: {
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
    },
    audit?: AuditContext,
  ) {
    const data: Record<string, any> = {};
    if (input.firstName && !existing.firstName) data.firstName = sanitize(input.firstName);
    if (input.lastName && !existing.lastName) data.lastName = sanitize(input.lastName);
    if (input.email && !existing.email) {
      data.email = input.email;
      data.emailNormalized = normalizeEmail(input.email);
    }
    if (input.phone && !existing.phone) {
      data.phone = input.phone;
      data.phoneNormalized = phoneIdentityKey(input.phone);
    }
    if (input.companyName && !existing.companyName) data.companyName = sanitize(input.companyName);
    if (input.source && !existing.source) data.source = input.source;
    if (input.sourceDetail && !existing.sourceDetail) data.sourceDetail = input.sourceDetail;
    if (input.tags && input.tags.length > 0) {
      const merged = new Set([...(existing.tags ?? []), ...input.tags]);
      data.tags = Array.from(merged);
    }
    if (Object.keys(data).length === 0) {
      return existing;
    }
    // A phone filled in that does not read is flagged with the change (WA-E164-SERVER).
    const flagsPhone = data.phone !== undefined && input.phoneUnreadable === true;
    if (!audit) {
      if (!flagsPhone) {
        return this.host.prisma.client.contact.update({
          where: { id: existing.id },
          data,
        });
      }
      return this.host.prisma.client.$transaction(async (tx) => {
        const updated = await tx.contact.update({ where: { id: existing.id }, data });
        await this.host.syncPhoneFlag(tx, businessId, updated, input.phoneCountry ?? null, []);
        return updated;
      });
    }
    // Its own transaction, as the update had its own statement before: the
    // caller's serializable lookup transaction is left as it was.
    return this.host.prisma.client.$transaction(async (tx) => {
      const updated = await tx.contact.update({
        where: { id: existing.id },
        data,
      });
      if (flagsPhone) await this.host.syncPhoneFlag(tx, businessId, updated, input.phoneCountry ?? null, []);
      await this.host.auditContact({
        businessId,
        contactId: existing.id,
        action: 'updated',
        before: existing as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        ctx: audit,
        extraReason: `merged ${input.source ?? 'unknown'} input into existing contact`,
      }, tx);
      return updated;
    });
  }

  /**
   * PR196-CRM-LIFECYCLE (owner ruling D-81): the one status move the system
   * makes on its own. A paid invoice of the contact moves a LEAD or PROSPECT to
   * CLIENT; any other status is left as it is, lifecycleStage is never written,
   * and nothing moves it back (a refund's reopen is not a counter-move).
   *
   * The write is a compare-and-set on the status read here (PR #196 MC-14): a
   * concurrent or replayed delivery, a human edit or a merge that changed the
   * status first leaves this call with no row, and it writes nothing else. Only
   * the call that moved the contact writes, in the same transaction as the move:
   *   - a status.changed ContactEvent naming the invoice, by SYSTEM;
   *   - one follow-up task (the canonical OPEN status) with its task.created
   *     ContactEvent by SYSTEM (review SEC-L81-1: CrmTimelineService.addTask
   *     records every task as a USER's), assigned to the contact's owner only
   *     while the owner is a member of `businessId` (review SEC-L81-2: a removed
   *     member keeps Contact.ownerId, so their follow-up is left unassigned). It
   *     is gated by the compare-and-set, never by the contact's other tasks
   *     (MC-21, MC-22), and cannot be lost after the move commits.
   * Neither ContactEvent is mirrored into the Activity feed (as
   * CrmTimelineService.logEvent would): the move's one feed row is
   * ActivityEventListener's on contact.updated (D-08, MC-15). After the commit:
   * a ContactAuditEntry by SYSTEM naming the invoice (D-25, MC-16), the
   * follow-up's task_added audit (MC-23), contact.updated with
   * fromStatus/toStatus (automations, webhooks, sync; MC-16) and
   * contact_task.created (the calendar projection).
   * Tenant-bound: the contact, its owner's membership and the task are read and
   * written only in `businessId`. Returns the moved contact, or null when
   * nothing moved.
   */
  async advanceToClientOnInvoicePaid(input: {
    businessId: string;
    contactId: string;
    invoiceId: string;
    invoiceNumber?: string | null;
  }): Promise<Contact | null> {
    const { businessId, contactId, invoiceId } = input;
    const invoiceNumber = input.invoiceNumber ?? null;
    const where = contactWhereWithId(businessId, contactId);
    const current = await this.host.prisma.client.contact.findFirst({ where, select: { status: true } });
    if (!current || !(PAID_INVOICE_MOVES_FROM as readonly string[]).includes(current.status)) return null;
    const from = current.status;
    const to: ContactStatus = 'CLIENT';
    const trigger = { trigger: 'invoice.paid', invoiceId, invoiceNumber };
    const dueDate = new Date(Date.now() + LIFECYCLE_FOLLOW_UP_DUE_MS);

    const result = await this.host.prisma.client.$transaction(async (tx) => {
      const rows = await tx.contact.updateManyAndReturn({ where: { ...where, status: from }, data: { status: to } });
      if (rows.length !== 1) return null;
      const contact = rows[0];
      await tx.contactEvent.create({
        data: {
          businessId,
          contactId,
          type: CONTACT_EVENT.STATUS_CHANGED,
          data: { from, to, ...trigger },
          actorType: 'SYSTEM',
          source: LIFECYCLE_SOURCE,
        },
      });

      // SEC-L81-2: the owner gets the follow-up only while they are a member of this business.
      const ownerMembership = contact.ownerId
        ? await tx.membership.findUnique({
            where: { userId_businessId: { userId: contact.ownerId, businessId } },
            select: { id: true },
          })
        : null;
      const assigneeId = ownerMembership ? contact.ownerId : null;
      const task = await tx.contactTask.create({
        data: {
          businessId,
          contactId,
          title: LIFECYCLE_FOLLOW_UP_TITLE,
          dueDate,
          priority: TASK_PRIORITY.NORMAL,
          status: TASK_STATUS.OPEN,
          assigneeId,
          source: LIFECYCLE_SOURCE,
        },
      });
      if (assigneeId) {
        await tx.taskAssignment.create({
          data: {
            taskType: 'ContactTask',
            taskId: task.id,
            assignableType: 'User',
            assignableId: assigneeId,
            assignedBy: 'system',
            reason: 'task_created',
          },
        });
      }
      // SEC-L81-1: the task's timeline entry names SYSTEM, as its audit does.
      const taskEvent = await tx.contactEvent.create({
        data: {
          businessId,
          contactId,
          type: CONTACT_EVENT.TASK_CREATED,
          data: { taskId: task.id, title: task.title, dueDate: dueDate.toISOString(), priority: task.priority, assigneeId, ...trigger },
          actorType: 'SYSTEM',
          source: LIFECYCLE_SOURCE,
        },
      });
      // D-25 (FU-CONTACT-AUDIT-RESIDUAL): both audit entries commit with the
      // status move and follow-up task inside the same transaction, or roll
      // back completely.
      const actor: ContactAuditActor = { type: 'SYSTEM', label: LIFECYCLE_SOURCE };
      await this.host.contactAudit.write(
        {
          businessId,
          contactId,
          action: 'updated',
          entityType: 'invoice',
          entityId: invoiceId,
          before: { status: from },
          after: { status: to },
          actor,
          reason: `invoice.paid ${invoiceNumber ?? invoiceId}: ${from} -> ${to} (D-81)`,
        },
        tx,
      );
      await this.host.contactAudit.write(
        {
          businessId,
          contactId,
          action: 'task_added',
          entityType: 'task',
          entityId: task.id,
          after: { title: task.title, dueDate: dueDate.toISOString(), priority: task.priority, assigneeId: task.assigneeId },
          actor,
          reason: `invoice.paid ${invoiceNumber ?? invoiceId}: follow-up (D-81)`,
        },
        tx,
      );
      return { contact, task, taskEvent, ownerNotMember: Boolean(contact.ownerId) && !ownerMembership };
    });
    if (!result) return null;
    const { contact: moved, task, taskEvent } = result;
    if (result.ownerNotMember) {
      this.host.logger.warn(`[CRM] D-81 follow-up for contact=${contactId} left unassigned: its owner is not a member of business=${businessId}`);
    }

    const payload: ContactUpdatedPayload = { contact: moved, businessId, fromStatus: from, toStatus: to };
    this.host.events.emit('contact.updated', payload);
    this.host.events.emit('contact_task.created', { task, businessId });
    // As CrmTimelineService.logEvent announces each contact event it writes (insight, best channel, attribution).
    this.host.events.emit('crm.contact_event.logged', {
      businessId,
      contactId,
      type: taskEvent.type,
      eventId: taskEvent.id,
      source: LIFECYCLE_SOURCE,
      actorType: 'SYSTEM',
      data: taskEvent.data,
    });
    this.host.stats.invalidateCache(businessId);
    this.host.flow.invalidateCache(businessId);
    return moved;
  }

  /**
   * W9-CRM-RESIDUALS review SEC-W9CR-1 (D-37): `visibility` is the caller's CRM
   * visibility clause (GET contact-next-actions passes the session member's;
   * null or absent for the OWNER and SUPER_ADMIN): with one, only the contacts
   * the member may open are listed, by the rule GET contacts/:contactId applies.
   */
  async listNextActions(input: { businessId: string; windowDays?: number; limit?: number; visibility?: Prisma.ContactWhereInput | null }) {
    const windowDays = Math.max(0, Math.min(60, input.windowDays ?? 7));
    const limit = Math.max(1, Math.min(100, input.limit ?? 25));
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + windowDays);
    const now = new Date();

    const contacts = await this.host.prisma.client.contact.findMany({
      where: {
        ...contactWhereBase(input.businessId),
        archivedAt: null,
        nextActionAt: { not: null, lte: cutoff },
        ...(input.visibility ? { AND: [input.visibility] } : {}),
      },
      orderBy: [
        { nextActionAt: 'asc' },
      ],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        displayName: true,
        email: true,
        phone: true,
        priority: true,
        status: true,
        nextActionAt: true,
        nextActionType: true,
      },
    });

    const priorityRank: Record<string, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
    const ranked = contacts
      .map((c) => ({
        ...c,
        overdue: c.nextActionAt ? c.nextActionAt.getTime() < now.getTime() : false,
        priorityRank: priorityRank[(c.priority ?? 'NORMAL').toUpperCase()] ?? 2,
      }))
      .sort((a, b) => {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
        const at = a.nextActionAt?.getTime() ?? 0;
        const bt = b.nextActionAt?.getTime() ?? 0;
        return at - bt;
      })
      .slice(0, limit);

    return {
      windowDays,
      now: now.toISOString(),
      items: ranked.map(({ priorityRank: _r, ...rest }) => ({
        ...rest,
        nextActionAt: rest.nextActionAt?.toISOString() ?? null,
      })),
    };
  }

  async completeNextAction(
    input: { businessId: string; contactId: string; actorId?: string | null },
    _audit?: AuditContext,
  ) {
    const existing = await this.host.assertContact(input.businessId, input.contactId);
    if (!existing.nextActionAt && !existing.nextActionType) {
      return existing;
    }
    const audit = this.host.memberAuditContext(_audit, input.actorId ?? undefined);
    const updated = await this.host.prisma.client.$transaction(async (tx) => {
      const row = await tx.contact.update({
        where: { id: input.contactId },
        data: { nextActionAt: null, nextActionType: null },
      });
      await this.host.auditContact(
        {
          businessId: input.businessId,
          contactId: input.contactId,
          action: 'updated',
          before: { nextActionAt: existing.nextActionAt, nextActionType: existing.nextActionType },
          after: { nextActionAt: null, nextActionType: null },
          ctx: audit,
          extraReason: 'next_action.completed',
        },
        tx,
      );
      await this.host.timeline.logEvent(
        input.businessId,
        input.contactId,
        'next_action.completed',
        {
          previousNextActionAt: existing.nextActionAt?.toISOString() ?? null,
          previousNextActionType: existing.nextActionType ?? null,
        },
        { actorType: 'SYSTEM', source: 'crm', ...this.host.eventActor(audit) },
        tx,
      );
      return row;
    });
    this.host.events.emit('contact.next_action_cleared', {
      businessId: input.businessId,
      contactId: input.contactId,
    });
    this.host.stats.invalidateCache(input.businessId);
    this.host.flow.invalidateCache(input.businessId);
    return updated;
  }

  async snoozeNextAction(
    input: {
      businessId: string;
      contactId: string;
      snoozeUntil?: string | null;
      days?: number | null;
      actorId?: string | null;
    },
    _audit?: AuditContext,
  ) {
    const existing = await this.host.assertContact(input.businessId, input.contactId);
    let target: Date;
    if (input.snoozeUntil) {
      const parsed = new Date(input.snoozeUntil);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('snoozeUntil must be a valid ISO date');
      }
      target = parsed;
    } else if (typeof input.days === 'number' && Number.isFinite(input.days)) {
      const days = Math.max(1, Math.min(60, Math.floor(input.days)));
      const now = new Date();
      const baseMs = Math.max(existing.nextActionAt?.getTime() ?? 0, now.getTime());
      target = new Date(baseMs + days * 24 * 60 * 60 * 1000);
    } else {
      throw new BadRequestException('Provide snoozeUntil (ISO date) or days (1-60)');
    }
    const audit = this.host.memberAuditContext(_audit, input.actorId ?? undefined);
    const updated = await this.host.prisma.client.$transaction(async (tx) => {
      const row = await tx.contact.update({
        where: { id: input.contactId },
        data: { nextActionAt: target },
      });
      await this.host.auditContact(
        {
          businessId: input.businessId,
          contactId: input.contactId,
          action: 'updated',
          before: { nextActionAt: existing.nextActionAt },
          after: { nextActionAt: target },
          ctx: audit,
          extraReason: 'next_action.snoozed',
        },
        tx,
      );
      await this.host.timeline.logEvent(
        input.businessId,
        input.contactId,
        'next_action.snoozed',
        {
          previousNextActionAt: existing.nextActionAt?.toISOString() ?? null,
          nextActionAt: target.toISOString(),
          nextActionType: existing.nextActionType ?? null,
        },
        { actorType: 'SYSTEM', source: 'crm', ...this.host.eventActor(audit) },
        tx,
      );
      return row;
    });
    this.host.events.emit('contact.next_action_set', {
      businessId: input.businessId,
      contactId: input.contactId,
      nextActionAt: target.toISOString(),
    });
    this.host.stats.invalidateCache(input.businessId);
    this.host.flow.invalidateCache(input.businessId);
    return updated;
  }

  /**
   * POST .../contacts/check-duplicates: which rows of an import already have a contact, and which
   * one. Only contacts `actorUserId` may open are matched (findExistingBulk applies the M7
   * visibility clause; SWP-CRM-SEARCH review SEC-CRMS-1): the answer names the holder, and a
   * holder the member is denied on GET detail reads as a new row here.
   *
   * A phone is read the way POST .../contacts and the import read it
   * (WA-E164-SERVER review COR-E164-5): under the business's country, to the
   * E.164 key a create would store ('712-3401' in Trinidad and Tobago is
   * '+18687123401'), and a contact holds it when its stored key reads as that
   * number under the same country (a key stored before E.164 included). A
   * phone that does not read is matched by its exact key only.
   */
  async checkDuplicates(
    businessId: string,
    contacts: Array<{ email?: string | null; phone?: string | null; firstName?: string | null; lastName?: string | null }>,
    actorUserId: string,
  ) {
    const limited = contacts.slice(0, 100);
    const emails = limited
      .map((c) => normalizeEmail(c.email))
      .filter((e): e is string => !!e);
    const country = limited.some((c) => c.phone?.trim())
      ? await this.host.businessPhoneCountry(this.host.prisma.client, businessId)
      : null;
    // The identity key a create would store for the phone (E.164 when it reads).
    const phoneKeyOf = (phone?: string | null): string | null => {
      const read = contactPhoneForStorage(phone, country);
      return read.e164 ?? phoneIdentityKey(read.value);
    };
    const samePhone = (storedKey: string | null, asked: string) =>
      asked.startsWith('+') ? phoneKeyReadsAs(storedKey, asked, country) : storedKey === asked;
    const phones = limited
      .map((c) => phoneKeyOf(c.phone))
      .filter((p): p is string => !!p);

    const { existingByEmail, existingByPhone } = await findExistingBulk(this.host.prisma, businessId, emails, phones, actorUserId, samePhone);

    const duplicates: Array<{
      importIndex: number;
      importContact: typeof limited[0];
      existingContact: typeof existingByEmail[0];
      matchField: 'email' | 'phone';
    }> = [];

    const newContacts: number[] = [];

    for (let i = 0; i < limited.length; i++) {
      const c = limited[i];
      const normalizedEmailVal = normalizeEmail(c.email);
      const normalizedPhoneVal = phoneKeyOf(c.phone);
      let matched = false;

      if (normalizedEmailVal) {
        const match = existingByEmail.find((e) => e.emailNormalized === normalizedEmailVal);
        if (match) {
          duplicates.push({ importIndex: i, importContact: c, existingContact: match, matchField: 'email' });
          matched = true;
        }
      }
      if (!matched && normalizedPhoneVal) {
        // The same number in any spelling (SWP-CRM-SEARCH, BUG-083), read under the
        // business's country (WA-E164-SERVER review COR-E164-5), the exact key first.
        const match = findPhoneKeyMatch(existingByPhone, normalizedPhoneVal, samePhone);
        if (match) {
          duplicates.push({ importIndex: i, importContact: c, existingContact: match, matchField: 'phone' });
          matched = true;
        }
      }
      if (!matched) {
        newContacts.push(i);
      }
    }

    return {
      total: limited.length,
      newCount: newContacts.length,
      duplicateCount: duplicates.length,
      duplicates: duplicates.slice(0, 50),
    };
  }
}
