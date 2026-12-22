#!/usr/bin/env node
/**
 * CI-SPEED-02A: Cryptographic `merge_group` Tree-SHA receipt verifier for `push` to `main`.
 *
 * Eliminates the 100% duplicate ~114 runner-minute `push`-to-`main` CI storm triggered
 * 2 seconds after GitHub Merge Queue (`ALLGREEN`, `merge_method: MERGE`) already ran
 * full `.github/workflows/ci-cd.yml` and passed `CI verdict (gating jobs)` on the exact
 * same commit SHA and Git Merkle tree SHA (`HEAD^{tree}`).
 *
 * Fail-closed contract:
 *   1. Validates `repository`, `headSha` (40-hex), `headTreeSha` (40-hex), and `token`.
 *   2. Queries GitHub Actions runs for `.github/workflows/ci-cd.yml` filtered to
 *      `head_sha` + `event=merge_group` (with origin/path-validated Link pagination).
 *   3. Accepts a run ONLY when ALL of the following hold:
 *        - run.head_sha === headSha
 *        - run.path === '.github/workflows/ci-cd.yml'
 *        - run.event === 'merge_group'
 *        - run.head_branch starts with 'gh-readonly-queue/main/'
 *        - run.status === 'completed' && run.conclusion === 'success'
 *        - commit's Git tree SHA equals headTreeSha (from head_commit.tree_id or /git/commits/<sha>)
 *        - newest matching run's latest-attempt job named 'CI verdict (gating jobs)'
 *          completed with status === 'completed' && conclusion === 'success'
 *   4. On ANY miss (direct push bypassing Merge Queue, tree mismatch, wrong workflow,
 *      incomplete/failed verdict, or API failure): fails closed! Optionally dispatches
 *      fallback full `ci-cd.yml` on `main` (when dispatchOnMiss is true) and throws / exits 1
 *      so `main-red-alert.yml` immediately flags unverified commits on `main`.
 *
 * Pure Node 22 built-ins only (zero external dependencies, D-403 compliant).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const SHA_40_RE = /^[0-9a-f]{40}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SAFE_WORKFLOW_FILE_RE = /^[A-Za-z0-9._-]+\.ya?ml$/;
const MERGE_QUEUE_BRANCH_PREFIX = 'gh-readonly-queue/main/';
const GITHUB_API_ORIGIN = 'https://api.github.com';
const MAX_PAGES = 10;

function validateRepository(repository) {
  if (typeof repository !== 'string' || !REPO_RE.test(repository)) {
    throw new Error(`Invalid repository: ${JSON.stringify(repository)}`);
  }
  const [owner, repo] = repository.split('/');
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    throw new Error(`Invalid repository (path traversal): ${JSON.stringify(repository)}`);
  }
  return repository;
}

function validateSha(label, value) {
  if (typeof value !== 'string' || !SHA_40_RE.test(value)) {
    throw new Error(`Invalid ${label}: expected 40 lowercase hex chars, got ${JSON.stringify(value)}`);
  }
  return value;
}

function validateWorkflowFile(workflowFile) {
  if (typeof workflowFile !== 'string' || !SAFE_WORKFLOW_FILE_RE.test(workflowFile) || workflowFile.includes('..')) {
    throw new Error(`Invalid workflowFile: ${JSON.stringify(workflowFile)}`);
  }
  return workflowFile;
}

function parseNextLink(linkHeader, repository) {
  if (!linkHeader || typeof linkHeader !== 'string') return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = /^\s*<([^>]+)>\s*;\s*rel="next"\s*$/i.exec(part);
    if (!match) continue;
    let parsed;
    try {
      parsed = new URL(match[1]);
    } catch {
      throw new Error(`unsafe Link rel="next": unparseable URL`);
    }
    const allowedPrefix1 = `/repos/${repository}/`;
    const allowedPrefix2 = `/repositories/`;
    if (
      parsed.origin !== GITHUB_API_ORIGIN ||
      parsed.username ||
      parsed.password ||
      (!parsed.pathname.startsWith(allowedPrefix1) && !parsed.pathname.startsWith(allowedPrefix2))
    ) {
      throw new Error(`unsafe Link rel="next": ${parsed.href}`);
    }
    return parsed.href;
  }
  return null;
}

async function githubGetJson(url, token, fetchImpl) {
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'keyflowos-main-push-guard',
    },
  });
  if (!res || !res.ok) {
    const body = res && typeof res.text === 'function' ? await res.text().catch(() => '') : '';
    throw new Error(`GitHub API GET ${url} failed with HTTP ${res?.status ?? 'unknown'}: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const link = res.headers && typeof res.headers.get === 'function' ? res.headers.get('link') : null;
  return { data, link };
}

async function fetchPaginatedArray(initialUrl, key, token, repository, fetchImpl) {
  const items = [];
  let url = initialUrl;
  let pages = 0;
  while (url && pages < MAX_PAGES) {
    pages += 1;
    const { data, link } = await githubGetJson(url, token, fetchImpl);
    const pageItems = Array.isArray(data?.[key]) ? data[key] : [];
    items.push(...pageItems);
    url = parseNextLink(link, repository);
  }
  return items;
}

async function resolveCommitTreeSha(run, repository, headSha, token, fetchImpl) {
  const inlineTree = run?.head_commit?.tree_id;
  if (typeof inlineTree === 'string' && SHA_40_RE.test(inlineTree)) {
    return inlineTree;
  }
  const commitUrl = `${GITHUB_API_ORIGIN}/repos/${repository}/git/commits/${headSha}`;
  const { data } = await githubGetJson(commitUrl, token, fetchImpl);
  const treeSha = data?.tree?.sha;
  if (typeof treeSha !== 'string' || !SHA_40_RE.test(treeSha)) {
    throw new Error(`Unable to resolve git tree SHA for commit ${headSha}`);
  }
  return treeSha;
}

async function dispatchFallbackCi(repository, workflowFile, ref, token, fetchImpl) {
  const url = `${GITHUB_API_ORIGIN}/repos/${repository}/actions/workflows/${workflowFile}/dispatches`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'keyflowos-main-push-guard',
    },
    body: JSON.stringify({ ref }),
  });
  if (!res || !res.ok) {
    const body = res && typeof res.text === 'function' ? await res.text().catch(() => '') : '';
    throw new Error(`Fallback CI dispatch failed with HTTP ${res?.status ?? 'unknown'}: ${body.slice(0, 200)}`);
  }
  return true;
}

/**
 * Verify that `headSha` (with exact Merkle tree `headTreeSha`) already passed
 * `gateName` in a completed `success` `merge_group` run of `.github/workflows/${workflowFile}`
 * on `gh-readonly-queue/main/...`.
 */
export async function verifyMainPushReceipt(ctx, fetchImpl = globalThis.fetch) {
  if (!ctx || typeof ctx !== 'object') {
    throw new Error('Missing verification context');
  }
  const token = ctx.token;
  if (typeof token !== 'string' || token.trim() === '') {
    throw new Error('Missing GitHub token');
  }
  const repository = validateRepository(ctx.repository);
  const headSha = validateSha('headSha', ctx.headSha);
  const headTreeSha = validateSha('headTreeSha', ctx.headTreeSha);
  const workflowFile = validateWorkflowFile(ctx.workflowFile ?? 'ci-cd.yml');
  const expectedPath = `.github/workflows/${workflowFile}`;
  const gateName = typeof ctx.gateName === 'string' && ctx.gateName.trim() !== '' ? ctx.gateName.trim() : 'CI verdict (gating jobs)';
  const dispatchOnMiss = Boolean(ctx.dispatchOnMiss);
  const fallbackRef = typeof ctx.fallbackRef === 'string' && ctx.fallbackRef.trim() !== '' ? ctx.fallbackRef.trim() : 'main';

  const runsUrl = `${GITHUB_API_ORIGIN}/repos/${repository}/actions/workflows/${workflowFile}/runs?head_sha=${headSha}&event=merge_group&per_page=100`;
  const allRuns = await fetchPaginatedArray(runsUrl, 'workflow_runs', token, repository, fetchImpl);

  const candidates = allRuns
    .filter(
      (run) =>
        run &&
        run.head_sha === headSha &&
        run.path === expectedPath &&
        run.event === 'merge_group' &&
        typeof run.head_branch === 'string' &&
        run.head_branch.startsWith(MERGE_QUEUE_BRANCH_PREFIX) &&
        run.status === 'completed' &&
        run.conclusion === 'success' &&
        Number.isInteger(run.id) &&
        run.id > 0,
    )
    .sort((a, b) => b.id - a.id);

  let rejectionReason = `No completed successful merge_group run of ${expectedPath} on ${MERGE_QUEUE_BRANCH_PREFIX}* found for ${headSha}`;

  for (const run of candidates) {
    const commitTreeSha = await resolveCommitTreeSha(run, repository, headSha, token, fetchImpl);
    if (commitTreeSha !== headTreeSha) {
      rejectionReason = `Tree SHA mismatch for merge_group run ${run.id}: expected ${headTreeSha}, got ${commitTreeSha}`;
      continue;
    }

    const jobsUrl = `${GITHUB_API_ORIGIN}/repos/${repository}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`;
    const jobs = await fetchPaginatedArray(jobsUrl, 'jobs', token, repository, fetchImpl);
    const verdictJobs = jobs.filter((job) => job && job.name === gateName);

    if (verdictJobs.length === 0) {
      rejectionReason = `merge_group run ${run.id} has no '${gateName}' job`;
      continue;
    }

    const allVerdictsGreen = verdictJobs.every((job) => job.status === 'completed' && job.conclusion === 'success');
    if (!allVerdictsGreen) {
      const states = verdictJobs.map((j) => `${j.status}/${j.conclusion ?? 'none'}`).join(', ');
      rejectionReason = `merge_group run ${run.id} '${gateName}' did not conclude success (${states})`;
      continue;
    }

    return {
      verified: true,
      runId: run.id,
      runUrl: typeof run.html_url === 'string' ? run.html_url : `https://github.com/${repository}/actions/runs/${run.id}`,
      verdictJobId: verdictJobs[0].id ?? null,
      headBranch: run.head_branch,
      headSha,
      headTreeSha,
      dispatchedFallback: false,
    };
  }

  let dispatchedFallback = false;
  if (dispatchOnMiss) {
    dispatchedFallback = await dispatchFallbackCi(repository, workflowFile, fallbackRef, token, fetchImpl);
  }

  return {
    verified: false,
    reason: rejectionReason,
    headSha,
    headTreeSha,
    dispatchedFallback,
  };
}

function writeStepSummary(summaryPath, lines) {
  if (!summaryPath) return;
  fs.appendFileSync(summaryPath, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const repository = process.env.GITHUB_REPOSITORY || '';
  const headSha = (process.env.HEAD_SHA || process.env.GITHUB_SHA || '').trim();
  const headTreeSha =
    (process.env.HEAD_TREE_SHA || '').trim() ||
    execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
  const dispatchOnMiss = (process.env.DISPATCH_FALLBACK_ON_MISS ?? 'true') !== 'false';
  const summaryPath = process.env.GITHUB_STEP_SUMMARY || '';

  const receipt = await verifyMainPushReceipt({
    token,
    repository,
    headSha,
    headTreeSha,
    workflowFile: 'ci-cd.yml',
    gateName: 'CI verdict (gating jobs)',
    dispatchOnMiss,
    fallbackRef: 'main',
  });

  if (receipt.verified) {
    const msg = `VERIFIED: push to main commit ${receipt.headSha} (tree ${receipt.headTreeSha}) already passed 'CI verdict (gating jobs)' in merge_group run ${receipt.runId} (${receipt.headBranch}). Duplicate ~114 runner-min push CI safely skipped.`;
    console.log(msg);
    writeStepSummary(summaryPath, [
      '### Main Push Guard — Verified Merge Queue Receipt',
      '',
      `- **Commit:** \`${receipt.headSha}\``,
      `- **Git Tree SHA:** \`${receipt.headTreeSha}\``,
      `- **Verified \`merge_group\` Run:** [#${receipt.runId}](${receipt.runUrl}) (\`${receipt.headBranch}\`)`,
      '- **Verdict Gate:** `CI verdict (gating jobs)` = `completed / success`',
      '- **Action:** Skipped duplicate full push CI (~114 runner-min saved, `0` checks weakened).',
    ]);
    return;
  }

  console.error(`ERROR: Main Push Guard failed closed: ${receipt.reason}`);
  if (receipt.dispatchedFallback) {
    console.error('Dispatched fallback full CI/CD Pipeline run on main.');
  }
  writeStepSummary(summaryPath, [
    '### Main Push Guard — Unverified Push to `main` (Failed Closed)',
    '',
    `- **Commit:** \`${receipt.headSha}\``,
    `- **Git Tree SHA:** \`${receipt.headTreeSha}\``,
    `- **Reason:** ${receipt.reason}`,
    `- **Fallback full CI dispatched:** \`${receipt.dispatchedFallback}\``,
  ]);
  process.exit(1);
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((err) => {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
