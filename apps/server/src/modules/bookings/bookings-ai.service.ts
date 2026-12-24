import { Logger as __KfNfLogger, Optional } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Injectable, Inject, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';

@Injectable()
export class BookingsAiService {
  private readonly logger = new Logger(BookingsAiService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort | undefined,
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

    const result = await this.aiUsage!.callAi({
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
    } catch (__nfErr) { __kfNfLogger.warn(`[bookings-ai.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return { type: 'bookings', filters: {}, interpretation: result.content, confidence: 0, results: [] };
    }
  }

  private async executeNlSearch(
    businessId: string,
    parsed: {
      type?: string;
      filters?: {
        search?: string;
        status?: string;
        today?: boolean;
        thisWeek?: boolean;
        upcoming?: boolean;
        dateFrom?: string;
        dateTo?: string;
        serviceName?: string;
        staffName?: string;
        sortBy?: string;
      };
    },
  ) {
    const { type, filters } = parsed;
    if (!filters) return [];

    if (type === 'services') {
      const where: Prisma.ServiceWhereInput = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      return this.db.service.findMany({ where, orderBy: { name: 'asc' }, take: 50 });
    }

    if (type === 'staff') {
      const where: Prisma.StaffMemberWhereInput = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      return this.db.staffMember.findMany({ where, orderBy: { name: 'asc' }, take: 50 });
    }

    const where: Prisma.BookingWhereInput = { businessId, deletedAt: null };
    if (filters.status) where.status = filters.status as Prisma.BookingWhereInput['status'];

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
      const range: Prisma.DateTimeFilter = {};
      if (filters.dateFrom) range.gte = new Date(filters.dateFrom);
      if (filters.dateTo) range.lte = new Date(filters.dateTo);
      where.startTime = range;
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

    const orderBy: Prisma.BookingOrderByWithRelationInput = {};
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

  private resolveLocalTimeParts(date: Date, timeZone: string): { hour: number; day: number } {
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
        hour: 'numeric',
        hourCycle: 'h23',
      }).formatToParts(date);
      const weekdayToken = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
      const hourToken = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
      return {
        hour: Number.isFinite(hourToken) ? ((hourToken % 24) + 24) % 24 : date.getUTCHours(),
        day: weekdayMap[weekdayToken] ?? date.getUTCDay(),
      };
    } catch (__nfErr) { __kfNfLogger.warn(`[bookings-ai.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return { hour: date.getUTCHours(), day: date.getUTCDay() };
    }
  }

  private async getBusinessTimezone(businessId: string): Promise<string> {
    if (typeof this.db.business?.findUnique !== 'function') {
      return 'America/Port_of_Spain';
    }
    const biz = await this.db.business.findUnique({
      where: { id: businessId },
      select: { timezone: true },
    });
    return biz?.timezone || 'America/Port_of_Spain';
  }

  private parseHhMmMinutes(value: string): number | null {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  async scheduleOptimizer(businessId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [timeZone, recentBookings, availabilities] = await Promise.all([
      this.getBusinessTimezone(businessId),
      this.db.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: thirtyDaysAgo } },
        select: {
          startTime: true,
          endTime: true,
          status: true,
          staffId: true,
          serviceId: true,
          service: { select: { duration: true } },
        },
        orderBy: { startTime: 'asc' },
      }),
      typeof this.db.availability?.findMany === 'function'
        ? this.db.availability.findMany({
            where: { staff: { businessId, deletedAt: null } },
            select: { dayOfWeek: true, startTime: true, endTime: true, staffId: true },
          })
        : Promise.resolve([] as Array<{ dayOfWeek: number; startTime: string; endTime: string; staffId: string }>),
    ]);

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const hourDistribution: Record<number, number> = {};
    const dayDistribution: Record<number, number> = {};
    let activeCount = 0;
    let cancelledCount = 0;
    let bookedActiveMinutes = 0;

    for (const b of recentBookings) {
      const dt = new Date(b.startTime);
      const { hour, day } = this.resolveLocalTimeParts(dt, timeZone);
      hourDistribution[hour] = (hourDistribution[hour] || 0) + 1;
      dayDistribution[day] = (dayDistribution[day] || 0) + 1;
      if (b.status === 'CANCELLED' || b.status === 'NO_SHOW') {
        cancelledCount++;
      } else {
        activeCount++;
        const rawEnd = b.endTime ? new Date(b.endTime).getTime() : NaN;
        const durationFromTimes = Number.isFinite(rawEnd) ? Math.max(0, (rawEnd - dt.getTime()) / 60000) : 0;
        const durationMin = durationFromTimes > 0 ? durationFromTimes : Math.max(15, Number(b.service?.duration ?? 60));
        bookedActiveMinutes += durationMin;
      }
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

    // Derive operating days and real weekly available minutes from staff availability records
    let weeklyCapacityMinutes = 0;
    const configuredDays = new Set<number>();
    for (const slot of availabilities) {
      const startMin = this.parseHhMmMinutes(slot.startTime);
      const endMin = this.parseHhMmMinutes(slot.endTime);
      if (startMin !== null && endMin !== null && endMin > startMin) {
        weeklyCapacityMinutes += endMin - startMin;
        configuredDays.add(slot.dayOfWeek);
      }
    }

    const operatingDays =
      configuredDays.size > 0
        ? [...configuredDays].sort((a, b) => a - b)
        : Object.keys(dayDistribution).length > 0
          ? Object.keys(dayDistribution).map(Number).sort((a, b) => a - b)
          : [1, 2, 3, 4, 5];

    const avgDayBookings =
      recentBookings.length > 0 ? recentBookings.length / Math.max(1, operatingDays.length) : 0;
    const gaps = recentBookings.length > 0
      ? operatingDays
          .filter((d) => (dayDistribution[d] ?? 0) < Math.max(1, avgDayBookings * 0.6))
          .slice(0, 3)
          .map((d) => ({
            description: `Low booking volume on ${dayNames[d]} (${dayDistribution[d] ?? 0} bookings in 30 days)`,
            suggestion: `Offer off-peak promos or automated waitlist fills for ${dayNames[d]} slots`,
          }))
      : [];

    // True capacity-based utilization when availability exists; honest 0 on zero bookings.
    const thirtyDayCapacityMinutes = weeklyCapacityMinutes > 0 ? (weeklyCapacityMinutes / 7) * 30 : 0;
    let utilizationScore: number;
    let utilizationBasis: 'staff_availability_minutes' | 'attendance_ratio_fallback' | 'insufficient_data';
    if (recentBookings.length === 0) {
      utilizationScore = 0;
      utilizationBasis = 'insufficient_data';
    } else if (thirtyDayCapacityMinutes > 0) {
      utilizationScore = Math.min(100, Math.max(0, Math.round((bookedActiveMinutes / thirtyDayCapacityMinutes) * 100)));
      utilizationBasis = 'staff_availability_minutes';
    } else {
      const completionRatio = activeCount / recentBookings.length;
      utilizationScore = Math.min(100, Math.max(0, Math.round(completionRatio * 100)));
      utilizationBasis = 'attendance_ratio_fallback';
    }

    const utilizationLabel =
      utilizationBasis === 'insufficient_data'
        ? 'insufficient_data'
        : utilizationScore >= 80
          ? 'excellent'
          : utilizationScore >= 60
            ? 'good'
            : utilizationScore >= 40
              ? 'fair'
              : 'low';

    const recommendations: Array<{ title: string; description: string; impact: string; category: string }> = [];
    if (peakHours[0]) {
      recommendations.push({
        title: `Protect peak capacity around ${peakHours[0].label}`,
        description: `${peakHours[0].bookings} bookings concentrated at ${peakHours[0].label} (${timeZone}). Prioritize high-margin services or extra staff coverage here.`,
        impact: 'high',
        category: 'staffing',
      });
    }
    if (gaps.length > 0) {
      recommendations.push({
        title: 'Fill off-peak operating-day gaps',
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
      summary:
        recentBookings.length === 0
          ? `Deterministic schedule analysis (Engine E04/E05, timezone ${timeZone}): no bookings recorded in the last 30 days.`
          : `Deterministic schedule analysis (Engine E04/E05, timezone ${timeZone}): ${recentBookings.length} bookings over the last 30 days (${utilizationScore}/100 utilization, basis: ${utilizationBasis}).`,
      timezone: timeZone,
      utilizationBasis,
      bookedActiveMinutes: Math.round(bookedActiveMinutes),
      availableCapacityMinutes: Math.round(thirtyDayCapacityMinutes),
      peakHours,
      peakDays,
      gaps,
      recommendations,
      utilizationScore,
      utilizationLabel,
      engine: 'E04/E05',
    };
  }

  async noShowPredictor(businessId: string) {
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [timeZone, historicalBookings, upcomingBookings] = await Promise.all([
      this.getBusinessTimezone(businessId),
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
    const noShowCount = historicalBookings.filter((b) => b.status === 'NO_SHOW').length;
    const cancelledOnlyCount = historicalBookings.filter((b) => b.status === 'CANCELLED').length;
    const missedCount = noShowCount + cancelledOnlyCount;
    const insufficientHistory = totalHistorical === 0;
    const observedRate = totalHistorical > 0 ? missedCount / totalHistorical : 0;
    const overallCancellationRate = Math.round(observedRate * 1000) / 10;

    // Empirical Bayes Beta-Binomial shrinkage prior:
    // Use observed tenant base rate when history exists; otherwise a weak uninformative Beta(1, 7) prior (explicitly flagged).
    const priorWeight = 4;
    const alpha0 = insufficientHistory ? 1 : Math.max(0.25, observedRate * priorWeight);
    const beta0 = insufficientHistory ? 7 : Math.max(0.25, (1 - observedRate) * priorWeight);

    const contactHistory: Record<string, { total: number; missed: number; noShows: number; cancelled: number; name: string }> = {};
    const weekdayStats: Record<number, { total: number; missed: number }> = {};
    for (const b of historicalBookings) {
      const { day } = this.resolveLocalTimeParts(new Date(b.startTime), timeZone);
      if (!weekdayStats[day]) weekdayStats[day] = { total: 0, missed: 0 };
      weekdayStats[day].total++;
      const isNoShow = b.status === 'NO_SHOW';
      const isCancelled = b.status === 'CANCELLED';
      const isMissed = isNoShow || isCancelled;
      if (isMissed) weekdayStats[day].missed++;
      if (b.contact) {
        const cid = b.contact.id;
        if (!contactHistory[cid]) {
          contactHistory[cid] = {
            total: 0,
            missed: 0,
            noShows: 0,
            cancelled: 0,
            name: `${b.contact.firstName ?? ''} ${b.contact.lastName ?? ''}`.trim() || b.contact.email || 'Unknown',
          };
        }
        contactHistory[cid].total++;
        if (isMissed) contactHistory[cid].missed++;
        if (isNoShow) contactHistory[cid].noShows++;
        if (isCancelled) contactHistory[cid].cancelled++;
      }
    }

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const priorMean = alpha0 / (alpha0 + beta0);
    const atRiskBookings = upcomingBookings
      .map((b) => {
        const clientName = b.contact
          ? `${b.contact.firstName ?? ''} ${b.contact.lastName ?? ''}`.trim() || b.contact.email || 'Unknown'
          : 'Walk-in';
        const hist = b.contact ? contactHistory[b.contact.id] : undefined;
        const posterior = (alpha0 + (hist?.missed ?? 0)) / (alpha0 + beta0 + (hist?.total ?? 0));
        const { day } = this.resolveLocalTimeParts(new Date(b.startTime), timeZone);
        const dayStat = weekdayStats[day];
        const dayRate = dayStat && dayStat.total >= 3 ? dayStat.missed / dayStat.total : priorMean;
        const pendingBoost = b.status === 'PENDING' ? 0.12 : 0;
        const rawProb = Math.min(0.95, Math.max(0.02, posterior * 0.7 + dayRate * 0.3 + pendingBoost));
        const riskScore = Math.round(rawProb * 100);
        const riskLevel = riskScore >= 60 ? 'high' : riskScore >= 35 ? 'medium' : 'low';
        const reasons: string[] = [];
        if (hist && hist.missed > 0) {
          reasons.push(
            `Client history: ${hist.noShows} no-shows and ${hist.cancelled} cancellations out of ${hist.total} prior bookings`,
          );
        }
        if (b.status === 'PENDING') {
          reasons.push('Booking is still PENDING confirmation');
        }
        if (dayStat && dayStat.total >= 3 && dayRate > Math.max(0.15, observedRate * 1.25)) {
          reasons.push(`${dayNames[day]} (${timeZone}) has elevated historical miss rate (${Math.round(dayRate * 100)}%)`);
        }
        if (insufficientHistory) {
          reasons.push('Insufficient 90-day tenant history; scored using uninformative Beta(1,7) prior');
        } else if (reasons.length === 0) {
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
      .filter(([, s]) => s.total >= 3 && s.missed / s.total > Math.max(0.15, observedRate))
      .sort(([, a], [, b]) => b.missed / b.total - a.missed / a.total)
      .slice(0, 3)
      .map(([d, s]) => ({
        pattern: `${dayNames[Number(d)]} bookings (${timeZone}) show ${Math.round((s.missed / s.total) * 100)}% cancellation/no-show rate (${s.missed}/${s.total})`,
        impact: s.missed / s.total >= 0.3 ? 'high' : 'medium',
      }));

    return {
      summary: insufficientHistory
        ? `Empirical Bayes no-show risk assessment (Engine E05, timezone ${timeZone}): insufficient 90-day history (0 historical bookings); ${atRiskBookings.length} upcoming bookings scored with weak prior.`
        : `Empirical Bayes no-show risk assessment (Engine E05, timezone ${timeZone}): ${overallCancellationRate}% 90-day miss rate (${noShowCount} no-shows, ${cancelledOnlyCount} cancellations across ${totalHistorical} bookings); ${atRiskBookings.filter((r) => r.riskLevel === 'high').length} high-risk upcoming appointments.`,
      timezone: timeZone,
      insufficientHistory,
      historicalSampleSize: totalHistorical,
      noShowCount,
      cancelledCount: cancelledOnlyCount,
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
    };
  }

  async revenueInsights(businessId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [timeZone, currentPeriodBookings, previousPeriodBookings] = await Promise.all([
      this.getBusinessTimezone(businessId),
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
    const growthBasis =
      prevRevenue > 0 ? 'period_over_period' : currentRevenue > 0 ? 'no_prior_period_revenue' : 'no_revenue';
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
      const { hour } = this.resolveLocalTimeParts(new Date(b.startTime), timeZone);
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
    const revenueHealthScore =
      completedCurrent.length === 0
        ? 0
        : Math.min(100, Math.max(20, Math.round(60 + Math.max(-30, Math.min(30, revenueGrowth)) + 10)));
    const revenueHealthLabel =
      completedCurrent.length === 0
        ? 'insufficient_data'
        : revenueHealthScore >= 80
          ? 'excellent'
          : revenueHealthScore >= 60
            ? 'good'
            : revenueHealthScore >= 40
              ? 'fair'
              : 'needs_attention';

    return {
      summary:
        completedCurrent.length === 0
          ? `Deterministic booking revenue report (Engine E05, timezone ${timeZone}): no completed bookings recorded in the last 30 days.`
          : `Deterministic booking revenue report (Engine E05, timezone ${timeZone}): ${currentRevenue.toFixed(2)} across ${completedCurrent.length} completed bookings (${growthBasis === 'period_over_period' ? `${revenueGrowth >= 0 ? '+' : ''}${revenueGrowth}% vs prior 30 days` : growthBasis}).`,
      timezone: timeZone,
      growthBasis,
      pricingBasis: 'service_catalog_price',
      totalRevenue: currentRevenue,
      revenueGrowth,
      averageBookingValue,
      topServices,
      topStaff,
      peakHours,
      trends:
        completedCurrent.length > 0
          ? [
              {
                trend: `30-day completed booking revenue is ${direction} (${revenueGrowth >= 0 ? '+' : ''}${revenueGrowth}%)`,
                direction,
                impact: Math.abs(revenueGrowth) >= 10 ? 'high' : 'medium',
              },
            ]
          : [],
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
    };
  }
}
