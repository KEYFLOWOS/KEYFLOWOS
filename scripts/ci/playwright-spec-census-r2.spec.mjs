import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluatePlaywrightCensus,
  listDiskPlaywrightSpecs,
  parseLiveWorkflowSpecs,
  parseMockedWorkflowSpecs,
  runPlaywrightCensus,
  validateE2eLiveWorkflow,
} from './playwright-spec-census.mjs';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const CI_YAML = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/ci-cd.yml'), 'utf8');
const LIVE_YAML = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/e2e-live.yml'), 'utf8');
const LEDGER_SIZES_SRC = fs.readFileSync(path.join(REPO_ROOT, 'scripts/os/ledger-sizes.mjs'), 'utf8');

const VALID_LIVE_FIXTURE = `
name: E2E Live
on:
  push:
    branches: [main]
  schedule:
    - cron: '0 6 * * *'
  workflow_dispatch:
    inputs:
      ai_on:
        type: boolean
        default: false
concurrency:
  group: \${{ github.workflow }}-\${{ github.event_name }}-\${{ github.ref }}
  cancel-in-progress: \${{ github.event_name == 'push' }}
jobs:
  journeys:
    runs-on: ubuntu-latest
    steps:
      - id: release0
        run: pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop
      - id: harness
        if: \${{ !cancelled() }}
        run: pnpm exec playwright test e2e/journeys/harness-self-check.spec.ts --project=phone --project=desktop
      - id: journeys
        if: \${{ !cancelled() }}
        run: pnpm exec playwright test e2e/journeys/ --grep-invert @harness --project=phone --project=desktop
  journeys-ai-on:
    if: \${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}
    environment: e2e-ai-on
    runs-on: ubuntu-latest
    steps:
      - run: pnpm exec playwright test e2e/release0-live.spec.ts
`;

const VALID_CI_FIXTURE = `
name: CI
jobs:
  e2e-mocked:
    runs-on: ubuntu-latest
    steps:
      - name: Run Playwright E2E
        run: pnpm --filter web exec playwright test e2e/a.spec.ts e2e/b.spec.ts --project=chromium
  ci-verdict:
    needs: [e2e-mocked]
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`;

test('P287-R2-1: journeys-ai-on paid-provider guard rejects ||, !, duplicate keys, rogue ai-on jobs, and non-boolean/default-true ai_on input', () => {
  assert.deepEqual(validateE2eLiveWorkflow(VALID_LIVE_FIXTURE), []);

  const cases = [
    [
      'true || (...) bypass',
      VALID_LIVE_FIXTURE.replace(
        "if: ${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}",
        "if: ${{ true || (github.event_name == 'workflow_dispatch' && inputs.ai_on) }}",
      ),
    ],
    [
      'negated !(...) bypass',
      VALID_LIVE_FIXTURE.replace(
        "if: ${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}",
        "if: ${{ !(github.event_name == 'workflow_dispatch' && inputs.ai_on) }}",
      ),
    ],
    [
      'logical OR bypass',
      VALID_LIVE_FIXTURE.replace(
        "if: ${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}",
        "if: ${{ github.event_name == 'workflow_dispatch' || inputs.ai_on }}",
      ),
    ],
    [
      'duplicate if key',
      VALID_LIVE_FIXTURE.replace(
        "if: ${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}",
        "if: ${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}\n    if: true",
      ),
    ],
    [
      'duplicate journeys-ai-on job',
      `${VALID_LIVE_FIXTURE}  journeys-ai-on:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo paid\n`,
    ],
    [
      'rogue second job touching e2e-ai-on / secrets',
      `${VALID_LIVE_FIXTURE}  journeys-ai-on-2:\n    runs-on: ubuntu-latest\n    environment: e2e-ai-on\n    steps:\n      - env:\n          OPENAI_API_KEY: \${{ secrets.E2E_AI_ON_OPENAI_API_KEY }}\n        run: echo paid\n`,
    ],
    [
      'ai_on input type string instead of boolean',
      VALID_LIVE_FIXTURE.replace('type: boolean', 'type: string'),
    ],
    [
      'ai_on input default true',
      VALID_LIVE_FIXTURE.replace('default: false', 'default: true'),
    ],
  ];

  for (const [label, yaml] of cases) {
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected violation for paid-AI bypass: ${label}`);
  }
});

test('P287-R2-2: workflow spec extraction ignores step names/echo/disabled steps and rejects continue-on-error and shell swallowing', () => {
  // Valid fixture extracts a.spec.ts and b.spec.ts
  const baseParsed = parseMockedWorkflowSpecs(VALID_CI_FIXTURE);
  assert.deepEqual([...baseParsed].sort(), ['a.spec.ts', 'b.spec.ts']);

  // Step name / echo / if: false / continue-on-error / || true / --list must NOT credit specs
  const mockedBypassCases = [
    [
      'step name mention only',
      VALID_CI_FIXTURE.replace(
        'run: pnpm --filter web exec playwright test e2e/a.spec.ts e2e/b.spec.ts --project=chromium',
        'run: echo done',
      ).replace('name: Run Playwright E2E', 'name: playwright test e2e/a.spec.ts e2e/b.spec.ts'),
    ],
    [
      'echo playwright test',
      VALID_CI_FIXTURE.replace(
        'run: pnpm --filter web exec playwright test e2e/a.spec.ts e2e/b.spec.ts --project=chromium',
        'run: echo "playwright test e2e/a.spec.ts e2e/b.spec.ts"',
      ),
    ],
    [
      'step if: false',
      VALID_CI_FIXTURE.replace(
        '      - name: Run Playwright E2E',
        '      - name: Run Playwright E2E\n        if: false',
      ),
    ],
    [
      'step continue-on-error: true',
      VALID_CI_FIXTURE.replace(
        '      - name: Run Playwright E2E',
        '      - name: Run Playwright E2E\n        continue-on-error: true',
      ),
    ],
    [
      'job continue-on-error: true',
      VALID_CI_FIXTURE.replace('  e2e-mocked:\n', '  e2e-mocked:\n    continue-on-error: true\n'),
    ],
    [
      'shell || true swallowing',
      VALID_CI_FIXTURE.replace(
        '--project=chromium',
        '--project=chromium || true',
      ),
    ],
    [
      'playwright --list dry run',
      VALID_CI_FIXTURE.replace('--project=chromium', '--project=chromium --list'),
    ],
    [
      'playwright --pass-with-no-tests',
      VALID_CI_FIXTURE.replace('--project=chromium', '--project=chromium --pass-with-no-tests'),
    ],
  ];

  for (const [label, yaml] of mockedBypassCases) {
    const specs = parseMockedWorkflowSpecs(yaml);
    assert.equal(specs.size, 0, `expected 0 credited specs for e2e-mocked bypass (${label}), got: ${[...specs].join(', ')}`);
  }

  // e2e-live.yml bypasses
  const liveBypassCases = [
    [
      'sequence-item continue-on-error',
      VALID_LIVE_FIXTURE.replace('      - id: journeys', '      - continue-on-error: true\n        id: journeys'),
    ],
    [
      'quoted continue-on-error',
      VALID_LIVE_FIXTURE.replace('      - id: journeys', '      - id: journeys\n        "continue-on-error": true'),
    ],
    [
      'flow-mapping continue-on-error',
      VALID_LIVE_FIXTURE.replace(
        '      - id: journeys\n        if: ${{ !cancelled() }}\n        run: pnpm exec playwright test e2e/journeys/ --grep-invert @harness --project=phone --project=desktop',
        '      - { id: journeys, continue-on-error: true, run: "pnpm exec playwright test e2e/journeys/ --grep-invert @harness" }',
      ),
    ],
    [
      'journeys job-level if: false',
      VALID_LIVE_FIXTURE.replace('  journeys:\n', '  journeys:\n    if: false\n'),
    ],
    [
      'echo in journeys run',
      VALID_LIVE_FIXTURE.replace(
        'run: pnpm exec playwright test e2e/journeys/ --grep-invert @harness --project=phone --project=desktop',
        'run: echo "playwright test e2e/journeys/ --grep-invert @harness"',
      ),
    ],
    [
      '|| true in release0-live',
      VALID_LIVE_FIXTURE.replace(
        'run: pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop',
        'run: pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop || true',
      ),
    ],
  ];

  for (const [label, yaml] of liveBypassCases) {
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected violation for e2e-live bypass: ${label}`);
  }
});

test('P287-R2-3: e2e-live.yml rejects !main/paths/invalid cron and isolates concurrency group by github.event_name', () => {
  const triggerCases = [
    ['!main branch negation', VALID_LIVE_FIXTURE.replace('branches: [main]', 'branches: ["!main"]')],
    ['not-main branch', VALID_LIVE_FIXTURE.replace('branches: [main]', 'branches: [not-main]')],
    ['push paths filter', VALID_LIVE_FIXTURE.replace('branches: [main]', 'branches: [main]\n    paths: [never.txt]')],
    ['push paths-ignore filter', VALID_LIVE_FIXTURE.replace('branches: [main]', 'branches: [main]\n    paths-ignore: ["**"]')],
    ['push branches-ignore', VALID_LIVE_FIXTURE.replace('branches: [main]', 'branches: [main]\n    branches-ignore: [main]')],
    ['invalid cron expression', VALID_LIVE_FIXTURE.replace("cron: '0 6 * * *'", "cron: 'invalid'")],
    [
      'shared concurrency group without event_name',
      VALID_LIVE_FIXTURE.replace(
        'group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}',
        'group: ${{ github.workflow }}-${{ github.ref }}',
      ),
    ],
  ];

  for (const [label, yaml] of triggerCases) {
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected violation for e2e-live trigger/concurrency bypass: ${label}`);
  }

  // Real workflow checks
  const liveDoc = parseYaml(LIVE_YAML);
  assert.match(
    String(liveDoc.concurrency?.group ?? ''),
    /github\.event_name/,
    'real e2e-live.yml concurrency.group must include github.event_name so push cannot cancel schedule or manual runs',
  );
  assert.match(
    String(liveDoc.jobs?.['journeys-ai-on']?.if ?? ''),
    /inputs\.ai_on\s*==\s*true/,
    'real e2e-live.yml journeys-ai-on should explicitly assert inputs.ai_on == true',
  );
});

test('P287-R2-4: nested journeys/sub/*.spec.ts is not credited as covered, mocked/live overlap and traversal exemptions fail, and symlinks fail closed', () => {
  const diskWithNested = ['release0-live.spec.ts', 'journeys/a-start.spec.ts', 'journeys/sub/hidden.spec.ts'];
  const liveCovered = parseLiveWorkflowSpecs(VALID_LIVE_FIXTURE, diskWithNested);
  assert.equal(liveCovered.has('journeys/a-start.spec.ts'), true);
  assert.equal(
    liveCovered.has('journeys/sub/hidden.spec.ts'),
    false,
    'nested journeys/sub/*.spec.ts is not matched by JOURNEY_TEST_MATCH and must NOT be credited',
  );

  // Overlap between mockedSpecs and liveSpecs must fail
  const overlapRes = evaluatePlaywrightCensus({
    diskSpecs: ['release0-live.spec.ts'],
    mockedSpecs: new Set(['release0-live.spec.ts']),
    liveSpecs: new Set(['release0-live.spec.ts']),
    exemptionDoc: { exemptions: [] },
  });
  assert.equal(overlapRes.ok, false);
  assert.ok(overlapRes.violations.some((v) => /both e2e-mocked and e2e-live/i.test(v)));

  // Non-normalized / traversal exemption path must fail explicitly
  const traversalRes = evaluatePlaywrightCensus({
    diskSpecs: ['a.spec.ts'],
    mockedSpecs: new Set(['a.spec.ts']),
    liveSpecs: new Set(),
    exemptionDoc: {
      exemptions: [
        { spec: '../escape.spec.ts', category: 'live-sweep', packet: 'P287', reason: 'invalid traversal path' },
      ],
    },
  });
  assert.equal(traversalRes.ok, false);
  assert.ok(traversalRes.violations.some((v) => /canonical|normalized|traversal/i.test(v)));

  // Symlink inside e2e dir must fail closed (throw or not silently pass)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p287-symlink-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'real.spec.ts'), '');
    fs.symlinkSync(path.join(tmpDir, 'real.spec.ts'), path.join(tmpDir, 'linked.spec.ts'));
    assert.throws(
      () => listDiskPlaywrightSpecs(tmpDir),
      /symlink/i,
      'listDiskPlaywrightSpecs must fail closed on symlinks under e2e/',
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P287-R2-5: live ci-cd.yml structurally wires census + verdict and ledger-sizes.mjs enforces direction shrink', () => {
  const ciDoc = parseYaml(CI_YAML);
  const ltcSteps = ciDoc.jobs?.['lint-and-typecheck']?.steps ?? [];
  const censusStep = ltcSteps.find(
    (s) => typeof s.run === 'string' && /\bnode\s+scripts\/ci\/playwright-spec-census\.mjs\b/.test(s.run),
  );
  assert.ok(censusStep, 'lint-and-typecheck must have an active step running node scripts/ci/playwright-spec-census.mjs');
  assert.equal(censusStep['continue-on-error'] ?? false, false);
  assert.equal(censusStep.if, undefined);

  const verdictNeeds = ciDoc.jobs?.['ci-verdict']?.needs ?? [];
  assert.ok(Array.isArray(verdictNeeds) && verdictNeeds.includes('e2e-mocked'), 'ci-verdict.needs must include e2e-mocked');

  // Verify direction: 'shrink' on ci.playwright_spec_exemptions in ledger-sizes.mjs
  assert.match(
    LEDGER_SIZES_SRC,
    /name:\s*'ci\.playwright_spec_exemptions'[\s\S]*?direction:\s*'shrink'/,
    'ledger-sizes.mjs must register ci.playwright_spec_exemptions with direction: shrink',
  );

  // Live census passes cleanly
  const res = runPlaywrightCensus(REPO_ROOT);
  assert.equal(res.ok, true, `unexpected violations:\n${res.violations.join('\n')}`);
});
