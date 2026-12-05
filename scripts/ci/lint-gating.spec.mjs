// P295 (FG-LINT-NOT-GATING, D-331): Lint MUST be a gating job inside `ci-verdict`.
//
// Previously `lint` lived in `NON_GATING` in `scripts/ci/ci-verdict.spec.mjs`,
// was named "Lint (debt ratchet — blocks nothing)", and was absent from
// `ci-verdict.needs`, so lint errors or warning-ceiling regressions never made
// `CI verdict (gating jobs)` go red.
//
// This spec pins:
//   1. `NON_GATING` in `scripts/ci/ci-verdict.spec.mjs` does NOT exempt `lint`
//      (and is empty).
//   2. `ci-verdict.needs` includes `lint`, `ci-cd.yml` passes `verdictProblems`,
//      and `ci-verdict`'s verdict script checks `needs.lint.result`.
//   3. The `lint` job in `.github/workflows/ci-cd.yml` has no "blocks nothing"
//      label, no `continue-on-error`, and no job-level conditional `if:`.
//   4. Running the real `ci-verdict` script fails (exit 1) when `lint` is
//      `failure`, `skipped`, or `cancelled`.

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_PATH = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const VERDICT_SPEC_URL = pathToFileURL(path.join(ROOT, 'scripts', 'ci', 'ci-verdict.spec.mjs')).href;
const MARKER = '__P295_JSON__';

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

describe('P295 (FG-LINT-NOT-GATING): lint job is gating inside ci-verdict', () => {
  // Read in a before hook, not while the suite is built: under Node 22 a throw
  // in a describe callback exits node --test 0 (FU-CI-SPEC-SUITE-THROW-EXITS-0).
  let source;
  before(() => {
    source = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  });

  it('P295-1: NON_GATING does not exempt lint (no non-gating jobs remain)', () => {
    const nonGatingKeys = evalVerdictModule('(m) => Object.keys(m.NON_GATING)');
    assert.equal(nonGatingKeys.includes('lint'), false, 'lint must not be exempted in NON_GATING');
    assert.deepEqual(nonGatingKeys, [], 'NON_GATING must be empty');
  });

  it('P295-2: ci-verdict.needs includes lint and ci-cd.yml has zero verdictProblems', () => {
    const info = evalVerdictModule(`(m) => {
      const src = ${JSON.stringify(source)};
      const blocks = m.jobBlocks(src);
      const verdictBlock = blocks?.get(m.VERDICT_JOB);
      const job = verdictBlock ? m.readJob(verdictBlock) : null;
      const needs = job?.headerFields?.needs ? m.listValue(job.headerFields.needs) : [];
      return {
        hasLint: Boolean(blocks?.has('lint')),
        needs,
        problems: m.verdictProblems(src),
      };
    }`);
    assert.equal(info.hasLint, true, 'ci-cd.yml must define the lint job');
    assert.ok(Array.isArray(info.needs) && info.needs.includes('lint'), 'ci-verdict.needs must include lint');
    assert.deepEqual(info.problems, [], 'ci-cd.yml must have zero verdictProblems');
  });

  it('P295-3: lint job has no "blocks nothing" label, no continue-on-error, and no job-level if:', () => {
    const lintBlock = evalVerdictModule(`(m) => {
      const blocks = m.jobBlocks(${JSON.stringify(source)});
      return (blocks?.get('lint') ?? []).join('\\n');
    }`);
    assert.ok(lintBlock.length > 0, 'lint job block must exist');
    assert.doesNotMatch(lintBlock, /blocks nothing/i, 'lint job must not claim it blocks nothing');
    assert.doesNotMatch(lintBlock, /^\s*continue-on-error\s*:/m, 'lint job/steps must not set continue-on-error');
    assert.doesNotMatch(lintBlock, /^ {4}if\s*:/m, 'lint job must not be conditionally skipped via job-level if:');
  });

  it('P295-4: ci-verdict script exits non-zero when lint is failure, skipped, or cancelled', () => {
    const outcomes = evalVerdictModule(`(m) => {
      const src = ${JSON.stringify(source)};
      const blocks = m.jobBlocks(src);
      const verdictBlock = blocks.get(m.VERDICT_JOB);
      const job = m.readJob(verdictBlock);
      const needs = m.listValue(job.headerFields.needs);
      const script = job.steps[0].run;
      const allGreen = Object.fromEntries(needs.map((id) => [id, 'success']));
      return {
        hasLintNeed: needs.includes('lint'),
        allSuccess: m.runVerdictScript(script, allGreen).status,
        lintFailure: m.runVerdictScript(script, { ...allGreen, lint: 'failure' }).status,
        lintSkipped: m.runVerdictScript(script, { ...allGreen, lint: 'skipped' }).status,
        lintCancelled: m.runVerdictScript(script, { ...allGreen, lint: 'cancelled' }).status,
      };
    }`);
    assert.equal(outcomes.hasLintNeed, true, 'ci-verdict.needs must include lint');
    assert.equal(outcomes.allSuccess, 0, 'all-success must exit 0');
    assert.notEqual(outcomes.lintFailure, 0, 'ci-verdict must exit non-zero when lint=failure');
    assert.notEqual(outcomes.lintSkipped, 0, 'ci-verdict must exit non-zero when lint=skipped');
    assert.notEqual(outcomes.lintCancelled, 0, 'ci-verdict must exit non-zero when lint=cancelled');
  });
});
