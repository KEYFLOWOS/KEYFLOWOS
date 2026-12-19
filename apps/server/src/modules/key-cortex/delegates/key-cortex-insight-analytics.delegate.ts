import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { InvoiceMoney, readInvoiceMoney } from '../../commerce/commerce-stats.service';
import { fromCents, roundMoney, subtractMoney, sumMoney, toCents } from '../../commerce/money';
import { normalizeCurrency } from '../../finance/posting.service';
import { BookingStatus, DealStatus, InvoiceStatus } from '@prisma/client';
import { addDays, startOfMonth, startOfWeek, startOfDay, subDays, subMonths, subWeeks, format, differenceInDays } from 'date-fns';
import { CONTACT_NAME_SELECT, contactDisplayName, NON_REVENUE_STATUSES, REVENUE_INVOICE, invoiceOwed, LEAD_STATUS, CLIENT_STATUSES, AUTOMATED_TASK_CATEGORIES, openDealValue, type ProfitOpportunity, type RevenueAnalysis, type ChurnRisk, type PipelineAnalysis, type CashFlowAnalysis } from '../key-cortex-insight.service';

export interface KeyCortexInsightAnalyticsHost {
  readonly logger: Logger;
  getHomeCurrency(businessId: string): Promise<string>;
  readonly prisma: PrismaService;
  appliedCreditsByInvoice(businessId: string, creditedIds: string[]): Promise<Map<string, number>>;
  emptyRevenueAnalysis(period: string): RevenueAnalysis;
  emptyPipelineAnalysis(): PipelineAnalysis;
  emptyCashFlowAnalysis(): CashFlowAnalysis;
}

export class KeyCortexInsightAnalyticsDelegate {
  constructor(private readonly host: KeyCortexInsightAnalyticsHost) {}

  /* ─────── 1. Find Profit Opportunities ─────── */

  async findProfitOpportunities(businessId: string): Promise<ProfitOpportunity[]> {
    this.host.logger.log(`[findProfitOpportunities] Analyzing ${businessId}`);
    const start = Date.now();
    const opportunities: ProfitOpportunity[] = [];

    try {
      const now = new Date();
      const [homeCurrency, allInvoiceMoney] = await Promise.all([
        this.host.getHomeCurrency(businessId),
        readInvoiceMoney(this.host.prisma.client, businessId, now),
      ]);

      // 1a. Overdue invoices = quick cash (remaining balance on home-currency open receivables, D-14/D-13/D-75)
      const overdueItems = allInvoiceMoney
        .filter((inv) => inv.currency === homeCurrency)
        .map((inv) => ({ inv, ...invoiceOwed(inv, now) }))
        .filter((item) => item.remaining > 0 && item.overdue)
        .sort((a, b) => {
          const at = a.inv.dueDate ? new Date(a.inv.dueDate).getTime() : Number.POSITIVE_INFINITY;
          const bt = b.inv.dueDate ? new Date(b.inv.dueDate).getTime() : Number.POSITIVE_INFINITY;
          return at - bt;
        })
        .slice(0, 20);

      const overdueContactIds = [
        ...new Set(overdueItems.map((x) => x.inv.contactId).filter((id): id is string => Boolean(id))),
      ];
      const overdueContacts = overdueContactIds.length
        ? await this.host.prisma.client.contact.findMany({
            where: { businessId, id: { in: overdueContactIds } },
            select: { id: true, email: true, ...CONTACT_NAME_SELECT },
          })
        : [];
      const overdueContactMap = new Map(overdueContacts.map((c) => [c.id, c]));

      overdueItems.forEach(({ inv, remaining }) => {
        const amount = remaining;
        const daysOverdue = differenceInDays(now, inv.dueDate ?? now);
        const contact = inv.contactId ? overdueContactMap.get(inv.contactId) : undefined;
        opportunities.push({
          id: `inv-${inv.id}`,
          type: 'overdue_invoice',
          title: `Collect $${amount.toLocaleString()} from ${contactDisplayName(contact)}`,
          description: `Invoice ${inv.invoiceNumber || inv.id} is ${daysOverdue} days overdue. Follow up to collect payment.`,
          estimatedValue: amount,
          confidence: Math.min(0.9, 0.5 + daysOverdue * 0.01),
          recommendedAction: `Send payment reminder for invoice ${inv.invoiceNumber || inv.id}. Escalate to phone call if ${daysOverdue + 3} days.`,
          sourceData: { invoiceId: inv.id, daysOverdue, amount },
          priority: daysOverdue > 30 ? 'high' : 'medium',
          timeframe: 'immediate',
        });
      });

      // 1b. Stale leads = revenue waiting (Contact: leadScore, lastInteractionAt, pipelineStage)
      const staleLeads = await this.host.prisma.client.contact.findMany({
        where: {
          businessId,
          deletedAt: null,
          status: LEAD_STATUS,
          lastInteractionAt: { lt: subDays(now, 14) },
          leadScore: { gte: 50 },
        },
        orderBy: { leadScore: 'desc' },
        take: 15,
        select: {
          id: true,
          email: true,
          ...CONTACT_NAME_SELECT,
          leadScore: true,
          lastInteractionAt: true,
          pipelineStage: true,
          deals: {
            where: { businessId, status: DealStatus.OPEN, deletedAt: null },
            select: { value: true, currency: true },
          },
        },
      });

      staleLeads.forEach((lead) => {
        const name = contactDisplayName(lead);
        const score = lead.leadScore ?? 0;
        const daysStale = lead.lastInteractionAt
          ? differenceInDays(now, lead.lastInteractionAt)
          : 30;
        // The lead's open deals in home currency are its value; a lead with none has no invented figure.
        const estValue = openDealValue(lead.deals, homeCurrency);
        opportunities.push({
          id: `lead-${lead.id}`,
          type: 'stale_lead',
          title: `Re-engage ${name} (score: ${score})`,
          description: estValue > 0
            ? `High-value lead hasn't been contacted in ${daysStale} days. Open deal value: $${estValue.toLocaleString()}.`
            : `High-value lead hasn't been contacted in ${daysStale} days.`,
          estimatedValue: estValue,
          confidence: Math.min(0.8, 0.4 + score * 0.005),
          recommendedAction: `Send personalized re-engagement email to ${name}. Offer a time-sensitive incentive.`,
          sourceData: { contactId: lead.id, daysStale, score },
          priority: score > 80 ? 'high' : 'medium',
          timeframe: 'this_week',
        });
      });

      // 1c. Underutilized products (Product has isActive, not a status; home currency only)
      const underutilized = await this.host.prisma.client.product.findMany({
        where: {
          businessId,
          deletedAt: null,
          isActive: true,
        },
        include: {
          // Sold = on an issued invoice of this business (not a draft, void or deleted one).
          _count: { select: { invoiceItems: { where: { invoice: { ...REVENUE_INVOICE, businessId } } } } },
        },
        orderBy: { price: 'desc' },
        take: 10,
      });

      underutilized
        .filter((p) => (normalizeCurrency(p.currency) || homeCurrency) === homeCurrency && p._count.invoiceItems < 3 && Number(p.price) > 100)
        .forEach((product) => {
          const prodPrice = Number(product.price ?? 0);
          opportunities.push({
            id: `prod-${product.id}`,
            type: 'underutilized_product',
            title: `Promote "${product.name}" — only sold ${product._count.invoiceItems} times`,
            description: `Premium product at $${prodPrice.toLocaleString()} is underutilized. Create a targeted campaign.`,
            estimatedValue: roundMoney(prodPrice * 10),
            confidence: 0.6,
            recommendedAction: `Feature ${product.name} in next email campaign. Create bundle with popular products.`,
            sourceData: { productId: product.id, salesCount: product._count.invoiceItems },
            priority: 'medium',
            timeframe: 'this_month',
          });
        });

      // 1d. Automation opportunities (AutopilotTask has no source: a task outside the automation categories was made by hand)
      const manualTasks = await this.host.prisma.client.autopilotTask.count({
        where: {
          businessId,
          category: { notIn: AUTOMATED_TASK_CATEGORIES },
          createdAt: { gte: subDays(now, 30) },
        },
      });

      if (manualTasks > 20) {
        opportunities.push({
          id: `auto-${businessId}`,
          type: 'automation_gap',
          title: `Automate ${manualTasks} recurring manual tasks`,
          description: `${manualTasks} manual tasks created in the last 30 days. Workflow automation could save hours per week.`,
          estimatedValue: manualTasks * 25, // $25/hr saved
          confidence: 0.85,
          recommendedAction: `Review top 5 repeated manual tasks and create autopilot workflows.`,
          sourceData: { manualTaskCount: manualTasks },
          priority: 'medium',
          timeframe: 'this_month',
        });
      }

      // 1e. Upsell opportunities — customers (CLIENT, or a legacy spelling of it) with repeat purchases
      const repeatCustomers = await this.host.prisma.client.contact.findMany({
        where: {
          businessId,
          deletedAt: null,
          status: { in: CLIENT_STATUSES },
        },
        select: {
          id: true,
          ...CONTACT_NAME_SELECT,
          // A purchase is an issued invoice of this business (relation reads are not soft-delete filtered).
          _count: {
            select: { invoices: { where: { ...REVENUE_INVOICE, businessId } } },
          },
          invoices: {
            where: { ...REVENUE_INVOICE, businessId },
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: { total: true, createdAt: true, currency: true },
          },
        },
        orderBy: { invoices: { _count: 'desc' } },
        take: 10,
      });

      repeatCustomers
        .filter((c) => c._count.invoices >= 2)
        .forEach((customer) => {
          const name = contactDisplayName(customer);
          const homeCustomerInvoices = customer.invoices.filter(
            (i) => (normalizeCurrency(i.currency) || homeCurrency) === homeCurrency,
          );
          const lastInvoice = homeCustomerInvoices[0];
          if (!lastInvoice) return;
          const daysSincePurchase = lastInvoice.createdAt
            ? differenceInDays(now, lastInvoice.createdAt)
            : 0;
          if (daysSincePurchase > 30 && daysSincePurchase < 90) {
            const avgValue = Number(lastInvoice.total ?? 0) || 500;
            opportunities.push({
              id: `upsell-${customer.id}`,
              type: 'upsell',
              title: `Upsell ${name} — repeat buyer, ${daysSincePurchase}d since last purchase`,
              description: `Loyal customer with ${customer._count.invoices} purchases. Last order: $${avgValue.toLocaleString()}. Ready for next purchase.`,
              estimatedValue: roundMoney(avgValue * 1.2),
              confidence: 0.7,
              recommendedAction: `Send personalized upsell offer to ${name}. Recommend premium tier or bundle.`,
              sourceData: { contactId: customer.id, purchaseCount: customer._count.invoices, daysSincePurchase },
              priority: 'medium',
              timeframe: 'this_week',
            });
          }
        });

      // Sort by estimated value * confidence
      opportunities.sort((a: any, b: any) => b.estimatedValue * b.confidence - a.estimatedValue * a.confidence);

      const elapsed = Date.now() - start;
      this.host.logger.log(`[findProfitOpportunities] Found ${opportunities.length} opportunities in ${elapsed}ms`);

      return opportunities;
    } catch (error: any) {
      this.host.logger.error(`[findProfitOpportunities] Error for ${businessId}: ${error.message}`);
      return [];
    }
  }

  /* ─────── 2. Revenue Analysis ─────── */

  async analyzeRevenue(businessId: string, period?: string): Promise<RevenueAnalysis> {
    try {
      const now = new Date();
      let periodStart: Date;
      let previousStart: Date;
      let periodLabel: string;

      switch (period) {
        case 'week':
          periodStart = startOfWeek(now, { weekStartsOn: 1 });
          previousStart = subWeeks(periodStart, 1);
          periodLabel = 'This Week';
          break;
        case 'today':
          periodStart = startOfDay(now);
          previousStart = subDays(periodStart, 1);
          periodLabel = 'Today';
          break;
        default:
          periodStart = startOfMonth(now);
          previousStart = subMonths(periodStart, 1);
          periodLabel = 'This Month';
      }

      // Revenue = issued invoices in home currency (D-13/D-251): not drafts, voids, failed, fully credited or deleted.
      const [homeCurrency, currentInvoicesRaw, previousInvoicesRaw] = await Promise.all([
        this.host.getHomeCurrency(businessId),
        this.host.prisma.client.invoice.findMany({
          where: {
            businessId,
            createdAt: { gte: periodStart },
            ...REVENUE_INVOICE,
          },
          select: { id: true, total: true, status: true, currency: true, createdAt: true, contactId: true },
        }),
        this.host.prisma.client.invoice.findMany({
          where: {
            businessId,
            createdAt: { gte: previousStart, lt: periodStart },
            ...REVENUE_INVOICE,
          },
          select: { id: true, total: true, status: true, currency: true },
        }),
      ]);

      const currentInvoices = currentInvoicesRaw.filter((i) => normalizeCurrency(i.currency) === homeCurrency);
      const previousInvoices = previousInvoicesRaw.filter((i) => normalizeCurrency(i.currency) === homeCurrency);

      const creditedIds = [...currentInvoices, ...previousInvoices]
        .filter((i) => i.status === InvoiceStatus.PARTIALLY_CREDITED)
        .map((i) => i.id);
      const creditedOf = await this.host.appliedCreditsByInvoice(businessId, creditedIds);
      const billedOf = (inv: { id: string; total: number | { toNumber(): number } | null; status: InvoiceStatus }): number => {
        const total = Number(inv.total ?? 0);
        if (inv.status !== InvoiceStatus.PARTIALLY_CREDITED) return roundMoney(total);
        return fromCents(Math.max(0, toCents(total) - toCents(creditedOf.get(inv.id) ?? 0)));
      };

      const totalRevenue = sumMoney(currentInvoices.map(billedOf));
      const previousRevenue = sumMoney(previousInvoices.map(billedOf));
      const growthRate = previousRevenue > 0
        ? Math.round(((totalRevenue - previousRevenue) / previousRevenue) * 100)
        : 0;

      const invoiceCount = currentInvoices.length;
      const avgInvoiceValue = invoiceCount > 0 ? Math.round(totalRevenue / invoiceCount) : 0;

      // Top customers (home currency, cents-safe)
      const byContact = new Map<string, { amounts: number[]; count: number }>();
      for (const inv of currentInvoices) {
        if (!inv.contactId) continue;
        const entry = byContact.get(inv.contactId) ?? { amounts: [], count: 0 };
        entry.amounts.push(billedOf(inv));
        entry.count += 1;
        byContact.set(inv.contactId, entry);
      }
      const topCustomerEntries = Array.from(byContact.entries())
        .map(([contactId, data]) => ({
          contactId,
          revenue: sumMoney(data.amounts),
          invoices: data.count,
        }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);

      const contactIds = topCustomerEntries.map((c) => c.contactId);
      const contacts = contactIds.length
        ? await this.host.prisma.client.contact.findMany({
            where: { businessId, id: { in: contactIds } },
            select: { id: true, ...CONTACT_NAME_SELECT },
          })
        : [];
      const contactMap = new Map(contacts.map((c) => [c.id, contactDisplayName(c)]));

      const topCustomers = topCustomerEntries.map((c) => ({
        id: c.contactId || 'unknown',
        name: contactMap.get(c.contactId) || 'Unknown',
        revenue: c.revenue,
        invoices: c.invoices,
        avgInvoice: c.invoices > 0 ? Math.round(c.revenue / c.invoices) : 0,
      }));

      // Revenue by day (home currency, cents-safe)
      const revenueByDayMap = new Map<string, number[]>();
      currentInvoices.forEach((inv) => {
        const day = format(new Date(inv.createdAt), 'yyyy-MM-dd');
        const list = revenueByDayMap.get(day) ?? [];
        list.push(billedOf(inv));
        revenueByDayMap.set(day, list);
      });
      const revenueByDay = Array.from(revenueByDayMap.entries())
        .map(([date, amounts]) => ({ date, amount: sumMoney(amounts) }))
        .sort((a, b) => a.date.localeCompare(b.date));

      // Trends
      const trends: string[] = [];
      if (growthRate > 20) trends.push('Strong growth — accelerating revenue');
      else if (growthRate > 5) trends.push('Steady growth');
      else if (growthRate < -10) trends.push('Revenue declining — investigate causes');
      else if (growthRate < 0) trends.push('Slight revenue dip');

      if (avgInvoiceValue > 500) trends.push('High average transaction value');
      if (invoiceCount > 20) trends.push('High transaction volume');

      return {
        period: periodLabel,
        totalRevenue,
        previousPeriodRevenue: previousRevenue,
        growthRate,
        growthDirection: growthRate > 3 ? 'up' : growthRate < -3 ? 'down' : 'flat',
        averageInvoiceValue: avgInvoiceValue,
        invoiceCount,
        topCustomers,
        revenueByDay,
        trends,
      };
    } catch (error: any) {
      this.host.logger.error(`[analyzeRevenue] Error for ${businessId}: ${error.message}`);
      return this.host.emptyRevenueAnalysis(period || 'month');
    }
  }

  /* ─────── 3. Churn Risk Analysis ─────── */

  async analyzeChurnRisk(businessId: string): Promise<ChurnRisk[]> {
    try {
      const now = new Date();
      const thirtyDaysAgo = subDays(now, 30);
      const sixtyDaysAgo = subDays(now, 60);

      // Load home currency, canonical invoice money (remaining balances, D-14/D-75/D-13), and customers once
      const [homeCurrency, allInvoiceMoney, customers] = await Promise.all([
        this.host.getHomeCurrency(businessId),
        readInvoiceMoney(this.host.prisma.client, businessId, now),
        this.host.prisma.client.contact.findMany({
          where: {
            businessId,
            deletedAt: null,
            status: { in: CLIENT_STATUSES },
          },
          select: {
            id: true,
            ...CONTACT_NAME_SELECT,
            email: true,
            lastInteractionAt: true,
            createdAt: true,
          },
        }),
      ]);

      const homeInvoices = allInvoiceMoney.filter((inv) => inv.currency === homeCurrency);
      const creditedIds = homeInvoices
        .filter((inv) => inv.status === InvoiceStatus.PARTIALLY_CREDITED)
        .map((inv) => inv.id);
      const creditedOf = await this.host.appliedCreditsByInvoice(businessId, creditedIds);

      const invoicesByContact = new Map<string, InvoiceMoney[]>();
      for (const inv of homeInvoices) {
        if (!inv.contactId) continue;
        const list = invoicesByContact.get(inv.contactId) ?? [];
        list.push(inv);
        invoicesByContact.set(inv.contactId, list);
      }

      const risks: ChurnRisk[] = [];

      await Promise.all(
        customers.map(async (customer) => {
          const factors: string[] = [];
          let riskScore = 0;

          // Days since last interaction
          const daysSinceInteraction = customer.lastInteractionAt
            ? differenceInDays(now, customer.lastInteractionAt)
            : 999;
          if (daysSinceInteraction > 60) {
            riskScore += 40;
            factors.push(`No interaction in ${daysSinceInteraction} days`);
          } else if (daysSinceInteraction > 30) {
            riskScore += 25;
            factors.push(`No interaction in ${daysSinceInteraction} days`);
          }

          // Outstanding / overdue balances from canonical remaining-balance arithmetic (D-14, D-13/D-251, D-75)
          const custInvoices = invoicesByContact.get(customer.id) ?? [];
          const owedList = custInvoices
            .map((inv) => ({ inv, ...invoiceOwed(inv, now) }))
            .filter((x) => x.remaining > 0);
          const outstandingBalance = sumMoney(owedList.map((x) => x.remaining));
          const overdueBalance = sumMoney(owedList.filter((x) => x.overdue).map((x) => x.remaining));

          if (overdueBalance > 0) {
            riskScore += 30;
            factors.push(`$${overdueBalance.toLocaleString()} overdue balance`);
          }
          if (outstandingBalance > 0) {
            riskScore += 10;
          }

          // Cancelled bookings
          const cancelledBookings = await this.host.prisma.client.booking.count({
            where: {
              businessId,
              contactId: customer.id,
              status: BookingStatus.CANCELLED,
              updatedAt: { gte: thirtyDaysAgo },
            },
          });
          if (cancelledBookings > 0) {
            riskScore += 20;
            factors.push(`${cancelledBookings} cancelled booking(s) recently`);
          }

          // No bookings at all recently
          const recentBookings = await this.host.prisma.client.booking.count({
            where: {
              businessId,
              contactId: customer.id,
              startTime: { gte: sixtyDaysAgo },
              status: { not: BookingStatus.CANCELLED },
            },
          });
          if (recentBookings === 0) {
            riskScore += 15;
            factors.push('No bookings in 60 days');
          }

          // Recovery value: 30% of customer's home-currency net billed revenue
          const custTotalRevenue = sumMoney(
            custInvoices
              .filter((inv) => !NON_REVENUE_STATUSES.has(inv.status))
              .map((inv) =>
                inv.status === InvoiceStatus.PARTIALLY_CREDITED
                  ? fromCents(Math.max(0, toCents(Number(inv.total)) - toCents(creditedOf.get(inv.id) ?? 0)))
                  : Number(inv.total),
              ),
          );
          const recoveryValue = roundMoney(custTotalRevenue * 0.3);

          if (riskScore >= 40) {
            let riskLevel: ChurnRisk['riskLevel'] = 'low';
            if (riskScore >= 70) riskLevel = 'critical';
            else if (riskScore >= 50) riskLevel = 'high';
            else if (riskScore >= 40) riskLevel = 'medium';

            let action = 'Send check-in message';
            if (riskScore >= 70) action = 'Personal outreach call + retention offer';
            else if (riskScore >= 50) action = 'Send personalized retention email with special offer';

            risks.push({
              contactId: customer.id,
              contactName: contactDisplayName(customer),
              email: customer.email || '',
              riskScore,
              riskLevel,
              factors,
              daysSinceLastInteraction: daysSinceInteraction,
              outstandingBalance,
              cancelledBookings,
              recommendedAction: action,
              estimatedRecoveryValue: recoveryValue,
            });
          }
        }),
      );

      risks.sort((a: any, b: any) => b.riskScore - a.riskScore);
      return risks;
    } catch (error: any) {
      this.host.logger.error(`[analyzeChurnRisk] Error for ${businessId}: ${error.message}`);
      return [];
    }
  }

  /* ─────── 4. Pipeline Analysis ─────── */

  async analyzePipeline(businessId: string): Promise<PipelineAnalysis> {
    try {
      // Get home currency, leads by stage, and leads with home-currency open deal values
      const [homeCurrency, leadsByStage, leads] = await Promise.all([
        this.host.getHomeCurrency(businessId),
        this.host.prisma.client.contact.groupBy({
          by: ['pipelineStage'],
          where: {
            businessId,
            deletedAt: null,
            status: LEAD_STATUS,
          },
          _count: { pipelineStage: true },
        }),
        this.host.prisma.client.contact.findMany({
          where: {
            businessId,
            deletedAt: null,
            status: LEAD_STATUS,
          },
          select: {
            pipelineStage: true,
            createdAt: true,
            lastInteractionAt: true,
            deals: {
              where: { businessId, status: DealStatus.OPEN, deletedAt: null },
              select: { value: true, currency: true },
            },
          },
        }),
      ]);
      const leadsWithValue = leads.map((l) => ({
        stage: l.pipelineStage,
        value: openDealValue(l.deals, homeCurrency),
        createdAt: l.createdAt,
        lastInteractionAt: l.lastInteractionAt,
      }));

      const stageConfig = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'closed_won', 'closed_lost'];
      const stageOrder = new Map(stageConfig.map((s, i) => [s, i]));

      // Build stage data
      const stages: PipelineAnalysis['stages'] = [];
      const funnel: PipelineAnalysis['funnel'] = [];

      for (const stageName of stageConfig) {
        const stageLeads = leadsWithValue.filter((l) => l.stage === stageName || (!l.stage && stageName === 'new'));
        const count = stageLeads.length;
        const value = sumMoney(stageLeads.map((l) => l.value));

        const avgDaysInStage = stageLeads.length > 0
          ? Math.round(
              stageLeads.reduce((sum, l) => {
                const lastActivity = l.lastInteractionAt || l.createdAt || new Date();
                return sum + differenceInDays(new Date(), lastActivity);
              }, 0) / stageLeads.length,
            )
          : 0;

        // Conversion rate to next stage (simplified estimate)
        const stageIdx = stageOrder.get(stageName) || 0;
        const nextStageName = stageConfig[stageIdx + 1];
        const nextStageCount = leadsByStage.find((s) => s.pipelineStage === nextStageName)?._count.pipelineStage || 0;
        const conversionRate = count > 0 ? Math.round((nextStageCount / count) * 100) : 0;

        stages.push({
          name: stageName,
          count,
          value,
          avgDaysInStage,
          conversionRate,
        });

        if (count > 0 && stageName !== 'closed_lost') {
          // Every row here is a lead (the query selects no status; filtering on one counted none).
          const totalLeads = leadsWithValue.length || 1;
          funnel.push({
            stage: stageName,
            count,
            percentage: Math.round((count / totalLeads) * 100),
          });
        }
      }

      const activeLeads = leadsWithValue.filter((l) => l.stage !== 'closed_won' && l.stage !== 'closed_lost');
      const totalPipelineValue = sumMoney(activeLeads.map((l) => l.value));
      const wonDeals = stages.find((s) => s.name === 'closed_won');
      const avgDealSize = wonDeals && wonDeals.count > 0 ? Math.round(wonDeals.value / wonDeals.count) : 0;

      // Calculate avg days to close
      const wonContacts = await this.host.prisma.client.contact.findMany({
        where: {
          businessId,
          deletedAt: null,
          status: { in: CLIENT_STATUSES },
        },
        select: {
          createdAt: true,
          lastInteractionAt: true,
        },
        take: 50,
      });
      const avgDaysToClose = wonContacts.length > 0
        ? Math.round(
            wonContacts.reduce((sum, c) => {
              const created = c.createdAt || new Date();
              const closed = c.lastInteractionAt || new Date();
              return sum + differenceInDays(closed, created);
            }, 0) / wonContacts.length,
          )
        : 0;

      // Identify bottlenecks
      const bottlenecks: string[] = [];
      stages.forEach((stage: any) => {
        if (stage.avgDaysInStage > 14) {
          bottlenecks.push(`${stage.name}: leads stuck for ${stage.avgDaysInStage} days avg`);
        }
        if (stage.conversionRate < 20 && stage.count > 5) {
          bottlenecks.push(`${stage.name}: low conversion (${stage.conversionRate}%)`);
        }
      });

      const recommendations: string[] = [];
      if (bottlenecks.length > 0) {
        recommendations.push('Address pipeline bottlenecks to accelerate deal flow');
      }
      if (stages.find((s) => s.name === 'new')?.count === 0) {
        recommendations.push('No new leads — increase marketing activity');
      }
      if (avgDaysToClose > 30) {
        recommendations.push('Long sales cycle — implement follow-up automation');
      }

      return {
        stages,
        totalLeads: leadsWithValue.length,
        totalPipelineValue,
        avgDealSize,
        avgDaysToClose,
        bottlenecks,
        recommendations,
        funnel,
      };
    } catch (error: any) {
      this.host.logger.error(`[analyzePipeline] Error for ${businessId}: ${error.message}`);
      return this.host.emptyPipelineAnalysis();
    }
  }

  /* ─────── 5. Cash Flow Analysis ─────── */

  async analyzeCashFlow(businessId: string): Promise<CashFlowAnalysis> {
    try {
      const now = new Date();
      const monthStart = startOfMonth(now);
      const thirtyDaysAgo = subDays(now, 30);
      const thirtyDaysAhead = addDays(now, 30);

      // P119 (FU-CORTEX-INSIGHT-CASH-TRUTH, D-14, D-13/D-251, D-75):
      // Read cash-in strictly from canonical payment rows by transaction date (and paidAt for
      // rowless PAID invoices per D-249/D-250, never updatedAt), and outstanding/upcoming
      // balances from canonical remaining balance (readInvoiceMoney + invoiceOwed), scoped to
      // the business's home currency and own live invoices/payments.
      const [homeCurrency, allInvoiceMoney, expenses] = await Promise.all([
        this.host.getHomeCurrency(businessId),
        readInvoiceMoney(this.host.prisma.client, businessId, now),
        this.host.prisma.client.expense.findMany({
          where: {
            businessId,
            deletedAt: null,
            status: 'PAID',
            date: { gte: monthStart },
          },
          select: { amount: true, currency: true },
        }),
      ]);

      const homeInvoices = allInvoiceMoney.filter((inv) => inv.currency === homeCurrency);
      const homeCash = homeInvoices.flatMap((inv) => inv.cash);

      // Money in = net home-currency cash received this month (SUCCESSFUL + negative REFUNDED, D-14)
      const moneyIn = sumMoney(
        homeCash
          .filter((row) => !!row.at && new Date(row.at) >= monthStart)
          .map((row) => row.amount),
      );

      // Money out = paid, non-deleted home-currency expenses (if tracked) or estimated from positive cash-in
      const homeExpenses = expenses.filter((e) => (normalizeCurrency(e.currency) || homeCurrency) === homeCurrency);
      const moneyOut = homeExpenses.length > 0
        ? sumMoney(homeExpenses.map((e) => Number(e.amount ?? 0)))
        : Math.round(Math.max(0, moneyIn) * 0.4); // Estimate 40% costs if no expense tracking

      const netFlow = subtractMoney(moneyIn, moneyOut);

      // Outstanding & DSO from canonical remaining balances (excludes paid-off / deleted / other currencies)
      const openOwed = homeInvoices
        .map((inv) => ({ inv, ...invoiceOwed(inv, now) }))
        .filter((x) => x.remaining > 0);
      const totalOutstanding = sumMoney(openOwed.map((x) => x.remaining));

      const openIds = openOwed.map((x) => x.inv.id);
      const openMetaRows = openIds.length
        ? await this.host.prisma.client.invoice.findMany({
            where: { businessId, deletedAt: null, id: { in: openIds } },
            select: { id: true, createdAt: true, contact: { select: CONTACT_NAME_SELECT } },
          })
        : [];
      const openMetaMap = new Map(openMetaRows.map((row) => [row.id, row]));

      const avgDaysOutstanding = openOwed.length > 0
        ? Math.round(
            openOwed.reduce((sum, x) => {
              const created = openMetaMap.get(x.inv.id)?.createdAt || now;
              return sum + differenceInDays(now, created);
            }, 0) / openOwed.length,
          )
        : 0;

      const collectedPositive = Math.max(0, moneyIn);
      const collectionRate = (collectedPositive + totalOutstanding) > 0
        ? Math.round((collectedPositive / (collectedPositive + totalOutstanding)) * 100)
        : 0;

      // Upcoming payments due (next 30 days, remaining balance in home currency)
      const upcomingPaymentsDue = openOwed
        .filter((x) => x.inv.dueDate && new Date(x.inv.dueDate) >= now && new Date(x.inv.dueDate) <= thirtyDaysAhead)
        .sort((a, b) => new Date(a.inv.dueDate!).getTime() - new Date(b.inv.dueDate!).getTime())
        .slice(0, 10)
        .map((x) => {
          const meta = openMetaMap.get(x.inv.id);
          const dueDate = x.inv.dueDate ? new Date(x.inv.dueDate) : now;
          return {
            id: x.inv.id,
            contactName: contactDisplayName(meta?.contact),
            amount: x.remaining,
            dueDate,
            daysUntilDue: differenceInDays(dueDate, now),
          };
        });

      // Collection issues
      const collectionIssues: string[] = [];
      if (avgDaysOutstanding > 30) {
        collectionIssues.push(`Average collection time is ${avgDaysOutstanding} days`);
      }
      if (collectionRate < 60) {
        collectionIssues.push(`Collection rate is ${collectionRate}% — improve follow-up`);
      }

      // Simple forecast — project next 30 days from net home-currency cash received in the last 30
      // over live own-tenant invoices (readInvoiceMoney cash rows match CASH_NET_PAYMENT_WHERE / D-14).
      const last30Cash = homeCash.filter((row) => !!row.at && new Date(row.at) >= thirtyDaysAgo);
      const avgDailyInflow = last30Cash.length > 0
        ? sumMoney(last30Cash.map((row) => row.amount)) / 30
        : moneyIn / 30;

      const projectedInflow = Math.round(avgDailyInflow * 30);
      const projectedOutflow = moneyOut; // Assume similar outflow
      const projectedNet = subtractMoney(projectedInflow, projectedOutflow);

      // Runway (months at current burn rate)
      const monthlyBurn = moneyOut || 1;
      const runway = moneyIn > 0 ? Math.round((moneyIn / monthlyBurn) * 10) / 10 : 0;

      return {
        period: 'This Month',
        moneyIn,
        moneyOut,
        netFlow,
        runway,
        collectionRate,
        daysSalesOutstanding: avgDaysOutstanding,
        upcomingPaymentsDue,
        collectionIssues,
        forecast: {
          projectedInflow,
          projectedOutflow,
          projectedNet,
          riskLevel: projectedNet < 0 ? 'high' : projectedNet < moneyIn * 0.2 ? 'medium' : 'low',
        },
      };
    } catch (error: any) {
      this.host.logger.error(`[analyzeCashFlow] Error for ${businessId}: ${error.message}`);
      return this.host.emptyCashFlowAnalysis();
    }
  }
}
