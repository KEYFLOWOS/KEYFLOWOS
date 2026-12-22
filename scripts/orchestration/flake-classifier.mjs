#!/usr/bin/env node
/**
 * ORCH-02: Statistical Flake-Triage Classifier (Wald SPRT) & Bounded Queue Keeper.
 *
 * Theoretical foundations (100-year CS & Statistical Quality Control):
 *  - Walter A. Shewhart (1931): separating common-cause runner noise from special-cause defects.
 *  - Abraham Wald (1945): Sequential Probability Ratio Test (SPRT) for optimal flake classification
 *    under strict Type I (alpha) and Type II (beta) error bounds.
 *  - Luo et al. (2014) & Memon et al. (Google, 2017): bounded flake triage with root-cause telemetry,
 *    never hiding deterministic regressions.
 *
 * Constitutional Anti-Fake-Green Invariant (D-331):
 *  - Hard-veto list evaluated FIRST: any assertion, TypeScript, ESLint, or proof-manifest rejection
 *    fails closed as REAL_FAILURE (retryEligible: false), even if an infra signature also appears.
 *  - Narrow infra allowlist ONLY, with retry budget strictly bounded to maxRetriesPerSha <= 1.
 *
 * Zero external dependencies (D-403). Pure Node 22 ESM.
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const HARD_VETO_PATTERNS = [
  { id: 'ASSERTION_ERROR', re: /\bAssertionError\b/ },
  { id: 'NODE_ERR_ASSERTION', re: /\bERR_ASSERTION\b/ },
  { id: 'TYPESCRIPT_COMPILE_ERROR', re: /\berror TS\d{4,5}:/ },
  { id: 'PROOF_MANIFEST_REJECTED', re: /\bKF_PROOF_[A-Z0-9_]+\b/ },
  { id: 'ESLINT_VIOLATION', re: /\bESLint found too many|\d+\s+errors?,\s+\d+\s+warnings?/ },
  { id: 'SYNTAX_OR_TYPE_RUNTIME', re: /\b(?:SyntaxError|ReferenceError|PrismaClientValidationError):/ },
  { id: 'VITEST_SPEC_FAIL', re: /^\s*FAIL\s+(?:src|test)\//m },
];

export const INFRA_FLAKE_PATTERNS = [
  { id: 'GITHUB_BLOB_NOT_FOUND', re: /<Code>BlobNotFound<\/Code>|The specified blob does not exist/i },
  { id: 'RUNNER_LOST_COMMUNICATION', re: /The (?:self-hosted )?runner.*lost communication with the server/i },
  { id: 'WINDOWS_TASKKILL_ACCESS_DENIED', re: /taskkill\s+\/PID\s+\d+\s+\/T\s+\/F\s+failed.*Reason:\s*Access is denied/i },
  { id: 'GITHUB_API_5XX', re: /\bHTTP\s+(?:502|503|504)\b.*(?:Bad Gateway|Service Unavailable|Gateway Timeout)/i },
  { id: 'GITHUB_TLS_RESET', re: /\b(?:ECONNRESET|ETIMEDOUT)\b.*github\.com/i },
];

/**
 * Wald (1945) Sequential Probability Ratio Test (SPRT) for test flakiness.
 *
 * Tests H0: failure rate p <= p0 (stable test, default 0.01)
 * against H1: failure rate p >= p1 (flaky test, default 0.20)
 * with Type I error alpha (default 0.05) and Type II error beta (default 0.05).
 *
 * @param {{ runs: number, failures: number, p0?: number, p1?: number, alpha?: number, beta?: number }} params
 */
export function computeSprtVerdict({
  runs,
  failures,
  p0 = 0.01,
  p1 = 0.2,
  alpha = 0.05,
  beta = 0.05,
}) {
  if (!Number.isInteger(runs) || runs < 0) {
    throw new RangeError('computeSprtVerdict: runs must be a non-negative integer');
  }
  if (!Number.isInteger(failures) || failures < 0 || failures > runs) {
    throw new RangeError('computeSprtVerdict: failures must be between 0 and runs');
  }
  if (!(p0 > 0 && p0 < p1 && p1 < 1)) {
    throw new RangeError('computeSprtVerdict: require 0 < p0 < p1 < 1');
  }
  if (!(alpha > 0 && alpha < 0.5 && beta > 0 && beta < 0.5)) {
    throw new RangeError('computeSprtVerdict: require 0 < alpha, beta < 0.5');
  }

  const successes = runs - failures;
  const llr =
    failures * Math.log(p1 / p0) +
    successes * Math.log((1 - p1) / (1 - p0));
  const upperBound = Math.log((1 - beta) / alpha); // accept H1 (FLAKY_CONFIRMED)
  const lowerBound = Math.log(beta / (1 - alpha)); // accept H0 (STABLE_CONFIRMED)

  let verdict = 'CONTINUE_SAMPLING';
  if (llr >= upperBound) verdict = 'FLAKY_CONFIRMED';
  else if (llr <= lowerBound) verdict = 'STABLE_CONFIRMED';

  return {
    verdict,
    llr: Number(llr.toFixed(4)),
    upperBound: Number(upperBound.toFixed(4)),
    lowerBound: Number(lowerBound.toFixed(4)),
    observedFailureRate: runs > 0 ? Number((failures / runs).toFixed(4)) : 0,
  };
}

/**
 * Classify a CI failure log using fail-closed Shewhart SPC separation.
 * Any hard-veto defect signature immediately overrides all infra patterns.
 *
 * @param {string} logText
 */
export function classifyFailureLog(logText) {
  const text = typeof logText === 'string' ? logText : '';
  const vetoMatches = HARD_VETO_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.id);
  const infraMatches = INFRA_FLAKE_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.id);

  if (vetoMatches.length > 0) {
    return {
      classification: 'REAL_FAILURE',
      retryEligible: false,
      vetoMatches,
      infraMatches,
      reason: `Hard-veto defect signature(s) present: ${vetoMatches.join(', ')}`,
    };
  }

  if (infraMatches.length > 0) {
    return {
      classification: 'INFRA_FLAKE',
      retryEligible: true,
      vetoMatches: [],
      infraMatches,
      reason: `Matched narrow runner-infrastructure signature(s): ${infraMatches.join(', ')}`,
    };
  }

  return {
    classification: 'UNKNOWN_FAILURE',
    retryEligible: false,
    vetoMatches: [],
    infraMatches: [],
    reason: 'No known runner-infrastructure signature matched; failing closed',
  };
}

/**
 * Enforce strict per-SHA retry budget (D-331: maxRetriesPerSha <= 1).
 *
 * @param {{ logText: string, attemptsOnSha: number, maxRetriesPerSha?: number }} input
 */
export function evaluateRetryDecision({ logText, attemptsOnSha, maxRetriesPerSha = 1 }) {
  const boundedMax = Math.min(Math.max(0, Number(maxRetriesPerSha)), 1);
  const triage = classifyFailureLog(logText);

  if (!triage.retryEligible) {
    return { allow: false, reason: triage.reason, triage };
  }
  if (!Number.isInteger(attemptsOnSha) || attemptsOnSha < 0 || attemptsOnSha >= boundedMax) {
    return {
      allow: false,
      reason: `RETRY_BUDGET_EXHAUSTED (attemptsOnSha=${attemptsOnSha}, max=${boundedMax})`,
      triage,
    };
  }
  return {
    allow: true,
    reason: `Approved single infra-flake retry (${triage.infraMatches.join(', ')})`,
    triage,
  };
}

/**
 * Identify CLEAN open PRs that were innocently ejected from the merge queue
 * (e.g. sibling batch failure) and have zero failed checks and no hold label.
 *
 * @param {Array<{ number: number, title?: string, state?: string, isDraft?: boolean, mergeStateStatus?: string, autoMergeRequest?: unknown, labels?: Array<{ name: string }>, statusCheckRollup?: Array<{ status?: string, conclusion?: string }> }>} prs
 */
export function findEjectedCleanPrs(prs) {
  const out = [];
  for (const pr of prs || []) {
    if (!pr || String(pr.state || 'OPEN').toUpperCase() !== 'OPEN') continue;
    if (pr.isDraft) continue;
    if (pr.mergeStateStatus !== 'CLEAN') continue;
    if (pr.autoMergeRequest) continue;

    const labels = (pr.labels || []).map((l) => String(l?.name || '').toLowerCase());
    if (labels.includes('hold-for-audit') || labels.includes('do-not-merge')) continue;

    const checks = pr.statusCheckRollup || [];
    const hasPending = checks.some((c) => c.status && c.status !== 'COMPLETED');
    const hasFailure = checks.some(
      (c) =>
        c.status === 'COMPLETED' &&
        c.conclusion !== 'SUCCESS' &&
        c.conclusion !== 'SKIPPED' &&
        c.conclusion !== 'NEUTRAL',
    );
    if (checks.length === 0 || hasPending || hasFailure) continue;

    out.push({ number: pr.number, title: pr.title || '', passedChecks: checks.length });
  }
  return out;
}

function runCli() {
  const args = process.argv.slice(2);
  const dryRun = !args.includes('--apply');
  const raw = execFileSync(
    'gh',
    [
      'pr',
      'list',
      '--state',
      'open',
      '--limit',
      '100',
      '--json',
      'number,title,state,isDraft,mergeStateStatus,autoMergeRequest,labels,statusCheckRollup',
    ],
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
  );
  const prs = JSON.parse(raw);
  const ejected = findEjectedCleanPrs(prs);

  const lines = [
    `## ORCH-02 Queue Keeper Report (${dryRun ? 'DRY-RUN' : 'APPLY'})`,
    '',
    `- **Open PRs scanned:** ${prs.length}`,
    `- **Ejected CLEAN PRs eligible to re-arm:** ${ejected.length}`,
  ];
  for (const e of ejected) {
    lines.push(`  - PR #${e.number} (${e.passedChecks} checks green): ${e.title.slice(0, 72)}`);
  }
  process.stdout.write(lines.join('\n') + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
