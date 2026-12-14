/**
 * LC-D41 Phase 4 (M06 — Classical Statistics, Forecasting & Anomaly Engine, Zero-AI).
 *
 * Pure deterministic mathematical analytics replacing speculative LLM guesses for:
 *   1. Double Exponential Smoothing (Holt's linear trend) cash-flow & demand forecasting
 *   2. Z-score & MAD outlier / anomaly detection on financial & operational series
 *   3. Bounded transparent health / churn risk scoring (0..100) with factor attribution
 *
 * Zero third-party dependencies. Zero LLM calls. Reproducible across runs.
 */

export interface ForecastResult {
  fitted: number[];
  forecast: number[];
  level: number;
  trend: number;
}

/**
 * Holt's Linear Trend (double exponential smoothing) deterministic forecaster.
 *
 * @param series Historical numeric observations (ordered oldest -> newest).
 * @param horizon Number of future periods to forecast (>= 1).
 * @param alpha Level smoothing factor in (0, 1], default 0.4.
 * @param beta Trend smoothing factor in [0, 1], default 0.2.
 */
export function forecastHoltLinear(
  series: readonly number[],
  horizon: number,
  alpha = 0.4,
  beta = 0.2,
): ForecastResult {
  if (!Array.isArray(series) || series.length === 0) {
    throw new Error('forecastHoltLinear requires a non-empty numeric series');
  }
  if (!Number.isInteger(horizon) || horizon < 1) {
    throw new Error('forecastHoltLinear horizon must be a positive integer');
  }
  if (!(alpha > 0 && alpha <= 1)) {
    throw new Error('alpha must be in (0, 1]');
  }
  if (!(beta >= 0 && beta <= 1)) {
    throw new Error('beta must be in [0, 1]');
  }
  for (const v of series) {
    if (!Number.isFinite(v)) {
      throw new Error('forecastHoltLinear series contains non-finite value');
    }
  }

  let level = series[0];
  let trend = series.length >= 2 ? series[1] - series[0] : 0;
  const fitted: number[] = [level];

  for (let i = 1; i < series.length; i++) {
    const prevLevel = level;
    const prevTrend = trend;
    const y = series[i];
    fitted.push(prevLevel + prevTrend);
    level = alpha * y + (1 - alpha) * (prevLevel + prevTrend);
    trend = beta * (level - prevLevel) + (1 - beta) * prevTrend;
  }

  const forecast: number[] = [];
  for (let step = 1; step <= horizon; step++) {
    forecast.push(Number((level + step * trend).toFixed(6)));
  }

  return {
    fitted: fitted.map((v) => Number(v.toFixed(6))),
    forecast,
    level: Number(level.toFixed(6)),
    trend: Number(trend.toFixed(6)),
  };
}

export interface AnomalyPoint {
  index: number;
  value: number;
  zScore: number;
  direction: 'HIGH' | 'LOW';
}

export interface AnomalyDetectionResult {
  mean: number;
  stdDev: number;
  anomalies: AnomalyPoint[];
}

/**
 * Deterministic Z-score anomaly detector.
 * Returns empty anomalies when variance is zero (constant series).
 */
export function detectZScoreAnomalies(
  series: readonly number[],
  threshold = 2.5,
): AnomalyDetectionResult {
  if (!Array.isArray(series) || series.length === 0) {
    return { mean: 0, stdDev: 0, anomalies: [] };
  }
  if (!(threshold > 0 && Number.isFinite(threshold))) {
    throw new Error('threshold must be a positive finite number');
  }
  for (const v of series) {
    if (!Number.isFinite(v)) {
      throw new Error('detectZScoreAnomalies series contains non-finite value');
    }
  }

  const n = series.length;
  const mean = series.reduce((acc, v) => acc + v, 0) / n;
  const variance = series.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);

  if (stdDev === 0) {
    return { mean: Number(mean.toFixed(6)), stdDev: 0, anomalies: [] };
  }

  const anomalies: AnomalyPoint[] = [];
  for (let i = 0; i < n; i++) {
    const z = (series[i] - mean) / stdDev;
    if (Math.abs(z) >= threshold) {
      anomalies.push({
        index: i,
        value: series[i],
        zScore: Number(z.toFixed(4)),
        direction: z > 0 ? 'HIGH' : 'LOW',
      });
    }
  }

  return {
    mean: Number(mean.toFixed(6)),
    stdDev: Number(stdDev.toFixed(6)),
    anomalies,
  };
}

export interface HealthFactorInput {
  key: string;
  /** Normalized factor value in [0, 100]. */
  score: number;
  /** Non-negative weight. */
  weight: number;
}

export interface HealthScoreResult {
  score: number;
  band: 'CRITICAL' | 'AT_RISK' | 'HEALTHY' | 'STRONG';
  factors: Array<{ key: string; score: number; weight: number; contribution: number }>;
}

/**
 * Deterministic bounded weighted health / churn score (0..100) with explicit
 * auditable contribution per factor.
 */
export function computeDeterministicHealthScore(
  factors: readonly HealthFactorInput[],
): HealthScoreResult {
  if (!Array.isArray(factors) || factors.length === 0) {
    throw new Error('computeDeterministicHealthScore requires at least one factor');
  }

  let totalWeight = 0;
  for (const f of factors) {
    if (!Number.isFinite(f.weight) || f.weight < 0) {
      throw new Error(`Invalid weight for factor "${f.key}"`);
    }
    if (!Number.isFinite(f.score)) {
      throw new Error(`Invalid score for factor "${f.key}"`);
    }
    totalWeight += f.weight;
  }
  if (totalWeight <= 0) {
    throw new Error('Total factor weight must be positive');
  }

  let total = 0;
  const breakdown = factors.map((f) => {
    const clamped = Math.max(0, Math.min(100, f.score));
    const normalizedWeight = f.weight / totalWeight;
    const contribution = clamped * normalizedWeight;
    total += contribution;
    return {
      key: f.key,
      score: Number(clamped.toFixed(2)),
      weight: Number(normalizedWeight.toFixed(4)),
      contribution: Number(contribution.toFixed(2)),
    };
  });

  const rounded = Number(total.toFixed(2));
  const band: HealthScoreResult['band'] =
    rounded < 40 ? 'CRITICAL' : rounded < 65 ? 'AT_RISK' : rounded < 85 ? 'HEALTHY' : 'STRONG';

  return { score: rounded, band, factors: breakdown };
}

// ============================================================================
// CCA-006 / E05 Extensions — Seasonal Holt-Winters, EOQ Safety Stock & RFM
// ============================================================================

export interface HoltWintersResult {
  readonly forecast: readonly number[];
  readonly level: number;
  readonly trend: number;
  readonly seasonal: readonly number[];
}

/**
 * Additive Holt-Winters triple exponential smoothing for seasonal demand/revenue
 * (requires at least `2 * seasonLength` historical observations).
 */
export function forecastHoltWinters(
  series: readonly number[],
  seasonLength: number,
  horizon: number,
  alpha = 0.3,
  beta = 0.1,
  gamma = 0.2,
): HoltWintersResult {
  if (!Number.isInteger(seasonLength) || seasonLength < 2) {
    throw new Error('forecastHoltWinters: seasonLength must be an integer >= 2');
  }
  if (!Array.isArray(series) || series.length < seasonLength * 2) {
    throw new Error(`forecastHoltWinters: requires at least ${seasonLength * 2} observations`);
  }
  if (!Number.isInteger(horizon) || horizon < 1) {
    throw new Error('forecastHoltWinters: horizon must be a positive integer');
  }
  if (!(alpha > 0 && alpha <= 1) || !(beta >= 0 && beta <= 1) || !(gamma >= 0 && gamma <= 1)) {
    throw new Error('forecastHoltWinters: smoothing parameters out of bounds');
  }
  for (const v of series) {
    if (!Number.isFinite(v)) throw new Error('forecastHoltWinters: non-finite observation');
  }

  let firstSeasonAvg = 0;
  let secondSeasonAvg = 0;
  for (let i = 0; i < seasonLength; i++) {
    firstSeasonAvg += series[i];
    secondSeasonAvg += series[i + seasonLength];
  }
  firstSeasonAvg /= seasonLength;
  secondSeasonAvg /= seasonLength;

  let level = firstSeasonAvg;
  let trend = (secondSeasonAvg - firstSeasonAvg) / seasonLength;
  const seasonal = Array.from({ length: seasonLength }, (_, i) => series[i] - firstSeasonAvg);

  for (let t = 0; t < series.length; t++) {
    const sIdx = t % seasonLength;
    const prevLevel = level;
    const prevTrend = trend;
    const prevSeason = seasonal[sIdx];
    const y = series[t];

    level = alpha * (y - prevSeason) + (1 - alpha) * (prevLevel + prevTrend);
    trend = beta * (level - prevLevel) + (1 - beta) * prevTrend;
    seasonal[sIdx] = gamma * (y - level) + (1 - gamma) * prevSeason;
  }

  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    const sIdx = (series.length + h - 1) % seasonLength;
    forecast.push(Number((level + h * trend + seasonal[sIdx]).toFixed(4)));
  }

  return {
    forecast,
    level: Number(level.toFixed(4)),
    trend: Number(trend.toFixed(4)),
    seasonal: seasonal.map((s) => Number(s.toFixed(4))),
  };
}

export interface EoqInput {
  /** Annual demand in units (>= 0). */
  readonly annualDemand: number;
  /** Fixed cost per purchase order (> 0). */
  readonly orderingCost: number;
  /** Annual holding cost per unit (> 0). */
  readonly holdingCostPerUnit: number;
  /** Supplier lead time in days (>= 0). */
  readonly leadTimeDays: number;
  /** Daily demand standard deviation (>= 0), default 0. */
  readonly dailyDemandStdDev?: number;
  /** Service-level Z-factor (e.g. 1.65 for 95%, 2.33 for 99%), default 1.65. */
  readonly serviceLevelZ?: number;
}

export interface EoqResult {
  readonly economicOrderQuantity: number;
  readonly safetyStock: number;
  readonly reorderPoint: number;
  readonly ordersPerYear: number;
}

/** Deterministic Economic Order Quantity (Wilson formula) + safety stock & reorder point. */
export function calculateEoqReorder(input: EoqInput): EoqResult {
  const stdDev = input.dailyDemandStdDev ?? 0;
  const z = input.serviceLevelZ ?? 1.65;

  if (!Number.isFinite(input.annualDemand) || input.annualDemand < 0) {
    throw new Error('calculateEoqReorder: annualDemand must be >= 0');
  }
  if (!Number.isFinite(input.orderingCost) || input.orderingCost <= 0) {
    throw new Error('calculateEoqReorder: orderingCost must be > 0');
  }
  if (!Number.isFinite(input.holdingCostPerUnit) || input.holdingCostPerUnit <= 0) {
    throw new Error('calculateEoqReorder: holdingCostPerUnit must be > 0');
  }
  if (!Number.isFinite(input.leadTimeDays) || input.leadTimeDays < 0) {
    throw new Error('calculateEoqReorder: leadTimeDays must be >= 0');
  }
  if (!Number.isFinite(stdDev) || stdDev < 0 || !Number.isFinite(z) || z < 0) {
    throw new Error('calculateEoqReorder: stdDev and serviceLevelZ must be >= 0');
  }

  if (input.annualDemand === 0) {
    return { economicOrderQuantity: 0, safetyStock: 0, reorderPoint: 0, ordersPerYear: 0 };
  }

  const eoq = Math.ceil(Math.sqrt((2 * input.annualDemand * input.orderingCost) / input.holdingCostPerUnit));
  const dailyDemand = input.annualDemand / 365;
  const safetyStock = Math.ceil(z * stdDev * Math.sqrt(input.leadTimeDays));
  const reorderPoint = Math.ceil(dailyDemand * input.leadTimeDays + safetyStock);
  const ordersPerYear = Number((input.annualDemand / Math.max(1, eoq)).toFixed(2));

  return { economicOrderQuantity: eoq, safetyStock, reorderPoint, ordersPerYear };
}

export interface RfmCustomerInput {
  readonly id: string;
  /** Days since most recent purchase/booking (>= 0). Lower is better. */
  readonly recencyDays: number;
  /** Number of paid transactions (>= 0). Higher is better. */
  readonly frequency: number;
  /** Total lifetime spend (>= 0). Higher is better. */
  readonly monetary: number;
}

export type RfmSegment = 'CHAMPION' | 'LOYAL' | 'POTENTIAL' | 'AT_RISK' | 'DORMANT';

export interface RfmCustomerScore {
  readonly id: string;
  readonly rScore: number;
  readonly fScore: number;
  readonly mScore: number;
  readonly compositeScore: number;
  readonly segment: RfmSegment;
}

function quintileScore(value: number, sortedAsc: readonly number[], higherIsBetter: boolean): number {
  if (sortedAsc.length <= 1) return 3;
  let lessCount = 0;
  for (const v of sortedAsc) {
    if (v < value) lessCount++;
  }
  const percentile = lessCount / (sortedAsc.length - 1);
  const rank = higherIsBetter ? percentile : 1 - percentile;
  return Math.min(5, Math.max(1, Math.floor(rank * 4.9999) + 1));
}

/** Deterministic RFM (Recency, Frequency, Monetary) customer segmentation (zero AI). */
export function segmentCustomersRfm(customers: readonly RfmCustomerInput[]): RfmCustomerScore[] {
  if (!Array.isArray(customers) || customers.length === 0) return [];
  for (const c of customers) {
    if (
      !Number.isFinite(c.recencyDays) || c.recencyDays < 0 ||
      !Number.isFinite(c.frequency) || c.frequency < 0 ||
      !Number.isFinite(c.monetary) || c.monetary < 0
    ) {
      throw new Error(`segmentCustomersRfm: invalid metrics for customer "${c.id}"`);
    }
  }

  const rSorted = customers.map((c) => c.recencyDays).sort((a, b) => a - b);
  const fSorted = customers.map((c) => c.frequency).sort((a, b) => a - b);
  const mSorted = customers.map((c) => c.monetary).sort((a, b) => a - b);

  return customers.map((c) => {
    const rScore = quintileScore(c.recencyDays, rSorted, false);
    const fScore = quintileScore(c.frequency, fSorted, true);
    const mScore = quintileScore(c.monetary, mSorted, true);
    const compositeScore = Number(((rScore + fScore + mScore) / 3).toFixed(2));

    let segment: RfmSegment;
    if (rScore >= 4 && fScore >= 4 && mScore >= 4) segment = 'CHAMPION';
    else if (rScore >= 3 && fScore >= 3) segment = 'LOYAL';
    else if (rScore >= 4 && fScore <= 2) segment = 'POTENTIAL';
    else if (rScore <= 2 && (fScore >= 3 || mScore >= 3)) segment = 'AT_RISK';
    else segment = 'DORMANT';

    return { id: c.id, rScore, fScore, mScore, compositeScore, segment };
  });
}
