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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CI_YML_PATH = path.join(REPO, '.github/workflows/ci-cd.yml');
const UNIT_CONFIG_PATH = path.join(REPO, 'apps/server/vitest.unit.config.ts');

function readCiWorkflow() {
  return parseYaml(fs.readFileSync(CI_YML_PATH, 'utf8'));
}

test('P291-01: ci-cd.yml test-server runs unit specs under vitest.unit.config.ts and non-unit suites under integration/e2e/smoke configs', () => {
  const wf = readCiWorkflow();
  const testServer = wf?.jobs?.['test-server'];
  assert.ok(testServer && Array.isArray(testServer.steps), 'test-server job must exist in ci-cd.yml');

  const runs = testServer.steps.map((s) => (typeof s?.run === 'string' ? s.run : '')).join('\n');
  assert.match(
    runs,
    /vitest\s+run\b[^\n]*(?:--config|-c)\s+vitest\.unit\.config\.ts[^\n]*--shard=\$\{\{\s*matrix\.shard\s*\}\}\/4/,
    'test-server must run sharded unit specs with vitest.unit.config.ts',
  );
  assert.match(
    runs,
    /vitest\s+run\b[^\n]*(?:--config|-c)\s+vitest\.integration\.config\.ts[^\n]*--shard=\$\{\{\s*matrix\.shard\s*\}\}\/4/,
    'test-server must run sharded integration specs with vitest.integration.config.ts',
  );
  assert.match(
    runs,
    /vitest\s+run\b[^\n]*(?:--config|-c)\s+vitest\.e2e\.config\.ts/,
    'test-server must run e2e specs with vitest.e2e.config.ts',
  );
  assert.match(
    runs,
    /vitest\s+run\b[^\n]*(?:--config|-c)\s+vitest\.smoke\.config\.ts/,
    'test-server must run smoke specs with vitest.smoke.config.ts',
  );
  assert.match(
    runs,
    /--outputFile=\.proof\/server-shards\/unit-shard-\$\{\{\s*matrix\.shard\s*\}\}\.json/,
    'test-server must write unit shard JSON reports to .proof/server-shards/unit-shard-<N>.json',
  );
  assert.match(
    runs,
    /--outputFile=\.proof\/server-shards\/shard-\$\{\{\s*matrix\.shard\s*\}\}\.json/,
    'test-server must write integration shard JSON reports to .proof/server-shards/shard-<N>.json',
  );
  assert.match(
    runs,
    /--outputFile=\.proof\/server-shards\/e2e-shard\.json/,
    'test-server must write e2e JSON report to .proof/server-shards/e2e-shard.json',
  );
  assert.match(
    runs,
    /--outputFile=\.proof\/server-shards\/smoke-shard\.json/,
    'test-server must write smoke JSON report to .proof/server-shards/smoke-shard.json',
  );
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
  const runs = testJob.steps.map((s) => (typeof s?.run === 'string' ? s.run : '')).join('\n');
  assert.match(
    runs,
    /verify-vitest-shards\.mjs[^\n]*--unit-shards-prefix\s+unit-shard/,
    'CI test job must pass --unit-shards-prefix unit-shard to verify-vitest-shards.mjs',
  );
  assert.match(
    runs,
    /verify-vitest-shards\.mjs[^\n]*--extra-reports\s+e2e-shard\.json,smoke-shard\.json/,
    'CI test job must pass --extra-reports e2e-shard.json,smoke-shard.json to verify-vitest-shards.mjs',
  );
});

test('P291-04 (self-pin): this spec runs in ci-cd.yml lint-and-typecheck before pnpm install', () => {
  const wf = readCiWorkflow();
  const lintJob = wf?.jobs?.['lint-and-typecheck'];
  assert.ok(lintJob && Array.isArray(lintJob.steps), 'lint-and-typecheck job must exist');
  const installIdx = lintJob.steps.findIndex((s) => typeof s?.run === 'string' && /pnpm\s+install/.test(s.run));
  assert.ok(installIdx > 0, 'pnpm install step must exist in lint-and-typecheck');
  const selfIdx = lintJob.steps.findIndex(
    (s) => typeof s?.run === 'string' && s.run.includes('scripts/ci/unit-guard-in-ci.spec.mjs'),
  );
  assert.ok(selfIdx >= 0 && selfIdx < installIdx, 'scripts/ci/unit-guard-in-ci.spec.mjs must run before pnpm install');
});
