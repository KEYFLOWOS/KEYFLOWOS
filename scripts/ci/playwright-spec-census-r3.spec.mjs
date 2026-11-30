import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  evaluatePlaywrightCensus,
  listDiskPlaywrightSpecs,
  parseMockedWorkflowSpecs,
  validateE2eLiveWorkflow,
} from './playwright-spec-census.mjs';

const VALID_LIVE = `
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
        run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop
      - id: harness
        if: \${{ !cancelled() }}
        run: cd apps/web && pnpm exec playwright test e2e/journeys/harness-self-check.spec.ts --project=phone --project=desktop
      - id: journeys
        if: \${{ !cancelled() }}
        run: cd apps/web && pnpm exec playwright test e2e/journeys/ --grep-invert @harness --project=phone --project=desktop
  journeys-ai-on:
    if: \${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}
    environment: e2e-ai-on
    runs-on: ubuntu-latest
    steps:
      - run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts
`;

const makeMockedCi = (runBlock) => `
name: CI
jobs:
  e2e-mocked:
    runs-on: ubuntu-latest
    steps:
      - name: Run Playwright E2E
        run: |
${runBlock
  .split('\n')
  .map((l) => `          ${l}`)
  .join('\n')}
  ci-verdict:
    needs: [e2e-mocked]
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`;

test('P287-R3-1: rejects all shell swallowing, backgrounding, pipes, set +e, heredocs, dead code, and mid-token single-quote # tricks', () => {
  const bypassRuns = [
    ['|| echo ok', 'pnpm exec playwright test e2e/a.spec.ts || echo ok'],
    ['|| /bin/true', 'pnpm exec playwright test e2e/a.spec.ts || /bin/true'],
    ['set +e + ; true', 'set +e; cd apps/web && pnpm exec playwright test e2e/a.spec.ts; true'],
    ['plain ; true', 'pnpm exec playwright test e2e/a.spec.ts; true'],
    ['background &', 'pnpm exec playwright test e2e/a.spec.ts &'],
    ['| head -n 50', 'pnpm exec playwright test e2e/a.spec.ts | head -n 50'],
    ['|& cat', 'pnpm exec playwright test e2e/a.spec.ts |& cat'],
    ['commented set -o pipefail + | cat', '# set -o pipefail\npnpm exec playwright test e2e/a.spec.ts | cat'],
    ['if false; then ... fi', 'if false; then\n  pnpm exec playwright test e2e/a.spec.ts\nfi'],
    ['exit 0 before playwright', 'exit 0\npnpm exec playwright test e2e/a.spec.ts'],
    ['true || playwright', 'true || pnpm exec playwright test e2e/a.spec.ts'],
    ['heredoc <<EOF', 'cat <<EOF\npnpm exec playwright test e2e/a.spec.ts\nEOF'],
    ['unused function def', 'never_called() {\n  pnpm exec playwright test e2e/a.spec.ts\n}'],
    ['mid-token single quote # hiding || true', "pnpm exec playwright test e2e/a.spec.ts --grep='foo # bar' || true"],
  ];

  for (const [label, run] of bypassRuns) {
    const specs = parseMockedWorkflowSpecs(makeMockedCi(run));
    assert.equal(specs.size, 0, `expected 0 credited specs for shell bypass (${label}), got: ${[...specs].join(', ')}`);
  }
});

test('P287-R3-2: rejects zero-test Playwright flags (--help/--version/--grep/-g/--only-changed) and flag-value spec spoofing', () => {
  const flagBypassRuns = [
    ['--help', 'pnpm exec playwright test e2e/a.spec.ts --help'],
    ['-h', 'pnpm exec playwright test e2e/a.spec.ts -h'],
    ['--version', 'pnpm exec playwright test e2e/a.spec.ts --version'],
    ['-v', 'pnpm exec playwright test e2e/a.spec.ts -v'],
    ['-g NONE', 'pnpm exec playwright test e2e/a.spec.ts -g NONE'],
    ['--grep=^$', 'pnpm exec playwright test e2e/a.spec.ts --grep=^$'],
    ['--only-changed', 'pnpm exec playwright test e2e/a.spec.ts --only-changed'],
    ['--test-ignore=.*', 'pnpm exec playwright test e2e/a.spec.ts --test-ignore=.*'],
    ['arbitrary --grep-invert in mocked', 'pnpm exec playwright test e2e/a.spec.ts --grep-invert .*'],
  ];

  for (const [label, run] of flagBypassRuns) {
    const specs = parseMockedWorkflowSpecs(makeMockedCi(run));
    assert.equal(specs.size, 0, `expected 0 credited specs for flag bypass (${label}), got: ${[...specs].join(', ')}`);
  }

  // Flag-value spoofing: --output e2e/a.spec.ts e2e/b.spec.ts must credit ONLY b.spec.ts, never a.spec.ts
  const spoofed = parseMockedWorkflowSpecs(makeMockedCi('pnpm exec playwright test --output e2e/a.spec.ts e2e/b.spec.ts'));
  assert.deepEqual([...spoofed], ['b.spec.ts'], 'option value after --output must never be credited as a spec');

  // In e2e-live.yml, mutating --grep-invert @harness to --grep @harness must fail
  const grepLive = VALID_LIVE.replace('--grep-invert @harness', '--grep @harness');
  assert.ok(validateE2eLiveWorkflow(grepLive).length > 0, 'mutating --grep-invert @harness to --grep @harness must fail');
});

test('P287-R3-3: enforces strict paid-AI secrets/environment guards, YAML 1.2 strictPlainComments, and concurrency.group expressions', () => {
  const cases = [
    [
      'bracket secrets["OPENAI_API_KEY"] on rogue job',
      `${VALID_LIVE}  rogue:\n    runs-on: ubuntu-latest\n    steps:\n      - env:\n          K: \${{ secrets['OPENAI_API_KEY'] }}\n        run: echo hi\n`,
    ],
    [
      'toJSON(secrets) on rogue job',
      `${VALID_LIVE}  rogue:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo \${{ toJSON(secrets) }}\n`,
    ],
    [
      'rogue job with environment: prod-ai',
      `${VALID_LIVE}  rogue:\n    runs-on: ubuntu-latest\n    environment: prod-ai\n    steps:\n      - run: echo hi\n`,
    ],
    [
      'journeys-ai-on missing environment: e2e-ai-on',
      VALID_LIVE.replace('    environment: e2e-ai-on\n', ''),
    ],
    [
      'YAML 1.2 plain-scalar quote comment polyglot in concurrency.group',
      VALID_LIVE.replace(
        'group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}',
        'group: e2e-live-" # " ${{ github.event_name }}',
      ),
    ],
    [
      'literal static-github.event_name without ${{ }}',
      VALID_LIVE.replace(
        'group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}',
        'group: static-github.event_name',
      ),
    ],
    [
      'job-level concurrency override without github.event_name',
      VALID_LIVE.replace(
        '  journeys:\n',
        '  journeys:\n    concurrency:\n      group: shared\n      cancel-in-progress: true\n',
      ),
    ],
  ];

  for (const [label, yaml] of cases) {
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected violation for: ${label}`);
  }
});

test('P287-R3-4: rejects wildcard ! branch negation, invalid cron bounds/Feb 31, empty strategy.matrix, missing liveSpecs on disk, and symlinked root e2eDir', () => {
  const cases = [
    ['wildcard !* branch negation', VALID_LIVE.replace('branches: [main]', "branches: [main, '!*']")],
    ['prefix !m* branch negation', VALID_LIVE.replace('branches: [main]', "branches: [main, '!m*']")],
    ['dash-only cron', VALID_LIVE.replace("cron: '0 6 * * *'", "cron: '- - - - -'")],
    ['out-of-bounds cron 99', VALID_LIVE.replace("cron: '0 6 * * *'", "cron: '99 99 99 99 99'")],
    ['impossible date Feb 31', VALID_LIVE.replace("cron: '0 6 * * *'", "cron: '0 0 31 2 *'")],
    [
      'empty strategy.matrix on journeys',
      VALID_LIVE.replace('  journeys:\n', '  journeys:\n    strategy:\n      matrix:\n        variant: []\n'),
    ],
  ];

  for (const [label, yaml] of cases) {
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected violation for: ${label}`);
  }

  // Empty strategy.matrix on e2e-mocked
  const emptyMockedMatrix = makeMockedCi('pnpm exec playwright test e2e/a.spec.ts').replace(
    '  e2e-mocked:\n',
    '  e2e-mocked:\n    strategy:\n      matrix:\n        shard: []\n',
  );
  assert.equal(parseMockedWorkflowSpecs(emptyMockedMatrix).size, 0, 'empty strategy.matrix on e2e-mocked must credit 0 specs');

  // Non-existent liveSpec must fail evaluatePlaywrightCensus
  const ghostLive = evaluatePlaywrightCensus({
    diskSpecs: ['a.spec.ts'],
    mockedSpecs: new Set(['a.spec.ts']),
    liveSpecs: new Set(['nonexistent-ghost.spec.ts']),
    exemptionDoc: { exemptions: [] },
  });
  assert.equal(ghostLive.ok, false);
  assert.ok(ghostLive.violations.some((v) => /nonexistent-ghost\.spec\.ts/.test(v)));

  // Symlinked root e2eDir must fail closed
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'p287-rootsym-'));
  try {
    const realDir = path.join(tmpBase, 'real-e2e');
    const symDir = path.join(tmpBase, 'sym-e2e');
    fs.mkdirSync(realDir);
    fs.writeFileSync(path.join(realDir, 'a.spec.ts'), '');
    fs.symlinkSync(realDir, symDir);
    assert.throws(() => listDiskPlaywrightSpecs(symDir), /symlink/i);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});
