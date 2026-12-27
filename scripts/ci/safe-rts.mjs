#!/usr/bin/env node
/**
 * CI-SAFE-RTS-01: Deterministic Safe Regression Test Selection (Rothermel & Harrold 1996)
 * & Constructive-Trace Content-Addressed Cache Keys (Mokhov, Mitchell & Peyton Jones 2018).
 *
 * Constitutional Invariant (D-331 / LC-D40a):
 *  - `merge_group` and `push` ALWAYS force `runAll: true` (100% comprehensive batch verification).
 *  - Empty diff or ANY touch to shared foundations (`packages/db/**`, `packages/shared/**`,
 *    `packages/api/**`, `packages/ui/**`, `.github/workflows/**`, `scripts/ci/**`, root manifests)
 *    ALWAYS fails closed to `runAll: true` (`NC-RTS-FAIL-CLOSED`).
 *  - Only pure `pull_request` diffs cleanly scoped to isolated surfaces skip unrelated heavy lanes.
 *
 * Zero external dependencies (D-403). Pure Node 22 ESM.
 */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SHARED_FOUNDATION_PREFIXES = [
  'packages/db/',
  'packages/shared/',
  'packages/api/',
  'packages/ui/',
  '.github/workflows/',
  'scripts/ci/',
];

export const SHARED_FOUNDATION_EXACT = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'turbo.json',
  'tsconfig.base.json',
  'tsconfig.json',
  '.nvmrc',
]);

export const LOCKFILE_BASENAMES = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'bun.lockb',
  'bun.lock',
  'requirements.txt',
  'poetry.lock',
  'uv.lock',
]);

function normalizePath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

export function isSharedFoundationPath(filePath) {
  const norm = normalizePath(filePath);
  if (!norm) return true;
  if (SHARED_FOUNDATION_EXACT.has(norm)) return true;
  const basename = norm.slice(norm.lastIndexOf('/') + 1);
  if (LOCKFILE_BASENAMES.has(basename)) return true;
  return SHARED_FOUNDATION_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/**
 * Deterministic Safe RTS lane selector over changed file paths.
 *
 * @param {string[]} changedFiles
 * @param {{ eventName?: string }} [options]
 */
export function classifyChangedPaths(changedFiles, { eventName = 'pull_request' } = {}) {
  const normalized = Array.isArray(changedFiles)
    ? changedFiles.map(normalizePath).filter(Boolean)
    : [];

  const fullPlan = (reason) => ({
    runAll: true,
    reason,
    runServer: true,
    runWeb: true,
    runE2e: true,
    runPython: true,
    runDast: true,
    runWorkerProof: true,
    runScriptSpecs: true,
    changedCount: normalized.length,
  });

  if (eventName !== 'pull_request') {
    return fullPlan(`NON_PR_EVENT_FULL_SUITE (${eventName})`);
  }
  if (normalized.length === 0) {
    return fullPlan('EMPTY_DIFF_FAIL_CLOSED');
  }

  for (const f of normalized) {
    if (isSharedFoundationPath(f)) {
      return fullPlan(`SHARED_FOUNDATION_TOUCHED (${f})`);
    }
  }

  let runServer = false;
  let runWeb = false;
  let runE2e = false;
  let runPython = false;
  let runDast = false;
  let runWorkerProof = false;
  let unknownPath = null;

  for (const f of normalized) {
    if (f.startsWith('apps/server/')) {
      runServer = true;
      runDast = true;
    } else if (f.startsWith('apps/web/')) {
      runWeb = true;
      runE2e = true;
    } else if (f.startsWith('apps/voice-agent/')) {
      runServer = true;
    } else if (
      f.startsWith('apps/compute-engine/') ||
      f.startsWith('services/compute-engine/') ||
      f.startsWith('services/intelligence-harvester/') ||
      f.endsWith('.py')
    ) {
      runPython = true;
    } else if (f.startsWith('scripts/agent-control/')) {
      runWorkerProof = true;
    } else if (
      f.startsWith('docs/') ||
      f.startsWith('architecture/') ||
      f.startsWith('scripts/agent-memory/') ||
      f.startsWith('scripts/orchestration/') ||
      f.startsWith('scripts/rd/') ||
      f.startsWith('scripts/os/') ||
      f === 'AGENTS.md' ||
      f === 'CLAUDE.md' ||
      f === 'BOARD.md' ||
      f === 'README.md'
    ) {
      // Covered by pre-install script specs (always on)
    } else {
      unknownPath = f;
      break;
    }
  }

  if (unknownPath) {
    return fullPlan(`UNCLASSIFIED_PATH_FAIL_CLOSED (${unknownPath})`);
  }

  return {
    runAll: false,
    reason: 'SAFE_RTS_SCOPED_PR',
    runServer,
    runWeb,
    runE2e,
    runPython,
    runDast,
    runWorkerProof,
    runScriptSpecs: true,
    changedCount: normalized.length,
  };
}

/**
 * Constructive-trace content-addressed cache key (Mokhov, Mitchell & Peyton Jones 2018).
 * Guarantees cache invalidation whenever lockfile, Prisma schema, tsconfig, or Node pin changes.
 *
 * @param {{ lockHash: string, schemaHash: string, tsconfigHash: string, nodeVersion: string, lane: string }} inputs
 */
export function computeConstructiveCacheKey({
  lockHash,
  schemaHash,
  tsconfigHash,
  nodeVersion,
  lane,
}) {
  for (const [k, v] of Object.entries({ lockHash, schemaHash, tsconfigHash, nodeVersion, lane })) {
    if (typeof v !== 'string' || !v.trim()) {
      throw new TypeError(`computeConstructiveCacheKey: ${k} must be a non-empty string`);
    }
  }
  const digest = createHash('sha256')
    .update(`${lane}|${nodeVersion}|${lockHash}|${schemaHash}|${tsconfigHash}`)
    .digest('hex')
    .slice(0, 16);
  return `kf-ct-${lane}-${nodeVersion}-${digest}`;
}

function runCli() {
  const args = process.argv.slice(2);
  const writeGhaOutput = args.includes('--github-output');
  const positional = args.filter((a) => !a.startsWith('--'));
  const baseRef = positional[0] || 'origin/main';
  const eventName = process.env.GITHUB_EVENT_NAME || 'pull_request';
  let files = [];
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
      encoding: 'utf8',
    });
    files = out.split(/\r?\n/).filter(Boolean);
  } catch {
    files = [];
  }
  const result = classifyChangedPaths(files, { eventName });
  if (writeGhaOutput && process.env.GITHUB_OUTPUT) {
    const lines = [
      `run_all=${result.runAll}`,
      `run_server=${result.runServer}`,
      `run_web=${result.runWeb}`,
      `run_e2e=${result.runE2e}`,
      `run_python=${result.runPython}`,
      `run_dast=${result.runDast}`,
      `run_worker_proof=${result.runWorkerProof}`,
      `reason=${result.reason}`,
    ];
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`, 'utf8');
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
