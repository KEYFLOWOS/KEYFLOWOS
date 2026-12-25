#!/usr/bin/env node
// SE-01 (Engine 1 — P0): Live Iterative Codebase & Flow Cartography CLI.
// Pure Node 22 ESM, zero third-party dependencies (D-403).
//
// Usage:
//   node scripts/ci/live-map.mjs --json                    # Print compiled accounting JSON
//   node scripts/ci/live-map.mjs --write                   # Update CODEBASE-ACCOUNTING.json & CANONICAL-STATE.md AUTO-MAP
//   node scripts/ci/live-map.mjs --check                   # Fail-closed zero-drift check against live codebase
//   node scripts/ci/live-map.mjs --diff <base>..<head>     # ArchJIT commit-differential cartography (defaults to HEAD~1..WORKTREE)

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCodebaseAccounting,
  buildMapFromSources,
  checkLiveMapDrift,
  compileCodebaseMap,
  diffCodebaseMaps,
  renderCanonicalAutoBlock,
  syncCanonicalAutoBlock,
} from './live-map-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

const RUNTIME_EXT_RE = /\.(ts|tsx|js|mjs|cjs)$/;
const TEST_FILE_RE = /(\.spec\.|\.test\.|\.d\.ts$)/;

function isTrackedRuntimePath(p) {
  if (!p.startsWith('apps/') && !p.startsWith('packages/')) return false;
  if (
    p.includes('/node_modules/') ||
    p.includes('/dist/') ||
    p.includes('/.next/') ||
    p.includes('/__tests__/') ||
    p.includes('/test/') ||
    p.includes('/tests/') ||
    p.includes('/e2e/')
  ) {
    return false;
  }
  return RUNTIME_EXT_RE.test(p) && !TEST_FILE_RE.test(p);
}

/**
 * Loads a git revision's changed/relevant files into an in-memory map for fast differential cartography.
 */
function buildDiffBetweenGitRefs(rootDir, baseRef, headRef) {
  const diffRange = headRef === 'WORKTREE' ? [baseRef] : [baseRef, headRef];
  const rawNames = execFileSync(
    'git',
    ['diff', '--name-only', '--diff-filter=ACDMR', ...diffRange, '--', 'apps', 'packages'],
    { cwd: rootDir, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const relevantFiles = rawNames.filter(
    (p) => isTrackedRuntimePath(p) || p === 'packages/db/prisma/schema.prisma',
  );

  const baseSources = new Map();
  const headSources = new Map();
  let baseSchema = '';
  let headSchema = '';

  const readGitFile = (ref, relPath) => {
    try {
      return execFileSync('git', ['show', `${ref}:${relPath}`], {
        cwd: rootDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch {
      return null;
    }
  };

  for (const relPath of relevantFiles) {
    const baseText = readGitFile(baseRef, relPath);
    let headText = null;
    if (headRef === 'WORKTREE') {
      const abs = path.join(rootDir, relPath);
      if (fs.existsSync(abs)) headText = fs.readFileSync(abs, 'utf8');
    } else {
      headText = readGitFile(headRef, relPath);
    }

    if (relPath === 'packages/db/prisma/schema.prisma') {
      baseSchema = baseText ?? '';
      headSchema = headText ?? '';
      continue;
    }
    if (baseText !== null) baseSources.set(relPath, baseText);
    if (headText !== null) headSources.set(relPath, headText);
  }

  const baseMap = buildMapFromSources(baseSources, baseSchema);
  const headMap = buildMapFromSources(headSources, headSchema);
  const diff = diffCodebaseMaps(baseMap, headMap);
  return {
    baseRef,
    headRef,
    changedRelevantFiles: relevantFiles.length,
    ...diff,
  };
}

export function writeLiveMapProjections(rootDir = REPO_ROOT) {
  const compiled = compileCodebaseMap(rootDir);
  const accounting = buildCodebaseAccounting(compiled);
  const accountingPath = path.join(rootDir, 'architecture', 'CODEBASE-ACCOUNTING.json');
  fs.writeFileSync(accountingPath, `${JSON.stringify(accounting, null, 2)}\n`, 'utf8');

  const canonicalPath = path.join(rootDir, 'architecture', 'CANONICAL-STATE.md');
  if (fs.existsSync(canonicalPath)) {
    const currentMd = fs.readFileSync(canonicalPath, 'utf8');
    const syncedMd = syncCanonicalAutoBlock(currentMd, renderCanonicalAutoBlock(accounting));
    fs.writeFileSync(canonicalPath, syncedMd, 'utf8');
  }

  return accounting;
}

export function runCli(argv, rootDir = REPO_ROOT) {
  let mode = 'summary';
  let diffArg = null;

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') {
      mode = 'json';
    } else if (a === '--write') {
      mode = 'write';
    } else if (a === '--check') {
      mode = 'check';
    } else if (a === '--diff') {
      mode = 'diff';
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        diffArg = next;
        i += 1;
      }
    } else if (a === '--help' || a === '-h') {
      return {
        exitCode: 0,
        stdout:
          'Usage: node scripts/ci/live-map.mjs [--json | --write | --check | --diff <base>..<head>]\n',
      };
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }

  if (mode === 'write') {
    const accounting = writeLiveMapProjections(rootDir);
    return {
      exitCode: 0,
      stdout: `LIVE_MAP_WRITTEN merkle=${accounting.graphMerkleRoot.slice(0, 16)} files=${accounting.topology.runtimeFiles} routes=${accounting.topology.routes} models=${accounting.topology.prismaModels} scc=${accounting.moduleDag.maxSccSize} frefs=${accounting.moduleDag.forwardRefCount}\n`,
    };
  }

  if (mode === 'check') {
    const res = checkLiveMapDrift(rootDir);
    if (!res.ok) {
      return {
        exitCode: 1,
        stdout: `LIVE_MAP_DRIFT_FAILED:\n${res.drifts.map((d) => `  - ${d}`).join('\n')}\n`,
      };
    }
    return {
      exitCode: 0,
      stdout: `LIVE_MAP_OK merkle=${res.accounting.graphMerkleRoot.slice(0, 16)} files=${res.accounting.topology.runtimeFiles}\n`,
    };
  }

  if (mode === 'diff') {
    let baseRef = 'HEAD~1';
    let headRef = 'WORKTREE';
    if (diffArg) {
      if (diffArg.includes('...')) {
        const parts = diffArg.split('...');
        baseRef = parts[0] || 'HEAD~1';
        headRef = parts[1] || 'HEAD';
      } else if (diffArg.includes('..')) {
        const parts = diffArg.split('..');
        baseRef = parts[0] || 'HEAD~1';
        headRef = parts[1] || 'HEAD';
      } else {
        baseRef = diffArg;
        headRef = 'WORKTREE';
      }
    }
    const diff = buildDiffBetweenGitRefs(rootDir, baseRef, headRef);
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(diff, null, 2)}\n`,
    };
  }

  const compiled = compileCodebaseMap(rootDir);
  const accounting = buildCodebaseAccounting(compiled);
  return {
    exitCode: 0,
    stdout: `${JSON.stringify(accounting, null, 2)}\n`,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const res = runCli(process.argv.slice(2));
    process.stdout.write(res.stdout);
    process.exit(res.exitCode);
  } catch (err) {
    process.stderr.write(`ERROR: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
