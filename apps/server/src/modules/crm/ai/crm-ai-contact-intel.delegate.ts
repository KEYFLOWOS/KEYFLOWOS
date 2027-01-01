import { Logger } from '@nestjs/common';
import { OPEN_RECEIVABLE_STATUSES } from '../../commerce/commerce-stats.service';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../../core/ports/ai-usage.port';
import { fenceUntrusted, withUntrustedContentRule } from '../../../core/ai/untrusted-content';
import { contactWhereBase, contactWhereWithId } from '../crm.helpers';
import { buildContactSummaryPrompt } from '../prompts/contact-summary.prompt';
import { buildLeadScoringPrompt } from '../prompts/lead-scoring.prompt';
import { buildChurnDetectionPrompt } from '../prompts/churn-detection.prompt';
import type { ContactScope } from '../crm-ai.service';

export interface CrmAiContactIntelHost {
  readonly logger: Logger;
  readonly prisma: PrismaService;
  readonly aiUsage: AiUsagePort;
  readonly db: PrismaService['client'];
  findContactNotes(args: Prisma.ContactNoteFindManyArgs): ReturnType<PrismaService['client']['contactNote']['findMany']>;
  findContactEvents(args: Prisma.ContactEventFindManyArgs): ReturnType<PrismaService['client']['contactEvent']['findMany']>;
  createContactNote?(args: Prisma.ContactNoteCreateArgs): Promise<unknown>;
  contactWhere(businessId: string, scope: ContactScope): Prisma.ContactWhereInput;
  sanitizeAiInput(input: string, maxLen?: number): string;
  parseJson(content: string): Record<string, unknown>;
  parseJsonResponse(content: string): Record<string, unknown>;
}

export class CrmAiContactIntelDelegate {
  constructor(private readonly host: CrmAiContactIntelHost) {}

  async summarizeContact(businessId: string, contactId: string) {
    const start = Date.now();
    const contact = await this.host.db.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        status: true, source: true, tags: true, companyName: true, jobTitle: true,
        industry: true, leadScore: true, lifecycleStage: true, segment: true,
        lastInteractionAt: true, createdAt: true, city: true, country: true,
        preferredChannel: true, whatsappNumber: true,
      },
    });
    if (!contact) throw new Error('Contact not found');

    const [notes, events, invoices, tasks, bookings] = await Promise.all([
      this.host.findContactNotes({
        where: { contactId, businessId },
        take: 20,
        orderBy: { createdAt: 'desc' },
        select: { body: true, createdAt: true, source: true },
      }),
      this.host.findContactEvents({
        where: { contactId },
        take: 30,
        orderBy: { createdAt: 'desc' },
        select: { type: true, createdAt: true, data: true },
      }),
      this.host.db.invoice.findMany({
        where: { contactId, businessId, deletedAt: null },
        take: 20,
        orderBy: { createdAt: 'desc' },
        select: { total: true, status: true, createdAt: true, dueDate: true },
      }),
      this.host.db.contactTask.findMany({
        where: { contactId, businessId, deletedAt: null },
        take: 15,
        orderBy: { createdAt: 'desc' },
        select: { title: true, status: true, priority: true, dueDate: true },
      }),
      this.host.db.booking.findMany({
        where: { contactId, businessId },
        take: 10,
        orderBy: { startTime: 'desc' },
        select: { startTime: true, status: true },
      }),
    ]);

    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || 'Unnamed';
    const now = new Date();
    const daysSinceCreated = Math.floor((now.getTime() - new Date(contact.createdAt).getTime()) / 86400000);
    const daysSinceLastInteraction = contact.lastInteractionAt
      ? Math.floor((now.getTime() - new Date(contact.lastInteractionAt).getTime()) / 86400000)
      : null;

    const totalRevenue = invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.total ?? 0), 0);
    const outstandingBalance = invoices.filter(i => OPEN_RECEIVABLE_STATUSES.has(i.status)).reduce((s, i) => s + Number(i.total ?? 0), 0);

    const fencedProfile = fenceUntrusted(
      'inbound_message',
      [
        `Name: ${name} | Email: ${contact.email ?? 'N/A'} | Phone: ${contact.phone ?? 'N/A'}`,
        `Company: ${contact.companyName ?? 'N/A'} | Job Title: ${contact.jobTitle ?? 'N/A'} | Industry: ${contact.industry ?? 'N/A'}`,
        `Status: ${contact.status} | Lifecycle: ${contact.lifecycleStage ?? 'N/A'} | Lead Score: ${contact.leadScore ?? 'N/A'}`,
        `Location: ${[contact.city, contact.country].filter(Boolean).join(', ') || 'N/A'}`,
        `Source: ${contact.source ?? 'manual'} | Tags: ${(contact.tags ?? []).join(', ') || 'none'}`,
        `Preferred Channel: ${contact.preferredChannel ?? 'N/A'} | WhatsApp: ${contact.whatsappNumber ?? 'N/A'}`,
      ].join('\n'),
    );
    const openTasksRaw = tasks
      .filter(t => t.status === 'OPEN')
      .map(t => `- ${t.title} (${t.priority ?? 'NORMAL'}, due: ${t.dueDate?.toISOString().split('T')[0] ?? 'no date'})`)
      .join('\n');

    const contextBlock = `CONTACT PROFILE:
${fencedProfile}
Created: ${daysSinceCreated} days ago | Last Interaction: ${daysSinceLastInteraction != null ? `${daysSinceLastInteraction} days ago` : 'never'}

FINANCIAL:
Total Revenue: TTD ${totalRevenue.toFixed(2)} | Outstanding: TTD ${outstandingBalance.toFixed(2)}
Invoices: ${invoices.length} total (${invoices.filter(i => i.status === 'PAID').length} paid, ${invoices.filter(i => i.status === 'OVERDUE').length} overdue)
Bookings: ${bookings.length} total (${bookings.filter(b => b.status === 'COMPLETED').length} completed)

NOTES (recent ${notes.length}):
${fenceUntrusted('inbound_message', notes.slice(0, 10).map(n => `- [${n.source ?? 'general'}] ${n.body.substring(0, 200)}`).join('\n')) || 'No notes'}

RECENT EVENTS (${events.length}):
${events.slice(0, 15).map(e => `- ${e.type} at ${e.createdAt.toISOString().split('T')[0]}`).join('\n') || 'No events'}

OPEN TASKS:
${fenceUntrusted('inbound_message', openTasksRaw) || 'None'}`;

    const systemPrompt = withUntrustedContentRule(buildContactSummaryPrompt(contextBlock));

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'contact_summary',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Generate a comprehensive briefing for contact ${contactId}.` },
        ],
        maxTokens: 600,
        temperature: 0.3,
        outputCategory: 'general',
      });
      const parsed = this.host.parseJson(result.content);
      const duration = Date.now() - start;
      this.host.logger.log(`[CRM] summarizeContact businessId=${businessId} contactId=${contactId} duration=${duration}ms`);
      if (duration > 1000) this.host.logger.warn(`[CRM] summarizeContact slow businessId=${businessId} duration=${duration}ms`);
      return {
        summary: parsed.summary ?? '',
        sentiment: parsed.sentiment ?? 'neutral',
        keyInsights: Array.isArray(parsed.keyInsights) ? parsed.keyInsights : [],
        recommendedAction: parsed.recommendedAction ?? '',
        relationshipHealth: parsed.relationshipHealth ?? 'neutral',
        revenueImpact: parsed.revenueImpact ?? 'low',
        creditsUsed: result.usage?.creditsUsed ?? 1,
      };
    } catch (error: unknown) {
      this.host.logger.error('Contact summary failed', error);
      throw error;
    }
  }

  async scoreContactWithAi(businessId: string, contactId: string) {
    const start = Date.now();
    const contact = await this.host.db.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        status: true, tags: true, companyName: true, leadScore: true,
        lifecycleStage: true, lastInteractionAt: true, createdAt: true,
        source: true, industry: true,
      },
    });
    if (!contact) throw new Error('Contact not found');

    const [notes, events, invoices, tasks, bookings] = await Promise.all([
      this.host.findContactNotes({
        where: { contactId, businessId },
        take: 15,
        orderBy: { createdAt: 'desc' },
        select: { body: true, createdAt: true },
      }),
      this.host.findContactEvents({
        where: { contactId },
        take: 30,
        orderBy: { createdAt: 'desc' },
        select: { type: true, createdAt: true },
      }),
      this.host.db.invoice.findMany({
        where: { contactId, businessId },
        select: { total: true, status: true, createdAt: true },
      }),
      this.host.db.contactTask.findMany({
        where: { contactId, businessId, deletedAt: null },
        select: { status: true, priority: true, dueDate: true },
      }),
      this.host.db.booking.findMany({
        where: { contactId, businessId },
        select: { status: true, startTime: true },
      }),
    ]);

    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || 'Unnamed';
    const now = new Date();
    const daysSinceLastInteraction = contact.lastInteractionAt
      ? Math.floor((now.getTime() - new Date(contact.lastInteractionAt).getTime()) / 86400000)
      : null;
    const totalRevenue = invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.total ?? 0), 0);
    const recentEvents30d = events.filter(e => (now.getTime() - new Date(e.createdAt).getTime()) < 30 * 86400000).length;

    const fencedProfile = fenceUntrusted(
      'inbound_message',
      [
        `CONTACT: ${name}`,
        `Status: ${contact.status} | Current Lead Score: ${contact.leadScore ?? 'N/A'} | Lifecycle: ${contact.lifecycleStage ?? 'N/A'}`,
        `Company: ${contact.companyName ?? 'N/A'} | Industry: ${contact.industry ?? 'N/A'} | Source: ${contact.source ?? 'manual'}`,
        `Tags: ${(contact.tags ?? []).join(', ') || 'none'}`,
      ].join('\n'),
    );

    const contextBlock = `${fencedProfile}
Last Interaction: ${daysSinceLastInteraction != null ? `${daysSinceLastInteraction} days ago` : 'never'}
Contact Age: ${Math.floor((now.getTime() - new Date(contact.createdAt).getTime()) / 86400000)} days

ENGAGEMENT:
Events in last 30 days: ${recentEvents30d} | Total events: ${events.length}
Event types: ${[...new Set(events.map(e => e.type))].join(', ') || 'none'}

FINANCIAL:
Total Revenue: TTD ${totalRevenue.toFixed(2)}
Invoices: ${invoices.length} (${invoices.filter(i => i.status === 'PAID').length} paid, ${invoices.filter(i => i.status === 'OVERDUE').length} overdue)
Bookings: ${bookings.length} (${bookings.filter(b => b.status === 'COMPLETED').length} completed)

TASKS:
Open: ${tasks.filter(t => t.status === 'OPEN').length} | Overdue: ${tasks.filter(t => t.status === 'OPEN' && t.dueDate && new Date(t.dueDate) < now).length}

NOTES (sentiment context):
${fenceUntrusted('inbound_message', notes.slice(0, 8).map(n => `- ${n.body.substring(0, 150)}`).join('\n')) || 'No notes'}`;

    const systemPrompt = withUntrustedContentRule(buildLeadScoringPrompt(contextBlock));

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'ai_lead_score',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Score contact ${contactId} and return the structured lead score.` },
        ],
        maxTokens: 600,
        temperature: 0.3,
        outputCategory: 'general',
        responseMode: 'structured_json',
      });
      const parsed = this.host.parseJson(result.content);
      const score = Math.max(0, Math.min(100, Number(parsed.score) || 50));

      await this.host.db.contact.updateMany({
        where: { id: contactId, businessId },
        data: { leadScore: score },
      }).catch(() => {});

      const duration = Date.now() - start;
      this.host.logger.log(`[CRM] scoreContactWithAi businessId=${businessId} contactId=${contactId} duration=${duration}ms`);
      if (duration > 1000) this.host.logger.warn(`[CRM] scoreContactWithAi slow businessId=${businessId} duration=${duration}ms`);
      return {
        score,
        label: parsed.label ?? (score >= 80 ? 'Hot' : score >= 60 ? 'Warm' : score >= 40 ? 'Neutral' : score >= 20 ? 'Cool' : 'Cold'),
        reasoning: parsed.reasoning ?? '',
        factors: Array.isArray(parsed.factors) ? parsed.factors : [],
        recommendation: parsed.recommendation ?? '',
        creditsUsed: result.usage?.creditsUsed ?? 1,
      };
    } catch (error: unknown) {
      this.host.logger.error('AI lead scoring failed', error);
      throw error;
    }
  }

  async analyzeNote(businessId: string, contactId: string, noteBody: string, _noteId?: string) {
    const sanitizedNoteBody = this.host.sanitizeAiInput(noteBody, 5000);
    const contact = await this.host.db.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: {
        id: true, firstName: true, lastName: true, status: true,
        companyName: true, tags: true, leadScore: true,
      },
    });
    if (!contact) throw new Error('Contact not found');

    const recentNotes = await this.host.findContactNotes({
      where: { contactId, businessId },
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: { body: true, createdAt: true },
    });

    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || 'Unnamed';
    const fencedContactMeta = fenceUntrusted(
      'inbound_message',
      `CONTACT: ${name} | Status: ${contact.status} | Company: ${contact.companyName ?? 'N/A'} | Score: ${contact.leadScore ?? 'N/A'}\nTags: ${(contact.tags ?? []).join(', ') || 'none'}`,
    );
    const fencedPreviousNotes =
      fenceUntrusted('inbound_message', recentNotes.slice(0, 3).map(n => `- ${n.body.substring(0, 200)}`).join('\n')) ||
      'No previous notes';
    const fencedNewNote = fenceUntrusted('inbound_message', sanitizedNoteBody);

    const systemPrompt = withUntrustedContentRule(`You are a CRM note intelligence assistant for a Caribbean service business (Trinidad & Tobago, TTD currency).
Analyze this note about a contact and extract actionable intelligence.

${fencedContactMeta}

PREVIOUS NOTES (for context):
${fencedPreviousNotes}

NEW NOTE TO ANALYZE:
${fencedNewNote}

Respond in valid JSON:
{
  "sentiment": "positive|neutral|negative|urgent",
  "sentimentConfidence": 0.85,
  "actionItems": [
    {"title": "Task to create", "priority": "HIGH|NORMAL|LOW", "dueInDays": 3}
  ],
  "suggestedTags": ["tag1", "tag2"],
  "riskFlags": ["Any concerns or red flags detected"],
  "keyEntities": ["Names, companies, amounts, dates mentioned"],
  "summary": "One sentence summary of what this note means for the relationship"
}`);

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'note_intelligence',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Analyze this note:\n${fencedNewNote}` },
        ],
        maxTokens: 500,
        temperature: 0.3,
        outputCategory: 'general',
      });
      const parsed = this.host.parseJson(result.content);
      return {
        sentiment: parsed.sentiment ?? 'neutral',
        sentimentConfidence: Number(parsed.sentimentConfidence) || 0.5,
        actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
        suggestedTags: Array.isArray(parsed.suggestedTags) ? parsed.suggestedTags : [],
        riskFlags: Array.isArray(parsed.riskFlags) ? parsed.riskFlags : [],
        keyEntities: Array.isArray(parsed.keyEntities) ? parsed.keyEntities : [],
        summary: parsed.summary ?? '',
        creditsUsed: result.usage?.creditsUsed ?? 1,
      };
    } catch (error: unknown) {
      this.host.logger.error('Note intelligence failed', error);
      throw error;
    }
  }

  async detectChurnRisk(businessId: string, scope?: ContactScope) {
    const now = new Date();
    const contacts = await this.host.db.contact.findMany({
      where: { ...this.host.contactWhere(businessId, scope), status: { in: ['CLIENT', 'PROSPECT'] } },
      take: 100,
      orderBy: { lastInteractionAt: 'asc' },
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        status: true, tags: true, companyName: true, leadScore: true,
        lastInteractionAt: true, createdAt: true,
      },
    });

    if (contacts.length === 0) {
      return { atRisk: [], summary: 'No clients or prospects found to analyze.', creditsUsed: 0 };
    }

    const contactIds = contacts.map(c => c.id);

    const [invoices, events, tasks, notes] = await Promise.all([
      this.host.db.invoice.findMany({
        where: { businessId, contactId: { in: contactIds } },
        select: { contactId: true, total: true, status: true, createdAt: true },
      }),
      this.host.findContactEvents({
        where: { contactId: { in: contactIds } },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: { contactId: true, type: true, createdAt: true },
      }),
      this.host.db.contactTask.findMany({
        where: { businessId, contactId: { in: contactIds }, deletedAt: null, status: 'OPEN' },
        select: { contactId: true, dueDate: true },
      }),
      this.host.findContactNotes({
        where: { businessId, contactId: { in: contactIds } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { contactId: true, body: true, createdAt: true },
      }),
    ]);

    const contactProfiles = contacts.map(c => {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unnamed';
      const cInvoices = invoices.filter(i => i.contactId === c.id);
      const cEvents = events.filter(e => e.contactId === c.id);
      const cTasks = tasks.filter(t => t.contactId === c.id);
      const cNotes = notes.filter(n => n.contactId === c.id);
      const daysSinceLastInteraction = c.lastInteractionAt
        ? Math.floor((now.getTime() - new Date(c.lastInteractionAt).getTime()) / 86400000)
        : 999;
      const totalRevenue = cInvoices.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.total ?? 0), 0);
      const overdueInvoices = cInvoices.filter(i => i.status === 'OVERDUE').length;
      const recentEvents = cEvents.filter(e => (now.getTime() - new Date(e.createdAt).getTime()) < 30 * 86400000).length;
      const overdueTasks = cTasks.filter(t => t.dueDate && new Date(t.dueDate) < now).length;

      return `- ${name} (ID:${c.id}) | Status: ${c.status} | Revenue: TTD ${totalRevenue.toFixed(0)} | Last active: ${daysSinceLastInteraction}d ago | Recent events: ${recentEvents} | Overdue invoices: ${overdueInvoices} | Overdue tasks: ${overdueTasks} | Score: ${c.leadScore ?? 'N/A'} | Latest note: "${cNotes[0]?.body?.substring(0, 100) ?? 'none'}"`;
    }).join('\n');

    const fencedContactProfiles = fenceUntrusted('inbound_message', contactProfiles);
    const systemPrompt = withUntrustedContentRule(buildChurnDetectionPrompt(fencedContactProfiles));

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'churn_detection',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: 'Analyze churn risk for my contacts.' },
        ],
        maxTokens: 1500,
        temperature: 0.3,
        outputCategory: 'general',
        responseMode: 'structured_json',
      });
      const parsed = this.host.parseJson(result.content);
      return {
        atRisk: Array.isArray(parsed.atRisk) ? parsed.atRisk : [],
        summary: parsed.summary ?? '',
        creditsUsed: result.usage?.creditsUsed ?? 2,
      };
    } catch (error: unknown) {
      this.host.logger.error('Churn detection failed', error);
      throw error;
    }
  }

  async suggestTags(businessId: string, contactId: string) {
    const contact = await this.host.db.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        status: true, source: true, tags: true, companyName: true, jobTitle: true,
        industry: true, leadScore: true, lifecycleStage: true, segment: true,
        lastInteractionAt: true, createdAt: true, city: true, country: true,
        preferredChannel: true,
      },
    });
    if (!contact) throw new Error('Contact not found');

    const [notes, events, invoices, bookings] = await Promise.all([
      this.host.findContactNotes({
        where: { contactId, businessId },
        take: 15,
        orderBy: { createdAt: 'desc' },
        select: { body: true, createdAt: true, source: true },
      }),
      this.host.findContactEvents({
        where: { contactId },
        take: 30,
        orderBy: { createdAt: 'desc' },
        select: { type: true, createdAt: true, data: true },
      }),
      this.host.db.invoice.findMany({
        where: { contactId, businessId },
        take: 20,
        select: { total: true, status: true, createdAt: true },
      }),
      this.host.db.booking.findMany({
        where: { contactId, businessId },
        take: 10,
        orderBy: { startTime: 'desc' },
        select: { startTime: true, status: true },
      }),
    ]);

    const allTags = await this.host.db.contact.findMany({
      where: contactWhereBase(businessId),
      select: { tags: true },
    });
    const tagFreq = new Map<string, number>();
    allTags.forEach(c => (c.tags ?? []).forEach(t => tagFreq.set(t, (tagFreq.get(t) ?? 0) + 1)));
    const popularTags = [...tagFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([t]) => t);

    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || 'Unnamed';
    const now = new Date();
    const daysSinceCreated = Math.floor((now.getTime() - new Date(contact.createdAt).getTime()) / 86400000);
    const daysSinceLastInteraction = contact.lastInteractionAt
      ? Math.floor((now.getTime() - new Date(contact.lastInteractionAt).getTime()) / 86400000)
      : null;
    const totalRevenue = invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.total ?? 0), 0);
    const eventTypes = [...new Set(events.map(e => e.type))];

    const fencedProfile = fenceUntrusted(
      'inbound_message',
      [
        `Name: ${name} | Email: ${contact.email ?? 'N/A'} | Phone: ${contact.phone ?? 'N/A'}`,
        `Company: ${contact.companyName ?? 'N/A'} | Job Title: ${contact.jobTitle ?? 'N/A'} | Industry: ${contact.industry ?? 'N/A'}`,
        `Status: ${contact.status} | Lifecycle: ${contact.lifecycleStage ?? 'N/A'} | Lead Score: ${contact.leadScore ?? 'N/A'}`,
        `Location: ${[contact.city, contact.country].filter(Boolean).join(', ') || 'N/A'}`,
        `Source: ${contact.source ?? 'manual'} | Current Tags: ${(contact.tags ?? []).join(', ') || 'none'}`,
        `Preferred Channel: ${contact.preferredChannel ?? 'N/A'}`,
      ].join('\n'),
    );

    const contextBlock = `CONTACT:
${fencedProfile}
Created: ${daysSinceCreated} days ago | Last Interaction: ${daysSinceLastInteraction != null ? `${daysSinceLastInteraction} days ago` : 'never'}

FINANCIAL:
Total Revenue: TTD ${totalRevenue.toFixed(2)}
Invoices: ${invoices.length} (${invoices.filter(i => i.status === 'PAID').length} paid, ${invoices.filter(i => i.status === 'OVERDUE').length} overdue)
Bookings: ${bookings.length} (${bookings.filter(b => b.status === 'COMPLETED').length} completed)

INTERACTION PATTERNS:
Event types: ${eventTypes.join(', ') || 'none'}
Total events: ${events.length}

NOTES (${notes.length}):
${fenceUntrusted('inbound_message', notes.slice(0, 8).map(n => `- [${n.source ?? 'general'}] ${n.body.substring(0, 200)}`).join('\n')) || 'No notes'}

EXISTING TAGS IN BUSINESS (popular ones):
${fenceUntrusted('inbound_message', popularTags.join(', ')) || 'none yet'}`;

    const systemPrompt = withUntrustedContentRule(`You are a CRM tagging intelligence assistant for a Caribbean service business (Trinidad & Tobago, TTD currency).
Analyze this contact's data, notes, events, and interaction patterns to suggest relevant tags.

${contextBlock}

INSTRUCTIONS:
- Suggest 3-8 relevant tags based on the contact's data and behavior
- Include both new tags and existing popular tags from the business if relevant
- Do NOT suggest tags the contact already has
- Each tag should be lowercase, short (1-3 words), using hyphens for multi-word tags
- Provide a confidence score (0-1) and brief reasoning for each suggestion
- Consider: industry, behavior patterns, revenue level, engagement, preferences, location, lifecycle stage

Respond in valid JSON:
{
  "suggestedTags": [
    {
      "tag": "high-value",
      "confidence": 0.92,
      "reasoning": "Has generated significant revenue with multiple paid invoices"
    }
  ]
}`);

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'ai_tags',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Suggest tags for contact ${contactId}.` },
        ],
        maxTokens: 600,
        temperature: 0.3,
        outputCategory: 'general',
        responseMode: 'structured_json',
      });
      const parsed = this.host.parseJson(result.content);
      const existingTags = new Set((contact.tags ?? []).map(t => t.toLowerCase()));
      const suggestions = Array.isArray(parsed.suggestedTags)
        ? parsed.suggestedTags.filter((s: any) => s.tag && !existingTags.has(s.tag.toLowerCase()))
        : [];

      return {
        suggestedTags: suggestions.map((s: any) => ({
          tag: String(s.tag).toLowerCase().trim(),
          confidence: Math.max(0, Math.min(1, Number(s.confidence) || 0.5)),
          reasoning: String(s.reasoning ?? ''),
        })),
        currentTags: contact.tags ?? [],
        creditsUsed: result.usage?.creditsUsed ?? 1,
      };
    } catch (error: unknown) {
      this.host.logger.error('AI tag suggestion failed', error);
      throw error;
    }
  }

  async generatePrepBrief(businessId: string, contactId: string) {
    const contact = await this.host.db.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        status: true, source: true, tags: true, companyName: true, jobTitle: true,
        industry: true, leadScore: true, lifecycleStage: true, segment: true,
        lastInteractionAt: true, createdAt: true, city: true, country: true,
        preferredChannel: true, whatsappNumber: true,
      },
    });
    if (!contact) throw new Error('Contact not found');

    const [notes, events, invoices, tasks, bookings, quotes] = await Promise.all([
      this.host.findContactNotes({
        where: { contactId, businessId },
        take: 25,
        orderBy: { createdAt: 'desc' },
        select: { body: true, createdAt: true, source: true },
      }),
      this.host.findContactEvents({
        where: { contactId },
        take: 40,
        orderBy: { createdAt: 'desc' },
        select: { type: true, createdAt: true, data: true },
      }),
      this.host.db.invoice.findMany({
        where: { contactId, businessId, deletedAt: null },
        take: 20,
        orderBy: { createdAt: 'desc' },
        select: { total: true, status: true, createdAt: true, dueDate: true, invoiceNumber: true },
      }),
      this.host.db.contactTask.findMany({
        where: { contactId, businessId, deletedAt: null },
        take: 15,
        orderBy: { createdAt: 'desc' },
        select: { title: true, status: true, priority: true, dueDate: true },
      }),
      this.host.db.booking.findMany({
        where: { contactId, businessId },
        take: 10,
        orderBy: { startTime: 'desc' },
        select: { startTime: true, status: true },
      }),
      this.host.db.quote.findMany({
        where: { contactId, businessId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: { total: true, status: true, createdAt: true, quoteNumber: true },
      }),
    ]);

    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || 'Unnamed';
    const now = new Date();
    const daysSinceCreated = Math.floor((now.getTime() - new Date(contact.createdAt).getTime()) / 86400000);
    const daysSinceLastInteraction = contact.lastInteractionAt
      ? Math.floor((now.getTime() - new Date(contact.lastInteractionAt).getTime()) / 86400000)
      : null;

    const totalRevenue = invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.total ?? 0), 0);
    const outstandingBalance = invoices.filter(i => OPEN_RECEIVABLE_STATUSES.has(i.status)).reduce((s, i) => s + Number(i.total ?? 0), 0);
    const overdueInvoices = invoices.filter(i => i.status === 'OVERDUE');
    const openQuotes = quotes.filter(q => ['DRAFT', 'SENT'].includes(q.status));
    const openTasks = tasks.filter(t => t.status === 'OPEN');

    const fencedProfile = fenceUntrusted(
      'inbound_message',
      [
        `Name: ${name} | Email: ${contact.email ?? 'N/A'} | Phone: ${contact.phone ?? 'N/A'}`,
        `Company: ${contact.companyName ?? 'N/A'} | Job Title: ${contact.jobTitle ?? 'N/A'} | Industry: ${contact.industry ?? 'N/A'}`,
        `Status: ${contact.status} | Lifecycle: ${contact.lifecycleStage ?? 'N/A'} | Lead Score: ${contact.leadScore ?? 'N/A'}`,
        `Location: ${[contact.city, contact.country].filter(Boolean).join(', ') || 'N/A'}`,
        `Source: ${contact.source ?? 'manual'} | Tags: ${(contact.tags ?? []).join(', ') || 'none'}`,
        `Preferred Channel: ${contact.preferredChannel ?? 'N/A'} | WhatsApp: ${contact.whatsappNumber ?? 'N/A'}`,
      ].join('\n'),
    );
    const openTasksRaw = openTasks
      .map(t => `- ${t.title} (${t.priority ?? 'NORMAL'}, due: ${t.dueDate?.toISOString().split('T')[0] ?? 'no date'}${t.dueDate && new Date(t.dueDate) < now ? ' OVERDUE' : ''})`)
      .join('\n');

    const contextBlock = `CONTACT PROFILE:
${fencedProfile}
Created: ${daysSinceCreated} days ago | Last Interaction: ${daysSinceLastInteraction != null ? `${daysSinceLastInteraction} days ago` : 'never'}

FINANCIAL:
Total Revenue: TTD ${totalRevenue.toFixed(2)} | Outstanding: TTD ${outstandingBalance.toFixed(2)}
Invoices: ${invoices.length} total (${invoices.filter(i => i.status === 'PAID').length} paid, ${overdueInvoices.length} overdue)
Overdue invoices: ${overdueInvoices.map(i => `${i.invoiceNumber ?? 'N/A'} - TTD ${Number(i.total ?? 0).toFixed(2)}`).join('; ') || 'none'}
Open quotes: ${openQuotes.map(q => `${q.quoteNumber ?? 'N/A'} - TTD ${Number(q.total ?? 0).toFixed(2)} (${q.status})`).join('; ') || 'none'}
Bookings: ${bookings.length} total (${bookings.filter(b => b.status === 'COMPLETED').length} completed)

OPEN TASKS:
${fenceUntrusted('inbound_message', openTasksRaw) || 'None'}

NOTES (recent ${notes.length}):
${fenceUntrusted('inbound_message', notes.slice(0, 15).map(n => `- [${n.createdAt.toISOString().split('T')[0]}] [${n.source ?? 'general'}] ${n.body.substring(0, 300)}`).join('\n')) || 'No notes'}

RECENT EVENTS (${events.length}):
${events.slice(0, 20).map(e => `- ${e.type} at ${e.createdAt.toISOString().split('T')[0]}`).join('\n') || 'No events'}`;

    const systemPrompt = withUntrustedContentRule(`You are a CRM conversation preparation assistant for a Caribbean service business (Trinidad & Tobago, TTD currency).
Generate a comprehensive pre-interaction preparation brief for an upcoming conversation with this contact.

${contextBlock}

Respond in valid JSON with this exact structure:
{
  "keyInfo": {
    "summary": "2-3 sentence overview of who this person is and current relationship status",
    "relationshipHealth": "strong|good|neutral|weak|critical",
    "sentiment": "positive|neutral|negative|at_risk",
    "lastContactSummary": "Brief summary of last interaction/activity"
  },
  "openItems": [
    {"type": "invoice|quote|task|booking", "title": "Description of the open item", "urgency": "high|medium|low", "detail": "Specifics like amounts, dates"}
  ],
  "suggestedTopics": [
    {"topic": "Topic to discuss", "reason": "Why this is important", "approach": "How to bring it up"}
  ],
  "relationshipSignals": {
    "positive": ["Positive signals from the data"],
    "concerns": ["Concerns or red flags detected"],
    "opportunities": ["Upsell or deepening opportunities"]
  },
  "icebreakers": ["Contextual conversation starters based on their profile"],
  "thingsToAvoid": ["Topics or approaches to avoid based on the data"],
  "talkingPoints": ["Key points to make sure to mention during the conversation"]
}

Be specific and reference actual data. Keep icebreakers relevant and professional. Focus on actionable intelligence.`);

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'ai_prep_brief',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Prepare me for a conversation with contact ${contactId}.` },
        ],
        maxTokens: 1200,
        temperature: 0.3,
        outputCategory: 'general',
      });
      const parsed = this.host.parseJson(result.content);
      return {
        keyInfo: parsed.keyInfo ?? { summary: '', relationshipHealth: 'neutral', sentiment: 'neutral', lastContactSummary: '' },
        openItems: Array.isArray(parsed.openItems) ? parsed.openItems : [],
        suggestedTopics: Array.isArray(parsed.suggestedTopics) ? parsed.suggestedTopics : [],
        relationshipSignals: parsed.relationshipSignals ?? { positive: [], concerns: [], opportunities: [] },
        icebreakers: Array.isArray(parsed.icebreakers) ? parsed.icebreakers : [],
        thingsToAvoid: Array.isArray(parsed.thingsToAvoid) ? parsed.thingsToAvoid : [],
        talkingPoints: Array.isArray(parsed.talkingPoints) ? parsed.talkingPoints : [],
        creditsUsed: result.usage?.creditsUsed ?? 2,
      };
    } catch (error: unknown) {
      this.host.logger.error('Prep brief generation failed', error);
      throw error;
    }
  }
}
