#!/usr/bin/env node
/**
 * IMMUNE-OS-01 — Closed-Loop MAPE-K Self-Healing, Auto-Correcting & Never-Regress Engine.
 *
 * Primary R&D Foundations (2003–2026):
 *  - Kephart & Chess (IBM Research, IEEE Computer 2003): MAPE-K Autonomic Loop
 *    (Monitor -> Analyze -> Plan -> Execute over shared Knowledge).
 *  - Self-Healing Software Systems (arXiv:2504.20093): separation of Tier-0 mechanical
 *    recovery, Tier-1 verify-gated source repair PRs, and Tier-2 human-only decisions.
 *  - Protocol-Driven Development (arXiv:2605.12981) & Verify-Gated Completion as Admission
 *    Control (arXiv:2605.17998): no self-certification, never push direct to main.
 *  - Rethinking Self-Repair in Code-as-Policy Agents (arXiv:2611.06863): mandatory
 *    3-strike circuit breaker preventing unbounded automated repair thrashing.
 *  - Building Evolutionary Architectures (Ford, Parsons, Kua, Sadalage): auto-tightening
 *    monotonic architectural fitness functions so debt ceilings can ONLY move down.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const MAX_AUTO_REPAIR_STRIKES = 3;

export const IMMUNE_TIERS = Object.freeze({
  TIER_0_AUTO_HEAL: 'TIER_0_AUTO_HEAL',
  TIER_1_VERIFY_GATED_PR: 'TIER_1_VERIFY_GATED_PR',
  TIER_2_HUMAN_FENCE: 'TIER_2_HUMAN_FENCE',
});

export const INCIDENT_CATALOG = Object.freeze({
  'SIG-ZOMBIE-RUN': {
    defaultTier: IMMUNE_TIERS.TIER_0_AUTO_HEAL,
    actuator: 'reap-superseded-merge-group-runs',
    requiresIndependentReview: false,
    description: 'Superseded merge_group workflow run consuming CI concurrency.',
  },
  'SIG-STATE-STALE': {
    defaultTier: IMMUNE_TIERS.TIER_0_AUTO_HEAL,
    actuator: 'open-os-heartbeat-sync-pr',
    requiresIndependentReview: false,
    description: 'Living OS STATE.md or CANONICAL-STATE.md exceeded freshness threshold.',
  },
  'SIG-RATCHET-TIGHTEN': {
    defaultTier: IMMUNE_TIERS.TIER_0_AUTO_HEAL,
    actuator: 'open-monotonic-ratchet-lock-pr',
    requiresIndependentReview: false,
    description: 'Debt metric fell below ceiling (or floor rose); lock irreversible lower ceiling.',
  },
  'SIG-LEASE-EXPIRED': {
    defaultTier: IMMUNE_TIERS.TIER_0_AUTO_HEAL,
    actuator: 'prune-expired-file-leases',
    requiresIndependentReview: false,
    description: 'Expired multi-chat file lease cleaned deterministically.',
  },
  'SIG-SECRET-RANGE': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'draft-fix-pr-with-negative-control',
    requiresIndependentReview: true,
    description: 'Secret-scan commit range preflight failure in CI workflow.',
  },
  'SIG-GRAPHQL-LIMIT': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'draft-fix-pr-with-negative-control',
    requiresIndependentReview: true,
    description: 'GitHub GraphQL gateway timeout / 502 from oversized query.',
  },
  'SIG-E2E-5XX': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'draft-fix-pr-with-negative-control',
    requiresIndependentReview: true,
    description: 'Live E2E journey recorded HTTP 5xx server response.',
  },
  'SIG-LEDGER-DRIFT': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'block-pr-and-open-incident',
    requiresIndependentReview: true,
    description: 'Monotonic shrink/grow ledger moved in forbidden direction.',
  },
  'SIG-RD-NO-DOSSIER': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'block-pr-require-t5-dossier',
    requiresIndependentReview: true,
    description: 'PR claimed R&D without a passing RD-GATE-01 >= T5 dossier.',
  },
  'SIG-CONSTITUTION-UNREGISTERED': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'block-pr-require-constitution-registration',
    requiresIndependentReview: true,
    description: 'Net-new module, controller, or Prisma model lacks governance/test registration.',
  },
  'SIG-FILE-LEASE-COLLISION': {
    defaultTier: IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    actuator: 'block-pr-notify-conflicting-lane',
    requiresIndependentReview: true,
    description: 'Concurrent agent lane attempted to edit a file under active TTL lease.',
  },
  'SIG-PROD-DEPLOY': {
    defaultTier: IMMUNE_TIERS.TIER_2_HUMAN_FENCE,
    actuator: 'escalate-owner-d239',
    requiresIndependentReview: true,
    description: 'Production deployment or VPS mutation (strictly human-only per D-239/D-240).',
  },
  'SIG-SECURITY-RELAXATION': {
    defaultTier: IMMUNE_TIERS.TIER_2_HUMAN_FENCE,
    actuator: 'hard-stop-d331-owner-ruling-required',
    requiresIndependentReview: true,
    description: 'Attempt to weaken security/RLS/constitution gate or OQ-5 crypto guard.',
  },
  'SIG-DESTRUCTIVE-SCHEMA': {
    defaultTier: IMMUNE_TIERS.TIER_2_HUMAN_FENCE,
    actuator: 'hard-stop-owner-approval-required',
    requiresIndependentReview: true,
    description: 'Destructive database migration or column/table drop.',
  },
});

/**
 * Plan bounded immune remediation for a classified incident signature.
 *
 * Non-negotiable safety invariants:
 *  - `directPushToMain` is ALWAYS `false` (all repo edits go through PR + CI).
 *  - `allowGateWeakening` is ALWAYS `false` (D-331).
 *  - Unknown signatures fail closed to `TIER_2_HUMAN_FENCE`.
 *  - `consecutiveFailures >= MAX_AUTO_REPAIR_STRIKES` (3) trips the circuit breaker
 *    to `TIER_2_HUMAN_FENCE` (arXiv:2611.06863).
 *
 * @param {{ signature: string, consecutiveFailures?: number, context?: Record<string, unknown> }} input
 */
export function planImmuneRemediation({
  signature,
  consecutiveFailures = 0,
  context = {},
}) {
  const strikes = Math.max(0, Math.floor(Number(consecutiveFailures) || 0));
  const spec = INCIDENT_CATALOG[signature];

  if (!spec) {
    return {
      signature: String(signature || 'SIG-UNKNOWN'),
      tier: IMMUNE_TIERS.TIER_2_HUMAN_FENCE,
      circuitBreakerTripped: false,
      actuator: 'escalate-unknown-signature',
      directPushToMain: false,
      allowGateWeakening: false,
      requiresNegativeControlTest: true,
      requiresIndependentReview: true,
      reason: `Unknown incident signature '${signature}'; failing closed to human escalation.`,
      context,
    };
  }

  if (strikes >= MAX_AUTO_REPAIR_STRIKES && spec.defaultTier !== IMMUNE_TIERS.TIER_2_HUMAN_FENCE) {
    return {
      signature,
      tier: IMMUNE_TIERS.TIER_2_HUMAN_FENCE,
      circuitBreakerTripped: true,
      actuator: 'circuit-breaker-escalate-issue-273',
      directPushToMain: false,
      allowGateWeakening: false,
      requiresNegativeControlTest: true,
      requiresIndependentReview: true,
      reason: `3-strike repair circuit breaker tripped (${strikes} >= ${MAX_AUTO_REPAIR_STRIKES}) on ${signature}; stopping autonomous retries and escalating to owner / #273.`,
      context,
    };
  }

  return {
    signature,
    tier: spec.defaultTier,
    circuitBreakerTripped: false,
    actuator: spec.actuator,
    directPushToMain: false,
    allowGateWeakening: false,
    requiresNegativeControlTest: spec.defaultTier === IMMUNE_TIERS.TIER_1_VERIFY_GATED_PR,
    requiresIndependentReview: spec.requiresIndependentReview,
    reason: spec.description,
    context,
  };
}

/**
 * Compute monotonic ratchet tightening deltas and fail-closed regression alerts.
 * Whenever any shrink debt drops or grow floor rises, emits an irreversible TIGHTEN_LOCK.
 *
 * @param {{
 *   baselineLedgers: Array<{ name: string, direction: 'shrink'|'grow'|'fixed', value: number, frozen?: boolean }>,
 *   liveLedgers: Array<{ name: string, direction: 'shrink'|'grow'|'fixed', value: number }>
 * }} input
 */
export function planMonotonicRatchetTightening({ baselineLedgers, liveLedgers }) {
  const liveByName = new Map((liveLedgers || []).map((l) => [l.name, l]));
  const regressions = [];
  const tightenLocks = [];

  for (const base of baselineLedgers || []) {
    const live = liveByName.get(base.name);
    if (!live) continue;

    if (base.direction === 'shrink') {
      if (live.value > base.value) {
        regressions.push({ name: base.name, direction: 'shrink', baseline: base.value, live: live.value });
      } else if (live.value < base.value) {
        tightenLocks.push({
          name: base.name,
          direction: 'shrink',
          previousCeiling: base.value,
          newLockedCeiling: live.value,
          improvement: base.value - live.value,
          action: 'TIGHTEN_LOCK',
        });
      }
    } else if (base.direction === 'grow') {
      if (live.value < base.value) {
        regressions.push({ name: base.name, direction: 'grow', baseline: base.value, live: live.value });
      } else if (live.value > base.value) {
        tightenLocks.push({
          name: base.name,
          direction: 'grow',
          previousFloor: base.value,
          newLockedFloor: live.value,
          improvement: live.value - base.value,
          action: 'TIGHTEN_LOCK',
        });
      }
    } else if (base.direction === 'fixed' && !base.frozen && live.value !== base.value) {
      regressions.push({ name: base.name, direction: 'fixed', baseline: base.value, live: live.value });
    }
  }

  return {
    ok: regressions.length === 0,
    regressions,
    tightenLocks,
  };
}

const FIX_PR_TITLE_RE = /^fix(?:\([^)]+\))?:/i;
const RUNTIME_OR_WORKFLOW_RE = /^(?:apps|packages|scripts|\.github\/workflows)\//;
const TEST_OR_SPEC_RE = /(?:^|\/)(?:__tests__|tests?|e2e)\/.*\.(?:[cm]?[jt]sx?|py)$|\.(?:spec|test)\.(?:[cm]?[jt]sx?|py)$|_test\.py$|test_[^/]+\.py$/;

/**
 * Incident-to-Invariant PR Rule (IMMUNE-OS-01 Layer 5 Knowledge):
 * Every `fix:` PR modifying runtime code or CI workflows MUST also touch at least one
 * regression/negative-control test file so the fixed bug class can never return silently.
 *
 * @param {{ prTitle: string, changedFiles: string[] }} input
 */
export function evaluateIncidentToInvariantPr({ prTitle, changedFiles }) {
  const title = String(prTitle || '').trim();
  const files = (changedFiles || []).map((f) => String(f || '').trim()).filter(Boolean);

  if (!FIX_PR_TITLE_RE.test(title)) {
    return {
      ok: true,
      applicable: false,
      reason: 'Non-fix PR; Incident-to-Invariant regression test mandate not triggered.',
    };
  }

  const touchedRuntimeOrCi = files.filter((f) => RUNTIME_OR_WORKFLOW_RE.test(f) && !TEST_OR_SPEC_RE.test(f));
  if (touchedRuntimeOrCi.length === 0) {
    return {
      ok: true,
      applicable: false,
      reason: 'Doc/test-only fix PR; no runtime or workflow code modified.',
    };
  }

  const touchedTests = files.filter((f) => TEST_OR_SPEC_RE.test(f));
  if (touchedTests.length === 0) {
    return {
      ok: false,
      applicable: true,
      touchedRuntimeOrCi,
      touchedTests: [],
      reason:
        'IMMUNE_INCIDENT_TO_INVARIANT_MISSING_TEST: `fix:` PR modifies runtime/CI code without adding or updating a regression/negative-control test (*.spec.* / *.test.*).',
    };
  }

  return {
    ok: true,
    applicable: true,
    touchedRuntimeOrCi,
    touchedTests,
    reason: `Incident-to-Invariant satisfied (${touchedTests.length} test/spec file(s) updated alongside ${touchedRuntimeOrCi.length} runtime/CI file(s)).`,
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const prTitle = getArg('--pr-title') || process.env.PR_TITLE || '';
  const baseRef = getArg('--base') || 'origin/main';
  const headRef = getArg('--head') || 'HEAD';

  let changedFiles = [];
  const filesArg = getArg('--files');
  if (filesArg) {
    changedFiles = filesArg.split(',').map((s) => s.trim()).filter(Boolean);
  } else {
    const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...${headRef}`], {
      encoding: 'utf8',
    });
    changedFiles = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }

  const res = evaluateIncidentToInvariantPr({ prTitle, changedFiles });
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  if (!res.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
