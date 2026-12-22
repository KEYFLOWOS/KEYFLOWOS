import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger, Inject, Optional, forwardRef } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CANONICAL_MODULES, LEVEL_RANK, ROLE_DEFAULT_SCOPES, rankOf, type CanonicalModule } from '../../core/authority/module-vocabulary';
import { visibilityClause } from '../crm/crm-permissions.helper';
import { activityPrefilter, readVisibleActivityPage, type TimelineViewer } from '../timeline/timeline-visibility';
import { CashPositionService } from '../finance/cash-position.service';
import { AiUsageService } from './ai-usage.service';
import { StrategicIntelligenceService } from './strategic-intelligence.service';
import { BlueprintService } from '../blueprint/blueprint.service';
import { AiAdvisorModelingDelegate, type AiAdvisorModelingHost } from './delegates/ai-advisor-modeling.delegate';

/**
 * W11-AI-SIMULATE-VIEWER (owner rulings D-63, D-100; timeline-scope TS-13g): the modules an OWNER on
 * role defaults reads, i.e. every canonical module but connect, which is 'none' for every role by
 * decision (module-vocabulary.ts). A viewer who reads at least these, reads the rows of unmapped modules
 * and whom visibilityClause does not restrict (the OWNER, a SUPER_ADMIN) is withheld no figure and no
 * contact of getBusinessContext, so their simulation keeps those parts whole (viewerBusinessContext).
 * The timeline rule still withholds Activity rows from such a viewer: from the OWNER, a connect row and a
 * D-115 withheld row filed from connect (review SEC-W11SV-1, D-63, D-115), so their recentActivities are
 * the rows the rule serves them (visibleActivityPage), not getBusinessContext's raw rows.
 */
const OWNER_DEFAULT_READS: readonly CanonicalModule[] = CANONICAL_MODULES.filter(
  (module) => rankOf(ROLE_DEFAULT_SCOPES.OWNER[module]) >= LEVEL_RANK.read,
);

/** What the advisor's viewer rule lets a member read of the business context (advisorReads). */
interface AdvisorReads {
  readonly readsRevenue: boolean;
  readonly readsExpenses: boolean;
  readonly readsCrm: boolean;
  readonly readsBookings: boolean;
  /** The momentum score mixes payment, invoice, contact and booking signals (D-100). */
  readonly readsMomentum: boolean;
  /** With crm read, the CRM list rule (visibilityClause, M7) that bounds the contacts; null when unbounded. */
  readonly contactClause: Prisma.ContactWhereInput | null;
}

@Injectable()
export class AiAdvisorService {
  private readonly logger = new Logger(AiAdvisorService.name);

  private readonly cashPosition: CashPositionService;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
    @Inject(forwardRef(() => StrategicIntelligenceService)) private readonly strategic: StrategicIntelligenceService,
    @Inject(BlueprintService) private readonly blueprint: BlueprintService,
    @Optional() @Inject(CashPositionService) cashPosition?: CashPositionService | null,
  ) {
    this.cashPosition =
      cashPosition && typeof cashPosition.getCashPosition === 'function'
        ? cashPosition
        : new CashPositionService(prisma);
  }

  private _modelingDelegate?: AiAdvisorModelingDelegate;
  private get modelingDelegate(): AiAdvisorModelingDelegate {
    return (this._modelingDelegate ??= new AiAdvisorModelingDelegate(this as unknown as AiAdvisorModelingHost));
  }

  async getBusinessContext(businessId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);

    const [
      business,
      contactCount,
      recentContacts,
      invoices,
      paidInvoices,
      outstandingInvoices,
      overdueInvoices,
      upcomingBookings,
      completedBookingsThisMonth,
      expensesThisMonth,
      expensesByCategory,
      recentActivities,
      recentBookings,
      recentPayments,
    ] = await Promise.all([
      this.prisma.client.business.findUnique({
        where: { id: businessId },
        select: {
          name: true,
          industry: true,
          archetype: true,
          revenueModel: true,
          currency: true,
          tagline: true,
          description: true,
        },
      }),
      this.prisma.client.contact.count({
        where: { businessId, deletedAt: null },
      }),
      this.prisma.client.contact.findMany({
        where: { businessId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { firstName: true, lastName: true, status: true, createdAt: true },
      }),
      this.prisma.client.invoice.findMany({
        where: { businessId, deletedAt: null },
        select: { total: true, status: true, dueDate: true, paidAt: true },
      }),
      this.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, status: 'PAID' },
        _sum: { total: true },
      }),
      this.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, status: { in: ['SENT', 'DRAFT'] } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.client.invoice.count({
        where: {
          businessId,
          deletedAt: null,
          status: { in: ['SENT', 'DRAFT'] },
          dueDate: { lt: now },
        },
      }),
      this.prisma.client.booking.findMany({
        where: {
          businessId,
          deletedAt: null,
          startTime: { gte: now },
          status: { in: ['PENDING', 'CONFIRMED'] },
        },
        orderBy: { startTime: 'asc' },
        take: 5,
        select: { startTime: true, status: true },
      }),
      this.prisma.client.booking.count({
        where: {
          businessId,
          deletedAt: null,
          status: 'COMPLETED',
          startTime: { gte: startOfMonth },
        },
      }),
      this.prisma.client.expense.aggregate({
        where: {
          businessId,
          deletedAt: null,
          date: { gte: startOfMonth },
        },
        _sum: { amount: true },
      }),
      this.prisma.client.expense.groupBy({
        by: ['categoryId'],
        where: {
          businessId,
          deletedAt: null,
          date: { gte: startOfMonth },
        },
        _sum: { amount: true },
      }),
      this.prisma.client.activity.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { module: true, action: true, title: true, createdAt: true },
      }),
      this.prisma.client.booking.count({
        where: {
          businessId,
          deletedAt: null,
          createdAt: { gte: yesterday },
        },
      }),
      this.prisma.client.invoice.count({
        where: {
          businessId,
          deletedAt: null,
          status: 'PAID',
          paidAt: { gte: yesterday },
        },
      }),
    ]);

    const totalRevenue = Number(paidInvoices._sum.total ?? 0);
    const outstandingAmount = Number(outstandingInvoices._sum.total ?? 0);
    const outstandingCount = outstandingInvoices._count ?? 0;
    const totalExpensesThisMonth = Number(expensesThisMonth._sum.amount ?? 0);

    const signals = [
      recentBookings > 0 ? 1 : 0,
      recentPayments > 0 ? 1 : 0,
      contactCount > 10 ? 1 : 0,
      recentActivities.length > 3 ? 1 : 0,
      overdueInvoices === 0 ? 1 : 0,
    ];
    const momentumScore = Math.round((signals.reduce((a, b) => a + b, 0) / signals.length) * 100);

    return {
      business,
      contacts: {
        total: contactCount,
        recent: recentContacts,
      },
      invoices: {
        totalRevenue,
        outstandingAmount,
        outstandingCount,
        overdueCount: overdueInvoices,
      },
      bookings: {
        upcoming: upcomingBookings,
        completedThisMonth: completedBookingsThisMonth,
      },
      expenses: {
        totalThisMonth: totalExpensesThisMonth,
        byCategory: expensesByCategory,
      },
      recentActivities,
      momentumScore,
    };
  }

  /**
   * W10-ADVISOR-TIMELINE (review SEC-W9TO-2; owner ruling D-63, with D-100 for the money signals;
   * timeline-scope TS-13e): POST ai/chat built the system prompt from the business's ten newest
   * Activity titles and every figure for any member. With a `viewer` (the member who asks) each part
   * now follows what that member reads (filtered, not refused), as generateDailyBriefing does:
   *   - recent activity: the ten newest rows the timeline rule serves them (canReadActivityRow and
   *     contact visibility), the page filled past the rows withheld (readVisibleActivityPage);
   *   - revenue collected, outstanding and overdue, and the genome's monthly revenue target: revenue
   *     read; expenses: expenses read; bookings: bookings read;
   *   - the contact count: crm read, the contacts the member may list (visibilityClause, M7);
   *   - the momentum score (payment, invoice, contact and booking signals): revenue, crm and bookings
   *     read, in the prompt and in the answer's context (null otherwise).
   * With no viewer the prompt is the business's whole prompt, as before; the OWNER's is the same.
   */
  async chat(
    businessId: string,
    message: string,
    conversationHistory?: Array<{ role: string; content: string }>,
    viewer?: TimelineViewer,
  ) {
    const context = await this.getBusinessContext(businessId);
    const businessName = context.business?.name ?? 'your business';

    const { readsRevenue, readsExpenses, readsCrm, readsBookings, readsMomentum, contactClause } = this.advisorReads(viewer);
    const [contactTotal, recentTitles] = await Promise.all([
      contactClause
        ? this.prisma.client.contact.count({
            where: { businessId, deletedAt: null, AND: [contactClause] },
          })
        : context.contacts.total,
      viewer ? this.visibleActivityTitles(viewer) : context.recentActivities.map((a) => a.title),
    ]);

    const blueprintContext = await this.blueprint.getBlueprintContext(businessId).catch((err) => {
      this.logger.warn(`Failed to load blueprint context for advisor chat: ${(err as Error).message}`);
      return null;
    });

    const blueprintSnapshot = blueprintContext
      ? [
          `Business Genome completeness: ${blueprintContext.completeness}%`,
          blueprintContext.summary ? `Summary: ${blueprintContext.summary}` : null,
          blueprintContext.identity.mission ? `Mission: ${blueprintContext.identity.mission}` : null,
          blueprintContext.goals.northStar ? `North star: ${blueprintContext.goals.northStar}` : null,
          blueprintContext.customerModel.idealCustomer ? `Ideal customer: ${blueprintContext.customerModel.idealCustomer}` : null,
          blueprintContext.brand.voice ? `Brand voice: ${blueprintContext.brand.voice}` : null,
          blueprintContext.brand.tone ? `Brand tone: ${blueprintContext.brand.tone}` : null,
          blueprintContext.constraints.riskTolerance ? `Risk tolerance: ${blueprintContext.constraints.riskTolerance}` : null,
          readsRevenue && blueprintContext.financials.monthlyTarget ? `Monthly revenue target: $${blueprintContext.financials.monthlyTarget.toLocaleString()}` : null,
        ].filter(Boolean)
      : [];

    // W10-ADVISOR-TIMELINE (D-63, D-100): only the figures and rows this viewer reads.
    const contextSnapshot = [
      `Business: ${businessName}`,
      context.business?.industry ? `Industry: ${context.business.industry}` : null,
      context.business?.archetype ? `Archetype: ${context.business.archetype}` : null,
      context.business?.revenueModel ? `Revenue Model: ${context.business.revenueModel}` : null,
      readsCrm ? `Contacts: ${contactTotal} total` : null,
      readsRevenue ? `Revenue: $${context.invoices.totalRevenue.toLocaleString()} TTD collected` : null,
      readsRevenue ? `Outstanding: $${context.invoices.outstandingAmount.toLocaleString()} TTD (${context.invoices.outstandingCount} invoices, ${context.invoices.overdueCount} overdue)` : null,
      readsBookings ? `Bookings: ${context.bookings.upcoming.length} upcoming, ${context.bookings.completedThisMonth} completed this month` : null,
      readsExpenses ? `Expenses this month: $${context.expenses.totalThisMonth.toLocaleString()} TTD` : null,
      readsMomentum ? `Momentum Score: ${context.momentumScore}/100` : null,
      `Recent Activity: ${recentTitles.join('; ')}`,
      ...(blueprintSnapshot.length > 0 ? ['', 'BUSINESS GENOME:', ...blueprintSnapshot] : []),
    ]
      .filter(Boolean)
      .join('\n');

    const onboardingDirective = blueprintContext && blueprintContext.completeness < 100
      ? `\n\nONBOARDING DIRECTIVE: The Business Genome is only ${blueprintContext.completeness}% complete. Until it reaches 100%, one of your priorities is to help the user fill missing sections. When the user is open to it, asks a general question, or shares a relevant fact, ask ONE concise follow-up question at a time to fill the next missing section. Work in this order: identity, operatingModel, constraints, goals, brand, customerModel, financials, workflowModel, aiPreferences. When the user shares a blueprint fact, tell them you've noted it. Never ask for passwords, API keys, or bank details.`
      : '';

    const systemPrompt = `You are KeyFlow, a friendly AI business partner for ${businessName}. You know their business inside and out, and you're genuinely invested in helping them grow.\n\n${contextSnapshot}${onboardingDirective}\n\nHelp them make better decisions, analyze their data, suggest strategies, and answer any questions. Be warm, encouraging, and actionable. Celebrate their wins. Use TTD currency where relevant. Keep responses under 300 words but never at the expense of sounding human. When you write content, match the brand voice and tone described in the Business Genome.`;

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: systemPrompt },
    ];

    if (conversationHistory?.length) {
      for (const msg of conversationHistory) {
        messages.push({
          role: msg.role as 'user' | 'assistant',
          content: msg.content,
        });
      }
    }

    messages.push({ role: 'user', content: message });

    try {
      const result = await this.aiUsage.callAi({
        businessId,
        feature: 'chat',
        messages,
        maxTokens: 500,
        temperature: 0.7,
        outputCategory: 'general',
      });

      return {
        reply: result.content || 'I was unable to generate a response. Please try again.',
        context: {
          // W10-ADVISOR-TIMELINE (D-100): the momentum score is a money signal, withheld as in the prompt.
          momentumScore: readsMomentum ? context.momentumScore : null,
          businessName,
        },
        usage: result.usage,
      };
    } catch (error: any) {
      this.logger.error(`AI chat error: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * W7-BRIEFINGS-REST (review SEC-W6BS-1; owner ruling D-63, as W5-BRIEFING-SCOPE and
   * W6-BRIEFINGS-SCOPE applied it to the morning and end-of-day briefings): GET ai/briefing answered
   * every member the month's cashFlow {revenue, expenses, net} and built the model's prompt from every
   * recent Activity title and every figure of the business. With a `viewer` (the member who asks) each
   * part now follows what that member reads (filtered, not refused):
   *   - yesterday's activity: the rows the timeline rule serves them (canReadActivityRow and contact
   *     visibility, filterVisibleActivity), newest first, the page filled as /events fills it
   *     (readVisibleActivityPage);
   *   - revenue, the overdue invoices and the strategic dashboard's invoice and quote figures: revenue
   *     figures, withheld (0, or the line left out) from a member without revenue read; expenses need
   *     expenses read (the module EXPENSE rows map to); net needs both;
   *   - upcoming bookings and the utilization rate: bookings read; active projects: projects read;
   *   - stale leads: the leads the member may list (crm read and the CRM list rule, visibilityClause
   *     M7); the dashboard's own stale-lead count (every lead) only to a member visibilityClause does
   *     not restrict;
   *   - the momentum score (a mix of payment, invoice, contact and booking signals): to a member who
   *     reads revenue, crm and bookings.
   * The answer's cashFlow is the figures served, whatever the model writes back. With no viewer (a
   * system caller) the briefing is the business's whole briefing, as before.
   */
  async generateDailyBriefing(businessId: string, viewer?: TimelineViewer) {
    const context = await this.getBusinessContext(businessId);
    const businessName = context.business?.name ?? 'your business';

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const yday = new Date(now);
    yday.setDate(yday.getDate() - 1);

    const reads = (module: CanonicalModule) => !viewer || viewer.readable.has(module);
    const readsRevenue = reads('revenue');
    const readsExpenses = reads('expenses');
    const readsCrm = reads('crm');
    const readsBookings = reads('bookings');
    const readsProjects = reads('projects');
    const leadClause = viewer && readsCrm ? visibilityClause(viewer.crmAccess, viewer.userId) : null;

    const [revenueThisMonth, staleLeads, strategicDashboard, yesterdaysTitles] = await Promise.all([
      readsRevenue
        ? this.prisma.client.invoice.aggregate({
            where: {
              businessId,
              deletedAt: null,
              status: 'PAID',
              paidAt: { gte: startOfMonth },
            },
            _sum: { total: true },
          })
        : null,
      readsCrm
        ? this.prisma.client.contact.count({
            where: {
              businessId,
              deletedAt: null,
              status: 'LEAD',
              updatedAt: { lt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) },
              ...(leadClause ? { AND: [leadClause as Prisma.ContactWhereInput] } : {}),
            },
          })
        : 0,
      this.strategic.getStrategicDashboard(businessId).catch((err) => {
        this.logger.warn('Strategic dashboard unavailable for briefing', (err as Error).message);
        return null;
      }),
      viewer
        ? this.visibleActivityTitles(viewer, yday)
        : context.recentActivities.filter((a) => new Date(a.createdAt) >= yday).map((a) => a.title),
    ]);

    const revenue = Number(revenueThisMonth?._sum.total ?? 0);
    const expenses = readsExpenses ? context.expenses.totalThisMonth : 0;
    const net = readsRevenue && readsExpenses ? revenue - expenses : 0;
    const upcomingBookings = readsBookings ? context.bookings.upcoming.length : 0;
    const overdueInvoices = readsRevenue ? context.invoices.overdueCount : 0;

    let strategicBlock = '';
    if (strategicDashboard) {
      const lines = [
        readsRevenue ? `- Overdue invoices: ${strategicDashboard.overdueInvoices} ($${strategicDashboard.overdueAmount.toLocaleString()} at risk)` : null,
        readsRevenue ? `- Pending quotes: ${strategicDashboard.pendingQuotes} (potential $${strategicDashboard.pendingQuoteValue.toLocaleString()})` : null,
        readsCrm && !leadClause ? `- Stale leads to re-engage: ${strategicDashboard.staleLeads}` : null,
        readsProjects ? `- Active projects: ${strategicDashboard.activeProjects} (${strategicDashboard.overdueTaskCount} overdue tasks)` : null,
        readsBookings ? `- Utilization rate: ${strategicDashboard.utilizationRate.toFixed(0)}%` : null,
      ].filter(Boolean);
      if (lines.length > 0) {
        strategicBlock = `

Strategic Intelligence:
${lines.join('\n')}`;
      }
    }
    const momentumLine = readsRevenue && readsCrm && readsBookings ? `\n\nMomentum Score: ${context.momentumScore}/100` : '';

    const briefingPrompt = `Generate a morning business briefing for ${businessName}. Here is the current data:

Yesterday's activity: ${yesterdaysTitles.join(', ') || 'No activity recorded'}

Today's priorities:
- ${upcomingBookings} upcoming bookings
- ${overdueInvoices} overdue invoices
- ${staleLeads} stale leads (no activity in 7+ days)

Cash flow this month:
- Revenue: $${revenue.toLocaleString()} TTD
- Expenses: $${expenses.toLocaleString()} TTD
- Net: $${net.toLocaleString()} TTD${momentumLine}${strategicBlock}

Include strategic insights in your briefing: highlight the top risk, top opportunity, and a revenue action for the day.

Respond ONLY with valid JSON in this exact format (no markdown, no code fences):
{"summary":"...","highlights":["..."],"priorities":["..."],"cashFlow":{"revenue":${revenue},"expenses":${expenses},"net":${net}},"suggestion":"...","strategicInsights":{"topRisk":"...","topOpportunity":"...","revenueAction":"..."}}`;

    try {
      const result = await this.aiUsage.callAi({
        businessId,
        feature: 'briefing',
        messages: [
          {
            role: 'system',
            content: `You are KeyFlow, an AI business advisor for ${businessName}. Generate concise daily briefings. Always respond with valid JSON only.`,
          },
          { role: 'user', content: briefingPrompt },
        ],
        maxTokens: 600,
        temperature: 0.5,
        outputCategory: 'briefings',
      });

      try {
        const parsed = JSON.parse(result.content);
        // W7-BRIEFINGS-REST (D-63): the cashFlow served is the figures this viewer reads, whatever the model wrote.
        return viewer ? { ...parsed, cashFlow: { revenue, expenses, net }, usage: result.usage } : { ...parsed, usage: result.usage };
      } catch (__nfErr) { logNonFatalError('ai-advisor.service', __nfErr);
        return {
          summary: result.content,
          highlights: [],
          priorities: [
            upcomingBookings > 0 ? `${upcomingBookings} upcoming bookings to prepare for` : null,
            overdueInvoices > 0 ? `${overdueInvoices} overdue invoices need follow-up` : null,
            staleLeads > 0 ? `${staleLeads} stale leads to re-engage` : null,
          ].filter(Boolean),
          cashFlow: { revenue, expenses, net },
          suggestion: 'Review your overdue invoices and follow up with clients today.',
          usage: result.usage,
        };
      }
    } catch (error: any) {
      this.logger.error(`AI briefing error: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * W7-BRIEFINGS-REST (D-63): the titles of the business's Activity rows (since `since`, when given)
   * that the timeline rule serves `viewer`, newest first, up to the ten the briefing and the chat name
   * (as GET ai/briefing and POST ai/chat named the ten newest rows before; W10-ADVISOR-TIMELINE reads
   * the chat's through here with no `since`): the rows of visibleActivityPage.
   */
  private async visibleActivityTitles(viewer: TimelineViewer, since?: Date): Promise<string[]> {
    const rows = await this.visibleActivityPage(viewer, since);
    return rows.map((row) => row.title);
  }

  /**
   * W7-BRIEFINGS-REST (D-63), the rows themselves since W11-AI-SIMULATE-VIEWER review SEC-W11SV-1 (D-63,
   * D-115): the business's Activity rows (since `since`, when given) that the timeline rule serves
   * `viewer`, newest first, up to ten: the database prefilter first, then each row judged by
   * filterVisibleActivity, the page filled past rows the viewer may not read (readVisibleActivityPage).
   * Each row carries the fields the rule reads and getBusinessContext's recentActivities fields (module,
   * action, title, createdAt).
   */
  private async visibleActivityPage(viewer: TimelineViewer, since?: Date) {
    const prefilter = activityPrefilter(viewer);
    const where = {
      businessId: viewer.businessId,
      ...(since ? { createdAt: { gte: since } } : {}),
      ...(prefilter.length ? { AND: prefilter } : {}),
    };
    return readVisibleActivityPage(this.prisma, viewer, 10, (skip, take) =>
      this.prisma.client.activity.findMany({
        where,
        select: {
          title: true,
          module: true,
          category: true,
          contactId: true,
          entityType: true,
          entityId: true,
          revenueImpact: true,
          action: true,
          type: true,
          data: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
    );
  }

  /**
   * W10-ADVISOR-TIMELINE (D-63, D-100), shared since W11-AI-SIMULATE-VIEWER: the advisor's viewer rule,
   * what POST ai/chat and POST ai/simulate let `viewer` read of the business context. A part is read when
   * the viewer reads its module (reads(module) = viewer.readable.has(module)): the invoice figures need
   * revenue read, expenses expenses read, bookings bookings read, the contacts crm read (bounded by
   * visibilityClause, M7), the momentum score revenue, crm and bookings read. No viewer (a system caller)
   * reads everything, unbounded.
   */
  private advisorReads(viewer?: TimelineViewer): AdvisorReads {
    const reads = (module: CanonicalModule) => !viewer || viewer.readable.has(module);
    const readsRevenue = reads('revenue');
    const readsExpenses = reads('expenses');
    const readsCrm = reads('crm');
    const readsBookings = reads('bookings');
    const clause = viewer && readsCrm ? visibilityClause(viewer.crmAccess, viewer.userId) : null;
    return {
      readsRevenue,
      readsExpenses,
      readsCrm,
      readsBookings,
      readsMomentum: readsRevenue && readsCrm && readsBookings,
      contactClause: clause ? (clause as Prisma.ContactWhereInput) : null,
    };
  }

  /**
   * W11-AI-SIMULATE-VIEWER (review SEC-W10AT-3; owner rulings D-63, D-100; timeline-scope TS-13g): the
   * business context POST ai/simulate puts in the model's prompt for `viewer`, the member who asks, by
   * the chat's viewer rule (advisorReads). A part the viewer does not read is left out, not zeroed:
   *   - business: always (the profile the chat names too);
   *   - contacts: with crm read, the count and the five newest over the contacts the viewer may open
   *     (getBusinessContext's reads AND visibilityClause);
   *   - invoices: revenue read; expenses: expenses read; bookings: bookings read;
   *   - momentumScore: revenue, crm and bookings read, as the chat's;
   *   - recentActivities: the titles of the ten newest rows the timeline rule serves the viewer
   *     (visibleActivityTitles), as the chat names them.
   * A viewer the rule withholds no figure and no contact from (OWNER_DEFAULT_READS read, unmapped rows
   * read, no visibilityClause: the OWNER, a SUPER_ADMIN) gets getBusinessContext's parts unchanged but
   * recentActivities. Review SEC-W11SV-1 (D-63, D-115): the timeline rule, and so the OWNER's own feed
   * and chat, still withholds from the OWNER a connect row (connect is 'none' for every role) and a D-115
   * withheld row filed from connect (data.d115.module), which getBusinessContext's raw ten newest rows
   * carry. So recentActivities are the ten newest rows the rule serves the viewer (visibleActivityPage,
   * filled past the withheld ones) with getBusinessContext's fields: the OWNER's prompt is the business's
   * whole prompt, as before, whenever none of the ten newest rows is withheld from the OWNER (rows that
   * share a createdAt are ordered by id, where getBusinessContext leaves their order open).
   */
  private async viewerBusinessContext(businessId: string, viewer: TimelineViewer) {
    const unrestricted =
      viewer.readsUnmapped &&
      OWNER_DEFAULT_READS.every((module) => viewer.readable.has(module)) &&
      visibilityClause(viewer.crmAccess, viewer.userId) === null;
    if (unrestricted) {
      const [whole, served] = await Promise.all([this.getBusinessContext(businessId), this.visibleActivityPage(viewer)]);
      return {
        ...whole,
        recentActivities: served.map(({ module, action, title, createdAt }) => ({ module, action, title, createdAt })),
      };
    }

    const context = await this.getBusinessContext(businessId);
    const read = this.advisorReads(viewer);
    const clause = read.contactClause;
    const [contacts, recentActivities] = await Promise.all([
      !read.readsCrm
        ? null
        : clause
          ? Promise.all([
              this.prisma.client.contact.count({
                where: { businessId, deletedAt: null, AND: [clause] },
              }),
              this.prisma.client.contact.findMany({
                where: { businessId, deletedAt: null, AND: [clause] },
                orderBy: { createdAt: 'desc' },
                take: 5,
                select: { firstName: true, lastName: true, status: true, createdAt: true },
              }),
            ]).then(([total, recent]) => ({ total, recent }))
          : context.contacts,
      this.visibleActivityTitles(viewer),
    ]);

    return {
      business: context.business,
      ...(contacts ? { contacts } : {}),
      ...(read.readsRevenue ? { invoices: context.invoices } : {}),
      ...(read.readsBookings ? { bookings: context.bookings } : {}),
      ...(read.readsExpenses ? { expenses: context.expenses } : {}),
      recentActivities,
      ...(read.readsMomentum ? { momentumScore: context.momentumScore } : {}),
    };
  }

  async predictCashFlow(businessId: string, days = 30) {
    return this.modelingDelegate.predictCashFlow(businessId, days);
  }

  /**
   * W11-AI-SIMULATE-VIEWER (review SEC-W10AT-3; owner rulings D-63, D-100; timeline-scope TS-13g): the
   * prompt carried JSON.stringify(getBusinessContext) for any member (the five newest contacts whatever
   * their visibility, every figure, the ten newest Activity titles unfiltered). With a `viewer` (the
   * member who asks) it carries only what they read (viewerBusinessContext, the chat's rule): filtered,
   * not refused. With no viewer the context is the business's whole context, as before; the OWNER's is
   * the same but for the Activity rows the timeline rule withholds from the OWNER (a connect row, a D-115
   * row filed from connect; review SEC-W11SV-1, D-63, D-115), as the OWNER's chat and feed leave them out.
   * The 'simulation' feature, its cost accounting and the answer's shape are unchanged.
   */
  async simulateScenario(businessId: string, scenario: string, variables?: Record<string, any>, viewer?: TimelineViewer) {
    return this.modelingDelegate.simulateScenario(businessId, scenario, variables, viewer);
  }

  async scoreSEO(page: { title?: string; description?: string; content?: string; url?: string }) {
    return this.modelingDelegate.scoreSEO(page);
  }

  async generateBusinessModel(
    businessId: string,
    intake: {
      businessIdea: string;
      targetMarket?: string;
      valueProposition?: string;
      revenueModel?: string;
      goals?: string;
      stage?: string;
      challenges?: string;
      budget?: string;
      timeline?: string;
      teamSize?: string;
      location?: string;
      legalStructure?: string;
      industry?: string;
      problemSolved?: string;
      assets?: string;
      competitiveContext?: string;
      interactionMode?: string;
    },
  ) {
    return this.modelingDelegate.generateBusinessModel(businessId, intake);
  }

  private getInteractionModeDirective(mode: string): string {
    const modes: Record<string, string> = {
      founder: `INTERACTION MODE: FOUNDER MODE
Focus on shaping ideas and early-stage business design. Emphasize opportunity discovery, concept validation, market-founder fit, and practical first steps. Balance ambition with pragmatism. Make the vision concrete and executable.`,
      executive: `INTERACTION MODE: EXECUTIVE MODE
Condense findings into high-level, decision-grade summaries. Lead with strategic implications and business impact. Use data-driven framing. Focus on ROI, competitive positioning, and resource allocation. Be concise and authoritative.`,
      operator: `INTERACTION MODE: OPERATOR MODE
Turn plans into practical systems and workflows. Emphasize SOPs, process design, staffing logic, vendor management, quality control, and daily operations. Make everything implementable with clear ownership and timelines.`,
      analyst: `INTERACTION MODE: ANALYST MODE
Provide detailed diagnosis, business intelligence, and rigorous evaluation. Use frameworks extensively (Five Forces, Unit Economics, Scenario Analysis). Challenge assumptions. Provide evidence-based reasoning and quantitative analysis.`,
      investor: `INTERACTION MODE: INVESTOR MODE
Frame outputs around business attractiveness, risk, scalability, and quality. Focus on unit economics, market size, defensibility, team capability, and exit potential. Be critical and honest about weaknesses.`,
      compliance: `INTERACTION MODE: COMPLIANCE-AWARE MODE
Highlight regulation, policy, governance, and legal-review areas. Emphasize risk mitigation, regulatory obligations, data protection, employment law, and industry-specific compliance. Flag every area requiring professional legal review.`,
      builder: `INTERACTION MODE: BUILDER MODE
Create comprehensive operational, documentation, and implementation systems. Generate detailed SOPs, process maps, checklists, and review protocols. Focus on building the complete operational infrastructure.`,
    };
    return modes[mode.toLowerCase()] || modes.founder;
  }
}
