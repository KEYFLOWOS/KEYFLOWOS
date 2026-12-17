#!/usr/bin/env node
/**
 * Multi-Chat PR Convergence Conductor (deterministic, fail-closed).
 *
 * Solves cross-chat / cross-tool PR stagnation by governing all PRs targeting
 * `main` (regardless of branch prefix: wave-d/*, genesis/*, feat/*, fix/*,
 * chore/*, dependabot/*) through an explicit 3-label contract:
 *   - `auto-converge`: opt-in for automated branch refresh and GitHub Merge Queue
 *     admission once ALL required checks pass (`mergeStateStatus === 'CLEAN'`).
 *   - `hold-for-audit`: hard stop. NEVER enqueued or auto-updated even if
 *     `auto-converge` is also present.
 *   - `needs-conflict-resolution`: auto-applied when a PR is CONFLICTING so the
 *     owning chat sees the exact merge conflict immediately.
 *
 * Security & Constitutional Guardrails:
 *   - NEVER bypasses required checks or GitHub Merge Queue (no admin merge).
 *   - NEVER touches production deployment (human-only per D-239/D-240).
 *   - Throttles branch updates to `maxUpdatesPerRun` (default 3) per sweep to
 *     prevent CI runner stampedes.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LABEL_AUTO_CONVERGE = 'auto-converge';
export const LABEL_HOLD_FOR_AUDIT = 'hold-for-audit';
export const LABEL_NEEDS_CONFLICT_RESOLUTION = 'needs-conflict-resolution';

/**
 * Pure deterministic planner over open PR metadata.
 *
 * @param {Array<{
 *   number: number,
 *   baseRefName: string,
 *   headRefName: string,
 *   isDraft: boolean,
 *   mergeable: string,
 *   mergeStateStatus: string,
 *   isInMergeQueue: boolean,
 *   labels: string[],
 *   hasFailedChecks?: boolean,
 *   isBehindBase?: boolean
 * }>} prs
 * @param {{ maxUpdatesPerRun?: number, baseBranch?: string }} [options]
 */
export function planConvergenceActions(prs, options = {}) {
  const maxUpdatesPerRun = Number.isInteger(options.maxUpdatesPerRun) && options.maxUpdatesPerRun >= 0
    ? options.maxUpdatesPerRun
    : 3;
  const baseBranch = options.baseBranch || 'main';
  // GitHub platform policy: update-branch calls made with the default GITHUB_TOKEN
  // do NOT trigger pull_request workflows, which strands PRs with 0 CI checks.
  // Because main uses strict_required_status_checks_policy=false + Merge Queue,
  // CLEAN PRs enter the Merge Queue directly without update-branch; only enable
  // update-branch when a workflow-triggering PAT/App token is explicitly configured.
  const allowUpdateBranch = options.allowUpdateBranch === true;

  const actions = {
    enqueue: [],
    updateBranch: [],
    markConflicting: [],
    skipped: [],
  };

  // Stable deterministic ordering: lowest PR number first (FIFO convergence)
  const sorted = [...prs].sort((a, b) => a.number - b.number);

  for (const pr of sorted) {
    const labels = new Set(pr.labels || []);

    if (pr.baseRefName !== baseBranch) {
      actions.skipped.push({ number: pr.number, reason: `non-default base (${pr.baseRefName})` });
      continue;
    }

    if (labels.has(LABEL_HOLD_FOR_AUDIT)) {
      actions.skipped.push({ number: pr.number, reason: 'hold-for-audit hard stop' });
      continue;
    }

    if (pr.isDraft) {
      actions.skipped.push({ number: pr.number, reason: 'draft PR' });
      continue;
    }

    if (pr.isInMergeQueue) {
      actions.skipped.push({ number: pr.number, reason: 'already in merge queue' });
      continue;
    }

    if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY') {
      if (!labels.has(LABEL_NEEDS_CONFLICT_RESOLUTION)) {
        actions.markConflicting.push(pr.number);
      } else {
        actions.skipped.push({ number: pr.number, reason: 'already marked needs-conflict-resolution' });
      }
      continue;
    }

    if (!labels.has(LABEL_AUTO_CONVERGE)) {
      actions.skipped.push({ number: pr.number, reason: 'missing auto-converge label' });
      continue;
    }

    if (pr.mergeStateStatus === 'CLEAN' && pr.mergeable === 'MERGEABLE') {
      actions.enqueue.push(pr.number);
      continue;
    }

    if (pr.hasPendingChecks === true) {
      actions.skipped.push({ number: pr.number, reason: 'CI checks in progress (do not interrupt)' });
      continue;
    }

    const needsRefresh = pr.mergeStateStatus === 'BEHIND' || (pr.isBehindBase === true && pr.hasFailedChecks === true);
    if (allowUpdateBranch && needsRefresh && !labels.has(LABEL_NEEDS_CONFLICT_RESOLUTION)) {
      if (actions.updateBranch.length < maxUpdatesPerRun) {
        actions.updateBranch.push(pr.number);
      } else {
        actions.skipped.push({ number: pr.number, reason: 'update-branch throttled for this sweep' });
      }
      continue;
    }

    actions.skipped.push({ number: pr.number, reason: `awaiting checks (${pr.mergeStateStatus})` });
  }

  return actions;
}

function ghJson(args) {
  const out = execFileSync('gh', args, { encoding: 'utf8' });
  return JSON.parse(out);
}

function fetchOpenPrsAndQueue(owner, repo) {
  const query = `
    query($owner: String!, $repo: String!) {
      repository(owner: $owner, name: $repo) {
        defaultBranchRef { target { oid } }
        mergeQueue(branch: "main") {
          entries(first: 50) { nodes { pullRequest { number } } }
        }
        pullRequests(states: OPEN, first: 50, orderBy: { field: CREATED_AT, direction: ASC }) {
          nodes {
            id
            number
            baseRefName
            headRefName
            baseRefOid
            isDraft
            mergeable
            mergeStateStatus
            labels(first: 20) { nodes { name } }
            commits(last: 1) {
              nodes {
                commit {
                  statusCheckRollup {
                    contexts(first: 50) {
                      nodes {
                        __typename
                        ... on CheckRun { conclusion status }
                        ... on StatusContext { state }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  `;
  const data = ghJson([
    'api',
    'graphql',
    '-f', `query=${query}`,
    '-f', `owner=${owner}`,
    '-f', `repo=${repo}`,
  ]);

  const repoNode = data.data.repository;
  const mainOid = repoNode.defaultBranchRef?.target?.oid || '';
  const queued = new Set(
    (repoNode.mergeQueue?.entries?.nodes || []).map((n) => n?.pullRequest?.number).filter(Boolean),
  );

  const prs = (repoNode.pullRequests?.nodes || []).map((pr) => {
    const contexts = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes || [];
    const hasFailedChecks = contexts.some(
      (c) => c.conclusion === 'FAILURE' || c.conclusion === 'TIMED_OUT' || c.state === 'FAILURE' || c.state === 'ERROR',
    );
    const hasPendingChecks = contexts.some(
      (c) => c.status === 'IN_PROGRESS' || c.status === 'QUEUED' || c.status === 'PENDING' || c.state === 'PENDING',
    );
    return {
      id: pr.id,
      number: pr.number,
      baseRefName: pr.baseRefName,
      headRefName: pr.headRefName,
      isDraft: pr.isDraft,
      mergeable: pr.mergeable,
      mergeStateStatus: pr.mergeStateStatus,
      isInMergeQueue: queued.has(pr.number),
      labels: (pr.labels?.nodes || []).map((l) => l.name),
      hasFailedChecks,
      hasPendingChecks,
      isBehindBase: Boolean(mainOid && pr.baseRefOid && pr.baseRefOid !== mainOid),
    };
  });

  return prs;
}

function runCli() {
  const dryRun = process.argv.includes('--dry-run');
  const fullRepo = process.env.GITHUB_REPOSITORY || 'KEYFLOWOS/KEYFLOWOS';
  const [owner, repo] = fullRepo.split('/');
  const maxUpdates = Number(process.env.MAX_UPDATES_PER_RUN || '3');
  const allowUpdateBranch = process.env.CONVERGENCE_ALLOW_UPDATE_BRANCH === 'true';

  const prs = fetchOpenPrsAndQueue(owner, repo);
  const byNumber = new Map(prs.map((p) => [p.number, p]));
  const plan = planConvergenceActions(prs, {
    maxUpdatesPerRun: Number.isFinite(maxUpdates) ? maxUpdates : 3,
    allowUpdateBranch,
  });

  console.log(JSON.stringify({ repository: fullRepo, dryRun, openPrCount: prs.length, plan }, null, 2));
  if (dryRun) return;

  for (const num of plan.markConflicting) {
    try {
      execFileSync('gh', ['pr', 'edit', String(num), '--repo', fullRepo, '--add-label', LABEL_NEEDS_CONFLICT_RESOLUTION], {
        stdio: 'inherit',
      });
    } catch (err) {
      console.error(`WARN: failed to label #${num} conflicting:`, err.message);
    }
  }

  for (const num of plan.enqueue) {
    const pr = byNumber.get(num);
    if (!pr?.id) continue;
    try {
      execFileSync(
        'gh',
        [
          'api',
          'graphql',
          '-f',
          'query=mutation($id: ID!) { enqueuePullRequest(input: { pullRequestId: $id }) { mergeQueueEntry { position state } } }',
          '-f',
          `id=${pr.id}`,
        ],
        { stdio: 'inherit' },
      );
      console.log(`Enqueued PR #${num} into GitHub Merge Queue.`);
    } catch (err) {
      console.error(`WARN: failed to enqueue #${num}:`, err.message);
    }
  }

  for (const num of plan.updateBranch) {
    try {
      execFileSync('gh', ['api', '-X', 'PUT', `repos/${fullRepo}/pulls/${num}/update-branch`], {
        stdio: 'inherit',
      });
      console.log(`Updated branch for PR #${num} from main.`);
    } catch (err) {
      const msg = String(err.stderr || err.message || '');
      if (msg.includes('merge conflict')) {
        try {
          execFileSync('gh', ['pr', 'edit', String(num), '--repo', fullRepo, '--add-label', LABEL_NEEDS_CONFLICT_RESOLUTION], {
            stdio: 'inherit',
          });
        } catch {
          // ignore secondary label failure
        }
      }
      console.error(`WARN: failed to update-branch #${num}:`, msg);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
