// P290b-4c (FG-SERVER-TESTS-UNTYPED, TypeScript gate half, D-331):
// Server test files (`apps/server/src/**/*.spec.ts`, `apps/server/src/**/*.test.ts`,
// and `apps/server/test/**/*.ts`) MUST be type-checked inside the gating
// `lint-and-typecheck` job on `ci-cd.yml`.
//
// Previously `apps/server/tsconfig.json` excluded `**/*.spec.ts` and
// `**/*.test.ts` so production builds stayed clean, leaving ~1,070 server test
// files completely untyped in CI. `apps/server/tsconfig.test.json` extends
// `./tsconfig.json` without weakening strictness, removes the test-file
// exclusions, and `scripts/typecheck-server-tests.mjs` deterministically checks
// 100% of discovered server test files across low-memory shards extending that
// exact config with zero compilerOption or exclude overrides.
//
// This spec uses ONLY Node built-ins and repo `.mjs` helpers so it runs in the
// pre-install `Check every script spec runs in CI` step on `ci-cd.yml`.
//
// It pins:
//   1. `apps/server/tsconfig.test.json` exists, extends `./tsconfig.json`, sets
//      only `{ noEmit: true, rootDir: "../..", incremental: false, types: ["node", "vitest/globals"] }`,
//      covers both `src/**/*` and `test/**/*`, excludes ONLY `node_modules`/`dist`,
//      and does NOT weaken strictness (`strict`, `noImplicitAny`, `noCheck`, etc.).
//   2. `apps/server/tsconfig.json` retains `"rootDir": "./src"` so production
//      `dist/main.js` emission is never broken.
//   3. `scripts/typecheck-server-tests.mjs` exists, discovers >1,000 test files
//      covering both `src/**/*.{spec,test}.ts` and `test/**/*.ts` plus ambient
//      `.d.ts`/`declare module` augmentations, partitions 100% with zero drops,
//      and extends `tsconfig.test.json` without relaxing compiler options.
//   4. `apps/server/package.json` defines `scripts["typecheck:tests"]` invoking
//      `node ../../scripts/typecheck-server-tests.mjs` with no `--from-shard`,
//      `--to-shard`, `--noCheck`, or shell failure masking.
//   5. `.github/workflows/ci-cd.yml`'s gating `lint-and-typecheck` job (in
//      `ci-verdict.needs`) runs `pnpm --filter server typecheck:tests`
//      unconditionally (no `--from-shard`/`--to-shard`, no `continue-on-error`,
//      no `if:`, no `|| true`/`; true`/`echo`/comment masking).
//   6. Negative controls prove mutated configs, scripts, and workflows fail.

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_PATH = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const SERVER_TSCONFIG_PATH = path.join(ROOT, 'apps', 'server', 'tsconfig.json');
const TEST_TSCONFIG_PATH = path.join(ROOT, 'apps', 'server', 'tsconfig.test.json');
const SERVER_PKG_PATH = path.join(ROOT, 'apps', 'server', 'package.json');
const RUNNER_PATH = path.join(ROOT, 'scripts', 'typecheck-server-tests.mjs');
const VERDICT_SPEC_URL = pathToFileURL(path.join(ROOT, 'scripts', 'ci', 'ci-verdict.spec.mjs')).href;
const MARKER = '__P290B4C_JSON__';

const ALLOWED_EXCLUDE = new Set(['node_modules', 'dist']);
const ALLOWED_COMPILER_KEYS = new Set(['noEmit', 'rootDir', 'incremental', 'types']);
const REQUIRED_TYPES = ['node', 'vitest/globals'];

function stripJsonComments(src) {
  let out = '';
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      if (i < src.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

export function validateTestTsconfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return ['tsconfig.test.json must be a JSON object'];
  }
  if (cfg.extends !== './tsconfig.json') {
    errors.push(`extends must be "./tsconfig.json", got ${JSON.stringify(cfg.extends)}`);
  }
  const co = cfg.compilerOptions;
  if (!co || typeof co !== 'object' || Array.isArray(co)) {
    errors.push('compilerOptions must be an object');
  } else {
    if (co.noEmit !== true) {
      errors.push('compilerOptions.noEmit must be true');
    }
    if (co.rootDir !== '../..') {
      errors.push(`compilerOptions.rootDir must be "../..", got ${JSON.stringify(co.rootDir)}`);
    }
    if (co.incremental !== false) {
      errors.push('compilerOptions.incremental must be false');
    }
    if (
      !Array.isArray(co.types)
      || co.types.length !== REQUIRED_TYPES.length
      || !REQUIRED_TYPES.every((t) => co.types.includes(t))
    ) {
      errors.push(`compilerOptions.types must be ${JSON.stringify(REQUIRED_TYPES)}, got ${JSON.stringify(co.types)}`);
    }
    for (const key of Object.keys(co)) {
      if (!ALLOWED_COMPILER_KEYS.has(key)) {
        errors.push(`compilerOptions.${key} is not allowed in tsconfig.test.json (must inherit strictness from tsconfig.json)`);
      }
    }
  }
  if (!Array.isArray(cfg.include)) {
    errors.push('include must be an array');
  } else {
    if (!cfg.include.includes('src/**/*')) errors.push('include must contain "src/**/*"');
    if (!cfg.include.includes('test/**/*')) errors.push('include must contain "test/**/*"');
  }
  if (!Array.isArray(cfg.exclude)) {
    errors.push('exclude must be an explicit array overriding tsconfig.json test exclusions');
  } else {
    for (const entry of cfg.exclude) {
      if (!ALLOWED_EXCLUDE.has(entry)) {
        errors.push(`exclude entry ${JSON.stringify(entry)} is not allowed (only node_modules and dist may be excluded)`);
      }
    }
  }
  if (Array.isArray(cfg.files)) {
    errors.push('files must not be set (use include covering src/**/* and test/**/*)');
  }
  return errors;
}

export function validateTypecheckTestsScript(cmd) {
  const errors = [];
  if (typeof cmd !== 'string' || !cmd.trim()) {
    return ['apps/server/package.json must define scripts["typecheck:tests"]'];
  }
  const trimmed = cmd.trim();
  if (trimmed !== 'node ../../scripts/typecheck-server-tests.mjs') {
    errors.push(`typecheck:tests must run strictly "node ../../scripts/typecheck-server-tests.mjs", got ${JSON.stringify(cmd)}`);
  }
  return errors;
}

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

export function validateWorkflowTypecheckTests(workflowSrc) {
  const errors = [];
  const info = evalVerdictModule(`(m) => {
    const src = ${JSON.stringify(workflowSrc)};
    const blocks = m.jobBlocks(src);
    const jobBlock = blocks?.get('typecheck-server-tests') ?? [];
    const job = m.readJob(jobBlock);
    const verdictJob = m.readJob(blocks?.get(m.VERDICT_JOB) ?? []);
    const needs = verdictJob?.headerFields?.needs ? m.listValue(verdictJob.headerFields.needs) : [];
    return {
      inVerdict: needs.includes('typecheck-server-tests'),
      steps: job?.steps ?? [],
    };
  }`);

  if (!info.inVerdict) {
    errors.push('typecheck-server-tests job must remain in ci-verdict.needs');
  }

  const matchingSteps = [];
  for (const step of info.steps) {
    if (typeof step.run !== 'string') continue;
    const activeLines = step.run
      .replace(/\\\r?\n/g, ' ')
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, '').trim())
      .filter(Boolean);
    const matches = activeLines.filter((l) => {
      if (/^(?:echo|printf|:)\b/.test(l)) return false;
      return /\bpnpm\b.*--filter(?:=|\s+)server\b.*\btypecheck:tests\b/.test(l);
    });
    if (matches.length > 0) {
      matchingSteps.push({ step, matches });
    }
  }

  if (matchingSteps.length !== 1) {
    errors.push(`typecheck-server-tests must have exactly one active pnpm --filter server typecheck:tests step, found ${matchingSteps.length}`);
    return errors;
  }

  const { step, matches } = matchingSteps[0];
  if (Array.isArray(step.keys) && step.keys.includes('continue-on-error')) {
    errors.push('typecheck:tests step must not set continue-on-error');
  }
  if (Array.isArray(step.keys) && step.keys.includes('if')) {
    errors.push('typecheck:tests step must not be conditionally skipped with if:');
  }
  for (const line of matches) {
    if (/\|\|\s*(?:true|exit\s+0|:)|;\s*(?:true|exit\s+0)\b/.test(line)) {
      errors.push(`typecheck:tests step must not mask failures: ${line}`);
    }
    if (/--noCheck|--skipLibCheck|--from-shard|--to-shard/.test(line)) {
      errors.push(`typecheck:tests step must not skip shards or pass weakening flags: ${line}`);
    }
  }
  return errors;
}

describe('P290b-4c (FG-SERVER-TESTS-UNTYPED): server test TypeScript gate in CI', () => {
  // Read in a before hook, not while the suite is built: under Node 22 a throw
  // in a describe callback exits node --test 0 (FU-CI-SPEC-SUITE-THROW-EXITS-0).
  let workflowSrc;
  before(() => {
    workflowSrc = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  });

  it('P290b4c-1: apps/server/tsconfig.test.json exists and type-checks all src/** and test/** without weakening strictness', () => {
    assert.equal(
      fs.existsSync(TEST_TSCONFIG_PATH),
      true,
      'apps/server/tsconfig.test.json must exist',
    );
    const cfg = JSON.parse(stripJsonComments(fs.readFileSync(TEST_TSCONFIG_PATH, 'utf8')));
    assert.deepEqual(validateTestTsconfig(cfg), []);
  });

  it('P290b4c-2: apps/server/tsconfig.json still pins rootDir "./src" so dist/main.js build layout stays intact', () => {
    const prodCfg = JSON.parse(stripJsonComments(fs.readFileSync(SERVER_TSCONFIG_PATH, 'utf8')));
    assert.equal(prodCfg?.compilerOptions?.rootDir, './src');
  });

  it('P290b4c-3: scripts/typecheck-server-tests.mjs discovers 100% of server tests + ambient augmentations and partitions with zero drops', async () => {
    assert.equal(
      fs.existsSync(RUNNER_PATH),
      true,
      'scripts/typecheck-server-tests.mjs must exist',
    );
    const runnerSrc = fs.readFileSync(RUNNER_PATH, 'utf8');
    assert.match(runnerSrc, /tsconfig\.test\.json/, 'runner must extend apps/server/tsconfig.test.json');
    assert.match(runnerSrc, /--noEmit/, 'runner must pass --noEmit to tsc');
    assert.doesNotMatch(runnerSrc, /compilerOptions/, 'runner must not override compilerOptions in shard tsconfigs');

    const mod = await import(pathToFileURL(RUNNER_PATH).href);
    const { testFiles, srcTests, integrationTests, dtsFiles } = mod.discoverServerTestFiles();
    assert.ok(srcTests.length >= 600, `expected >= 600 src test files, got ${srcTests.length}`);
    assert.ok(integrationTests.length >= 350, `expected >= 350 test/** files, got ${integrationTests.length}`);
    assert.equal(testFiles.length, srcTests.length + integrationTests.length);
    assert.ok(
      dtsFiles.some((f) => f.endsWith('correlation-id.middleware.ts')),
      'dtsFiles must include Express module augmentation correlation-id.middleware.ts',
    );

    const shards = [
      ...mod.partitionFiles(srcTests, 160),
      ...mod.partitionFiles(integrationTests, 80),
    ];
    const flat = shards.flat();
    assert.equal(flat.length, testFiles.length, 'partitioning must not duplicate or drop any file');
    assert.equal(new Set(flat).size, testFiles.length, 'every test file must appear exactly once');
  });

  it('P290b4c-4: apps/server/package.json defines strict scripts["typecheck:tests"]', () => {
    const pkg = JSON.parse(fs.readFileSync(SERVER_PKG_PATH, 'utf8'));
    assert.deepEqual(validateTypecheckTestsScript(pkg?.scripts?.['typecheck:tests']), []);
  });

  it('P290b4c-5: ci-cd.yml gating lint-and-typecheck job runs pnpm --filter server typecheck:tests unconditionally', () => {
    assert.deepEqual(validateWorkflowTypecheckTests(workflowSrc), []);
  });

  it('P290b4c-6: negative controls reject excluded tests, relaxed compilerOptions, partial shards, masked scripts, and weakened workflow steps', () => {
    const validCfg = {
      extends: './tsconfig.json',
      compilerOptions: { noEmit: true, rootDir: '../..', incremental: false, types: ['node', 'vitest/globals'] },
      include: ['src/**/*', 'test/**/*'],
      exclude: ['node_modules', 'dist'],
    };
    assert.deepEqual(validateTestTsconfig(validCfg), []);

    assert.ok(
      validateTestTsconfig({ ...validCfg, exclude: ['node_modules', 'dist', '**/*.spec.ts'] }).length > 0,
      'must reject excluding **/*.spec.ts',
    );
    assert.ok(
      validateTestTsconfig({ ...validCfg, exclude: ['node_modules', 'dist', 'test/broken.test.ts'] }).length > 0,
      'must reject excluding an individual test file',
    );
    assert.ok(
      validateTestTsconfig({
        ...validCfg,
        compilerOptions: { ...validCfg.compilerOptions, strict: false },
      }).length > 0,
      'must reject strict: false',
    );
    assert.ok(
      validateTestTsconfig({
        ...validCfg,
        compilerOptions: { ...validCfg.compilerOptions, noCheck: true },
      }).length > 0,
      'must reject noCheck: true',
    );
    assert.ok(
      validateTestTsconfig({ ...validCfg, include: ['src/**/*'] }).length > 0,
      'must reject omitting test/**/*',
    );

    assert.deepEqual(validateTypecheckTestsScript('node ../../scripts/typecheck-server-tests.mjs'), []);
    assert.ok(validateTypecheckTestsScript('node ../../scripts/typecheck-server-tests.mjs --from-shard=1 --to-shard=2').length > 0);
    assert.ok(validateTypecheckTestsScript('node ../../scripts/typecheck-server-tests.mjs || true').length > 0);
    assert.ok(validateTypecheckTestsScript('tsc --noEmit').length > 0);

    const baseWf = [
      'jobs:',
      '  typecheck-server-tests:',
      '    steps:',
      '      - name: Type check server tests',
      '        run: pnpm --filter server typecheck:tests -- --concurrency=2',
      '  ci-verdict:',
      '    needs: [typecheck-server-tests]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.deepEqual(validateWorkflowTypecheckTests(baseWf), []);

    assert.ok(
      validateWorkflowTypecheckTests(
        baseWf.replace(
          '        run: pnpm --filter server typecheck:tests -- --concurrency=2',
          '        continue-on-error: true\n        run: pnpm --filter server typecheck:tests -- --concurrency=2',
        ),
      ).length > 0,
      'must reject continue-on-error',
    );
    assert.ok(
      validateWorkflowTypecheckTests(
        baseWf.replace(
          '        run: pnpm --filter server typecheck:tests -- --concurrency=2',
          '        if: false\n        run: pnpm --filter server typecheck:tests -- --concurrency=2',
        ),
      ).length > 0,
      'must reject conditional if:',
    );
    assert.ok(
      validateWorkflowTypecheckTests(
        baseWf.replace(
          'run: pnpm --filter server typecheck:tests -- --concurrency=2',
          'run: pnpm --filter server typecheck:tests -- --from-shard=1 --to-shard=2',
        ),
      ).length > 0,
      'must reject partial --from-shard/--to-shard in CI',
    );
    assert.ok(
      validateWorkflowTypecheckTests(
        baseWf.replace(
          'run: pnpm --filter server typecheck:tests -- --concurrency=2',
          'run: pnpm --filter server typecheck:tests || true',
        ),
      ).length > 0,
      'must reject || true masking',
    );
    assert.ok(
      validateWorkflowTypecheckTests(
        baseWf.replace(
          'run: pnpm --filter server typecheck:tests -- --concurrency=2',
          'run: echo "pnpm --filter server typecheck:tests"',
        ),
      ).length > 0,
      'must reject echo masking',
    );
    assert.ok(
      validateWorkflowTypecheckTests(
        baseWf.replace(
          'run: pnpm --filter server typecheck:tests -- --concurrency=2',
          'run: true # pnpm --filter server typecheck:tests',
        ),
      ).length > 0,
      'must reject comment masking',
    );
  });
});
