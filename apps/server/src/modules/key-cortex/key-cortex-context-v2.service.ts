import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { InvoiceStatus } from '@prisma/client';
import { buildDbMemoryClassPreFilter, buildDbNonSecretPreFilter, fetchProjectedBatch, filterOutSecretRows, getMemoryClassReadMode, projectTemporalMemoryRowsForReader, type MemoryReaderContext } from './memory-class-read-projection';
import type { TemporalEventProvenance } from '../ai/memory-classification';
import { KeyCortexContextDomainsDelegate, type KeyCortexContextDomainsHost } from './delegates/key-cortex-context-domains.delegate';
import { KeyCortexContextFormatDelegate, type KeyCortexContextFormatHost } from './delegates/key-cortex-context-format.delegate';

/* ─────────────────────────── Types ─────────────────────────── */

export interface CrmContext {
  totalContacts: number;
  newLeadsThisWeek: number;
  hotLeads: Array<{
    id: string;
    name: string;
    email: string;
    score: number;
    lastActivity: Date;
    stage: string;
  }>;
  overdueTasks: Array<{
    id: string;
    title: string;
    contactName: string;
    dueDate: Date;
    priority: string;
  }>;
  recentActivity: Array<{
    type: string;
    description: string;
    timestamp: Date;
    contactName: string;
  }>;
  leadStages: Record<string, number>;
  conversionRateThisMonth: number;
}

export interface CommerceContext {
  revenueThisMonth: number;
  revenueThisWeek: number;
  revenueToday: number;
  outstandingInvoices: {
    count: number;
    total: number;
    overdue: number;
    overdueTotal: number;
    invoices: Array<{
      id: string;
      contactName: string;
      amount: number;
      dueDate: Date;
      status: string;
      daysOverdue: number;
    }>;
  };
  recentPayments: Array<{
    id: string;
    contactName: string;
    amount: number;
    date: Date;
    method: string;
  }>;
  topProducts: Array<{
    id: string;
    name: string;
    totalSold: number;
    revenue: number;
  }>;
  collectionRate: number;
  averageInvoiceValue: number;
  totalInvoicesThisMonth: number;
}

export interface BookingsContext {
  upcomingAppointments: Array<{
    id: string;
    contactName: string;
    service: string;
    date: Date;
    duration: number;
    status: string;
  }>;
  todayBookings: {
    count: number;
    completed: number;
    remaining: number;
    totalValue: number;
  };
  completionRate: number;
  noShows: {
    thisWeek: number;
    thisMonth: number;
    rate: number;
  };
  availabilityToday: number;
  busiestDayThisWeek: string;
}

export interface CommunicationsContext {
  messagesSentThisWeek: number;
  messagesReceivedThisWeek: number;
  activeCampaigns: Array<{
    id: string;
    name: string;
    status: string;
    sent: number;
    opened: number;
    clicked: number;
    openRate: number;
    clickRate: number;
  }>;
  responseRates: {
    overall: number;
    byChannel: Record<string, number>;
  };
  recentConversations: number;
}

export interface AutopilotContext {
  activeTasks: Array<{
    id: string;
    title: string;
    status: string;
    assignee: string;
    priority: string;
    dueDate: Date;
  }>;
  delegationLoopStatus: {
    active: boolean;
    tasksDelegatedToday: number;
    tasksCompletedToday: number;
    efficiency: number;
  };
  automationRate: number;
  pendingApprovals: number;
  workflowsRunning: number;
}

export interface TemporalContext {
  recentMemories: Array<{
    id: string;
    content: string;
    type: string;
    importance: number;
    createdAt: Date;
  }>;
  patternsDetected: Array<{
    pattern: string;
    frequency: number;
    confidence: number;
    firstSeen: Date;
    lastSeen: Date;
  }>;
  contextWindow: number;
}

export interface InboxContext {
  unreadThreads: number;
  unreadMessages: number;
  urgentMessages: Array<{
    id: string;
    subject: string;
    sender: string;
    preview: string;
    receivedAt: Date;
    priority: string;
  }>;
  aiSummary: string;
  threadsRequiringAction: number;
  avgResponseTime: number;
}

export interface GenomeContext {
  dnaScores: Record<string, number>;
  currentStage: string;
  stageProgress: number;
  readinessScore: number;
  growthTrajectory: string;
  recommendations: string[];
  lastAssessment: Date;
}

export interface DeviceContext {
  recentCaptures: Array<{
    id: string;
    mediaType: string;
    detectedType: string | null;
    status: string;
    createdAt: Date;
    publicUrl?: string | null;
  }>;
  pendingCaptures: number;
  highConfidenceContacts: Array<{
    id: string;
    entityType: string;
    proposedData: Record<string, unknown>;
    matchConfidence: number | null;
  }>;
  linkedCommandItems: Array<{
    id: string;
    title: string;
    category: string;
    status: string;
  }>;
}

export interface FullBusinessContext {
  businessId: string;
  timestamp: Date;
  crm: CrmContext;
  commerce: CommerceContext;
  bookings: BookingsContext;
  communications: CommunicationsContext;
  autopilot: AutopilotContext;
  temporal: TemporalContext;
  inbox: InboxContext;
  genome: GenomeContext;
  device: DeviceContext;
  summary: {
    totalRevenueOutstanding: number;
    totalActiveTasks: number;
    totalUnreadMessages: number;
    healthScore: number;
    alerts: string[];
  };
}

export interface ContextDiff {
  businessId: string;
  since: Date;
  changes: Array<{
    module: string;
    type: 'added' | 'updated' | 'removed';
    description: string;
    severity: 'info' | 'warning' | 'critical';
    timestamp: Date;
  }>;
  summary: string;
  newLeads: number;
  newPayments: number;
  newTasks: number;
  newMessages: number;
  alertsTriggered: number;
}

/**
 * Contact has no `name` column. Every caller that shows one selects the same
 * trio — displayName, firstName, lastName — so the fallback order is written
 * once here rather than at each of the six sites that needed it.
 */
export function contactDisplayName(c: { displayName?: string | null; firstName?: string | null; lastName?: string | null } | null | undefined): string {
  if (!c) return 'Unknown';
  const full = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
  return c.displayName?.trim() || full || 'Unknown';
}

/* ─────────────────────────── Service ─────────────────────────── */

@Injectable()
export class KeyCortexContextV2Service {
  private readonly logger = new Logger(KeyCortexContextV2Service.name);

  private readonly CACHE_TTL = 120;

 // 2 minutes

  // Six services used to be injected here and none of them was ever called —
  // crm, commerce, bookings and autopilot were already dead; temporal and inbox
  // became dead when the calls to their non-existent methods were replaced with
  // real queries. This service reads Prisma directly and always has.
  //
  // They are not free. Each was an edge in the module graph, and this module is
  // one of the four cycles that made the server fail to boot on 2026-08-09.
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private _domainsDelegate?: KeyCortexContextDomainsDelegate;
  private get domainsDelegate(): KeyCortexContextDomainsDelegate {
    return (this._domainsDelegate ??= new KeyCortexContextDomainsDelegate(this as unknown as KeyCortexContextDomainsHost));
  }

  private _formatDelegate?: KeyCortexContextFormatDelegate;
  private get formatDelegate(): KeyCortexContextFormatDelegate {
    return (this._formatDelegate ??= new KeyCortexContextFormatDelegate(this as unknown as KeyCortexContextFormatHost));
  }

  /* ─────── Full Context Assembly ─────── */

  async getFullContext(
    businessId: string,
    readerContext?: MemoryReaderContext,
  ): Promise<FullBusinessContext> {
    const cacheKey = `key_cortex:context:${businessId}`;
    try {
      const cached = await this.redis.get(cacheKey);
      if (cached) {
        this.logger.debug(`[getFullContext] Cache hit for ${businessId}`);
        const parsed = JSON.parse(cached) as FullBusinessContext;
        if (readerContext) {
          // MEM-CLASS-READ (R1 Blocker 4): never serve another reader's cached temporalContext across readers.
          const temporal = await this.getTemporalContext(businessId, readerContext);
          return { ...parsed, temporal };
        }
        return parsed;
      }
    } catch (__nfErr) { logNonFatalError('key-cortex-context-v2.service', __nfErr);
      // ignore cache errors, proceed to fetch fresh data
    }

    this.logger.log(`[getFullContext] Assembling full context for ${businessId}`);
    const start = Date.now();

    const results = await Promise.allSettled([
      this.getCrmContext(businessId),
      this.getCommerceContext(businessId),
      this.getBookingsContext(businessId),
      this.getCommunicationsContext(businessId),
      this.getAutopilotContext(businessId),
      this.getTemporalContext(businessId, readerContext),
      this.getInboxContext(businessId),
      this.getGenomeContext(businessId),
      this.getDeviceContext(businessId),
    ]);

    const contexts = results.map((r: any) => r.status === 'fulfilled' ? r.value : null);
    const [
      crmCtx,
      commerceCtx,
      bookingsCtx,
      communicationsCtx,
      autopilotCtx,
      temporalCtx,
      inboxCtx,
      genomeCtx,
      deviceCtx,
    ] = contexts;

    const crm = (crmCtx ?? this.emptyCrmContext()) as CrmContext;
    const commerce = (commerceCtx ?? this.emptyCommerceContext()) as CommerceContext;
    const bookings = (bookingsCtx ?? this.emptyBookingsContext()) as BookingsContext;
    const communications = (communicationsCtx ?? this.emptyCommunicationsContext()) as CommunicationsContext;
    const autopilot = (autopilotCtx ?? this.emptyAutopilotContext()) as AutopilotContext;
    const temporal = (temporalCtx ?? this.emptyTemporalContext()) as TemporalContext;
    const inbox = (inboxCtx ?? this.emptyInboxContext()) as InboxContext;
    const genome = (genomeCtx ?? this.emptyGenomeContext()) as GenomeContext;
    const device = (deviceCtx ?? this.emptyDeviceContext()) as DeviceContext;

    const context: FullBusinessContext = {
      businessId,
      timestamp: new Date(),
      crm,
      commerce,
      bookings,
      communications,
      autopilot,
      temporal,
      inbox,
      genome,
      device,
      summary: {
        totalRevenueOutstanding: commerce.outstandingInvoices.total,
        totalActiveTasks: autopilot.activeTasks.length + autopilot.pendingApprovals,
        totalUnreadMessages: inbox.unreadMessages,
        healthScore: this.calculateHealthScore({ crm, commerce, bookings, inbox, genome }),
        alerts: this.generateAlerts({ crm, commerce, bookings, inbox, genome }),
      },
    };

    const elapsed = Date.now() - start;
    this.logger.log(`[getFullContext] Assembled in ${elapsed}ms for ${businessId}`);

    if (!readerContext) {
      try {
        await this.redis.set(cacheKey, JSON.stringify(context), this.CACHE_TTL);
        await this.redis.set(`key_cortex:context:last:${businessId}`, JSON.stringify(context), 86400);
      } catch (__nfErr) { logNonFatalError('key-cortex-context-v2.service', __nfErr);
        // ignore cache write errors
      }
    }

    return context;
  }

  /* ─────── CRM Context ─────── */

  async getCrmContext(businessId: string): Promise<CrmContext> {
    return this.domainsDelegate.getCrmContext(businessId);
  }

  /* ─────── Commerce Context ─────── */

  async getCommerceContext(businessId: string): Promise<CommerceContext> {
    return this.domainsDelegate.getCommerceContext(businessId);
  }

  /* ─────── Bookings Context ─────── */

  async getBookingsContext(businessId: string): Promise<BookingsContext> {
    return this.domainsDelegate.getBookingsContext(businessId);
  }

  /* ─────── Communications Context ─────── */

  async getCommunicationsContext(businessId: string): Promise<CommunicationsContext> {
    return this.domainsDelegate.getCommunicationsContext(businessId);
  }

  /* ─────── Autopilot Context ─────── */

  async getAutopilotContext(businessId: string): Promise<AutopilotContext> {
    return this.domainsDelegate.getAutopilotContext(businessId);
  }

  /* ─────── Temporal/Memory Context ─────── */

  async getTemporalContext(
    businessId: string,
    readerContext?: MemoryReaderContext,
  ): Promise<TemporalContext> {
    try {
      // TemporalFlowMemoryService has no getRecentMemories or getDetectedPatterns
      // — those names belong to TemporalAdapterService and to nothing at all
      // respectively. Read the model directly, as the rest of this file does.
      //
      // "Patterns" were never stored; they are derived here by grouping memories
      // on `type`, which is what a detected pattern actually is in this schema:
      // a recurring kind of memory, with a count, an average confidence and a
      // first/last sighting.
      const mode = getMemoryClassReadMode();
      if (readerContext && mode !== 'OFF') {
        const preFilter = mode === 'ACTIVE' ? buildDbMemoryClassPreFilter(readerContext) : undefined;
        const where = preFilter ? { businessId, AND: [preFilter] } : { businessId };
        const fetchPage = (skip: number, take: number) =>
          this.prisma.client.temporalFlowMemory.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            ...(skip > 0 ? { skip } : {}),
            take,
            select: {
              id: true,
              entityType: true,
              entityId: true,
              type: true,
              content: true,
              sourceModule: true,
              sourceEventIds: true,
              metadata: true,
              confidence: true,
              dataClass: true,
              moduleScope: true,
              createdAt: true,
            },
          });

        const projectPage = async (page: Awaited<ReturnType<typeof fetchPage>>) => {
          const legacyEventIds = new Set<string>();
          for (const r of page) {
            if (!r.dataClass && r.entityType !== 'business' && r.sourceModule !== 'key_cortex') {
              for (const id of r.sourceEventIds ?? []) legacyEventIds.add(id);
            }
          }
          const eventMap = new Map<string, TemporalEventProvenance>();
          if (legacyEventIds.size > 0 && this.prisma.client.temporalFlowEvent?.findMany) {
            const fetched = await this.prisma.client.temporalFlowEvent.findMany({
              where: { businessId, id: { in: [...legacyEventIds] } },
              select: {
                id: true,
                source: true,
                type: true,
                module: true,
                entityType: true,
                title: true,
                summary: true,
                description: true,
              },
            });
            for (const ev of fetched) eventMap.set(ev.id, ev);
          }
          return projectTemporalMemoryRowsForReader(page, readerContext, {
            businessId,
            path: 'KeyCortexContextV2Service.getTemporalContext',
            logger: this.logger,
            events: eventMap,
          });
        };

        const visible =
          mode === 'ACTIVE'
            ? await fetchProjectedBatch({
                targetCount: Number.POSITIVE_INFINITY,
                batchSize: 200,
                maxScanRows: 2000,
                fetchPage,
                projectPage,
              })
            : await projectPage(await fetchPage(0, 200));

        const grouped = new Map<
          string,
          { count: number; confidenceSum: number; firstSeen: Date; lastSeen: Date }
        >();
        for (const m of visible) {
          const key = m.type ?? '';
          const cur = grouped.get(key);
          const conf = m.confidence ?? 0;
          if (!cur) {
            grouped.set(key, {
              count: 1,
              confidenceSum: conf,
              firstSeen: m.createdAt,
              lastSeen: m.createdAt,
            });
          } else {
            cur.count += 1;
            cur.confidenceSum += conf;
            if (m.createdAt < cur.firstSeen) cur.firstSeen = m.createdAt;
            if (m.createdAt > cur.lastSeen) cur.lastSeen = m.createdAt;
          }
        }
        const patternsDetected = [...grouped.entries()]
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 10)
          .map(([pattern, stats]) => ({
            pattern,
            frequency: stats.count,
            confidence: stats.count > 0 ? stats.confidenceSum / stats.count : 0,
            firstSeen: stats.firstSeen,
            lastSeen: stats.lastSeen,
          }));
        return {
          recentMemories: visible.slice(0, 20).map((m) => ({
            id: m.id,
            content: m.content ?? '',
            type: m.type ?? 'memory',
            importance: m.confidence ?? 0,
            createdAt: m.createdAt,
          })),
          patternsDetected,
          contextWindow: 20,
        };
      }

      const baseWhere =
        mode !== 'OFF'
          ? { businessId, AND: [buildDbNonSecretPreFilter()] }
          : { businessId };
      const [rawMemories, patterns] = await Promise.all([
        this.prisma.client.temporalFlowMemory.findMany({
          where: baseWhere,
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { id: true, content: true, type: true, confidence: true, dataClass: true, createdAt: true },
        }),
        this.prisma.client.temporalFlowMemory.groupBy({
          by: ['type'],
          where: baseWhere,
          _count: { type: true },
          _avg: { confidence: true },
          _min: { createdAt: true },
          _max: { createdAt: true },
          orderBy: { _count: { type: 'desc' } },
          take: 10,
        }),
      ]);
      const memories = filterOutSecretRows(rawMemories, (m) => ({
        dataClass: (m as { dataClass?: unknown }).dataClass,
        texts: [m.type, m.content],
      }));

      return {
        recentMemories: memories.map((m) => ({
          id: m.id,
          content: m.content ?? '',
          type: m.type ?? 'memory',
          importance: m.confidence ?? 0,
          createdAt: m.createdAt,
        })),
        patternsDetected: patterns.map((p) => ({
          pattern: p.type ?? '',
          frequency: p._count.type,
          confidence: p._avg.confidence ?? 0,
          firstSeen: p._min.createdAt ?? new Date(),
          lastSeen: p._max.createdAt ?? new Date(),
        })),
        contextWindow: 20,
      };
    } catch (error: any) {
      this.logger.error(`[getTemporalContext] Error for ${businessId}: ${error.message}`);
      return { recentMemories: [], patternsDetected: [], contextWindow: 0 };
    }
  }

  /* ─────── Inbox Context ─────── */

  async getInboxContext(businessId: string): Promise<InboxContext> {
    return this.domainsDelegate.getInboxContext(businessId);
  }

  /* ─────── Genome Context ─────── */

  async getGenomeContext(businessId: string): Promise<GenomeContext> {
    return this.domainsDelegate.getGenomeContext(businessId);
  }

  /* ─────── Device Context ─────── */

  async getDeviceContext(businessId: string): Promise<DeviceContext> {
    return this.domainsDelegate.getDeviceContext(businessId);
  }

  /* ─────── Format Context for AI Prompt ─────── */

  formatContextForPrompt(context: FullBusinessContext): string {
    return this.formatDelegate.formatContextForPrompt(context);
  }

  /* ─────── Context Diff ─────── */

  async getContextDiff(businessId: string, since: Date): Promise<ContextDiff> {
    const cacheKey = `key_cortex:diff:${businessId}:${since.getTime()}`;
    try {
      const cached = await this.redis.get(cacheKey);
      if (cached) return JSON.parse(cached) as ContextDiff;
    } catch (__nfErr) { logNonFatalError('key-cortex-context-v2.service', __nfErr);
      // ignore
    }

    const changes: ContextDiff['changes'] = [];
    let newLeads = 0;
    let newPayments = 0;
    let newTasks = 0;
    let newMessages = 0;

    // Use += so the initial 0 is read before any reassignment (avoids no-useless-assignment lint rule)

    try {
      // New leads since
      newLeads += await this.prisma.client.contact.count({
        where: { businessId, createdAt: { gte: since }, status: 'lead' },
      });
      if (newLeads > 0) {
        changes.push({
          module: 'crm',
          type: 'added',
          description: `${newLeads} new lead${newLeads > 1 ? 's' : ''} created`,
          severity: newLeads >= 5 ? 'warning' : 'info',
          timestamp: new Date(),
        });
      }

      // New payments since
      const payments = await this.prisma.client.payment.findMany({
        where: { businessId, createdAt: { gte: since }, status: 'completed' },
        select: { amount: true },
      });
      newPayments += payments.length;
      const paymentTotal = payments.reduce((s: any, p: any) => s + Number(p.amount || 0), 0);
      if (newPayments > 0) {
        changes.push({
          module: 'commerce',
          type: 'added',
          description: `$${paymentTotal.toLocaleString()} received in ${newPayments} payment${newPayments > 1 ? 's' : ''}`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // New tasks since
      newTasks += await this.prisma.client.autopilotTask.count({
        where: { businessId, createdAt: { gte: since } },
      });
      if (newTasks > 0) {
        changes.push({
          module: 'autopilot',
          type: 'added',
          description: `${newTasks} new task${newTasks > 1 ? 's' : ''} created`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // New messages since
      newMessages += await this.prisma.client.message.count({
        where: { businessId, createdAt: { gte: since } },
      });
      if (newMessages > 0) {
        changes.push({
          module: 'inbox',
          type: 'added',
          description: `${newMessages} new message${newMessages > 1 ? 's' : ''}`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // Overdue invoices check
      const newlyOverdue = await this.prisma.client.invoice.count({
        where: {
          businessId,
          dueDate: { gte: since, lt: new Date() },
          status: { in: [InvoiceStatus.SENT, InvoiceStatus.PENDING] },
        },
      });
      if (newlyOverdue > 0) {
        changes.push({
          module: 'commerce',
          type: 'updated',
          description: `${newlyOverdue} invoice${newlyOverdue > 1 ? 's' : ''} became overdue`,
          severity: 'critical',
          timestamp: new Date(),
        });
      }

      // New bookings since
      const newBookings = await this.prisma.client.booking.count({
        where: { businessId, createdAt: { gte: since } },
      });
      if (newBookings > 0) {
        changes.push({
          module: 'bookings',
          type: 'added',
          description: `${newBookings} new booking${newBookings > 1 ? 's' : ''}`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // Cancelled bookings since
      const cancelledBookings = await this.prisma.client.booking.count({
        where: {
          businessId,
          updatedAt: { gte: since },
          status: BookingStatus.CANCELLED,
        },
      });
      if (cancelledBookings > 0) {
        changes.push({
          module: 'bookings',
          type: 'updated',
          description: `${cancelledBookings} booking${cancelledBookings > 1 ? 's' : ''} cancelled`,
          severity: 'warning',
          timestamp: new Date(),
        });
      }

      const diff: ContextDiff = {
        businessId,
        since,
        changes,
        summary: `Since ${since.toISOString()}: ${newLeads} new leads, ${newPayments} payments, ${newTasks} tasks, ${newMessages} messages`,
        newLeads,
        newPayments,
        newTasks,
        newMessages,
        alertsTriggered: changes.filter((c: any) => c.severity === 'critical' || c.severity === 'warning').length,
      };

      await this.redis.set(cacheKey, JSON.stringify(diff), 300);
      return diff;
    } catch (error: any) {
      this.logger.error(`[getContextDiff] Error for ${businessId}: ${error.message}`);
      return {
        businessId,
        since,
        changes: [],
        summary: 'Error computing diff',
        newLeads: 0,
        newPayments: 0,
        newTasks: 0,
        newMessages: 0,
        alertsTriggered: 0,
      };
    }
  }

  /* ─────── Cache Invalidation ─────── */

  async invalidateCache(businessId: string): Promise<void> {
    const cacheKey = `key_cortex:context:${businessId}`;
    try {
      await this.redis.del(cacheKey);
      this.logger.debug(`[invalidateCache] Cleared context cache for ${businessId}`);
    } catch (error: any) {
      this.logger.error(`[invalidateCache] Error for ${businessId}: ${error.message}`);
    }
  }

  /* ─────── Health Score ─────── */

  private calculateHealthScore(inputs: {
    crm: CrmContext;
    commerce: CommerceContext;
    bookings: BookingsContext;
    inbox: InboxContext;
    genome: GenomeContext;
  }): number {
    let score = 70; // Base score

    // Deduct for overdue tasks
    score -= Math.min(15, inputs.crm.overdueTasks.length * 3);

    // Deduct for overdue invoices
    score -= Math.min(15, inputs.commerce.outstandingInvoices.overdue * 5);

    // Deduct for unread messages
    score -= Math.min(10, Math.floor(inputs.inbox.unreadMessages / 5));

    // Boost for good collection rate
    if (inputs.commerce.collectionRate > 80) score += 10;
    else if (inputs.commerce.collectionRate < 50) score -= 10;

    // Boost for high completion rate
    if (inputs.bookings.completionRate > 85) score += 5;

    // Genome readiness
    score += Math.floor(inputs.genome.readinessScore / 20);

    return Math.max(0, Math.min(100, score));
  }

  /* ─────── Alert Generation ─────── */

  private generateAlerts(inputs: {
    crm: CrmContext;
    commerce: CommerceContext;
    bookings: BookingsContext;
    inbox: InboxContext;
    genome: GenomeContext;
  }): string[] {
    const alerts: string[] = [];

    if (inputs.commerce.outstandingInvoices.overdue > 0) {
      alerts.push(`${inputs.commerce.outstandingInvoices.overdue} overdue invoice(s) totaling $${inputs.commerce.outstandingInvoices.overdueTotal.toLocaleString()}`);
    }
    if (inputs.crm.overdueTasks.length > 0) {
      alerts.push(`${inputs.crm.overdueTasks.length} overdue task(s) need attention`);
    }
    if (inputs.inbox.unreadMessages > 10) {
      alerts.push(`${inputs.inbox.unreadMessages} unread messages piling up`);
    }
    if (inputs.bookings.noShows.rate > 15) {
      alerts.push(`No-show rate is high (${inputs.bookings.noShows.rate}%)`);
    }
    if (inputs.commerce.collectionRate < 60) {
      alerts.push(`Collection rate is low (${inputs.commerce.collectionRate}%)`);
    }
    if (inputs.crm.newLeadsThisWeek === 0 && inputs.crm.totalContacts > 0) {
      alerts.push(`No new leads this week`);
    }

    return alerts;
  }

  /* ─────── Empty Context Helpers ─────── */

  private emptyCrmContext(): CrmContext {
    return {
      totalContacts: 0,
      newLeadsThisWeek: 0,
      hotLeads: [],
      overdueTasks: [],
      recentActivity: [],
      leadStages: {},
      conversionRateThisMonth: 0,
    };
  }

  private emptyCommerceContext(): CommerceContext {
    return {
      revenueThisMonth: 0,
      revenueThisWeek: 0,
      revenueToday: 0,
      outstandingInvoices: { count: 0, total: 0, overdue: 0, overdueTotal: 0, invoices: [] },
      recentPayments: [],
      topProducts: [],
      collectionRate: 0,
      averageInvoiceValue: 0,
      totalInvoicesThisMonth: 0,
    };
  }

  private emptyBookingsContext(): BookingsContext {
    return {
      upcomingAppointments: [],
      todayBookings: { count: 0, completed: 0, remaining: 0, totalValue: 0 },
      completionRate: 0,
      noShows: { thisWeek: 0, thisMonth: 0, rate: 0 },
      availabilityToday: 0,
      busiestDayThisWeek: 'N/A',
    };
  }

  private emptyCommunicationsContext(): CommunicationsContext {
    return {
      messagesSentThisWeek: 0,
      messagesReceivedThisWeek: 0,
      activeCampaigns: [],
      responseRates: { overall: 0, byChannel: {} },
      recentConversations: 0,
    };
  }

  private emptyAutopilotContext(): AutopilotContext {
    return {
      activeTasks: [],
      delegationLoopStatus: { active: false, tasksDelegatedToday: 0, tasksCompletedToday: 0, efficiency: 0 },
      automationRate: 0,
      pendingApprovals: 0,
      workflowsRunning: 0,
    };
  }

  private emptyTemporalContext(): TemporalContext {
    return {
      recentMemories: [],
      patternsDetected: [],
      contextWindow: 0,
    };
  }

  private emptyInboxContext(): InboxContext {
    return {
      unreadThreads: 0,
      unreadMessages: 0,
      urgentMessages: [],
      aiSummary: '',
      threadsRequiringAction: 0,
      avgResponseTime: 0,
    };
  }

  private emptyGenomeContext(): GenomeContext {
    return {
      dnaScores: {},
      currentStage: '',
      stageProgress: 0,
      readinessScore: 0,
      growthTrajectory: '',
      recommendations: [],
      lastAssessment: new Date(),
    };
  }

  private emptyDeviceContext(): DeviceContext {
    return {
      recentCaptures: [],
      pendingCaptures: 0,
      highConfidenceContacts: [],
      linkedCommandItems: [],
    };
  }
}
