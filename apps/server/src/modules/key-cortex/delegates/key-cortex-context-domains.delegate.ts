import { Logger } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { InvoiceStatus } from '@prisma/client';
import { subDays, startOfMonth, startOfWeek, startOfDay, endOfDay, format } from 'date-fns';
import { contactDisplayName, type CrmContext, type CommerceContext, type BookingsContext, type CommunicationsContext, type AutopilotContext, type InboxContext, type GenomeContext, type DeviceContext } from '../key-cortex-context-v2.service';

export interface KeyCortexContextDomainsHost {
  readonly prisma: PrismaService;
  readonly logger: Logger;
  emptyCrmContext(): CrmContext;
  emptyCommerceContext(): CommerceContext;
  emptyBookingsContext(): BookingsContext;
  emptyCommunicationsContext(): CommunicationsContext;
  emptyAutopilotContext(): AutopilotContext;
  emptyDeviceContext(): DeviceContext;
}

export class KeyCortexContextDomainsDelegate {
  constructor(private readonly host: KeyCortexContextDomainsHost) {}

  /* ─────── CRM Context ─────── */

  async getCrmContext(businessId: string): Promise<CrmContext> {
    try {
      const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
      const monthStart = startOfMonth(new Date());

      const [totalContacts, newLeads, hotLeadsRaw, overdueTasksRaw, recentActivityRaw, leadStages] =
        await Promise.all([
          this.host.prisma.client.contact.count({ where: { businessId } }),
          this.host.prisma.client.contact.count({
            where: { businessId, createdAt: { gte: weekStart } },
          }),
          this.host.prisma.client.contact.findMany({
            where: {
              businessId,
              status: 'lead',
              leadScore: { gte: 70 },
            },
            orderBy: { leadScore: 'desc' },
            take: 10,
            // Contact has no `name`, `score` or `stage`. The real fields are
            // firstName/lastName/displayName, leadScore and pipelineStage —
            // the trio is what every other caller selects (calendar.service,
            // accounting.controller, revenue-reporting).
            select: {
              id: true,
              firstName: true,
              lastName: true,
              displayName: true,
              email: true,
              leadScore: true,
              lastInteractionAt: true,
              pipelineStage: true,
            },
          }),
          this.host.prisma.client.crmTask.findMany({
            where: {
              businessId,
              dueDate: { lt: new Date() },
              status: { notIn: ['completed', 'cancelled'] },
            },
            orderBy: { dueDate: 'asc' },
            take: 10,
            include: {
              contact: { select: { firstName: true, lastName: true, displayName: true } },
            },
          }),
          this.host.prisma.client.crmActivity.findMany({
            where: { businessId },
            orderBy: { createdAt: 'desc' },
            take: 10,
            include: {
              contact: { select: { firstName: true, lastName: true, displayName: true } },
            },
          }),
          // `stage` is not a Contact field; the pipeline column is pipelineStage.
          this.host.prisma.client.contact.groupBy({
            by: ['pipelineStage'],
            where: { businessId, status: 'lead' },
            _count: { pipelineStage: true },
          }),
        ]);

      // Calculate conversion rate
      const convertedThisMonth = await this.host.prisma.client.contact.count({
        where: {
          businessId,
          status: 'customer',
          createdAt: { gte: monthStart },
        },
      });
      const leadsCreatedThisMonth = await this.host.prisma.client.contact.count({
        where: {
          businessId,
          status: 'lead',
          createdAt: { gte: monthStart },
        },
      });
      const conversionRate = leadsCreatedThisMonth > 0
        ? Math.round((convertedThisMonth / leadsCreatedThisMonth) * 100)
        : 0;

      return {
        totalContacts,
        newLeadsThisWeek: newLeads,
        // The OUTPUT shape (name/score/stage) is the contract these callers
        // read; only the source columns change.
        hotLeads: hotLeadsRaw.map((l: any) => ({
          id: l.id,
          name: contactDisplayName(l),
          email: l.email || '',
          score: l.leadScore ?? 0,
          lastActivity: l.lastInteractionAt || new Date(),
          stage: l.pipelineStage || 'new',
        })),
        overdueTasks: overdueTasksRaw.map((t: any) => ({
          id: t.id,
          title: t.title,
          contactName: contactDisplayName(t.contact),
          dueDate: t.dueDate,
          priority: t.priority || 'medium',
        })),
        recentActivity: recentActivityRaw.map((a: any) => ({
          type: a.type,
          description: a.description || '',
          timestamp: a.createdAt,
          contactName: contactDisplayName(a.contact),
        })),
        leadStages: leadStages.reduce((acc: any, s: any) => {
          acc[s.pipelineStage || 'unknown'] = s._count.pipelineStage;
          return acc;
        }, {} as Record<string, number>),
        conversionRateThisMonth: conversionRate,
      };
    } catch (error: any) {
      this.host.logger.error(`[getCrmContext] Error for ${businessId}: ${error.message}`);
      return this.host.emptyCrmContext();
    }
  }

  /* ─────── Commerce Context ─────── */

  async getCommerceContext(businessId: string): Promise<CommerceContext> {
    try {
      const monthStart = startOfMonth(new Date());
      const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
      const today = startOfDay(new Date());

      const [
        invoicesThisMonth,
        invoicesThisWeek,
        invoicesToday,
        outstandingInvoices,
        recentPayments,
        topProducts,
        totalPaid,
        totalBilled,
      ] = await Promise.all([
        this.host.prisma.client.invoice.findMany({
          where: {
            businessId,
            createdAt: { gte: monthStart },
          },
          select: { total: true },
        }),
        this.host.prisma.client.invoice.findMany({
          where: {
            businessId,
            createdAt: { gte: weekStart },
          },
          select: { total: true },
        }),
        this.host.prisma.client.invoice.findMany({
          where: {
            businessId,
            createdAt: { gte: today },
          },
          select: { total: true },
        }),
        this.host.prisma.client.invoice.findMany({
          where: {
            businessId,
            status: { in: [InvoiceStatus.SENT, InvoiceStatus.PENDING, InvoiceStatus.PARTIAL] },
          },
          include: {
            contact: { select: { firstName: true, lastName: true, displayName: true } },
          },
          orderBy: { dueDate: 'asc' },
        }),
        this.host.prisma.client.payment.findMany({
          where: {
            businessId,
            createdAt: { gte: subDays(new Date(), 7) },
          },
          // Payment's only relation is `invoice`; the contact hangs off that.
          include: {
            invoice: {
              select: { contact: { select: { firstName: true, lastName: true, displayName: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.host.prisma.client.invoiceItem.groupBy({
          by: ['productId'],
          where: {
            invoice: { businessId, createdAt: { gte: monthStart } },
          },
          _sum: { quantity: true, total: true },
          orderBy: { _sum: { total: 'desc' } },
          take: 5,
        }),
        this.host.prisma.client.payment.aggregate({
          where: { businessId, status: 'completed' },
          _sum: { amount: true },
        }),
        this.host.prisma.client.invoice.aggregate({
          where: { businessId },
          _sum: { total: true },
        }),
      ]);

      const revenueThisMonth = invoicesThisMonth.reduce((s: any, i: any) => s + Number(i.total ?? 0), 0);
      const revenueThisWeek = invoicesThisWeek.reduce((s: any, i: any) => s + Number(i.total ?? 0), 0);
      const revenueToday = invoicesToday.reduce((s: any, i: any) => s + Number(i.total ?? 0), 0);

      const overdueInvoices = outstandingInvoices.filter(
        (i: any) => i.dueDate && i.dueDate < new Date(),
      );
      const totalOutstanding = outstandingInvoices.reduce((s: any, i: any) => s + Number(i.total ?? 0), 0);
      const overdueTotal = overdueInvoices.reduce((s: any, i: any) => s + Number(i.total ?? 0), 0);

      const collectionRate = Number(totalBilled._sum.total ?? 0) > 0
        ? Math.round((Number(totalPaid._sum.amount || 0) / (Number(totalBilled._sum.total) || 1)) * 100)
        : 0;

      const avgInvoiceValue = invoicesThisMonth.length > 0
        ? Math.round(revenueThisMonth / invoicesThisMonth.length)
        : 0;

      // Resolve top product names
      const productIds = topProducts.map((p: any) => p.productId).filter(Boolean);
      const products = productIds.length
        ? await this.host.prisma.client.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true },
          })
        : [];
      const productMap = new Map(products.map((p: any) => [p.id, p.name]));

      return {
        revenueThisMonth,
        revenueThisWeek,
        revenueToday,
        outstandingInvoices: {
          count: outstandingInvoices.length,
          total: totalOutstanding,
          overdue: overdueInvoices.length,
          overdueTotal,
          invoices: overdueInvoices.slice(0, 10).map((i: any) => ({
            id: i.id,
            contactName: contactDisplayName(i.contact),
            amount: Number(i.total ?? 0),
            dueDate: i.dueDate || new Date(),
            status: i.status,
            daysOverdue: Math.max(0, Math.floor((Date.now() - new Date(i.dueDate).getTime()) / 86400000)),
          })),
        },
        recentPayments: recentPayments.map((p: any) => ({
          id: p.id,
          contactName: contactDisplayName(p.invoice?.contact),
          amount: Number(p.amount || 0),
          date: p.createdAt,
          method: p.method || 'unknown',
        })),
        topProducts: topProducts.map((p: any) => ({
          id: p.productId || 'unknown',
          name: productMap.get(p.productId || '') || 'Unknown Product',
          totalSold: p._sum.quantity || 0,
          revenue: Number(p._sum.total ?? 0),
        })),
        collectionRate,
        averageInvoiceValue: avgInvoiceValue,
        totalInvoicesThisMonth: invoicesThisMonth.length,
      };
    } catch (error: any) {
      this.host.logger.error(`[getCommerceContext] Error for ${businessId}: ${error.message}`);
      return this.host.emptyCommerceContext();
    }
  }

  /* ─────── Bookings Context ─────── */

  async getBookingsContext(businessId: string): Promise<BookingsContext> {
    try {
      const now = new Date();
      const todayStart = startOfDay(now);
      const todayEnd = endOfDay(now);
      const weekStart = startOfWeek(now, { weekStartsOn: 1 });

      const [upcomingAppointments, todayAppts, weekAppts, completedWeek, noShowsWeek, noShowsMonth] =
        await Promise.all([
          this.host.prisma.client.booking.findMany({
            where: {
              businessId,
              startTime: { gte: now },
              status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
            },
            orderBy: { startTime: 'asc' },
            take: 10,
            include: {
              contact: { select: { firstName: true, lastName: true, displayName: true } },
              service: { select: { name: true, duration: true, price: true } },
            },
          }),
          this.host.prisma.client.booking.findMany({
            where: {
              businessId,
              startTime: { gte: todayStart, lte: todayEnd },
            },
            include: {
              contact: { select: { firstName: true, lastName: true, displayName: true } },
              service: { select: { name: true, duration: true, price: true } },
            },
          }),
          this.host.prisma.client.booking.findMany({
            where: {
              businessId,
              startTime: { gte: weekStart },
            },
            include: {
              service: { select: { price: true } },
            },
          }),
          this.host.prisma.client.booking.count({
            where: {
              businessId,
              startTime: { gte: weekStart },
              status: BookingStatus.COMPLETED,
            },
          }),
          this.host.prisma.client.booking.count({
            where: {
              businessId,
              startTime: { gte: weekStart },
              status: BookingStatus.NO_SHOW,
            },
          }),
          this.host.prisma.client.booking.count({
            where: {
              businessId,
              startTime: { gte: startOfMonth(now) },
              status: BookingStatus.NO_SHOW,
            },
          }),
        ]);

      const todayCompleted = todayAppts.filter((a: any) => a.status === 'completed').length;
      const todayRemaining = todayAppts.filter(
        (a: any) => a.status === 'confirmed' || a.status === 'pending',
      ).length;
      const todayValue = todayAppts.reduce((s: number, a: any) => s + Number(a.service?.price ?? 0), 0);

      const totalWeek = weekAppts.length;
      const completionRate = totalWeek > 0 ? Math.round((completedWeek / totalWeek) * 100) : 0;

      // Busiest day this week
      const dayCounts: Record<string, number> = {};
      weekAppts.forEach((a: any) => {
        const day = format(new Date(a.startTime), 'EEEE');
        dayCounts[day] = (dayCounts[day] || 0) + 1;
      });
      const busiestDay = Object.entries(dayCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';

      return {
        upcomingAppointments: upcomingAppointments.map((a: any) => ({
          id: a.id,
          contactName: contactDisplayName(a.contact),
          service: a.service?.name || 'Unknown',
          date: a.startTime,
          duration: a.service?.duration || 0,
          status: a.status,
        })),
        todayBookings: {
          count: todayAppts.length,
          completed: todayCompleted,
          remaining: todayRemaining,
          totalValue: todayValue,
        },
        completionRate,
        noShows: {
          thisWeek: noShowsWeek,
          thisMonth: noShowsMonth,
          rate: totalWeek > 0 ? Math.round((noShowsWeek / totalWeek) * 100) : 0,
        },
        availabilityToday: Math.max(0, 8 - todayRemaining),
        busiestDayThisWeek: busiestDay,
      };
    } catch (error: any) {
      this.host.logger.error(`[getBookingsContext] Error for ${businessId}: ${error.message}`);
      return this.host.emptyBookingsContext();
    }
  }

  /* ─────── Communications Context ─────── */

  async getCommunicationsContext(businessId: string): Promise<CommunicationsContext> {
    try {
      const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });

      const [sent, received, campaigns, conversations] = await Promise.all([
        this.host.prisma.client.message.count({
          where: { businessId, direction: 'outbound', createdAt: { gte: weekStart } },
        }),
        this.host.prisma.client.message.count({
          where: { businessId, direction: 'inbound', createdAt: { gte: weekStart } },
        }),
        this.host.prisma.client.campaign.findMany({
          where: {
            businessId,
            status: { in: ['running', 'scheduled'] },
          },
          take: 5,
          select: {
            id: true,
            name: true,
            status: true,
            sentCount: true,
            openCount: true,
            clickCount: true,
          },
        }),
        // Conversation is a business-to-business thread: both participants are
        // Businesses, so there is no businessId column to filter on.
        this.host.prisma.client.conversation.count({
          where: {
            OR: [{ participantAId: businessId }, { participantBId: businessId }],
            updatedAt: { gte: subDays(new Date(), 1) },
          },
        }),
      ]);

      const campaignStats = campaigns.map((c: any) => {
        const openRate = (c.sentCount || 0) > 0 ? Math.round(((c.openCount || 0) / c.sentCount) * 100) : 0;
        const clickRate = (c.sentCount || 0) > 0 ? Math.round(((c.clickCount || 0) / c.sentCount) * 100) : 0;
        return {
          id: c.id,
          name: c.name,
          status: c.status,
          sent: c.sentCount || 0,
          opened: c.openCount || 0,
          clicked: c.clickCount || 0,
          openRate,
          clickRate,
        };
      });

      const totalSent = sent || 1;
      const responded = await this.host.prisma.client.message.count({
        where: {
          businessId,
          direction: 'inbound',
          createdAt: { gte: weekStart },
        },
      });

      return {
        messagesSentThisWeek: sent,
        messagesReceivedThisWeek: received,
        activeCampaigns: campaignStats,
        responseRates: {
          overall: Math.round((responded / totalSent) * 100),
          byChannel: { sms: 0, email: 0, whatsapp: 0 },
        },
        recentConversations: conversations,
      };
    } catch (error: any) {
      this.host.logger.error(`[getCommunicationsContext] Error for ${businessId}: ${error.message}`);
      return this.host.emptyCommunicationsContext();
    }
  }

  /* ─────── Autopilot Context ─────── */

  async getAutopilotContext(businessId: string): Promise<AutopilotContext> {
    try {
      const todayStart = startOfDay(new Date());

      const [activeTasks, delegatedToday, completedToday, pendingApprovals, workflows] =
        await Promise.all([
          this.host.prisma.client.autopilotTask.findMany({
            where: {
              businessId,
              status: { in: ['pending', 'in_progress'] },
            },
            orderBy: { priority: 'asc' },
            take: 10,
            select: {
              id: true,
              title: true,
              status: true,
              executedBy: true,
              priority: true,
              dueDate: true,
            },
          }),
          this.host.prisma.client.autopilotTask.count({
            where: {
              businessId,
              category: 'delegation_loop',
              createdAt: { gte: todayStart },
            },
          }),
          this.host.prisma.client.autopilotTask.count({
            where: {
              businessId,
              status: 'completed',
              executedAt: { gte: todayStart },
            },
          }),
          this.host.prisma.client.autopilotTask.count({
            where: {
              businessId,
              status: 'awaiting_approval',
            },
          }),
          this.host.prisma.client.workflow.findMany({
            where: {
              businessId,
              status: 'active',
            },
            select: { id: true },
          }),
        ]);

      const totalTasks = activeTasks.length + completedToday || 1;
      const efficiency = Math.round((completedToday / totalTasks) * 100);

      // Automation rate = tasks created by automation vs manually
      const automatedTasks = await this.host.prisma.client.autopilotTask.count({
        where: {
          businessId,
          category: { in: ['workflow', 'automation', 'delegation_loop'] },
          createdAt: { gte: subDays(new Date(), 30) },
        },
      });
      const totalTasksMonth = await this.host.prisma.client.autopilotTask.count({
        where: {
          businessId,
          createdAt: { gte: subDays(new Date(), 30) },
        },
      });

      return {
        activeTasks: activeTasks.map((t: any) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          assignee: t.executedBy || 'Unassigned',
          priority: t.priority || 'medium',
          dueDate: t.dueDate || new Date(),
        })),
        delegationLoopStatus: {
          active: delegatedToday > 0 || completedToday > 0,
          tasksDelegatedToday: delegatedToday,
          tasksCompletedToday: completedToday,
          efficiency,
        },
        automationRate: totalTasksMonth > 0 ? Math.round((automatedTasks / totalTasksMonth) * 100) : 0,
        pendingApprovals,
        workflowsRunning: workflows.length,
      };
    } catch (error: any) {
      this.host.logger.error(`[getAutopilotContext] Error for ${businessId}: ${error.message}`);
      return this.host.emptyAutopilotContext();
    }
  }

  /* ─────── Inbox Context ─────── */

  async getInboxContext(businessId: string): Promise<InboxContext> {
    try {
      // KeyInboxIntelligenceService is a REPORTING service — generateReport,
      // listReports, getLatestReport. None of the six methods called here have
      // ever existed on it. Read the inbox models directly.
      //
      // "Unread" is not a column in this schema. The honest equivalents:
      //   unreadThreads          threads still OPEN
      //   unreadMessages         inbound messages on those OPEN threads
      //   threadsRequiringAction threads WAITING, i.e. waiting on us
      const [openThreads, waitingThreads, inboundOnOpen, urgent, forResponse] = await Promise.all([
        this.host.prisma.client.keyInboxThread.count({ where: { businessId, status: 'OPEN' } }),
        this.host.prisma.client.keyInboxThread.count({ where: { businessId, status: 'WAITING' } }),
        this.host.prisma.client.keyInboxMessage.count({
          where: { businessId, direction: 'INBOUND', thread: { status: 'OPEN' } },
        }),
        this.host.prisma.client.keyInboxThread.findMany({
          where: { businessId, status: { not: 'DONE' }, aiUrgency: { in: ['high', 'urgent', 'critical'] } },
          orderBy: { lastMessageAt: 'desc' },
          take: 5,
          select: {
            id: true, subject: true, channel: true, aiSummary: true,
            aiUrgency: true, priority: true, lastMessageAt: true, createdAt: true,
          },
        }),
        this.host.prisma.client.keyInboxThread.findMany({
          where: { businessId, lastInboundAt: { not: null }, lastOutboundAt: { not: null } },
          orderBy: { lastMessageAt: 'desc' },
          take: 100,
          select: { lastInboundAt: true, lastOutboundAt: true },
        }),
      ]);

      // Average reply latency in minutes, over threads we have actually answered.
      const gaps = forResponse
        .map((t) => (t.lastOutboundAt!.getTime() - t.lastInboundAt!.getTime()) / 60000)
        .filter((mins) => mins > 0);
      const avgResponse = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0;

      return {
        unreadThreads: openThreads,
        unreadMessages: inboundOnOpen,
        urgentMessages: urgent.map((t) => ({
          id: t.id,
          subject: t.subject || 'No subject',
          sender: t.channel || 'Unknown',
          preview: (t.aiSummary || '').slice(0, 160),
          receivedAt: t.lastMessageAt ?? t.createdAt,
          priority: t.aiUrgency || String(t.priority ?? 'medium'),
        })),
        aiSummary: urgent[0]?.aiSummary
          ? `${urgent.length} urgent thread(s). Most recent: ${urgent[0].aiSummary}`
          : `${openThreads} open, ${waitingThreads} awaiting reply.`,
        threadsRequiringAction: waitingThreads,
        avgResponseTime: avgResponse,
      };
    } catch (error: any) {
      this.host.logger.error(`[getInboxContext] Error for ${businessId}: ${error.message}`);
      return {
        unreadThreads: 0,
        unreadMessages: 0,
        urgentMessages: [],
        aiSummary: 'Inbox unavailable',
        threadsRequiringAction: 0,
        avgResponseTime: 0,
      };
    }
  }

  /* ─────── Genome Context ─────── */

  async getGenomeContext(businessId: string): Promise<GenomeContext> {
    try {
      const genome = await this.host.prisma.client.businessGenome.findUnique({
        where: { businessId },
      });

      if (!genome) {
        return {
          dnaScores: {},
          currentStage: 'unknown',
          stageProgress: 0,
          readinessScore: 0,
          growthTrajectory: 'unknown',
          recommendations: ['Complete business genome assessment'],
          lastAssessment: new Date(),
        };
      }

      return {
        dnaScores: (genome.dnaScores as Record<string, number>) || {},
        currentStage: genome.currentStage || 'seed',
        stageProgress: genome.stageProgress || 0,
        readinessScore: genome.readinessScore || 0,
        growthTrajectory: genome.growthTrajectory || 'stable',
        recommendations: (genome.recommendations as string[]) || [],
        lastAssessment: genome.updatedAt || new Date(),
      };
    } catch (error: any) {
      this.host.logger.error(`[getGenomeContext] Error for ${businessId}: ${error.message}`);
      return {
        dnaScores: {},
        currentStage: 'unknown',
        stageProgress: 0,
        readinessScore: 0,
        growthTrajectory: 'unknown',
        recommendations: [],
        lastAssessment: new Date(),
      };
    }
  }

  /* ─────── Device Context ─────── */

  async getDeviceContext(businessId: string): Promise<DeviceContext> {
    try {
      const since = subDays(new Date(), 7);

      const [assets, pendingCount, entities, commands] = await Promise.all([
        // This used to `include: { visualIntake: true }`, which Prisma rejects:
        // MediaAsset declares no relations at all, and VisualIntake links back
        // by a plain mediaAssetId string. The intent was right and the mechanism
        // was impossible, so the join is done below with a second query.
        this.host.prisma.client.mediaAsset.findMany({
          where: { businessId, createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.host.prisma.client.visualIntake.count({
          where: { businessId, status: { in: ['PENDING', 'PROCESSED'] } },
        }),
        this.host.prisma.client.extractedEntity.findMany({
          where: {
            businessId,
            entityType: { in: ['business_card', 'contact'] },
            matchConfidence: { gte: 70 },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.host.prisma.client.commandItem.findMany({
          where: {
            businessId,
            sourceModule: 'DEVICE',
            status: { in: ['OPEN', 'PENDING'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true, title: true, category: true, status: true },
        }),
      ]);

      // The join Prisma could not express: VisualIntake carries detectedType and
      // points at MediaAsset by a plain string id.
      const intakes = assets.length
        ? await this.host.prisma.client.visualIntake.findMany({
            where: { businessId, mediaAssetId: { in: assets.map((a) => a.id) } },
            select: { mediaAssetId: true, detectedType: true },
          })
        : [];
      const detectedTypeByAsset = new Map(
        intakes.filter((i) => i.mediaAssetId).map((i) => [i.mediaAssetId as string, i.detectedType]),
      );

      return {
        recentCaptures: (assets || []).map((a: any) => ({
          id: a.id,
          mediaType: a.mediaType ?? 'unknown',
          detectedType: detectedTypeByAsset.get(a.id) ?? a.linkedEntityType ?? null,
          status: a.status ?? 'unknown',
          createdAt: a.createdAt,
          publicUrl: a.publicUrl ?? null,
        })),
        pendingCaptures: pendingCount ?? 0,
        highConfidenceContacts: (entities || []).map((e: any) => ({
          id: e.id,
          entityType: e.entityType ?? 'unknown',
          proposedData: (e.proposedData as Record<string, unknown>) ?? {},
          matchConfidence: e.matchConfidence ?? null,
        })),
        linkedCommandItems: (commands || []).map((c: any) => ({
          id: c.id,
          title: c.title ?? 'Untitled',
          category: c.category ?? 'WORK',
          status: c.status ?? 'OPEN',
        })),
      };
    } catch (error: any) {
      this.host.logger.error(`[getDeviceContext] Error for ${businessId}: ${error.message}`);
      return this.host.emptyDeviceContext();
    }
  }
}
