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
