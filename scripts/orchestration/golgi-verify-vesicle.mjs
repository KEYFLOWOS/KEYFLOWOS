#!/usr/bin/env node
/**
 * ORCH-04 Phase 2: Combined Pre-GitHub Vesicle Chaperone Proof Certifier (`golgi-verify-vesicle.mjs`).
 *
 * Executes a deterministic, fail-closed combined verification pipeline on a fused Vesicle commit
 * inside a clean Git worktree (restoring original HEAD/branch unconditionally in `finally`),
 * running heavy Node processes strictly sequentially (VM RAM safety) and emitting a tamper-evident
 * SHA-256 Chaperone Proof Certificate bound to the exact Git commit SHA and tree SHA.
 *
 * Fail-Closed Rules (D-331 / LC-D40a / U05-R1):
 *  - Refuses to run on a dirty worktree (zero silent stomping).
 *  - Never marks skipped, missing-env, or inconclusive checks as PASS: if a Vesicle contains
 *    `apps/server/test/*.integration.test.ts` and `DATABASE_URL` is unset, the step is recorded
 *    as `UNVERIFIED_MISSING_ENV` and `certified` is forced to `false`.
 *  - Always runs `verify-governance-integrity.mjs` and `guard-the-bar.mjs --base <baseSha>`.
 *  - Computes canonical SHA-256 digest (`certificateSha256`) verifiable by `verifyChaperoneCertificate`
 *    in `golgi-buffer.mjs` before SNARE docking.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeLeasePath } from './file-lease.mjs';
import { extractPacketTrailers, sha256Canonical } from './golgi-buffer.mjs';
import { runGit } from './golgi-buffer-cli.mjs';

/**
 * Partition changed files in a fused Vesicle into deterministic verification buckets.
 *
 * @param {string[]} files
 */
export function classifyVesicleFiles(files) {
  const normFiles = [...new Set((files || []).map(normalizeLeasePath).filter(Boolean))].sort();
  const partition = {
    allFiles: normFiles,
    serverProdFiles: [],
    serverUnitSpecFiles: [],
    serverIntegrationTestFiles: [],
    webProdFiles: [],
    webTestFiles: [],
    nodeTestFiles: [],
    scriptJsFiles: [],
    migrationFiles: [],
    otherFiles: [],
  };

  for (const f of normFiles) {
    if (f.startsWith('packages/db/prisma/')) {
      partition.migrationFiles.push(f);
    } else if (f.startsWith('apps/server/src/') && f.endsWith('.ts')) {
      if (f.endsWith('.spec.ts') || f.endsWith('.test.ts')) {
        partition.serverUnitSpecFiles.push(f);
      } else {
        partition.serverProdFiles.push(f);
      }
    } else if (f.startsWith('apps/server/test/') && (f.endsWith('.test.ts') || f.endsWith('.spec.ts'))) {
      partition.serverIntegrationTestFiles.push(f);
    } else if (f.startsWith('apps/web/src/') && (f.endsWith('.ts') || f.endsWith('.tsx'))) {
      if (
        f.endsWith('.test.ts') ||
        f.endsWith('.test.tsx') ||
        f.endsWith('.spec.ts') ||
        f.endsWith('.spec.tsx')
      ) {
        partition.webTestFiles.push(f);
      } else {
        partition.webProdFiles.push(f);
      }
    } else if (f.startsWith('scripts/') && f.endsWith('.spec.mjs')) {
      partition.nodeTestFiles.push(f);
      partition.scriptJsFiles.push(f);
    } else if (f.startsWith('scripts/') && (f.endsWith('.mjs') || f.endsWith('.js'))) {
      partition.scriptJsFiles.push(f);
    } else {
      partition.otherFiles.push(f);
    }
  }

  return partition;
}

/**
 * Evaluate ESLint JSON output under KEYFLOWOS non-increasing delta rules:
 *  - ZERO ESLint errors allowed on any file (hard fail).
 *  - Brand-new files (not present at `baseSha`) MUST have 0 warnings (`--max-warnings=0`).
 *  - Modified legacy files MUST NOT increase warning count vs `baseSha` (`headWarnings <= baseWarnings`).
 *
 * @param {Array<{ filePath: string, errorCount: number, warningCount: number }>} headReport
 * @param {Map<string, number>} baseWarningsByRelPath
 * @param {Set<string>} newFileRelPaths
 * @param {string} packageRoot
 */
export function evaluateEslintDelta(headReport, baseWarningsByRelPath, newFileRelPaths, packageRoot) {
  const violations = [];
  let totalErrors = 0;
  let totalWarnings = 0;

  for (const entry of headReport || []) {
    const rel = normalizeLeasePath(path.relative(packageRoot, entry.filePath || ''));
    const errors = Number(entry.errorCount) || 0;
    const warnings = Number(entry.warningCount) || 0;
    totalErrors += errors;
    totalWarnings += warnings;

    if (errors > 0) {
      violations.push(`${rel}: ${errors} error(s)`);
    }
    if (newFileRelPaths.has(rel)) {
      if (warnings > 0) {
        violations.push(`${rel} (new file): ${warnings} warning(s) > 0`);
      }
    } else {
      const baseW = baseWarningsByRelPath.get(rel) ?? 0;
      if (warnings > baseW) {
        violations.push(`${rel}: warnings grew ${baseW} -> ${warnings} (+${warnings - baseW})`);
      }
    }
  }

  return {
    passed: violations.length === 0,
    totalErrors,
    totalWarnings,
    violations,
  };
}

/**
 * Build the deterministic ordered list of sequential verification steps for a partitioned Vesicle.
 *
 * @param {ReturnType<typeof classifyVesicleFiles>} partition
 * @param {{ baseSha: string, hasDatabaseUrl?: boolean }} opts
 */
export function buildVerificationSteps(partition, opts) {
  const baseSha = String(opts?.baseSha || 'origin/main');
  const hasDatabaseUrl = Boolean(opts?.hasDatabaseUrl);
  const steps = [];

  // Mandatory constitutional gates on every Vesicle
  steps.push({
    id: 'governance-integrity',
    cmd: 'node',
    args: ['scripts/ci/verify-governance-integrity.mjs'],
    requiresEnv: null,
  });
  steps.push({
    id: 'guard-the-bar',
    cmd: 'node',
    args: ['scripts/ci/guard-the-bar.mjs', '--base', baseSha],
    requiresEnv: null,
  });
  steps.push({
    id: 'gate-ledger-census',
    cmd: 'node',
    args: ['--test', 'scripts/ci/gate-ledger-census.spec.mjs'],
    requiresEnv: null,
  });
  steps.push({
    id: 'status-guard-g-alias-5',
    cmd: 'node',
    args: ['scripts/agent-memory/status.mjs', '--guard', '--ref', 'HEAD'],
    requiresEnv: null,
  });

  if (partition.scriptJsFiles.length > 0) {
    for (const f of partition.scriptJsFiles) {
      steps.push({
        id: `script-syntax:${f}`,
        cmd: 'node',
        args: ['--check', f],
        requiresEnv: null,
      });
    }
  }

  if (partition.nodeTestFiles.length > 0) {
    steps.push({
      id: 'node-tests',
      cmd: 'node',
      args: ['--test', ...partition.nodeTestFiles],
      requiresEnv: null,
    });
  }

  if (partition.migrationFiles.length > 0) {
    steps.push({
      id: 'prisma-validate',
      cmd: 'pnpm',
      args: ['--filter', '@keyflow/db', 'exec', 'prisma', 'validate'],
      requiresEnv: null,
    });
    steps.push({
      id: 'prisma-generate',
      cmd: 'pnpm',
      args: ['--filter', '@keyflow/db', 'exec', 'prisma', 'generate'],
      requiresEnv: null,
    });
    steps.push({
      id: 'db-build',
      cmd: 'pnpm',
      args: ['--filter', '@keyflow/db', 'build'],
      requiresEnv: null,
    });
    steps.push({
      id: 'prisma-migrate-deploy',
      cmd: 'pnpm',
      args: ['--filter', '@keyflow/db', 'exec', 'prisma', 'migrate', 'deploy'],
      requiresEnv: hasDatabaseUrl ? null : 'DATABASE_URL',
    });
  }

  if (partition.serverProdFiles.length > 0) {
    const rel = partition.serverProdFiles.map((f) => f.replace(/^apps\/server\//, ''));
    steps.push({
      id: 'server-eslint-prod',
      kind: 'eslint-delta',
      packageFilter: 'server',
      packageSubdir: 'apps/server',
      eslintConfig: null,
      relFiles: rel,
      cmd: 'pnpm',
      args: ['--filter', 'server', 'exec', 'eslint', '--format', 'json', ...rel],
      requiresEnv: null,
    });
  }

  const allServerTests = [
    ...partition.serverUnitSpecFiles,
    ...partition.serverIntegrationTestFiles,
  ];
  if (allServerTests.length > 0) {
    const rel = allServerTests.map((f) => f.replace(/^apps\/server\//, ''));
    steps.push({
      id: 'server-eslint-tests',
      kind: 'eslint-delta',
      packageFilter: 'server',
      packageSubdir: 'apps/server',
      eslintConfig: 'eslint.test.config.mjs',
      relFiles: rel,
      cmd: 'pnpm',
      args: [
        '--filter',
        'server',
        'exec',
        'eslint',
        '-c',
        'eslint.test.config.mjs',
        '--format',
        'json',
        ...rel,
      ],
      requiresEnv: null,
    });
  }

  if (partition.serverUnitSpecFiles.length > 0) {
    const rel = partition.serverUnitSpecFiles.map((f) => f.replace(/^apps\/server\//, ''));
    steps.push({
      id: 'server-vitest-unit',
      cmd: 'pnpm',
      args: [
        '--filter',
        'server',
        'exec',
        'vitest',
        'run',
        '-c',
        'vitest.unit.config.ts',
        ...rel,
      ],
      requiresEnv: null,
    });
  }

  if (partition.serverIntegrationTestFiles.length > 0) {
    const rel = partition.serverIntegrationTestFiles.map((f) => f.replace(/^apps\/server\//, ''));
    steps.push({
      id: 'server-vitest-integration',
      cmd: 'pnpm',
      args: ['--filter', 'server', 'exec', 'vitest', 'run', ...rel],
      requiresEnv: hasDatabaseUrl ? null : 'DATABASE_URL',
    });
  }

  const allWebFiles = [...partition.webProdFiles, ...partition.webTestFiles];
  if (allWebFiles.length > 0) {
    const rel = allWebFiles.map((f) => f.replace(/^apps\/web\//, ''));
    steps.push({
      id: 'web-eslint',
      kind: 'eslint-delta',
      packageFilter: 'web',
      packageSubdir: 'apps/web',
      eslintConfig: null,
      relFiles: rel,
      cmd: 'pnpm',
      args: ['--filter', 'web', 'exec', 'eslint', '--format', 'json', ...rel],
      requiresEnv: null,
    });
  }

  if (partition.webTestFiles.length > 0) {
    const rel = partition.webTestFiles.map((f) => f.replace(/^apps\/web\//, ''));
    steps.push({
      id: 'web-vitest',
      cmd: 'pnpm',
      args: ['--filter', 'web', 'exec', 'vitest', 'run', ...rel],
      requiresEnv: null,
    });
  }

  return steps;
}

/**
 * Construct a tamper-evident canonical SHA-256 Chaperone Proof Certificate.
 *
 * @param {{
 *   vesicleId: string,
 *   baseSha: string,
 *   vesicleCommitSha: string,
 *   vesicleTreeSha: string,
 *   packetTrailers: string[],
 *   files: string[],
 *   steps: Array<{ id: string, status: string, exitCode: number | null, durationMs: number, command: string, excerpt?: string }>,
 *   verifiedAtUtc?: string,
 * }} input
 */
export function buildProofCertificate(input) {
  const steps = (input.steps || []).map((s) => ({
    id: s.id,
    status: s.status,
    exitCode: s.exitCode ?? null,
    durationMs: Math.max(0, Math.round(Number(s.durationMs) || 0)),
    command: s.command,
    ...(s.excerpt ? { excerpt: s.excerpt } : {}),
  }));

  const certified =
    steps.length >= 2 &&
    steps.every((s) => s.status === 'PASS') &&
    Array.isArray(input.files) &&
    input.files.length > 0;

  const core = {
    schema: 'keyflow.orch04.chaperone-certificate.v1',
    vesicleId: input.vesicleId,
    baseSha: input.baseSha,
    vesicleCommitSha: input.vesicleCommitSha,
    vesicleTreeSha: input.vesicleTreeSha,
    packetTrailers: [...new Set(input.packetTrailers || [])].sort(),
    files: [...new Set((input.files || []).map(normalizeLeasePath).filter(Boolean))].sort(),
    steps,
    certified,
    verifiedAtUtc: input.verifiedAtUtc || new Date().toISOString(),
  };

  return {
    ...core,
    certificateSha256: sha256Canonical(core),
  };
}

/**
 * Run combined verification on a materialized Vesicle commit/branch inside a CLEAN worktree,
 * unconditionally restoring original HEAD/branch in `finally`.
 *
 * @param {{
 *   worktree: string,
 *   vesicleRef: string,
 *   vesicleId?: string,
 *   baseRef?: string,
 *   env?: Record<string, string>,
 * }} opts
 */
export function verifyMaterializedVesicle(opts) {
  const worktree = path.resolve(opts.worktree);
  const baseRef = opts.baseRef || 'origin/main';
  const vesicleRef = opts.vesicleRef;

  const statusRes = runGit(worktree, ['status', '--porcelain']);
  if (!statusRes.ok) {
    throw new Error(`Failed to inspect git status in ${worktree}: ${statusRes.stderr.trim()}`);
  }
  if (statusRes.stdout.trim().length > 0) {
    throw new Error(`Refusing to verify in dirty worktree ${worktree} (fail-closed)`);
  }

  const baseShaRes = runGit(worktree, ['rev-parse', '--verify', baseRef]);
  if (!baseShaRes.ok) throw new Error(`Base ref "${baseRef}" not found`);
  const baseSha = baseShaRes.stdout.trim();

  const commitShaRes = runGit(worktree, ['rev-parse', '--verify', vesicleRef]);
  if (!commitShaRes.ok) throw new Error(`Vesicle ref "${vesicleRef}" not found`);
  const vesicleCommitSha = commitShaRes.stdout.trim();

  const treeShaRes = runGit(worktree, ['rev-parse', `${vesicleCommitSha}^{tree}`]);
  if (!treeShaRes.ok) throw new Error(`Cannot resolve tree for ${vesicleCommitSha}`);
  const vesicleTreeSha = treeShaRes.stdout.trim();

  const filesRes = runGit(worktree, ['diff', '--name-only', `${baseSha}..${vesicleCommitSha}`]);
  const files = filesRes.ok
    ? filesRes.stdout.split('\n').map((l) => l.trim()).filter(Boolean)
    : [];

  const msgRes = runGit(worktree, ['log', '-1', '--format=%B', vesicleCommitSha]);
  const packetTrailers = extractPacketTrailers(msgRes.ok ? msgRes.stdout : '');

  // Record original HEAD/branch so we restore cleanly even on failure
  const origSym = runGit(worktree, ['symbolic-ref', '--short', '-q', 'HEAD']);
  const origHead = runGit(worktree, ['rev-parse', 'HEAD']).stdout.trim();
  const restoreTarget = origSym.ok && origSym.stdout.trim() ? origSym.stdout.trim() : null;

  const mergedEnv = { ...process.env, ...(opts.env || {}) };
  const partition = classifyVesicleFiles(files);
  const planSteps = buildVerificationSteps(partition, {
    baseSha,
    hasDatabaseUrl: Boolean(mergedEnv.DATABASE_URL),
  });

  const executedSteps = [];

  // Identify newly added files vs modified legacy files relative to baseSha
  const diffStatusRes = runGit(worktree, ['diff', '--name-status', `${baseSha}..${vesicleCommitSha}`]);
  const newFiles = new Set();
  if (diffStatusRes.ok) {
    for (const line of diffStatusRes.stdout.split('\n')) {
      const [status, filePath] = line.split('\t');
      if (status && status.startsWith('A') && filePath) {
        newFiles.add(normalizeLeasePath(filePath));
      }
    }
  }

  // Pre-measure baseSha ESLint warning counts ONLY for modified legacy files touched by eslint-delta steps
  const eslintRatchetSteps = planSteps.filter((s) => s.kind === 'eslint-delta');
  const baseWarningsByStep = new Map();

  const parseEslintJson = (rawOut) => {
    const startIdx = rawOut.indexOf('[');
    const endIdx = rawOut.lastIndexOf(']');
    if (startIdx === -1 || endIdx <= startIdx) return null;
    try {
      return JSON.parse(rawOut.slice(startIdx, endIdx + 1));
    } catch (_err) {
      return null;
    }
  };

  try {
    if (eslintRatchetSteps.length > 0) {
      const coBase = runGit(worktree, ['checkout', '--detach', baseSha]);
      if (!coBase.ok) {
        throw new Error(`Failed to checkout baseSha ${baseSha}: ${coBase.stderr.trim()}`);
      }
      for (const step of eslintRatchetSteps) {
        const legacyRelFiles = step.relFiles.filter(
          (rel) => !newFiles.has(normalizeLeasePath(`${step.packageSubdir}/${rel}`)),
        );
        const warningMap = new Map();
        if (legacyRelFiles.length > 0) {
          const baseArgs = ['--filter', step.packageFilter, 'exec', 'eslint'];
          if (step.eslintConfig) baseArgs.push('-c', step.eslintConfig);
          baseArgs.push('--format', 'json', ...legacyRelFiles);
          const proc = spawnSync('pnpm', baseArgs, {
            cwd: worktree,
            env: mergedEnv,
            encoding: 'utf8',
            timeout: 180_000,
            maxBuffer: 32 * 1024 * 1024,
          });
          const parsed = parseEslintJson(proc.stdout || '');
          const pkgRoot = path.join(worktree, step.packageSubdir);
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              const rel = normalizeLeasePath(path.relative(pkgRoot, entry.filePath || ''));
              warningMap.set(rel, Number(entry.warningCount) || 0);
            }
          }
        }
        baseWarningsByStep.set(step.id, warningMap);
      }
    }

    const coRes = runGit(worktree, ['checkout', '--detach', vesicleCommitSha]);
    if (!coRes.ok) {
      throw new Error(`Failed to checkout ${vesicleCommitSha}: ${coRes.stderr.trim()}`);
    }

    for (const step of planSteps) {
      const commandStr = `${step.cmd} ${step.args.join(' ')}`;
      if (step.requiresEnv) {
        executedSteps.push({
          id: step.id,
          status: 'UNVERIFIED_MISSING_ENV',
          exitCode: null,
          durationMs: 0,
          command: commandStr,
          excerpt: `Missing required environment variable: ${step.requiresEnv}`,
        });
        continue;
      }

      const start = Date.now();
      const proc = spawnSync(step.cmd, step.args, {
        cwd: worktree,
        env: mergedEnv,
        encoding: 'utf8',
        timeout: 240_000,
        maxBuffer: 32 * 1024 * 1024,
      });
      const durationMs = Date.now() - start;

      if (step.kind === 'eslint-delta') {
        const parsed = parseEslintJson(proc.stdout || '');
        if (!Array.isArray(parsed)) {
          executedSteps.push({
            id: step.id,
            status: 'FAIL',
            exitCode: proc.status,
            durationMs,
            command: commandStr,
            excerpt: (`Failed to parse ESLint JSON output: ${proc.stderr || proc.stdout || ''}`).slice(-600),
          });
          continue;
        }
        const pkgRoot = path.join(worktree, step.packageSubdir);
        const newRelSet = new Set(
          step.relFiles.filter((rel) =>
            newFiles.has(normalizeLeasePath(`${step.packageSubdir}/${rel}`)),
          ),
        );
        const evalRes = evaluateEslintDelta(
          parsed,
          baseWarningsByStep.get(step.id) || new Map(),
          newRelSet,
          pkgRoot,
        );
        executedSteps.push({
          id: step.id,
          status: evalRes.passed ? 'PASS' : 'FAIL',
          exitCode: evalRes.passed ? 0 : 1,
          durationMs,
          command: commandStr,
          excerpt: evalRes.passed
            ? undefined
            : evalRes.violations.join('; ').slice(-600),
        });
        continue;
      }

      const combined = `${proc.stdout || ''}\n${proc.stderr || ''}`.trim();
      const ok = proc.status === 0 && !proc.error;

      // Extra fail-closed semantic check for verify-governance-integrity JSON
      let semanticOk = ok;
      if (semanticOk && step.id === 'governance-integrity') {
        try {
          const parsed = JSON.parse(proc.stdout || '{}');
          if (parsed.ok !== true) semanticOk = false;
        } catch (_parseErr) {
          semanticOk = false;
        }
      }

      executedSteps.push({
        id: step.id,
        status: semanticOk ? 'PASS' : 'FAIL',
        exitCode: proc.status,
        durationMs,
        command: commandStr,
        excerpt: semanticOk ? undefined : combined.slice(-600),
      });
    }
  } finally {
    if (restoreTarget) {
      runGit(worktree, ['checkout', restoreTarget]);
    } else if (origHead) {
      runGit(worktree, ['checkout', '--detach', origHead]);
    }
  }

  return buildProofCertificate({
    vesicleId: opts.vesicleId || vesicleRef,
    baseSha,
    vesicleCommitSha,
    vesicleTreeSha,
    packetTrailers,
    files,
    steps: executedSteps,
  });
}

function parseArgs(argv) {
  const opts = {
    worktree: process.cwd(),
    vesicleRef: null,
    vesicleId: null,
    baseRef: 'origin/main',
    outPath: null,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--worktree') opts.worktree = argv[++i];
    else if (a === '--vesicle-ref') opts.vesicleRef = argv[++i];
    else if (a === '--vesicle-id') opts.vesicleId = argv[++i];
    else if (a === '--base') opts.baseRef = argv[++i];
    else if (a === '--out') opts.outPath = argv[++i];
    else if (a === '--json') opts.json = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.vesicleRef) {
    console.error(
      'Usage: node scripts/orchestration/golgi-verify-vesicle.mjs --worktree <dir> --vesicle-ref <branch|sha> [--vesicle-id vesicle-01] [--base origin/main] [--out cert.json] [--json]',
    );
    process.exit(2);
  }

  const cert = verifyMaterializedVesicle(opts);
  if (opts.outPath) {
    fs.writeFileSync(opts.outPath, `${JSON.stringify(cert, null, 2)}\n`);
  }

  if (opts.json) {
    console.log(JSON.stringify(cert, null, 2));
  } else {
    console.log(`# ORCH-04 Chaperone Proof Certificate: ${cert.vesicleId}`);
    console.log(
      `- **Certified:** ${cert.certified ? 'YES (PASS)' : 'NO (FAILED / UNVERIFIED)'} | **Commit:** \`${cert.vesicleCommitSha.slice(0, 12)}\` | **Tree:** \`${cert.vesicleTreeSha.slice(0, 12)}\``,
    );
    console.log(`- **Certificate SHA-256:** \`${cert.certificateSha256}\``);
    console.log(`- **Packet Trailers:** ${cert.packetTrailers.join(', ') || '(none)'}`);
    console.log('');
    for (const s of cert.steps) {
      console.log(`- [${s.status}] \`${s.id}\` (${s.durationMs}ms)`);
      if (s.excerpt) console.log(`  > ${s.excerpt.split('\n').slice(-3).join(' | ')}`);
    }
  }

  process.exit(cert.certified ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[ORCH-04 golgi-verify-vesicle] ERROR: ${err?.message || err}`);
    process.exit(1);
  });
}
