/**
 * CC-02: Zero-Loop Post-Merge Convergence Workflow & Bot Write-Set Containment Proofs.
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 *
 * Proves:
 *  - NC-CONV-07: Idempotent tree-hash short-circuit terminates with 0 commits & 0 PR mutations
 *  - NC-CONV-08: Fail-closed BOT_WRITE_SET_VIOLATION whenever a sync run touches source, DB,
 *    governance scripts, workflows, or authoritative CONSTITUTION-EVIDENCE-REGISTRY.json
 *  - Workflow contract verification (serialized concurrency, pinned Node, never pushes main)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PERMITTED_DERIVED_EXACT_PATHS,
  ROLLING_SYNC_BRANCH,
  planConvergenceSyncRun,
  validateSyncBotWriteSet,
} from '../../ci/convergence-write-set-guard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('CC-02 — Zero-Loop Post-Merge Convergence Workflow & Bot Write-Set Guard', () => {
  it('NC-CONV-07: short-circuits with 0 commits when derived outputs match main HEAD (zero infinite loops)', () => {
    const identicalHash = 'e'.repeat(64);
    const planSameTree = planConvergenceSyncRun({
      headTreeSha: identicalHash,
      recomputedTreeSha: identicalHash,
      changedFiles: ['architecture/CONVERGENCE-EPOCH.json'],
    });
    assert.equal(planSameTree.ok, true);
    assert.equal(planSameTree.shortCircuited, true);
    assert.equal(planSameTree.shouldCreateOrUpdatePr, false);
    assert.deepEqual(planSameTree.changedFiles, []);

    const planNoFiles = planConvergenceSyncRun({
      headTreeSha: '1'.repeat(64),
      recomputedTreeSha: '2'.repeat(64),
      changedFiles: [],
    });
    assert.equal(planNoFiles.ok, true);
    assert.equal(planNoFiles.shortCircuited, true);
    assert.equal(planNoFiles.shouldCreateOrUpdatePr, false);
  });

  it('NC-CONV-08: fails closed with BOT_WRITE_SET_VIOLATION on any forbidden path', () => {
    const forbiddenVectors = [
      'apps/server/src/app.module.ts',
      'apps/web/src/app/page.tsx',
      'packages/db/prisma/schema.prisma',
      'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
      'packages/shared/constitution/POLICY-PACK.json',
      'scripts/ci/guard-the-bar.mjs',
      'scripts/os/ledger-sizes.mjs',
      '.github/workflows/ci-cd.yml',
      '.github/workflows/deploy-production.yml',
    ];

    for (const forbidden of forbiddenVectors) {
      const check = validateSyncBotWriteSet(['architecture/CONVERGENCE-EPOCH.json', forbidden]);
      assert.equal(check.ok, false, `Must reject forbidden sync path: ${forbidden}`);
      assert.equal(check.code, 'BOT_WRITE_SET_VIOLATION');
      assert.deepEqual(check.violations, [forbidden]);

      const plan = planConvergenceSyncRun({
        headTreeSha: '1'.repeat(64),
        recomputedTreeSha: '2'.repeat(64),
        changedFiles: ['architecture/CONVERGENCE-EPOCH.json', forbidden],
      });
      assert.equal(plan.ok, false);
      assert.equal(plan.shouldCreateOrUpdatePr, false);
    }
  });

  it('permits strictly derived ledgers & compiled 6-platform projections on rolling branch', () => {
    const validDerived = [
      ...PERMITTED_DERIVED_EXACT_PATHS,
      'packages/shared/constitution/generated/chatgpt-instructions.md',
      'packages/shared/constitution/generated/manifest.sha256.json',
    ];
    const check = validateSyncBotWriteSet(validDerived);
    assert.equal(check.ok, true);
    assert.equal(check.code, 'WRITE_SET_OK');
    assert.deepEqual(check.violations, []);

    const plan = planConvergenceSyncRun({
      headTreeSha: '1'.repeat(64),
      recomputedTreeSha: '2'.repeat(64),
      changedFiles: validDerived,
      dryRun: false,
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.shortCircuited, false);
    assert.equal(plan.shouldCreateOrUpdatePr, true);
    assert.equal(plan.targetBranch, ROLLING_SYNC_BRANCH);
    assert.deepEqual(plan.labels, ['auto-converge']);
  });

  it('verifies .github/workflows/constitutional-convergence-sync.yml safety invariants', () => {
    const wfPath = path.join(ROOT, '.github', 'workflows', 'constitutional-convergence-sync.yml');
    assert.ok(fs.existsSync(wfPath), 'Missing constitutional-convergence-sync.yml');
    const yaml = fs.readFileSync(wfPath, 'utf8');

    assert.ok(yaml.includes('cancel-in-progress: false'), 'Must serialize convergence runs');
    assert.ok(yaml.includes('scripts/ci/convergence-write-set-guard.mjs'), 'Must run write-set guard');
    assert.ok(yaml.includes('git diff --quiet'), 'Must short-circuit when tree is unchanged');
    assert.ok(yaml.includes('chore/convergence-epoch-sync'), 'Must use single rolling sync branch');
    assert.equal(yaml.includes('deploy-production.yml'), false, 'Must never reference deploy-production.yml');
    assert.equal(/git push[^\n]*\bmain\b/.test(yaml), false, 'Must never push directly to main');
  });
});
