#!/usr/bin/env node
/**
 * CI-SPEED-02E: Self-Compounding CI Velocity Telemetry, Graham LPT Timing
 * Rebalancer, and Wald SPRT Flake Radar (Wald 1945).
 *
 * Read-only observational telemetry engine:
 *   1. Extracts per-file Vitest execution durations from CI shard JSON reports
 *      and merges them via exponential moving average (alpha = 0.4) into an
 *      updated `vitest-timings.json` payload for Graham's LPT shard planner.
 *   2. Detects shard makespan skew (max / mean > 1.15) and slow-test regressions
 *      (> 15,000 ms) before they degrade Merge Queue wall-clock latency.
 *   3. Runs Wald's Sequential Probability Ratio Test (SPRT) over rolling CI
 *      failure history (H0: p <= 0.005 healthy vs H1: p >= 0.08 flaky) to
 *      surface flaky suites early — NEVER auto-skipping or silencing failures.
 *
 * Pure Node 22 built-ins only (zero external dependencies, D-403 compliant).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_EMA_ALPHA = 0.4;
export const DEFAULT_SLOW_SPEC_MS = 15_000;
export const DEFAULT_SKEW_THRESHOLD = 1.15;

function normalizePosixRel(rawName, repoRoot) {
  const raw = String(rawName ?? '').replace(/\\/g, '/');
  const rootPosix = path.resolve(repoRoot).replace(/\\/g, '/').replace(/\/+$/, '');
  if (raw.startsWith(`${rootPosix}/`)) return raw.slice(rootPosix.length + 1);
  for (const anchor of ['/apps/', '/packages/', '/scripts/']) {
    const idx = raw.lastIndexOf(anchor);
    if (idx !== -1) return raw.slice(idx + 1);
  }
  return raw.replace(/^\.\//, '');
}

/**
 * Compute median of a non-empty array of finite positive numbers.
 */
export function median(values) {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
}

/**
 * Extract per-file durations (ms) from Vitest JSON reports and merge with
 * existing timings via EMA smoothing (`alpha * measured + (1 - alpha) * prior`).
 */
export function extractVitestTimings(
  reports,
  {
    repoRoot = process.cwd(),
    existingFiles = {},
    alpha = DEFAULT_EMA_ALPHA,
    slowSpecMs = DEFAULT_SLOW_SPEC_MS,
  } = {},
) {
  if (!Array.isArray(reports)) {
    throw new Error('reports must be an array of Vitest JSON report objects');
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) {
    throw new Error(`Invalid EMA alpha: ${alpha}`);
  }

  const samplesByFile = new Map();
  const shardTotalsMs = [];

  for (const report of reports) {
    if (!report || !Array.isArray(report.testResults)) continue;
    let shardSum = 0;
    for (const suite of report.testResults) {
      if (!suite || typeof suite.name !== 'string') continue;
      const start = Number(suite.startTime);
      const end = Number(suite.endTime);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;
      const durationMs = Math.max(1, Math.round(end - start));
      shardSum += durationMs;
      const rel = normalizePosixRel(suite.name, repoRoot);
      if (!samplesByFile.has(rel)) samplesByFile.set(rel, []);
      samplesByFile.get(rel).push(durationMs);
    }
    if (shardSum > 0) shardTotalsMs.push(shardSum);
  }

  const merged = { ...existingFiles };
  const slowSpecs = [];

  for (const [file, samples] of samplesByFile.entries()) {
    const med = median(samples);
    if (med === null) continue;
    const prior = merged[file];
    const smoothed = Number.isFinite(prior) && prior > 0 ? Math.round(alpha * med + (1 - alpha) * prior) : Math.round(med);
    merged[file] = smoothed;
    if (med >= slowSpecMs) {
      slowSpecs.push({ file, durationMs: Math.round(med) });
    }
  }

  slowSpecs.sort((a, b) => b.durationMs - a.durationMs || a.file.localeCompare(b.file));
  const sortedFiles = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));

  return {
    files: sortedFiles,
    measuredCount: samplesByFile.size,
    shardTotalsMs,
    slowSpecs,
  };
}

/**
 * Compute makespan skew ratio (max / mean) across parallel shards.
 */
export function computeShardSkew(shardDurationsMs, threshold = DEFAULT_SKEW_THRESHOLD) {
  const clean = (Array.isArray(shardDurationsMs) ? shardDurationsMs : []).filter((v) => Number.isFinite(v) && v > 0);
  if (clean.length <= 1) {
    return { shardCount: clean.length, minMs: clean[0] ?? 0, maxMs: clean[0] ?? 0, meanMs: clean[0] ?? 0, skewRatio: 1, needsRebalance: false };
  }
  const minMs = Math.min(...clean);
  const maxMs = Math.max(...clean);
  const meanMs = clean.reduce((a, b) => a + b, 0) / clean.length;
  const skewRatio = Number((maxMs / meanMs).toFixed(3));
  return {
    shardCount: clean.length,
    minMs: Math.round(minMs),
    maxMs: Math.round(maxMs),
    meanMs: Math.round(meanMs),
    skewRatio,
    needsRebalance: skewRatio > threshold,
  };
}

/**
 * Wald's Sequential Probability Ratio Test (SPRT, 1945) for flaky suite detection.
 *
 * H0: failure rate <= p0 (healthy suite, default 0.5%)
 * H1: failure rate >= p1 (flaky suite, default 8.0%)
 * Type I error alpha (false flake alert), Type II error beta (missed flake).
 *
 * Returns `{ verdict: 'HEALTHY' | 'FLAKY' | 'CONTINUE', llr, upperBound, lowerBound }`.
 * Purely diagnostic — never skips or suppresses a test!
 */
export function waldSprtFlakeTest({
  trials,
  failures,
  p0 = 0.005,
  p1 = 0.08,
  alpha = 0.01,
  beta = 0.05,
} = {}) {
  if (!Number.isInteger(trials) || trials < 0) {
    throw new Error(`Invalid trials: ${trials}`);
  }
  if (!Number.isInteger(failures) || failures < 0 || failures > trials) {
    throw new Error(`Invalid failures ${failures} for trials ${trials}`);
  }
  if (!(p0 > 0 && p0 < p1 && p1 < 1)) {
    throw new Error(`Invalid SPRT hypotheses: require 0 < p0 (${p0}) < p1 (${p1}) < 1`);
  }
  if (!(alpha > 0 && alpha < 0.5 && beta > 0 && beta < 0.5)) {
    throw new Error(`Invalid SPRT error rates: alpha=${alpha}, beta=${beta}`);
  }

  const upperBound = Math.log((1 - beta) / alpha);
  const lowerBound = Math.log(beta / (1 - alpha));
  const successes = trials - failures;
  const llr = failures * Math.log(p1 / p0) + successes * Math.log((1 - p1) / (1 - p0));

  let verdict = 'CONTINUE';
  if (llr >= upperBound) verdict = 'FLAKY';
  else if (llr <= lowerBound) verdict = 'HEALTHY';

  return {
    verdict,
    trials,
    failures,
    llr: Number(llr.toFixed(4)),
    upperBound: Number(upperBound.toFixed(4)),
    lowerBound: Number(lowerBound.toFixed(4)),
  };
}

function loadJsonReportsFromDir(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return [];
  const reports = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
          if (Array.isArray(parsed?.testResults)) reports.push(parsed);
        } catch {
          // ignore non-Vitest JSON files
        }
      }
    }
  };
  walk(dirPath);
  return reports;
}

function main() {
  const argv = process.argv.slice(2);
  let reportsDir = '';
  let timingsPath = path.resolve(process.cwd(), 'scripts/ci/vitest-timings.json');
  let outPath = '';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--reports-dir' && argv[i + 1]) reportsDir = argv[++i];
    else if (argv[i] === '--timings' && argv[i + 1]) timingsPath = path.resolve(argv[++i]);
    else if (argv[i] === '--out' && argv[i + 1]) outPath = path.resolve(argv[++i]);
  }

  let existing = { schemaVersion: 1, defaultMs: 2500, files: {} };
  if (fs.existsSync(timingsPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
    } catch {
      // keep default
    }
  }

  const reports = loadJsonReportsFromDir(reportsDir);
  const extracted = extractVitestTimings(reports, {
    repoRoot: process.cwd(),
    existingFiles: existing.files ?? {},
  });
  const skew = computeShardSkew(extracted.shardTotalsMs);

  const payload = {
    schemaVersion: 1,
    about: existing.about ?? 'Per-file median Vitest duration weights (ms) for Graham LPT shard balancing.',
    generatedAt: new Date().toISOString(),
    defaultMs: existing.defaultMs ?? 2500,
    files: extracted.files,
  };

  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  const summaryLines = [
    '### CI Velocity Telemetry & Graham LPT Rebalance Report',
    '',
    `- **Reports analyzed:** ${reports.length}`,
    `- **Suites measured:** ${extracted.measuredCount} (total tracked in timings map: ${Object.keys(extracted.files).length})`,
    `- **Shard makespan skew:** \`${skew.skewRatio}x\` (min \`${skew.minMs}ms\`, mean \`${skew.meanMs}ms\`, max \`${skew.maxMs}ms\`, rebalance recommended: \`${skew.needsRebalance}\`)`,
    `- **Slow specs (>= ${DEFAULT_SLOW_SPEC_MS}ms):** ${extracted.slowSpecs.length}`,
  ];
  if (extracted.slowSpecs.length > 0) {
    summaryLines.push('', '| Top Slow Specs | Duration (ms) |', '| --- | ---: |');
    for (const s of extracted.slowSpecs.slice(0, 15)) {
      summaryLines.push(`| \`${s.file}\` | ${s.durationMs} |`);
    }
  }
  console.log(summaryLines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryLines.join('\n')}\n`, 'utf8');
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main();
}
