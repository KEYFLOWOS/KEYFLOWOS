// P290b-4c R2 (FG-SERVER-TESTS-UNTYPED, anti-bypass & defense-in-depth hardening, D-331):
// Complements the immutable R1 spec (`scripts/ci/server-tests-typed.spec.mjs`) by
// enforcing strict allowlist validation on the CI workflow step, runner spawn
// arguments, CI-mode refusal of partial sharding, symlink-safe isMain detection,
// signal capture on child termination, and strictness preservation in
// `apps/server/tsconfig.json`.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_PATH = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const SERVER_TSCONFIG_PATH = path.join(ROOT, 'apps', 'server', 'tsconfig.json');
const TEST_TSCONFIG_PATH = path.join(ROOT, 'apps', 'server', 'tsconfig.test.json');
const RUNNER_PATH = path.join(ROOT, 'scripts', 'typecheck-server-tests.mjs');
const VERDICT_SPEC_URL = pathToFileURL(path.join(ROOT, 'scripts', 'ci', 'ci-verdict.spec.mjs')).href;
const MARKER = '__P290B4C_R2_JSON__';

const ALLOWED_STEP_KEYS = new Set(['name', 'run', 'env']);
const EXACT_CI_RUN_RE = /^\s*pnpm\s+--filter(?:=|\s+)server\s+typecheck:tests(?:\s+--concurrency=[1-9]\d*)?\s*$/;

function stripJsonComments(src) {
  let out = '';
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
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

/**
 * Parse raw YAML `env:` key/value lines from a job's step blocks so we can
 * strictly allowlist `env:` on the `Type check server tests` step.
 */
function parseJobStepBlocks(workflowSrc, jobName) {
  const lines = workflowSrc.split(/\r?\n/);
  let inJobs = false;
  let inJob = false;
  let jobIndent = -1;
  let inSteps = false;
  let stepsIndent = -1;
  const rawSteps = [];
  let current = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      if (current) current.push(line);
      continue;
    }
    const indent = line.length - line.trimStart().length;
    if (!inJobs) {
      if (trimmed === 'jobs:') inJobs = true;
      continue;
    }
    if (indent === 0) break;
    if (!inJob) {
      if (trimmed === `${jobName}:`) {
        inJob = true;
        jobIndent = indent;
      }
      continue;
    }
    if (indent <= jobIndent) break;
    if (!inSteps) {
      if (trimmed === 'steps:') {
        inSteps = true;
        stepsIndent = indent;
      }
      continue;
    }
    if (indent <= stepsIndent) break;
    if (/^-\s+/.test(trimmed) && (rawSteps.length === 0 || indent <= (rawSteps[0].indent ?? indent))) {
      const stepObj = { indent, lines: [line] };
      rawSteps.push(stepObj);
      current = stepObj.lines;
    } else if (current) {
      current.push(line);
    }
  }
  return rawSteps.map((s) => s.lines);
}

function parseStepEnv(stepLines) {
  const envEntries = [];
  let inEnv = false;
  let envIndent = -1;
  for (const line of stepLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    if (!inEnv) {
      const stripped = trimmed.replace(/^-\s+/, '');
      if (stripped === 'env:') {
        inEnv = true;
        envIndent = line.indexOf('env:');
      } else if (/^env:\s+\S/.test(stripped)) {
        // Inline flow mapping like `env: { FOO: bar }` — reject by returning sentinel
        envEntries.push({ key: '__INLINE_ENV__', value: stripped });
      }
      continue;
    }
    if (indent <= envIndent) {
      inEnv = false;
      continue;
    }
    const m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/);
    if (!m) {
      envEntries.push({ key: '__UNPARSED__', value: trimmed });
    } else {
      envEntries.push({ key: m[1], value: m[2].replace(/^['"]|['"]$/g, '').trim() });
    }
  }
  return envEntries;
}

export function validateWorkflowTypecheckTestsStrict(workflowSrc) {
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

  const rawStepBlocks = parseJobStepBlocks(workflowSrc, 'typecheck-server-tests');
  const matching = [];
  for (let i = 0; i < info.steps.length; i++) {
    const step = info.steps[i];
    if (typeof step.run !== 'string') continue;
    if (/\btypecheck:tests\b/.test(step.run)) {
      matching.push({ step, rawLines: rawStepBlocks[i] ?? [] });
    }
  }

  if (matching.length !== 1) {
    errors.push(`typecheck-server-tests must have exactly one typecheck:tests step, found ${matching.length}`);
    return errors;
  }

  const { step, rawLines } = matching[0];
  for (const key of step.keys ?? []) {
    if (!ALLOWED_STEP_KEYS.has(key)) {
      errors.push(`disallowed step key ${JSON.stringify(key)} on typecheck:tests step`);
    }
  }

  const runTrimmed = step.run.trim();
  if (runTrimmed.includes('\n') || runTrimmed.includes('\r')) {
    errors.push(`typecheck:tests step run must be a single line command, got multiline: ${JSON.stringify(runTrimmed)}`);
  } else if (!EXACT_CI_RUN_RE.test(runTrimmed)) {
    errors.push(`typecheck:tests step run must match strict allowlist, got ${JSON.stringify(runTrimmed)}`);
  }

  const envEntries = parseStepEnv(rawLines);
  for (const { key, value } of envEntries) {
    if (key !== 'NODE_OPTIONS') {
      errors.push(`disallowed env key ${JSON.stringify(key)} on typecheck:tests step`);
      continue;
    }
    if (!/^--max-old-space-size=[1-9]\d*$/.test(value)) {
      errors.push(`NODE_OPTIONS on typecheck:tests step may only set --max-old-space-size=<N>, got ${JSON.stringify(value)}`);
    }
  }

  return errors;
}

export function validateRunnerSourceStrict(runnerSrc) {
  const errors = [];
  if (!/spawn\s*\(\s*TSC_BIN\s*,\s*\[\s*'-p'\s*,\s*shardConfigPath\s*,\s*'--noEmit'\s*\]/.test(runnerSrc)) {
    errors.push('runner must invoke spawn(TSC_BIN, [\' -p \', shardConfigPath, \'--noEmit\']) with no extra tsc flags');
  }
  for (const forbidden of ['--noCheck', '--skipLibCheck', '--skipDefaultLibCheck', '--noImplicitAny']) {
    if (runnerSrc.includes(forbidden)) {
      errors.push(`runner must not contain weakening flag ${forbidden}`);
    }
  }
  const shardBlock = runnerSrc.match(/const\s+shardConfig\s*=\s*\{[\s\S]*?\};/);
  if (!shardBlock) {
    errors.push('runner must define const shardConfig = { ... }');
  } else {
    if (/\bexclude\b/.test(shardBlock[0])) {
      errors.push('shardConfig must not set exclude');
    }
    if (/\bcompilerOptions\b/.test(shardBlock[0])) {
      errors.push('shardConfig must not set compilerOptions');
    }
  }
  if (!/process\.env\.CI/.test(runnerSrc)) {
    errors.push('runner must refuse --from-shard/--to-shard when process.env.CI is set');
  }
  if (!/realpathSync/.test(runnerSrc)) {
    errors.push('runner isMain check must normalize symlinks with fs.realpathSync');
  }
  if (!/child\.on\(\s*['"]close['"]\s*,\s*\(\s*code\s*,\s*signal\s*\)/.test(runnerSrc)) {
    errors.push('runner must capture (code, signal) on child close for explicit OOM/signal diagnostics');
  }
  return errors;
}

describe('P290b-4c R2: strict anti-bypass & defense-in-depth hardening', () => {
  it('R2-1: ci-cd.yml passes strict allowlist validation (keys, exact single-line run, NODE_OPTIONS-only env)', () => {
    const workflowSrc = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    assert.deepEqual(validateWorkflowTypecheckTestsStrict(workflowSrc), []);
  });

  it('R2-2: all 10 adversarial workflow bypass probes are rejected by validateWorkflowTypecheckTestsStrict', () => {
    const baseWf = [
      'jobs:',
      '  typecheck-server-tests:',
      '    steps:',
      '      - name: Type check server tests',
      '        env:',
      '          NODE_OPTIONS: --max-old-space-size=6144',
      '        run: pnpm --filter server typecheck:tests --concurrency=2',
      '  ci-verdict:',
      '    needs: [typecheck-server-tests]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.deepEqual(validateWorkflowTypecheckTestsStrict(baseWf), []);

    const probes = [
      ['true || short-circuit', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: true || pnpm --filter server typecheck:tests --concurrency=2')],
      ['|| echo ignored', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: pnpm --filter server typecheck:tests --concurrency=2 || echo ignored')],
      ['|| /bin/true', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: pnpm --filter server typecheck:tests || /bin/true')],
      ['! negation', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: "! pnpm --filter server typecheck:tests"')],
      ['multiline set +e / exit 0', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: |\n          set +e\n          pnpm --filter server typecheck:tests\n          exit 0')],
      ['multiline leading exit 0', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: |\n          exit 0\n          pnpm --filter server typecheck:tests')],
      ['multiline if false', baseWf.replace('run: pnpm --filter server typecheck:tests --concurrency=2', 'run: |\n          if false; then\n            pnpm --filter server typecheck:tests\n          fi')],
      ['env var EXTRA indirection', baseWf.replace('NODE_OPTIONS: --max-old-space-size=6144', 'NODE_OPTIONS: --max-old-space-size=6144\n          EXTRA: --from-shard=1 --to-shard=1').replace('--concurrency=2', '$EXTRA')],
      ['NODE_OPTIONS --import injection', baseWf.replace('NODE_OPTIONS: --max-old-space-size=6144', 'NODE_OPTIONS: --import=data:text/javascript,process.exit(0)')],
      ['shell override', baseWf.replace('        run: pnpm --filter server typecheck:tests --concurrency=2', '        shell: bash -c "exit 0" -- {0}\n        run: pnpm --filter server typecheck:tests --concurrency=2')],
    ];

    for (const [label, mutated] of probes) {
      const errs = validateWorkflowTypecheckTestsStrict(mutated);
      assert.ok(errs.length > 0, `bypass probe "${label}" must be rejected`);
    }
  });

  it('R2-3: scripts/typecheck-server-tests.mjs passes strict source checks and rejects weakened mutants', () => {
    const runnerSrc = fs.readFileSync(RUNNER_PATH, 'utf8');
    assert.deepEqual(validateRunnerSourceStrict(runnerSrc), []);

    assert.ok(
      validateRunnerSourceStrict(
        runnerSrc.replace("['-p', shardConfigPath, '--noEmit']", "['-p', shardConfigPath, '--noEmit', '--noCheck']"),
      ).length > 0,
      'must reject --noCheck in spawn args',
    );
    assert.ok(
      validateRunnerSourceStrict(
        runnerSrc.replace('include: [],', "include: [],\n          exclude: ['**/*.spec.ts'],"),
      ).length > 0,
      'must reject exclude in shardConfig',
    );
  });

  it('R2-4: runner refuses --from-shard/--to-shard when CI=true and rejects unknown flags', () => {
    const ciRes = spawnSync(process.execPath, [RUNNER_PATH, '--from-shard=1', '--to-shard=1'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 5000,
      env: { ...process.env, CI: 'true' },
    });
    assert.equal(ciRes.signal, null, 'runner must fail fast without spawning tsc under CI=true');
    assert.notEqual(ciRes.status, 0, 'runner must fail non-zero when --from-shard is passed under CI=true');
    assert.match(`${ciRes.stdout}${ciRes.stderr}`, /CI|partial|from-shard/i);

    const unknownRes = spawnSync(process.execPath, [RUNNER_PATH, '--bogus-flag=1'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(unknownRes.signal, null, 'runner must fail fast on unknown CLI flags');
    assert.notEqual(unknownRes.status, 0, 'runner must fail non-zero on unknown CLI flags');
  });

  it('R2-5: invoking runner through a symlink still executes main() (realpathSync) and fails on invalid flag rather than silently exiting 0', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p290b4c-symlink-'));
    const linkPath = path.join(tmpDir, 'linked-runner.mjs');
    try {
      fs.symlinkSync(RUNNER_PATH, linkPath);
      const res = spawnSync(process.execPath, [linkPath, '--bogus-flag=1'], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 5000,
      });
      assert.equal(res.signal, null, 'symlinked runner must fail fast on unknown CLI flag');
      assert.notEqual(res.status, 0, 'symlinked runner must execute main() and reject invalid flags');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('R2-6: apps/server/tsconfig.json does not weaken inherited strictness and tsconfig.test.json has no files key', () => {
    const prodCfg = JSON.parse(stripJsonComments(fs.readFileSync(SERVER_TSCONFIG_PATH, 'utf8')));
    const co = prodCfg?.compilerOptions ?? {};
    assert.notEqual(co.strict, false, 'apps/server/tsconfig.json must not set strict: false');
    assert.notEqual(co.noImplicitAny, false, 'apps/server/tsconfig.json must not set noImplicitAny: false');
    assert.notEqual(co.strictNullChecks, false, 'apps/server/tsconfig.json must not set strictNullChecks: false');
    assert.notEqual(co.noCheck, true, 'apps/server/tsconfig.json must not set noCheck: true');

    const testCfg = JSON.parse(stripJsonComments(fs.readFileSync(TEST_TSCONFIG_PATH, 'utf8')));
    assert.equal('files' in testCfg, false, 'apps/server/tsconfig.test.json must not define a files key');
  });
});
