import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { skipTenantIsolation } from '@keyflow/db';
import { LEVEL_RANK, memberModuleLevel, rankOf } from '../../core/authority/module-vocabulary';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runWithTenant } from '../../core/tenant/tenant-context';
import { resolveCrmAccess, visibilityClause } from '../crm/crm-permissions.helper';

export interface BusinessMetricSnapshot {
  businessId: string;
  businessName: string;
  contactCount: number;
  totalRevenue: number;
  invoiceCount: number;
  paidInvoiceCount: number;
  overdueInvoiceCount: number;
  totalOverdueAmount: number;
  bookingCount: number;
  upcomingBookingCount: number;
  quoteCount: number;
  sentQuoteCount: number;
  openDealCount: number;
  dealValue: number;
  contentRequestCount: number;
  contentDeliveredCount: number;
  taskCount: number;
  completedTaskCount: number;
  callCount: number;
  completedCallCount: number;
  avgInvoiceValue: number;
  avgDealValue: number;
  collectionRate: number; // % of invoices paid
}

export interface CrossBusinessBenchmark {
  metric: string;
  userAvg: number;
  userMax: number;
  userMin: number;
  userMedian: number;
  peerAvg?: number;
  topPercentile?: number;
}

export interface CrossBusinessIntelligenceResult {
  businesses: BusinessMetricSnapshot[];
  benchmarks: CrossBusinessBenchmark[];
  aggregated: {
    totalRevenue: number;
    totalContacts: number;
    totalDeals: number;
    totalBookings: number;
    totalContentDelivered: number;
    avgCollectionRate: number;
    avgDealSize: number;
  };
  insights: string[];
}

interface SnapshotScopeFlags {
  revenue: boolean;
  crm: boolean;
  bookings: boolean;
  content: boolean;
}

interface ScopedSnapshot {
  snapshot: BusinessMetricSnapshot;
  scopes: SnapshotScopeFlags;
}

@Injectable()
export class CrossBusinessIntelligenceService {
  private readonly logger = new Logger(CrossBusinessIntelligenceService.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregateForUser(userId: string): Promise<CrossBusinessIntelligenceResult> {
    if (!userId || !userId.trim()) {
      throw new UnauthorizedException('Authentication required');
    }

    const [user, memberships] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: userId },
        select: { role: true },
      }),
      this.prisma.client.membership.findMany(
        skipTenantIsolation({
          where: { userId },
          include: { business: { select: { id: true, name: true } } },
        }),
      ),
    ]);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const scopedSnapshots: ScopedSnapshot[] = [];

    for (const membership of memberships) {
      const scopes: SnapshotScopeFlags = isSuperAdmin
        ? { revenue: true, crm: true, bookings: true, content: true }
        : {
            revenue: rankOf(memberModuleLevel(membership, 'revenue')) >= LEVEL_RANK.read,
            crm: rankOf(memberModuleLevel(membership, 'crm')) >= LEVEL_RANK.read,
            bookings: rankOf(memberModuleLevel(membership, 'bookings')) >= LEVEL_RANK.read,
            content: rankOf(memberModuleLevel(membership, 'content')) >= LEVEL_RANK.read,
          };
      const snapshot = await runWithTenant(membership.businessId, userId, () =>
        this.snapshotBusiness(
          membership.businessId,
          userId,
          scopes,
          membership.business?.name,
        ),
      );
      scopedSnapshots.push({ snapshot, scopes });
    }

    const snapshots = scopedSnapshots.map((s) => s.snapshot);
    const benchmarks = this.computeBenchmarks(scopedSnapshots);
    const aggregated = this.computeAggregated(scopedSnapshots);
    const insights = this.generateInsights(scopedSnapshots, aggregated);

    return { businesses: snapshots, benchmarks, aggregated, insights };
  }

  /**
   * Resolves which `callLog.contactId` values in `businessId` are visible to
   * the caller under `contactVisClause`, without relying on an uncapped
   * `contact.findMany` (which `defaultTakeExtension` caps at 1,000 rows).
   */
  private async resolveVisibleCallContactIds(
    businessId: string,
    contactVisClause: NonNullable<ReturnType<typeof visibilityClause>>,
  ): Promise<string[]> {
    const linkedIds: string[] = [];
    const PAGE_SIZE = 500;
    let cursorId: string | undefined;

    for (;;) {
      const batch = await this.prisma.client.callLog.findMany({
        where: {
          businessId,
          contactId: { not: null },
          ...(cursorId ? { id: { gt: cursorId } } : {}),
        },
        select: { id: true, contactId: true },
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
      });
      for (const row of batch) {
        if (row.contactId) linkedIds.push(row.contactId);
      }
      if (batch.length < PAGE_SIZE) break;
      cursorId = batch[batch.length - 1].id;
    }

    const uniqueIds = [...new Set(linkedIds)];
    if (uniqueIds.length === 0) return [];

    const visibleIds: string[] = [];
    for (let i = 0; i < uniqueIds.length; i += PAGE_SIZE) {
      const chunk = uniqueIds.slice(i, i + PAGE_SIZE);
      const visibleChunk = await this.prisma.client.contact.findMany({
        where: {
          businessId,
          deletedAt: null,
          id: { in: chunk },
          AND: [contactVisClause],
        },
        select: { id: true },
        take: chunk.length,
      });
      for (const c of visibleChunk) visibleIds.push(c.id);
    }

    return visibleIds;
  }

  private async snapshotBusiness(
    businessId: string,
    userId: string,
    scopes: SnapshotScopeFlags,
    knownBusinessName?: string,
  ): Promise<BusinessMetricSnapshot> {
    // D-133: when CRM is readable for a non-OWNER/non-SUPER_ADMIN member, apply contact visibility
    // so PRIVATE contacts (and tasks/calls linked to them) are never counted.
    let contactVisClause: ReturnType<typeof visibilityClause> = null;
    if (scopes.crm) {
      const crmAccess = await resolveCrmAccess(this.prisma, businessId, userId);
      contactVisClause = visibilityClause(crmAccess, userId);
    }

    const visibleCallContactIds =
      scopes.crm && contactVisClause
        ? await this.resolveVisibleCallContactIds(businessId, contactVisClause)
        : null;

    // For non-OWNER/non-SUPER_ADMIN members, contactless calls fail closed to caller's own calls
    // (`{ contactId: null, callerId: userId }`) so unlinked private calls are never counted across members.
    const callLogWhere =
      visibleCallContactIds !== null
        ? visibleCallContactIds.length > 0
          ? {
              businessId,
              OR: [
                { contactId: null, callerId: userId },
                { contactId: { in: visibleCallContactIds } },
              ],
            }
          : { businessId, contactId: null, callerId: userId }
        : { businessId };

    const [
      contactCount,
      invoiceAgg,
      invoiceCounts,
      bookingCount,
      upcomingBookings,
      quoteCounts,
      dealAgg,
      contentCounts,
      taskCounts,
      callCounts,
      businessRow,
    ] = await Promise.all([
      scopes.crm
        ? this.prisma.client.contact.count({
            where: {
              businessId,
              deletedAt: null,
              ...(contactVisClause ? { AND: [contactVisClause] } : {}),
            },
          })
        : Promise.resolve(0),
      scopes.revenue
        ? this.prisma.client.invoice.aggregate({
            where: { businessId, deletedAt: null },
            _sum: { total: true },
            _avg: { total: true },
          })
        : Promise.resolve({ _sum: { total: 0 }, _avg: { total: 0 } }),
      scopes.revenue
        ? this.prisma.client.invoice.groupBy({
            by: ['status'],
            where: { businessId, deletedAt: null },
            _count: { id: true },
            _sum: { total: true },
          })
        : Promise.resolve([]),
      scopes.bookings
        ? this.prisma.client.booking.count({ where: { businessId, deletedAt: null } })
        : Promise.resolve(0),
      scopes.bookings
        ? this.prisma.client.booking.count({
            where: { businessId, deletedAt: null, startTime: { gte: new Date() }, status: { not: 'CANCELLED' } },
          })
        : Promise.resolve(0),
      scopes.revenue
        ? this.prisma.client.quote.groupBy({
            by: ['status'],
            where: { businessId, deletedAt: null },
            _count: { id: true },
          })
        : Promise.resolve([]),
      scopes.revenue
        ? this.prisma.client.deal.aggregate({
            where: { businessId, deletedAt: null, status: 'OPEN' },
            _sum: { value: true },
            _avg: { value: true },
            _count: { id: true },
          })
        : Promise.resolve({ _sum: { value: 0 }, _avg: { value: 0 }, _count: { id: 0 } }),
      scopes.content
        ? this.prisma.client.contentRequest.groupBy({
            by: ['status'],
            where: { businessId },
            _count: { id: true },
          })
        : Promise.resolve([]),
      scopes.crm
        ? this.prisma.client.contactTask.groupBy({
            by: ['status'],
            where: {
              businessId,
              deletedAt: null,
              ...(contactVisClause
                ? { contact: { is: { businessId, deletedAt: null, AND: [contactVisClause] } } }
                : {}),
            },
            _count: { id: true },
          })
        : Promise.resolve([]),
      scopes.crm
        ? this.prisma.client.callLog.groupBy({
            by: ['completedAt'],
            where: callLogWhere,
            _count: { id: true },
          })
        : Promise.resolve([]),
      knownBusinessName
        ? Promise.resolve({ name: knownBusinessName })
        : this.prisma.client.business.findUnique({ where: { id: businessId }, select: { name: true } }),
    ]);

    const paidInvoices = invoiceCounts.find((c) => c.status === 'PAID');
    const overdueInvoices = invoiceCounts.find((c) => c.status === 'OVERDUE');
    const sentQuotes = quoteCounts.find((c) => c.status === 'SENT');
    const deliveredContent = contentCounts.find((c) => c.status === 'DELIVERED');
    const completedTasks = taskCounts.find((c) => c.status === 'COMPLETED');

    const totalInvoices = invoiceCounts.reduce((s, c) => s + c._count.id, 0);
    const collectionRate = totalInvoices > 0 && paidInvoices ? paidInvoices._count.id / totalInvoices : 0;

    return {
      businessId,
      businessName: businessRow?.name || businessId,
      contactCount,
      totalRevenue: Number(invoiceAgg._sum.total ?? 0),
      invoiceCount: totalInvoices,
      paidInvoiceCount: paidInvoices?._count.id ?? 0,
      overdueInvoiceCount: overdueInvoices?._count.id ?? 0,
      totalOverdueAmount: Number(overdueInvoices?._sum.total ?? 0),
      bookingCount,
      upcomingBookingCount: upcomingBookings,
      quoteCount: quoteCounts.reduce((s, c) => s + c._count.id, 0),
      sentQuoteCount: sentQuotes?._count.id ?? 0,
      openDealCount: dealAgg._count.id,
      dealValue: Number(dealAgg._sum.value ?? 0),
      contentRequestCount: contentCounts.reduce((s, c) => s + c._count.id, 0),
      contentDeliveredCount: deliveredContent?._count.id ?? 0,
      taskCount: taskCounts.reduce((s, c) => s + c._count.id, 0),
      completedTaskCount: completedTasks?._count.id ?? 0,
      callCount: callCounts.reduce((s, c) => s + c._count.id, 0),
      completedCallCount: callCounts.filter((c) => c.completedAt !== null).reduce((s, c) => s + c._count.id, 0),
      avgInvoiceValue: Number(invoiceAgg._avg.total ?? 0),
      avgDealValue: Number(dealAgg._avg.value ?? 0),
      collectionRate,
    };
  }

  private computeBenchmarks(scopedSnapshots: ScopedSnapshot[]): CrossBusinessBenchmark[] {
    const metrics = [
      { key: 'totalRevenue', label: 'Total Revenue', scope: 'revenue' },
      { key: 'contactCount', label: 'Contacts', scope: 'crm' },
      { key: 'avgInvoiceValue', label: 'Avg Invoice Value', scope: 'revenue' },
      { key: 'avgDealValue', label: 'Avg Deal Value', scope: 'revenue' },
      { key: 'collectionRate', label: 'Collection Rate', scope: 'revenue' },
      { key: 'contentDeliveredCount', label: 'Content Delivered', scope: 'content' },
    ] as const;

    return metrics.map((m) => {
      const values = scopedSnapshots
        .filter((s) => s.scopes[m.scope])
        .map((s) => s.snapshot[m.key as keyof BusinessMetricSnapshot] as number)
        .filter((v) => !isNaN(v));
      values.sort((a, b) => a - b);
      const sum = values.reduce((a, b) => a + b, 0);
      const avg = values.length > 0 ? sum / values.length : 0;
      const mid = Math.floor(values.length / 2);
      const median =
        values.length === 0
          ? 0
          : values.length % 2 === 1
            ? values[mid]
            : (values[mid - 1] + values[mid]) / 2;
      return {
        metric: m.label,
        userAvg: Math.round(avg * 100) / 100,
        userMax: values.length > 0 ? Math.max(...values) : 0,
        userMin: values.length > 0 ? Math.min(...values) : 0,
        userMedian: Math.round(median * 100) / 100,
      };
    });
  }

  private computeAggregated(scopedSnapshots: ScopedSnapshot[]) {
    const revSnapshots = scopedSnapshots.filter((s) => s.scopes.revenue).map((s) => s.snapshot);
    const crmSnapshots = scopedSnapshots.filter((s) => s.scopes.crm).map((s) => s.snapshot);
    const bookingSnapshots = scopedSnapshots.filter((s) => s.scopes.bookings).map((s) => s.snapshot);
    const contentSnapshots = scopedSnapshots.filter((s) => s.scopes.content).map((s) => s.snapshot);

    const totalRevenue = revSnapshots.reduce((s, b) => s + b.totalRevenue, 0);
    const totalContacts = crmSnapshots.reduce((s, b) => s + b.contactCount, 0);
    const totalDeals = revSnapshots.reduce((s, b) => s + b.openDealCount, 0);
    const totalBookings = bookingSnapshots.reduce((s, b) => s + b.bookingCount, 0);
    const totalContentDelivered = contentSnapshots.reduce((s, b) => s + b.contentDeliveredCount, 0);
    const avgCollectionRate =
      revSnapshots.length > 0 ? revSnapshots.reduce((s, b) => s + b.collectionRate, 0) / revSnapshots.length : 0;
    const avgDealSize =
      revSnapshots.length > 0 ? revSnapshots.reduce((s, b) => s + b.avgDealValue, 0) / revSnapshots.length : 0;

    return { totalRevenue, totalContacts, totalDeals, totalBookings, totalContentDelivered, avgCollectionRate, avgDealSize };
  }

  private generateInsights(
    scopedSnapshots: ScopedSnapshot[],
    aggregated: CrossBusinessIntelligenceResult['aggregated'],
  ): string[] {
    const insights: string[] = [];
    const revSnapshots = scopedSnapshots.filter((s) => s.scopes.revenue).map((s) => s.snapshot);
    const contentSnapshots = scopedSnapshots.filter((s) => s.scopes.content).map((s) => s.snapshot);

    if (revSnapshots.length > 1) {
      const bestRevenue = revSnapshots.reduce((a, b) => (a.totalRevenue > b.totalRevenue ? a : b));
      insights.push(`${bestRevenue.businessName} is your top revenue business at $${bestRevenue.totalRevenue.toLocaleString()}.`);
    }

    const lowCollection = revSnapshots.filter((s) => s.collectionRate < 0.5 && s.invoiceCount > 0);
    if (lowCollection.length > 0) {
      insights.push(`${lowCollection.length} business${lowCollection.length > 1 ? 'es' : ''} have a collection rate below 50%. Consider tightening payment terms.`);
    }

    const highOverdue = revSnapshots.filter((s) => s.totalOverdueAmount > 1000);
    if (highOverdue.length > 0) {
      insights.push(`${highOverdue.length} business${highOverdue.length > 1 ? 'es' : ''} have over $1,000 in overdue invoices.`);
    }

    const noContent = contentSnapshots.filter((s) => s.contentRequestCount === 0);
    if (noContent.length > 0) {
      insights.push(`${noContent.length} business${noContent.length > 1 ? 'es' : ''} have no content requests. Content marketing can drive engagement.`);
    }

    if (revSnapshots.length > 0 && aggregated.avgCollectionRate > 0.9) {
      insights.push('Excellent collection rate across your portfolio — keep it up!');
    }

    return insights;
  }
}
