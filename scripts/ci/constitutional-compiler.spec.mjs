/**
 * Wave C — Constitutional Compiler Drift Lock, Platform Projection Integrity,
 * Fail-Closed Pre-Tool Guard & Local Git Hooks CI Gate.
 *
 * Pure Node 22 ESM (runs pre-install in ci-cd.yml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkCompiledArtifacts,
  compileConstitutionArtifacts,
} from '../constitution/compile-constitution.mjs';
import { evaluatePreToolGuard } from '../agent-harness/pre-tool-guard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('Wave C — Constitutional Compiler, 6-Platform Projections, Pre-Tool Guard & Git Hooks', () => {
  it('verifies all 6 platform projections are byte-identical to canonical registry (zero drift)', () => {
    const check = checkCompiledArtifacts(ROOT);
    assert.equal(check.ok, true, `Constitutional compiler drift detected: ${check.drifts.join('; ')}`);

    const { files } = compileConstitutionArtifacts(ROOT);
    const projections = JSON.parse(files['platform-projections.json']);
    const manifest = JSON.parse(files['manifest.sha256.json']);

    assert.equal(projections.totalClauses, 563);
    assert.equal(projections.platforms.length, 6);
    const ids = new Set(projections.platforms.map((p) => p.id));
    for (const reqPlatform of ['chatgpt', 'codex', 'claude-web', 'claude-code', 'antigravity', 'key-native']) {
      assert.ok(ids.has(reqPlatform), `Missing compiled projection for platform: ${reqPlatform}`);
    }
    assert.ok(
      projections.enforceabilityPartition.humanJudgmentRequiredCount > 0,
      'Must explicitly segregate non-deterministic human-judgment clauses instead of silently compiling them',
    );
    assert.match(manifest.manifestSha256, /^[a-f0-9]{64}$/);
  });

  it('verifies universal fail-closed pre-tool guard blocks all 5 constitutional hard-ban vectors', () => {
    const forbiddenPushCmd = ['npx', 'prisma', 'db', 'push', '--force-reset'].join(' ');
    const r1 = evaluatePreToolGuard({ mode: 'bash', command: forbiddenPushCmd });
    assert.equal(r1.decision, 'deny');
    assert.equal(r1.ruleId, 'BAN-001');

    const r2 = evaluatePreToolGuard({ mode: 'bash', command: 'gh workflow run deploy-production.yml' });
    assert.equal(r2.decision, 'deny');
    assert.equal(r2.ruleId, 'LC-D239-PROD-DEPLOY');

    const r3 = evaluatePreToolGuard({ mode: 'bash', command: 'KEYFLOW_DEV_AUTH_BYPASS=true pnpm dev' });
    assert.equal(r3.decision, 'deny');
    assert.equal(r3.ruleId, 'LC-TIER2-AUTH-BYPASS');

    const r4 = evaluatePreToolGuard({ mode: 'bash', command: 'pnpm add left-pad', env: {} });
    assert.equal(r4.decision, 'deny');
    assert.equal(r4.ruleId, 'LC-D403-UNAPPROVED-DEP');

    const r5 = evaluatePreToolGuard({
      mode: 'edit',
      filePath: '.github/workflows/ci-cd.yml',
      env: { KF_STRICT_GOVERNANCE_GUARD: '1' },
    });
    assert.equal(r5.decision, 'deny');
    assert.equal(r5.ruleId, 'LC-NO-GOVERNANCE-TAMPER');

    // Positive controls: legitimate commands & ordinary source edits are permitted
    assert.equal(evaluatePreToolGuard({ mode: 'bash', command: 'git status -sb' }).decision, 'allow');
    assert.equal(
      evaluatePreToolGuard({
        mode: 'edit',
        filePath: 'apps/web/src/app/page.tsx',
        env: { KF_STRICT_GOVERNANCE_GUARD: '1' },
      }).decision,
      'allow',
    );
  });

  it('verifies .claude/settings.json wires constitutional pre-tool-guard and .githooks exist', () => {
    const claudeSettings = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude', 'settings.json'), 'utf8'));
    const preToolHooks = JSON.stringify(claudeSettings.hooks?.PreToolUse ?? []);
    assert.ok(
      preToolHooks.includes('scripts/agent-harness/pre-tool-guard.mjs'),
      '.claude/settings.json must wire scripts/agent-harness/pre-tool-guard.mjs in PreToolUse',
    );

    const preCommit = path.join(ROOT, '.githooks', 'pre-commit');
    const prePush = path.join(ROOT, '.githooks', 'pre-push');
    assert.ok(fs.existsSync(preCommit), '.githooks/pre-commit must exist');
    assert.ok(fs.existsSync(prePush), '.githooks/pre-push must exist');
    assert.ok(fs.readFileSync(prePush, 'utf8').includes('compile-constitution.mjs --check'));
  });
});
