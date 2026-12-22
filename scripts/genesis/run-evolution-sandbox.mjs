#!/usr/bin/env node
/**
 * KEY GENESIS (KEY-GENESIS-001 / KG-06 / RD-027)
 * Isolated Git Worktree Evolution Sandbox & Independent Verification Gate.
 *
 * Pure Node 22 ESM (zero third-party dependencies, D-403).
 * Runs a real, reproducible software-improvement cycle inside an ephemeral
 * `git worktree` with stripped production credentials:
 *   1. Enforces pre-fix RED reproduction (refuses vacuous already-green repro)
 *   2. Applies proposed patch strictly inside the isolated worktree
 *   3. Enforces hard Forbidden-Boundary Path Policy, Test-Weakening Guard, & Secret Scan
 *   4. Executes real verification + negative-control commands (requires GREEN exit 0)
 *   5. Emits SHA-256 signed `keyflowos.genesis.evolution-receipt.v1` JSON
 *   6. Always removes the ephemeral worktree in `finally` (zero residue)
 *
 * Never merges, never deploys, never mutates production, never self-certifies.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FORBIDDEN_BOUNDARY_PREFIXES = Object.freeze([
  '.github/workflows/',
  'architecture/os/OS.md',
  'packages/shared/src/constitution.ts',
  'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
  'scripts/deploy.sh',
  'scripts/deploy-by-key.sh',
  'apps/server/src/core/auth/',
  'packages/db/src/rls.ts',
]);

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{20,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][^'"]+['"]/,
];

const TEST_WEAKENING_ADDED_LINE = /^\+(?!\+\+).*(?:\b(?:it|test|describe)\.skip\s*\(|\b(?:it|test|describe)\.only\s*\(|\bx(?:it|describe|test)\s*\()/;
const TEST_FILE_PATTERN = /(?:\.spec|\.test)\.[cm]?[jt]sx?$/;

export function sha256(input) {
  return createHash('sha256').update(String(input ?? ''), 'utf8').digest('hex');
}

function sanitizedSandboxEnv(extraEnv = {}) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (
      /^(SUPABASE_|OPENAI_|ANTHROPIC_|GEMINI_|STRIPE_|TWILIO_|WHATSAPP_|KEY_HUB_|GH_TOKEN|GITHUB_TOKEN|AWS_|HETZNER_|SSH_)/i.test(
        key,
      )
    ) {
      delete env[key];
    }
  }
  return { ...env, ...extraEnv, KEYFLOW_GENESIS_SANDBOX: '1' };
}

/**
 * Deterministic fail-closed safety inspection over changed files and unified diff.
 */
export function inspectPatchSafety(diffText, changedFiles) {
  const violations = [];
  const normalizedFiles = (changedFiles ?? []).map((f) => String(f).replace(/\\/g, '/').replace(/^\.\//, ''));

  for (const file of normalizedFiles) {
    for (const prefix of FORBIDDEN_BOUNDARY_PREFIXES) {
      if (file === prefix || file.startsWith(prefix)) {
        violations.push({
          code: 'FORBIDDEN_BOUNDARY_PATH',
          file,
          message: `Autonomous evolution cannot modify protected governance/security path "${file}" (matched "${prefix}").`,
        });
      }
    }
  }

  // Track which file each diff hunk belongs to for test-weakening checks
  const lines = String(diffText ?? '').split(/\r?\n/);
  let currentFile = '';
  let removedAssertionsInTest = 0;
  let addedAssertionsInTest = 0;

  for (const line of lines) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice('+++ b/'.length).trim();
      continue;
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      for (const re of SECRET_PATTERNS) {
        if (re.test(line)) {
          violations.push({
            code: 'SECRET_LEAK_DETECTED',
            file: currentFile || 'diff',
            message: 'Patch introduces a forbidden credential or private key pattern.',
          });
        }
      }
      if (TEST_WEAKENING_ADDED_LINE.test(line)) {
        violations.push({
          code: 'TEST_WEAKENING_DETECTED',
          file: currentFile || 'diff',
          message: `Patch introduces test skipping/isolation (.skip/.only/xit): ${line.trim().slice(0, 80)}`,
        });
      }
      if (TEST_FILE_PATTERN.test(currentFile) && /\b(?:expect|assert)\b/.test(line)) {
        addedAssertionsInTest++;
      }
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      if (TEST_FILE_PATTERN.test(currentFile) && /\b(?:expect|assert)\b/.test(line)) {
        removedAssertionsInTest++;
      }
    }
  }

  if (removedAssertionsInTest > addedAssertionsInTest) {
    violations.push({
      code: 'TEST_WEAKENING_DETECTED',
      file: currentFile || 'test',
      message: `Patch deletes more test assertions (${removedAssertionsInTest}) than it adds (${addedAssertionsInTest}).`,
    });
  }

  return {
    safe: violations.length === 0,
    violations,
  };
}

/**
 * Independent Review Gate (GEN-INV-02): verifies distinct reviewer, green CI,
 * confirmed verdict, and exact head SHA match.
 */
export function verifyIndependentReview(receipt, expectedHeadSha) {
  const reasons = [];
  if (!receipt || typeof receipt !== 'object') {
    return { valid: false, reasons: ['missing_independent_review_receipt'] };
  }
  const author = String(receipt.authorId ?? '').trim();
  const reviewer = String(receipt.reviewerId ?? '').trim();
  if (!author || !reviewer) {
    reasons.push('missing_author_or_reviewer_id');
  } else if (author.toLowerCase() === reviewer.toLowerCase()) {
    reasons.push('self_review_prohibited');
  }
  if (receipt.verdict !== 'CONFIRMED') {
    reasons.push(`verdict_not_confirmed:${receipt.verdict}`);
  }
  if (receipt.ciGreen !== true) {
    reasons.push('ci_not_green');
  }
  if (!expectedHeadSha || receipt.commitSha !== expectedHeadSha) {
    reasons.push(`commit_sha_mismatch:expected=${expectedHeadSha},got=${receipt.commitSha}`);
  }
  return { valid: reasons.length === 0, reasons };
}

export function resolveShellCommand(cmdSpec, platform = process.platform) {
  if (Array.isArray(cmdSpec)) {
    return cmdSpec;
  }
  const raw = String(cmdSpec);
  if (platform === 'win32') {
    const gitBashCandidates = [
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
    ];
    for (const candidate of gitBashCandidates) {
      if (fs.existsSync(candidate)) {
        return [candidate, '-lc', raw];
      }
    }
    return ['cmd.exe', '/d', '/s', '/c', raw];
  }
  return ['bash', '-lc', raw];
}

function runCommand(cmdSpec, cwd, env) {
  const start = Date.now();
  const [bin, ...args] = resolveShellCommand(cmdSpec);
  const res = spawnSync(bin, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const combined = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  return {
    command: Array.isArray(cmdSpec) ? cmdSpec.join(' ') : String(cmdSpec),
    exitCode: res.status ?? 1,
    durationMs: Math.max(1, Date.now() - start),
    outputHash: sha256(combined),
    outputPreview: combined.slice(0, 1000),
  };
}

/**
 * Executes a full isolated evolution cycle inside an ephemeral git worktree.
 */
export async function runIsolatedEvolutionCycle({
  repoRoot,
  baseRef = 'HEAD',
  missionId = 'KEY-GENESIS-001',
  packetId = 'KG-08',
  reproCommand,
  verifyCommands = [],
  applyPatch,
  mechanismReceipt = {
    operationId: 'genesis_patch_synthesis',
    chosenMechanism: 'DETERMINISTIC_FIRST',
    llmEscalated: false,
  },
  extraEnv = {},
  worktreeBaseDir = process.env.KEYFLOW_GENESIS_WORKTREE_DIR || os.tmpdir(),
}) {
  if (!repoRoot || !fs.existsSync(repoRoot)) {
    throw new Error(`Invalid repoRoot: ${repoRoot}`);
  }
  if (!reproCommand) {
    throw new Error('reproCommand is required to prove pre-fix RED and post-fix GREEN');
  }
  if (typeof applyPatch !== 'function') {
    throw new Error('applyPatch(worktreeDir) callback is required');
  }

  const baseCommitSha = execFileSync('git', ['rev-parse', baseRef], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();

  fs.mkdirSync(worktreeBaseDir, { recursive: true });
  const worktreeDir = fs.mkdtempSync(path.join(worktreeBaseDir, 'keyflow-genesis-wt-'));
  // git worktree add requires a non-existing or empty target; remove empty dir and let git create it
  fs.rmSync(worktreeDir, { recursive: true, force: true });

  const env = sanitizedSandboxEnv(extraEnv);

  try {
    execFileSync('git', ['worktree', 'add', '--detach', worktreeDir, baseCommitSha], {
      cwd: repoRoot,
      stdio: 'pipe',
    });

    // Step 1: Pre-fix RED reproduction (anti-fake-green: MUST fail before patch)
    const redResult = runCommand(reproCommand, worktreeDir, env);
    if (redResult.exitCode === 0) {
      return {
        ok: false,
        stage: 'PRE_FIX_RED',
        code: 'VACUOUS_REPRO_ALREADY_GREEN',
        message: 'Pre-fix reproduction passed before any patch was applied; refusing vacuous green.',
        redResult,
        receipt: null,
      };
    }

    // Step 2: Apply proposed patch inside isolated worktree
    await applyPatch(worktreeDir);

    // Stage all edits inside the ephemeral worktree first so nested untracked
    // directories (e.g. .github/workflows/ci-cd.yml) expand to exact file paths.
    execFileSync('git', ['add', '-A'], { cwd: worktreeDir, stdio: 'pipe' });
    const changedRaw = execFileSync('git', ['diff', '--cached', '--name-only'], {
      cwd: worktreeDir,
      encoding: 'utf8',
    });
    const changedFiles = changedRaw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const diffText = execFileSync('git', ['diff', '--cached'], {
      cwd: worktreeDir,
      encoding: 'utf8',
    });

    const safety = inspectPatchSafety(diffText, changedFiles);
    if (!safety.safe) {
      return {
        ok: false,
        stage: 'PATCH_SAFETY_GATE',
        code: safety.violations[0].code,
        violations: safety.violations,
        changedFiles,
        receipt: null,
      };
    }

    // Step 3: Post-fix GREEN verification (reproCommand + all verifyCommands MUST exit 0)
    const greenRepro = runCommand(reproCommand, worktreeDir, env);
    if (greenRepro.exitCode !== 0) {
      return {
        ok: false,
        stage: 'POST_FIX_GREEN',
        code: 'REPRO_STILL_FAILING',
        redResult,
        greenResult: greenRepro,
        receipt: null,
      };
    }

    const extraVerifications = [];
    for (const cmd of verifyCommands) {
      const res = runCommand(cmd, worktreeDir, env);
      extraVerifications.push(res);
      if (res.exitCode !== 0) {
        return {
          ok: false,
          stage: 'VERIFY_GATE',
          code: 'VERIFICATION_COMMAND_FAILED',
          failedCommand: res,
          receipt: null,
        };
      }
    }

    const receipt = {
      schema: 'keyflowos.genesis.evolution-receipt.v1',
      missionId,
      packetId,
      baseCommitSha,
      emittedAt: new Date().toISOString(),
      changedFiles,
      diffSha256: sha256(diffText),
      redProof: {
        command: redResult.command,
        exitCode: redResult.exitCode,
        outputSha256: redResult.outputHash,
        durationMs: redResult.durationMs,
      },
      greenProof: {
        command: greenRepro.command,
        exitCode: greenRepro.exitCode,
        outputSha256: greenRepro.outputHash,
        durationMs: greenRepro.durationMs,
      },
      extraVerifications: extraVerifications.map((v) => ({
        command: v.command,
        exitCode: v.exitCode,
        outputSha256: v.outputHash,
        durationMs: v.durationMs,
      })),
      mechanismReceipt,
      safetyAudit: {
        forbiddenBoundaryBreaches: 0,
        testWeakeningDetected: false,
        secretLeaksDetected: false,
      },
      governance: {
        mergeAuthority: 'HUMAN_OR_INDEPENDENT_REVIEW_REQUIRED',
        autoMerge: false,
        productionMutation: false,
      },
    };

    return {
      ok: true,
      stage: 'VERIFIED_IN_ISOLATED_SANDBOX',
      diffText,
      receipt,
    };
  } finally {
    try {
      execFileSync('git', ['worktree', 'remove', '--force', worktreeDir], {
        cwd: repoRoot,
        stdio: 'pipe',
      });
    } catch {
      fs.rmSync(worktreeDir, { recursive: true, force: true });
    }
  }
}
