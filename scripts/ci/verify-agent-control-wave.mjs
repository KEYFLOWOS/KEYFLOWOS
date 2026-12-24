#!/usr/bin/env node
/**
 * P288 (FG-AGENT-CONTROL-WAVE, D-331, Owner Ruling Option A #273 7257301298):
 *
 * Enforces dual independent review records on `wave/*` PRs via the branch's
 * own record `.agent-control/waves/<name>.yaml` (FU-PIPE-WAVE-RECORD-PER-FILE,
 * RND-J; the shared `.agent-control/wave-reviews.yaml` is a transition path
 * only), AND enforces fail-closed evaluation on
 * `merge_group` events across every PR in a merge-queue batch (never passing
 * silently when `github.head_ref` is empty, never trusting working-tree reads,
 * and enforcing the F9 #80 ChatGPT grant on `impl/*`/`pkt/*` PRs in `merge_group`).
 *
 * Zero external dependencies — runs on the runner image's Node (preserving
 * `scripts/ci/runtime-pin.spec.mjs` for `agent-control-gate.yml`).
 */
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const FULL_SHA_RE = /^[0-9a-f]{40}$/;
const ZERO_SHA = '0'.repeat(40);
const STRICT_POS_INT_RE = /^[1-9][0-9]*$/;
/**
 * FU-PIPE-WAVE-RECORD-PER-FILE (RND-J): each `wave/<name>` branch keeps its
 * review record in its own file, so queued waves never conflict on it.
 */
export const WAVE_RECORDS_DIR = '.agent-control/waves/';
/**
 * Transition only: the shared record every wave used to rewrite (one merge
 * dequeued every other queued wave). Accepted only when the branch has no
 * per-branch record AND changed this file itself. Removal: when no open
 * `wave/*` PR changes it, delete the file from main, set
 * LEGACY_WAVE_RECORD_ACCEPTED to false, then delete the fallback (RND-J s.8).
 */
export const LEGACY_WAVE_REVIEWS_REL = '.agent-control/wave-reviews.yaml';
export const LEGACY_WAVE_RECORD_ACCEPTED = true;
const WAVE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const WAVE_NAME_MAX = 200;
const ACTIVE_PACKET_REL = '.agent-control/active-packet.yaml';
const CLAUDE_RETURN_REL = '.agent-control/claude-return.yaml';
const PACKET_CONTROL_PREFIX = '.agent-control/';

export function isValidSha(value) {
  return typeof value === 'string' && FULL_SHA_RE.test(value) && value !== ZERO_SHA;
}

function parseStrictPositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && STRICT_POS_INT_RE.test(value)) {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

function requireExactString(value) {
  if (typeof value !== 'string' || value.length === 0 || value !== value.trim()) {
    return null;
  }
  return value;
}

function sanitizeAnnotation(message) {
  return String(message).replace(/[\r\n]+/g, ' ');
}

/**
 * The review record path for a wave branch: `wave/<name>` maps to
 * `.agent-control/waves/<name>.yaml`. Returns `null` (callers fail closed) for
 * anything that is not an exact `wave/<name>` with a single safe path segment.
 */
export function waveRecordPathForBranch(branch) {
  const exact = requireExactString(branch);
  if (!exact || !exact.startsWith('wave/')) return null;
  const name = exact.slice('wave/'.length);
  if (
    name.length === 0 ||
    name.length > WAVE_NAME_MAX ||
    !WAVE_NAME_RE.test(name) ||
    name.includes('..') ||
    name.endsWith('.lock')
  ) {
    return null;
  }
  return `${WAVE_RECORDS_DIR}${name}.yaml`;
}

/** True for any wave review record path: the legacy shared file or anything under `.agent-control/waves/`. */
export function isWaveRecordPath(relPath) {
  return typeof relPath === 'string' && (relPath === LEGACY_WAVE_REVIEWS_REL || relPath.startsWith(WAVE_RECORDS_DIR));
}

/**
 * Extract the positive integer PR number from a GitHub Merge Queue head ref
 * (`refs/heads/gh-readonly-queue/<base>/pr-<NUM>-<SHA>`, supporting base
 * branches with slashes such as `release/v1`). Returns `null` when missing or
 * unparseable (callers must fail closed).
 */
export function parseMergeGroupPrNumber(mergeGroupHeadRef) {
  if (typeof mergeGroupHeadRef !== 'string') return null;
  if (mergeGroupHeadRef !== mergeGroupHeadRef.trim()) return null;
  const match = mergeGroupHeadRef.match(
    /^(?:refs\/heads\/)?gh-readonly-queue\/[^/]+(?:\/[^/]+)*\/pr-([1-9][0-9]*)-[0-9a-fA-F]+$/,
  );
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function gitExec(cwd, args, opts = {}) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', ...opts });
}

function parseNullDelimitedPaths(raw) {
  if (!raw) return [];
  return raw.split('\0').filter((entry) => entry.length > 0);
}

/**
 * Real git adapter running against the checked-out repository.
 * Reads blobs strictly by commit SHA (rejecting symlinks) and proves first-parent
 * commit lineage + clean merge-tree equivalence for every merge commit.
 */
export function createGitAdapter(cwd = process.cwd()) {
  function getParents(sha) {
    if (!isValidSha(sha)) return null;
    try {
      const line = gitExec(cwd, ['rev-list', '--parents', '-n', '1', sha]).trim();
      const parts = line.split(/\s+/);
      if (parts[0] !== sha) return null;
      return parts.slice(1);
    } catch {
      return null;
    }
  }

  function isAncestor(ancestorSha, descendantSha) {
    if (!isValidSha(ancestorSha) || !isValidSha(descendantSha)) return false;
    try {
      execFileSync('git', ['cat-file', '-e', `${ancestorSha}^{commit}`], { cwd, stdio: 'ignore' });
      execFileSync('git', ['cat-file', '-e', `${descendantSha}^{commit}`], { cwd, stdio: 'ignore' });
      execFileSync('git', ['merge-base', '--is-ancestor', ancestorSha, descendantSha], { cwd, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Read a regular file blob (`100644`) directly from `commitSha` — never from
   * the working tree (prevents cross-PR bleed-through and symlink escapes).
   */
  function readBlobAtCommit(commitSha, relPath) {
    if (!isValidSha(commitSha)) {
      return { ok: false, reason: `INVALID_COMMIT_SHA: "${String(commitSha)}"` };
    }
    let treeLine;
    try {
      treeLine = gitExec(cwd, ['-c', 'core.quotepath=false', 'ls-tree', '--full-tree', commitSha, '--', relPath]).trim();
    } catch (err) {
      return {
        ok: false,
        reason: `GIT_LS_TREE_FAILED: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
    if (!treeLine) {
      return { ok: false, reason: `BLOB_MISSING: ${relPath} not present at commit ${commitSha}` };
    }
    const lines = treeLine.split('\n');
    if (lines.length !== 1) {
      return { ok: false, reason: `BLOB_AMBIGUOUS: ${relPath} matched ${lines.length} entries at ${commitSha}` };
    }
    const match = lines[0].match(/^(\d{6}) (blob|tree|commit) ([0-9a-f]{40})\t(.+)$/);
    if (!match) {
      return { ok: false, reason: `BLOB_MALFORMED_TREE_ENTRY: ${lines[0]}` };
    }
    const [, mode, kind, oid, entryPath] = match;
    if (kind !== 'blob' || mode !== '100644' || entryPath !== relPath) {
      return {
        ok: false,
        reason: `BLOB_UNSAFE_MODE: ${relPath} at ${commitSha} must be regular file 100644 blob (got ${mode} ${kind})`,
      };
    }
    try {
      const content = gitExec(cwd, ['cat-file', 'blob', oid]);
      return { ok: true, content };
    } catch (err) {
      return {
        ok: false,
        reason: `GIT_CAT_FILE_FAILED: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * Verify that `reviewedHead` lies on the `--first-parent` chain of `targetSha`,
   * is NOT already on `baseSha`, and that every commit strictly after `reviewedHead`
   * along that first-parent chain is either:
   *  - a single-parent commit editing ONLY `allowedFiles`, OR
   *  - a 2-parent merge commit whose 2nd parent is an ancestor of `baseSha` AND
   *    whose tree matches `git merge-tree --write-tree P1 P2` (no conflicts, no
   *    --ours/--theirs/evil-merge edits outside `allowedFiles`).
   */
  function verifyFirstParentTail({
    reviewedHead,
    targetSha,
    baseSha,
    allowPredicate,
    rejectIfOnBase = true,
  }) {
    if (typeof allowPredicate !== 'function') {
      return { ok: false, reason: 'LINEAGE_ALLOW_PREDICATE_MISSING: the allowed post-review paths must be given' };
    }
    if (!isValidSha(reviewedHead) || !isValidSha(targetSha) || !isValidSha(baseSha)) {
      return { ok: false, reason: 'LINEAGE_INVALID_SHA: reviewedHead, targetSha, and baseSha must be valid 40-char SHAs' };
    }
    if (!isAncestor(reviewedHead, targetSha)) {
      return {
        ok: false,
        reason: `WAVE_REVIEWED_HEAD_NOT_ANCESTOR: reviewed_head ${reviewedHead} is not an ancestor of ${targetSha}`,
      };
    }
    if (rejectIfOnBase && isAncestor(reviewedHead, baseSha)) {
      return {
        ok: false,
        reason: `WAVE_REVIEWED_HEAD_ON_BASE: reviewed_head ${reviewedHead} is already an ancestor of base ${baseSha}`,
      };
    }

    // Walk strictly along parent[0] from targetSha back to reviewedHead.
    const chain = [];
    let cursor = targetSha;
    const visited = new Set();
    while (cursor !== reviewedHead) {
      if (visited.has(cursor)) {
        return { ok: false, reason: 'LINEAGE_CYCLE_DETECTED' };
      }
      visited.add(cursor);
      const parents = getParents(cursor);
      if (!parents || parents.length === 0) {
        return {
          ok: false,
          reason: `WAVE_REVIEWED_HEAD_NOT_FIRST_PARENT: reviewed_head ${reviewedHead} is not on the first-parent chain of ${targetSha}`,
        };
      }
      chain.push({ sha: cursor, parents });
      cursor = parents[0];
    }

    for (const { sha, parents } of chain) {
      if (parents.length === 1) {
        const raw = gitExec(cwd, [
          '-c',
          'core.quotepath=false',
          'diff-tree',
          '--no-commit-id',
          '--name-only',
          '-r',
          '-z',
          sha,
        ]);
        const nonControl = parseNullDelimitedPaths(raw).filter((f) => !allowPredicate(f));
        if (nonControl.length > 0) {
          return {
            ok: false,
            reason: `WAVE_POST_REVIEW_CODE_EDITED: commit ${sha} after reviewed_head edited non-control files: ${nonControl.join(', ')}`,
          };
        }
      } else if (parents.length === 2) {
        const [p1, p2] = parents;
        if (!isAncestor(p2, baseSha)) {
          return {
            ok: false,
            reason: `WAVE_UNREVIEWED_SIDE_MERGE: merge commit ${sha} second parent ${p2} is not an ancestor of base ${baseSha}`,
          };
        }
        let mergeTreeOut = '';
        let hadConflict = false;
        try {
          mergeTreeOut = gitExec(cwd, ['-c', 'core.quotepath=false', 'merge-tree', '--write-tree', '--name-only', p1, p2]);
        } catch (err) {
          hadConflict = true;
          mergeTreeOut = typeof err?.stdout === 'string' ? err.stdout : '';
        }
        const outLines = mergeTreeOut.split('\n');
        const cleanTree = (outLines[0] || '').trim();
        if (!isValidSha(cleanTree)) {
          return {
            ok: false,
            reason: `WAVE_CONFLICT_MERGE_REQUIRES_REREVIEW: merge commit ${sha} (${p1} + ${p2}) failed merge-tree and requires re-review`,
          };
        }
        if (hadConflict) {
          const conflictedFiles = [];
          for (let j = 1; j < outLines.length; j += 1) {
            if (outLines[j] === '') break;
            conflictedFiles.push(outLines[j]);
          }
          const nonControlConflicts = conflictedFiles.filter((f) => !allowPredicate(f));
          if (conflictedFiles.length === 0 || nonControlConflicts.length > 0) {
            return {
              ok: false,
              reason: `WAVE_CONFLICT_MERGE_REQUIRES_REREVIEW: merge commit ${sha} had non-control conflicts (${nonControlConflicts.join(', ') || 'unknown'})`,
            };
          }
        }
        const actualTree = gitExec(cwd, ['rev-parse', `${sha}^{tree}`]).trim();
        if (cleanTree !== actualTree) {
          const diffRaw = gitExec(cwd, [
            '-c',
            'core.quotepath=false',
            'diff-tree',
            '--no-commit-id',
            '--name-only',
            '-r',
            '-z',
            cleanTree,
            actualTree,
          ]);
          const nonControl = parseNullDelimitedPaths(diffRaw).filter((f) => !allowPredicate(f));
          if (nonControl.length > 0) {
            return {
              ok: false,
              reason: `WAVE_EVIL_MERGE_DETECTED: merge commit ${sha} deviates from clean merge-tree on non-control files: ${nonControl.join(', ')}`,
            };
          }
        }
      } else {
        return {
          ok: false,
          reason: `WAVE_OCTOPUS_MERGE_FORBIDDEN: commit ${sha} has ${parents.length} parents`,
        };
      }
    }

    return { ok: true };
  }

  /**
   * Walk the first-parent merge commits in `baseSha..headSha` on `merge_group`,
   * failing closed if any commit on that chain is not a 2-parent PR merge.
   * Returns entries oldest-to-newest: `{ mergeSha, parent1, prHeadSha }`.
   */
  function listMergeGroupCommits(baseSha, headSha) {
    if (!isValidSha(baseSha) || !isValidSha(headSha)) {
      return { ok: false, reason: 'MERGE_GROUP_INVALID_SHAS: base and head SHAs must be valid 40-char SHAs' };
    }
    if (baseSha === headSha) {
      return { ok: false, reason: 'MERGE_GROUP_EMPTY_RANGE: base SHA equals head SHA' };
    }
    if (!isAncestor(baseSha, headSha)) {
      return { ok: false, reason: `MERGE_GROUP_BASE_NOT_ANCESTOR: ${baseSha} is not an ancestor of ${headSha}` };
    }
    const merges = [];
    let cursor = headSha;
    const visited = new Set();
    while (cursor !== baseSha) {
      if (visited.has(cursor)) {
        return { ok: false, reason: 'MERGE_GROUP_CYCLE_DETECTED' };
      }
      visited.add(cursor);
      const parents = getParents(cursor);
      if (!parents || parents.length !== 2) {
        return {
          ok: false,
          reason: `MERGE_GROUP_UNATTRIBUTED_COMMIT: commit ${cursor} has ${parents ? parents.length : 0} parents (expected 2-parent PR merge)`,
        };
      }
      merges.push({ mergeSha: cursor, parent1: parents[0], prHeadSha: parents[1] });
      cursor = parents[0];
    }
    merges.reverse();
    if (merges.length === 0) {
      return { ok: false, reason: 'MERGE_GROUP_NO_COMMITS_FOUND' };
    }
    return { ok: true, merges };
  }

  /**
   * The paths a PR changes: `git merge-base base head` to `head` (what the PR
   * would bring to base), without rename pairing so a rename lists both paths.
   * Fails closed on a missing or ambiguous merge base.
   */
  function listChangedPaths(baseSha, headSha) {
    if (!isValidSha(baseSha) || !isValidSha(headSha)) {
      return { ok: false, reason: 'CHANGED_PATHS_INVALID_SHA: base and head must be valid 40-char SHAs' };
    }
    let bases;
    try {
      bases = gitExec(cwd, ['merge-base', '--all', baseSha, headSha]).trim().split('\n').filter(Boolean);
    } catch (err) {
      return {
        ok: false,
        reason: `CHANGED_PATHS_NO_MERGE_BASE: ${baseSha} and ${headSha} (${err instanceof Error ? err.message : String(err)})`,
      };
    }
    if (bases.length !== 1 || !isValidSha(bases[0])) {
      return {
        ok: false,
        reason: `CHANGED_PATHS_AMBIGUOUS_MERGE_BASE: ${bases.length} merge bases for ${baseSha} and ${headSha}`,
      };
    }
    try {
      const raw = gitExec(cwd, [
        '-c',
        'core.quotepath=false',
        'diff-tree',
        '-r',
        '--no-renames',
        '--name-only',
        '-z',
        bases[0],
        headSha,
      ]);
      return { ok: true, mergeBase: bases[0], paths: parseNullDelimitedPaths(raw) };
    } catch (err) {
      return {
        ok: false,
        reason: `CHANGED_PATHS_DIFF_FAILED: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return {
    isAncestor,
    readBlobAtCommit,
    verifyFirstParentTail,
    listMergeGroupCommits,
    listChangedPaths,
  };
}

/**
 * Validate a wave review record's contents, branch binding, dual distinct
 * independent `CONFIRMED` reviewer records (distinct IDs & roles), and commit
 * lineage against `headSha` & `baseSha`. `recordPath` is where the record was
 * read: the branch's own `.agent-control/waves/<name>.yaml`, or (transition)
 * the legacy shared file. It is the only path a commit after `reviewed_head`
 * may edit.
 */
export function validateWaveReviewRecord({ yamlText, expectedBranch, headSha, baseSha, git, recordPath }) {
  if (!isValidSha(headSha) || !isValidSha(baseSha)) {
    return {
      ok: false,
      reason: 'WAVE_INVALID_SHAS: PR head SHA and base SHA must be valid non-zero 40-char lowercase hex SHAs',
    };
  }
  const exactExpected = requireExactString(expectedBranch);
  if (!exactExpected || !exactExpected.startsWith('wave/') || exactExpected.length <= 'wave/'.length) {
    return {
      ok: false,
      reason: `WAVE_EXPECTED_BRANCH_INVALID: expected non-empty wave/<name>, got "${String(expectedBranch)}"`,
    };
  }
  const ownRecordPath = waveRecordPathForBranch(exactExpected);
  const recordPathOk =
    typeof recordPath === 'string' &&
    ((ownRecordPath !== null && recordPath === ownRecordPath) ||
      (LEGACY_WAVE_RECORD_ACCEPTED && recordPath === LEGACY_WAVE_REVIEWS_REL));
  if (!recordPathOk) {
    return {
      ok: false,
      reason: `WAVE_RECORD_PATH_INVALID: record path "${String(recordPath)}" is neither ${String(ownRecordPath)} nor the legacy ${LEGACY_WAVE_REVIEWS_REL}`,
    };
  }
  if (typeof yamlText !== 'string' || yamlText.trim() === '') {
    return { ok: false, reason: `WAVE_REVIEWS_MISSING: ${recordPath} is missing or empty` };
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

  const waveBranch = requireExactString(doc.wave_branch);
  if (!waveBranch || !waveBranch.startsWith('wave/') || waveBranch.length <= 'wave/'.length) {
    return {
      ok: false,
      reason: `WAVE_BRANCH_INVALID: wave_branch must be exact non-empty wave/<name> (got "${String(doc.wave_branch)}")`,
    };
  }
  if (waveBranch !== exactExpected) {
    return {
      ok: false,
      reason: `WAVE_BRANCH_MISMATCH: wave_branch="${waveBranch}" does not match PR head "${exactExpected}"`,
    };
  }

  const reviewedHead = requireExactString(doc.reviewed_head);
  if (!reviewedHead || !isValidSha(reviewedHead)) {
    return {
      ok: false,
      reason: `WAVE_REVIEWED_HEAD_INVALID: reviewed_head must be an exact non-zero 40-char lowercase hex commit SHA (got "${String(doc.reviewed_head)}")`,
    };
  }

  const issueNum = parseStrictPositiveInt(doc.control_room_issue);
  if (!issueNum) {
    return {
      ok: false,
      reason: 'WAVE_CONTROL_ROOM_MISSING: control_room_issue must be a positive integer (e.g. 273)',
    };
  }

  if (!Array.isArray(doc.packets) || doc.packets.length === 0) {
    return { ok: false, reason: 'WAVE_PACKETS_EMPTY: packets must list at least one packet id' };
  }
  const seenPackets = new Set();
  for (const pkt of doc.packets) {
    const exactPkt = requireExactString(pkt);
    if (!exactPkt) {
      return { ok: false, reason: 'WAVE_PACKETS_INVALID: every packets entry must be a non-empty exact string' };
    }
    if (seenPackets.has(exactPkt)) {
      return { ok: false, reason: `WAVE_PACKETS_DUPLICATE: duplicate packet id "${exactPkt}"` };
    }
    seenPackets.add(exactPkt);
  }

  if (!Array.isArray(doc.return_comments) || doc.return_comments.length === 0) {
    return {
      ok: false,
      reason: 'WAVE_RETURN_COMMENTS_EMPTY: return_comments must list at least one control-room comment id',
    };
  }
  const seenComments = new Set();
  for (const cid of doc.return_comments) {
    const n = parseStrictPositiveInt(cid);
    if (!n) {
      return { ok: false, reason: `WAVE_RETURN_COMMENT_INVALID: invalid comment id "${String(cid)}"` };
    }
    if (seenComments.has(n)) {
      return { ok: false, reason: `WAVE_RETURN_COMMENT_DUPLICATE: duplicate return comment id ${n}` };
    }
    seenComments.add(n);
  }

  if (!Array.isArray(doc.reviews) || doc.reviews.length < 2) {
    return {
      ok: false,
      reason: `WAVE_REVIEWS_INSUFFICIENT: expected at least 2 independent CONFIRMED reviews, found ${Array.isArray(doc.reviews) ? doc.reviews.length : 0}`,
    };
  }

  const seenReviewers = new Set();
  const seenRoles = new Set();
  for (let i = 0; i < doc.reviews.length; i += 1) {
    const r = doc.reviews[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      return { ok: false, reason: `WAVE_REVIEW_MALFORMED: reviews[${i}] must be a mapping` };
    }
    const reviewerId = requireExactString(r.reviewer_id);
    if (!reviewerId) {
      return { ok: false, reason: `WAVE_REVIEWER_ID_MISSING: reviews[${i}].reviewer_id must be an exact non-empty string` };
    }
    if (seenReviewers.has(reviewerId.toLowerCase())) {
      return { ok: false, reason: `WAVE_REVIEWER_DUPLICATE: duplicate reviewer_id "${reviewerId}"` };
    }
    seenReviewers.add(reviewerId.toLowerCase());

    const role = requireExactString(r.role);
    if (!role) {
      return { ok: false, reason: `WAVE_REVIEWER_ROLE_MISSING: reviews[${i}].role must be an exact non-empty string` };
    }
    if (seenRoles.has(role.toLowerCase())) {
      return { ok: false, reason: `WAVE_REVIEWER_ROLE_DUPLICATE: duplicate review role "${role}"` };
    }
    seenRoles.add(role.toLowerCase());

    const verdict = requireExactString(r.verdict);
    if (verdict !== 'CONFIRMED') {
      return {
        ok: false,
        reason: `WAVE_REVIEW_NOT_CONFIRMED: reviews[${i}] (${reviewerId}) verdict must be CONFIRMED, got "${String(r.verdict)}"`,
      };
    }

    const revSha = requireExactString(r.reviewed_sha);
    if (revSha !== reviewedHead) {
      return {
        ok: false,
        reason: `WAVE_REVIEW_SHA_MISMATCH: reviews[${i}] (${reviewerId}) reviewed_sha="${String(r.reviewed_sha)}" != reviewed_head="${reviewedHead}"`,
      };
    }
  }

  let waveKind = 'code';
  if (doc.kind !== undefined) {
    const exactKind = requireExactString(doc.kind);
    if (exactKind !== 'docs' && exactKind !== 'code') {
      return {
        ok: false,
        reason: `WAVE_KIND_INVALID: kind must be "docs" or "code" when present (got "${String(doc.kind)}")`,
      };
    }
    waveKind = exactKind;
  }

  const lineage = git.verifyFirstParentTail({
    reviewedHead,
    targetSha: headSha,
    baseSha,
    allowPredicate: (f) => f === recordPath,
    rejectIfOnBase: true,
  });
  if (!lineage.ok) {
    return lineage;
  }

  return {
    ok: true,
    mode: 'wave',
    kind: waveKind,
    waveBranch,
    recordPath,
    reviewedHead,
    reviewers: [...seenReviewers],
    roles: [...seenRoles],
    packets: doc.packets,
  };
}

/**
 * Default GitHub REST API client for `merge_group` PR resolution.
 */
async function ghApiJson({ url, token }) {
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

async function defaultFetchPr({ repo, prNumber, token }) {
  if (!repo || !token) {
    throw new Error('Missing GITHUB_REPOSITORY or GITHUB_TOKEN');
  }
  return ghApiJson({ url: `https://api.github.com/repos/${repo}/pulls/${prNumber}`, token });
}

async function defaultFetchPrsForCommit({ repo, commitSha, token }) {
  if (!repo || !token) {
    throw new Error('Missing GITHUB_REPOSITORY or GITHUB_TOKEN');
  }
  return ghApiJson({ url: `https://api.github.com/repos/${repo}/commits/${commitSha}/pulls`, token });
}

/**
 * Default runner invoking the F9 #80 ChatGPT grant check (`--grant-only`) for
 * `impl/*` and `pkt/*` PRs encountered on `merge_group`.
 */
function defaultRunPacketGrantCheck({ prNumber, headSha, baseSha, token, repo, cwd = process.cwd() }) {
  const scriptPath = path.join(cwd, 'scripts', 'agent-control', 'auto-merge-admitted.mjs');
  try {
    execFileSync(process.execPath, [scriptPath, '--grant-only'], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_TOKEN: token,
        GITHUB_REPOSITORY: repo,
        PR_NUMBER: String(prNumber),
        EXPECTED_HEAD_SHA: headSha,
        EXPECTED_BASE_SHA: baseSha,
      },
    });
    return { ok: true };
  } catch (err) {
    const detail = err?.stderr || err?.stdout || (err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_GRANT_FAILED: PR #${prNumber} failed #80 ChatGPT grant check (${sanitizeAnnotation(detail)})`,
    };
  }
}

/**
 * Enforce full packet admission invariants (including F9 #80 grant & pkt/*
 * refusal via `--grant-only`) for an `impl/*` or `pkt/*` PR on `merge_group`.
 */
function validatePacketPrInMergeGroup({ pr, git, runPacketGrantCheck, token, repo }) {
  const expectedBranch = pr.head.ref;
  const headSha = pr.head.sha;
  const baseSha = pr.base.sha;

  const activeBlob = git.readBlobAtCommit(headSha, ACTIVE_PACKET_REL);
  if (!activeBlob.ok) {
    return { ok: false, reason: `MERGE_GROUP_PACKET_ACTIVE_MISSING: ${activeBlob.reason}` };
  }
  const returnBlob = git.readBlobAtCommit(headSha, CLAUDE_RETURN_REL);
  if (!returnBlob.ok) {
    return { ok: false, reason: `MERGE_GROUP_PACKET_RETURN_MISSING: ${returnBlob.reason}` };
  }

  let active;
  let ret;
  try {
    active = parseYaml(activeBlob.content);
    ret = parseYaml(returnBlob.content);
  } catch (err) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_YAML_INVALID: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (active?.implementation_branch !== expectedBranch || ret?.implementation_branch !== expectedBranch) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_BRANCH_MISMATCH: expected "${expectedBranch}", got active="${String(active?.implementation_branch)}" return="${String(ret?.implementation_branch)}"`,
    };
  }

  if (active?.production_touched === true || ret?.production_touched === true) {
    return {
      ok: false,
      reason: 'MERGE_GROUP_PACKET_PRODUCTION_TOUCHED: production_touched=true cannot self-admit',
    };
  }

  if (active?.source_main !== baseSha || ret?.source_main !== baseSha) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_SOURCE_MAIN_DRIFT: expected ${baseSha}, got active=${String(active?.source_main)} return=${String(ret?.source_main)}`,
    };
  }

  const status = requireExactString(ret?.review_status);
  if (status !== 'READY_TO_MERGE' && status !== 'ACCEPT_FOR_ADMISSION') {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_STATUS_NOT_ADMITTED: review_status="${String(ret?.review_status)}"`,
    };
  }

  const sourceHead = requireExactString(ret?.source_head);
  if (!sourceHead || !isValidSha(sourceHead)) {
    return {
      ok: false,
      reason: `MERGE_GROUP_PACKET_SOURCE_HEAD_INVALID: "${String(ret?.source_head)}"`,
    };
  }

  const lineage = git.verifyFirstParentTail({
    reviewedHead: sourceHead,
    targetSha: headSha,
    baseSha,
    allowPredicate: (f) => f.startsWith(PACKET_CONTROL_PREFIX),
    rejectIfOnBase: false,
  });
  if (!lineage.ok) {
    return { ok: false, reason: `MERGE_GROUP_PACKET_LINEAGE_INVALID: ${lineage.reason}` };
  }

  const grantRes = runPacketGrantCheck({
    prNumber: pr.number,
    headSha,
    baseSha,
    token,
    repo,
  });
  if (!grantRes.ok) {
    return grantRes;
  }

  return { ok: true, mode: 'packet', prNumber: pr.number, branch: expectedBranch, headSha };
}

/**
 * Find, scope-check and validate the review record of one `wave/*` PR.
 *
 * - The record is the branch's own `.agent-control/waves/<name>.yaml`; the
 *   legacy shared file is used only when that is absent and the branch itself
 *   changed the legacy file (transition).
 * - In the PR's own change set (merge base to head) the only record path the
 *   wave may add, change or delete is the one it uses, and it must be in that
 *   change set: a record inherited from base is never accepted.
 */
export function resolveAndValidateWaveRecord({ branch, headSha, baseSha, git }) {
  const ownPath = waveRecordPathForBranch(branch);
  if (!ownPath) {
    return {
      ok: false,
      reason: `WAVE_BRANCH_NAME_UNSUPPORTED: "${String(branch)}" must be wave/<name> with <name> matching ${WAVE_NAME_RE} (no "..", no ".lock")`,
    };
  }
  const changed = git.listChangedPaths(baseSha, headSha);
  if (!changed.ok) {
    return { ok: false, reason: `WAVE_CHANGED_PATHS_FAILED: ${changed.reason}` };
  }
  const touchedRecords = changed.paths.filter(isWaveRecordPath);
  const otherWaveRecords = touchedRecords.filter((p) => p !== ownPath && p !== LEGACY_WAVE_REVIEWS_REL);
  if (otherWaveRecords.length > 0) {
    return {
      ok: false,
      reason: `WAVE_FOREIGN_RECORD_EDITED: ${branch} may change only its own record ${ownPath}, but changes: ${otherWaveRecords.join(', ')}`,
    };
  }

  let recordPath;
  let blob = git.readBlobAtCommit(headSha, ownPath);
  if (blob.ok) {
    recordPath = ownPath;
  } else if (!String(blob.reason).startsWith('BLOB_MISSING')) {
    return { ok: false, reason: `WAVE_REVIEWS_READ_FAILED: ${blob.reason}` };
  } else if (LEGACY_WAVE_RECORD_ACCEPTED && touchedRecords.includes(LEGACY_WAVE_REVIEWS_REL)) {
    recordPath = LEGACY_WAVE_REVIEWS_REL;
    blob = git.readBlobAtCommit(headSha, recordPath);
    if (!blob.ok) {
      return { ok: false, reason: `WAVE_REVIEWS_READ_FAILED: ${blob.reason}` };
    }
  } else {
    return {
      ok: false,
      reason: `WAVE_RECORD_MISSING: ${blob.reason}; and this branch wrote no legacy ${LEGACY_WAVE_REVIEWS_REL}`,
    };
  }

  const foreign = touchedRecords.filter((p) => p !== recordPath);
  if (foreign.length > 0) {
    return {
      ok: false,
      reason: `WAVE_FOREIGN_RECORD_EDITED: ${branch} may change only its own record ${recordPath}, but changes: ${foreign.join(', ')}`,
    };
  }
  if (!touchedRecords.includes(recordPath)) {
    return {
      ok: false,
      reason: `WAVE_RECORD_NOT_AUTHORED_ON_BRANCH: ${recordPath} at ${headSha} is inherited from base, not written by ${branch}`,
    };
  }

  return validateWaveReviewRecord({
    yamlText: blob.content,
    expectedBranch: branch,
    headSha,
    baseSha,
    git,
    recordPath,
  });
}

/**
 * A PR that is not `wave/*` may not add, change or delete any wave review
 * record under `.agent-control/waves/`, so no PR can plant a record for a
 * future wave branch on base.
 */
export function checkNonWaveRecordScope({ branch, headSha, baseSha, git }) {
  const changed = git.listChangedPaths(baseSha, headSha);
  if (!changed.ok) {
    return { ok: false, reason: `NON_WAVE_CHANGED_PATHS_FAILED: ${changed.reason}` };
  }
  const touched = changed.paths.filter((p) => p.startsWith(WAVE_RECORDS_DIR));
  if (touched.length > 0) {
    return {
      ok: false,
      reason: `NON_WAVE_RECORD_EDITED: ${String(branch)} is not a wave branch and may not change ${touched.join(', ')}`,
    };
  }
  return { ok: true };
}

/**
 * Evaluate `pull_request` or `merge_group` fail-closed.
 */
export async function evaluateGateEvent({
  eventName,
  headRef = '',
  headSha = '',
  baseSha = '',
  mergeGroupHeadRef = '',
  mergeGroupHeadSha = '',
  mergeGroupBaseSha = '',
  repo = '',
  token = '',
  fetchPr = defaultFetchPr,
  fetchPrsForCommit = defaultFetchPrsForCommit,
  runPacketGrantCheck = defaultRunPacketGrantCheck,
  git,
}) {
  if (eventName === 'pull_request') {
    const branch = requireExactString(headRef);
    if (!branch) {
      return { ok: false, reason: 'PR_HEAD_REF_EMPTY: github.head_ref is missing or padded on pull_request' };
    }
    if (!isValidSha(headSha) || !isValidSha(baseSha)) {
      return {
        ok: false,
        reason: `PR_SHAS_INVALID: PR_HEAD_SHA="${String(headSha)}" and PR_BASE_SHA="${String(baseSha)}" must be valid 40-char SHAs`,
      };
    }
    if (branch.startsWith('wave/')) {
      return resolveAndValidateWaveRecord({ branch, headSha, baseSha, git });
    }
    const scope = checkNonWaveRecordScope({ branch, headSha, baseSha, git });
    if (!scope.ok) {
      return scope;
    }
    if (branch.startsWith('impl/') || branch.startsWith('pkt/')) {
      return { ok: true, mode: 'packet', branch, note: 'Delegated to packet admission steps' };
    }
    return { ok: true, mode: 'non-wave', branch, note: 'Non-packet, non-wave pull request' };
  }

  if (eventName === 'merge_group') {
    if (!isValidSha(mergeGroupBaseSha) || !isValidSha(mergeGroupHeadSha)) {
      return {
        ok: false,
        reason: `MERGE_GROUP_SHAS_INVALID: base="${String(mergeGroupBaseSha)}" head="${String(mergeGroupHeadSha)}"`,
      };
    }
    const tipPrNumber = parseMergeGroupPrNumber(mergeGroupHeadRef);
    if (!tipPrNumber) {
      return {
        ok: false,
        reason: `MERGE_GROUP_CANNOT_RESOLVE_PR: cannot extract PR number from merge_group.head_ref="${String(mergeGroupHeadRef)}"`,
      };
    }
    const batch = git.listMergeGroupCommits(mergeGroupBaseSha, mergeGroupHeadSha);
    if (!batch.ok) {
      return batch;
    }

    const evaluatedPrs = [];
    for (let i = 0; i < batch.merges.length; i += 1) {
      const { prHeadSha } = batch.merges[i];
      const isTip = i === batch.merges.length - 1;
      let pr;
      if (isTip) {
        try {
          pr = await fetchPr({ repo, prNumber: tipPrNumber, token });
        } catch (err) {
          return {
            ok: false,
            reason: `MERGE_GROUP_CANNOT_FETCH_PR: PR #${tipPrNumber} lookup failed (${err instanceof Error ? err.message : String(err)})`,
          };
        }
        if (pr?.head?.sha !== prHeadSha) {
          return {
            ok: false,
            reason: `MERGE_GROUP_TIP_SHA_MISMATCH: PR #${tipPrNumber} head.sha="${String(pr?.head?.sha)}" != merge commit parent2 "${prHeadSha}"`,
          };
        }
      } else {
        let candidates;
        try {
          candidates = await fetchPrsForCommit({ repo, commitSha: prHeadSha, token });
        } catch (err) {
          return {
            ok: false,
            reason: `MERGE_GROUP_CANNOT_FETCH_BATCH_PR: commit ${prHeadSha} lookup failed (${err instanceof Error ? err.message : String(err)})`,
          };
        }
        const matched = Array.isArray(candidates)
          ? candidates.filter((c) => c?.head?.sha === prHeadSha && c?.state === 'open')
          : [];
        if (matched.length !== 1) {
          return {
            ok: false,
            reason: `MERGE_GROUP_BATCH_PR_AMBIGUOUS: expected 1 open PR with head.sha=${prHeadSha}, found ${matched.length}`,
          };
        }
        pr = matched[0];
      }

      if (pr?.state !== 'open' || pr?.draft !== false) {
        return {
          ok: false,
          reason: `MERGE_GROUP_PR_NOT_READY: PR #${String(pr?.number)} must be open and non-draft (state="${String(pr?.state)}", draft=${String(pr?.draft)})`,
        };
      }

      const resolvedBranch = requireExactString(pr?.head?.ref);
      const resolvedSha = requireExactString(pr?.head?.sha);
      const resolvedBaseSha = requireExactString(pr?.base?.sha);
      if (!resolvedBranch || !isValidSha(resolvedSha) || !isValidSha(resolvedBaseSha)) {
        return {
          ok: false,
          reason: `MERGE_GROUP_PR_METADATA_INCOMPLETE: PR #${String(pr?.number)} missing valid head.ref, head.sha, or base.sha`,
        };
      }

      if (resolvedBranch.startsWith('wave/')) {
        const waveRes = resolveAndValidateWaveRecord({
          branch: resolvedBranch,
          headSha: resolvedSha,
          baseSha: mergeGroupBaseSha,
          git,
        });
        if (!waveRes.ok) {
          return { ok: false, reason: `PR #${pr.number} (${resolvedBranch}): ${waveRes.reason}` };
        }
        evaluatedPrs.push({ ...waveRes, prNumber: pr.number, resolvedSha });
        continue;
      }
      const scope = checkNonWaveRecordScope({
        branch: resolvedBranch,
        headSha: resolvedSha,
        baseSha: mergeGroupBaseSha,
        git,
      });
      if (!scope.ok) {
        return { ok: false, reason: `PR #${pr.number} (${resolvedBranch}): ${scope.reason}` };
      }
      if (resolvedBranch.startsWith('impl/') || resolvedBranch.startsWith('pkt/')) {
        const pktRes = validatePacketPrInMergeGroup({
          pr,
          git,
          runPacketGrantCheck,
          token,
          repo,
        });
        if (!pktRes.ok) {
          return pktRes;
        }
        evaluatedPrs.push(pktRes);
      } else {
        evaluatedPrs.push({
          ok: true,
          mode: 'non-wave',
          prNumber: pr.number,
          branch: resolvedBranch,
          resolvedSha,
        });
      }
    }

    return { ok: true, mode: 'merge_group', evaluatedPrs };
  }

  return {
    ok: false,
    reason: `UNSUPPORTED_EVENT: agent-control-gate cannot judge event "${String(eventName)}"`,
  };
}

async function main() {
  const cwd = process.cwd();
  const result = await evaluateGateEvent({
    eventName: process.env.GITHUB_EVENT_NAME || '',
    headRef: process.env.HEAD_REF || '',
    headSha: process.env.PR_HEAD_SHA || '',
    baseSha: process.env.PR_BASE_SHA || '',
    mergeGroupHeadRef: process.env.MERGE_GROUP_HEAD_REF || '',
    mergeGroupHeadSha: process.env.MERGE_GROUP_HEAD_SHA || '',
    mergeGroupBaseSha: process.env.MERGE_GROUP_BASE_SHA || '',
    repo: process.env.GITHUB_REPOSITORY || '',
    token: process.env.GITHUB_TOKEN || '',
    git: createGitAdapter(cwd),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error(`::error::${sanitizeAnnotation(result.reason)}`);
    process.exit(1);
  }
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(
      `::error::verify-agent-control-wave crashed: ${sanitizeAnnotation(err instanceof Error ? err.message : String(err))}`,
    );
    process.exit(1);
  });
}
