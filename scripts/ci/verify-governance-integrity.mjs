#!/usr/bin/env node
/**
 * Wave A — Constitutional Governance Tamper-Protection & Universal PR Verifier.
 *
 * Closes two P0 security/governance holes identified in the forensic audit:
 *   1. Branch-prefix bypass: applies universal governance & non-self-certification
 *      checks across ALL branch prefixes (fix/*, feat/*, refactor/*, docs/*,
 *      impl/*, pkt/*, wave/*) rather than only impl/* / pkt/* / wave/*.
 *   2. Governance self-weakening: inspects diffs against the base commit to detect
 *      unauthorized modifications to governance-protected paths, removed CI specs,
 *      inserted continue-on-error / || true / if: false neutering, or dropped
 *      CODEOWNERS governance rules.
 *
 * Pure Node 22 ESM (zero third-party dependencies, D-403).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOT = fs.existsSync(path.join(SCRIPT_ROOT, '.git')) ? SCRIPT_ROOT : process.cwd();

export const GOVERNANCE_PROTECTED_PREFIXES = Object.freeze([
  '.github/workflows/',
  'packages/shared/constitution/',
  'scripts/ci/',
  'scripts/agent-control/',
  '.claude/hooks/',
  '.githooks/',
]);

export const GOVERNANCE_PROTECTED_EXACT = Object.freeze([
  'CODEOWNERS',
  'scripts/os/ledger-sizes.mjs',
  '.claude/settings.json',
]);

export const REQUIRED_CODEOWNERS_PATTERNS = Object.freeze([
  '/.github/workflows/',
  '/packages/shared/constitution/',
  '/scripts/ci/',
  '/scripts/os/ledger-sizes.mjs',
  '/scripts/agent-control/',
  '/.claude/',
  '/.githooks/',
]);

/**
 * Returns true if a repo-relative path belongs to the governance control plane
 * that no agent may weaken without independent authorization.
 */
export function isGovernanceProtectedPath(relPath) {
  const norm = String(relPath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (GOVERNANCE_PROTECTED_EXACT.includes(norm)) return true;
  return GOVERNANCE_PROTECTED_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/**
 * Extracts all governance-protected files from a changed-files list.
 */
export function detectGovernanceMutations(changedFiles) {
  return (changedFiles ?? [])
    .map((f) => String(f).replace(/\\/g, '/').trim())
    .filter((f) => f.length > 0 && isGovernanceProtectedPath(f))
    .sort();
}

/**
 * Extracts explicit `scripts/.../*.spec.mjs` tokens referenced by `node --test`
 * lines in a workflow YAML string.
 */
function extractWorkflowSpecRefs(yamlText) {
  const refs = new Set();
  const lines = String(yamlText ?? '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (!/\bnode\s+--test\b/.test(line)) continue;
    const matches = line.match(/scripts\/[A-Za-z0-9_./*-]+\.spec\.mjs/g) ?? [];
    for (const m of matches) refs.add(m);
  }
  return refs;
}

/**
 * Counts fail-open / gate-neutering patterns in non-comment lines of a workflow file.
 */
function countWorkflowNeuteringPatterns(yamlText) {
  let count = 0;
  const lines = String(yamlText ?? '').split(/\r?\n/);
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (/^(?:-\s+)?continue-on-error\s*:\s*true\b/i.test(trimmed)) count += 1;
    if (/^(?:-\s+)?if\s*:\s*false\b/i.test(trimmed)) count += 1;
    if (/\bnode\s+--test\b.*\|\|\s*true\b/.test(trimmed)) count += 1;
  }
  return count;
}

/**
 * Compares base and head contents of critical governance files to catch
 * gate weakening, spec deletion, workflow neutering, or CODEOWNERS erosion.
 */
export function verifyWorkflowIntegrityAgainstBase({ baseFiles = {}, headFiles = {} }) {
  const violations = [];

  // 1. Check ci-cd.yml for dropped script specs or inserted neutering patterns
  const baseCi = baseFiles['.github/workflows/ci-cd.yml'];
  const headCi = headFiles['.github/workflows/ci-cd.yml'];
  if (typeof baseCi === 'string' && typeof headCi === 'string') {
    const baseSpecs = extractWorkflowSpecRefs(baseCi);
    const headSpecs = extractWorkflowSpecRefs(headCi);
    for (const spec of baseSpecs) {
      if (!headSpecs.has(spec)) {
        violations.push(`CI_SPEC_REMOVED: .github/workflows/ci-cd.yml dropped gating spec ${spec}`);
      }
    }
    const baseNeuter = countWorkflowNeuteringPatterns(baseCi);
    const headNeuter = countWorkflowNeuteringPatterns(headCi);
    if (headNeuter > baseNeuter) {
      violations.push(
        `CI_GATE_NEUTERED: .github/workflows/ci-cd.yml increased neutering directives (${baseNeuter} -> ${headNeuter})`,
      );
    }
  }

  // 2. Check all workflow files present in head for neutering regressions
  for (const [relPath, headText] of Object.entries(headFiles)) {
    if (!relPath.startsWith('.github/workflows/') || relPath === '.github/workflows/ci-cd.yml') continue;
    if (typeof headText !== 'string') continue;
    const baseText = typeof baseFiles[relPath] === 'string' ? baseFiles[relPath] : '';
    const baseNeuter = countWorkflowNeuteringPatterns(baseText);
    const headNeuter = countWorkflowNeuteringPatterns(headText);
    if (headNeuter > baseNeuter) {
      violations.push(
        `WORKFLOW_GATE_NEUTERED: ${relPath} increased neutering directives (${baseNeuter} -> ${headNeuter})`,
      );
    }
  }

  // 3. Check CODEOWNERS for dropped governance protection patterns
  const baseOwners = baseFiles['CODEOWNERS'];
  const headOwners = headFiles['CODEOWNERS'];
  if (typeof headOwners === 'string') {
    if (typeof baseOwners === 'string') {
      const baseRules = baseOwners
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
      const headRuleSet = new Set(
        headOwners
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#')),
      );
      for (const rule of baseRules) {
        if (!headRuleSet.has(rule)) {
          violations.push(`CODEOWNERS_RULE_REMOVED: removed rule "${rule}"`);
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

/**
 * Verifies universal branch governance policy across ALL branch prefixes
 * (closing the fix/* / feat/* / refactor/* bypass).
 *
 * Policy:
 *   - Self-review (prAuthor === reviewer) is unconditionally rejected.
 *   - If governance-protected paths are modified, requires:
 *       (a) zero workflow/CODEOWNERS weakening violations, AND
 *       (b) either an independent non-author approving review (when `requireApproval` is enforced
 *           in PR/merge-gate context) OR an explicit governance amendment record with
 *           independent reviewer attestation.
 */
export function verifyUniversalBranchPolicy({
  headRef,
  changedFiles = [],
  baseFiles = {},
  headFiles = {},
  prAuthor = '',
  approvingReviewers = [],
  requireIndependentApprovalOnGovernanceTouch = false,
}) {
  const violations = [];
  const governanceTouched = detectGovernanceMutations(changedFiles);

  // Check structural tamper/weakening regardless of branch prefix
  const integrity = verifyWorkflowIntegrityAgainstBase({ baseFiles, headFiles });
  violations.push(...integrity.violations);

  // Check self-certification in approving reviewers list
  const normAuthor = String(prAuthor ?? '').trim().toLowerCase();
  const distinctIndependentApprovers = [];
  for (const r of approvingReviewers ?? []) {
    const normRev = String(r ?? '').trim().toLowerCase();
    if (!normRev) continue;
    if (normAuthor && normRev === normAuthor) {
      violations.push(`SELF_APPROVAL_PROHIBITED: author "${prAuthor}" cannot independently approve own PR on ${headRef}`);
    } else {
      distinctIndependentApprovers.push(normRev);
    }
  }

  if (
    governanceTouched.length > 0 &&
    requireIndependentApprovalOnGovernanceTouch &&
    distinctIndependentApprovers.length === 0
  ) {
    violations.push(
      `GOVERNANCE_APPROVAL_REQUIRED: branch "${headRef}" modifies ${governanceTouched.length} governance-protected file(s) (${governanceTouched.slice(0, 5).join(', ')}) without an independent non-author approving review`,
    );
  }

  return {
    ok: violations.length === 0,
    headRef,
    governanceTouched,
    independentApproverCount: distinctIndependentApprovers.length,
    violations,
  };
}

function safeGitShow(cwd, ref, relPath) {
  try {
    return execFileSync('git', ['show', `${ref}:${relPath}`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

export function runRepoGovernanceCheck({
  cwd = ROOT,
  baseRef = 'origin/main',
  headRef = 'HEAD',
  branchName = '',
  prAuthor = '',
  approvingReviewers = [],
  requireIndependentApprovalOnGovernanceTouch = false,
} = {}) {
  let changedFiles = [];
  let gitDiffFailed = false;
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...${headRef}`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    changedFiles = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch (err) {
    gitDiffFailed = true;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      headRef: branchName || headRef,
      governanceTouched: [],
      independentApproverCount: 0,
      violations: [
        `GOV_DIFF_UNAVAILABLE: Failed to compute git diff (${baseRef}...${headRef}); failing closed: ${msg}`,
      ],
      changedFiles: [],
      baseRef,
    };
  }
  void gitDiffFailed;

  const baseFiles = {};
  const headFiles = {};
  const filesToCompare = new Set([
    'CODEOWNERS',
    '.github/workflows/ci-cd.yml',
    ...changedFiles.filter((f) => f.startsWith('.github/workflows/')),
  ]);

  for (const rel of filesToCompare) {
    const b = safeGitShow(cwd, baseRef, rel);
    if (b !== null) baseFiles[rel] = b;
    const h = safeGitShow(cwd, headRef, rel);
    if (h !== null) {
      headFiles[rel] = h;
    } else if (headRef === 'HEAD' && fs.existsSync(path.join(cwd, rel))) {
      headFiles[rel] = fs.readFileSync(path.join(cwd, rel), 'utf8');
    }
  }

  return verifyUniversalBranchPolicy({
    headRef: branchName || headRef,
    changedFiles,
    baseFiles,
    headFiles,
    prAuthor,
    approvingReviewers,
    requireIndependentApprovalOnGovernanceTouch,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback = '') => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
  };
  const cwd = getArg('--cwd', ROOT);
  const baseRef = getArg('--base', process.env.GITHUB_BASE_SHA || 'origin/main');
  const headRef = getArg('--head', process.env.GITHUB_HEAD_SHA || 'HEAD');
  const branchName = getArg('--branch', process.env.GITHUB_HEAD_REF || headRef);
  const prAuthor = getArg('--author', process.env.PR_AUTHOR || '');
  const approversRaw = getArg('--approvers', process.env.PR_APPROVERS || '');
  const approvingReviewers = approversRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const enforceApproval =
    args.includes('--require-governance-approval') ||
    process.env.REQUIRE_GOVERNANCE_APPROVAL === 'true';

  const result = runRepoGovernanceCheck({
    cwd,
    baseRef,
    headRef,
    branchName,
    prAuthor,
    approvingReviewers,
    requireIndependentApprovalOnGovernanceTouch: enforceApproval,
  });

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.ok) {
    for (const v of result.violations) {
      process.stderr.write(`::error::${v}\n`);
    }
    process.exit(1);
  }
}
