/**
 * P291 (FG-UNIT-GUARD-NOT-IN-CI, HIGH, D-331):
 * Pins that all server unit specs execute in gating CI (`test-server`) under
 * `apps/server/vitest.unit.config.ts` (`test/unit.setup.js` no-network guard +
 * `VITEST_KEYFLOW_UNIT=1`), alongside the 3 existing disjoint non-unit configs
 * (`vitest.integration.config.ts`, `vitest.e2e.config.ts`, `vitest.smoke.config.ts`),
 * that `verify-vitest-shards.mjs` enforces disjoint exhaustive unit + non-unit
 * coverage, that `unit-network-guard.spec.ts` is no longer allowlisted as skipped,
 * and that this spec itself runs in CI before `pnpm install`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';
import { NON_PASSED_ASSERTION_ALLOWLIST } from './verify-vitest-shards.mjs';
import { isVerifiedCiScopeStepIf } from './decide-ci-scope.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CI_YML_PATH = path.join(REPO, '.github/workflows/ci-cd.yml');
const SERVER_PKG_PATH = path.join(REPO, 'apps/server/package.json');
const UNIT_CONFIG_PATH = path.join(REPO, 'apps/server/vitest.unit.config.ts');

function readCiWorkflow() {
  return parseYaml(fs.readFileSync(CI_YML_PATH, 'utf8'), { strict: true });
}

function activeRunLines(step) {
  if (typeof step?.run !== 'string') return [];
  return step.run
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
}

test('P291-01: ci-cd.yml test-server runs unit+integration unconditionally (or via verified D-279 ci-scope) and e2e+smoke on shards 1/2 via pinned package.json scripts and uploads all shard JSONs', () => {
  const wf = readCiWorkflow();
  const testServer = wf?.jobs?.['test-server'];
  assert.ok(testServer && Array.isArray(testServer.steps), 'test-server job must exist in ci-cd.yml');

  const serverPkg = JSON.parse(fs.readFileSync(SERVER_PKG_PATH, 'utf8'));
  assert.equal(serverPkg.scripts?.['test:unit'], 'vitest run -c vitest.unit.config.ts');
  assert.equal(serverPkg.scripts?.['test:integration'], 'vitest run -c vitest.integration.config.ts');
  assert.equal(serverPkg.scripts?.['test:e2e'], 'vitest run -c vitest.e2e.config.ts');
  assert.equal(serverPkg.scripts?.['test:smoke'], 'vitest run -c vitest.smoke.config.ts');

  const unconditionalSteps = testServer.steps.filter(
    (s) =>
      s &&
      (!s.if || isVerifiedCiScopeStepIf(wf, testServer, s, 'run_server_tests')) &&
      s['continue-on-error'] !== true &&
      typeof s.run === 'string',
  );
  const unconditionalLines = unconditionalSteps.flatMap(activeRunLines);

  assert.ok(
    unconditionalLines.some(
      (line) =>
        /^pnpm\s+run\s+test:unit\b/.test(line) &&
        /--shard=\$\{\{\s*matrix\.shard\s*\}\}\/4\b/.test(line) &&
        /--outputFile=\.proof\/server-shards\/unit-shard-\$\{\{\s*matrix\.shard\s*\}\}\.json\b/.test(line),
    ),
    'test-server must run pnpm run test:unit with --shard=${{ matrix.shard }}/4 and unit-shard-<N>.json',
  );
  assert.ok(
    unconditionalLines.some(
      (line) =>
        /^pnpm\s+run\s+test:integration\b/.test(line) &&
        /--shard=\$\{\{\s*matrix\.shard\s*\}\}\/4\b/.test(line) &&
        /--outputFile=\.proof\/server-shards\/shard-\$\{\{\s*matrix\.shard\s*\}\}\.json\b/.test(line),
    ),
    'test-server must run pnpm run test:integration with --shard=${{ matrix.shard }}/4 and shard-<N>.json',
  );

  const shard1Steps = testServer.steps.filter(
    (s) =>
      s &&
      s['continue-on-error'] !== true &&
      (String(s.if ?? '').trim() === 'matrix.shard == 1' ||
        isVerifiedCiScopeStepIf(wf, testServer, s, 'run_server_tests', 'matrix\\.shard\\s*==\\s*1')),
  );
  assert.ok(
    shard1Steps
      .flatMap(activeRunLines)
      .some(
        (line) =>
          /\bpnpm\s+run\s+test:e2e\b/.test(line) &&
          /--outputFile=\.proof\/server-shards\/e2e-shard\.json\b/.test(line),
      ),
    'test-server shard 1 must run pnpm run test:e2e writing .proof/server-shards/e2e-shard.json',
  );

  const shard2Steps = testServer.steps.filter(
    (s) =>
      s &&
      s['continue-on-error'] !== true &&
      (String(s.if ?? '').trim() === 'matrix.shard == 2' ||
        isVerifiedCiScopeStepIf(wf, testServer, s, 'run_server_tests', 'matrix\\.shard\\s*==\\s*2')),
  );
  assert.ok(
    shard2Steps
      .flatMap(activeRunLines)
      .some(
        (line) =>
          /\bpnpm\s+run\s+test:smoke\b/.test(line) &&
          /--outputFile=\.proof\/server-shards\/smoke-shard\.json\b/.test(line),
      ),
    'test-server shard 2 must run pnpm run test:smoke writing .proof/server-shards/smoke-shard.json',
  );

  const uploadStep = testServer.steps.find(
    (s) => typeof s?.uses === 'string' && s.uses.startsWith('actions/upload-artifact'),
  );
  assert.ok(uploadStep, 'test-server must upload shard JSON reports');
  assert.equal(uploadStep.with?.path, 'apps/server/.proof/server-shards/*.json');
});

test('P291-02: vitest.unit.config.ts installs test/unit.setup.js and VITEST_KEYFLOW_UNIT=1', () => {
  const unitCfg = fs.readFileSync(UNIT_CONFIG_PATH, 'utf8');
  assert.match(unitCfg, /setupFiles:\s*\[\s*'\.\/test\/unit\.setup\.js'\s*\]/);
  assert.match(unitCfg, /VITEST_KEYFLOW_UNIT:\s*'1'/);
  for (const cfg of ['vitest.integration.config.ts', 'vitest.e2e.config.ts', 'vitest.smoke.config.ts']) {
    assert.ok(fs.existsSync(path.join(REPO, 'apps/server', cfg)), `apps/server/${cfg} must exist`);
  }
});

test('P291-03: verify-vitest-shards.mjs enforces unit-shard + extra reports in CI test job and removes unit-network-guard.spec.ts from NON_PASSED_ASSERTION_ALLOWLIST', () => {
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      NON_PASSED_ASSERTION_ALLOWLIST,
      'apps/server/src/core/config/unit-network-guard.spec.ts',
    ),
    false,
    'unit-network-guard.spec.ts must no longer be allowlisted as skipped once unit specs run under vitest.unit.config.ts in CI',
  );

  const wf = readCiWorkflow();
  const testJob = wf?.jobs?.test;
  assert.ok(testJob && Array.isArray(testJob.steps), 'test job must exist in ci-cd.yml');
  const activeLines = testJob.steps
    .filter(
      (s) =>
        s &&
        (!s.if || isVerifiedCiScopeStepIf(wf, testJob, s, 'run_server_tests')) &&
        s['continue-on-error'] !== true,
    )
    .flatMap(activeRunLines);
  assert.ok(
    activeLines.some(
      (line) =>
        /verify-vitest-shards\.mjs\b/.test(line) &&
        /--unit-shards-prefix\s+unit-shard\b/.test(line) &&
        /--extra-reports\s+e2e-shard\.json,smoke-shard\.json\b/.test(line),
    ),
    'CI test job must unconditionally run verify-vitest-shards.mjs with --unit-shards-prefix unit-shard and --extra-reports e2e-shard.json,smoke-shard.json',
  );
});

test('P291-04 (self-pin): this spec runs in ci-cd.yml lint-and-typecheck before pnpm install', () => {
  const wf = readCiWorkflow();
  const lintJob = wf?.jobs?.['lint-and-typecheck'];
  assert.ok(lintJob && Array.isArray(lintJob.steps), 'lint-and-typecheck job must exist');
  const installIdx = lintJob.steps.findIndex((s) => typeof s?.run === 'string' && /pnpm\s+install/.test(s.run));
  assert.ok(installIdx > 0, 'pnpm install step must exist in lint-and-typecheck');
  const selfIdx = lintJob.steps.findIndex(
    (s) =>
      s &&
      !s.if &&
      s['continue-on-error'] !== true &&
      activeRunLines(s).some((line) => line.includes('scripts/ci/unit-guard-in-ci.spec.mjs')),
  );
  assert.ok(selfIdx >= 0 && selfIdx < installIdx, 'scripts/ci/unit-guard-in-ci.spec.mjs must run before pnpm install');
});
