/**
 * P287 R6 (FG-E2E-NEVER-RUN): immutable RED spec pinning all R5 Security +
 * Correctness review findings:
 *   1. Backslash-newline (`playwright \\\n test`) cannot smuggle `${{ }}` GHA
 *      template expressions (in comments or single quotes) past the guard.
 *   2. Playwright project `testMatch`/`testIgnore` enforcement:
 *      - `e2e-mocked` (`chromium`) rejects `e2e/journeys/...` specs (ignored by `testIgnore`).
 *      - `e2e-live.yml` (`phone`/`desktop`) rejects non-journey specs (ignored by `testMatch`).
 *      - `--grep-invert @harness` never satisfies `ranHarness` or credits `harness-self-check.spec.ts`.
 *   3. `E2E_LIVE` in `e2e-mocked` env fails closed on `${{ ... }}` / non-falsy values;
 *      `e2e-live.yml` `journeys` job & Playwright steps reject `NODE_OPTIONS`/`PATH`/`BASH_ENV`/`ENV`.
 *   4. `cd <dir>` is constrained to `apps/web` / `./apps/web`, and `e2e-live.yml`
 *      `journeys` rejects `needs:` (cannot be gated behind a skipped dummy job).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  inspectMockedWorkflow,
  parseMockedWorkflowSpecs,
  parseLiveWorkflowSpecs,
  validateE2eLiveWorkflow,
  validateRelease0LiveWorkers,
} from './playwright-spec-census.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const LIVE_YAML = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/e2e-live.yml'), 'utf8');

function mockedWithStep(runBlock, extra = {}) {
  const wfEnv = extra.wfEnv ? `env:\n${extra.wfEnv}\n` : '';
  const jobEnv = extra.jobEnv ? `    env:\n${extra.jobEnv}\n` : '';
  const stepEnv = extra.stepEnv ? `        env:\n${extra.stepEnv}\n` : '';
  return `name: CI
${wfEnv}jobs:
  e2e-mocked:
    runs-on: ubuntu-24.04
${jobEnv}    steps:
      - name: Run Playwright specs (mocked API)
        run: |
${runBlock
  .split('\n')
  .map((l) => `          ${l}`)
  .join('\n')}
${stepEnv}  ci-verdict:
    needs: [e2e-mocked]
    steps:
      - run: echo ok
`;
}

describe('P287 R6: backslash-newline template injection, project/spec alignment, env fail-closed, cd & needs guards', () => {
  it('P287-R6-1: rejects ${{ }} GHA template injection even when playwright and test are split by backslash-newline', () => {
    const commentBypass = mockedWithStep(
      "# ${{ env.BYPASS }}\ncd apps/web && pnpm exec playwright \\\n  test --project=chromium e2e/a.spec.ts",
    );
    const res1 = inspectMockedWorkflow(commentBypass);
    assert.ok(res1.violations.length > 0, 'must reject comment ${{ }} with backslash-newline');
    assert.equal(res1.specs.size, 0, 'must not credit specs from backslash-newline comment injection');

    const quoteBypass = mockedWithStep(
      "cd '${{ env.BYPASS }}' && pnpm exec playwright \\\n  test --project=chromium e2e/a.spec.ts",
    );
    const res2 = inspectMockedWorkflow(quoteBypass);
    assert.ok(res2.violations.length > 0, 'must reject single-quoted ${{ }} with backslash-newline');
    assert.equal(res2.specs.size, 0, 'must not credit specs from backslash-newline quoted injection');
  });

  it('P287-R6-2: enforces project testMatch/testIgnore alignment and prevents --grep-invert @harness from crediting harness-self-check', () => {
    // (a) Journey spec in e2e-mocked (silently ignored by chromium testIgnore)
    const journeyInMocked = mockedWithStep(
      'cd apps/web && pnpm exec playwright test --project=chromium e2e/public-flows.spec.ts e2e/journeys/sub/new.spec.ts',
    );
    const mockedRes = inspectMockedWorkflow(journeyInMocked);
    assert.ok(mockedRes.violations.length > 0, 'must reject e2e/journeys/* spec inside e2e-mocked');
    assert.ok(!mockedRes.specs.has('journeys/sub/new.spec.ts'), 'must not credit journeys/* spec in e2e-mocked');

    // (b) Non-journey spec in e2e-live.yml (silently ignored by phone/desktop testMatch)
    const nonJourneyLive = LIVE_YAML.replace(
      'playwright test e2e/release0-live.spec.ts',
      'playwright test e2e/release0-live.spec.ts e2e/sweep-cash-forecast.spec.ts',
    );
    assert.notEqual(nonJourneyLive, LIVE_YAML, 'fixture must mutate run line');
    const liveSpecs = parseLiveWorkflowSpecs(nonJourneyLive, ['release0-live.spec.ts', 'sweep-cash-forecast.spec.ts']);
    assert.ok(!liveSpecs.has('sweep-cash-forecast.spec.ts'), 'must not credit non-journey spec in e2e-live.yml');
    const liveViols = validateE2eLiveWorkflow(nonJourneyLive);
    assert.ok(liveViols.length > 0, 'must report violation for non-journey spec in e2e-live.yml');

    // (c) Combining harness-self-check.spec.ts with --grep-invert @harness
    const maskedHarnessLive = LIVE_YAML.replace(
      /e2e\/journeys\/harness-self-check\.spec\.ts\s+--project=phone\s+--project=desktop/,
      'e2e/journeys/harness-self-check.spec.ts e2e/journeys/ --grep-invert @harness --project=phone --project=desktop',
    );
    assert.notEqual(maskedHarnessLive, LIVE_YAML, 'fixture must mutate harness run line');
    const maskedSpecs = parseLiveWorkflowSpecs(maskedHarnessLive, ['journeys/harness-self-check.spec.ts', 'journeys/a-start-business.spec.ts']);
    assert.ok(!maskedSpecs.has('journeys/harness-self-check.spec.ts'), 'must not credit harness-self-check.spec.ts under --grep-invert @harness');
    const maskedViols = validateE2eLiveWorkflow(maskedHarnessLive);
    assert.ok(maskedViols.length > 0, 'must fail validation when harness-self-check runs under --grep-invert @harness');
  });

  it('P287-R6-3: fails closed on E2E_LIVE GHA expressions in e2e-mocked and forbids NODE_OPTIONS/PATH/BASH_ENV/ENV on e2e-live journeys', () => {
    const exprE2eLive = mockedWithStep(
      'cd apps/web && pnpm exec playwright test --project=chromium e2e/a.spec.ts',
      { stepEnv: "          E2E_LIVE: \"${{ '1' }}\"" },
    );
    const r1 = inspectMockedWorkflow(exprE2eLive);
    assert.ok(r1.violations.length > 0, 'must reject E2E_LIVE with GHA expression on e2e-mocked');
    assert.equal(r1.specs.size, 0, 'must not credit specs when E2E_LIVE has GHA expression');

    const varsE2eLive = mockedWithStep(
      'cd apps/web && pnpm exec playwright test --project=chromium e2e/a.spec.ts',
      { wfEnv: '  E2E_LIVE: ${{ vars.E2E_LIVE }}' },
    );
    const r2 = inspectMockedWorkflow(varsE2eLive);
    assert.ok(r2.violations.length > 0, 'must reject workflow-level E2E_LIVE GHA expression');
    assert.equal(r2.specs.size, 0);

    // YAML NODE_OPTIONS on e2e-live.yml Playwright step
    const liveNodeOpts = LIVE_YAML.replace(
      "        id: release0\n        run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop --workers=1 --output=test-results/release0-live\n        env:\n",
      "        id: release0\n        run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop --workers=1 --output=test-results/release0-live\n        env:\n          NODE_OPTIONS: --require=/tmp/bypass.js\n",
    );
    assert.notEqual(liveNodeOpts, LIVE_YAML, 'fixture must mutate release0 step env');
    assert.ok(validateE2eLiveWorkflow(liveNodeOpts).length > 0, 'must reject NODE_OPTIONS on e2e-live Playwright step');

    // YAML NODE_OPTIONS on e2e-live.yml journeys job
    const liveJobNodeOpts = LIVE_YAML.replace(
      '  journeys:\n',
      '  journeys:\n    env:\n      NODE_OPTIONS: --require=/tmp/bypass.js\n',
    );
    assert.notEqual(liveJobNodeOpts, LIVE_YAML, 'fixture must mutate journeys job env');
    assert.ok(validateE2eLiveWorkflow(liveJobNodeOpts).length > 0, 'must reject NODE_OPTIONS on e2e-live journeys job');
  });

  it('P287-R6-4: constrains cd <dir> to apps/web and rejects journeys.needs gating behind skipped jobs', () => {
    const badCd = mockedWithStep('cd /tmp && pnpm exec playwright test --project=chromium e2e/a.spec.ts');
    const r1 = inspectMockedWorkflow(badCd);
    assert.ok(r1.violations.length > 0, 'must reject arbitrary cd /tmp in Playwright step');
    assert.equal(parseMockedWorkflowSpecs(badCd).length, 0);

    const gatedNeeds = LIVE_YAML.replace(
      '  journeys:\n',
      '  skip-me:\n    if: false\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo skip\n  journeys:\n    needs: [skip-me]\n',
    );
    assert.ok(validateE2eLiveWorkflow(gatedNeeds).length > 0, 'must reject journeys.needs in e2e-live.yml');
  });

  it('P287-R6-5: enforces --workers=1 on both Release 0 invocations (journeys and journeys-ai-on)', () => {
    assert.deepEqual(
      validateRelease0LiveWorkers(LIVE_YAML),
      [],
      'real e2e-live.yml must pass --workers=1 on both journeys and journeys-ai-on Release 0 invocations',
    );

    const needle =
      'e2e/release0-live.spec.ts --project=phone --project=desktop --workers=1 --output=test-results/release0-live';
    const firstIdx = LIVE_YAML.indexOf(needle);
    const secondIdx = LIVE_YAML.indexOf(needle, firstIdx + needle.length);
    assert.ok(firstIdx !== -1 && secondIdx !== -1, 'real e2e-live.yml must have two Release 0 invocations');

    const strippedFirst =
      LIVE_YAML.slice(0, firstIdx) +
      needle.replace(' --workers=1', '') +
      LIVE_YAML.slice(firstIdx + needle.length);
    const vFirst = validateRelease0LiveWorkers(strippedFirst);
    assert.ok(
      vFirst.some((v) => v.includes('journeys') && v.includes('--workers=1')),
      'must reject removing --workers=1 from the journeys Release 0 invocation',
    );

    const strippedSecond =
      LIVE_YAML.slice(0, secondIdx) +
      needle.replace(' --workers=1', '') +
      LIVE_YAML.slice(secondIdx + needle.length);
    const vSecond = validateRelease0LiveWorkers(strippedSecond);
    assert.ok(
      vSecond.some((v) => v.includes('journeys-ai-on') && v.includes('--workers=1')),
      'must reject removing --workers=1 from the journeys-ai-on Release 0 invocation',
    );

    const bumpedSecond =
      LIVE_YAML.slice(0, secondIdx) +
      needle.replace('--workers=1', '--workers=2') +
      LIVE_YAML.slice(secondIdx + needle.length);
    const vBumped = validateRelease0LiveWorkers(bumpedSecond);
    assert.ok(
      vBumped.some((v) => v.includes('journeys-ai-on') && v.includes('--workers=1')),
      'must reject --workers=2 on the journeys-ai-on Release 0 invocation',
    );
  });
});
