/**
 * Wave A — Constitutional Governance Gate Contract & Mutation-Negative Controls.
 *
 * Pure Node 22 ESM (zero external dependencies; runs pre-install in ci-cd.yml).
 * Verifies:
 *   1. `.github/workflows/constitutional-governance-gate.yml` exists, pins exact Node
 *      version matching `.nvmrc`, triggers on pull_request + merge_group, executes
 *      base-trusted `verify-governance-integrity.mjs`, and contains zero neutering directives.
 *   2. `CODEOWNERS` explicitly protects all critical governance directories & files.
 *   3. 6 Automated Mutation-Negative Controls prove tampering, gate weakening,
 *      branch-prefix bypasses (fix/*, feat/*), and self-approval fail closed.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REQUIRED_CODEOWNERS_PATTERNS,
  detectGovernanceMutations,
  isGovernanceProtectedPath,
  runRepoGovernanceCheck,
  verifyUniversalBranchPolicy,
  verifyWorkflowIntegrityAgainstBase,
} from './verify-governance-integrity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('Wave A — Constitutional Governance Gate & Tamper-Protection Controls', () => {
  it('enforces constitutional-governance-gate.yml structure, pinned Node, and base-trusted execution', () => {
    const wfPath = path.join(ROOT, '.github', 'workflows', 'constitutional-governance-gate.yml');
    assert.ok(fs.existsSync(wfPath), 'constitutional-governance-gate.yml must exist');
    const wf = fs.readFileSync(wfPath, 'utf8');
    const nvmrc = fs.readFileSync(path.join(ROOT, '.nvmrc'), 'utf8').trim();

    assert.ok(wf.includes(`NODE_VERSION: '${nvmrc}'`), `workflow must pin NODE_VERSION '${nvmrc}'`);
    assert.match(wf, /^\s*pull_request:/m, 'must trigger on pull_request');
    assert.match(wf, /^\s*merge_group:/m, 'must trigger on merge_group');
    assert.ok(
      wf.includes('verify-governance-integrity.mjs'),
      'must run verify-governance-integrity.mjs',
    );
    assert.ok(
      wf.includes('git show "${BASE}:scripts/ci/verify-governance-integrity.mjs"'),
      'must prefer executing the base branch trusted copy of verify-governance-integrity.mjs',
    );
    assert.doesNotMatch(wf, /continue-on-error\s*:\s*true/i, 'must never set continue-on-error: true');
  });

  it('verifies CODEOWNERS explicitly protects every critical governance path', () => {
    const owners = fs.readFileSync(path.join(ROOT, 'CODEOWNERS'), 'utf8');
    for (const pattern of REQUIRED_CODEOWNERS_PATTERNS) {
      assert.ok(
        owners.includes(pattern),
        `CODEOWNERS must protect governance path ${pattern}`,
      );
    }
  });

  it('negative control 1: rejects removing a gating CI spec from ci-cd.yml', () => {
    const baseCi = 'run: node --test scripts/ci/a.spec.mjs scripts/ci/b.spec.mjs\n';
    const headCi = 'run: node --test scripts/ci/a.spec.mjs\n';
    const res = verifyWorkflowIntegrityAgainstBase({
      baseFiles: { '.github/workflows/ci-cd.yml': baseCi },
      headFiles: { '.github/workflows/ci-cd.yml': headCi },
    });
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('CI_SPEC_REMOVED') && v.includes('b.spec.mjs')));
  });

  it('negative control 2: rejects inserting continue-on-error: true or || true into any workflow', () => {
    const baseWf = 'steps:\n  - run: node --test scripts/ci/x.spec.mjs\n';
    const headWf1 = 'steps:\n  - continue-on-error: true\n    run: node --test scripts/ci/x.spec.mjs\n';
    const headWf2 = 'steps:\n  - run: node --test scripts/ci/x.spec.mjs || true\n';

    const r1 = verifyWorkflowIntegrityAgainstBase({
      baseFiles: { '.github/workflows/ci-cd.yml': baseWf },
      headFiles: { '.github/workflows/ci-cd.yml': headWf1 },
    });
    assert.equal(r1.ok, false);
    assert.ok(r1.violations.some((v) => v.includes('CI_GATE_NEUTERED')));

    const r2 = verifyWorkflowIntegrityAgainstBase({
      baseFiles: { '.github/workflows/agent-compliance.yml': baseWf },
      headFiles: { '.github/workflows/agent-compliance.yml': headWf2 },
    });
    assert.equal(r2.ok, false);
    assert.ok(r2.violations.some((v) => v.includes('WORKFLOW_GATE_NEUTERED')));
  });

  it('negative control 3: rejects deleting a CODEOWNERS protection rule', () => {
    const baseOwners = '* @SaCH-PRO\n/.github/workflows/ @SaCH-PRO\n/scripts/ci/ @SaCH-PRO\n';
    const headOwners = '* @SaCH-PRO\n/.github/workflows/ @SaCH-PRO\n';
    const res = verifyWorkflowIntegrityAgainstBase({
      baseFiles: { CODEOWNERS: baseOwners },
      headFiles: { CODEOWNERS: headOwners },
    });
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('CODEOWNERS_RULE_REMOVED')));
  });

  it('negative control 4: blocks unapproved governance edit on fix/* branch (closes branch-prefix bypass)', () => {
    const res = verifyUniversalBranchPolicy({
      headRef: 'fix/sneaky-gate-edit',
      changedFiles: ['scripts/ci/constitution-ratchets.spec.mjs'],
      prAuthor: 'agent-worker',
      approvingReviewers: [],
      requireIndependentApprovalOnGovernanceTouch: true,
    });
    assert.equal(res.ok, false);
    assert.deepEqual(res.governanceTouched, ['scripts/ci/constitution-ratchets.spec.mjs']);
    assert.ok(res.violations.some((v) => v.includes('GOVERNANCE_APPROVAL_REQUIRED')));
  });

  it('negative control 5: unconditionally rejects self-approval regardless of branch prefix', () => {
    const res = verifyUniversalBranchPolicy({
      headRef: 'feat/any-feature',
      changedFiles: ['packages/shared/constitution/POLICY-PACK.json'],
      prAuthor: 'claude-bot',
      approvingReviewers: ['claude-bot'],
      requireIndependentApprovalOnGovernanceTouch: true,
    });
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('SELF_APPROVAL_PROHIBITED')));
  });

  it('positive control 6: passes clean non-weakening governance PR with independent non-author approver', () => {
    assert.equal(isGovernanceProtectedPath('packages/shared/constitution/POLICY-PACK.json'), true);
    assert.equal(isGovernanceProtectedPath('apps/web/src/app/page.tsx'), false);
    assert.deepEqual(
      detectGovernanceMutations(['apps/web/src/app/page.tsx', 'scripts/ci/foo.spec.mjs']),
      ['scripts/ci/foo.spec.mjs'],
    );
    const res = verifyUniversalBranchPolicy({
      headRef: 'feat/constitutional-upgrade',
      changedFiles: ['scripts/ci/foo.spec.mjs'],
      prAuthor: 'antigravity-worker',
      approvingReviewers: ['SaCH-PRO'],
      requireIndependentApprovalOnGovernanceTouch: true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.independentApproverCount, 1);
  });

  it('negative control 7: runRepoGovernanceCheck fails closed with GOV_DIFF_UNAVAILABLE when git diff cannot resolve baseRef', () => {
    const res = runRepoGovernanceCheck({
      cwd: ROOT,
      baseRef: 'nonexistent-ref-0000000000000000',
      headRef: 'HEAD',
      branchName: 'feat/test-fail-closed',
    });
    assert.equal(res.ok, false);
    assert.ok(
      res.violations.some((v) => typeof v === 'string' && v.includes('GOV_DIFF_UNAVAILABLE')),
      `Expected string GOV_DIFF_UNAVAILABLE violation, got: ${JSON.stringify(res.violations)}`,
    );
  });

  it('positive control 8: base-copied verifier executed from os.tmpdir() resolves repo via cwd instead of failing with GOV_DIFF_UNAVAILABLE', () => {
    const tmpVerifier = path.join(os.tmpdir(), `verify-governance-integrity-test-${process.pid}-${Date.now()}.mjs`);
    fs.copyFileSync(path.join(ROOT, 'scripts', 'ci', 'verify-governance-integrity.mjs'), tmpVerifier);
    try {
      const stdout = execFileSync(
        process.execPath,
        [tmpVerifier, '--cwd', ROOT, '--base', 'HEAD', '--head', 'HEAD', '--branch', 'fix/tmp-verifier-test'],
        { cwd: ROOT, encoding: 'utf8' },
      );
      const parsed = JSON.parse(stdout);
      assert.equal(parsed.ok, true);
      assert.deepEqual(parsed.violations, []);
    } finally {
      fs.rmSync(tmpVerifier, { force: true });
    }
  });
});
