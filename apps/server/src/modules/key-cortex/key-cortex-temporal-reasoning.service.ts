import { Injectable, Logger, Inject } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyCortexContextV2Service } from './key-cortex-context-v2.service';
import { format } from 'date-fns';
import { KeyCortexTemporalAnalysisDelegate, type KeyCortexTemporalAnalysisHost } from './delegates/key-cortex-temporal-analysis.delegate';

/* ─────────────────────────── Type Definitions ─────────────────────────── */

export interface TemporalTimeframe {
  period: string; // "this week", "last month", "Q2 2024"
  metrics: Record<string, number>;
  comparison: 'better' | 'worse' | 'same';
  delta: number; // percentage change
}

export interface Cycle {
  name: string; // "weekly revenue cycle"
  type: 'weekly' | 'monthly' | 'yearly';
  period: string; // "7 days"
  peakDay: string; // "Thursday"
  troughDay: string; // "Sunday"
  strength: number; // 0-1 how strong is this cycle
  peakValue: number;
  troughValue: number;
  dataPoints: Array<{ label: string; value: number }>;
}

export interface Forecast {
  period: string; // "2024-01-15"
  predictedValue: number;
  confidenceInterval: [number, number]; // [low, high]
  confidence: number; // 0-1
}

export interface Anomaly {
  date: Date;
  metric: string;
  expected: number;
  actual: number;
  severity: 'low' | 'medium' | 'high';
  explanation?: string;
}

export interface TemporalAnalysis {
  metric: string;
  businessId: string;
  generatedAt: Date;
  timeframes: TemporalTimeframe[];
  cycles: Cycle[];
  forecast: Forecast[];
  anomalies: Anomaly[];
  summary: string;
}

export interface PeriodComparison {
  period1: number;
  period2: number;
  delta: number;
  deltaPercent: number;
  significant: boolean;
}

/** Supported metrics that can be temporally analyzed */
export type TemporalMetric =
  | 'revenue'
  | 'leads'
  | 'conversions'
  | 'bookings'
  | 'invoices'
  | 'payments'
  | 'messages'
  | 'tasks_completed'
  | 'expenses';

/* ─────────────────────────── Service ─────────────────────────── */

@Injectable()
export class KeyCortexTemporalReasoningService {
  private readonly logger = new Logger(KeyCortexTemporalReasoningService.name);

  /** Minimum data points required for meaningful temporal analysis */
  private readonly MIN_DATA_POINTS = 7;

  /** Z-score threshold for anomaly detection */
  private readonly ANOMALY_Z_THRESHOLD = 2.0;

  /** Z-score threshold for statistical significance in period comparison */
  private readonly SIGNIFICANCE_Z_THRESHOLD = 1.96;

 // 95% confidence

  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Inject(KeyCortexContextV2Service)
    private readonly contextV2: KeyCortexContextV2Service,
  ) {}

  private _analysisDelegate?: KeyCortexTemporalAnalysisDelegate;
  private get analysisDelegate(): KeyCortexTemporalAnalysisDelegate {
    return (this._analysisDelegate ??= new KeyCortexTemporalAnalysisDelegate(this as unknown as KeyCortexTemporalAnalysisHost));
  }

  /* ─────────────────────────── Core Analysis ─────────────────────────── */

  /**
   * Comprehensive temporal analysis of a business metric.
   *
   * Combines historical comparison, cycle detection, forecasting,
   * and anomaly detection into a single unified analysis.
   *
   * @param businessId The business to analyze
   * @param metric     The metric to analyze (revenue, leads, bookings, etc.)
   * @param period     The primary analysis period
   */
  async analyzeTimeSeries(
    businessId: string,
    metric: string,
    period: 'week' | 'month' | 'quarter' | 'year',
  ): Promise<TemporalAnalysis> {
    const startTime = Date.now();
    this.logger.log(
      `[analyzeTimeSeries] Analyzing ${metric} for ${businessId} over ${period}`,
    );

    try {
      // 1. Build timeframe comparisons (current, previous, year-ago)
      const timeframes = await this.buildTimeframes(businessId, metric, period);

      // 2. Detect cycles (weekly, monthly, yearly patterns)
      const cycles = await this.detectCycles(businessId, metric);

      // 3. Generate forecast
      const forecastHorizon =
        period === 'week' ? 7 : period === 'month' ? 30 : period === 'quarter' ? 90 : 365;
      const forecastUnit: 'days' | 'weeks' | 'months' =
        period === 'week' ? 'days' : period === 'month' ? 'days' : 'days';
      const forecast = await this.forecast(
        businessId,
        metric,
        forecastHorizon,
        forecastUnit,
      );

      // 4. Detect anomalies
      const lookbackDays =
        period === 'week' ? 30 : period === 'month' ? 90 : period === 'quarter' ? 180 : 365;
      const anomalies = await this.detectAnomalies(businessId, metric, lookbackDays);

      // 5. Build natural language summary
      const summary = this.buildAnalysisSummary(
        metric,
        timeframes,
        cycles,
        forecast,
        anomalies,
      );

      const elapsed = Date.now() - startTime;
      this.logger.log(
        `[analyzeTimeSeries] Completed ${metric} analysis in ${elapsed}ms. ` +
          `${timeframes.length} timeframes, ${cycles.length} cycles, ` +
          `${forecast.length} forecast points, ${anomalies.length} anomalies`,
      );

      return {
        metric,
        businessId,
        generatedAt: new Date(),
        timeframes,
        cycles,
        forecast,
        anomalies,
        summary,
      };
    } catch (error) {
      this.logger.error(
        `[analyzeTimeSeries] Failed for ${metric}: ${error instanceof Error ? error.message : String(error)}`,
      );
      // Return a graceful fallback
      return {
        metric,
        businessId,
        generatedAt: new Date(),
        timeframes: [],
        cycles: [],
        forecast: [],
        anomalies: [],
        summary: `Temporal analysis for ${metric} could not be completed due to insufficient data.`,
      };
    }
  }

  /**
   * Detect repeating cycles in historical data.
   *
   * Analyzes for:
   *   - Weekly cycles (day-of-week effects)
   *   - Monthly cycles (day-of-month or week-of-month patterns)
   *   - Yearly cycles (seasonal patterns)
   *
   * Returns each cycle with strength score (0-1), peak and trough identification.
   */
  async detectCycles(
    businessId: string,
    metric: string,
  ): Promise<Cycle[]> {
    const cycles: Cycle[] = [];

    try {
      // ── Weekly Cycle Detection ──
      const weeklyCycle = await this.detectWeeklyCycle(businessId, metric);
      if (weeklyCycle) cycles.push(weeklyCycle);

      // ── Monthly Cycle Detection ──
      const monthlyCycle = await this.detectMonthlyCycle(businessId, metric);
      if (monthlyCycle) cycles.push(monthlyCycle);

      // ── Yearly Cycle Detection ──
      const yearlyCycle = await this.detectYearlyCycle(businessId, metric);
      if (yearlyCycle) cycles.push(yearlyCycle);
    } catch (error) {
      this.logger.warn(
        `[detectCycles] Error for ${metric}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return cycles;
  }

  /**
   * Generate forecasts for a business metric.
   *
   * Uses historical data + detected cycles to produce point forecasts
   * with confidence intervals that widen as the horizon increases.
   *
   * @param businessId The business
   * @param metric     The metric to forecast
   * @param horizon    Number of periods to forecast
   * @param unit       Time unit for each forecast period
   */
  async forecast(
    businessId: string,
    metric: string,
    horizon: number,
    unit: 'days' | 'weeks' | 'months',
  ): Promise<Forecast[]> {
    try {
      // Get historical daily data
      const historyDays = unit === 'days' ? 90 : unit === 'weeks' ? 180 : 365;
      const dailyData = await this.getDailyMetricValues(
        businessId,
        metric,
        historyDays,
      );

      if (dailyData.length < this.MIN_DATA_POINTS) {
        this.logger.warn(
          `[forecast] Insufficient data for ${metric}: ${dailyData.length} points`,
        );
        return [];
      }

      // Aggregate based on unit
      const aggregatedData = this.aggregateByUnit(dailyData, unit);

      // Apply simple exponential smoothing + trend
      const { level, trend } = this.computeHoltLinearTrend(aggregatedData);

      // Detect weekly cycle component
      const cycles = await this.detectCycles(businessId, metric);
      const weeklyCycle = cycles.find((c) => c.type === 'weekly');

      // Generate forecasts
      const forecasts: Forecast[] = [];
      const alpha = 0.3; // Smoothing parameter for level
      const beta = 0.1; // Smoothing parameter for trend

      const currentLevel = level;
      const currentTrend = trend;
      const historicalStd = this.computeStdDev(aggregatedData.map((d) => d.value));

      for (let i = 1; i <= horizon; i++) {
        // Base forecast: level + (i * trend)
        let predicted = currentLevel + i * currentTrend;

        // Apply cycle adjustment if available
        if (weeklyCycle && unit === 'days') {
          const dayOfWeek = (new Date().getDay() + i) % 7;
          const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const dayLabel = dayNames[dayOfWeek];
          const dayData = weeklyCycle.dataPoints.find((d) => d.label === dayLabel);
          if (dayData) {
            const avgValue =
              weeklyCycle.dataPoints.reduce((s, d) => s + d.value, 0) /
              weeklyCycle.dataPoints.length;
            const adjustment = dayData.value / Math.max(avgValue, 1);
            predicted *= adjustment;
          }
        }

        predicted = Math.max(0, predicted); // Business metrics are non-negative

        // Confidence interval widens with horizon
        const confidenceDecay = Math.sqrt(i);
        const ciWidth = this.ANOMALY_Z_THRESHOLD * historicalStd * confidenceDecay;
        const confidence = Math.max(0.1, 1 - (i - 1) / (horizon * 1.5));

        // Determine period label
        const forecastDate = new Date();
        if (unit === 'days') forecastDate.setDate(forecastDate.getDate() + i);
        else if (unit === 'weeks') forecastDate.setDate(forecastDate.getDate() + i * 7);
        else forecastDate.setMonth(forecastDate.getMonth() + i);

        forecasts.push({
          period: format(forecastDate, 'yyyy-MM-dd'),
          predictedValue: Math.round(predicted * 100) / 100,
          confidenceInterval: [
            Math.round(Math.max(0, predicted - ciWidth) * 100) / 100,
            Math.round((predicted + ciWidth) * 100) / 100,
          ],
          confidence: Math.round(confidence * 100) / 100,
        });
      }

      return forecasts;
    } catch (error) {
      this.logger.error(
        `[forecast] Failed for ${metric}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  /**
   * Detect anomalies in recent metric data.
   *
   * Uses z-score method: flag data points >2 standard deviations
   * from the historical mean. Returns sorted by severity.
   *
   * @param businessId  The business
   * @param metric      The metric to check
   * @param lookbackDays How far back to establish the baseline
   */
  async detectAnomalies(
    businessId: string,
    metric: string,
    lookbackDays: number,
  ): Promise<Anomaly[]> {
    try {
      const dailyData = await this.getDailyMetricValues(
        businessId,
        metric,
        lookbackDays,
      );

      if (dailyData.length < this.MIN_DATA_POINTS) {
        return [];
      }

      const values = dailyData.map((d) => d.value);
      const mean = this.computeMean(values);
      const stdDev = this.computeStdDev(values);

      if (stdDev === 0) return []; // No variation = no anomalies

      const anomalies: Anomaly[] = [];

      // Check the most recent data points (last 20% of lookback)
      const recentCutoff = Math.floor(dailyData.length * 0.8);
      for (let i = recentCutoff; i < dailyData.length; i++) {
        const point = dailyData[i];
        const zScore = Math.abs((point.value - mean) / stdDev);

        if (zScore > this.ANOMALY_Z_THRESHOLD) {
          const severity: Anomaly['severity'] =
            zScore > 3.5 ? 'high' : zScore > 2.5 ? 'medium' : 'low';

          anomalies.push({
            date: point.date,
            metric,
            expected: Math.round(mean * 100) / 100,
            actual: Math.round(point.value * 100) / 100,
            severity,
            explanation: `${metric} was ${point.value > mean ? 'above' : 'below'} expected range (${Math.round(zScore * 10) / 10} standard deviations from mean of ${Math.round(mean)})`,
          });
        }
      }

      // Sort by severity (high -> low) then by recency
      return anomalies.sort((a, b) => {
        const severityOrder = { high: 3, medium: 2, low: 1 };
        if (severityOrder[a.severity] !== severityOrder[b.severity]) {
          return severityOrder[b.severity] - severityOrder[a.severity];
        }
        return b.date.getTime() - a.date.getTime();
      });
    } catch (error) {
      this.logger.warn(
        `[detectAnomalies] Error for ${metric}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  /**
   * Generate natural language temporal context for AI prompts.
   *
   * Produces human-readable temporal intelligence like:
   *   "This time last month, revenue was $X. Now it's $Y (+Z%)."
   *   "Your busiest day is typically Thursday."
   *   "Revenue tends to drop 20% in December based on 3 years of data."
   *
   * @param businessId The business
   */
  async getTemporalContext(businessId: string): Promise<string> {
    try {
      const sections: string[] = [];
      sections.push('=== TEMPORAL INTELLIGENCE ===');
      sections.push('');

      // ── Revenue temporal summary ──
      const revenueContext = await this.buildMetricTemporalContext(
        businessId,
        'revenue',
        'Revenue',
      );
      if (revenueContext) sections.push(revenueContext);

      // ── Leads temporal summary ──
      const leadsContext = await this.buildMetricTemporalContext(
        businessId,
        'leads',
        'Leads',
      );
      if (leadsContext) sections.push(leadsContext);

      // ── Bookings temporal summary ──
      const bookingsContext = await this.buildMetricTemporalContext(
        businessId,
        'bookings',
        'Bookings',
      );
      if (bookingsContext) sections.push(bookingsContext);

      // ── Cycle patterns ──
      const cycles = await this.detectCycles(businessId, 'revenue');
      for (const cycle of cycles) {
        if (cycle.strength > 0.3) {
          sections.push(
            `- **${cycle.name}**: Strongest on ${cycle.peakDay} (peak: ${Math.round(cycle.peakValue)}), weakest on ${cycle.troughDay} (trough: ${Math.round(cycle.troughValue)}). Cycle strength: ${Math.round(cycle.strength * 100)}%.`,
          );
        }
      }

      // ── Upcoming forecast snapshot ──
      const forecast = await this.forecast(businessId, 'revenue', 7, 'days');
      if (forecast.length > 0) {
        sections.push('');
        sections.push('--- Upcoming 7-Day Revenue Forecast ---');
        const totalForecast = forecast.reduce((s, f) => s + f.predictedValue, 0);
        const avgConfidence =
          forecast.reduce((s, f) => s + f.confidence, 0) / forecast.length;
        sections.push(
          `Predicted total: $${Math.round(totalForecast).toLocaleString()} (avg confidence: ${Math.round(avgConfidence * 100)}%)`,
        );
        forecast.slice(0, 3).forEach((f) => {
          sections.push(
            `  ${f.period}: $${Math.round(f.predictedValue).toLocaleString()} [${Math.round(f.confidenceInterval[0]).toLocaleString()} - ${Math.round(f.confidenceInterval[1]).toLocaleString()}]`,
          );
        });
      }

      // ── Anomalies alert ──
      const recentAnomalies = await this.detectAnomalies(businessId, 'revenue', 30);
      if (recentAnomalies.length > 0) {
        sections.push('');
        sections.push('--- Recent Anomalies ---');
        recentAnomalies.slice(0, 3).forEach((a) => {
          const emoji = a.severity === 'high' ? '🔴' : a.severity === 'medium' ? '🟡' : '🟢';
          sections.push(
            `${emoji} ${format(a.date, 'MMM d')}: ${a.metric} was ${a.actual} vs expected ~${a.expected} (${a.severity})`,
          );
        });
      }

      sections.push('');
      sections.push('=== END TEMPORAL INTELLIGENCE ===');

      return sections.join('\n');
    } catch (error) {
      this.logger.warn(
        `[getTemporalContext] Error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 'Temporal context temporarily unavailable.';
    }
  }

  /**
   * Compare two time periods for a given metric.
   *
   * Calculates delta, percentage change, and statistical significance.
   *
   * @param businessId The business
   * @param metric     The metric to compare
   * @param period1    First period (start and end dates)
   * @param period2    Second period (start and end dates)
   */
  async comparePeriods(
    businessId: string,
    metric: string,
    period1: { start: Date; end: Date },
    period2: { start: Date; end: Date },
  ): Promise<PeriodComparison> {
    try {
      const val1 = await this.aggregateMetricInRange(
        businessId,
        metric,
        period1.start,
        period1.end,
      );
      const val2 = await this.aggregateMetricInRange(
        businessId,
        metric,
        period2.start,
        period2.end,
      );

      const delta = val2 - val1;
      const deltaPercent = val1 !== 0 ? (delta / val1) * 100 : 0;

      // Statistical significance: use daily variance within periods
      const daily1 = await this.getDailyMetricValuesInRange(
        businessId,
        metric,
        period1.start,
        period1.end,
      );
      const daily2 = await this.getDailyMetricValuesInRange(
        businessId,
        metric,
        period2.start,
        period2.end,
      );

      const significant = this.isSignificantDifference(daily1, daily2);

      return {
        period1: Math.round(val1 * 100) / 100,
        period2: Math.round(val2 * 100) / 100,
        delta: Math.round(delta * 100) / 100,
        deltaPercent: Math.round(deltaPercent * 100) / 100,
        significant,
      };
    } catch (error) {
      this.logger.error(
        `[comparePeriods] Failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { period1: 0, period2: 0, delta: 0, deltaPercent: 0, significant: false };
    }
  }

  /* ─────────────────────────── Cycle Detection Implementations ─────────────────────────── */

  /**
   * Detect weekly (day-of-week) cycles in metric data.
   */
  private async detectWeeklyCycle(
    businessId: string,
    metric: string,
  ): Promise<Cycle | null> {
    return this.analysisDelegate.detectWeeklyCycle(businessId, metric);
  }

  /**
   * Detect monthly cycles in metric data.
   */
  private async detectMonthlyCycle(
    businessId: string,
    metric: string,
  ): Promise<Cycle | null> {
    return this.analysisDelegate.detectMonthlyCycle(businessId, metric);
  }

  /**
   * Detect yearly (seasonal) cycles in metric data.
   */
  private async detectYearlyCycle(
    businessId: string,
    metric: string,
  ): Promise<Cycle | null> {
    return this.analysisDelegate.detectYearlyCycle(businessId, metric);
  }

  /* ─────────────────────────── Timeframe Building ─────────────────────────── */

  /**
   * Build timeframe comparisons: current period, previous period, year-ago period.
   */
  private async buildTimeframes(
    businessId: string,
    metric: string,
    period: 'week' | 'month' | 'quarter' | 'year',
  ): Promise<TemporalTimeframe[]> {
    return this.analysisDelegate.buildTimeframes(businessId, metric, period);
  }

  /**
   * Build natural language temporal context for a single metric.
   */
  private async buildMetricTemporalContext(
    businessId: string,
    metric: string,
    label: string,
  ): Promise<string | null> {
    return this.analysisDelegate.buildMetricTemporalContext(businessId, metric, label);
  }

  /**
   * Build a natural language summary of the full temporal analysis.
   */
  private buildAnalysisSummary(
    metric: string,
    timeframes: TemporalTimeframe[],
    cycles: Cycle[],
    forecast: Forecast[],
    anomalies: Anomaly[],
  ): string {
    return this.analysisDelegate.buildAnalysisSummary(metric, timeframes, cycles, forecast, anomalies);
  }

  /* ─────────────────────────── Data Access Layer ─────────────────────────── */

  /**
   * Get daily metric values from the database.
   *
   * This is the central data access method that maps metric names to the
   * appropriate Prisma queries. It returns a time series of (date, value) pairs.
   */
  private async getDailyMetricValues(
    businessId: string,
    metric: string,
    lookbackDays: number,
  ): Promise<Array<{ date: Date; value: number }>> {
    return this.analysisDelegate.getDailyMetricValues(businessId, metric, lookbackDays);
  }

  /**
   * Get daily metric values within a specific date range.
   */
  private async getDailyMetricValuesInRange(
    businessId: string,
    metric: string,
    start: Date,
    end: Date,
  ): Promise<Array<{ date: Date; value: number }>> {
    return this.analysisDelegate.getDailyMetricValuesInRange(businessId, metric, start, end);
  }

  /**
   * Aggregate a metric over a date range.
   */
  private async aggregateMetricInRange(
    businessId: string,
    metric: string,
    start: Date,
    end: Date,
  ): Promise<number> {
    return this.analysisDelegate.aggregateMetricInRange(businessId, metric, start, end);
  }

  /* ─────────────────────────── Data Transformation ─────────────────────────── */

  /**
   * Group records by day, summing a numeric field.
   */
  private groupByDay<T extends Record<string, unknown>>(
    records: T[],
    dateField: string,
    valueField: string,
  ): Array<{ date: Date; value: number }> {
    return this.analysisDelegate.groupByDay(records, dateField, valueField);
  }

  /**
   * Group records by day, counting occurrences.
   */
  private groupCountByDay<T extends Record<string, unknown>>(
    records: T[],
    dateField: string,
  ): Array<{ date: Date; value: number }> {
    return this.analysisDelegate.groupCountByDay(records, dateField);
  }

  /**
   * Fill gaps in a daily time series with zero values.
   */
  private fillDateGaps(
    data: Array<{ date: Date; value: number }>,
    lookbackDays: number,
  ): Array<{ date: Date; value: number }> {
    return this.analysisDelegate.fillDateGaps(data, lookbackDays);
  }

  /**
   * Aggregate daily data by week or month.
   */
  private aggregateByUnit(
    dailyData: Array<{ date: Date; value: number }>,
    unit: 'days' | 'weeks' | 'months',
  ): Array<{ date: Date; value: number }> {
    return this.analysisDelegate.aggregateByUnit(dailyData, unit);
  }

  /* ─────────────────────────── Statistical Utilities ─────────────────────────── */

  /**
   * Compute simple mean.
   */
  private computeMean(values: number[]): number {
    return this.analysisDelegate.computeMean(values);
  }

  /**
   * Compute standard deviation.
   */
  private computeStdDev(values: number[]): number {
    return this.analysisDelegate.computeStdDev(values);
  }

  /**
   * Compute Holt's Linear Trend (simple exponential smoothing with trend).
   */
  private computeHoltLinearTrend(
    data: Array<{ date: Date; value: number }>,
  ): { level: number; trend: number } {
    return this.analysisDelegate.computeHoltLinearTrend(data);
  }

  /**
   * Classify a delta percentage as better/worse/same.
   */
  private classifyDelta(delta: number): 'better' | 'worse' | 'same' {
    return this.analysisDelegate.classifyDelta(delta);
  }

  /**
   * Test if the difference between two periods is statistically significant
   * using a simple z-test approximation.
   */
  private isSignificantDifference(
    daily1: Array<{ date: Date; value: number }>,
    daily2: Array<{ date: Date; value: number }>,
  ): boolean {
    return this.analysisDelegate.isSignificantDifference(daily1, daily2);
  }
}
