import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ContactMergedPayload } from '../../../core/event-bus/events.types';
import { normalizeEmail, livePhoneHolderIds } from '../crm-duplicate.util';
import { contactPhoneForStorage, phoneKeyReadsAs, syntaxValidEmail, type PhoneFlagField } from '../crm-data-quality.util';
import { CONTACT_EVENT } from '@keyflow/shared';
import type { CrmService } from '../crm.service';
import { type AuditContext, contactIdentityViolation, ContactPhoneHeldError, phoneIdentityKey } from './crm-service.helpers';

export class CrmContactMergeDelegate {
  constructor(private readonly host: CrmService) {}

  async mergeContacts(input: { businessId: string; primaryId: string; duplicateId: string; fieldOverrides?: Record<string, unknown>; actorId?: string; actorType?: string }, _audit?: AuditContext) {
    if (input.primaryId === input.duplicateId) {
      throw new BadRequestException('Cannot merge a contact into itself');
    }

    // The merge's audit entries name the member who merged (the route passes
    // actorId with actorType USER and no audit context), as its ContactEvent
    // does; KEY and other callers without a member stay SYSTEM.
    const audit = this.host.memberAuditContext(_audit, input.actorType === 'USER' ? input.actorId : undefined);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // Populated inside the transaction from the locked rows; read by the 409 mapping.
    let emailNormalized: string | null | undefined;
    let phoneNormalized: string | null | undefined;

    const result = await this.host.prisma.client.$transaction(async (tx) => {
      emailNormalized = undefined;
      phoneNormalized = undefined;

      // Lock both contact rows in deterministic id order so concurrent merges or
      // deletes serialize cleanly, then read the live locked rows inside the tx
      // so tags, fields, snapshots and audit diffs never race with stale pre-lock reads.
      const [lockA, lockB] = input.primaryId < input.duplicateId
        ? [input.primaryId, input.duplicateId]
        : [input.duplicateId, input.primaryId];
      const locked = await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>`
        SELECT id, deleted_at FROM contacts
        WHERE business_id = ${input.businessId} AND id IN (${lockA}, ${lockB})
        ORDER BY id FOR UPDATE
      `;
      if (locked.length !== 2 || locked.some((r) => r.deleted_at !== null)) {
        throw new NotFoundException('Contact not found');
      }

      const lockedContacts = await tx.contact.findMany({
        where: { businessId: input.businessId, id: { in: [input.primaryId, input.duplicateId] }, deletedAt: null },
      });
      const primary = lockedContacts.find((c) => c.id === input.primaryId);
      const duplicate = lockedContacts.find((c) => c.id === input.duplicateId);
      if (!primary || !duplicate) {
        throw new NotFoundException('Contact not found');
      }

      const mergedTags = Array.from(new Set([...(primary.tags ?? []), ...(duplicate.tags ?? [])]));
      const mergedLeadScore = Math.max(primary.leadScore ?? 0, duplicate.leadScore ?? 0);

      const fillableFields: Array<keyof typeof primary> = [
        'firstName', 'lastName', 'email', 'phone',
        'displayName', 'secondaryEmail', 'secondaryPhone', 'whatsappNumber',
        'preferredChannel', 'addressLine1', 'addressLine2', 'city', 'state',
        'postalCode', 'country', 'timezone', 'companyName', 'jobTitle',
        'department', 'industry', 'sourceDetail', 'segment', 'language', 'notesInternal',
      ];

      const contactUpdate: Record<string, unknown> = {
        tags: mergedTags,
        leadScore: mergedLeadScore,
      };
      const resolvedChoices: Record<string, { from: 'primary' | 'duplicate' | 'override'; value: unknown }> = {};

      for (const field of fillableFields) {
        const primaryVal = primary[field];
        const duplicateVal = duplicate[field];
        if ((primaryVal === null || primaryVal === undefined || primaryVal === '') && duplicateVal) {
          contactUpdate[field] = duplicateVal;
          resolvedChoices[String(field)] = { from: 'duplicate', value: duplicateVal };
        } else if (primaryVal !== null && primaryVal !== undefined && primaryVal !== '') {
          resolvedChoices[String(field)] = { from: 'primary', value: primaryVal };
        }
      }

      const primaryCustom = (typeof primary.custom === 'object' && primary.custom) ? primary.custom as Record<string, unknown> : {};
      const duplicateCustom = (typeof duplicate.custom === 'object' && duplicate.custom) ? duplicate.custom as Record<string, unknown> : {};
      // Default behaviour: union with primary winning on key collisions.
      const mergedCustom: Record<string, unknown> = { ...duplicateCustom, ...primaryCustom };

      let emailOverridden = false;
      if (input.fieldOverrides) {
        const fillableSet = new Set<string>(fillableFields as readonly string[]);
        for (const [key, value] of Object.entries(input.fieldOverrides)) {
          if (value === undefined) continue;
          if (key === 'custom' && value && typeof value === 'object') {
            // Full replace of merged custom map (UI sends the resolved map).
            for (const k of Object.keys(mergedCustom)) delete mergedCustom[k];
            Object.assign(mergedCustom, value as Record<string, unknown>);
            resolvedChoices['custom'] = { from: 'override', value };
            continue;
          }
          if (key.startsWith('custom.')) {
            // Per-key override: e.g. "custom.preferredColor" → resolve a single key.
            const customKey = key.slice('custom.'.length);
            if (customKey) {
              mergedCustom[customKey] = value;
              resolvedChoices[`custom.${customKey}`] = { from: 'override', value };
            }
            continue;
          }
          if (fillableSet.has(key) || key === 'tags' || key === 'status') {
            if ((key === 'email' || key === 'phone' || key === 'whatsappNumber') && value !== null && typeof value !== 'string') {
              throw new BadRequestException(`Invalid ${key} override`);
            }
            contactUpdate[key] = value;
            resolvedChoices[key] = { from: 'override', value };
            if (key === 'email') emailOverridden = true;
          }
        }
      }
      contactUpdate.custom = mergedCustom;

      // Keep emailNormalized in sync whenever email is copied from duplicate or
      // overridden (FU-MERGE-CONTACTS-UNIQUE, D-221); tracked for 409 mapping.
      if ('email' in contactUpdate) {
        const rawEmail = typeof contactUpdate.email === 'string' ? contactUpdate.email.trim() : null;
        const trimmedEmail = rawEmail ? rawEmail : null;
        if (emailOverridden && trimmedEmail && !syntaxValidEmail(trimmedEmail)) {
          throw new BadRequestException('Invalid email address');
        }
        emailNormalized = normalizeEmail(trimmedEmail);
        contactUpdate.email = trimmedEmail;
        contactUpdate.emailNormalized = emailNormalized;
      } else if (primary.email && !primary.emailNormalized) {
        const trimmedPrimary = primary.email.trim();
        if (trimmedPrimary) {
          emailNormalized = normalizeEmail(trimmedPrimary);
          contactUpdate.emailNormalized = emailNormalized;
        }
      }

      // Deterministic repointing: capture explicit row IDs first, then update by IN list.
      // Storing IDs (not just counts) allows revertMerge to restore precisely the rows
      // that were moved, avoiding any time-based heuristics.
      const repointedRows: Record<string, { ids: string[]; count: number }> = {};
      const repointByIds = async <T extends { id: string }>(
        label: string,
        findFn: () => Promise<T[]>,
        updateFn: (ids: string[]) => Promise<{ count: number }>,
      ) => {
        const rows = await findFn();
        const ids = rows.map((r) => r.id);
        if (ids.length > 0) {
          const r = await updateFn(ids);
          repointedRows[label] = { ids, count: r.count ?? ids.length };
        } else {
          repointedRows[label] = { ids: [], count: 0 };
        }
      };

      // 1. Repoint relations that are not unique-per-contact. Errors propagate -> rollback.
      await repointByIds('events',
        () => tx.contactEvent.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactEvent.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('notes',
        () => tx.contactNote.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactNote.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('tasks',
        () => tx.contactTask.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactTask.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('enrollments',
        () => tx.crmSequenceEnrollment.findMany({ where: { contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.crmSequenceEnrollment.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('quotes',
        () => tx.quote.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.quote.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('invoices',
        () => tx.invoice.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.invoice.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('bookings',
        () => tx.booking.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.booking.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('media',
        () => tx.contactMedia.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactMedia.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('playbooks',
        () => tx.contactPlaybook.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactPlaybook.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('recurringInvoices',
        () => tx.recurringInvoice.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.recurringInvoice.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('externalMappings',
        () => tx.contactExternalMapping.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactExternalMapping.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('momentumRecommendations',
        () => tx.momentumRecommendation.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.momentumRecommendation.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('whatsappContacts',
        () => tx.whatsAppContact.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.whatsAppContact.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('importRecords',
        () => tx.contactImportContact.findMany({ where: { contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.contactImportContact.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));
      await repointByIds('journeyTouchpoints',
        () => tx.journeyTouchpoint.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId }, select: { id: true } }),
        (ids) => tx.journeyTouchpoint.updateMany({ where: { id: { in: ids } }, data: { contactId: input.primaryId } }));

      // Custom field values: unique on (contactId, definitionId). Repoint only when
      // primary doesn't already have a value for that definition.
      const dupCustomValues = await tx.contactCustomFieldValue.findMany({
        where: { contactId: input.duplicateId },
      });
      const primaryCustomValues = await tx.contactCustomFieldValue.findMany({
        where: { contactId: input.primaryId },
      });
      const primaryDefinitionIds = new Set(primaryCustomValues.map((v) => v.definitionId));
      const repointableCustomValues = dupCustomValues.filter((v) => !primaryDefinitionIds.has(v.definitionId));
      for (const v of repointableCustomValues) {
        await tx.contactCustomFieldValue.update({
          where: { id: v.id },
          data: { contactId: input.primaryId },
        });
      }
      await tx.contactCustomFieldValue.deleteMany({
        where: { contactId: input.duplicateId },
      });
      repointedRows['customFieldValues'] = {
        ids: repointableCustomValues.map((v) => v.id),
        count: repointableCustomValues.length,
      };

      // 2. Capture full snapshots of unique-per-contact rows owned by the duplicate so
      //    they can be re-created on revert. They are deleted (not repointed) here to
      //    respect the (businessId, contactId) unique constraint on the primary side.
      const momentumDup = await tx.contactMomentum.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId } });
      if (momentumDup.length) await tx.contactMomentum.deleteMany({ where: { businessId: input.businessId, contactId: input.duplicateId } });
      const momentumSnapDup = await tx.contactMomentumSnapshot.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId } });
      if (momentumSnapDup.length) await tx.contactMomentumSnapshot.deleteMany({ where: { businessId: input.businessId, contactId: input.duplicateId } });
      const customerJourneyDup = await tx.customerJourney.findMany({ where: { businessId: input.businessId, contactId: input.duplicateId } });
      if (customerJourneyDup.length) await tx.customerJourney.deleteMany({ where: { businessId: input.businessId, contactId: input.duplicateId } });

      repointedRows['contactMomentum_deleted'] = { ids: momentumDup.map((r) => r.id), count: momentumDup.length };
      repointedRows['contactMomentumSnapshot_deleted'] = { ids: momentumSnapDup.map((r) => r.id), count: momentumSnapDup.length };
      repointedRows['customerJourney_deleted'] = { ids: customerJourneyDup.map((r) => r.id), count: customerJourneyDup.length };

      // 3. List membership: unique on (listId, contactId). Capture decision per row so
      //    revert can recreate exactly the original rows.
      // Capture FULL row (not just id+listId) so revertMerge can recreate
      // dropped list memberships verbatim — contactListMember requires
      // contactId, addedAt, etc.
      const dupMembers = await tx.contactListMember.findMany({ where: { contactId: input.duplicateId } });
      const listMembersMoved: string[] = [];
      const listMembersDropped: string[] = [];
      for (const m of dupMembers) {
        const existing = await tx.contactListMember.findFirst({ where: { listId: m.listId, contactId: input.primaryId }, select: { id: true } });
        if (existing) {
          await tx.contactListMember.delete({ where: { id: m.id } });
          listMembersDropped.push(m.id);
        } else {
          await tx.contactListMember.update({ where: { id: m.id }, data: { contactId: input.primaryId } });
          listMembersMoved.push(m.id);
        }
      }
      repointedRows['listMembers'] = { ids: listMembersMoved, count: listMembersMoved.length };
      repointedRows['listMembers_dropped'] = { ids: listMembersDropped, count: listMembersDropped.length };

      // Snapshot deleted unique rows + dropped list memberships into the same JSON
      // payload so revert can restore them verbatim.
      const droppedMemberRows = dupMembers.filter((m) => listMembersDropped.includes(m.id));
      const repointedRowsForStorage: Record<string, unknown> = { ...repointedRows };
      repointedRowsForStorage._deletedSnapshots = {
        contactMomentum: momentumDup,
        contactMomentumSnapshot: momentumSnapDup,
        customerJourney: customerJourneyDup,
        contactListMembers: droppedMemberRows,
      };

      // Persist the merge operation first so we can stamp its id onto both
      // contact rows. Storing `lastMergeId` on both sides (and `mergedIntoId`
      // on the duplicate) makes the undo path deterministic without time
      // heuristics, satisfying the task's "merge_id on both rows" contract.
      const mergeOp = await tx.mergeOperation.create({
        data: {
          businessId: input.businessId,
          primaryId: input.primaryId,
          duplicateId: input.duplicateId,
          duplicateSnapshot: JSON.parse(JSON.stringify(duplicate)) as Prisma.InputJsonValue,
          fieldOverrides: (input.fieldOverrides ?? {}) as Prisma.InputJsonValue,
          resolvedFields: JSON.parse(JSON.stringify(resolvedChoices)) as Prisma.InputJsonValue,
          repointedCounts: repointedRowsForStorage as Prisma.InputJsonValue,
          actorId: input.actorId,
          actorType: input.actorType ?? 'SYSTEM',
          expiresAt,
        },
      });

      // FU-MERGE-CONTACTS-UNIQUE (D-221): soft-delete the duplicate BEFORE
      // updating the primary, inside the same transaction, so the live-row
      // partial unique indexes (contacts_business_id_email_normalized_live_key
      // and contacts_business_id_phone_normalized_live_key, D-16) release the
      // duplicate's email and phone before the primary takes them. Any failure
      // below (e.g. a third live contact holding the target email or phone)
      // rolls the entire transaction back atomically.
      await tx.contact.update({
        where: { id: input.duplicateId },
        data: { deletedAt: new Date(), lastMergeId: mergeOp.id, mergedIntoId: input.primaryId },
      });

      const primaryUpdate: Record<string, unknown> = { ...contactUpdate };
      const phonesTouched: PhoneFlagField[] = [];
      let phoneCountry: string | null = null;
      if ('phone' in primaryUpdate || 'whatsappNumber' in primaryUpdate) {
        phoneCountry = await this.host.businessPhoneCountry(tx, input.businessId);
      }
      if ('phone' in primaryUpdate) {
        const rawPhone = typeof primaryUpdate.phone === 'string' ? primaryUpdate.phone.trim() : null;
        const phone = contactPhoneForStorage(rawPhone, phoneCountry);
        const nextKey = phoneIdentityKey(phone.value);
        let writesPhone = true;
        if (phone.e164 && nextKey !== primary.phoneNormalized) {
          if (phoneKeyReadsAs(primary.phoneNormalized, phone.e164, phoneCountry)) {
            // Review COR-E164-3 parity with updateContact: if the override re-sends
            // primary's own number under a legacy spelling while a third live contact
            // holds that E.164 key, keep primary's phone as stored instead of 409.
            const others = await livePhoneHolderIds(tx, input.businessId, phone.e164, phoneCountry, { exceptId: input.primaryId });
            if (others.length > 0) writesPhone = false;
          } else {
            const holders = await this.host.phoneHoldersUnderAnotherKey(tx, input.businessId, phone.e164, phoneCountry, input.primaryId);
            if (holders.length > 0) throw new ContactPhoneHeldError(holders);
          }
        }
        if (writesPhone) {
          phoneNormalized = nextKey;
          primaryUpdate.phone = phone.value;
          primaryUpdate.phoneNormalized = nextKey;
          phonesTouched.push('phone');
        } else {
          delete primaryUpdate.phone;
        }
      } else if (primary.phone && !primary.phoneNormalized) {
        phoneNormalized = phoneIdentityKey(primary.phone);
        primaryUpdate.phoneNormalized = phoneNormalized;
      }
      if ('whatsappNumber' in primaryUpdate) {
        const rawWa = typeof primaryUpdate.whatsappNumber === 'string' ? primaryUpdate.whatsappNumber.trim() : null;
        primaryUpdate.whatsappNumber = contactPhoneForStorage(rawWa, phoneCountry).value;
        phonesTouched.push('whatsappNumber');
      }

      const mergedContact = await tx.contact.update({
        where: { id: input.primaryId },
        data: { ...(primaryUpdate as Prisma.ContactUpdateInput), lastMergeId: mergeOp.id },
      });
      if (phonesTouched.length > 0) {
        await this.host.syncPhoneFlag(tx, input.businessId, mergedContact, phoneCountry, phonesTouched);
      }

      // D-25 (TOF-CONTACT-AUDIT-AWAIT; review repair SEC-CAA-2): both entries
      // commit with the merge or nothing does, and they come before the
      // merge's ContactEvent, so a refused entry leaves no feed copy either.
      await this.host.auditContact({
        businessId: input.businessId,
        contactId: input.primaryId,
        action: 'merged',
        before: primary as unknown as Record<string, unknown>,
        after: mergedContact as unknown as Record<string, unknown>,
        ctx: audit,
        extraReason: `merged duplicate ${input.duplicateId} into primary`,
      }, tx);
      await this.host.auditContact({
        businessId: input.businessId,
        contactId: input.duplicateId,
        action: 'merged',
        before: duplicate as unknown as Record<string, unknown>,
        after: { mergedInto: input.primaryId },
        ctx: audit,
        extraReason: `duplicate merged into ${input.primaryId}`,
      }, tx);

      const repointedCountsForEvent = Object.fromEntries(
        Object.entries(repointedRows).map(([k, v]) => [k, v.count]),
      );
      await this.host.timeline.logEvent(
        input.businessId,
        input.primaryId,
        CONTACT_EVENT.CONTACT_MERGED,
        {
          mergeId: mergeOp.id,
          primaryId: input.primaryId,
          duplicateId: input.duplicateId,
          mergedFields: Object.keys(primaryUpdate),
          resolvedChoices,
          repointedCounts: repointedCountsForEvent,
          revertableUntil: expiresAt.toISOString(),
        },
        { actorType: input.actorType ?? 'SYSTEM', actorId: input.actorId, source: 'crm' },
        tx,
      );
      return { mergedContact, mergeId: mergeOp.id, repointedCounts: repointedCountsForEvent };
    }).catch((err: unknown) => this.host.rejectContactIdentityTaken(
      err,
      input.businessId,
      { emailNormalized, phoneNormalized },
      input.actorType === 'USER' ? input.actorId : null,
    ));
    const merged = result.mergedContact;
    if (merged) {
      const payload: ContactMergedPayload = {
        contact: merged,
        businessId: input.businessId,
        duplicateId: input.duplicateId,
      };
      this.host.events.emit('contact.merged', payload);
    }
    this.host.stats.invalidateCache(input.businessId);
    return { ...merged, mergeId: result.mergeId, revertableUntil: expiresAt.toISOString() };
  }

  async revertMerge(
    input: { businessId: string; mergeId: string; actorId?: string; actorType?: string },
    _audit?: AuditContext,
  ) {
    const audit = this.host.memberAuditContext(_audit, input.actorType === 'USER' ? input.actorId : undefined);
    const op = await this.host.prisma.client.mergeOperation.findFirst({
      where: { id: input.mergeId, businessId: input.businessId },
    });
    if (!op) throw new NotFoundException('Merge operation not found');
    if (op.revertedAt) throw new BadRequestException('Merge has already been reverted');
    if (op.expiresAt && new Date(op.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Undo window has expired');
    }

    const snapshot = (op.duplicateSnapshot ?? null) as Record<string, unknown> | null;
    if (!snapshot || typeof snapshot.id !== 'string') {
      throw new BadRequestException('Merge snapshot is missing');
    }

    const stored = (op.repointedCounts ?? {}) as Record<string, { ids?: string[]; count?: number } | unknown>;
    const deletedSnapshots = (stored._deletedSnapshots ?? {}) as {
      contactMomentum?: Array<Record<string, unknown>>;
      contactMomentumSnapshot?: Array<Record<string, unknown>>;
      customerJourney?: Array<Record<string, unknown>>;
      contactListMembers?: Array<Record<string, unknown>>;
    };
    const idsFor = (label: string): string[] => {
      const v = stored[label];
      if (v && typeof v === 'object' && Array.isArray((v as { ids?: unknown }).ids)) {
        return ((v as { ids: unknown[] }).ids).filter((x): x is string => typeof x === 'string');
      }
      return [];
    };

    // Best-effort revert: each child restoration step runs inside a savepoint so
    // any recoverable conflict is captured into a structured conflict report
    // instead of aborting the outer transaction. The duplicate restore and both
    // ContactAuditEntry rows commit or roll back atomically (D-25).
    type RevertConflict = { table: string; id?: string; ids?: string[]; reason: string };
    const reasonOf = (e: unknown): string =>
      e instanceof Error ? e.message : typeof e === 'string' ? e : 'unknown error';

    // 1. Prepare duplicate contact restoration (undelete + restore snapshot fields).
    const restoreData: Record<string, unknown> = {};
    const restorableFields = [
      'firstName','lastName','email','emailNormalized','phone','phoneNormalized',
      'displayName','secondaryEmail','secondaryPhone','whatsappNumber','status',
      'preferredChannel','addressLine1','addressLine2','city','state','postalCode',
      'country','timezone','companyName','jobTitle','department','industry',
      'source','sourceDetail','segment','language','marketingOptIn','doNotContact',
      'notesInternal','ageGroup','tags','leadScore','custom',
    ];
    for (const f of restorableFields) {
      if (snapshot[f] !== undefined) restoreData[f] = snapshot[f];
    }
    restoreData.deletedAt = null;
    restoreData.mergedIntoId = null;

    let restoreErr: unknown = null;
    const { revertedAt, conflictReport } = await this.host.prisma.client.$transaction(async (tx) => {
      const conflicts: RevertConflict[] = [];
      const restored: Record<string, number> = {};
      const skipped: Record<string, number> = {};

      try {
        await tx.contact.update({ where: { id: op.duplicateId }, data: restoreData as Prisma.ContactUpdateInput });
        restored.contact = 1;
      } catch (err: unknown) {
        restoreErr = err;
        throw err;
      }

      // D-25 (FU-CONTACT-AUDIT-RESIDUAL): both audit entries commit with the
      // revert or nothing does, before any child repoints or ContactEvent.
      await this.host.auditContact(
        {
          businessId: input.businessId,
          contactId: op.duplicateId,
          action: 'restored',
          entityType: 'contact',
          entityId: op.id,
          before: { mergedIntoId: op.primaryId, deletedAt: op.createdAt.toISOString() },
          after: { mergedIntoId: null, deletedAt: null },
          ctx: audit,
          extraReason: `reverted merge ${op.id} from primary ${op.primaryId}`,
        },
        tx,
      );
      await this.host.auditContact(
        {
          businessId: input.businessId,
          contactId: op.primaryId,
          action: 'restored',
          entityType: 'contact',
          entityId: op.id,
          before: { mergedDuplicateId: op.duplicateId },
          after: { mergedDuplicateId: null },
          ctx: audit,
          extraReason: `reverted merge ${op.id} restoring duplicate ${op.duplicateId}`,
        },
        tx,
      );

      let spSeq = 0;
      const runIsolated = async <T,>(fn: () => Promise<T>): Promise<T> => {
        const sp = `sp_revert_${++spSeq}`;
        await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
        try {
          const val = await fn();
          await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
          return val;
        } catch (err) {
          await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
          await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
          throw err;
        }
      };

      // 2. Move every previously-repointed row back to the duplicate, table by
      //    table. Each updateMany runs inside its own savepoint so a row-level
      //    conflict in one table does not abort the others.
      const movePairs: Array<[string, (ids: string[]) => Promise<{ count: number }>]> = [
        ['events', (ids) => tx.contactEvent.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['notes', (ids) => tx.contactNote.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['tasks', (ids) => tx.contactTask.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['enrollments', (ids) => tx.crmSequenceEnrollment.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['quotes', (ids) => tx.quote.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['invoices', (ids) => tx.invoice.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['bookings', (ids) => tx.booking.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['media', (ids) => tx.contactMedia.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['playbooks', (ids) => tx.contactPlaybook.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['recurringInvoices', (ids) => tx.recurringInvoice.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['externalMappings', (ids) => tx.contactExternalMapping.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['momentumRecommendations', (ids) => tx.momentumRecommendation.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['whatsappContacts', (ids) => tx.whatsAppContact.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['importRecords', (ids) => tx.contactImportContact.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['journeyTouchpoints', (ids) => tx.journeyTouchpoint.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
        ['listMembers', (ids) => tx.contactListMember.updateMany({ where: { id: { in: ids } }, data: { contactId: op.duplicateId } })],
      ];
      for (const [label, fn] of movePairs) {
        const ids = idsFor(label);
        if (ids.length === 0) continue;
        try {
          const r = await runIsolated(() => fn(ids));
          restored[label] = r.count;
          if (r.count < ids.length) {
            // Some rows were edited/deleted post-merge.
            skipped[label] = (skipped[label] ?? 0) + (ids.length - r.count);
            conflicts.push({ table: label, ids, reason: `${ids.length - r.count} row(s) missing or already moved` });
          }
        } catch (err: any) {
          skipped[label] = (skipped[label] ?? 0) + ids.length;
          conflicts.push({ table: label, ids, reason: reasonOf(err) });
        }
      }

      // 3. Restore unique-per-contact rows deleted during merge, one at a time
      //    so a single row conflict (e.g. someone re-created a CustomerJourney
      //    after the merge) doesn't block the rest of the undo.
      const recreate = async <T,>(
        table: string,
        rows: Array<Record<string, unknown>>,
        create: (row: Record<string, unknown>) => Promise<T>,
      ) => {
        for (const row of rows) {
          try {
            await runIsolated(() => create(row));
            restored[table] = (restored[table] ?? 0) + 1;
          } catch (err: any) {
            skipped[table] = (skipped[table] ?? 0) + 1;
            conflicts.push({ table, id: typeof row.id === 'string' ? row.id : undefined, reason: reasonOf(err) });
          }
        }
      };
      await recreate('contactMomentum', deletedSnapshots.contactMomentum ?? [],
        (row) => tx.contactMomentum.create({ data: row as Prisma.ContactMomentumUncheckedCreateInput }));
      await recreate('contactMomentumSnapshot', deletedSnapshots.contactMomentumSnapshot ?? [],
        (row) => tx.contactMomentumSnapshot.create({ data: row as Prisma.ContactMomentumSnapshotUncheckedCreateInput }));
      await recreate('customerJourney', deletedSnapshots.customerJourney ?? [],
        (row) => tx.customerJourney.create({ data: row as Prisma.CustomerJourneyUncheckedCreateInput }));
      await recreate('contactListMembers', deletedSnapshots.contactListMembers ?? [],
        (row) => tx.contactListMember.create({ data: row as Prisma.ContactListMemberUncheckedCreateInput }));

      const report = { restored, skipped, conflicts };
      const now = new Date();
      try {
        await runIsolated(() =>
          tx.mergeOperation.update({
            where: { id: op.id },
            data: {
              revertedAt: now,
              revertedActorId: input.actorId,
              // Persist the conflict report inside repointedCounts so it's
              // queryable later without changing the schema.
              repointedCounts: { ...(stored as Record<string, unknown>), _revertReport: report } as Prisma.InputJsonValue,
            },
          }),
        );
      } catch (err: any) {
        this.host.logger.warn(`Don't fail the user-visible revert because we couldn't persist the: ${err instanceof Error ? err.message : err}`);
      }

      const iso = now.toISOString();
      await this.host.timeline.logEvent(
        input.businessId,
        op.primaryId,
        CONTACT_EVENT.CONTACT_MERGE_REVERTED,
        {
          mergeId: op.id,
          primaryId: op.primaryId,
          duplicateId: op.duplicateId,
          revertedAt: iso,
          restored: report.restored,
          skipped: report.skipped,
          conflicts: report.conflicts,
        },
        { actorType: input.actorType ?? 'SYSTEM', actorId: input.actorId, source: 'crm' },
        tx,
      );
      return { revertedAt: iso, conflictReport: report };
    }).catch(async (err: unknown) => {
      if (restoreErr && err === restoreErr) {
        // Failing to restore the surviving "duplicate" row is the only true blocker:
        // the rest of the revert depends on this row existing as a contact.
        // Since D-16 the merged duplicate releases its email and phone during the
        // undo window, so another live contact may hold one of them by now; the
        // un-delete is then a P2002 on an identity unique and answers like every
        // other identity conflict: 409 contact_email_taken / contact_phone_taken
        // naming the live holder the actor may see. Nothing has been restored or
        // stamped yet, so the merge stays revertable once the conflict is
        // resolved. Any other failure is a 400 that carries no database text
        // (Prisma's message names server paths, source lines and columns); the
        // cause goes to the log.
        if (contactIdentityViolation(err)) {
          await this.host.rejectContactIdentityTaken(
            err,
            input.businessId,
            {
              emailNormalized: typeof restoreData.emailNormalized === 'string' ? restoreData.emailNormalized : null,
              phoneNormalized: typeof restoreData.phoneNormalized === 'string' ? restoreData.phoneNormalized : null,
            },
            input.actorType === 'USER' ? input.actorId : null,
          );
        }
        this.host.logger.warn(`revertMerge ${op.id}: restoring duplicate contact ${op.duplicateId} failed: ${reasonOf(err)}`);
        throw new BadRequestException('Failed to restore duplicate contact');
      }
      throw err;
    });

    this.host.events.emit('contact.merge_reverted', {
      businessId: input.businessId,
      mergeId: op.id,
      primaryId: op.primaryId,
      duplicateId: op.duplicateId,
      conflicts: conflictReport.conflicts,
    });
    this.host.stats.invalidateCache(input.businessId);
    return {
      mergeId: op.id,
      primaryId: op.primaryId,
      duplicateId: op.duplicateId,
      revertedAt,
      restored: conflictReport.restored,
      skipped: conflictReport.skipped,
      conflicts: conflictReport.conflicts,
    };
  }
}
