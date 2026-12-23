#!/usr/bin/env node
/**
 * Cross-environment continuity & anti-lost-work checkpoint tool.
 *
 * Prevents stranded work on ephemeral/cloud VMs and prevents duplicated work
 * across cloud and local sessions:
 *
 *   node scripts/dev/checkpoint-push.mjs --check
 *     Fetches origin for the current branch (and any wip/<branch> checkpoint
 *     branch), reports ahead/behind status, and exits non-zero if origin has
 *     newer commits that must be pulled before editing.
 *
 *   node scripts/dev/checkpoint-push.mjs --push "<milestone>" [--wip-branch]
 *     Refuses to run on main/master. Stages tracked + untracked workspace
 *     changes (excluding .turbo/cache and env/secret files), commits a
 *     checkpoint commit if dirty, and pushes to origin/<branch> (or
 *     origin/wip/<branch> when --wip-branch is set).
 *
 *   node scripts/dev/checkpoint-push.mjs --summary
 *     Prints a concise machine/human handoff block (branch, HEAD, dirty count,
 *     recent commits) for cross-session resumption.
 */

import { execFileSync } from "node:child_process";

const PROTECTED_BRANCHES = new Set(["main", "master"]);
const FORBIDDEN_STAGE_PATTERNS = [
  /^\.turbo\/cache\//,
  /(^|\/)\.env($|\.(?!example$))/,
  /\.pem$/i,
  /\.key$/i,
];

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    if (allowFail) return "";
    const stderr = err && err.stderr ? String(err.stderr).trim() : String(err);
    throw new Error(`git ${args.join(" ")} failed: ${stderr}`);
  }
}

function currentBranch() {
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!branch || branch === "HEAD") {
    throw new Error("Detached HEAD — switch to a feature branch before checkpointing.");
  }
  return branch;
}

function listChangedPaths() {
  const raw = git(["status", "--porcelain=v1", "-uall"]);
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const pathPart = line.slice(3).trim();
      const arrowIdx = pathPart.indexOf(" -> ");
      return arrowIdx >= 0 ? pathPart.slice(arrowIdx + 4) : pathPart;
    });
}

function isForbiddenPath(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  return FORBIDDEN_STAGE_PATTERNS.some((re) => re.test(normalized));
}

function runCheck() {
  const branch = currentBranch();
  const wipBranch = `wip/${branch}`;

  git(["fetch", "origin", branch], { allowFail: true });
  const hasOrigin = Boolean(git(["rev-parse", "--verify", `origin/${branch}`], { allowFail: true }));
  const hasRemoteWip = Boolean(git(["ls-remote", "--heads", "origin", wipBranch], { allowFail: true }));

  const dirty = listChangedPaths();
  let ahead = 0;
  let behind = 0;
  if (hasOrigin) {
    const counts = git(["rev-list", "--left-right", "--count", `HEAD...origin/${branch}`]);
    const [a, b] = counts.split(/\s+/).map((n) => Number.parseInt(n, 10) || 0);
    ahead = a;
    behind = b;
  }

  console.log(`Branch: ${branch}`);
  console.log(`HEAD:   ${git(["rev-parse", "--short", "HEAD"])}`);
  console.log(`Sync:   ${hasOrigin ? `ahead ${ahead}, behind ${behind} vs origin/${branch}` : "no remote tracking branch yet"}`);
  console.log(`Dirty:  ${dirty.length} file(s)`);
  if (hasRemoteWip) {
    console.log(`Notice: remote checkpoint branch origin/${wipBranch} exists — inspect before duplicating work.`);
  }

  if (behind > 0) {
    console.error(`STOP: origin/${branch} is ahead by ${behind} commit(s). Pull/rebase before starting work to avoid duplicating work.`);
    process.exit(2);
  }
}

function runSummary() {
  const branch = currentBranch();
  const head = git(["rev-parse", "--short", "HEAD"]);
  const dirty = listChangedPaths();
  const recent = git(["log", "-n", "5", "--oneline"]);
  console.log(JSON.stringify({ branch, head, dirtyCount: dirty.length, recent: recent.split(/\r?\n/).filter(Boolean) }, null, 2));
}

function runPush(milestone, useWipBranch) {
  const branch = currentBranch();
  if (PROTECTED_BRANCHES.has(branch)) {
    throw new Error(`Refusing to checkpoint-push directly on protected branch '${branch}'.`);
  }
  if (!milestone || !milestone.trim()) {
    throw new Error('Missing milestone message. Usage: --push "<milestone>"');
  }

  const changed = listChangedPaths();
  const safePaths = changed.filter((p) => !isForbiddenPath(p));
  const skippedPaths = changed.filter((p) => isForbiddenPath(p));

  if (skippedPaths.length > 0) {
    console.warn(`Skipped protected/cache paths: ${skippedPaths.join(", ")}`);
  }

  if (safePaths.length > 0) {
    git(["add", "--", ...safePaths]);
    const staged = git(["diff", "--cached", "--name-only"]);
    if (staged) {
      const msg = `checkpoint(${branch}): ${milestone.trim()}`;
      git(["commit", "-m", msg]);
      console.log(`Committed: ${msg}`);
    }
  } else {
    console.log("Working tree clean — pushing any unpushed local commits.");
  }

  const targetRef = useWipBranch ? `HEAD:refs/heads/wip/${branch}` : `HEAD:refs/heads/${branch}`;
  git(["push", "-u", "origin", targetRef]);
  console.log(`Pushed ${git(["rev-parse", "--short", "HEAD"])} -> origin/${useWipBranch ? `wip/${branch}` : branch}`);
}

const args = process.argv.slice(2);
if (args.includes("--check")) {
  runCheck();
} else if (args.includes("--summary")) {
  runSummary();
} else if (args.includes("--push")) {
  const idx = args.indexOf("--push");
  const milestone = args[idx + 1] ?? "";
  const useWipBranch = args.includes("--wip-branch");
  runPush(milestone, useWipBranch);
} else {
  console.log("Usage:");
  console.log("  node scripts/dev/checkpoint-push.mjs --check");
  console.log("  node scripts/dev/checkpoint-push.mjs --summary");
  console.log('  node scripts/dev/checkpoint-push.mjs --push "<milestone>" [--wip-branch]');
  process.exit(1);
}
