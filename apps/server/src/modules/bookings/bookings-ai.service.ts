import { Injectable, Inject, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiUsageService } from '../ai/ai-usage.service';

@Injectable()
export class BookingsAiService {
  private readonly logger = new Logger(BookingsAiService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  private sanitizeInput(input: string, maxLen = 500): string {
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

  private async buildBookingsContext(businessId: string): Promise<string> {
    const [bookings, services, staff] = await Promise.all([
      this.db.booking.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, status: true, startTime: true, endTime: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
          service: { select: { id: true, name: true, duration: true, price: true } },
          staff: { select: { id: true, name: true } },
        },
        orderBy: { startTime: 'desc' },
        take: 100,
      }),
      this.db.service.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, duration: true, price: true },
        orderBy: { name: 'asc' },
      }),
      this.db.staffMember.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const parts: string[] = [];

    parts.push(`Services (${services.length}):`);
    services.forEach((s) => {
      parts.push(`  - ${s.name} (${s.duration} min, $${s.price}) [ID: ${s.id}]`);
    });

    parts.push(`\nStaff (${staff.length}):`);
    staff.forEach((s) => {
      parts.push(`  - ${s.name} [ID: ${s.id}]`);
    });

    parts.push(`\nBookings (${bookings.length}):`);
    bookings.forEach((b) => {
      const contactName = b.contact
        ? `${b.contact.firstName ?? ''} ${b.contact.lastName ?? ''}`.trim() || b.contact.email || 'Unknown'
        : 'No contact';
      const serviceName = b.service?.name ?? 'Unknown service';
      const staffName = b.staff?.name ?? 'Unassigned';
      const start = new Date(b.startTime).toISOString();
      const end = new Date(b.endTime).toISOString();
      parts.push(`  - ${b.status} | ${serviceName} | ${contactName} | Staff: ${staffName} | ${start} - ${end} [ID: ${b.id}]`);
    });

    return parts.join('\n');
  }

  async naturalLanguageSearch(businessId: string, query: string) {
    const start = Date.now();
    const sanitized = this.sanitizeInput(query, 500);

    const [bookings, services, staff] = await Promise.all([
      this.db.booking.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, status: true, startTime: true, endTime: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          service: { select: { id: true, name: true, duration: true, price: true } },
          staff: { select: { id: true, name: true } },
        },
        orderBy: { startTime: 'desc' },
        take: 200,
      }),
      this.db.service.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, duration: true, price: true },
      }),
      this.db.staffMember.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true },
      }),
    ]);

    const knownStatuses = [...new Set(bookings.map(b => b.status))];
    const knownServices = services.map(s => s.name);
    const knownStaff = staff.map(s => s.name);

    const prompt = `You are a Bookings search translator for a Caribbean service business (TTD currency, Trinidad & Tobago).
Convert a natural language query into structured Booking filter parameters.

Available filter fields:
- type: "bookings" | "services" | "staff"
- search: text search across client name, email, service name, staff name
- status: booking status (known: ${knownStatuses.join(', ') || 'PENDING, CONFIRMED, CANCELLED, COMPLETED'})
- serviceName: filter by service (known: ${knownServices.join(', ') || 'none'})
- staffName: filter by staff member (known: ${knownStaff.join(', ') || 'none'})
- dateFrom: ISO date string (start of range)
- dateTo: ISO date string (end of range)
- today: boolean (only today's bookings)
- thisWeek: boolean (only this week's bookings)
- upcoming: boolean (only future bookings)
- sortBy: newest|oldest|startTime|status

Respond in valid JSON:
{
  "type": "bookings",
  "filters": { ... relevant filters only ... },
  "interpretation": "What you understood the user wants",
  "confidence": 0.9
}

Only include filters relevant to the query. Current date: ${new Date().toISOString()}.`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'bookings_nl_search',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: sanitized },
      ],
      maxTokens: 600,
      temperature: 0.2,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Bookings NL search took ${duration}ms`);

    try {
      const parsed = JSON.parse(result.content);
      const resultData = await this.executeNlSearch(businessId, parsed);
      return { ...parsed, results: resultData };
    } catch {
      return { type: 'bookings', filters: {}, interpretation: result.content, confidence: 0, results: [] };
    }
  }

  private async executeNlSearch(businessId: string, parsed: any) {
    const { type, filters } = parsed;
    if (!filters) return [];

    if (type === 'services') {
      const where: any = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      return this.db.service.findMany({ where, orderBy: { name: 'asc' }, take: 50 });
    }

    if (type === 'staff') {
      const where: any = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      return this.db.staffMember.findMany({ where, orderBy: { name: 'asc' }, take: 50 });
    }

    const where: any = { businessId, deletedAt: null };
    if (filters.status) where.status = filters.status;

    const now = new Date();
    if (filters.today) {
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
      where.startTime = { gte: startOfDay, lt: endOfDay };
    } else if (filters.thisWeek) {
      const startOfWeek = new Date(now);
      startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      const endOfWeek = new Date(startOfWeek.getTime() + 7 * 24 * 60 * 60 * 1000);
      where.startTime = { gte: startOfWeek, lt: endOfWeek };
    } else if (filters.upcoming) {
      where.startTime = { gte: now };
    } else if (filters.dateFrom || filters.dateTo) {
      where.startTime = {};
      if (filters.dateFrom) where.startTime.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.startTime.lte = new Date(filters.dateTo);
    }

    if (filters.serviceName) {
      const service = await this.db.service.findFirst({
        where: { businessId, name: { contains: filters.serviceName, mode: 'insensitive' }, deletedAt: null },
      });
      if (service) where.serviceId = service.id;
    }

    if (filters.staffName) {
      const staffMember = await this.db.staffMember.findFirst({
        where: { businessId, name: { contains: filters.staffName, mode: 'insensitive' }, deletedAt: null },
      });
      if (staffMember) where.staffId = staffMember.id;
    }

    const orderBy: any = {};
    if (filters.sortBy === 'oldest') orderBy.startTime = 'asc';
    else if (filters.sortBy === 'status') orderBy.status = 'asc';
    else orderBy.startTime = 'desc';

    return this.db.booking.findMany({
      where,
      orderBy,
      take: 50,
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        service: { select: { id: true, name: true, duration: true, price: true } },
        staff: { select: { id: true, name: true } },
      },
    });
  }

  async scheduleOptimizer(businessId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const recentBookings = await this.db.booking.findMany({
      where: { businessId, deletedAt: null, startTime: { gte: thirtyDaysAgo } },
      select: { startTime: true, endTime: true, status: true, staffId: true, serviceId: true },
      orderBy: { startTime: 'asc' },
    });

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const hourDistribution: Record<number, number> = {};
    const dayDistribution: Record<number, number> = {};
    let activeCount = 0;
    let cancelledCount = 0;
    for (const b of recentBookings) {
      const dt = new Date(b.startTime);
      const hour = dt.getHours();
      const day = dt.getDay();
      hourDistribution[hour] = (hourDistribution[hour] || 0) + 1;
      dayDistribution[day] = (dayDistribution[day] || 0) + 1;
      if (b.status === 'CANCELLED' || b.status === 'NO_SHOW') cancelledCount++;
      else activeCount++;
    }

    const formatHour = (h: number) => {
      const suffix = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}:00 ${suffix}`;
    };

    const peakHours = Object.entries(hourDistribution)
      .map(([h, count]) => ({ hour: Number(h), bookings: count, label: formatHour(Number(h)) }))
      .sort((a, b) => b.bookings - a.bookings)
      .slice(0, 5);

    const peakDays = Object.entries(dayDistribution)
      .map(([d, count]) => ({ day: dayNames[Number(d)] ?? 'Day', bookings: count }))
      .sort((a, b) => b.bookings - a.bookings)
      .slice(0, 5);

    const avgDayBookings =
      recentBookings.length > 0 ? recentBookings.length / Math.max(1, Object.keys(dayDistribution).length) : 0;
    const gaps = [1, 2, 3, 4, 5]
      .filter((d) => (dayDistribution[d] ?? 0) < Math.max(1, avgDayBookings * 0.6))
      .slice(0, 3)
      .map((d) => ({
        description: `Low booking volume on ${dayNames[d]} (${dayDistribution[d] ?? 0} bookings in 30 days)`,
        suggestion: `Offer off-peak promos or automated waitlist fills for ${dayNames[d]} slots`,
      }));

    const completionRatio = recentBookings.length > 0 ? activeCount / recentBookings.length : 0;
    const utilizationScore = Math.min(100, Math.max(10, Math.round(completionRatio * 75 + Math.min(25, recentBookings.length))));
    const utilizationLabel =
      utilizationScore >= 80 ? 'excellent' : utilizationScore >= 60 ? 'good' : utilizationScore >= 40 ? 'fair' : 'low';

    const recommendations: Array<{ title: string; description: string; impact: string; category: string }> = [];
    if (peakHours[0]) {
      recommendations.push({
        title: `Protect peak capacity around ${peakHours[0].label}`,
        description: `${peakHours[0].bookings} bookings concentrated at ${peakHours[0].label}. Prioritize high-margin services or extra staff coverage here.`,
        impact: 'high',
        category: 'staffing',
      });
    }
    if (gaps.length > 0) {
      recommendations.push({
        title: 'Fill off-peak weekday gaps',
        description: gaps[0].suggestion,
        impact: 'medium',
        category: 'scheduling',
      });
    }
    if (recentBookings.length > 0 && cancelledCount / recentBookings.length > 0.15) {
      recommendations.push({
        title: 'Enable deposit or 24h reminder automation',
        description: `${Math.round((cancelledCount / recentBookings.length) * 100)}% of recent bookings were cancelled or no-shows.`,
        impact: 'high',
        category: 'pricing',
      });
    }

    return {
      summary: `Deterministic schedule analysis (Engine E04/E05, 0 LLM calls): ${recentBookings.length} bookings over the last 30 days (${utilizationScore}/100 utilization).`,
      peakHours,
      peakDays,
      gaps,
      recommendations,
      utilizationScore,
      utilizationLabel,
      engine: 'E04/E05',
      llmCalls: 0,
    };
  }

  async noShowPredictor(businessId: string) {
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [historicalBookings, upcomingBookings] = await Promise.all([
      this.db.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: ninetyDaysAgo, lt: now } },
        select: {
          id: true, status: true, startTime: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
          service: { select: { name: true } },
          staff: { select: { name: true } },
        },
        orderBy: { startTime: 'desc' },
      }),
      this.db.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: now, lte: sevenDaysFromNow }, status: { in: ['PENDING', 'CONFIRMED'] } },
        select: {
          id: true, status: true, startTime: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
          service: { select: { name: true, price: true } },
          staff: { select: { name: true } },
        },
        orderBy: { startTime: 'asc' },
      }),
    ]);

    const totalHistorical = historicalBookings.length;
    const missedCount = historicalBookings.filter(
      (b) => b.status === 'CANCELLED' || b.status === 'NO_SHOW',
    ).length;
    const baseRate = totalHistorical > 0 ? missedCount / totalHistorical : 0.12;
    const overallCancellationRate = Math.round(baseRate * 1000) / 10;

    // Empirical Bayes Beta-Binomial shrinkage prior (pseudo-count k = 4)
    const priorWeight = 4;
    const alpha0 = Math.max(0.25, baseRate * priorWeight);
    const beta0 = Math.max(0.25, (1 - baseRate) * priorWeight);

    const contactHistory: Record<string, { total: number; missed: number; name: string }> = {};
    const weekdayStats: Record<number, { total: number; missed: number }> = {};
    for (const b of historicalBookings) {
      const day = new Date(b.startTime).getDay();
      if (!weekdayStats[day]) weekdayStats[day] = { total: 0, missed: 0 };
      weekdayStats[day].total++;
      const isMissed = b.status === 'CANCELLED' || b.status === 'NO_SHOW';
      if (isMissed) weekdayStats[day].missed++;
      if (b.contact) {
        const cid = b.contact.id;
        if (!contactHistory[cid]) {
          contactHistory[cid] = {
            total: 0,
            missed: 0,
            name: `${b.contact.firstName ?? ''} ${b.contact.lastName ?? ''}`.trim() || b.contact.email || 'Unknown',
          };
        }
        contactHistory[cid].total++;
        if (isMissed) contactHistory[cid].missed++;
      }
    }

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const atRiskBookings = upcomingBookings
      .map((b) => {
        const clientName = b.contact
          ? `${b.contact.firstName ?? ''} ${b.contact.lastName ?? ''}`.trim() || b.contact.email || 'Unknown'
          : 'Walk-in';
        const hist = b.contact ? contactHistory[b.contact.id] : undefined;
        const posterior = (alpha0 + (hist?.missed ?? 0)) / (alpha0 + beta0 + (hist?.total ?? 0));
        const day = new Date(b.startTime).getDay();
        const dayStat = weekdayStats[day];
        const dayRate = dayStat && dayStat.total >= 3 ? dayStat.missed / dayStat.total : baseRate;
        const pendingBoost = b.status === 'PENDING' ? 0.12 : 0;
        const rawProb = Math.min(0.95, Math.max(0.05, posterior * 0.7 + dayRate * 0.3 + pendingBoost));
        const riskScore = Math.round(rawProb * 100);
        const riskLevel = riskScore >= 60 ? 'high' : riskScore >= 35 ? 'medium' : 'low';
        const reasons: string[] = [];
        if (hist && hist.missed > 0) {
          reasons.push(`Client history: ${hist.missed}/${hist.total} prior cancellations/no-shows`);
        }
        if (b.status === 'PENDING') {
          reasons.push('Booking is still PENDING confirmation');
        }
        if (dayStat && dayStat.total >= 3 && dayRate > baseRate * 1.25) {
          reasons.push(`${dayNames[day]} has elevated historical cancellation rate (${Math.round(dayRate * 100)}%)`);
        }
        if (reasons.length === 0) {
          reasons.push('Baseline tenant attendance risk');
        }
        return {
          bookingId: b.id,
          clientName,
          serviceName: b.service?.name ?? 'Service',
          scheduledTime: new Date(b.startTime).toISOString(),
          riskScore,
          riskLevel,
          reasons,
          suggestedAction:
            riskLevel === 'high'
              ? 'Request confirmation or deposit 24h before appointment'
              : riskLevel === 'medium'
                ? 'Send automated WhatsApp/SMS reminder 24h before'
                : 'Standard reminder flow',
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore);

    const patterns = Object.entries(weekdayStats)
      .filter(([, s]) => s.total >= 3 && s.missed / s.total > Math.max(0.15, baseRate))
      .sort(([, a], [, b]) => b.missed / b.total - a.missed / a.total)
      .slice(0, 3)
      .map(([d, s]) => ({
        pattern: `${dayNames[Number(d)]} bookings show ${Math.round((s.missed / s.total) * 100)}% cancellation/no-show rate (${s.missed}/${s.total})`,
        impact: s.missed / s.total >= 0.3 ? 'high' : 'medium',
      }));

    return {
      summary: `Empirical Bayes no-show risk assessment (Engine E05, 0 LLM calls): ${overallCancellationRate}% 90-day baseline across ${totalHistorical} bookings; ${atRiskBookings.filter((r) => r.riskLevel === 'high').length} high-risk upcoming appointments.`,
      overallCancellationRate,
      atRiskBookings,
      patterns,
      recommendations: [
        {
          title: 'Automated 24h confirmation for high-risk slots',
          description: 'Prioritize WhatsApp/SMS confirmation and deposit collection for bookings scoring >= 60.',
          expectedImpact: 'Targets top-decile no-show risk directly',
        },
      ],
      engine: 'E05',
      llmCalls: 0,
    };
  }

  async revenueInsights(businessId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [currentPeriodBookings, previousPeriodBookings] = await Promise.all([
      this.db.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: thirtyDaysAgo } },
        select: {
          id: true, status: true, startTime: true,
          service: { select: { id: true, name: true, price: true, duration: true } },
          staff: { select: { id: true, name: true } },
        },
      }),
      this.db.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } },
        select: {
          id: true, status: true,
          service: { select: { price: true } },
        },
      }),
    ]);

    const completedCurrent = currentPeriodBookings.filter((b) => b.status === 'COMPLETED');
    const currentRevenue = Math.round(completedCurrent.reduce((sum, b) => sum + Number(b.service?.price ?? 0), 0) * 100) / 100;
    const completedPrev = previousPeriodBookings.filter((b) => b.status === 'COMPLETED');
    const prevRevenue = Math.round(completedPrev.reduce((sum, b) => sum + Number(b.service?.price ?? 0), 0) * 100) / 100;
    const revenueGrowth =
      prevRevenue > 0 ? Math.round(((currentRevenue - prevRevenue) / prevRevenue) * 1000) / 10 : 0;
    const averageBookingValue =
      completedCurrent.length > 0 ? Math.round((currentRevenue / completedCurrent.length) * 100) / 100 : 0;

    const serviceRevenue: Record<string, { name: string; revenue: number; bookings: number; hours: number }> = {};
    const staffRevenue: Record<string, { name: string; revenue: number; bookings: number }> = {};
    const hourlyRevenue: Record<number, number> = {};

    for (const b of completedCurrent) {
      const price = Number(b.service?.price ?? 0);
      if (b.service) {
        if (!serviceRevenue[b.service.id]) {
          serviceRevenue[b.service.id] = { name: b.service.name, revenue: 0, bookings: 0, hours: 0 };
        }
        serviceRevenue[b.service.id].revenue += price;
        serviceRevenue[b.service.id].bookings++;
        serviceRevenue[b.service.id].hours += Math.max(0.25, (b.service.duration || 60) / 60);
      }
      if (b.staff) {
        if (!staffRevenue[b.staff.id]) {
          staffRevenue[b.staff.id] = { name: b.staff.name, revenue: 0, bookings: 0 };
        }
        staffRevenue[b.staff.id].revenue += price;
        staffRevenue[b.staff.id].bookings++;
      }
      const hour = new Date(b.startTime).getHours();
      hourlyRevenue[hour] = (hourlyRevenue[hour] || 0) + price;
    }

    const formatHour = (h: number) => {
      const suffix = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}:00 ${suffix}`;
    };

    const topServices = Object.values(serviceRevenue)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((s) => ({
        name: s.name,
        revenue: Math.round(s.revenue * 100) / 100,
        bookings: s.bookings,
        revenuePerHour: Math.round((s.revenue / Math.max(0.25, s.hours)) * 100) / 100,
      }));

    const topStaff = Object.values(staffRevenue)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((s) => ({
        name: s.name,
        revenue: Math.round(s.revenue * 100) / 100,
        bookings: s.bookings,
      }));

    const peakHours = Object.entries(hourlyRevenue)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([h, r]) => ({ hour: formatHour(Number(h)), revenue: Math.round(r * 100) / 100 }));

    const direction = revenueGrowth > 2 ? 'up' : revenueGrowth < -2 ? 'down' : 'stable';
    const revenueHealthScore = Math.min(
      100,
      Math.max(20, Math.round(60 + Math.max(-30, Math.min(30, revenueGrowth)) + (completedCurrent.length > 0 ? 10 : 0))),
    );
    const revenueHealthLabel =
      revenueHealthScore >= 80 ? 'excellent' : revenueHealthScore >= 60 ? 'good' : revenueHealthScore >= 40 ? 'fair' : 'needs_attention';

    return {
      summary: `Deterministic booking revenue report (Engine E05, 0 LLM calls): ${currentRevenue.toFixed(2)} across ${completedCurrent.length} completed bookings (${revenueGrowth >= 0 ? '+' : ''}${revenueGrowth}% vs prior 30 days).`,
      totalRevenue: currentRevenue,
      revenueGrowth,
      averageBookingValue,
      topServices,
      topStaff,
      peakHours,
      trends: [
        {
          trend: `30-day completed booking revenue is ${direction} (${revenueGrowth >= 0 ? '+' : ''}${revenueGrowth}%)`,
          direction,
          impact: Math.abs(revenueGrowth) >= 10 ? 'high' : 'medium',
        },
      ],
      recommendations: topServices[0]
        ? [
            {
              title: `Expand high-yield service "${topServices[0].name}"`,
              description: `Generates ${topServices[0].revenuePerHour}/hr across ${topServices[0].bookings} completed bookings.`,
              expectedImpact: `Prioritize ${topServices[0].name} during peak hours`,
              priority: 'high',
            },
          ]
        : [],
      revenueHealthScore,
      revenueHealthLabel,
      engine: 'E05',
      llmCalls: 0,
    };
  }
}
