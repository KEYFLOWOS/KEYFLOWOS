#!/usr/bin/env node
/**
 * P288 (FG-AGENT-CONTROL-WAVE, D-331, Owner Ruling Option A #273 7257301298):
 *
 * Enforces dual independent review records on `wave/*` PRs via
 * `.agent-control/wave-reviews.yaml`, AND enforces fail-closed evaluation on
 * `merge_group` events (never passing silently when `github.head_ref` is empty).
 *
 * Zero external dependencies — runs on the runner image's Node (preserving
 * `scripts/ci/runtime-pin.spec.mjs` for `agent-control-gate.yml`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const FULL_SHA_RE = /^[0-9a-f]{40}$/;
const WAVE_REVIEWS_REL = '.agent-control/wave-reviews.yaml';

/**
 * Extract the positive integer PR number from a GitHub Merge Queue head ref
 * (`refs/heads/gh-readonly-queue/<base>/pr-<NUM>-<SHA>` or without `refs/heads/`).
 * Returns `null` when missing or unparseable (callers must fail closed).
 */
export function parseMergeGroupPrNumber(mergeGroupHeadRef) {
  if (typeof mergeGroupHeadRef !== 'string') return null;
  const trimmed = mergeGroupHeadRef.trim();
  const match = trimmed.match(/^(?:refs\/heads\/)?gh-readonly-queue\/[^/]+\/pr-([1-9][0-9]*)-[0-9a-fA-F]+$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

/**
 * Default git helper running against the checked-out repository.
 */
export function createGitAdapter(cwd = process.cwd()) {
  return {
    isAncestor(ancestorSha, descendantRef) {
      if (!FULL_SHA_RE.test(ancestorSha)) return false;
      try {
        execFileSync('git', ['cat-file', '-e', `${ancestorSha}^{commit}`], { cwd, stdio: 'ignore' });
        execFileSync('git', ['merge-base', '--is-ancestor', ancestorSha, descendantRef], { cwd, stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    },
    /**
     * Return all file paths edited after `reviewedHead` up to `targetRef` along
     * the first-parent lineage of the PR branch:
     *  - For non-merge commits: every changed file.
     *  - For merge commits (e.g. syncing `origin/main`): combined diff (`--cc`),
     *    which is empty for clean merges and lists any manual/evil-merge edits.
     */
    nonMergeTailFiles(reviewedHead, targetRef) {
      const commitsRaw = execFileSync(
        'git',
        ['rev-list', '--first-parent', `${reviewedHead}..${targetRef}`],
        { cwd, encoding: 'utf8' },
      ).trim();
      if (!commitsRaw) return [];
      const files = new Set();
      for (const sha of commitsRaw.split('\n').filter(Boolean)) {
        const parents = execFileSync('git', ['rev-list', '--parents', '-n', '1', sha], {
          cwd,
          encoding: 'utf8',
        })
          .trim()
          .split(/\s+/)
          .slice(1);
        const args =
          parents.length > 1
            ? ['diff-tree', '--cc', '--no-commit-id', '--name-only', '-r', sha]
            : ['diff-tree', '--no-commit-id', '--name-only', '-r', sha];
        const changed = execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
        for (const f of changed.split('\n').filter(Boolean)) {
          files.add(f);
        }
      }
      return [...files].sort();
    },
  };
}

/**
 * Validate `.agent-control/wave-reviews.yaml` contents, branch binding,
 * dual independent `CONFIRMED` reviewer records, and commit lineage.
 */
export function validateWaveReviewRecord({ yamlText, expectedBranch, headSha, git }) {
  if (typeof yamlText !== 'string' || yamlText.trim() === '') {
    return { ok: false, reason: 'WAVE_REVIEWS_MISSING: .agent-control/wave-reviews.yaml is missing or empty' };
  }
  let doc;
  try {
    doc = parseYaml(yamlText);
  } catch (err) {
    return {
      ok: false,
      reason: `WAVE_REVIEWS_INVALID_YAML: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, reason: 'WAVE_REVIEWS_INVALID_ROOT: expected YAML mapping' };
  }

  const waveBranch = typeof doc.wave_branch === 'string' ? doc.wave_branch.trim() : '';
  if (!waveBranch.startsWith('wave/')) {
    return { ok: false, reason: `WAVE_BRANCH_INVALID: wave_branch must start with wave/ (got "${waveBranch}")` };
  }
  if (waveBranch !== expectedBranch) {
    return {
      ok: false,
      reason: `WAVE_BRANCH_MISMATCH: wave_branch="${waveBranch}" does not match PR head "${expectedBranch}"`,
    };
  }

  const reviewedHead = typeof doc.reviewed_head === 'string' ? doc.reviewed_head.trim() : '';
  if (!FULL_SHA_RE.test(reviewedHead)) {
    return {
      ok: false,
      reason: `WAVE_REVIEWED_HEAD_INVALID: reviewed_head must be a full 40-char lowercase hex commit SHA (got "${reviewedHead}")`,
    };
  }

  const issueNum = Number(doc.control_room_issue);
  if (!Number.isSafeInteger(issueNum) || issueNum <= 0) {
    return { ok: false, reason: 'WAVE_CONTROL_ROOM_MISSING: control_room_issue must be a positive integer (e.g. 273)' };
  }

  if (!Array.isArray(doc.packets) || doc.packets.length === 0) {
    return { ok: false, reason: 'WAVE_PACKETS_EMPTY: packets must list at least one packet id' };
  }
  for (const pkt of doc.packets) {
    if (typeof pkt !== 'string' || pkt.trim() === '') {
      return { ok: false, reason: 'WAVE_PACKETS_INVALID: every packets entry must be a non-empty string' };
    }
  }

  if (!Array.isArray(doc.return_comments) || doc.return_comments.length === 0) {
    return { ok: false, reason: 'WAVE_RETURN_COMMENTS_EMPTY: return_comments must list at least one control-room comment id' };
  }
  for (const cid of doc.return_comments) {
    const n = Number(cid);
    if (!Number.isSafeInteger(n) || n <= 0) {
      return { ok: false, reason: `WAVE_RETURN_COMMENT_INVALID: invalid comment id "${String(cid)}"` };
    }
  }

  if (!Array.isArray(doc.reviews) || doc.reviews.length < 2) {
    return {
      ok: false,
      reason: `WAVE_REVIEWS_INSUFFICIENT: expected at least 2 independent CONFIRMED reviews, found ${Array.isArray(doc.reviews) ? doc.reviews.length : 0}`,
    };
  }

  const seenReviewers = new Set();
  for (let i = 0; i < doc.reviews.length; i += 1) {
    const r = doc.reviews[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      return { ok: false, reason: `WAVE_REVIEW_MALFORMED: reviews[${i}] must be a mapping` };
    }
    const reviewerId = typeof r.reviewer_id === 'string' ? r.reviewer_id.trim() : '';
    if (!reviewerId) {
      return { ok: false, reason: `WAVE_REVIEWER_ID_MISSING: reviews[${i}].reviewer_id is required` };
    }
    if (seenReviewers.has(reviewerId.toLowerCase())) {
      return { ok: false, reason: `WAVE_REVIEWER_DUPLICATE: duplicate reviewer_id "${reviewerId}"` };
    }
    seenReviewers.add(reviewerId.toLowerCase());

    const role = typeof r.role === 'string' ? r.role.trim() : '';
    if (!role) {
      return { ok: false, reason: `WAVE_REVIEWER_ROLE_MISSING: reviews[${i}].role is required` };
    }

    const verdict = typeof r.verdict === 'string' ? r.verdict.trim() : '';
    if (verdict !== 'CONFIRMED') {
      return {
        ok: false,
        reason: `WAVE_REVIEW_NOT_CONFIRMED: reviews[${i}] (${reviewerId}) verdict must be CONFIRMED, got "${verdict}"`,
      };
    }

    const revSha = typeof r.reviewed_sha === 'string' ? r.reviewed_sha.trim() : '';
    if (revSha !== reviewedHead) {
      return {
        ok: false,
        reason: `WAVE_REVIEW_SHA_MISMATCH: reviews[${i}] (${reviewerId}) reviewed_sha="${revSha}" != reviewed_head="${reviewedHead}"`,
      };
    }
  }

  const targetRef = headSha && FULL_SHA_RE.test(headSha) ? headSha : 'HEAD';
  if (!git.isAncestor(reviewedHead, targetRef)) {
    return {
      ok: false,
      reason: `WAVE_REVIEWED_HEAD_NOT_ANCESTOR: reviewed_head ${reviewedHead} is not an ancestor of ${targetRef}`,
    };
  }

  const tailFiles = git.nonMergeTailFiles(reviewedHead, targetRef);
  const nonControl = tailFiles.filter((f) => f !== WAVE_REVIEWS_REL);
  if (nonControl.length > 0) {
    return {
      ok: false,
      reason: `WAVE_POST_REVIEW_CODE_EDITED: non-merge commits after reviewed_head edited non-control files: ${nonControl.join(', ')}`,
    };
  }

  return {
    ok: true,
    mode: 'wave',
    waveBranch,
    reviewedHead,
    reviewers: [...seenReviewers],
    packets: doc.packets,
  };
}

/**
 * Default GitHub REST fetcher for resolving a queued PR during `merge_group`.
 */
async function defaultFetchPr({ repo, prNumber, token }) {
  if (!repo || !token) {
    throw new Error('Missing GITHUB_REPOSITORY or GITHUB_TOKEN');
  }
  const url = `https://api.github.com/repos/${repo}/pulls/${prNumber}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'keyflowos-agent-control-gate',
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API ${url} returned HTTP ${res.status}`);
  }
  return res.json();
}

/**
 * Validate packet-branch artifacts (`impl/*` or `pkt/*`) when invoked during `merge_group`.
 */
function validatePacketArtifactsInTree({ expectedBranch, readFile }) {
  const activeText = readFile('.agent-control/active-packet.yaml');
  const returnText = readFile('.agent-control/claude-return.yaml');
  if (!activeText || !returnText) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_ARTIFACTS_MISSING: ${expectedBranch} requires active-packet.yaml and claude-return.yaml`,
    };
  }
  let active;
  let ret;
  try {
    active = parseYaml(activeText);
    ret = parseYaml(returnText);
  } catch (err) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_YAML_INVALID: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (active?.implementation_branch !== expectedBranch || ret?.implementation_branch !== expectedBranch) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_BRANCH_MISMATCH: expected "${expectedBranch}", got active="${active?.implementation_branch}" return="${ret?.implementation_branch}"`,
    };
  }
  const status = typeof ret?.review_status === 'string' ? ret.review_status.trim() : '';
  if (status !== 'READY_TO_MERGE' && status !== 'ACCEPT_FOR_ADMISSION') {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_STATUS_NOT_ADMITTED: review_status="${status}"`,
    };
  }
  return { ok: true, mode: 'packet', branch: expectedBranch };
}

/**
 * Evaluate `pull_request` or `merge_group` fail-closed.
 */
export async function evaluateGateEvent({
  eventName,
  headRef = '',
  headSha = '',
  mergeGroupHeadRef = '',
  mergeGroupHeadSha = '',
  repo = '',
  token = '',
  readFile,
  fetchPr = defaultFetchPr,
  git,
}) {
  if (eventName === 'pull_request') {
    const branch = typeof headRef === 'string' ? headRef.trim() : '';
    if (!branch) {
      return { ok: false, reason: 'PR_HEAD_REF_EMPTY: github.head_ref is empty on pull_request' };
    }
    if (branch.startsWith('impl/') || branch.startsWith('pkt/')) {
      return { ok: true, mode: 'packet', branch, note: 'Delegated to packet admission steps' };
    }
    if (branch.startsWith('wave/')) {
      const yamlText = readFile(WAVE_REVIEWS_REL);
      return validateWaveReviewRecord({ yamlText, expectedBranch: branch, headSha, git });
    }
    return { ok: true, mode: 'non-wave', branch, note: 'Non-packet, non-wave pull request' };
  }

  if (eventName === 'merge_group') {
    const prNumber = parseMergeGroupPrNumber(mergeGroupHeadRef);
    if (!prNumber) {
      return {
        ok: false,
        reason: `MERGE_GROUP_CANNOT_RESOLVE_PR: cannot extract PR number from merge_group.head_ref="${mergeGroupHeadRef}"`,
      };
    }
    let pr;
    try {
      pr = await fetchPr({ repo, prNumber, token });
    } catch (err) {
      return {
        ok: false,
        reason: `MERGE_GROUP_CANNOT_FETCH_PR: PR #${prNumber} lookup failed (${err instanceof Error ? err.message : String(err)})`,
      };
    }
    const resolvedBranch = typeof pr?.head?.ref === 'string' ? pr.head.ref.trim() : '';
    const resolvedSha = typeof pr?.head?.sha === 'string' ? pr.head.sha.trim() : '';
    if (!resolvedBranch || !FULL_SHA_RE.test(resolvedSha)) {
      return {
        ok: false,
        reason: `MERGE_GROUP_PR_METADATA_INCOMPLETE: PR #${prNumber} missing head.ref or 40-char head.sha`,
      };
    }
    const checkSha = FULL_SHA_RE.test(mergeGroupHeadSha) ? mergeGroupHeadSha : 'HEAD';
    if (!git.isAncestor(resolvedSha, checkSha)) {
      return {
        ok: false,
        reason: `MERGE_GROUP_PR_HEAD_NOT_IN_QUEUE_COMMIT: PR #${prNumber} head ${resolvedSha} is not an ancestor of ${checkSha}`,
      };
    }
    if (resolvedBranch.startsWith('wave/')) {
      const yamlText = readFile(WAVE_REVIEWS_REL);
      const res = validateWaveReviewRecord({
        yamlText,
        expectedBranch: resolvedBranch,
        headSha: resolvedSha,
        git,
      });
      if (!res.ok) return res;
      return { ...res, prNumber, resolvedSha };
    }
    if (resolvedBranch.startsWith('impl/') || resolvedBranch.startsWith('pkt/')) {
      return validatePacketArtifactsInTree({ expectedBranch: resolvedBranch, readFile });
    }
    return {
      ok: true,
      mode: 'non-wave',
      branch: resolvedBranch,
      prNumber,
      note: `merge_group resolved PR #${prNumber} (${resolvedBranch})`,
    };
  }

  return {
    ok: false,
    reason: `UNSUPPORTED_EVENT: agent-control-gate cannot judge event "${String(eventName)}"`,
  };
}

async function main() {
  const cwd = process.cwd();
  const readFile = (relPath) => {
    const abs = path.join(cwd, relPath);
    return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  };
  const result = await evaluateGateEvent({
    eventName: process.env.GITHUB_EVENT_NAME || '',
    headRef: process.env.HEAD_REF || '',
    headSha: process.env.PR_HEAD_SHA || '',
    mergeGroupHeadRef: process.env.MERGE_GROUP_HEAD_REF || '',
    mergeGroupHeadSha: process.env.MERGE_GROUP_HEAD_SHA || '',
    repo: process.env.GITHUB_REPOSITORY || '',
    token: process.env.GITHUB_TOKEN || '',
    readFile,
    git: createGitAdapter(cwd),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error(`::error::${result.reason}`);
    process.exit(1);
  }
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`::error::verify-agent-control-wave crashed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
