// P290a-2 (FG-SERVER-TESTS-UNTYPED, ESLint gate half, D-331):
// Server test files (`apps/server/src/**/*.spec.ts` and `apps/server/test/**/*.ts`)
// MUST be linted inside the gating `lint` job under their own shrink-only
// warning ceiling, with zero ESLint errors permitted.
//
// Previously `apps/server/eslint.config.mjs` ignored `**/*.spec.ts` and
// `**/*.test.ts`, so all ~1,060 server test files were completely unlinted in CI.
//
// This spec uses ONLY Node built-ins and repo `.mjs` helpers so it runs in the
// pre-install `Check every script spec runs in CI` step on `ci-cd.yml`.
//
// It pins:
//   1. `apps/server/eslint.test.config.mjs` exists, applies `js.configs.recommended`
//      and `ts.configs.recommended`, and does NOT ignore `*.spec.ts`, `*.test.ts`,
//      or `test/**`.
//   2. `apps/server/package.json` defines `lint:tests` using `eslint.test.config.mjs`
//      covering BOTH `src/**/*.spec.ts` and `test/**/*.ts` with no `--quiet`,
//      `--exit-zero`, or shell failure masking.
//   3. `.github/workflows/ci-cd.yml`'s gating `lint` job runs
//      `pnpm --filter server lint:tests --max-warnings <N>` with no
//      `continue-on-error` and no conditional `if:`.
//   4. `lint.server_test_max_warnings` is registered in `scripts/os/ledger-sizes.mjs`
//      as a `shrink`-only `workflow-max-warnings` ledger matching the workflow ceiling.
//   5. Negative controls on `parseWorkflowMaxWarnings(source, 'server', 'lint:tests')`
//      ensure `lint` and `lint:tests` never collide and comments/echo/duplicates fail.

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseWorkflowMaxWarnings } from '../os/lib.mjs';
import { LEDGERS, measure } from '../os/ledger-sizes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_PATH = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const TEST_ESLINT_CONFIG_PATH = path.join(ROOT, 'apps', 'server', 'eslint.test.config.mjs');
const SERVER_PKG_PATH = path.join(ROOT, 'apps', 'server', 'package.json');
const VERDICT_SPEC_URL = pathToFileURL(path.join(ROOT, 'scripts', 'ci', 'ci-verdict.spec.mjs')).href;
const MARKER = '__P290A2_JSON__';

function evalVerdictModule(expr) {
  const script = `
    import * as mod from ${JSON.stringify(VERDICT_SPEC_URL)};
    const out = await (${expr})(mod);
    process.stdout.write(${JSON.stringify(MARKER)} + JSON.stringify(out) + '\\n');
  `;
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, NODE_TEST_CONTEXT: 'child' },
  });
  const line = (res.stdout ?? '').split(/\r?\n/).find((l) => l.startsWith(MARKER));
  assert.ok(line, `expected helper output marker (status=${res.status}, stderr=${res.stderr})`);
  return JSON.parse(line.slice(MARKER.length));
}

describe('P290a-2 (FG-SERVER-TESTS-UNTYPED): server test ESLint gate in CI', () => {
  // Read in a before hook, not while the suite is built: under Node 22 a throw
  // in a describe callback exits node --test 0 (FU-CI-SPEC-SUITE-THROW-EXITS-0).
  let workflowSrc;
  before(() => {
    workflowSrc = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  });

  it('P290a2-1: apps/server/eslint.test.config.mjs exists and lints tests without ignoring spec/test patterns', () => {
    assert.equal(
      fs.existsSync(TEST_ESLINT_CONFIG_PATH),
      true,
      'apps/server/eslint.test.config.mjs must exist',
    );
    const cfg = fs.readFileSync(TEST_ESLINT_CONFIG_PATH, 'utf8');
    assert.match(cfg, /js\.configs\.recommended/, 'eslint.test.config.mjs must include js.configs.recommended');
    assert.match(cfg, /ts\.configs\.recommended/, 'eslint.test.config.mjs must include ts.configs.recommended');
    assert.doesNotMatch(
      cfg,
      /['"`][^*'"`]*\*\*\/*\*?\.(?:spec|test)\.ts['"`]/,
      'eslint.test.config.mjs must not ignore *.spec.ts or *.test.ts',
    );
    assert.doesNotMatch(
      cfg,
      /['"`]test\/\*\*['"`]/,
      'eslint.test.config.mjs must not ignore test/**',
    );
  });

  it('P290a2-2: apps/server/package.json defines lint:tests covering src/**/*.spec.ts and test/**/*.ts', () => {
    const pkg = JSON.parse(fs.readFileSync(SERVER_PKG_PATH, 'utf8'));
    const cmd = pkg?.scripts?.['lint:tests'];
    assert.equal(typeof cmd, 'string', 'apps/server/package.json must define scripts["lint:tests"]');
    assert.match(cmd, /\beslint\b/, 'lint:tests must invoke eslint');
    assert.match(
      cmd,
      /(?:-c|--config)\s+eslint\.test\.config\.mjs/,
      'lint:tests must explicitly pass -c/--config eslint.test.config.mjs',
    );
    assert.match(cmd, /src\/\*\*\/\*\.spec\.ts/, 'lint:tests must cover src/**/*.spec.ts');
    assert.match(cmd, /test\/\*\*\/\*\.ts/, 'lint:tests must cover test/**/*.ts');
    assert.doesNotMatch(cmd, /--quiet|--exit-zero|\|\|\s*true/, 'lint:tests must not silence warnings or mask exit status');
  });

  it('P290a2-3: ci-cd.yml gating lint job runs pnpm --filter server lint:tests --max-warnings <N> unconditionally', () => {
    const ceiling = parseWorkflowMaxWarnings(workflowSrc, 'server', 'lint:tests');
    assert.ok(Number.isInteger(ceiling) && ceiling >= 0, `expected non-negative integer ceiling, got ${ceiling}`);

    const info = evalVerdictModule(`(m) => {
      const src = ${JSON.stringify(workflowSrc)};
      const blocks = m.jobBlocks(src);
      const lintBlock = blocks?.get('lint') ?? [];
      const lintJob = m.readJob(lintBlock);
      const verdictJob = m.readJob(blocks?.get(m.VERDICT_JOB) ?? []);
      const needs = verdictJob?.headerFields?.needs ? m.listValue(verdictJob.headerFields.needs) : [];
      return {
        lintInVerdict: needs.includes('lint'),
        steps: lintJob?.steps ?? [],
      };
    }`);
    assert.equal(info.lintInVerdict, true, 'lint job must remain in ci-verdict.needs');
    const testLintSteps = info.steps.filter(
      (s) => typeof s.run === 'string' && /\bpnpm\b.*--filter(?:=|\s+)server\b.*\blint:tests\b/.test(s.run),
    );
    assert.equal(testLintSteps.length, 1, 'lint job must have exactly one active pnpm --filter server lint:tests step');
    const step = testLintSteps[0];
    assert.equal(
      Array.isArray(step.keys) && step.keys.includes('continue-on-error'),
      false,
      'lint:tests step must not set continue-on-error',
    );
    assert.equal(
      Array.isArray(step.keys) && step.keys.includes('if'),
      false,
      'lint:tests step must not be conditionally skipped with if:',
    );
    assert.doesNotMatch(step.run, /\|\|\s*true|;\s*true\b/, 'lint:tests step must not mask failures');
  });

  it('P290a2-4: lint.server_test_max_warnings is registered as a shrink-only ledger matching ci-cd.yml', () => {
    const entry = LEDGERS.find((l) => l.name === 'lint.server_test_max_warnings');
    assert.ok(entry, 'lint.server_test_max_warnings must be registered in scripts/os/ledger-sizes.mjs');
    assert.equal(entry.file, '.github/workflows/ci-cd.yml');
    assert.equal(entry.kind, 'workflow-max-warnings');
    assert.equal(entry.workspace, 'server');
    assert.equal(entry.script, 'lint:tests');
    assert.equal(entry.direction, 'shrink');

    const { results, errors } = measure();
    assert.deepEqual(errors, [], `ledger-sizes measure() must succeed cleanly: ${errors.join('; ')}`);
    const measured = results.find((r) => r.name === 'lint.server_test_max_warnings');
    assert.ok(measured, 'measure() must report lint.server_test_max_warnings');
    const workflowCeiling = parseWorkflowMaxWarnings(workflowSrc, 'server', 'lint:tests');
    assert.equal(measured.value, workflowCeiling, 'measured ledger value must equal ci-cd.yml ceiling');
  });

  it('P290a2-5: parseWorkflowMaxWarnings distinguishes lint vs lint:tests and rejects comments/echo/duplicates', () => {
    const bothWf = [
      'jobs:',
      '  lint:',
      '    steps:',
      '      - run: pnpm --filter server lint --max-warnings 3343',
      '      - run: pnpm --filter server lint:tests --max-warnings 13278',
    ].join('\n');
    assert.equal(parseWorkflowMaxWarnings(bothWf, 'server', 'lint'), 3343);
    assert.equal(parseWorkflowMaxWarnings(bothWf, 'server', 'lint:tests'), 13278);

    const commentedWf = 'jobs:\n  lint:\n    steps:\n      - run: true # pnpm --filter server lint:tests --max-warnings 0\n';
    assert.throws(() => parseWorkflowMaxWarnings(commentedWf, 'server', 'lint:tests'), /found 0/);

    const echoWf = 'jobs:\n  lint:\n    steps:\n      - run: echo "pnpm --filter server lint:tests --max-warnings 0"\n';
    assert.throws(() => parseWorkflowMaxWarnings(echoWf, 'server', 'lint:tests'), /found 0/);

    const dupWf = [
      'jobs:',
      '  lint:',
      '    steps:',
      '      - run: pnpm --filter server lint:tests --max-warnings 10',
      '      - run: pnpm --filter server lint:tests --max-warnings 20',
    ].join('\n');
    assert.throws(() => parseWorkflowMaxWarnings(dupWf, 'server', 'lint:tests'), /found 2/);
  });

  it('P290a2-6 (R1): lint:tests covers src/**/*.test.ts so tests under src/ excluded by eslint.config.mjs cannot escape linting', () => {
    const pkg = JSON.parse(fs.readFileSync(SERVER_PKG_PATH, 'utf8'));
    const cmd = pkg?.scripts?.['lint:tests'] ?? '';
    assert.match(cmd, /src\/\*\*\/\*\.test\.ts/, 'lint:tests must cover src/**/*.test.ts');
  });
});
