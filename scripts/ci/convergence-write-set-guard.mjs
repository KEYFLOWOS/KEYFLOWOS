#!/usr/bin/env node
// CC-02: Zero-Loop Post-Merge Convergence Bot Write-Set Containment Guard & Sync Planner.
// Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
//
// Enforces two hard constitutional invariants on automated post-merge convergence sync runs:
//  1. Idempotent Tree-Hash Short-Circuit (NC-CONV-07): if all derived outputs match HEAD,
//     the run terminates immediately with 0 commits and 0 PR updates (zero infinite CI loops).
//  2. Strict Bot Write-Set Containment (NC-CONV-08): the rolling convergence sync branch
//     (`chore/convergence-epoch-sync`) may ONLY modify derived/compiled ledgers and projections.
//     Touching apps/, packages/db/, scripts/, .github/, CONSTITUTION-EVIDENCE-REGISTRY.json,
//     POLICY-PACK.json, or any CI ratchet fails closed with BOT_WRITE_SET_VIOLATION.

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROLLING_SYNC_BRANCH = 'chore/convergence-epoch-sync';

export const PERMITTED_DERIVED_EXACT_PATHS = Object.freeze([
  'architecture/CONVERGENCE-EPOCH.json',
  'architecture/LIVE-BURNDOWN-AND-LEDGER.md',
  'architecture/LIVE-BURNDOWN-AND-LEDGER.json',
  'architecture/CODEBASE-ACCOUNTING.json',
  'architecture/ISSUE-INTELLIGENCE-LEDGER.json',
  'architecture/SCC-CYCLE-CUT-PLAN.json',
  'architecture/ENFORCEABILITY-MATRIX.json',
  'architecture/LIVING-MEMORY-GRAPH.json',
  'architecture/CANONICAL-STATE.md',
]);

export const PERMITTED_DERIVED_PREFIXES = Object.freeze([
  'packages/shared/constitution/generated/',
]);

const PERMITTED_EXACT_SET = new Set(PERMITTED_DERIVED_EXACT_PATHS);

export function normalizeRepoPath(p) {
  return String(p ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

/**
 * Validates that every file modified by a convergence sync run belongs strictly
 * to the permitted derived-artifact write set. Fails closed on any violation.
 */
export function validateSyncBotWriteSet(changedFiles) {
  const normalized = [...new Set((changedFiles ?? []).map(normalizeRepoPath).filter(Boolean))].sort();
  const violations = [];

  for (const file of normalized) {
    if (PERMITTED_EXACT_SET.has(file)) continue;
    if (PERMITTED_DERIVED_PREFIXES.some((prefix) => file.startsWith(prefix))) continue;
    violations.push(file);
  }

  return {
    ok: violations.length === 0,
    code: violations.length === 0 ? 'WRITE_SET_OK' : 'BOT_WRITE_SET_VIOLATION',
    checkedCount: normalized.length,
    violations,
  };
}

/**
 * Pure deterministic planner for post-merge convergence sync runs.
 * Proves zero infinite CI loops: when changedFiles is empty (or treeHash unchanged),
 * shortCircuited=true and shouldCreateOrUpdatePr=false.
 */
export function planConvergenceSyncRun({
  headTreeSha,
  recomputedTreeSha,
  changedFiles = [],
  dryRun = false,
}) {
  const normalizedFiles = [...new Set(changedFiles.map(normalizeRepoPath).filter(Boolean))].sort();
  const treeUnchanged =
    Boolean(headTreeSha && recomputedTreeSha && headTreeSha === recomputedTreeSha) ||
    normalizedFiles.length === 0;

  if (treeUnchanged) {
    return {
      ok: true,
      shortCircuited: true,
      reason: 'Derived truth is already byte-identical to main HEAD (0 commits, 0 infinite loops)',
      shouldCreateOrUpdatePr: false,
      changedFiles: [],
      writeSetCheck: { ok: true, code: 'WRITE_SET_OK', checkedCount: 0, violations: [] },
    };
  }

  const writeSetCheck = validateSyncBotWriteSet(normalizedFiles);
  if (!writeSetCheck.ok) {
    return {
      ok: false,
      shortCircuited: false,
      reason: `BOT_WRITE_SET_VIOLATION: forbidden paths ${writeSetCheck.violations.join(', ')}`,
      shouldCreateOrUpdatePr: false,
      changedFiles: normalizedFiles,
      writeSetCheck,
    };
  }

  return {
    ok: true,
    shortCircuited: false,
    reason: dryRun
      ? `Dry-run: ${normalizedFiles.length} derived artifact(s) require epoch sync`
      : `Ready to update rolling branch ${ROLLING_SYNC_BRANCH} (${normalizedFiles.length} derived artifact(s))`,
    shouldCreateOrUpdatePr: !dryRun,
    targetBranch: ROLLING_SYNC_BRANCH,
    labels: ['auto-converge'],
    changedFiles: normalizedFiles,
    writeSetCheck,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  let files = [];
  const filesIdx = argv.indexOf('--files');
  if (filesIdx !== -1) {
    files = argv.slice(filesIdx + 1);
  } else {
    const out = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
    files = out
      .split('\n')
      .map((line) => line.slice(3).trim())
      .filter(Boolean);
  }

  const res = validateSyncBotWriteSet(files);
  if (!res.ok) {
    process.stderr.write(`${res.code}: ${res.violations.join(', ')}\n`);
    process.exit(1);
  }
  process.stdout.write(`CONVERGENCE_WRITE_SET_OK checked=${res.checkedCount}\n`);
}
