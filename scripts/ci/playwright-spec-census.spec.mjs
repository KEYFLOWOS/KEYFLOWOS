/**
 * P287 (FG-E2E-NEVER-RUN, CRITICAL, D-331) immutable RED spec.
 *
 * Pins three invariants:
 *   1. `.github/workflows/ci-cd.yml` `e2e-mocked` runs the mocked sweeps (not just 3 specs).
 *   2. `.github/workflows/e2e-live.yml` runs automatically on `push` to `main` and on a
 *      nightly `schedule`, with zero `continue-on-error` on `release0-live`,
 *      `harness-self-check`, or `e2e/journeys/`, while keeping `journeys-ai-on`
 *      strictly manual (`workflow_dispatch` + `inputs.ai_on`).
 *   3. Every Playwright `.spec.ts` file under `apps/web/e2e/` (including `journeys/`)
 *      is accounted for in `e2e-mocked`, `e2e-live.yml`, or the shrink-only ruled
 *      exemption ledger `scripts/ci/playwright-spec-exemptions.json` registered in
 *      `scripts/os/ledger-sizes.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');

const CENSUS_SCRIPT = resolve(ROOT, 'scripts/ci/playwright-spec-census.mjs');
const EXEMPTIONS_FILE = resolve(ROOT, 'scripts/ci/playwright-spec-exemptions.json');
const CI_CD_FILE = resolve(ROOT, '.github/workflows/ci-cd.yml');
const E2E_LIVE_FILE = resolve(ROOT, '.github/workflows/e2e-live.yml');
const LEDGER_SIZES_FILE = resolve(ROOT, 'scripts/os/ledger-sizes.mjs');

const REQUIRED_MOCKED_SPECS = [
  'onboarding-loop-regression.spec.ts',
  'auth-helpers.spec.ts',
  'public-flows.spec.ts',
  'seed-workspace-session.spec.ts',
  'sweep-bulk-delete-undo.spec.ts',
  'sweep-me-notifications.spec.ts',
  'sweep-public-quote.spec.ts',
  'sweep-push-optin.spec.ts',
  'sweep-sidesheet-phone.spec.ts',
  'sweep-studio-scope.spec.ts',
  'sweep-wa-inbound-capture.spec.ts',
  'sweep-public-booking.spec.ts',
];

async function loadCensus() {
  assert.ok(existsSync(CENSUS_SCRIPT), `missing census script: ${CENSUS_SCRIPT}`);
  return import(CENSUS_SCRIPT);
}

test('P287-1: ci-cd.yml e2e-mocked runs all 11 green mocked Playwright specs and wires the census into Type Check', async () => {
  const { parseMockedWorkflowSpecs } = await loadCensus();
  const ciYaml = readFileSync(CI_CD_FILE, 'utf8');
  const mocked = parseMockedWorkflowSpecs(ciYaml);
  for (const spec of REQUIRED_MOCKED_SPECS) {
    assert.ok(
      mocked.includes(spec),
      `ci-cd.yml e2e-mocked must run e2e/${spec}; found: ${mocked.join(', ')}`,
    );
  }
  assert.match(
    ciYaml,
    /node --test scripts\/ci\/playwright-spec-census\.spec\.mjs/,
    'ci-cd.yml Type Check must execute scripts/ci/playwright-spec-census.spec.mjs',
  );
  assert.match(
    ciYaml,
    /node scripts\/ci\/playwright-spec-census\.mjs/,
    'ci-cd.yml Type Check must execute scripts/ci/playwright-spec-census.mjs',
  );
});

test('P287-2: e2e-live.yml is an automatic gate (push main + schedule), has zero continue-on-error, and keeps ai-on manual-only', async () => {
  const { validateE2eLiveWorkflow } = await loadCensus();
  const liveYaml = readFileSync(E2E_LIVE_FILE, 'utf8');
  const violations = validateE2eLiveWorkflow(liveYaml);
  assert.deepEqual(violations, [], `e2e-live.yml violations:\n${violations.join('\n')}`);
});

test('P287-3: every apps/web/e2e/**/*.spec.ts is covered by e2e-mocked, e2e-live.yml, or a ruled exemption', async () => {
  const { runPlaywrightCensus } = await loadCensus();
  const report = runPlaywrightCensus(ROOT);
  assert.deepEqual(report.violations, [], `Playwright spec census violations:\n${report.violations.join('\n')}`);
  assert.ok(report.mockedSpecs.length >= REQUIRED_MOCKED_SPECS.length);
  assert.ok(report.liveSpecs.includes('release0-live.spec.ts'));
  assert.ok(report.liveSpecs.includes('journeys/harness-self-check.spec.ts'));
  assert.ok(report.totalDiskSpecs >= 74);
});

test('P287-4: shrink-only exemption ledger is registered in scripts/os/ledger-sizes.mjs', () => {
  assert.ok(existsSync(EXEMPTIONS_FILE), `missing exemption ledger: ${EXEMPTIONS_FILE}`);
  const ledgerSrc = readFileSync(LEDGER_SIZES_FILE, 'utf8');
  assert.match(
    ledgerSrc,
    /name:\s*'ci\.playwright_spec_exemptions'/,
    'scripts/os/ledger-sizes.mjs must register ci.playwright_spec_exemptions',
  );
  assert.match(
    ledgerSrc,
    /file:\s*'scripts\/ci\/playwright-spec-exemptions\.json'/,
    'scripts/os/ledger-sizes.mjs must point to scripts/ci/playwright-spec-exemptions.json',
  );
});

test('P287-5: adversarial census cases fail closed on un-run specs, stale/duplicate/malformed exemptions, and weakened e2e-live.yml', async () => {
  const { evaluatePlaywrightCensus, validateE2eLiveWorkflow } = await loadCensus();

  // Unaccounted spec on disk
  const unrun = evaluatePlaywrightCensus({
    diskSpecs: ['public-flows.spec.ts', 'new-unwired-feature.spec.ts'],
    mockedSpecs: ['public-flows.spec.ts'],
    liveSpecs: [],
    exemptions: [],
  });
  assert.ok(
    unrun.some((v) => v.includes('new-unwired-feature.spec.ts')),
    `expected un-run spec violation, got: ${JSON.stringify(unrun)}`,
  );

  // Stale exemption (spec deleted)
  const stale = evaluatePlaywrightCensus({
    diskSpecs: ['public-flows.spec.ts'],
    mockedSpecs: ['public-flows.spec.ts'],
    liveSpecs: [],
    exemptions: [{ spec: 'deleted-spec.spec.ts', category: 'stale-mocked-p236', packet: 'P236', reason: 'stale' }],
  });
  assert.ok(
    stale.some((v) => v.includes('deleted-spec.spec.ts')),
    `expected stale exemption violation, got: ${JSON.stringify(stale)}`,
  );

  // Duplicate exemption for an already-gated spec
  const dup = evaluatePlaywrightCensus({
    diskSpecs: ['public-flows.spec.ts'],
    mockedSpecs: ['public-flows.spec.ts'],
    liveSpecs: [],
    exemptions: [{ spec: 'public-flows.spec.ts', category: 'stale-mocked-p236', packet: 'P236', reason: 'redundant' }],
  });
  assert.ok(
    dup.some((v) => v.includes('public-flows.spec.ts')),
    `expected duplicate exemption violation, got: ${JSON.stringify(dup)}`,
  );

  // Malformed exemption (missing packet or invalid category)
  const badMeta = evaluatePlaywrightCensus({
    diskSpecs: ['legacy.spec.ts'],
    mockedSpecs: [],
    liveSpecs: [],
    exemptions: [{ spec: 'legacy.spec.ts', category: 'whatever', packet: '', reason: '' }],
  });
  assert.ok(badMeta.length >= 2, `expected metadata violations, got: ${JSON.stringify(badMeta)}`);

  // e2e-live.yml missing schedule or push main or re-adding continue-on-error or unguarded ai-on
  const badLiveYaml = [
    'name: E2E Live',
    'on:',
    '  workflow_dispatch:',
    'jobs:',
    '  journeys:',
    '    steps:',
    '      - name: Run release0',
    '        run: playwright test e2e/release0-live.spec.ts',
    '      - name: Run journeys',
    '        continue-on-error: true',
    '        run: playwright test e2e/journeys/ --grep-invert @harness',
    '  journeys-ai-on:',
    '    if: ${{ inputs.ai_on }}',
    '    steps:',
    '      - name: Run journeys',
    '        run: playwright test e2e/journeys/',
  ].join('\n');
  const liveViolations = validateE2eLiveWorkflow(badLiveYaml);
  assert.ok(liveViolations.some((v) => /push/i.test(v)), `expected missing push trigger: ${liveViolations}`);
  assert.ok(liveViolations.some((v) => /schedule/i.test(v)), `expected missing schedule trigger: ${liveViolations}`);
  assert.ok(liveViolations.some((v) => /continue-on-error/i.test(v)), `expected continue-on-error violation: ${liveViolations}`);
  assert.ok(liveViolations.some((v) => /workflow_dispatch/i.test(v)), `expected ai-on manual guard violation: ${liveViolations}`);
});
