#!/usr/bin/env node
/**
 * BOTTLENECK-OS-01 / Component 6: Deterministic Performance Change-Point Detection
 * (Hunter / Apache Otava, arXiv:2301.03034; Daly et al. MongoDB ICPE 2020, arXiv:2003.00584)
 * & Wald SPRT Flake Waste Econometrics (Wald 1945).
 *
 * Pure mathematical Node 22 ESM — zero external dependencies (D-403), zero PRNG,
 * zero LLM calls (LC-D40a).
 *
 * Key guarantees:
 *  - Exact deterministic Welch/Student two-sample t-test p-values via Lanczos
 *    log-gamma + Lentz continued-fraction regularized incomplete beta I_x(a,b).
 *  - Weak change-point recursive discovery + bottom-up significance pruning
 *    requiring BOTH two-sided p < maxPValue (default 0.001) AND minimum relative
 *    magnitude delta >= minMagnitude (default 0.05 = 5%).
 *  - Overlapping fixed-size sliding window pass so rapidly reverted regressions
 *    cannot disappear inside long stationary tails.
 *  - Flake waste econometrics ranking flaky suites by expected wasted runner-minutes
 *    per week (p_hat * runsPerWeek * retryBlastMinutes) paired with Wald SPRT.
 */

const LANCZOS_G = 7;
const LANCZOS_COEFFS = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

/**
 * Lanczos approximation to ln(Gamma(z)) for real z > 0.
 * Accurate to ~15 decimal digits.
 */
export function logGamma(z) {
  if (!Number.isFinite(z) || z <= 0) {
    throw new RangeError(`logGamma: z must be finite and > 0 (got ${z})`);
  }
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i += 1) {
    x += LANCZOS_COEFFS[i] / (zm1 + i);
  }
  const t = zm1 + LANCZOS_G + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Continued fraction evaluation for regularized incomplete beta I_x(a, b)
 * using modified Lentz's algorithm (Press et al., Numerical Recipes).
 */
function betaContinuedFraction(a, b, x) {
  const MAX_ITER = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;

  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITER; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }

  return h;
}

/**
 * Regularized incomplete beta function I_x(a, b) for 0 <= x <= 1, a > 0, b > 0.
 */
export function regularizedIncompleteBeta(x, a, b) {
  if (!Number.isFinite(x) || x < 0 || x > 1) {
    throw new RangeError(`regularizedIncompleteBeta: x must be in [0, 1] (got ${x})`);
  }
  if (x === 0) return 0;
  if (x === 1) return 1;

  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return Math.min(1, Math.max(0, (bt * betaContinuedFraction(a, b, x)) / a));
  }
  return Math.min(1, Math.max(0, 1 - (bt * betaContinuedFraction(b, a, 1 - x)) / b));
}

/**
 * Deterministic two-sided Student's t-test p-value for statistic |t| and df > 0.
 */
export function studentTTwoSidedPValue(tStat, df) {
  if (!Number.isFinite(df) || df <= 0) return 1;
  if (!Number.isFinite(tStat)) return 0;
  const absT = Math.abs(tStat);
  if (absT === 0) return 1;
  const x = df / (df + absT * absT);
  return regularizedIncompleteBeta(x, df / 2, 0.5);
}

/**
 * Sample mean and unbiased variance for a slice series[start..end).
 */
export function sliceStats(series, start, end) {
  const n = end - start;
  if (n <= 0) return { n: 0, mean: 0, variance: 0 };
  let sum = 0;
  for (let i = start; i < end; i += 1) sum += series[i];
  const mean = sum / n;
  if (n === 1) return { n: 1, mean, variance: 0 };
  let sq = 0;
  for (let i = start; i < end; i += 1) {
    const d = series[i] - mean;
    sq += d * d;
  }
  return { n, mean, variance: sq / (n - 1) };
}

/**
 * Deterministic Welch two-sample t-test comparing series[start..split) vs series[split..end).
 * Handles zero-variance segments safely (pure step shift -> p = 0; identical constants -> p = 1).
 */
export function welchTwoSampleTest(series, start, split, end) {
  const left = sliceStats(series, start, split);
  const right = sliceStats(series, split, end);
  if (left.n < 2 || right.n < 2) {
    return {
      index: split,
      leftMean: left.mean,
      rightMean: right.mean,
      relativeChange: 0,
      tStat: 0,
      df: 0,
      pValue: 1,
    };
  }

  const diff = right.mean - left.mean;
  const denomBase = Math.abs(left.mean) > 1e-12 ? Math.abs(left.mean) : 1;
  const relativeChange = diff / denomBase;

  const v1 = left.variance / left.n;
  const v2 = right.variance / right.n;
  const seSq = v1 + v2;

  if (seSq <= 1e-24) {
    if (Math.abs(diff) <= 1e-12) {
      return {
        index: split,
        leftMean: left.mean,
        rightMean: right.mean,
        relativeChange: 0,
        tStat: 0,
        df: left.n + right.n - 2,
        pValue: 1,
      };
    }
    return {
      index: split,
      leftMean: left.mean,
      rightMean: right.mean,
      relativeChange,
      tStat: diff > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY,
      df: left.n + right.n - 2,
      pValue: 0,
    };
  }

  const tStat = diff / Math.sqrt(seSq);
  const dfNum = seSq * seSq;
  const dfDen = (v1 * v1) / (left.n - 1) + (v2 * v2) / (right.n - 1);
  const df = dfDen > 0 ? dfNum / dfDen : left.n + right.n - 2;
  const pValue = studentTTwoSidedPValue(tStat, df);

  return {
    index: split,
    leftMean: left.mean,
    rightMean: right.mean,
    relativeChange,
    tStat,
    df,
    pValue,
  };
}

/**
 * Find the strongest candidate split inside [start, end) using Welch's t-statistic.
 */
function findBestSplit(series, start, end, minSegmentSize) {
  let best = null;
  const lo = start + minSegmentSize;
  const hi = end - minSegmentSize;
  for (let k = lo; k <= hi; k += 1) {
    const res = welchTwoSampleTest(series, start, k, end);
    if (
      !best ||
      res.pValue < best.pValue ||
      (res.pValue === best.pValue && Math.abs(res.tStat) > Math.abs(best.tStat))
    ) {
      best = res;
    }
  }
  return best;
}

/**
 * Hunter / Apache Otava (arXiv:2301.03034) deterministic change-point detection:
 *  1. Recursive weak change-point discovery (weakPValue default 0.05) across the full series
 *     AND overlapping fixed-size sliding windows (catching reverted spikes).
 *  2. Bottom-up pruning: iteratively drop the weakest change point whose adjacent-segment
 *     Welch t-test fails either `pValue <= maxPValue` (default 0.001) or
 *     `|relativeChange| >= minMagnitude` (default 0.05).
 *
 * @param {number[]} rawSeries
 * @param {{
 *   maxPValue?: number,
 *   weakPValue?: number,
 *   minMagnitude?: number,
 *   minSegmentSize?: number,
 *   windowSize?: number
 * }} [options]
 */
export function detectChangePoints(
  rawSeries,
  {
    maxPValue = 0.001,
    weakPValue = 0.05,
    minMagnitude = 0.05,
    minSegmentSize = 3,
    windowSize = 30,
  } = {},
) {
  if (!Array.isArray(rawSeries)) {
    throw new TypeError('detectChangePoints: series must be an array of finite numbers');
  }
  const series = rawSeries.map(Number);
  if (series.some((v) => !Number.isFinite(v))) {
    throw new RangeError('detectChangePoints: series contains non-finite values');
  }
  const n = series.length;
  if (n < minSegmentSize * 2) {
    return {
      sampleCount: n,
      changePoints: [],
      method: 'OTAVA_WELCH_EDIVISIVE_DETERMINISTIC',
    };
  }

  const candidateIndices = new Set();

  // Pass 1: Recursive weak change-point discovery on full series
  function discoverRecursive(start, end, depth = 0) {
    if (end - start < minSegmentSize * 2 || depth > 24) return;
    const best = findBestSplit(series, start, end, minSegmentSize);
    if (!best) return;
    if (best.pValue <= weakPValue && Math.abs(best.relativeChange) >= minMagnitude * 0.5) {
      candidateIndices.add(best.index);
      discoverRecursive(start, best.index, depth + 1);
      discoverRecursive(best.index, end, depth + 1);
    }
  }
  discoverRecursive(0, n);

  // Pass 2: Overlapping fixed-size sliding windows (step = windowSize / 2)
  // prevents quickly-reverted regressions from being masked by surrounding baseline runs.
  if (windowSize >= minSegmentSize * 2 && n > windowSize) {
    const step = Math.max(minSegmentSize, Math.floor(windowSize / 2));
    for (let wStart = 0; wStart < n; wStart += step) {
      const wEnd = Math.min(n, wStart + windowSize);
      if (wEnd - wStart < minSegmentSize * 2) break;
      const best = findBestSplit(series, wStart, wEnd, minSegmentSize);
      if (best && best.pValue <= maxPValue && Math.abs(best.relativeChange) >= minMagnitude) {
        candidateIndices.add(best.index);
      }
      if (wEnd === n) break;
    }
  }

  // Pass 3: Bottom-up significance pruning over adjacent segments
  let boundaries = [...candidateIndices].sort((a, b) => a - b);

  // Enforce minimum spacing between candidates first (keep stronger t-stat if too close)
  while (boundaries.length > 0) {
    const evaluations = [];
    for (let i = 0; i < boundaries.length; i += 1) {
      const prev = i === 0 ? 0 : boundaries[i - 1];
      const curr = boundaries[i];
      const next = i === boundaries.length - 1 ? n : boundaries[i + 1];
      const ev = welchTwoSampleTest(series, prev, curr, next);
      evaluations.push({ ...ev, pos: i, leftStart: prev, rightEnd: next });
    }

    // Find worst boundary violating either significance or minimum magnitude
    let worst = null;
    for (const ev of evaluations) {
      const failsSig = ev.pValue > maxPValue;
      const failsMag = Math.abs(ev.relativeChange) < minMagnitude;
      if (failsSig || failsMag) {
        if (
          !worst ||
          ev.pValue > worst.pValue ||
          (ev.pValue === worst.pValue && Math.abs(ev.relativeChange) < Math.abs(worst.relativeChange))
        ) {
          worst = ev;
        }
      }
    }

    if (!worst) {
      const finalPoints = evaluations.map((ev) => ({
        index: ev.index,
        leftStart: ev.leftStart,
        rightEnd: ev.rightEnd,
        beforeMean: Number(ev.leftMean.toFixed(3)),
        afterMean: Number(ev.rightMean.toFixed(3)),
        relativeChangePct: Number((ev.relativeChange * 100).toFixed(2)),
        direction: ev.relativeChange > 0 ? 'REGRESSION' : 'IMPROVEMENT',
        tStat: Number.isFinite(ev.tStat) ? Number(ev.tStat.toFixed(4)) : ev.tStat,
        df: Number(ev.df.toFixed(2)),
        pValue: Number(ev.pValue.toExponential(4)),
      }));
      return {
        sampleCount: n,
        changePoints: finalPoints,
        method: 'OTAVA_WELCH_EDIVISIVE_DETERMINISTIC',
      };
    }

    boundaries.splice(worst.pos, 1);
  }

  return {
    sampleCount: n,
    changePoints: [],
    method: 'OTAVA_WELCH_EDIVISIVE_DETERMINISTIC',
  };
}

/**
 * Wald (1945) Sequential Probability Ratio Test + Expected Flake Waste Econometrics.
 * Ranks flaky suites by expected wasted runner-minutes per week:
 *   wasteMinutesPerWeek = pHat * runsPerWeek * retryBlastMinutes
 *
 * @param {Array<{
 *   suite: string,
 *   failures: number,
 *   totalRuns: number,
 *   runsPerWeek: number,
 *   retryBlastMinutes: number
 * }>} suites
 * @param {{ p0?: number, p1?: number, alpha?: number, beta?: number }} [options]
 */
export function rankFlakeWaste(
  suites,
  { p0 = 0.005, p1 = 0.08, alpha = 0.01, beta = 0.05 } = {},
) {
  if (!Array.isArray(suites)) {
    throw new TypeError('rankFlakeWaste: suites must be an array');
  }
  const upperThreshold = Math.log((1 - beta) / alpha);
  const lowerThreshold = Math.log(beta / (1 - alpha));

  const ranked = suites.map((s) => {
    const total = Math.max(0, Number(s.totalRuns) || 0);
    const failures = Math.min(total, Math.max(0, Number(s.failures) || 0));
    const passes = total - failures;
    const pHat = total > 0 ? failures / total : 0;

    const llr =
      failures * Math.log(p1 / p0) + passes * Math.log((1 - p1) / (1 - p0));

    let sprtDecision = 'CONTINUE';
    if (total > 0 && llr >= upperThreshold) sprtDecision = 'FLAKY_CONFIRMED';
    else if (total > 0 && llr <= lowerThreshold) sprtDecision = 'HEALTHY_CONFIRMED';

    const runsPerWeek = Math.max(0, Number(s.runsPerWeek) || 0);
    const retryBlastMinutes = Math.max(0, Number(s.retryBlastMinutes) || 0);
    const wastedRunnerMinutesPerWeek = pHat * runsPerWeek * retryBlastMinutes;

    return {
      suite: String(s.suite || 'unknown'),
      failures,
      totalRuns: total,
      flakeRate: Number(pHat.toFixed(4)),
      llr: Number(llr.toFixed(4)),
      sprtDecision,
      wastedRunnerMinutesPerWeek: Number(wastedRunnerMinutesPerWeek.toFixed(2)),
    };
  });

  ranked.sort((a, b) => {
    if (b.wastedRunnerMinutesPerWeek !== a.wastedRunnerMinutesPerWeek) {
      return b.wastedRunnerMinutesPerWeek - a.wastedRunnerMinutesPerWeek;
    }
    return a.suite.localeCompare(b.suite);
  });

  return {
    thresholds: {
      upper: Number(upperThreshold.toFixed(4)),
      lower: Number(lowerThreshold.toFixed(4)),
      p0,
      p1,
      alpha,
      beta,
    },
    ranked,
  };
}
