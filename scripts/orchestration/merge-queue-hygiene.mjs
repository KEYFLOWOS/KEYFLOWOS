#!/usr/bin/env node
/**
 * CI-QUEUE-HYGIENE-01: Superseded Merge-Group Zombie Reaper, Tip-SHA Drift Guard,
 * and Dorfman / Kingman Batch-Queue Telemetry Planner.
 *
 * Theoretical foundations (RD-DOSSIER-003):
 *  - Dorfman (1943, Annals of Math. Stat.) & Bavand/Rigby (2021) / Beheshtian et al. (2021):
 *    optimal group-testing batch size k* = clamp(floor(1/sqrt(p)), minBatch, maxBatch).
 *  - Little (1961) & Kingman (1961): bulk-service queue utilization rho = lambda / mu_eff;
 *    eliminating superseded zombie runs prevents artificial utilization spikes (rho -> 1).
 *  - Ananthanarayanan et al. (Uber SubmitQueue, EuroSys '19): fail-closed tip-SHA integrity
 *    prevents stale pre-rebase queue entries from failing verification at queue head.
 *
 * Safety & Fail-Closed Invariants (D-331 / LC-D40a):
 *  - Protects ALL live entries currently in the target branch's merge queue (never slices by concurrency).
 *  - Only evaluates `gh-readonly-queue/<targetBranch>/pr-<num>-<sha>` branches; non-target & unrecognized
 *    branch names are skipped fail-closed.
 *  - Rejects `mergeQueue: null` or malformed GraphQL responses instead of treating them as an empty queue.
 *  - Fetches non-terminal workflow runs BEFORE fetching the merge queue to prevent TOCTOU races against
 *    newly created queue entries, and re-verifies queue entry identity before dequeue.
 *  - Aggregates unexpected mutation errors and exits non-zero rather than silently succeeding.
 *
 * Deterministic-first (LC-D40a), zero external dependencies (D-403), pure Node 22 ESM.
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const MERGE_GROUP_BRANCH_RE = /^gh-readonly-queue\/([^/]+)\/pr-(\d+)-([0-9a-f]{7,40})$/i;
const NON_TERMINAL_STATUSES = ['queued', 'in_progress', 'waiting'];

/**
 * Validate raw GraphQL mergeQueue payload fail-closed.
 * Rejects `mergeQueue === null` or malformed payloads so an API outage or
 * disabled queue can NEVER be misread as an empty queue that cancels live runs.
 *
 * @param {any} gqlPayload
 */
export function extractMergeQueuePage(gqlPayload) {
  const mq = gqlPayload?.data?.repository?.mergeQueue;
  if (!mq || typeof mq !== 'object' || !mq.entries || !Array.isArray(mq.entries.nodes)) {
    throw new Error('MERGE_QUEUE_UNAVAILABLE: GraphQL response returned null or malformed mergeQueue');
  }
  const nodes = mq.entries.nodes.map((n) => ({
    ...n,
    headCommit: n?.headCommit
      ? {
          oid: n.headCommit.oid,
          parents: Array.isArray(n.headCommit.parents)
            ? n.headCommit.parents
            : n.headCommit.parents?.nodes || [],
        }
      : null,
  }));
  return {
    nodes,
    hasNextPage: Boolean(mq.entries.pageInfo?.hasNextPage),
    endCursor: mq.entries.pageInfo?.endCursor || null,
  };
}

/**
 * Identify queued or in-progress `merge_group` workflow runs belonging to
 * superseded speculative commits no longer present ANYWHERE in the target
 * branch's live merge queue.
 *
 * Fail-closed safety invariants (`NC-MQ-ZOMBIE-PROTECT`, `NC-MQ-BRANCH-SCOPE`):
 *  - Never selects non-`merge_group` events or completed runs.
 *  - Only considers `gh-readonly-queue/<targetBranch>/pr-<num>-<sha>` branches;
 *    skips non-target base branches (e.g. `release`) and unrecognized names.
 *  - Protects EVERY live entry in `activeQueueEntries` (never truncates by build concurrency).
 *
 * @param {{
 *   activeQueueEntries: Array<{
 *     position?: number,
 *     headCommit?: { oid?: string },
 *     baseCommit?: { oid?: string },
 *     pullRequest?: { number?: number }
 *   }>,
 *   workflowRuns: Array<{
 *     id: number,
 *     name?: string,
 *     event?: string,
 *     status?: string,
 *     head_sha?: string,
 *     head_branch?: string,
 *     created_at?: string
 *   }>,
 *   targetBranch?: string
 * }} input
 */
export function findSupersededMergeGroupRuns({
  activeQueueEntries,
  workflowRuns,
  targetBranch = 'main',
}) {
  if (!Array.isArray(activeQueueEntries)) {
    throw new TypeError('findSupersededMergeGroupRuns: activeQueueEntries must be an array');
  }
  if (!Array.isArray(workflowRuns)) {
    throw new TypeError('findSupersededMergeGroupRuns: workflowRuns must be an array');
  }
  const target = String(targetBranch || 'main').toLowerCase();

  const protectedHeadShas = new Set();
  const protectedBranchKeys = new Set();

  for (const entry of activeQueueEntries) {
    const headOid = String(entry?.headCommit?.oid || '').toLowerCase();
    const baseOid = String(entry?.baseCommit?.oid || '').toLowerCase();
    const prNumber = entry?.pullRequest?.number;
    if (headOid) protectedHeadShas.add(headOid);
    if (prNumber && baseOid) {
      protectedBranchKeys.add(`pr-${prNumber}-${baseOid}`);
    }
  }

  const seenRunIds = new Set();
  const superseded = [];

  for (const run of workflowRuns) {
    if (!run || run.event !== 'merge_group') continue;
    if (seenRunIds.has(run.id)) continue;
    seenRunIds.add(run.id);

    const status = String(run.status || '').toLowerCase();
    if (status !== 'queued' && status !== 'in_progress' && status !== 'waiting' && status !== 'pending') {
      continue;
    }

    const branch = String(run.head_branch || '');
    const m = branch.match(MERGE_GROUP_BRANCH_RE);
    // Fail closed: skip unrecognized branch names and non-target base branches (e.g. release/*)
    if (!m) continue;
    const baseBranch = m[1].toLowerCase();
    if (baseBranch !== target) continue;

    const runHeadSha = String(run.head_sha || '').toLowerCase();
    if (runHeadSha && protectedHeadShas.has(runHeadSha)) continue;

    const prNum = Number(m[2]);
    const baseSha = m[3].toLowerCase();
    const candidateKey = `pr-${prNum}-${baseSha}`;
    if (protectedBranchKeys.has(candidateKey)) continue;

    let prefixProtected = false;
    for (const key of protectedBranchKeys) {
      if (key.startsWith(candidateKey) || candidateKey.startsWith(key)) {
        prefixProtected = true;
        break;
      }
    }
    if (prefixProtected) continue;

    superseded.push({
      id: run.id,
      name: run.name || 'unknown',
      status,
      headSha: runHeadSha,
      headBranch: branch,
      reason: 'SUPERSEDED_MERGE_GROUP_COMMIT',
    });
  }

  return superseded;
}

/**
 * Detect queued PRs whose current PR tip SHA (`pullRequest.headRefOid`) has
 * drifted away from the merge-group commit's `parent2` SHA (the exact root cause
 * of `MERGE_GROUP_TIP_SHA_MISMATCH` failures at queue head).
 *
 * @param {{
 *   queueEntries: Array<{
 *     id?: string,
 *     position?: number,
 *     state?: string,
 *     headCommit?: { oid?: string, parents?: Array<{ oid?: string }> },
 *     pullRequest?: { id?: string, number?: number, headRefOid?: string }
 *   }>
 * }} input
 */
export function findTipShaMismatches({ queueEntries }) {
  if (!Array.isArray(queueEntries)) {
    throw new TypeError('findTipShaMismatches: queueEntries must be an array');
  }
  const mismatches = [];
  for (const entry of queueEntries) {
    const pr = entry?.pullRequest;
    const parents = entry?.headCommit?.parents;
    if (!pr?.number || !pr?.headRefOid || !Array.isArray(parents) || parents.length < 2) {
      continue;
    }
    const prHead = String(pr.headRefOid).toLowerCase();
    const parent2 = String(parents[1]?.oid || '').toLowerCase();
    if (!prHead || !parent2) continue;

    if (prHead !== parent2) {
      mismatches.push({
        prNumber: pr.number,
        prId: pr.id || null,
        queueEntryId: entry.id || null,
        position: entry.position ?? null,
        prHeadSha: prHead,
        queuedParent2Sha: parent2,
        reason: 'MERGE_GROUP_TIP_SHA_MISMATCH',
      });
    }
  }
  return mismatches;
}

/**
 * Dorfman (1943) / Bavand & Rigby (2021) dynamic optimal batch-size calculator
 * paired with Little (1961) / Kingman (1961) bulk-service utilization telemetry.
 */
export function computeDorfmanBatchPlan({
  failureRate,
  arrivalRatePerHr = 10,
  suiteMinutes = 30,
  minBatch = 3,
  maxBatch = 10,
}) {
  if (typeof failureRate !== 'number' || !Number.isFinite(failureRate) || failureRate <= 0 || failureRate >= 1) {
    throw new RangeError('computeDorfmanBatchPlan: failureRate p must satisfy 0 < p < 1');
  }
  if (typeof suiteMinutes !== 'number' || !Number.isFinite(suiteMinutes) || suiteMinutes <= 0) {
    throw new RangeError('computeDorfmanBatchPlan: suiteMinutes must be > 0');
  }
  if (typeof arrivalRatePerHr !== 'number' || !Number.isFinite(arrivalRatePerHr) || arrivalRatePerHr < 0) {
    throw new RangeError('computeDorfmanBatchPlan: arrivalRatePerHr must be >= 0');
  }

  // Batching ceases to beat individual testing once p >= 0.40 (Beheshtian et al. 2021)
  const rawOptimal = failureRate >= 0.4 ? 1 : Math.floor(1 / Math.sqrt(failureRate));
  const optimalBatchSize =
    failureRate >= 0.4 ? 1 : Math.min(Math.max(rawOptimal, minBatch), maxBatch);

  const allPassProb = Math.pow(1 - failureRate, optimalBatchSize);
  const bisectSteps = optimalBatchSize > 1 ? Math.ceil(Math.log2(optimalBatchSize)) : 0;
  const expectedBuildsPerBatch = 1 + (1 - allPassProb) * bisectSteps;

  const expectedMergedPerBatch = optimalBatchSize * (1 - failureRate);
  const expectedMinutesPerBatch = expectedBuildsPerBatch * suiteMinutes;
  const effectiveServiceRatePerHr = (expectedMergedPerBatch / expectedMinutesPerBatch) * 60;
  const baselineSinglePrRatePerHr = ((1 - failureRate) / suiteMinutes) * 60;
  const speedupVsAllGreen = effectiveServiceRatePerHr / baselineSinglePrRatePerHr;
  const utilizationRho =
    effectiveServiceRatePerHr > 0 ? arrivalRatePerHr / effectiveServiceRatePerHr : Number.POSITIVE_INFINITY;

  return {
    failureRate: Number(failureRate.toFixed(4)),
    optimalBatchSize,
    allPassProbability: Number(allPassProb.toFixed(4)),
    expectedBuildsPerBatch: Number(expectedBuildsPerBatch.toFixed(3)),
    effectiveServiceRatePerHr: Number(effectiveServiceRatePerHr.toFixed(2)),
    baselineSinglePrRatePerHr: Number(baselineSinglePrRatePerHr.toFixed(2)),
    speedupVsAllGreen: Number(speedupVsAllGreen.toFixed(2)),
    utilizationRho: Number(utilizationRho.toFixed(3)),
    queueStable: utilizationRho < 0.85,
  };
}

/**
 * Component 5 (BOTTLENECK-OS-01): Detect Head-of-Line (HoL) UNMERGEABLE / CONFLICTING
 * merge queue entries with 2-poll hysteresis (NC-MQ-HOL-HYSTERESIS).
 *
 * Fail-closed invariants:
 *  - NEVER flags entries whose `pullRequest.mergeable === 'UNKNOWN'` or transient states.
 *  - Requires confirmation across 2 polls (present in `priorUnmergeableIds` when
 *    `requireTwoPolls === true`) before emitting an auto-dequeue recommendation,
 *    preventing thrashing immediately after a branch push.
 *
 * @param {{
 *   queueEntries: Array<{
 *     id?: string,
 *     position?: number,
 *     state?: string,
 *     pullRequest?: { id?: string, number?: number, mergeable?: string }
 *   }>,
 *   priorUnmergeableIds?: Iterable<string>,
 *   requireTwoPolls?: boolean
 * }} input
 */
export function findUnmergeableHeadOfLineEntries({
  queueEntries,
  priorUnmergeableIds = [],
  requireTwoPolls = true,
}) {
  if (!Array.isArray(queueEntries)) {
    throw new TypeError('findUnmergeableHeadOfLineEntries: queueEntries must be an array');
  }
  const priorSet = new Set(priorUnmergeableIds);
  const candidates = [];
  const confirmed = [];

  for (const entry of queueEntries) {
    const pr = entry?.pullRequest;
    if (!pr?.number) continue;
    const entryState = String(entry?.state || '').toUpperCase();
    const prMergeable = String(pr?.mergeable || '').toUpperCase();

    // Explicitly skip GitHub's transient UNKNOWN mergeability computation state
    if (entryState !== 'UNMERGEABLE' && prMergeable === 'UNKNOWN') continue;

    const isBroken = entryState === 'UNMERGEABLE' || prMergeable === 'CONFLICTING';
    if (!isBroken) continue;

    const key = entry.id || `pr-${pr.number}`;
    const item = {
      prNumber: pr.number,
      prId: pr.id || null,
      queueEntryId: entry.id || null,
      position: entry.position ?? null,
      queueState: entryState || 'UNKNOWN',
      prMergeable: prMergeable || 'UNKNOWN',
      reason: entryState === 'UNMERGEABLE' ? 'QUEUE_ENTRY_UNMERGEABLE' : 'PR_CONFLICTING_IN_QUEUE',
    };
    candidates.push(item);

    if (!requireTwoPolls || priorSet.has(key)) {
      confirmed.push(item);
    }
  }

  return { candidates, confirmed };
}

/**
 * Pure top-level planner combining Zombie Reaper, Tip-SHA Drift Detector,
 * 2-poll HoL UNMERGEABLE Guard, and Dorfman/Kingman telemetry.
 */
export function planQueueHygieneActions({
  activeQueueEntries,
  workflowRuns,
  targetBranch = 'main',
  failureRate = 0.04,
  arrivalRatePerHr = 10,
  suiteMinutes = 30,
  priorUnmergeableIds = [],
  requireTwoPolls = true,
}) {
  const supersededRuns = findSupersededMergeGroupRuns({
    activeQueueEntries,
    workflowRuns,
    targetBranch,
  });
  const tipShaMismatches = findTipShaMismatches({ queueEntries: activeQueueEntries });
  const unmergeableHol = findUnmergeableHeadOfLineEntries({
    queueEntries: activeQueueEntries,
    priorUnmergeableIds,
    requireTwoPolls,
  });
  const dorfmanPlan = computeDorfmanBatchPlan({
    failureRate,
    arrivalRatePerHr,
    suiteMinutes,
  });

  return {
    supersededRuns,
    tipShaMismatches,
    unmergeableHolCandidates: unmergeableHol.candidates,
    unmergeableHolConfirmed: unmergeableHol.confirmed,
    dorfmanPlan,
  };
}

function fetchAllNonTerminalMergeGroupRuns(owner, repo) {
  const byId = new Map();
  for (const status of NON_TERMINAL_STATUSES) {
    let page = 1;
    while (page <= 10) {
      const raw = execFileSync(
        'gh',
        [
          'api',
          `repos/${owner}/${repo}/actions/runs?event=merge_group&status=${status}&per_page=100&page=${page}`,
        ],
        { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 },
      );
      const parsed = JSON.parse(raw);
      const runs = Array.isArray(parsed?.workflow_runs) ? parsed.workflow_runs : [];
      for (const run of runs) {
        if (run?.id != null && !byId.has(run.id)) byId.set(run.id, run);
      }
      if (runs.length < 100) break;
      page += 1;
    }
  }
  return [...byId.values()];
}

function fetchAllMergeQueueEntries(owner, repo, targetBranch = 'main') {
  const allEntries = [];
  let cursor = null;
  let guard = 0;

  while (guard < 20) {
    guard += 1;
    const afterClause = cursor ? `, after: ${JSON.stringify(cursor)}` : '';
    const mqQuery = `{
      repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) {
        mergeQueue(branch: ${JSON.stringify(targetBranch)}) {
          entries(first: 100${afterClause}) {
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              position
              state
              baseCommit { oid }
              headCommit { oid parents(first: 2) { nodes { oid } } }
              pullRequest { id number headRefOid mergeable }
            }
          }
        }
      }
    }`;
    const mqRaw = execFileSync('gh', ['api', 'graphql', '-f', `query=${mqQuery}`], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
    const page = extractMergeQueuePage(JSON.parse(mqRaw));
    allEntries.push(...page.nodes);
    if (!page.hasNextPage || !page.endCursor) break;
    cursor = page.endCursor;
  }

  return allEntries;
}

function fetchLiveRunsThenQueue(owner, repo, targetBranch = 'main') {
  // Fetch runs BEFORE queue so any merge_group created between calls is guaranteed
  // to appear in activeQueueEntries and cannot be falsely classified as superseded.
  const workflowRuns = fetchAllNonTerminalMergeGroupRuns(owner, repo);
  const activeQueueEntries = fetchAllMergeQueueEntries(owner, repo, targetBranch);
  return { activeQueueEntries, workflowRuns };
}

function runCli() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || 'KEYFLOWOS/KEYFLOWOS').split('/');
  const targetBranch = process.env.MQ_TARGET_BRANCH || 'main';

  const { activeQueueEntries, workflowRuns } = fetchLiveRunsThenQueue(owner, repo, targetBranch);
  const plan = planQueueHygieneActions({
    activeQueueEntries,
    workflowRuns,
    targetBranch,
  });

  const actionsTaken = [];
  const mutationErrors = [];

  if (apply) {
    for (const run of plan.supersededRuns) {
      try {
        execFileSync('gh', ['api', '-X', 'POST', `repos/${owner}/${repo}/actions/runs/${run.id}/cancel`], {
          stdio: 'pipe',
        });
        actionsTaken.push(`Canceled superseded run ${run.id} (${run.name}, ${run.headBranch})`);
      } catch (err) {
        const msg = `Failed to cancel run ${run.id}: ${err.message.split('\n')[0]}`;
        // 409 Conflict indicates the run already finished between list and cancel (benign race)
        if (/HTTP 409|already completed|cannot cancel/i.test(err.message)) {
          actionsTaken.push(`Already finished run ${run.id}`);
        } else {
          mutationErrors.push(msg);
        }
      }
    }

    if (plan.tipShaMismatches.length > 0 || plan.unmergeableHolCandidates.length > 0) {
      // Second confirmation poll (NC-MQ-HOL-HYSTERESIS & drift re-verification):
      // Re-read current merge queue before dequeueing so transient UNKNOWN states
      // or freshly re-enqueued healthy PRs are never falsely evicted.
      const freshEntries = fetchAllMergeQueueEntries(owner, repo, targetBranch);
      const freshMismatches = new Map(
        findTipShaMismatches({ queueEntries: freshEntries }).map((m) => [m.queueEntryId, m]),
      );
      const dequeuedPrIds = new Set();

      for (const drift of plan.tipShaMismatches) {
        if (!drift.prId || !drift.queueEntryId || !freshMismatches.has(drift.queueEntryId)) {
          actionsTaken.push(`Skipped PR #${drift.prNumber}: queue entry already replaced or resolved`);
          continue;
        }
        try {
          // GitHub GraphQL DequeuePullRequestInput schema requires field `id: ID!` (the PullRequest node ID).
          const mutation = `mutation { dequeuePullRequest(input: { id: ${JSON.stringify(drift.prId)} }) { mergeQueueEntry { id } } }`;
          execFileSync('gh', ['api', 'graphql', '-f', `query=${mutation}`], { stdio: 'pipe' });
          dequeuedPrIds.add(drift.prId);
          actionsTaken.push(
            `Dequeued drifted PR #${drift.prNumber} (entry ${drift.queueEntryId}, tip ${drift.prHeadSha.slice(0, 9)} != queued parent2 ${drift.queuedParent2Sha.slice(0, 9)})`,
          );
        } catch (err) {
          mutationErrors.push(`Failed to dequeue PR #${drift.prNumber}: ${err.message.split('\n')[0]}`);
        }
      }

      if (plan.unmergeableHolCandidates.length > 0) {
        const priorIds = plan.unmergeableHolCandidates.map((c) => c.queueEntryId || `pr-${c.prNumber}`);
        const confirmedHol = findUnmergeableHeadOfLineEntries({
          queueEntries: freshEntries,
          priorUnmergeableIds: priorIds,
          requireTwoPolls: true,
        }).confirmed;

        for (const hol of confirmedHol) {
          if (!hol.prId || dequeuedPrIds.has(hol.prId)) continue;
          try {
            const mutation = `mutation { dequeuePullRequest(input: { id: ${JSON.stringify(hol.prId)} }) { mergeQueueEntry { id } } }`;
            execFileSync('gh', ['api', 'graphql', '-f', `query=${mutation}`], { stdio: 'pipe' });
            dequeuedPrIds.add(hol.prId);
            actionsTaken.push(
              `Dequeued 2-poll confirmed UNMERGEABLE HoL PR #${hol.prNumber} (pos #${hol.position}, state=${hol.queueState}, mergeable=${hol.prMergeable})`,
            );
          } catch (err) {
            mutationErrors.push(
              `Failed to dequeue UNMERGEABLE PR #${hol.prNumber}: ${err.message.split('\n')[0]}`,
            );
          }
        }
      }
    }
  }

  const lines = [
    `## CI-QUEUE-HYGIENE-01 Report (${apply ? 'APPLY' : 'DRY-RUN'})`,
    '',
    `- **Target branch:** \`${targetBranch}\``,
    `- **Active queue entries protected:** ${activeQueueEntries.length} (full paginated snapshot)`,
    `- **Non-terminal \`merge_group\` runs scanned:** ${workflowRuns.length}`,
    `- **Superseded zombie \`merge_group\` runs found:** ${plan.supersededRuns.length}`,
    `- **Tip-SHA drift mismatches found:** ${plan.tipShaMismatches.length}`,
    `- **UNMERGEABLE HoL candidates found:** ${plan.unmergeableHolCandidates.length}`,
    `- **Dorfman optimal batch size ($k^*$ at $p=${plan.dorfmanPlan.failureRate}$):** \`${plan.dorfmanPlan.optimalBatchSize}\` (${plan.dorfmanPlan.speedupVsAllGreen}× vs ALLGREEN, $\\rho=${plan.dorfmanPlan.utilizationRho}$)`,
  ];
  if (actionsTaken.length > 0) {
    lines.push('', '### Actions Applied');
    for (const a of actionsTaken) lines.push(`- ${a}`);
  }
  if (mutationErrors.length > 0) {
    lines.push('', '### Mutation Errors (Fail-Closed)');
    for (const e of mutationErrors) lines.push(`- ${e}`);
  }
  process.stdout.write(lines.join('\n') + '\n');

  if (mutationErrors.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
