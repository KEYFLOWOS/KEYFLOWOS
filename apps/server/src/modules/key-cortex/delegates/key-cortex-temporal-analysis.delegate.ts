import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { subDays, subWeeks, subMonths, subQuarters, subYears, startOfDay, startOfWeek, startOfMonth, startOfQuarter, startOfYear, format, differenceInDays } from 'date-fns';
import { type TemporalTimeframe, type Cycle, type Forecast, type Anomaly } from '../key-cortex-temporal-reasoning.service';

export interface KeyCortexTemporalAnalysisHost {
  getDailyMetricValues(businessId: string, metric: string, lookbackDays: number): Promise<Array<{ date: Date; value: number }>>;
  computeStdDev(values: number[]): number;
  aggregateMetricInRange(businessId: string, metric: string, start: Date, end: Date): Promise<number>;
  classifyDelta(delta: number): 'better' | 'worse' | 'same';
  buildTimeframes(businessId: string, metric: string, period: 'week' | 'month' | 'quarter' | 'year'): Promise<TemporalTimeframe[]>;
  readonly prisma: PrismaService;
  groupByDay<T extends Record<string, unknown>>(records: T[], dateField: string, valueField: string): Array<{ date: Date; value: number }>;
  groupCountByDay<T extends Record<string, unknown>>(records: T[], dateField: string): Array<{ date: Date; value: number }>;
  readonly logger: Logger;
  fillDateGaps(data: Array<{ date: Date; value: number }>, lookbackDays: number): Array<{ date: Date; value: number }>;
  getDailyMetricValuesInRange(businessId: string, metric: string, start: Date, end: Date): Promise<Array<{ date: Date; value: number }>>;
  computeMean(values: number[]): number;
  readonly SIGNIFICANCE_Z_THRESHOLD: any;
}

export class KeyCortexTemporalAnalysisDelegate {
  constructor(private readonly host: KeyCortexTemporalAnalysisHost) {}

  /* ─────────────────────────── Cycle Detection Implementations ─────────────────────────── */

  /**
   * Detect weekly (day-of-week) cycles in metric data.
   */
  async detectWeeklyCycle(
    businessId: string,
    metric: string,
  ): Promise<Cycle | null> {
    const dailyData = await this.host.getDailyMetricValues(businessId, metric, 84); // 12 weeks
    if (dailyData.length < 28) return null; // Need at least 4 weeks

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayTotals: number[] = new Array(7).fill(0);
    const dayCounts: number[] = new Array(7).fill(0);

    for (const point of dailyData) {
      const day = point.date.getDay();
      dayTotals[day] += point.value;
      dayCounts[day]++;
    }

    const dayAverages = dayTotals.map((total, i) =>
      dayCounts[i] > 0 ? total / dayCounts[i] : 0,
    );

    const overallAvg =
      dayAverages.reduce((s, v) => s + v, 0) / dayAverages.filter((v) => v > 0).length || 1;

    // Find peak and trough
    let peakIdx = 0;
    let troughIdx = 0;
    for (let i = 1; i < 7; i++) {
      if (dayAverages[i] > dayAverages[peakIdx]) peakIdx = i;
      if (dayAverages[i] < dayAverages[troughIdx]) troughIdx = i;
    }

    // Calculate cycle strength (coefficient of variation)
    const stdDev = this.host.computeStdDev(dayAverages);
    const strength = Math.min(1, stdDev / Math.max(overallAvg * 0.5, 1));

    if (strength < 0.1) return null; // Too weak to be meaningful

    const dataPoints = dayNames.map((name, i) => ({
      label: name,
      value: Math.round(dayAverages[i] * 100) / 100,
    }));

    return {
      name: 'weekly cycle',
      type: 'weekly',
      period: '7 days',
      peakDay: dayNames[peakIdx],
      troughDay: dayNames[troughIdx],
      strength: Math.round(strength * 100) / 100,
      peakValue: Math.round(dayAverages[peakIdx] * 100) / 100,
      troughValue: Math.round(dayAverages[troughIdx] * 100) / 100,
      dataPoints,
    };
  }

  /**
   * Detect monthly cycles in metric data.
   */
  async detectMonthlyCycle(
    businessId: string,
    metric: string,
  ): Promise<Cycle | null> {
    const dailyData = await this.host.getDailyMetricValues(businessId, metric, 180); // ~6 months
    if (dailyData.length < 60) return null;

    // Group by week of month (weeks 1-4)
    const weekTotals: number[] = [0, 0, 0, 0];
    const weekCounts: number[] = [0, 0, 0, 0];

    for (const point of dailyData) {
      const dayOfMonth = point.date.getDate();
      const weekOfMonth = Math.min(3, Math.floor((dayOfMonth - 1) / 7));
      weekTotals[weekOfMonth] += point.value;
      weekCounts[weekOfMonth]++;
    }

    const weekAverages = weekTotals.map((total, i) =>
      weekCounts[i] > 0 ? total / weekCounts[i] : 0,
    );

    const overallAvg =
      weekAverages.reduce((s, v) => s + v, 0) / weekAverages.filter((v) => v > 0).length || 1;

    let peakIdx = 0;
    let troughIdx = 0;
    for (let i = 1; i < 4; i++) {
      if (weekAverages[i] > weekAverages[peakIdx]) peakIdx = i;
      if (weekAverages[i] < weekAverages[troughIdx]) troughIdx = i;
    }

    const stdDev = this.host.computeStdDev(weekAverages);
    const strength = Math.min(1, stdDev / Math.max(overallAvg * 0.5, 1));

    if (strength < 0.1) return null;

    const weekLabels = ['Week 1', 'Week 2', 'Week 3', 'Week 4+'];

    return {
      name: 'monthly cycle',
      type: 'monthly',
      period: '4 weeks',
      peakDay: weekLabels[peakIdx],
      troughDay: weekLabels[troughIdx],
      strength: Math.round(strength * 100) / 100,
      peakValue: Math.round(weekAverages[peakIdx] * 100) / 100,
      troughValue: Math.round(weekAverages[troughIdx] * 100) / 100,
      dataPoints: weekLabels.map((name, i) => ({
        label: name,
        value: Math.round(weekAverages[i] * 100) / 100,
      })),
    };
  }

  /**
   * Detect yearly (seasonal) cycles in metric data.
   */
  async detectYearlyCycle(
    businessId: string,
    metric: string,
  ): Promise<Cycle | null> {
    // Need at least 9 months of data to detect yearly patterns
    const dailyData = await this.host.getDailyMetricValues(businessId, metric, 275);
    if (dailyData.length < 180) return null;

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    const monthTotals: number[] = new Array(12).fill(0);
    const monthCounts: number[] = new Array(12).fill(0);

    for (const point of dailyData) {
      const month = point.date.getMonth();
      monthTotals[month] += point.value;
      monthCounts[month]++;
    }

    const monthAverages = monthTotals.map((total, i) =>
      monthCounts[i] > 0 ? total / monthCounts[i] : 0,
    );

    const overallAvg =
      monthAverages.reduce((s, v) => s + v, 0) / monthAverages.filter((v) => v > 0).length || 1;

    let peakIdx = 0;
    let troughIdx = 0;
    for (let i = 1; i < 12; i++) {
      if (monthAverages[i] > monthAverages[peakIdx]) peakIdx = i;
      if (monthAverages[i] < monthAverages[troughIdx]) troughIdx = i;
    }

    const stdDev = this.host.computeStdDev(monthAverages);
    const strength = Math.min(1, stdDev / Math.max(overallAvg * 0.4, 1));

    if (strength < 0.1) return null;

    return {
      name: 'yearly (seasonal) cycle',
      type: 'yearly',
      period: '12 months',
      peakDay: monthNames[peakIdx],
      troughDay: monthNames[troughIdx],
      strength: Math.round(strength * 100) / 100,
      peakValue: Math.round(monthAverages[peakIdx] * 100) / 100,
      troughValue: Math.round(monthAverages[troughIdx] * 100) / 100,
      dataPoints: monthNames.map((name, i) => ({
        label: name,
        value: Math.round(monthAverages[i] * 100) / 100,
      })),
    };
  }

  /* ─────────────────────────── Timeframe Building ─────────────────────────── */

  /**
   * Build timeframe comparisons: current period, previous period, year-ago period.
   */
  async buildTimeframes(
    businessId: string,
    metric: string,
    period: 'week' | 'month' | 'quarter' | 'year',
  ): Promise<TemporalTimeframe[]> {
    const now = new Date();
    const timeframes: TemporalTimeframe[] = [];

    // Define period boundaries
    let currentStart: Date;
    let currentEnd: Date;
    let prevStart: Date;
    let prevEnd: Date;
    let yoyStart: Date;
    let yoyEnd: Date;

    switch (period) {
      case 'week':
        currentStart = startOfWeek(now, { weekStartsOn: 1 });
        currentEnd = now;
        prevStart = startOfWeek(subWeeks(now, 1), { weekStartsOn: 1 });
        prevEnd = subWeeks(now, 1);
        yoyStart = startOfWeek(subYears(now, 1), { weekStartsOn: 1 });
        yoyEnd = subYears(now, 1);
        break;
      case 'month':
        currentStart = startOfMonth(now);
        currentEnd = now;
        prevStart = startOfMonth(subMonths(now, 1));
        prevEnd = subMonths(now, 1);
        yoyStart = startOfMonth(subYears(now, 1));
        yoyEnd = subYears(now, 1);
        break;
      case 'quarter':
        currentStart = startOfQuarter(now);
        currentEnd = now;
        prevStart = startOfQuarter(subQuarters(now, 1));
        prevEnd = subQuarters(now, 1);
        yoyStart = startOfQuarter(subYears(now, 1));
        yoyEnd = subYears(now, 1);
        break;
      case 'year':
        currentStart = startOfYear(now);
        currentEnd = now;
        prevStart = startOfYear(subYears(now, 1));
        prevEnd = subYears(now, 1);
        yoyStart = startOfYear(subYears(now, 2));
        yoyEnd = subYears(now, 2);
        break;
    }

    // Current period
    const currentValue = await this.host.aggregateMetricInRange(
      businessId,
      metric,
      currentStart!,
      currentEnd,
    );
    timeframes.push({
      period: `this ${period}`,
      metrics: { total: Math.round(currentValue * 100) / 100 },
      comparison: 'same',
      delta: 0,
    });

    // Previous period
    const prevValue = await this.host.aggregateMetricInRange(
      businessId,
      metric,
      prevStart!,
      prevEnd,
    );
    const prevDelta =
      prevValue !== 0 ? ((currentValue - prevValue) / prevValue) * 100 : 0;
    timeframes.push({
      period: `last ${period}`,
      metrics: { total: Math.round(prevValue * 100) / 100 },
      comparison: this.host.classifyDelta(prevDelta),
      delta: Math.round(prevDelta * 100) / 100,
    });

    // Year-over-year
    const yoyValue = await this.host.aggregateMetricInRange(
      businessId,
      metric,
      yoyStart!,
      yoyEnd,
    );
    const yoyDelta =
      yoyValue !== 0 ? ((currentValue - yoyValue) / yoyValue) * 100 : 0;
    timeframes.push({
      period: `same ${period} last year`,
      metrics: { total: Math.round(yoyValue * 100) / 100 },
      comparison: this.host.classifyDelta(yoyDelta),
      delta: Math.round(yoyDelta * 100) / 100,
    });

    return timeframes;
  }

  /**
   * Build natural language temporal context for a single metric.
   */
  async buildMetricTemporalContext(
    businessId: string,
    metric: string,
    label: string,
  ): Promise<string | null> {
    const timeframes = await this.host.buildTimeframes(businessId, metric, 'month');
    if (timeframes.length < 2) return null;

    const current = timeframes[0].metrics.total;
    const prev = timeframes[1].metrics.total;
    const yoy = timeframes[2]?.metrics.total;
    const yoyDelta = timeframes[2]?.delta ?? 0;

    const lines: string[] = [];
    lines.push(`**${label}:**`);
    lines.push(
      `- This month: $${Math.round(current).toLocaleString()}`,
    );
    if (prev > 0) {
      const momDelta = ((current - prev) / prev) * 100;
      const emoji = momDelta > 0 ? '📈' : momDelta < 0 ? '📉' : '➡️';
      lines.push(
        `- vs last month: $${Math.round(prev).toLocaleString()} (${emoji} ${momDelta > 0 ? '+' : ''}${Math.round(momDelta * 10) / 10}%)`,
      );
    }
    if (yoy && yoy > 0) {
      const emoji = yoyDelta > 0 ? '📈' : yoyDelta < 0 ? '📉' : '➡️';
      lines.push(
        `- vs same month last year: $${Math.round(yoy).toLocaleString()} (${emoji} ${yoyDelta > 0 ? '+' : ''}${Math.round(yoyDelta * 10) / 10}%)`,
      );
    }

    return lines.join('\n');
  }

  /**
   * Build a natural language summary of the full temporal analysis.
   */
  buildAnalysisSummary(
    metric: string,
    timeframes: TemporalTimeframe[],
    cycles: Cycle[],
    forecast: Forecast[],
    anomalies: Anomaly[],
  ): string {
    const parts: string[] = [];

    // Timeframe summary
    if (timeframes.length > 0) {
      const current = timeframes[0];
      const prev = timeframes[1];
      if (prev) {
        const direction = current.delta > 0 ? 'up' : current.delta < 0 ? 'down' : 'flat';
        parts.push(
          `${metric} is ${direction} ${Math.abs(Math.round(current.delta * 10) / 10)}% compared to ${prev.period}.`,
        );
      }
    }

    // Cycle summary
    for (const cycle of cycles) {
      if (cycle.strength > 0.4) {
        parts.push(
          `Strong ${cycle.name}: peaks on ${cycle.peakDay}, troughs on ${cycle.troughDay}.`,
        );
      }
    }

    // Forecast summary
    if (forecast.length > 0) {
      const avgPredicted =
        forecast.reduce((s, f) => s + f.predictedValue, 0) / forecast.length;
      parts.push(
        `Forecasted average ${metric}: ${Math.round(avgPredicted).toLocaleString()} (confidence: ${Math.round((forecast[0]?.confidence || 0) * 100)}%).`,
      );
    }

    // Anomaly summary
    if (anomalies.length > 0) {
      const highSeverity = anomalies.filter((a) => a.severity === 'high').length;
      if (highSeverity > 0) {
        parts.push(`${highSeverity} high-severity anomaly(ies) detected in recent ${metric} data.`);
      } else {
        parts.push(`${anomalies.length} minor anomaly(ies) detected — likely normal variation.`);
      }
    }

    return parts.join(' ') || `Temporal analysis for ${metric} completed.`;
  }

  /* ─────────────────────────── Data Access Layer ─────────────────────────── */

  /**
   * Get daily metric values from the database.
   *
   * This is the central data access method that maps metric names to the
   * appropriate Prisma queries. It returns a time series of (date, value) pairs.
   */
  async getDailyMetricValues(
    businessId: string,
    metric: string,
    lookbackDays: number,
  ): Promise<Array<{ date: Date; value: number }>> {
    const startDate = subDays(new Date(), lookbackDays);
    const data: Array<{ date: Date; value: number }> = [];

    try {
      switch (metric) {
        case 'revenue': {
          const invoices = await this.host.prisma.client.invoice.findMany({
            where: {
              businessId,
              createdAt: { gte: startDate },
              status: { not: 'DRAFT' },
            },
            select: { createdAt: true, total: true },
          });
          const grouped = this.host.groupByDay(invoices, 'createdAt', 'total');
          data.push(...grouped);
          break;
        }

        case 'leads': {
          const contacts = await this.host.prisma.client.contact.findMany({
            where: {
              businessId,
              status: 'lead',
              createdAt: { gte: startDate },
            },
            select: { createdAt: true },
          });
          const grouped = this.host.groupCountByDay(contacts, 'createdAt');
          data.push(...grouped);
          break;
        }

        case 'conversions': {
          const converted = await this.host.prisma.client.contact.findMany({
            where: {
              businessId,
              status: 'customer',
              createdAt: { gte: startDate },
            },
            select: { createdAt: true },
          });
          const grouped = this.host.groupCountByDay(converted, 'createdAt');
          data.push(...grouped);
          break;
        }

        case 'bookings': {
          const bookings = await this.host.prisma.client.booking.findMany({
            where: {
              businessId,
              startTime: { gte: startDate },
              status: { notIn: ['CANCELLED', 'NO_SHOW'] },
            },
            select: { startTime: true },
          });
          const grouped = this.host.groupCountByDay(
            bookings.map((b) => ({ createdAt: b.startTime })),
            'createdAt',
          );
          data.push(...grouped);
          break;
        }

        case 'invoices': {
          const invoices = await this.host.prisma.client.invoice.findMany({
            where: {
              businessId,
              createdAt: { gte: startDate },
            },
            select: { createdAt: true },
          });
          const grouped = this.host.groupCountByDay(invoices, 'createdAt');
          data.push(...grouped);
          break;
        }

        case 'payments': {
          const payments = await this.host.prisma.client.payment.findMany({
            where: {
              businessId,
              status: 'completed',
              createdAt: { gte: startDate },
            },
            select: { createdAt: true, amount: true },
          });
          const grouped = this.host.groupByDay(payments, 'createdAt', 'amount');
          data.push(...grouped);
          break;
        }

        case 'messages': {
          const messages = await this.host.prisma.client.message.findMany({
            where: {
              businessId,
              createdAt: { gte: startDate },
            },
            select: { createdAt: true },
          });
          const grouped = this.host.groupCountByDay(messages, 'createdAt');
          data.push(...grouped);
          break;
        }

        case 'tasks_completed': {
          const tasks = await this.host.prisma.client.autopilotTask.findMany({
            where: {
              businessId,
              status: 'COMPLETED',
          updatedAt: { gte: startDate },
            },
            select: { updatedAt: true },
          });
          const grouped = this.host.groupCountByDay(
            tasks.map((t) => ({ createdAt: t.updatedAt })),
            'createdAt',
          );
          data.push(...grouped);
          break;
        }

        case 'expenses': {
          // Fallback: return zero-filled series
          for (let i = 0; i < lookbackDays; i++) {
            data.push({ date: subDays(new Date(), i), value: 0 });
          }
          break;
        }

        default: {
          // Generic fallback: try to find any timestamped records
          this.host.logger.warn(
            `[getDailyMetricValues] Unknown metric "${metric}", returning empty series`,
          );
          return [];
        }
      }
    } catch (error) {
      this.host.logger.error(
        `[getDailyMetricValues] Error fetching ${metric}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    // Sort by date ascending and fill gaps with zeros
    return this.host.fillDateGaps(data, lookbackDays);
  }

  /**
   * Get daily metric values within a specific date range.
   */
  async getDailyMetricValuesInRange(
    businessId: string,
    metric: string,
    start: Date,
    end: Date,
  ): Promise<Array<{ date: Date; value: number }>> {
    const allData = await this.host.getDailyMetricValues(
      businessId,
      metric,
      differenceInDays(new Date(), start) + 1,
    );
    return allData.filter((d) => d.date >= start && d.date <= end);
  }

  /**
   * Aggregate a metric over a date range.
   */
  async aggregateMetricInRange(
    businessId: string,
    metric: string,
    start: Date,
    end: Date,
  ): Promise<number> {
    const dailyData = await this.host.getDailyMetricValuesInRange(
      businessId,
      metric,
      start,
      end,
    );
    return dailyData.reduce((sum, d) => sum + d.value, 0);
  }

  /* ─────────────────────────── Data Transformation ─────────────────────────── */

  /**
   * Group records by day, summing a numeric field.
   */
  groupByDay<T extends Record<string, unknown>>(
    records: T[],
    dateField: string,
    valueField: string,
  ): Array<{ date: Date; value: number }> {
    const grouped = new Map<string, number>();

    for (const record of records) {
      const dateVal = record[dateField];
      if (!dateVal) continue;

      const date = new Date(dateVal as string | number | Date);
      const key = format(startOfDay(date), 'yyyy-MM-dd');
      const value = Number(record[valueField]) || 0;

      grouped.set(key, (grouped.get(key) || 0) + value);
    }

    return Array.from(grouped.entries())
      .map(([key, value]) => ({
        date: new Date(key + 'T00:00:00Z'),
        value: Math.round(value * 100) / 100,
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  /**
   * Group records by day, counting occurrences.
   */
  groupCountByDay<T extends Record<string, unknown>>(
    records: T[],
    dateField: string,
  ): Array<{ date: Date; value: number }> {
    const grouped = new Map<string, number>();

    for (const record of records) {
      const dateVal = record[dateField];
      if (!dateVal) continue;

      const date = new Date(dateVal as string | number | Date);
      const key = format(startOfDay(date), 'yyyy-MM-dd');

      grouped.set(key, (grouped.get(key) || 0) + 1);
    }

    return Array.from(grouped.entries())
      .map(([key, value]) => ({
        date: new Date(key + 'T00:00:00Z'),
        value,
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  /**
   * Fill gaps in a daily time series with zero values.
   */
  fillDateGaps(
    data: Array<{ date: Date; value: number }>,
    lookbackDays: number,
  ): Array<{ date: Date; value: number }> {
    const filled: Array<{ date: Date; value: number }> = [];
    const valueMap = new Map<string, number>();

    for (const point of data) {
      const key = format(startOfDay(point.date), 'yyyy-MM-dd');
      valueMap.set(key, (valueMap.get(key) || 0) + point.value);
    }

    const today = startOfDay(new Date());
    for (let i = lookbackDays - 1; i >= 0; i--) {
      const date = subDays(today, i);
      const key = format(date, 'yyyy-MM-dd');
      filled.push({
        date: new Date(key + 'T00:00:00Z'),
        value: valueMap.get(key) || 0,
      });
    }

    return filled;
  }

  /**
   * Aggregate daily data by week or month.
   */
  aggregateByUnit(
    dailyData: Array<{ date: Date; value: number }>,
    unit: 'days' | 'weeks' | 'months',
  ): Array<{ date: Date; value: number }> {
    if (unit === 'days') return dailyData;

    const grouped = new Map<string, number>();

    for (const point of dailyData) {
      let key: string;
      if (unit === 'weeks') {
        key = format(startOfWeek(point.date, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      } else {
        key = format(startOfMonth(point.date), 'yyyy-MM-dd');
      }
      grouped.set(key, (grouped.get(key) || 0) + point.value);
    }

    return Array.from(grouped.entries())
      .map(([key, value]) => ({
        date: new Date(key + 'T00:00:00Z'),
        value: Math.round(value * 100) / 100,
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  /* ─────────────────────────── Statistical Utilities ─────────────────────────── */

  /**
   * Compute simple mean.
   */
  computeMean(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((s, v) => s + v, 0) / values.length;
  }

  /**
   * Compute standard deviation.
   */
  computeStdDev(values: number[]): number {
    if (values.length < 2) return 0;
    const mean = this.host.computeMean(values);
    const variance =
      values.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / values.length;
    return Math.sqrt(variance);
  }

  /**
   * Compute Holt's Linear Trend (simple exponential smoothing with trend).
   */
  computeHoltLinearTrend(
    data: Array<{ date: Date; value: number }>,
  ): { level: number; trend: number } {
    if (data.length === 0) return { level: 0, trend: 0 };
    if (data.length === 1) return { level: data[0].value, trend: 0 };

    const alpha = 0.3;
    const beta = 0.1;

    let level = data[0].value;
    let trend = data[1].value - data[0].value;

    for (let i = 1; i < data.length; i++) {
      const value = data[i].value;
      const prevLevel = level;
      level = alpha * value + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }

    return { level: Math.round(level * 100) / 100, trend: Math.round(trend * 100) / 100 };
  }

  /**
   * Classify a delta percentage as better/worse/same.
   */
  classifyDelta(delta: number): 'better' | 'worse' | 'same' {
    if (delta > 2) return 'better';
    if (delta < -2) return 'worse';
    return 'same';
  }

  /**
   * Test if the difference between two periods is statistically significant
   * using a simple z-test approximation.
   */
  isSignificantDifference(
    daily1: Array<{ date: Date; value: number }>,
    daily2: Array<{ date: Date; value: number }>,
  ): boolean {
    if (daily1.length < 3 || daily2.length < 3) return false;

    const values1 = daily1.map((d) => d.value);
    const values2 = daily2.map((d) => d.value);

    const mean1 = this.host.computeMean(values1);
    const mean2 = this.host.computeMean(values2);
    const std1 = this.host.computeStdDev(values1);
    const std2 = this.host.computeStdDev(values2);

    if (std1 === 0 && std2 === 0) return mean1 !== mean2;

    const se = Math.sqrt(
      (std1 * std1) / values1.length + (std2 * std2) / values2.length,
    );
    if (se === 0) return false;

    const zScore = Math.abs((mean1 - mean2) / se);
    return zScore > this.host.SIGNIFICANCE_Z_THRESHOLD;
  }
}
