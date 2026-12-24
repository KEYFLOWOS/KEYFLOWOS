// SE-03 (Engine 2 — P1): Autonomous Issue, Error, Flag & Predictive Risk Intelligence Engine.
// Pure Node 22 ESM, zero third-party dependencies (D-403), fixed-point integer RPN math (LC-D40a).
//
// Extends existing KEYFLOWOS seams without duplication:
//   - scripts/os/ledger-sizes.mjs (all 90+ shrink/fixed/grow gate ledgers)
//   - scripts/ci/module-dag-lib.mjs (Tarjan SCC, forwardRefs, blast radius)
//   - scripts/agent-memory/lib.mjs & git.mjs (offline git churn, fix density, co-change)

import fs from 'node:fs';
import path from 'node:path';
import { computeBlastRadius, scanNestModulesGraph } from './module-dag-lib.mjs';
import { measure as measureLedgers } from '../os/ledger-sizes.mjs';
import { computeHotspots } from '../agent-memory/lib.mjs';
import { historyNumstat } from '../agent-memory/git.mjs';

export const ISSUE_INTELLIGENCE_SCHEMA = 'keyflowos.issue-intelligence.v1';

export const SEVERITY_WEIGHTS = Object.freeze({
  SECURITY_TENANT_MONEY: 100,
  RUNTIME_CRASH_SWALLOWED_ROUTE: 50,
  TYPE_BOUNDARY_CYCLE_MONOLITH: 20,
  HYGIENE_STYLE_TEST: 5,
});

export const EXPOSURE_WEIGHTS = Object.freeze({
  TEST_OR_DEV: 1,
  INTERNAL_JOB: 2,
  AUTH_PROD_ROUTE: 4,
  PUBLIC_PAYMENT_OR_ACTIVE_ERROR: 8,
});

export const RECURRENCE_WEIGHTS = Object.freeze({
  STATIC_ONLY: 1,
  GIT_FIX_RECURRING: 2,
  ACTIVE_RUNTIME: 4,
});

/**
 * Pure fixed-point integer Risk Priority Number (0..10000).
 * RPN = severityWeight * blastRadiusFactor * runtimeExposure * recurrenceRate (capped at 10000).
 */
export function computeIssueRpn({
  severityWeight,
  blastRadiusFactor = 1,
  runtimeExposure = 1,
  recurrenceRate = 1,
}) {
  const s = Math.max(0, Math.round(severityWeight));
  const b = Math.max(1, Math.min(11, Math.round(blastRadiusFactor)));
  const e = Math.max(1, Math.min(8, Math.round(runtimeExposure)));
  const r = Math.max(1, Math.min(4, Math.round(recurrenceRate)));
  return Math.min(10000, s * b * e * r);
}

export function bucketForRpn(rpn) {
  if (rpn >= 1600) return 'P0_CRITICAL';
  if (rpn >= 400) return 'P1_MATERIAL';
  if (rpn >= 80) return 'P2_HYGIENE';
  return 'P3_NOISE';
}

/**
 * Normalizes a single issue/flag input and computes its exact RPN + materiality bucket.
 */
export function normalizeSystemIssue(raw) {
  const count = Math.max(1, Math.round(raw.count ?? 1));
  const unitRpn = computeIssueRpn({
    severityWeight: raw.severityWeight,
    blastRadiusFactor: raw.blastRadiusFactor ?? 1,
    runtimeExposure: raw.runtimeExposure ?? 1,
    recurrenceRate: raw.recurrenceRate ?? 1,
  });
  const totalRiskPoints = unitRpn * count;
  return {
    id: String(raw.id),
    source: raw.source ?? 'static',
    category: raw.category ?? 'general',
    title: String(raw.title ?? raw.id),
    target: String(raw.target ?? ''),
    count,
    unitRpn,
    totalRiskPoints,
    bucket: bucketForRpn(unitRpn),
    remediationMode: raw.remediationMode ?? 'BOUNDED_AGENT_PACKET',
    confidenceBasis: raw.confidenceBasis ?? 'DETERMINISTIC_STATIC_SCAN',
    knownBlindSpots: raw.knownBlindSpots ?? 'Static count only; runtime hit frequency requires telemetry feed (SE-04).',
  };
}

/**
 * Computes live Pareto materiality: what % of issues account for what % of total systemic risk?
 */
export function summarizeParetoMateriality(issues) {
  const buckets = {
    P0_CRITICAL: { issueRecords: 0, itemCount: 0, riskPoints: 0 },
    P1_MATERIAL: { issueRecords: 0, itemCount: 0, riskPoints: 0 },
    P2_HYGIENE: { issueRecords: 0, itemCount: 0, riskPoints: 0 },
    P3_NOISE: { issueRecords: 0, itemCount: 0, riskPoints: 0 },
  };

  let totalItemCount = 0;
  let totalRiskPoints = 0;

  for (const issue of issues) {
    const b = buckets[issue.bucket] ?? buckets.P3_NOISE;
    b.issueRecords += 1;
    b.itemCount += issue.count;
    b.riskPoints += issue.totalRiskPoints;
    totalItemCount += issue.count;
    totalRiskPoints += issue.totalRiskPoints;
  }

  const materialItems = buckets.P0_CRITICAL.itemCount + buckets.P1_MATERIAL.itemCount;
  const materialRisk = buckets.P0_CRITICAL.riskPoints + buckets.P1_MATERIAL.riskPoints;
  const materialCountBps = totalItemCount > 0 ? Math.round((materialItems * 10000) / totalItemCount) : 0;
  const materialRiskBps = totalRiskPoints > 0 ? Math.round((materialRisk * 10000) / totalRiskPoints) : 0;

  return {
    totalIssueRecords: issues.length,
    totalItemCount,
    totalRiskPoints,
    materialItemCount: materialItems,
    materialCountPct: Number((materialCountBps / 100).toFixed(1)),
    materialRiskPct: Number((materialRiskBps / 100).toFixed(1)),
    buckets,
  };
}

/**
 * Maps each decreasing ledger from scripts/os/ledger-sizes.mjs into its calibrated RPN classification.
 */
function classifyLedgerToIssue(entry) {
  const name = entry.name;
  let severityWeight = SEVERITY_WEIGHTS.HYGIENE_STYLE_TEST;
  let runtimeExposure = EXPOSURE_WEIGHTS.INTERNAL_JOB;
  let blastRadiusFactor = 2;
  let recurrenceRate = RECURRENCE_WEIGHTS.STATIC_ONLY;
  let remediationMode = 'BOUNDED_AGENT_PACKET';
  let category = 'hygiene';

  if (
    name.startsWith('tenant.') ||
    name.startsWith('security.') ||
    name.startsWith('crypto.') ||
    name.startsWith('auth.')
  ) {
    severityWeight = SEVERITY_WEIGHTS.SECURITY_TENANT_MONEY;
    runtimeExposure = EXPOSURE_WEIGHTS.PUBLIC_PAYMENT_OR_ACTIVE_ERROR;
    blastRadiusFactor = 4;
    remediationMode = name.includes('public_') ? 'HUMAN_DECISION_REQUIRED' : 'BOUNDED_AGENT_PACKET';
    category = 'security-and-tenant';
  } else if (
    name.startsWith('commerce.') ||
    name.startsWith('billing.') ||
    name.startsWith('trpc.') ||
    name.startsWith('routes.')
  ) {
    severityWeight = SEVERITY_WEIGHTS.RUNTIME_CRASH_SWALLOWED_ROUTE;
    runtimeExposure = EXPOSURE_WEIGHTS.AUTH_PROD_ROUTE;
    blastRadiusFactor = 3;
    category = 'commerce-and-routes';
  } else if (name.includes('bare_catches')) {
    severityWeight = SEVERITY_WEIGHTS.RUNTIME_CRASH_SWALLOWED_ROUTE;
    runtimeExposure = EXPOSURE_WEIGHTS.AUTH_PROD_ROUTE;
    blastRadiusFactor = 2;
    recurrenceRate = RECURRENCE_WEIGHTS.GIT_FIX_RECURRING;
    remediationMode = 'DETERMINISTIC_CODEMOD';
    category = 'error-handling';
  } else if (name.startsWith('arch.') || name.includes('god_files')) {
    severityWeight = SEVERITY_WEIGHTS.TYPE_BOUNDARY_CYCLE_MONOLITH;
    runtimeExposure = EXPOSURE_WEIGHTS.AUTH_PROD_ROUTE;
    blastRadiusFactor = 5;
    recurrenceRate = RECURRENCE_WEIGHTS.GIT_FIX_RECURRING;
    remediationMode = 'ARCHITECTURAL_SPLIT';
    category = 'architecture-dag-monolith';
  } else if (name.includes('playwright') || name.includes('settle') || name.includes('wait_for_timeout') || name.includes('shard_non_passed')) {
    severityWeight = SEVERITY_WEIGHTS.TYPE_BOUNDARY_CYCLE_MONOLITH;
    runtimeExposure = EXPOSURE_WEIGHTS.TEST_OR_DEV;
    blastRadiusFactor = 2;
    remediationMode = 'DETERMINISTIC_CODEMOD';
    category = 'verification-determinism';
  } else if (name === 'lint.server_max_warnings' || name === 'lint.web_max_warnings') {
    severityWeight = SEVERITY_WEIGHTS.TYPE_BOUNDARY_CYCLE_MONOLITH;
    runtimeExposure = EXPOSURE_WEIGHTS.AUTH_PROD_ROUTE;
    blastRadiusFactor = 2;
    remediationMode = 'DETERMINISTIC_CODEMOD';
    category = 'static-typing';
  } else if (name === 'lint.server_test_max_warnings') {
    severityWeight = SEVERITY_WEIGHTS.HYGIENE_STYLE_TEST;
    runtimeExposure = EXPOSURE_WEIGHTS.TEST_OR_DEV;
    blastRadiusFactor = 1;
    remediationMode = 'DETERMINISTIC_CODEMOD';
    category = 'test-hygiene';
  }

  return normalizeSystemIssue({
    id: `LEDGER:${name}`,
    source: 'gate-ledger',
    category,
    title: `${name} (${entry.file})`,
    target: entry.file,
    count: entry.value,
    severityWeight,
    blastRadiusFactor,
    runtimeExposure,
    recurrenceRate,
    remediationMode,
    confidenceBasis: 'EXACT_GATE_LEDGER_PARSE',
  });
}

/**
 * Deterministic 8-feature Nagappan-Ball (ICSE 2005) + Tornhill behavioral predictive risk score (0..1000).
 */
export function computePredictiveRiskForFile(features) {
  const loc = Math.max(1, features.lineCount ?? 1);
  const commits = Math.max(0, features.commits ?? 0);
  const churn = Math.max(0, features.churn ?? 0);
  const fixCommits = Math.max(0, features.fixCommits ?? 0);
  const inCyclicScc = Boolean(features.inCyclicScc);
  const forwardRefs = Math.max(0, features.forwardRefs ?? 0);
  const explicitAnyCount = Math.max(0, features.explicitAnyCount ?? 0);
  const swallowedCatchCount = Math.max(0, features.swallowedCatchCount ?? 0);
  const coChangePartners = Math.max(0, features.coChangePartners ?? 0);
  const hasSiblingSpec = Boolean(features.hasSiblingSpec);

  // 8 calibrated sub-scores summing to max 1000 (pure integer math)
  const relativeChurnScore = Math.min(200, Math.round((churn * 25) / Math.max(loc, 50)));
  const fixDensityScore =
    commits > 0 ? Math.min(200, Math.round((fixCommits * 200) / commits)) : 0;
  const sizeScore = Math.min(150, Math.round((loc * 75) / 600));
  const sccCouplingScore = Math.min(150, (inCyclicScc ? 80 : 0) + forwardRefs * 15);
  const explicitAnyScore = Math.min(100, Math.round((explicitAnyCount * 1000) / Math.max(loc, 100)));
  const swallowedCatchScore = Math.min(100, swallowedCatchCount * 25);
  const coChangeScore = Math.min(60, coChangePartners * 6);
  const testGapScore = hasSiblingSpec ? 0 : 40;

  const score = Math.min(
    1000,
    relativeChurnScore +
      fixDensityScore +
      sizeScore +
      sccCouplingScore +
      explicitAnyScore +
      swallowedCatchScore +
      coChangeScore +
      testGapScore,
  );

  return {
    score,
    riskBand: score >= 650 ? 'CRITICAL_HOTSPOT' : score >= 450 ? 'ELEVATED_HOTSPOT' : score >= 250 ? 'WATCH' : 'LOW',
    breakdown: {
      relativeChurnScore,
      fixDensityScore,
      sizeScore,
      sccCouplingScore,
      explicitAnyScore,
      swallowedCatchScore,
      coChangeScore,
      testGapScore,
    },
  };
}

/**
 * Detects ratchets with >= minSlackPct un-tightened slack so progress is locked monotonically.
 */
export function detectRatchetSlack(comparisons, minSlackPct = 5) {
  const findings = [];
  for (const row of comparisons) {
    const ceiling = Number(row.ceiling);
    const live = Number(row.live);
    if (!Number.isFinite(ceiling) || !Number.isFinite(live) || ceiling <= 0) continue;
    const slack = ceiling - live;
    if (slack <= 0) continue;
    const slackPct = Number(((slack * 100) / ceiling).toFixed(1));
    if (slackPct >= minSlackPct) {
      findings.push({
        name: row.name,
        ceiling,
        live,
        slack,
        slackPct,
        action: 'TIGHTEN_RECOMMENDED',
      });
    }
  }
  return findings.sort((a, b) => b.slackPct - a.slackPct || a.name.localeCompare(b.name));
}

function countLines(src) {
  if (!src) return 0;
  let n = 1;
  for (let i = 0; i < src.length; i += 1) {
    if (src.charCodeAt(i) === 10) n += 1;
  }
  return src.endsWith('\n') ? n - 1 : n;
}

function quickStaticSmellCounts(src) {
  const anyMatches = src.match(/(?::\s*any\b|\bas\s+any\b)/g);
  const catchMatches = src.match(/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g);
  const frefMatches = src.match(/\bforwardRef\s*\(/g);
  return {
    explicitAnyCount: anyMatches ? anyMatches.length : 0,
    swallowedCatchCount: catchMatches ? catchMatches.length : 0,
    forwardRefs: frefMatches ? frefMatches.length : 0,
  };
}

/**
 * Compiles the full Engine 2 Issue & Predictive Risk Intelligence Ledger over the repository.
 */
export function compileIssueIntelligence(rootDir, options = {}) {
  const topN = options.topN ?? 25;
  const ledgerRun = measureLedgers((rel) => {
    const abs = path.join(rootDir, rel);
    return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  });
  if (ledgerRun.results.length === 0) {
    throw new Error(`measureLedgers returned 0 ledgers (errors: ${ledgerRun.errors.slice(0, 3).join('; ')})`);
  }
  const moduleDag = scanNestModulesGraph(rootDir);

  // 1. Normalize all non-zero decreasing ledgers into unified SystemIssues
  const issues = [];
  for (const entry of ledgerRun.results) {
    if (entry.direction === 'shrink' && entry.value > 0) {
      issues.push(classifyLedgerToIssue(entry));
    }
  }

  // Sort deterministically by highest unitRpn, then highest totalRiskPoints, then id
  issues.sort(
    (a, b) =>
      b.unitRpn - a.unitRpn ||
      b.totalRiskPoints - a.totalRiskPoints ||
      a.id.localeCompare(b.id),
  );

  const pareto = summarizeParetoMateriality(issues);

  // 2. Compute 8-feature Nagappan-Ball Predictive Risk Scores over git hotspots
  let hotspotFiles = [];
  try {
    const commits = historyNumstat(rootDir, options.gitRef ?? 'HEAD');
    const report = computeHotspots(commits);
    hotspotFiles = report.files.slice(0, 120);
  } catch {
    hotspotFiles = [];
  }

  const cyclicModules = new Set();
  for (const scc of moduleDag.cyclicSccs ?? []) {
    for (const m of scc) cyclicModules.add(m);
  }

  const predictedHotspots = [];
  for (const hf of hotspotFiles) {
    const rel = hf.path;
    if (!rel.startsWith('apps/') && !rel.startsWith('packages/')) continue;
    if (!/\.(ts|tsx)$/.test(rel) || /(\.spec\.|\.test\.|\.d\.ts$)/.test(rel)) continue;
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;

    const src = fs.readFileSync(abs, 'utf8');
    const lineCount = countLines(src);
    const smells = quickStaticSmellCounts(src);
    const modName = rel.startsWith('apps/server/src/modules/') ? rel.split('/')[4] : null;
    const inCyclicScc = modName ? cyclicModules.has(modName) : false;

    const baseNoExt = rel.replace(/\.[^.]+$/, '');
    const hasSiblingSpec =
      fs.existsSync(path.join(rootDir, `${baseNoExt}.spec.ts`)) ||
      fs.existsSync(path.join(rootDir, `${baseNoExt}.test.ts`)) ||
      fs.existsSync(path.join(rootDir, `${baseNoExt}.spec.tsx`));

    const risk = computePredictiveRiskForFile({
      lineCount,
      commits: hf.commits,
      churn: hf.churn,
      fixCommits: hf.fix_commits,
      inCyclicScc,
      forwardRefs: smells.forwardRefs,
      explicitAnyCount: smells.explicitAnyCount,
      swallowedCatchCount: smells.swallowedCatchCount,
      coChangePartners: Array.isArray(hf.co_changed) ? hf.co_changed.length : 0,
      hasSiblingSpec,
    });

    let transitiveDependents = 0;
    if (modName && Object.prototype.hasOwnProperty.call(moduleDag.adjacency, modName)) {
      transitiveDependents = computeBlastRadius(moduleDag, modName).transitiveDependentCount;
    }

    predictedHotspots.push({
      path: rel,
      predictiveRiskScore: risk.score,
      riskBand: risk.riskBand,
      lineCount,
      commits: hf.commits,
      fixCommits: hf.fix_commits,
      churn: hf.churn,
      inCyclicScc,
      transitiveDependents,
      explicitAnyCount: smells.explicitAnyCount,
      swallowedCatchCount: smells.swallowedCatchCount,
      hasSiblingSpec,
      breakdown: risk.breakdown,
    });
  }

  predictedHotspots.sort(
    (a, b) =>
      b.predictiveRiskScore - a.predictiveRiskScore ||
      b.fixCommits - a.fixCommits ||
      a.path.localeCompare(b.path),
  );

  // 3. Detect un-tightened ratchet slack across known baselines
  const byName = new Map(ledgerRun.results.map((r) => [r.name, r.value]));
  const slackFindings = detectRatchetSlack([
    { name: 'arch.scc_max_size', ceiling: byName.get('arch.scc_max_size') ?? 0, live: moduleDag.maxSccSize },
    {
      name: 'arch.bidirectional_pairs',
      ceiling: byName.get('arch.bidirectional_pairs') ?? 0,
      live: moduleDag.bidirectionalPairCount,
    },
    {
      name: 'arch.forward_ref_count',
      ceiling: byName.get('arch.forward_ref_count') ?? 0,
      live: moduleDag.forwardRefCount,
    },
  ]);

  return {
    schema: ISSUE_INTELLIGENCE_SCHEMA,
    version: '1.0.0',
    generator: 'scripts/ci/issue-intelligence.mjs',
    paretoMateriality: pareto,
    ratchetSlackFindings: slackFindings,
    topMaterialIssues: issues.slice(0, topN),
    predictedHotspots: predictedHotspots.slice(0, topN),
    allIssueCount: issues.length,
  };
}
