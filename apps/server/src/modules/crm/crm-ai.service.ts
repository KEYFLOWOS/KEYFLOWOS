import { Injectable, Inject, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';
import { fenceUntrusted, withUntrustedContentRule } from '../../core/ai/untrusted-content';
import { CrmSequenceService } from './crm-sequence.service';
import { CrmListsService } from './crm-lists.service';
import { CrmTimelineService } from './crm-timeline.service';
import { CrmService } from './crm.service';
import { contactWhereBase, contactWhereWithId } from './crm.helpers';
import { resolveTimelineViewer } from '../timeline/timeline-visibility';
import { OPEN_RECEIVABLE_STATUSES, OPEN_RECEIVABLE_STATUS_LIST } from '../commerce/commerce-stats.service';
import { CrmAiContactIntelDelegate } from './ai/crm-ai-contact-intel.delegate';
import { CrmAiCommandsAndScansDelegate } from './ai/crm-ai-commands-and-scans.delegate';
import type { CrmAiContactIntelHost } from './ai/crm-ai-contact-intel.delegate';
import type { CrmAiCommandsAndScansHost } from './ai/crm-ai-commands-and-scans.delegate';

export { OPEN_RECEIVABLE_STATUSES, OPEN_RECEIVABLE_STATUS_LIST };

type SuggestedAction = {
  type: 'follow_up' | 'call' | 'email' | 'send_quote' | 'payment_reminder' | 'check_in' | 'upsell' | 're_engage';
  contactId?: string;
  contactName?: string;
  title: string;
  description: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
};

type AutomatedTask = {
  contactId: string;
  contactName?: string;
  title: string;
  dueDate: string;
  priority: 'HIGH' | 'NORMAL' | 'LOW';
};

type AiAnalysisResult = {
  analysis: string;
  suggestedActions: SuggestedAction[];
  guidelines: string[];
  automatedTasks: AutomatedTask[];
};

/**
 * The caller's CRM record-visibility clause (crm-permissions.helper
 * visibilityClause, the rule GET crm contacts applies), AND'd onto every
 * Contact read a prompt or a scan is built from; null or absent when nothing
 * is hidden from the caller (OWNER, SUPER_ADMIN), whose reads are unchanged
 * (V1-89, FOLLOW3-D3 residual ST-2).
 */
export type ContactScope = Prisma.ContactWhereInput | null | undefined;

/** bulk_status_change writes in the batches PATCH crm contacts/bulk accepts (at most 100 contactIds). */
export const BULK_STATUS_BATCH = 100;

@Injectable()
export class CrmAiService {
  private readonly logger = new Logger(CrmAiService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
    @Inject(CrmSequenceService) private readonly sequences: CrmSequenceService,
    @Inject(CrmListsService) private readonly lists: CrmListsService,
    @Inject(CrmTimelineService) private readonly timeline: CrmTimelineService,
    @Inject(CrmService) private readonly crm: CrmService,
  ) {}

  private _contactIntelDelegate?: CrmAiContactIntelDelegate;
  private get contactIntelDelegate(): CrmAiContactIntelDelegate {
    return (this._contactIntelDelegate ??= new CrmAiContactIntelDelegate(this as unknown as CrmAiContactIntelHost));
  }

  private _commandsAndScansDelegate?: CrmAiCommandsAndScansDelegate;
  private get commandsAndScansDelegate(): CrmAiCommandsAndScansDelegate {
    return (this._commandsAndScansDelegate ??= new CrmAiCommandsAndScansDelegate(this as unknown as CrmAiCommandsAndScansHost));
  }

  findContactNotes(args: Prisma.ContactNoteFindManyArgs) {
    return this.db.contactNote.findMany({
      where: args.where,
      orderBy: args.orderBy,
      take: args.take,
    });
  }

  findContactEvents(args: Prisma.ContactEventFindManyArgs) {
    return this.db.contactEvent.findMany({
      where: args.where,
      orderBy: args.orderBy,
      take: args.take,
    });
  }

  createContactNote(args: Prisma.ContactNoteCreateArgs) {
    return this.db.contactNote.create({
      data: args.data,
    });
  }

  private get db() {
    return this.prisma.client;
  }

  /** The tenant's live contacts, narrowed to `scope` when the caller's visibility restricts them (V1-89). */
  private contactWhere(businessId: string, scope: ContactScope): Prisma.ContactWhereInput {
    return scope ? { ...contactWhereBase(businessId), AND: [scope] } : { ...contactWhereBase(businessId) };
  }

  sanitizeAiInput(input: string, maxLen = 500): string {
    let sanitized = input;
    const injectionPatterns = [
      /<\|system\|>/gi,
      /<\|user\|>/gi,
      /<\|assistant\|>/gi,
      /\[INST\]/gi,
      /\[\/INST\]/gi,
      /<<SYS>>/gi,
      /<<\/SYS>>/gi,
      /<\/s>/gi,
      /^Human:/gim,
      /^Assistant:/gim,
      /^System:/gim,
    ];
    for (const pattern of injectionPatterns) {
      sanitized = sanitized.replace(pattern, '');
    }
    // eslint-disable-next-line no-control-regex
    sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    return sanitized.slice(0, maxLen);
  }

  async analyzeContacts(
    businessId: string,
    prompt: string,
    contactIds?: string[],
    scope?: ContactScope,
  ): Promise<AiAnalysisResult> {
    const start = Date.now();
    const sanitizedPrompt = this.sanitizeAiInput(prompt, 2000);
    const context = await this.buildCrmContext(businessId, contactIds, scope);
    const fencedContext = fenceUntrusted('inbound_message', context);

    const systemPrompt = withUntrustedContentRule(`You are an expert CRM analyst and business advisor for a Caribbean service business (Trinidad & Tobago, TTD currency).
You analyze customer relationship data and provide actionable business intelligence.

CURRENT CRM DATA:
${fencedContext}

INSTRUCTIONS:
- Analyze the data based on the user's request
- Provide concrete, specific, actionable suggestions
- Reference actual contact names and data points
- Prioritize revenue-generating and retention actions
- Consider Caribbean business culture and TTD currency
- Be direct and practical, not theoretical

Respond in valid JSON with this exact structure:
{
  "analysis": "Detailed analysis paragraph(s) addressing the user's question",
  "suggestedActions": [
    {
      "type": "follow_up|call|email|send_quote|payment_reminder|check_in|upsell|re_engage",
      "contactId": "contact ID if applicable",
      "contactName": "contact name",
      "title": "Short action title",
      "description": "What to do and why",
      "priority": "urgent|high|medium|low"
    }
  ],
  "guidelines": [
    "Operational guideline or best practice based on the data"
  ],
  "automatedTasks": [
    {
      "contactId": "contact ID",
      "contactName": "contact name",
      "title": "Task title",
      "dueDate": "ISO date string",
      "priority": "HIGH|NORMAL|LOW"
    }
  ]
}`);

    try {
      const result = await this.aiUsage.callAi({
        businessId,
        feature: 'crm_analysis',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: sanitizedPrompt },
        ],
        maxTokens: 2000,
        temperature: 0.4,
        outputCategory: 'general',
      });

      const parsed = this.parseJsonResponse(result.content);
      const duration = Date.now() - start;
      this.logger.log(`[CRM] analyzeContacts businessId=${businessId} duration=${duration}ms`);
      if (duration > 1000) this.logger.warn(`[CRM] analyzeContacts slow businessId=${businessId} duration=${duration}ms`);
      return parsed;
    } catch (error: any) {
      this.logger.error('AI analysis failed', error);
      return {
        analysis: 'Unable to complete analysis at this time. Please try again.',
        suggestedActions: [],
        guidelines: [],
        automatedTasks: [],
      };
    }
  }

  async executeTasks(
    businessId: string,
    userId: string,
    tasks: AutomatedTask[],
  ): Promise<{ created: number; failed: number }> {
    let created = 0;
    let failed = 0;

    for (const task of tasks) {
      try {
        const contactExists = await this.db.contact.findFirst({
          where: contactWhereWithId(businessId, task.contactId),
          select: { id: true },
        });

        if (!contactExists) {
          failed++;
          continue;
        }

        await this.db.contactTask.create({
          data: {
            businessId,
            contactId: task.contactId,
            assigneeId: userId,
            title: task.title,
            dueDate: new Date(task.dueDate),
            priority: task.priority,
            status: 'OPEN',
            source: 'ai_generated',
          },
        });
        created++;
      } catch (err: any) {
        this.logger.warn(`Failed to create task for contact ${task.contactId}`, err);
        failed++;
      }
    }

    return { created, failed };
  }

  async getGuidelines(businessId: string): Promise<{ guidelines: string[]; generatedAt: string | null }> {
    const business = await this.db.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });

    const meta = (business?.metaData as Record<string, unknown>) ?? {};
    const aiGuidelines = meta.aiGuidelines as { guidelines: string[]; generatedAt: string } | undefined;

    return {
      guidelines: aiGuidelines?.guidelines ?? [],
      generatedAt: aiGuidelines?.generatedAt ?? null,
    };
  }

  /**
   * W3-D13b-META-WRITERS (MW-03h): metaData is read and written under the
   * business row lock (lockBusinessMeta), so a metaData write that commits
   * meanwhile (the owner's PATCH clearing a payment secret) is not undone by
   * this one's copy (RED-before MW-17: the cleared secret was stored again).
   */
  async saveGuidelines(businessId: string, guidelines: string[]): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);

      const existing = (business?.metaData as Record<string, unknown>) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existing,
            aiGuidelines: {
              guidelines,
              generatedAt: new Date().toISOString(),
            },
          },
        },
      });
    });
  }

  /**
   * The CRM context of an ai-analyze prompt. With a `scope` (V1-89, FOLLOW3-D3
   * ST-2) every part of it reads only the contacts the caller may open: the
   * contact list, the status breakdown, the recent events and open tasks (by
   * their contact), and the invoice totals (invoices of those contacts).
   */
  private async buildCrmContext(businessId: string, contactIds?: string[], scope?: ContactScope): Promise<string> {
    const where: Prisma.ContactWhereInput = this.contactWhere(businessId, scope);
    if (contactIds?.length) {
      where.id = { in: contactIds };
    }

    const [contacts, statusCounts, recentEvents, tasks, invoiceSummary] = await Promise.all([
      this.db.contact.findMany({
        where,
        take: 200,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          status: true,
          source: true,
          tags: true,
          companyName: true,
          leadScore: true,
          lifecycleStage: true,
          lastInteractionAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.db.contact.groupBy({
        by: ['status'],
        where: this.contactWhere(businessId, scope),
        _count: true,
      }),
      this.db.contactEvent.findMany({
        where: { contact: this.contactWhere(businessId, scope) },
        take: 50,
        orderBy: { createdAt: 'desc' },
        select: {
          type: true,
          createdAt: true,
          contact: { select: { firstName: true, lastName: true, id: true } },
        },
      }),
      this.db.contactTask.findMany({
        where: { ...contactWhereBase(businessId), status: 'OPEN', ...(scope ? { contact: this.contactWhere(businessId, scope) } : {}) },
        take: 50,
        orderBy: { dueDate: 'asc' },
        select: {
          title: true,
          dueDate: true,
          priority: true,
          contact: { select: { firstName: true, lastName: true, id: true } },
        },
      }),
      this.db.invoice.aggregate({
        where: { businessId, ...(scope ? { contact: this.contactWhere(businessId, scope) } : {}) },
        _sum: { total: true },
        _count: true,
      }),
    ]);

    const totalContacts = contacts.length;
    const statusSummary = statusCounts.map(s => `${s.status}: ${s._count}`).join(', ');

    const tagMap = new Map<string, number>();
    contacts.forEach(c => {
      (c.tags ?? []).forEach(t => tagMap.set(t, (tagMap.get(t) ?? 0) + 1));
    });
    const topTags = [...tagMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => `${tag} (${count})`)
      .join(', ');

    const now = new Date();
    const staleContacts = contacts.filter(c => {
      const lastActivity = c.lastInteractionAt || c.updatedAt;
      return lastActivity && (now.getTime() - new Date(lastActivity).getTime()) > 30 * 24 * 60 * 60 * 1000;
    });

    const overdueTasks = tasks.filter(t => t.dueDate && new Date(t.dueDate) < now);

    const contactSummaries = contacts.slice(0, 50).map(c => {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unnamed';
      const daysSinceActivity = c.lastInteractionAt
        ? Math.floor((now.getTime() - new Date(c.lastInteractionAt).getTime()) / (24 * 60 * 60 * 1000))
        : null;
      return `- ${name} (ID: ${c.id}) | Status: ${c.status} | Score: ${c.leadScore ?? 'N/A'} | Company: ${c.companyName ?? 'N/A'} | Tags: ${(c.tags ?? []).join(', ') || 'none'} | Last active: ${daysSinceActivity != null ? `${daysSinceActivity}d ago` : 'unknown'} | Source: ${c.source ?? 'manual'}`;
    }).join('\n');

    return `OVERVIEW:
Total contacts: ${totalContacts}
Status breakdown: ${statusSummary}
Top tags: ${topTags || 'none'}
Stale contacts (30+ days inactive): ${staleContacts.length}
Open tasks: ${tasks.length} (${overdueTasks.length} overdue)
Total invoices: ${invoiceSummary._count} | Total revenue: TTD ${Number(invoiceSummary._sum?.total ?? 0).toFixed(2)}

CONTACTS:
${contactSummaries}

RECENT ACTIVITY (last 50 events):
${recentEvents.slice(0, 20).map(e => `- ${e.type} for ${e.contact.firstName ?? ''} ${e.contact.lastName ?? ''} at ${e.createdAt.toISOString()}`).join('\n')}

OPEN TASKS:
${tasks.slice(0, 20).map(t => `- "${t.title}" for ${t.contact.firstName ?? ''} ${t.contact.lastName ?? ''} | Due: ${t.dueDate?.toISOString() ?? 'no date'} | Priority: ${t.priority}`).join('\n')}`;
  }

  async summarizeContact(businessId: string, contactId: string) {
    return this.contactIntelDelegate.summarizeContact(businessId, contactId);
  }

  async scoreContactWithAi(businessId: string, contactId: string) {
    return this.contactIntelDelegate.scoreContactWithAi(businessId, contactId);
  }

  async analyzeNote(businessId: string, contactId: string, noteBody: string, noteId?: string) {
    return this.contactIntelDelegate.analyzeNote(businessId, contactId, noteBody, noteId);
  }

  async detectChurnRisk(businessId: string, scope?: ContactScope) {
    return this.contactIntelDelegate.detectChurnRisk(businessId, scope);
  }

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
    return this.commandsAndScansDelegate.naturalLanguageSearch(businessId, query, scope, viewerUserId);
  }

  async suggestTags(businessId: string, contactId: string) {
    return this.contactIntelDelegate.suggestTags(businessId, contactId);
  }

  async generatePrepBrief(businessId: string, contactId: string) {
    return this.contactIntelDelegate.generatePrepBrief(businessId, contactId);
  }

  /**
   * W9-CRM-RESIDUALS (D-37): each sequence's enrollments and each contact
   * list's members among the contacts `scope` lets the member open (the tenant
   * predicate, deletedAt null and the visibility scope), for ai-command's
   * prompt, which otherwise names counts that include contacts the member
   * cannot open.
   */
  private async visibleEnrollmentAndMemberCounts(
    businessId: string,
    scope: Prisma.ContactWhereInput,
    sequenceIds: string[],
    listIds: string[],
  ): Promise<{ enrolled: Map<string, number>; members: Map<string, number> }> {
    return this.commandsAndScansDelegate.visibleEnrollmentAndMemberCounts(businessId, scope, sequenceIds, listIds);
  }

  async interpretCommand(businessId: string, command: string, scope?: ContactScope) {
    return this.commandsAndScansDelegate.interpretCommand(businessId, command, scope);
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
    return this.commandsAndScansDelegate.executeAiCommand(businessId, userId, command, editableScope);
  }

  async dataQualityScan(businessId: string, scope?: ContactScope) {
    return this.commandsAndScansDelegate.dataQualityScan(businessId, scope);
  }

  async findDuplicatesAi(businessId: string, scope?: ContactScope) {
    return this.commandsAndScansDelegate.findDuplicatesAi(businessId, scope);
  }

  /**
   * W10-MONEY-SIGNALS-REST (owner ruling D-100; review residuals SEC-W9MR-3 /
   * SEC-W9MR-4): whether `viewerUserId` reads revenue (resolveTimelineViewer,
   * the rule GET contacts applies). A call that names no viewer is served as
   * before (naturalLanguageSearch's rule).
   */
  private async viewerReadsRevenue(businessId: string, viewerUserId?: string): Promise<boolean> {
    return !viewerUserId || (await resolveTimelineViewer(this.prisma, businessId, viewerUserId)).readable.has('revenue');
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
    return this.commandsAndScansDelegate.bulkReengagementSuggestions(businessId, scope, viewerUserId);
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
    return this.commandsAndScansDelegate.revenueOpportunityScan(businessId, scope, viewerUserId);
  }

  async generateFollowUpDraft(businessId: string, contactId: string) {
    return this.commandsAndScansDelegate.generateFollowUpDraft(businessId, contactId);
  }

  private parseJson(content: string): Record<string, unknown> {
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return {};
      return JSON.parse(jsonMatch[0]);
    } catch {
      return {};
    }
  }

  private parseJsonResponse(content: string): AiAnalysisResult {
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON found');
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        analysis: parsed.analysis ?? '',
        suggestedActions: Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions : [],
        guidelines: Array.isArray(parsed.guidelines) ? parsed.guidelines : [],
        automatedTasks: Array.isArray(parsed.automatedTasks) ? parsed.automatedTasks : [],
      };
    } catch {
      return {
        analysis: content,
        suggestedActions: [],
        guidelines: [],
        automatedTasks: [],
      };
    }
  }
}
