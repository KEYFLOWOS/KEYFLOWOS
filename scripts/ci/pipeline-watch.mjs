#!/usr/bin/env node
/**
 * RND-F Packet 1 — PIPELINE-WATCHDOG (FU-L-089 / PIPE-NEW-1, D-331, D-332, D-378, D-391, D-392, D-24).
 *
 * Pure read-only findings engine + CLI/Actions runner that detects silent CI pipeline stalls:
 *   W1 — Open PRs into `main` (drafts included) whose required GitHub Actions (app id 15368)
 *        checks are late (>= 15 min) or missing (>= 45 min), distinguishing merge-conflict,
 *        skip-ci, awaiting-approval, and queued/late states; head age uses first-seen state
 *        (never commit date) and self-clears when runs arrive.
 *   W2 — Open `main-red` issue while `main`'s newest `ci-cd.yml` push run is green (`stale-main-red`).
 *   W3 — Ruleset required contexts not produced by any job in required workflow files
 *        (`orphan-required-context`) or required workflows restricted by `paths`/`paths-ignore`
 *        or `branches` excluding `main` (`filtered-required-workflow`).
 *   W4 — High or critical dependency advisories on any tracked lockfile from a named advisory
 *        source (`advisory-on-main`).
 *
 * Never pushes, re-runs, or reopens PRs. When invoked with `--update-issue` in GitHub Actions,
 * its only write is updating its single `pipeline-watch` issue in place (public-safe, opaque ids).
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const GITHUB_ACTIONS_APP_ID = 15368;
export const LATE_THRESHOLD_MINUTES = 15;
export const MISSING_THRESHOLD_MINUTES = 45;
export const WATCHDOG_LABEL = 'pipeline-watch';

const SKIP_CI_RE = /\[(skip ci|ci skip|no ci)\]/i;
const SEEN_MARKER_RE = /<!--\s*pipeline-watch-seen:(\{[^\n]*\})\s*-->/;

function toMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

const REQUIRED_PR_ACTIVITY_TYPES = ['opened', 'synchronize', 'reopened'];

function escapeRegexChar(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Evaluate a GitHub Actions branch glob pattern against `branch` (e.g. 'main').
 * Supports `*` (any chars except `/`), `**` (any chars including `/`), `?` (single non-`/` char).
 */
function globMatchesBranch(pattern, branch) {
  if (typeof pattern !== 'string' || !pattern) return false;
  let rx = '^';
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern[i] === '*' && pattern[i + 1] === '*') {
      rx += '.*';
      i += 1;
    } else if (pattern[i] === '*') {
      rx += '[^/]*';
    } else if (pattern[i] === '?') {
      rx += '[^/]';
    } else {
      rx += escapeRegexChar(pattern[i]);
    }
  }
  rx += '$';
  return new RegExp(rx).test(branch);
}

/**
 * Evaluate GitHub Actions ordered `branches` / `branches-ignore` pattern lists for `main`.
 * Negations (`!pattern`) override earlier matches in order.
 */
function orderedPatternsMatchMain(patterns) {
  let matched = false;
  for (const raw of patterns) {
    const pat = String(raw ?? '').trim();
    if (!pat) continue;
    if (pat.startsWith('!')) {
      if (globMatchesBranch(pat.slice(1), 'main')) matched = false;
    } else if (globMatchesBranch(pat, 'main')) {
      matched = true;
    }
  }
  return matched;
}

function parseInlineYamlList(text) {
  return text
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

/**
 * Parse an inline YAML flow mapping on `pull_request: { ... }`, returning
 * `{ known: true, paths, branches, branchesIgnore, types }` or `{ known: false }`
 * for fail-closed handling of unrecognized/complex flow mappings.
 */
function parseInlinePullRequestMapping(raw) {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return { known: true, hasPathFilter: false, branches: null, branchesIgnore: null, types: null };
  // Split top-level comma-separated entries respecting nested brackets/quotes.
  const entries = [];
  let cur = '';
  let depth = 0;
  let quote = null;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (ch === quote && inner[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '[' || ch === '{') depth += 1;
    else if (ch === ']' || ch === '}') depth -= 1;
    if (ch === ',' && depth === 0) {
      entries.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) entries.push(cur.trim());
  if (depth !== 0 || quote !== null) return { known: false };

  let hasPathFilter = false;
  let branches = null;
  let branchesIgnore = null;
  let types = null;

  for (const entry of entries) {
    const colon = entry.indexOf(':');
    if (colon <= 0) return { known: false };
    const key = entry.slice(0, colon).trim().replace(/^['"]|['"]$/g, '');
    const val = entry.slice(colon + 1).trim();
    if (key === 'paths' || key === 'paths-ignore') {
      hasPathFilter = true;
    } else if (key === 'branches') {
      if (/^\[([^\]]*)\]$/.test(val)) branches = parseInlineYamlList(val.slice(1, -1));
      else if (val) branches = [val.replace(/^['"]|['"]$/g, '')];
      else return { known: false };
    } else if (key === 'branches-ignore') {
      if (/^\[([^\]]*)\]$/.test(val)) branchesIgnore = parseInlineYamlList(val.slice(1, -1));
      else if (val) branchesIgnore = [val.replace(/^['"]|['"]$/g, '')];
      else return { known: false };
    } else if (key === 'types') {
      if (/^\[([^\]]*)\]$/.test(val)) types = parseInlineYamlList(val.slice(1, -1));
      else if (val) types = [val.replace(/^['"]|['"]$/g, '')];
      else return { known: false };
    } else {
      return { known: false };
    }
  }
  return { known: true, hasPathFilter, branches, branchesIgnore, types };
}

/**
 * Extract effective workflow job check names and pull_request trigger/path/branch/type filters from YAML text.
 * Deterministic line-based parser (zero third-party YAML deps), failing closed on unrecognized inline mappings.
 */
export function inspectWorkflowSource(workflowPath, source) {
  const lines = String(source ?? '').split(/\r?\n/);
  const effectiveNamesByJobId = new Map();
  let inJobs = false;
  let currentJobId = null;
  let inOn = false;
  let hasPullRequestTrigger = false;
  let inPullRequest = false;
  let hasPathFilter = false;
  let prBranches = null;
  let prBranchesIgnore = null;
  let prTypes = null;
  let unsupportedPrMapping = false;
  let prListMode = null; // 'branches' | 'branches-ignore' | 'types' | null

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    if (indent === 0) {
      inJobs = /^jobs:\s*$/.test(trimmed);
      inOn = /^on:\s*/.test(trimmed);
      inPullRequest = false;
      prListMode = null;
      currentJobId = null;
      if (inOn) {
        const inlineOn = trimmed.replace(/^on:\s*/, '').trim();
        if (inlineOn === 'pull_request') {
          hasPullRequestTrigger = true;
        } else if (/^\[([^\]]*)\]$/.test(inlineOn)) {
          const items = parseInlineYamlList(inlineOn.slice(1, -1));
          if (items.includes('pull_request')) hasPullRequestTrigger = true;
        }
      }
      continue;
    }

    if (inOn) {
      if (indent === 2) {
        if (/^pull_request:\s*/.test(trimmed)) {
          hasPullRequestTrigger = true;
          const inlinePr = trimmed.replace(/^pull_request:\s*/, '').replace(/\s+#.*$/, '').trim();
          if (!inlinePr || inlinePr === 'null' || inlinePr === '~') {
            inPullRequest = true;
          } else if (inlinePr.startsWith('{') && inlinePr.endsWith('}')) {
            inPullRequest = false;
            const parsedInline = parseInlinePullRequestMapping(inlinePr);
            if (!parsedInline.known) {
              unsupportedPrMapping = true;
            } else {
              if (parsedInline.hasPathFilter) hasPathFilter = true;
              if (parsedInline.branches !== null) prBranches = parsedInline.branches;
              if (parsedInline.branchesIgnore !== null) prBranchesIgnore = parsedInline.branchesIgnore;
              if (parsedInline.types !== null) prTypes = parsedInline.types;
            }
          } else {
            inPullRequest = false;
            unsupportedPrMapping = true;
          }
        } else if (/^-\s*['"]?pull_request['"]?\s*$/.test(trimmed)) {
          hasPullRequestTrigger = true;
          inPullRequest = false;
        } else {
          inPullRequest = false;
        }
        prListMode = null;
        continue;
      }
      if (inPullRequest && indent === 4) {
        prListMode = null;
        if (/^(paths|paths-ignore):/.test(trimmed)) {
          hasPathFilter = true;
        } else if (/^branches:\s*\[([^\]]*)\]/.test(trimmed)) {
          const m = trimmed.match(/^branches:\s*\[([^\]]*)\]/);
          prBranches = parseInlineYamlList(m[1]);
        } else if (/^branches:\s*$/.test(trimmed)) {
          prBranches = [];
          prListMode = 'branches';
        } else if (/^branches-ignore:\s*\[([^\]]*)\]/.test(trimmed)) {
          const m = trimmed.match(/^branches-ignore:\s*\[([^\]]*)\]/);
          prBranchesIgnore = parseInlineYamlList(m[1]);
        } else if (/^branches-ignore:\s*$/.test(trimmed)) {
          prBranchesIgnore = [];
          prListMode = 'branches-ignore';
        } else if (/^types:\s*\[([^\]]*)\]/.test(trimmed)) {
          const m = trimmed.match(/^types:\s*\[([^\]]*)\]/);
          prTypes = parseInlineYamlList(m[1]);
        } else if (/^types:\s*$/.test(trimmed)) {
          prTypes = [];
          prListMode = 'types';
        }
        continue;
      }
      if (inPullRequest && prListMode && indent >= 6 && trimmed.startsWith('- ')) {
        const item = trimmed.slice(2).trim().replace(/^['"]|['"]$/g, '');
        if (item) {
          if (prListMode === 'branches') prBranches.push(item);
          else if (prListMode === 'branches-ignore') prBranchesIgnore.push(item);
          else if (prListMode === 'types') prTypes.push(item);
        }
      }
    }

    if (inJobs) {
      if (indent === 2 && /^[A-Za-z0-9_-]+:\s*$/.test(trimmed)) {
        currentJobId = trimmed.slice(0, -1).trim();
        effectiveNamesByJobId.set(currentJobId, currentJobId);
        continue;
      }
      if (currentJobId && indent === 4 && /^name:\s*(.+)$/.test(trimmed)) {
        const nameVal = trimmed.replace(/^name:\s*/, '').trim().replace(/^['"]|['"]$/g, '');
        if (nameVal) effectiveNamesByJobId.set(currentJobId, nameVal);
      }
    }
  }

  const excludesByInclude =
    Array.isArray(prBranches) &&
    prBranches.length > 0 &&
    !orderedPatternsMatchMain(prBranches);
  const excludesByIgnore =
    Array.isArray(prBranchesIgnore) &&
    orderedPatternsMatchMain(prBranchesIgnore);
  const excludesByTypes =
    Array.isArray(prTypes) &&
    REQUIRED_PR_ACTIVITY_TYPES.some((t) => !prTypes.includes(t));
  const excludesMain =
    excludesByInclude || excludesByIgnore || excludesByTypes || unsupportedPrMapping;

  return {
    workflowPath,
    producedContexts: [...new Set(effectiveNamesByJobId.values())],
    hasPullRequestTrigger,
    hasPathFilter,
    excludesMain,
  };
}

/**
 * Pure comparator of live `GET /repos/{owner}/{repo}/rules/branches/main` rule objects against
 * `expected.ruleset` (`.github/settings-expected.json`, FU-L-002 / RND-F Packet 3).
 * Aggregates rules across all active repository and organization rulesets.
 */
export function validateLiveRulesetAgainstExpected(expected, liveRules) {
  const violations = [];
  if (!expected?.ruleset || typeof expected.ruleset !== 'object') {
    return [{ kind: 'ruleset-drift', context: 'ruleset', message: 'settings-expected.json is missing ruleset' }];
  }
  if (!Array.isArray(liveRules)) {
    return [{ kind: 'ruleset-drift', context: 'ruleset', message: 'Live ruleset payload is missing or not an array' }];
  }

  // 1) Required status checks (preserve ALL integration_ids per context across overlapping rulesets)
  const liveChecks = new Map();
  for (const r of liveRules) {
    if (r?.type !== 'required_status_checks') continue;
    const list = r.parameters?.required_status_checks ?? [];
    for (const c of list) {
      if (!c?.context) continue;
      if (!liveChecks.has(c.context)) liveChecks.set(c.context, new Set());
      liveChecks.get(c.context).add(c.integration_id ?? null);
    }
  }
  const expectedContexts = new Set();
  for (const req of expected.ruleset.required_status_checks ?? []) {
    expectedContexts.add(req.context);
    if (!liveChecks.has(req.context)) {
      violations.push({
        kind: 'ruleset-drift',
        context: req.context,
        message: `Live main ruleset is missing required status check "${req.context}".`,
      });
    } else {
      const liveIds = liveChecks.get(req.context);
      if (liveIds.size !== 1 || !liveIds.has(req.integration_id)) {
        const rendered = [...liveIds].map((id) => String(id)).sort().join(', ');
        violations.push({
          kind: 'ruleset-drift',
          context: req.context,
          message: `Required status check "${req.context}" integration_id drifted: expected [${req.integration_id}], got [${rendered}].`,
        });
      }
    }
  }
  for (const liveContext of [...liveChecks.keys()].sort()) {
    if (!expectedContexts.has(liveContext)) {
      violations.push({
        kind: 'ruleset-drift',
        context: liveContext,
        message: `Live main ruleset has unexpected extra required status check "${liveContext}" not pinned in settings-expected.json.`,
      });
    }
  }

  // 2) CodeQL code_scanning rule (search tools across ALL active code_scanning rulesets)
  const csSpec = expected.ruleset.code_scanning;
  if (csSpec) {
    const allTools = liveRules
      .filter((r) => r?.type === 'code_scanning')
      .flatMap((r) => (Array.isArray(r.parameters?.code_scanning_tools) ? r.parameters.code_scanning_tools : []));
    const matched = allTools.find(
      (t) =>
        t?.tool === csSpec.tool &&
        t?.security_alerts_threshold === csSpec.security_alerts_threshold &&
        t?.alerts_threshold === csSpec.alerts_threshold,
    );
    if (!matched) {
      violations.push({
        kind: 'ruleset-drift',
        context: 'code_scanning',
        message: `Live main ruleset is missing CodeQL code_scanning threshold (${csSpec.security_alerts_threshold}/${csSpec.alerts_threshold}).`,
      });
    }
  }

  // 3) Pull request rules (evaluate effective aggregate across all applicable rulesets:
  //    thread resolution is true if ANY ruleset enforces it; allowed_merge_methods is the
  //    intersection of every ruleset that restricts merge methods).
  const prSpec = expected.ruleset.pull_request;
  if (prSpec) {
    const prRules = liveRules.filter((r) => r?.type === 'pull_request');
    if (prRules.length === 0) {
      violations.push({
        kind: 'ruleset-drift',
        context: 'pull_request',
        message: 'Live main ruleset is missing pull_request rule.',
      });
    } else {
      const effectiveThreadResolution = prRules.some(
        (r) => r.parameters?.required_review_thread_resolution === true,
      );
      if (prSpec.required_review_thread_resolution && !effectiveThreadResolution) {
        violations.push({
          kind: 'ruleset-drift',
          context: 'pull_request',
          message: 'Live main ruleset disabled required_review_thread_resolution.',
        });
      }
      if (Array.isArray(prSpec.allowed_merge_methods)) {
        const methodSets = prRules
          .map((r) => r.parameters?.allowed_merge_methods)
          .filter((m) => Array.isArray(m));
        let effectiveMethods = [];
        if (methodSets.length > 0) {
          effectiveMethods = [...new Set(methodSets[0])].filter((m) =>
            methodSets.every((set) => set.includes(m)),
          );
          effectiveMethods.sort();
        }
        const expMethods = [...prSpec.allowed_merge_methods].sort();
        if (
          effectiveMethods.length !== expMethods.length ||
          effectiveMethods.some((m, i) => m !== expMethods[i])
        ) {
          violations.push({
            kind: 'ruleset-drift',
            context: 'pull_request',
            message: `Live main ruleset allowed_merge_methods drifted: expected [${expMethods.join(', ')}], got [${effectiveMethods.join(', ')}].`,
          });
        }
      }
    }
  }

  // 4) Merge queue rule
  const mqSpec = expected.ruleset.merge_queue;
  if (mqSpec) {
    const mqRule = liveRules.find((r) => r?.type === 'merge_queue');
    if (!mqRule) {
      violations.push({
        kind: 'ruleset-drift',
        context: 'merge_queue',
        message: 'Live main ruleset is missing merge_queue rule.',
      });
    } else {
      if (mqRule.parameters?.merge_method !== mqSpec.merge_method) {
        violations.push({
          kind: 'ruleset-drift',
          context: 'merge_queue',
          message: `Live merge_queue merge_method drifted: expected ${mqSpec.merge_method}, got ${String(mqRule.parameters?.merge_method)}.`,
        });
      }
      if (mqRule.parameters?.check_response_timeout_minutes !== mqSpec.check_response_timeout_minutes) {
        violations.push({
          kind: 'ruleset-drift',
          context: 'merge_queue',
          message: `Live merge_queue check_response_timeout_minutes drifted: expected ${mqSpec.check_response_timeout_minutes}, got ${String(mqRule.parameters?.check_response_timeout_minutes)}.`,
        });
      }
    }
  }

  return violations;
}

/**
 * Pure watchdog rule evaluator.
 *
 * @param {object} input
 * @param {string|number} input.now - Current timestamp (ISO string or ms epoch).
 * @param {Array<object>} [input.prs] - Open PRs targeting `main` (drafts included).
 * @param {Record<string, Array<object>>} [input.checkRuns] - Check runs keyed by head SHA.
 * @param {object} [input.rules] - Ruleset expectations: `{ requiredContexts, codeScanningRequired, workflows }`.
 * @param {Array<object>} [input.mainRuns] - Recent `ci-cd.yml` `push` runs on `main`.
 * @param {Array<object>} [input.issues] - Open repository issues (to detect stale `main-red`).
 * @param {Array<object>} [input.audit] - Advisory entries `{ id, source, severity, lockfile, packageName? }`.
 * @param {Record<string, string|number>} [input.seen] - Map of `headSha -> firstSeenIsoOrMs`.
 */
export function findings({
  now,
  prs = [],
  checkRuns = {},
  rules = {},
  mainRuns = [],
  issues = [],
  audit = [],
  seen = {},
} = {}) {
  const nowMs = toMs(now) ?? Date.now();
  const nextSeen = {};
  const activeFindings = [];
  const resolved = [];

  const requiredContexts = Array.isArray(rules?.requiredContexts)
    ? rules.requiredContexts.map((c) => (typeof c === 'string' ? { context: c, integrationId: GITHUB_ACTIONS_APP_ID } : c))
    : [];

  // W1 — Open PRs targeting main (drafts included)
  for (const pr of prs) {
    if (!pr || (pr.baseRef && pr.baseRef !== 'main')) continue;
    const headSha = String(pr.headSha ?? '').trim();
    if (!headSha) continue;

    // First-seen age MUST NEVER come from commit author/committer date.
    const previouslySeenMs = toMs(seen[headSha]);
    const fallbackStartMs = toMs(pr.headRefForcePushedAt) ?? toMs(pr.createdAt);
    const firstSeenMs = previouslySeenMs ?? fallbackStartMs ?? nowMs;
    nextSeen[headSha] = new Date(firstSeenMs).toISOString();

    const ageMinutes = Math.max(0, (nowMs - firstSeenMs) / 60_000);
    const runsForHead = Array.isArray(checkRuns[headSha]) ? checkRuns[headSha] : [];
    const actionsRuns = runsForHead.filter((r) => {
      const appId = r?.app?.id ?? r?.appId;
      return appId === GITHUB_ACTIONS_APP_ID;
    });

    // Check explicit non-missing PR states first
    if (String(pr.mergeableState ?? '').toLowerCase() === 'dirty') {
      activeFindings.push({
        rule: 'W1',
        kind: 'merge-conflict',
        prNumber: pr.number,
        headSha: headSha.slice(0, 12),
        draft: Boolean(pr.draft),
        message: `PR #${pr.number} (${headSha.slice(0, 12)}) has a merge conflict (dirty).`,
      });
      continue;
    }

    if (SKIP_CI_RE.test(String(pr.headCommitMessage ?? ''))) {
      activeFindings.push({
        rule: 'W1',
        kind: 'skip-ci',
        prNumber: pr.number,
        headSha: headSha.slice(0, 12),
        draft: Boolean(pr.draft),
        message: `PR #${pr.number} (${headSha.slice(0, 12)}) head commit carries a skip-ci directive.`,
      });
      continue;
    }

    const awaitingApproval = actionsRuns.some(
      (r) => String(r?.conclusion ?? '').toLowerCase() === 'action_required',
    );
    if (awaitingApproval) {
      activeFindings.push({
        rule: 'W1',
        kind: 'awaiting-approval',
        prNumber: pr.number,
        headSha: headSha.slice(0, 12),
        draft: Boolean(pr.draft),
        message: `PR #${pr.number} (${headSha.slice(0, 12)}) has Actions runs awaiting maintainer approval.`,
      });
      continue;
    }

    if (requiredContexts.length === 0) continue;

    const missingContexts = [];
    const queuedContexts = [];
    for (const req of requiredContexts) {
      const reqAppId = req.integrationId ?? GITHUB_ACTIONS_APP_ID;
      const matching = runsForHead.filter(
        (r) => r?.name === req.context && (r?.app?.id ?? r?.appId) === reqAppId,
      );
      if (matching.length === 0) {
        missingContexts.push(req.context);
      } else if (matching.every((r) => String(r?.status ?? '').toLowerCase() === 'queued')) {
        queuedContexts.push(req.context);
      }
    }

    if (missingContexts.length === 0 && queuedContexts.length === 0) {
      if (previouslySeenMs !== null && ageMinutes >= LATE_THRESHOLD_MINUTES) {
        const mins = Math.round(ageMinutes);
        resolved.push({
          rule: 'W1',
          kind: 'resolved',
          prNumber: pr.number,
          headSha: headSha.slice(0, 12),
          elapsedMinutes: mins,
          message: `resolved: runs arrived after ${mins} min`,
        });
      }
      continue;
    }

    if (ageMinutes < LATE_THRESHOLD_MINUTES) continue;

    if (missingContexts.length > 0 && ageMinutes >= MISSING_THRESHOLD_MINUTES) {
      activeFindings.push({
        rule: 'W1',
        kind: 'missing',
        prNumber: pr.number,
        headSha: headSha.slice(0, 12),
        draft: Boolean(pr.draft),
        ageMinutes: Math.floor(ageMinutes),
        contexts: missingContexts,
        message: `PR #${pr.number} (${headSha.slice(0, 12)}) missing required Actions checks after ${Math.floor(ageMinutes)} min: ${missingContexts.join(', ')}`,
      });
    } else {
      const affected = missingContexts.length > 0 ? missingContexts : queuedContexts;
      activeFindings.push({
        rule: 'W1',
        kind: 'late',
        prNumber: pr.number,
        headSha: headSha.slice(0, 12),
        draft: Boolean(pr.draft),
        ageMinutes: Math.floor(ageMinutes),
        contexts: affected,
        queuedOnly: missingContexts.length === 0,
        message: `PR #${pr.number} (${headSha.slice(0, 12)}) required Actions checks late after ${Math.floor(ageMinutes)} min: ${affected.join(', ')}`,
      });
    }
  }

  // W2 — Stale main-red issue while newest main push CI run is green (report-only backstop)
  const sortedMainRuns = [...mainRuns]
    .filter((r) => r && r.event === 'push' && r.headBranch === 'main' && r.status === 'completed')
    .sort((a, b) => (toMs(b.createdAt) ?? 0) - (toMs(a.createdAt) ?? 0));
  const newestMainRun = sortedMainRuns[0];
  if (newestMainRun && newestMainRun.conclusion === 'success') {
    const openMainRed = issues.filter(
      (i) =>
        i &&
        i.state === 'open' &&
        !i.pull_request &&
        Array.isArray(i.labels) &&
        i.labels.some((l) => (typeof l === 'string' ? l : l?.name) === 'main-red'),
    );
    for (const issue of openMainRed) {
      activeFindings.push({
        rule: 'W2',
        kind: 'stale-main-red',
        issueNumber: issue.number,
        runId: newestMainRun.id,
        message: `Issue #${issue.number} carries main-red while newest main push CI run #${newestMainRun.id} succeeded.`,
      });
    }
  }

  // W3 — Ruleset required contexts vs workflow definitions (orphan context + filtered workflow + code_scanning)
  if (Array.isArray(rules?.workflows) && rules.workflows.length > 0) {
    const inspected = rules.workflows.map((wf) =>
      typeof wf.source === 'string' ? inspectWorkflowSource(wf.path, wf.source) : wf,
    );
    const allProduced = new Set();
    for (const wf of inspected) {
      for (const ctx of wf.producedContexts ?? []) allProduced.add(ctx);
      if (wf.hasPullRequestTrigger === false || wf.hasPathFilter || wf.excludesMain) {
        activeFindings.push({
          rule: 'W3',
          kind: 'filtered-required-workflow',
          workflowPath: wf.workflowPath ?? wf.path,
          hasPullRequestTrigger: wf.hasPullRequestTrigger !== false,
          hasPathFilter: Boolean(wf.hasPathFilter),
          excludesMain: Boolean(wf.excludesMain),
          message:
            wf.hasPullRequestTrigger === false
              ? `Required workflow ${wf.workflowPath ?? wf.path} does not declare a pull_request trigger.`
              : `Required workflow ${wf.workflowPath ?? wf.path} filters pull_request by paths or excludes main.`,
        });
      }
    }

    for (const req of requiredContexts) {
      if (!allProduced.has(req.context)) {
        activeFindings.push({
          rule: 'W3',
          kind: 'orphan-required-context',
          context: req.context,
          message: `Required context "${req.context}" is not produced by any job in the required workflow files.`,
        });
      }
    }

    if (rules.codeScanningRequired && !rules.codeScanningRulePresent) {
      activeFindings.push({
        rule: 'W3',
        kind: 'orphan-required-context',
        context: 'code_scanning',
        message: 'Required CodeQL code_scanning rule is missing from main ruleset.',
      });
    }
  }

  // W3 (SETTINGS-EXPECTED / FU-L-002) — Live main ruleset drift against .github/settings-expected.json
  if (rules?.expected && Array.isArray(rules?.liveRules)) {
    for (const drift of validateLiveRulesetAgainstExpected(rules.expected, rules.liveRules)) {
      activeFindings.push({
        rule: 'W3',
        ...drift,
      });
    }
  }

  // W4 — High or critical advisories on any tracked lockfile, deduplicated by advisory id
  const seenAdvisoryIds = new Set();
  for (const adv of audit) {
    if (!adv || !adv.id) continue;
    const sev = String(adv.severity ?? '').toLowerCase();
    if (sev !== 'high' && sev !== 'critical') continue;
    if (seenAdvisoryIds.has(adv.id)) continue;
    seenAdvisoryIds.add(adv.id);
    activeFindings.push({
      rule: 'W4',
      kind: 'advisory-on-main',
      advisoryId: adv.id,
      severity: sev,
      source: String(adv.source ?? 'unknown'),
      lockfile: String(adv.lockfile ?? 'pnpm-lock.yaml'),
      message: `${sev.toUpperCase()} advisory ${adv.id} reported by ${adv.source ?? 'unknown'} on ${adv.lockfile ?? 'pnpm-lock.yaml'}.`,
    });
  }

  return {
    findings: activeFindings,
    resolved,
    seen: nextSeen,
  };
}

export function parseSeenFromIssueBody(body) {
  const match = String(body ?? '').match(SEEN_MARKER_RE);
  if (!match) return {};
  try {
    const parsed = JSON.parse(match[1]);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function formatWatchdogIssueBody(result, nowIso) {
  const lines = [
    '## Pipeline Watchdog Status',
    '',
    `- **Last checked:** \`${nowIso}\``,
    `- **Active findings:** ${result.findings.length}`,
    '',
  ];
  if (result.findings.length === 0) {
    lines.push('No active pipeline watchdog findings.');
  } else {
    lines.push('### Active Findings');
    for (const f of result.findings) {
      lines.push(`- \`[${f.rule}/${f.kind}]\` ${f.message}`);
    }
  }
  if (result.resolved.length > 0) {
    lines.push('', '### Recently Resolved');
    for (const r of result.resolved) {
      lines.push(`- PR #${r.prNumber} (\`${r.headSha}\`): ${r.message}`);
    }
  }
  lines.push('', `<!-- pipeline-watch-seen:${JSON.stringify(result.seen)} -->`);
  return lines.join('\n');
}

function defaultExecGh(endpoint, { paginate = false } = {}) {
  const env = { ...process.env };
  if (!env.GH_TOKEN && env.GITHUB_TOKEN) env.GH_TOKEN = env.GITHUB_TOKEN;
  const ghArgs = paginate ? ['api', '--paginate', '--slurp', endpoint] : ['api', endpoint];
  const res = spawnSync('gh', ghArgs, {
    encoding: 'utf8',
    env,
    windowsHide: true,
  });
  if (res.error || res.status !== 0) {
    const reason = res.error?.message || String(res.stderr || res.stdout || '').trim() || `exit ${res.status}`;
    throw new Error(`gh api ${endpoint} failed: ${reason}`);
  }
  const parsed = JSON.parse(res.stdout);
  if (paginate && Array.isArray(parsed) && parsed.length > 0 && parsed.every(Array.isArray)) {
    return parsed.flat();
  }
  return parsed;
}

/**
 * CLI runner invoked by `.github/workflows/pipeline-watchdog.yml`.
 * Loads `.github/settings-expected.json`, inspects all required workflow files,
 * fetches all pages of live main rules via `gh api --paginate --slurp`, and
 * reports missing workflows, drift, and read/parse errors as W3 findings.
 */
export function runPipelineWatchCli({
  repository,
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  nowIso = new Date().toISOString(),
  execGh = defaultExecGh,
}) {
  const preFindings = [];
  let expected = null;
  const expectedPath = path.join(root, '.github/settings-expected.json');
  try {
    expected = JSON.parse(fs.readFileSync(expectedPath, 'utf8'));
  } catch (err) {
    preFindings.push({
      rule: 'W3',
      kind: 'ruleset-read-error',
      context: 'settings-expected',
      message: `Could not load .github/settings-expected.json: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const declaredWorkflows = (expected?.ruleset?.required_status_checks ?? [])
    .map((c) => c?.workflow)
    .filter(Boolean);
  const wfRelSet = new Set(
    declaredWorkflows.length > 0
      ? declaredWorkflows
      : ['.github/workflows/ci-cd.yml', '.github/workflows/agent-control-gate.yml'],
  );
  const workflowFiles = [];
  for (const rel of wfRelSet) {
    const abs = path.join(root, rel);
    try {
      const source = fs.readFileSync(abs, 'utf8');
      workflowFiles.push({ path: rel, source });
    } catch (err) {
      preFindings.push({
        rule: 'W3',
        kind: 'missing-required-workflow',
        context: rel,
        message: `Required workflow "${rel}" is missing or unreadable: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  let liveRules = null;
  const branch = expected?.ruleset?.branch || 'main';
  try {
    const fetched = execGh(`repos/${repository}/rules/branches/${encodeURIComponent(branch)}`, {
      paginate: true,
    });
    if (!Array.isArray(fetched)) {
      throw new Error('live ruleset response is not a JSON array');
    }
    liveRules = fetched.length > 0 && fetched.every(Array.isArray) ? fetched.flat() : fetched;
  } catch (err) {
    preFindings.push({
      rule: 'W3',
      kind: 'ruleset-read-error',
      context: 'ruleset',
      message: `Could not read live ${branch} ruleset: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const requiredContexts = (expected?.ruleset?.required_status_checks ?? [])
    .filter((c) => c?.context)
    .map((c) => ({ context: c.context, integrationId: c.integration_id ?? GITHUB_ACTIONS_APP_ID }));

  const out = findings({
    now: nowIso,
    rules: {
      workflows: workflowFiles,
      requiredContexts,
      ...(expected && liveRules ? { expected, liveRules } : {}),
    },
  });
  return {
    repository,
    checkedAt: nowIso,
    ...out,
    findings: [...preFindings, ...out.findings],
  };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = process.argv.slice(2);
  const repoIdx = args.indexOf('--repo');
  const repository = (repoIdx >= 0 ? args[repoIdx + 1] : process.env.GITHUB_REPOSITORY) ?? '';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    console.error('pipeline-watch: pass --repo owner/repo or set GITHUB_REPOSITORY');
    process.exit(2);
  }
  const result = runPipelineWatchCli({ repository });
  console.log(JSON.stringify(result, null, 2));
  if (result.findings.length > 0) {
    process.exit(1);
  }
}
