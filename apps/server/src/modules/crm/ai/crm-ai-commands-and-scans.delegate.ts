import { Logger } from '@nestjs/common';
import { OPEN_RECEIVABLE_STATUS_LIST } from '../../commerce/commerce-stats.service';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../../core/ports/ai-usage.port';
import { fenceUntrusted, withUntrustedContentRule } from '../../../core/ai/untrusted-content';
import { CrmSequenceService } from '../crm-sequence.service';
import { CrmListsService } from '../crm-lists.service';
import { CrmTimelineService } from '../crm-timeline.service';
import { CrmService } from '../crm.service';
import { isContactStatus } from '../crm.constants';
import { normalizeContactEventType } from '@keyflow/shared';
import { contactWhereWithId } from '../crm.helpers';
import { resolveTimelineViewer } from '../../timeline/timeline-visibility';
import { buildNlSearchPrompt } from '../prompts/nl-search.prompt';
import { buildCommandInterpreterPrompt } from '../prompts/command-interpreter.prompt';
import { BULK_STATUS_BATCH, type ContactScope } from '../crm-ai.service';

export interface CrmAiCommandsAndScansHost {
  readonly logger: Logger;
  readonly prisma: PrismaService;
  readonly aiUsage: AiUsagePort;
  readonly sequences: CrmSequenceService;
  readonly lists: CrmListsService;
  readonly timeline: CrmTimelineService;
  readonly crm: CrmService;
  readonly db: PrismaService['client'];
  findContactNotes(args: Prisma.ContactNoteFindManyArgs): ReturnType<PrismaService['client']['contactNote']['findMany']>;
  findContactEvents(args: Prisma.ContactEventFindManyArgs): ReturnType<PrismaService['client']['contactEvent']['findMany']>;
  createContactNote?(args: Prisma.ContactNoteCreateArgs): Promise<{ id: string }>;
  contactWhere(businessId: string, scope: ContactScope): Prisma.ContactWhereInput;
  sanitizeAiInput(input: string, maxLen?: number): string;
  parseJson(content: string): Record<string, unknown>;
  parseJsonResponse(content: string): Record<string, unknown>;
  viewerReadsRevenue(businessId: string, userId?: string): Promise<boolean>;
}

export class CrmAiCommandsAndScansDelegate {
  constructor(private readonly host: CrmAiCommandsAndScansHost) {}

  /**
   * W9-MONEY-RANKING (owner ruling D-100; review residual SEC-W8MS-2): for a
   * `viewerUserId` without revenue read (resolveTimelineViewer, the rule GET
   * contacts applies) a 'score' or 'revenue' search is ordered by the
   * money-free key GET contacts uses for that member when it ignores those
   * sorts (createdAt desc, whatever the sortOrder): both ordered by the stored
   * leadScore, which carries the invoice terms (+10 a paid, -5 an unpaid
   * invoice). Every row's leadScore is withheld (null), as GET contacts
   * serves it without includeStats (withoutStoredMoney). The owner, a member
   * with revenue read and a call that names no viewer are served as before.
   */
  async naturalLanguageSearch(businessId: string, query: string, scope?: ContactScope, viewerUserId?: string) {
    const readsRevenue = !viewerUserId
      || (await resolveTimelineViewer(this.host.prisma, businessId, viewerUserId)).readable.has('revenue');
    const sanitizedQuery = this.host.sanitizeAiInput(query, 500);
    const contactFields = await this.host.db.contact.findMany({
      where: this.host.contactWhere(businessId, scope),
      take: 5,
      select: {
        status: true, tags: true, source: true, city: true,
        country: true, industry: true, lifecycleStage: true, segment: true,
      },
    });

    const knownStatuses = [...new Set(contactFields.map(c => c.status).filter(Boolean))];
    const knownTags = [...new Set(contactFields.flatMap(c => c.tags ?? []))];
    const knownSources = [...new Set(contactFields.map(c => c.source).filter(Boolean))];
    const knownCities = [...new Set(contactFields.map(c => c.city).filter(Boolean))];
    const knownIndustries = [...new Set(contactFields.map(c => c.industry).filter(Boolean))];

    const fenceList = (items: (string | null)[]) => {
      const joined = items.filter((v): v is string => Boolean(v && v.trim())).join(', ');
      const fenced = fenceUntrusted('inbound_message', joined);
      return fenced ? [fenced] : [];
    };

    const systemPrompt = withUntrustedContentRule(
      buildNlSearchPrompt({
        knownStatuses,
        knownTags: fenceList(knownTags.slice(0, 20)),
        knownSources: fenceList(knownSources),
        knownCities: fenceList(knownCities),
        knownIndustries: fenceList(knownIndustries),
      }),
    );

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'nl_search',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: sanitizedQuery },
        ],
        maxTokens: 400,
        temperature: 0.2,
        outputCategory: 'general',
        responseMode: 'structured_json',
      });
      const parsed = this.host.parseJson(result.content);

      const filters: Record<string, any> = parsed.filters ?? {};
      const cleanFilters: Record<string, unknown> = {};
      if (filters.status) cleanFilters.status = filters.status;
      if (filters.search) cleanFilters.search = filters.search;
      if (Array.isArray(filters.tags) && filters.tags.length > 0) cleanFilters.tags = filters.tags;
      if (filters.hasUnpaidInvoices === true) cleanFilters.hasUnpaidInvoices = true;
      if (filters.staleDays && Number(filters.staleDays) > 0) cleanFilters.staleDays = Number(filters.staleDays);
      if (filters.newThisWeek === true) cleanFilters.newThisWeek = true;
      if (filters.city) cleanFilters.city = filters.city;
      if (filters.industry) cleanFilters.industry = filters.industry;
      if (filters.source) cleanFilters.source = filters.source;
      if (filters.sortBy) cleanFilters.sortBy = filters.sortBy;
      if (filters.sortOrder) cleanFilters.sortOrder = filters.sortOrder;

      const contacts = await this.host.db.contact.findMany({
        where: {
          businessId,
          deletedAt: null,
          ...(scope ? { AND: [scope] } : {}),
          ...(cleanFilters.status ? { status: cleanFilters.status as string } : {}),
          ...(cleanFilters.search ? {
            OR: [
              { firstName: { contains: cleanFilters.search as string, mode: 'insensitive' as const } },
              { lastName: { contains: cleanFilters.search as string, mode: 'insensitive' as const } },
              { email: { contains: cleanFilters.search as string, mode: 'insensitive' as const } },
              { companyName: { contains: cleanFilters.search as string, mode: 'insensitive' as const } },
            ],
          } : {}),
          ...(cleanFilters.tags ? { tags: { hasSome: cleanFilters.tags as string[] } } : {}),
          ...(cleanFilters.city ? { city: { contains: cleanFilters.city as string, mode: 'insensitive' as const } } : {}),
          ...(cleanFilters.industry ? { industry: { contains: cleanFilters.industry as string, mode: 'insensitive' as const } } : {}),
          ...(cleanFilters.source ? { source: { contains: cleanFilters.source as string, mode: 'insensitive' as const } } : {}),
          ...(cleanFilters.staleDays ? {
            lastInteractionAt: { lt: new Date(Date.now() - Number(cleanFilters.staleDays) * 86400000) },
          } : {}),
          ...(cleanFilters.newThisWeek ? {
            createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
          } : {}),
        },
        take: 50,
        // D-100 (W9-MONEY-RANKING): no stored-score order for a member without revenue read.
        orderBy: !readsRevenue && (cleanFilters.sortBy === 'score' || cleanFilters.sortBy === 'revenue') ? { createdAt: 'desc' }
          : cleanFilters.sortBy === 'score' ? { leadScore: (cleanFilters.sortOrder as 'asc' | 'desc') ?? 'desc' }
          : cleanFilters.sortBy === 'revenue' ? { leadScore: (cleanFilters.sortOrder as 'asc' | 'desc') ?? 'desc' }
          : cleanFilters.sortBy === 'newest' ? { createdAt: 'desc' }
          : cleanFilters.sortBy === 'oldest' ? { createdAt: 'asc' }
          : cleanFilters.sortBy === 'lastInteraction' ? { lastInteractionAt: (cleanFilters.sortOrder as 'asc' | 'desc') ?? 'desc' }
          : { firstName: (cleanFilters.sortOrder as 'asc' | 'desc') ?? 'asc' },
        select: {
          id: true, firstName: true, lastName: true, email: true, phone: true,
          status: true, companyName: true, leadScore: true, tags: true,
          lastInteractionAt: true, createdAt: true,
        },
      });

      return {
        // D-100 (W9-MONEY-RANKING): the stored lead score is withheld from a member without revenue read.
        contacts: readsRevenue ? contacts : contacts.map((contact) => ({ ...contact, leadScore: null })),
        filters: cleanFilters,
        interpretation: parsed.interpretation ?? '',
        confidence: Number(parsed.confidence) || 0.5,
        totalResults: contacts.length,
        creditsUsed: result.usage?.creditsUsed ?? 1,
      };
    } catch (error: unknown) {
      this.host.logger.error('NL search failed', error);
      throw error;
    }
  }

  /**
   * W9-CRM-RESIDUALS (D-37): each sequence's enrollments and each contact
   * list's members among the contacts `scope` lets the member open (the tenant
   * predicate, deletedAt null and the visibility scope), for ai-command's
   * prompt, which otherwise names counts that include contacts the member
   * cannot open.
   */
  async visibleEnrollmentAndMemberCounts(
    businessId: string,
    scope: Prisma.ContactWhereInput,
    sequenceIds: string[],
    listIds: string[],
  ): Promise<{ enrolled: Map<string, number>; members: Map<string, number> }> {
    const contact = this.host.contactWhere(businessId, scope);
    const [enrolled, members] = await Promise.all([
      this.host.db.crmSequenceEnrollment.groupBy({ by: ['sequenceId'], where: { sequenceId: { in: sequenceIds }, contact }, _count: { _all: true } }),
      this.host.db.contactListMember.groupBy({ by: ['listId'], where: { listId: { in: listIds }, contact }, _count: { _all: true } }),
    ]);
    return {
      enrolled: new Map(enrolled.map((r) => [r.sequenceId, r._count._all])),
      members: new Map(members.map((r) => [r.listId, r._count._all])),
    };
  }

  async interpretCommand(businessId: string, command: string, scope?: ContactScope) {
    const sanitizedCommand = this.host.sanitizeAiInput(command, 500);
    const [contacts, sequencesList, contactLists] = await Promise.all([
      this.host.db.contact.findMany({
        where: this.host.contactWhere(businessId, scope),
        take: 200,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, firstName: true, lastName: true, email: true, phone: true,
          status: true, companyName: true, tags: true,
        },
      }),
      this.host.sequences.listSequences(businessId).catch(() => []),
      this.host.lists.listContactLists(businessId).catch(() => []),
    ]);

    const contactSummary = contacts.slice(0, 50).map(c => {
      const name = [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || 'Unnamed';
      return `${name} (${c.id}) [${c.status}]${c.companyName ? ` @ ${c.companyName}` : ''}`;
    }).join('\n');
    const fencedContactSummary = fenceUntrusted('inbound_message', contactSummary) || 'No contacts';

    // W9-CRM-RESIDUALS (D-37): for a member whose view is scoped, the counts are
    // over the contacts the member may open; the OWNER's are listSequences' and
    // listContactLists' own.
    const visible = scope
      ? await this.visibleEnrollmentAndMemberCounts(businessId, scope, sequencesList.map((s: { id: string }) => s.id), contactLists.map((l) => l.id))
      : null;

    const sequenceSummary = sequencesList.length > 0
      ? sequencesList.map((s: any) => `${s.name} (${s.id}) [${s.status}] - ${visible ? visible.enrolled.get(s.id) ?? 0 : s.enrollmentCount} enrolled`).join('\n')
      : undefined;

    const listSummary = contactLists.length > 0
      ? contactLists.map((l: any) => `${l.name} (${l.id}) [${l.type ?? 'MANUAL'}] - ${visible ? visible.members.get(l.id) ?? 0 : l.memberCount ?? 0} members`).join('\n')
      : undefined;

    const systemPrompt = withUntrustedContentRule(
      buildCommandInterpreterPrompt(fencedContactSummary, sequenceSummary, listSummary),
    );

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'crm_command',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: sanitizedCommand },
      ],
      maxTokens: 500,
      temperature: 0.1,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    const parsed = this.host.parseJson(result.content);
    return {
      isAction: parsed.isAction === true,
      action: (parsed.action as string) || '',
      contactId: (parsed.contactId as string) || null,
      contactName: (parsed.contactName as string) || null,
      params: (parsed.params as Record<string, unknown>) || {},
      confirmation: (parsed.confirmation as string) || '',
      confidence: Number(parsed.confidence) || 0.5,
      creditsUsed: result.usage?.creditsUsed ?? 1,
    };
  }

  /**
   * `editableScope` narrows bulk_status_change to the contacts the caller may
   * open and edit (V1-89 (d)); null or absent for the OWNER and SUPER_ADMIN.
   * bulk_status_change writes as `userId` through CrmService.bulkUpdateContacts
   * (V1-89 review SEC-V89-2). The single-contact actions are gated on their
   * contactId by the controller (record visibility, and PATCH contacts/:contactId's
   * edit scope for change_status and toggle_favorite; review SEC-V89-1).
   */
  async executeAiCommand(
    businessId: string,
    userId: string,
    command: { action: string; contactId?: string | null; params?: Record<string, unknown> },
    editableScope?: ContactScope,
  ) {
    const { action, contactId, params } = command;
    this.host.logger.log(`[CRM AI] executeAiCommand action=${action} businessId=${businessId}`);

    try {
      switch (action) {
        case 'enroll_sequence': {
          const seqName = (params?.sequenceName as string) ?? '';
          const allSeqs = await this.host.sequences.listSequences(businessId);
          const matched = allSeqs.find((s: any) => s.name.toLowerCase().includes(seqName.toLowerCase()));
          if (!matched) return { success: false, message: `Sequence "${seqName}" not found`, data: null };
          if (!contactId) return { success: false, message: 'No contact specified for enrollment', data: null };
          await this.host.sequences.enrollContacts(businessId, matched.id, [contactId]);
          return { success: true, message: `Enrolled contact in "${matched.name}"`, data: { sequenceId: matched.id, sequenceName: matched.name } };
        }

        case 'unenroll_sequence': {
          const seqName = (params?.sequenceName as string) ?? '';
          const allSeqs = await this.host.sequences.listSequences(businessId);
          const matched = allSeqs.find((s: any) => s.name.toLowerCase().includes(seqName.toLowerCase()));
          if (!matched) return { success: false, message: `Sequence "${seqName}" not found`, data: null };
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          const enrollment = await this.host.db.crmSequenceEnrollment.findFirst({
            where: { sequenceId: matched.id, contactId, status: 'active' },
          });
          if (!enrollment) return { success: false, message: 'Contact is not enrolled in this sequence', data: null };
          await this.host.db.crmSequenceEnrollment.update({ where: { id: enrollment.id }, data: { status: 'unenrolled' } });
          return { success: true, message: `Unenrolled contact from "${matched.name}"`, data: { sequenceId: matched.id } };
        }

        case 'create_list': {
          const name = (params?.name as string) ?? 'Untitled List';
          const type = (params?.type as string) ?? 'MANUAL';
          const description = (params?.description as string) ?? '';
          const list = await this.host.lists.createContactList({ businessId, name, type, description });
          return { success: true, message: `Created list "${name}"`, data: { listId: list.id, listName: name } };
        }

        case 'add_to_list': {
          const listName = (params?.listName as string) ?? '';
          const allLists = await this.host.lists.listContactLists(businessId);
          const matched = allLists.find((l: any) => l.name.toLowerCase().includes(listName.toLowerCase()));
          if (!matched) return { success: false, message: `List "${listName}" not found`, data: null };
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          await this.host.lists.addContactsToList({ businessId, listId: matched.id, contactIds: [contactId] });
          return { success: true, message: `Added contact to "${matched.name}"`, data: { listId: matched.id, listName: matched.name } };
        }

        case 'remove_from_list': {
          const listName = (params?.listName as string) ?? '';
          const allLists = await this.host.lists.listContactLists(businessId);
          const matched = allLists.find((l: any) => l.name.toLowerCase().includes(listName.toLowerCase()));
          if (!matched) return { success: false, message: `List "${listName}" not found`, data: null };
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          await this.host.lists.removeContactFromList({ businessId, listId: matched.id, contactId });
          return { success: true, message: `Removed contact from "${matched.name}"`, data: { listId: matched.id } };
        }

        case 'bulk_status_change': {
          const fromStatus = params?.fromStatus;
          const toStatus = params?.toStatus;
          const filterTag = params?.filter;
          if (!fromStatus || !toStatus) return { success: false, message: 'fromStatus and toStatus are required', data: null };
          // V1-89 review SEC-V89-3: the body's params reach Prisma only as
          // plain values. toStatus is written, so it must be a status of the
          // vocabulary PATCH contacts/bulk admits; fromStatus and the filter
          // are equality terms (one status, one tag), never an operator object.
          if (!isContactStatus(toStatus)) {
            return { success: false, message: 'toStatus must be one of LEAD, PROSPECT, CLIENT, LOST', data: null };
          }
          if (typeof fromStatus !== 'string') return { success: false, message: 'fromStatus must be one status', data: null };
          if (filterTag !== undefined && filterTag !== null && typeof filterTag !== 'string') {
            return { success: false, message: 'filter must be one tag', data: null };
          }
          const where: Prisma.ContactWhereInput = { ...this.host.contactWhere(businessId, editableScope), status: fromStatus };
          if (filterTag) where.tags = { has: filterTag };
          const matched = await this.host.db.contact.findMany({ where, select: { id: true }, orderBy: { id: 'asc' } });
          // V1-89 review SEC-V89-2: written by CrmService.bulkUpdateContacts,
          // the writer PATCH contacts/bulk uses, in that route's batches of
          // 100: each changed contact gets a 'bulk_updated' audit entry and a
          // bulk.updated event naming the member, and the CRM caches are
          // invalidated. It applies the member's edit scope again at the write.
          let count = 0;
          for (let i = 0; i < matched.length; i += BULK_STATUS_BATCH) {
            const contactIds = matched.slice(i, i + BULK_STATUS_BATCH).map((c: { id: string }) => c.id);
            const result = await this.host.crm.bulkUpdateContacts({ businessId, contactIds, status: toStatus, actorUserId: userId });
            count += result.updated;
          }
          return { success: true, message: `Changed ${count} contacts from ${fromStatus} to ${toStatus}`, data: { count } };
        }

        case 'add_note': {
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          const body = (params?.body as string) ?? '';
          if (!body) return { success: false, message: 'Note body is required', data: null };
          const note = await this.host.createContactNote!({
            data: { contactId, businessId, body, source: 'ai_command', authorId: userId },
          });
          return { success: true, message: 'Note added successfully', data: { noteId: note.id } };
        }

        case 'add_task': {
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          const title = (params?.title as string) ?? '';
          if (!title) return { success: false, message: 'Task title is required', data: null };
          const priority = (params?.priority as string) ?? 'NORMAL';
          const dueDate = params?.dueDate ? new Date(params.dueDate as string) : null;
          const task = await this.host.db.contactTask.create({
            data: { contactId, businessId, title, priority, dueDate, status: 'OPEN', assigneeId: userId },
          });
          return { success: true, message: `Task "${title}" created`, data: { taskId: task.id } };
        }

        case 'change_status': {
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          const status = (params?.status as string) ?? '';
          if (!['LEAD', 'PROSPECT', 'CLIENT', 'LOST'].includes(status)) {
            return { success: false, message: `Invalid status: ${status}`, data: null };
          }
          await this.host.db.contact.updateMany({ where: { id: contactId, businessId }, data: { status } });
          return { success: true, message: `Status changed to ${status}`, data: { status } };
        }

        case 'toggle_favorite': {
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          const contact = await this.host.db.contact.findFirst({ where: contactWhereWithId(businessId, contactId), select: { tags: true } });
          if (!contact) return { success: false, message: 'Contact not found', data: null };
          const tags = contact.tags ?? [];
          const isFavorite = tags.includes('favorite');
          const newTags = isFavorite ? tags.filter((t: string) => t !== 'favorite') : [...tags, 'favorite'];
          await this.host.db.contact.updateMany({ where: { id: contactId, businessId }, data: { tags: newTags } });
          return { success: true, message: !isFavorite ? 'Contact starred' : 'Contact unstarred', data: { isFavorite: !isFavorite } };
        }

        case 'log_communication': {
          if (!contactId) return { success: false, message: 'No contact specified', data: null };
          const channel = (params?.channel as string) ?? 'call';
          const notes = (params?.notes as string) ?? '';
          const outcome = (params?.outcome as string) ?? 'completed';
          const commType = normalizeContactEventType(`communication.${channel}`).canonical
            ?? normalizeContactEventType('communication.call').canonical!;
          await this.host.timeline.logEvent(
            businessId,
            contactId,
            commType,
            { channel, outcome, notes },
            { source: 'crm-ai', actorType: 'AI' },
          );
          await this.host.db.contact.updateMany({ where: { id: contactId, businessId }, data: { lastInteractionAt: new Date() } });
          return { success: true, message: `${channel} logged`, data: { channel, outcome } };
        }

        default:
          return { success: false, message: `Action "${action}" must be handled on the frontend`, data: null };
      }
    } catch (error: unknown) {
      this.host.logger.error(`[CRM AI] executeAiCommand failed: ${(error instanceof Error ? error.message : String(error))}`, error instanceof Error ? error.stack : undefined);
      return { success: false, message: (error instanceof Error ? error.message : String(error)) ?? 'Command execution failed', data: null };
    }
  }

  async dataQualityScan(businessId: string, scope?: ContactScope) {
    const contacts = await this.host.db.contact.findMany({
      where: this.host.contactWhere(businessId, scope),
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        companyName: true, tags: true, status: true, source: true,
        city: true, country: true, industry: true, jobTitle: true,
      },
    });

    const issues: Array<{ contactId: string; contactName: string; missingFields: string[]; completeness: number }> = [];
    const keyFields = ['email', 'phone', 'companyName', 'tags', 'city', 'industry'];

    for (const c of contacts) {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unnamed';
      const missing: string[] = [];
      if (!c.firstName) missing.push('firstName');
      if (!c.lastName) missing.push('lastName');
      if (!c.email) missing.push('email');
      if (!c.phone) missing.push('phone');
      if (!c.companyName) missing.push('company');
      if (!c.tags || (c.tags as string[]).length === 0) missing.push('tags');
      if (!c.city) missing.push('city');
      if (!c.industry) missing.push('industry');
      if (!c.jobTitle) missing.push('jobTitle');

      const totalFields = 9;
      const completeness = Math.round(((totalFields - missing.length) / totalFields) * 100);

      if (missing.length > 0) {
        issues.push({ contactId: c.id, contactName: name, missingFields: missing, completeness });
      }
    }

    issues.sort((a, b) => a.completeness - b.completeness);

    const avgCompleteness = contacts.length > 0
      ? Math.round(issues.reduce((sum, i) => sum + i.completeness, 0) / Math.max(issues.length, 1))
      : 100;

    return {
      totalContacts: contacts.length,
      contactsWithIssues: issues.length,
      averageCompleteness: avgCompleteness,
      topIssues: issues.slice(0, 25),
      fieldBreakdown: keyFields.map(field => ({
        field,
        missing: issues.filter(i => i.missingFields.includes(field === 'company' ? 'company' : field)).length,
        percentage: contacts.length > 0
          ? Math.round((issues.filter(i => i.missingFields.includes(field === 'company' ? 'company' : field)).length / contacts.length) * 100)
          : 0,
      })),
    };
  }

  async findDuplicatesAi(businessId: string, scope?: ContactScope) {
    const contacts = await this.host.db.contact.findMany({
      where: this.host.contactWhere(businessId, scope),
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        companyName: true, status: true,
      },
    });

    const clusters: Array<{ contacts: Array<{ id: string; name: string; email: string | null; phone: string | null }>; reason: string; confidence: number }> = [];

    const emailMap = new Map<string, typeof contacts>();
    const phoneMap = new Map<string, typeof contacts>();
    const nameMap = new Map<string, typeof contacts>();

    for (const c of contacts) {
      if (c.email) {
        const key = c.email.toLowerCase().trim();
        if (!emailMap.has(key)) emailMap.set(key, []);
        emailMap.get(key)!.push(c);
      }
      if (c.phone) {
        const normalized = c.phone.replace(/\D/g, '').slice(-10);
        if (normalized.length >= 7) {
          if (!phoneMap.has(normalized)) phoneMap.set(normalized, []);
          phoneMap.get(normalized)!.push(c);
        }
      }
      const fullName = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim().toLowerCase();
      if (fullName && fullName !== 'unnamed' && fullName.length > 2) {
        if (!nameMap.has(fullName)) nameMap.set(fullName, []);
        nameMap.get(fullName)!.push(c);
      }
    }

    const seenPairs = new Set<string>();
    const addCluster = (group: typeof contacts, reason: string, confidence: number) => {
      const ids = group.map(c => c.id).sort().join('-');
      if (seenPairs.has(ids)) return;
      seenPairs.add(ids);
      clusters.push({
        contacts: group.map(c => ({
          id: c.id,
          name: `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unnamed',
          email: c.email,
          phone: c.phone,
        })),
        reason,
        confidence,
      });
    };

    for (const [email, group] of emailMap) {
      if (group.length > 1) addCluster(group, `Same email: ${email}`, 0.95);
    }
    for (const [phone, group] of phoneMap) {
      if (group.length > 1) addCluster(group, `Same phone: ${phone}`, 0.85);
    }
    for (const [name, group] of nameMap) {
      if (group.length > 1) addCluster(group, `Same name: ${name}`, 0.7);
    }

    clusters.sort((a, b) => b.confidence - a.confidence);

    return {
      totalContacts: contacts.length,
      duplicateClusters: clusters.slice(0, 20),
      estimatedDuplicates: clusters.reduce((s, c) => s + c.contacts.length - 1, 0),
    };
  }

  /**
   * The stale contacts (no interaction for 30 days) the caller may open, the
   * most urgent first. W10-MONEY-SIGNALS-REST (owner ruling D-100; review
   * residual SEC-W9MR-4): for a `viewerUserId` without revenue read every
   * suggestion's leadScore is withheld (null), as GET contacts serves it
   * without includeStats: the stored score carries the invoice terms (+10 a
   * paid, -5 an unpaid invoice). The order is the owner's and money-free
   * (staleness, then the status urgency; the lead score places none).
   */
  async bulkReengagementSuggestions(businessId: string, scope?: ContactScope, viewerUserId?: string) {
    const readsRevenue = await this.host.viewerReadsRevenue(businessId, viewerUserId);
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - 30 * 86400000);

    const staleContacts = await this.host.db.contact.findMany({
      where: {
        ...this.host.contactWhere(businessId, scope),
        status: { in: ['CLIENT', 'PROSPECT', 'LEAD'] },
        OR: [
          { lastInteractionAt: { lt: staleThreshold } },
          { lastInteractionAt: null },
        ],
      },
      take: 50,
      orderBy: { lastInteractionAt: 'asc' },
      select: {
        id: true, firstName: true, lastName: true, email: true,
        status: true, lastInteractionAt: true, tags: true,
        leadScore: true, companyName: true,
      },
    });

    const sequences = await this.host.sequences.listSequences(businessId).catch(() => []);

    const suggestions = staleContacts.map(c => {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unnamed';
      const daysSince = c.lastInteractionAt
        ? Math.floor((now.getTime() - new Date(c.lastInteractionAt).getTime()) / 86400000)
        : null;

      let recommendedAction: string;
      let urgency: 'high' | 'medium' | 'low';
      let suggestedSequence: string | null;

      if (c.status === 'CLIENT') {
        recommendedAction = 'Check-in call or satisfaction survey';
        urgency = daysSince && daysSince > 60 ? 'high' : 'medium';
        suggestedSequence = sequences.find((s: any) => s.name.toLowerCase().includes('follow') || s.name.toLowerCase().includes('check'))?.name ?? null;
      } else if (c.status === 'PROSPECT') {
        recommendedAction = 'Follow up on proposal or schedule meeting';
        urgency = 'high';
        suggestedSequence = sequences.find((s: any) => s.name.toLowerCase().includes('engage') || s.name.toLowerCase().includes('nurture'))?.name ?? null;
      } else {
        recommendedAction = 'Send value content or introductory offer';
        urgency = 'medium';
        suggestedSequence = sequences.find((s: any) => s.name.toLowerCase().includes('onboard') || s.name.toLowerCase().includes('welcome'))?.name ?? null;
      }

      return {
        contactId: c.id,
        contactName: name,
        email: c.email,
        status: c.status,
        daysSinceLastInteraction: daysSince,
        // D-100 (W10-MONEY-SIGNALS-REST): the stored lead score is withheld from a member without revenue read.
        leadScore: readsRevenue ? c.leadScore : null,
        recommendedAction,
        urgency,
        suggestedSequence,
      };
    });

    suggestions.sort((a, b) => {
      const order = { high: 0, medium: 1, low: 2 };
      return order[a.urgency] - order[b.urgency];
    });

    return {
      totalStale: staleContacts.length,
      suggestions,
      availableSequences: sequences.map((s: any) => ({ id: s.id, name: s.name })),
    };
  }

  /**
   * The revenue opportunities among the CLIENT and PROSPECT contacts the
   * caller may open. W10-MONEY-SIGNALS-REST (owner rulings D-100, D-63 and
   * D-90; review residual SEC-W9MR-3): a `viewerUserId` without revenue read
   * is served the scan's shape with no money signal, as GET .../predictive-revenue
   * serves it (SEC-W7CMV-1): no opportunity, since each one is picked by a
   * money signal ('Hot prospect' by the stored lead score, which carries the
   * invoice terms, 'Repeat business' by the last invoice's age, 'Upsell' by
   * the paid total) and carries the paid total and an estimate from it;
   * totalEstimatedRevenue 0; contactsAnalyzed (a contact count) as for the
   * owner. No invoice is read for that member.
   */
  async revenueOpportunityScan(businessId: string, scope?: ContactScope, viewerUserId?: string) {
    const readsRevenue = await this.host.viewerReadsRevenue(businessId, viewerUserId);
    const contacts = await this.host.db.contact.findMany({
      where: { ...this.host.contactWhere(businessId, scope), status: { in: ['CLIENT', 'PROSPECT'] } },
      take: 100,
      select: {
        id: true, firstName: true, lastName: true, status: true,
        companyName: true, leadScore: true, tags: true,
        lastInteractionAt: true,
      },
    });
    if (!readsRevenue) {
      return { opportunities: [], totalEstimatedRevenue: 0, contactsAnalyzed: contacts.length };
    }

    const contactIds = contacts.map(c => c.id);
    const invoices = await this.host.db.invoice.findMany({
      where: { businessId, contactId: { in: contactIds } },
      select: { contactId: true, total: true, status: true, createdAt: true },
    });

    const now = new Date();
    const opportunities = contacts.map(c => {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unnamed';
      const cInvoices = invoices.filter(i => i.contactId === c.id);
      const totalRevenue = cInvoices.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.total ?? 0), 0);
      const lastInvoice = cInvoices.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
      const daysSinceLastInvoice = lastInvoice
        ? Math.floor((now.getTime() - new Date(lastInvoice.createdAt).getTime()) / 86400000)
        : null;

      let opportunityType: string;
      let estimatedValue: number;

      if (c.status === 'PROSPECT' && (c.leadScore ?? 0) >= 60) {
        opportunityType = 'Hot prospect — close the deal';
        estimatedValue = totalRevenue > 0 ? totalRevenue * 0.5 : 500;
      } else if (c.status === 'CLIENT' && daysSinceLastInvoice && daysSinceLastInvoice > 60) {
        opportunityType = 'Repeat business — re-engage for new project';
        estimatedValue = totalRevenue > 0 ? totalRevenue * 0.3 : 300;
      } else if (c.status === 'CLIENT' && totalRevenue > 1000) {
        opportunityType = 'Upsell — offer premium service';
        estimatedValue = totalRevenue * 0.2;
      } else {
        return null;
      }

      return {
        contactId: c.id,
        contactName: name,
        company: c.companyName,
        status: c.status,
        totalRevenue,
        opportunityType,
        estimatedValue: Math.round(estimatedValue),
        leadScore: c.leadScore,
      };
    }).filter(Boolean);

    const totalEstimated = opportunities.reduce((s, o) => s + (o?.estimatedValue ?? 0), 0);

    return {
      opportunities: opportunities.slice(0, 20),
      totalEstimatedRevenue: totalEstimated,
      contactsAnalyzed: contacts.length,
    };
  }

  async generateFollowUpDraft(businessId: string, contactId: string) {
    const contact = await this.host.db.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: {
        id: true, firstName: true, lastName: true, email: true,
        status: true, companyName: true, tags: true, leadScore: true,
        lastInteractionAt: true, preferredChannel: true,
      },
    });
    if (!contact) throw new Error('Contact not found');

    const [notes, events, invoices] = await Promise.all([
      this.host.findContactNotes({
        where: { contactId, businessId },
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { body: true, createdAt: true },
      }),
      this.host.findContactEvents({
        where: { contactId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: { type: true, createdAt: true, data: true },
      }),
      this.host.db.invoice.findMany({
        where: { contactId, businessId, deletedAt: null, status: { in: OPEN_RECEIVABLE_STATUS_LIST } },
        take: 5,
        select: { total: true, status: true },
      }),
    ]);

    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || 'there';

    const fencedContact = fenceUntrusted(
      'inbound_message',
      [
        `Contact: ${name}`,
        `Status: ${contact.status} | Company: ${contact.companyName ?? 'N/A'} | Score: ${contact.leadScore ?? 'N/A'}`,
        `Channel: ${contact.preferredChannel ?? 'email'}`,
      ].join('\n'),
    );

    const contextBlock = `${fencedContact}
Recent Notes: ${fenceUntrusted('inbound_message', notes.map(n => n.body.substring(0, 100)).join('; ')) || 'None'}
Recent Events: ${events.map(e => e.type).join(', ') || 'None'}
Outstanding Invoices: ${invoices.length > 0 ? invoices.map(i => `TTD ${Number(i.total).toFixed(0)} (${i.status === 'PENDING' ? 'PENDING — not yet sent; do not send a payment reminder' : i.status})`).join(', ') : 'None'}`;

    const systemPrompt = withUntrustedContentRule(`You are a Caribbean business communication specialist writing follow-up messages for a Trinidad & Tobago service business.
Write in a warm, professional Caribbean style. Use TTD for currency. Be concise and actionable.

${contextBlock}

Generate 2 follow-up message options: one formal and one friendly.

Respond in valid JSON:
{
  "messages": [
    {
      "tone": "formal",
      "subject": "Email subject line",
      "body": "Full message body",
      "channel": "email|whatsapp"
    },
    {
      "tone": "friendly",
      "subject": "Email subject line",
      "body": "Full message body",
      "channel": "email|whatsapp"
    }
  ],
  "context": "Brief explanation of why this follow-up is needed",
  "bestTime": "Suggested best time to send"
}`);

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'follow_up_draft',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Generate follow-up messages for contact ${contactId}.` },
        ],
        maxTokens: 800,
        temperature: 0.5,
        outputCategory: 'messages',
      });
      const parsed = this.host.parseJson(result.content);
      return {
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        context: parsed.context ?? '',
        bestTime: parsed.bestTime ?? '',
        contactName: name,
        creditsUsed: result.usage?.creditsUsed ?? 2,
      };
    } catch (error: unknown) {
      this.host.logger.error('Follow-up draft generation failed', error);
      throw error;
    }
  }
}
