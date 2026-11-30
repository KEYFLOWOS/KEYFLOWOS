import test from 'node:test';
import assert from 'node:assert/strict';

import {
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

const makeMockedCi = (runBlock, extraStep = '', extraJob = '') => `
name: CI
jobs:
  e2e-mocked:
    runs-on: ubuntu-latest
${extraJob}    steps:
      - name: Run Playwright E2E
${extraStep}        run: |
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

test('P287-R4-1: strict linear Playwright shell allowlist rejects set +eo, subshells, brace groups, false &&, trap, exec, and custom shell overrides', () => {
  const cases = [
    ['set +eo pipefail', makeMockedCi('set +eo pipefail\npnpm exec playwright test e2e/a.spec.ts\necho ok')],
    ['subshell || true', makeMockedCi('(\n  pnpm exec playwright test e2e/a.spec.ts\n) || true')],
    ['brace group || true', makeMockedCi('{\n  pnpm exec playwright test e2e/a.spec.ts\n} || true')],
    ['false && short-circuit', makeMockedCi('false && pnpm exec playwright test e2e/a.spec.ts\necho done')],
    ['trap exit 0', makeMockedCi('trap "exit 0" EXIT\npnpm exec playwright test e2e/a.spec.ts')],
    ['exec true', makeMockedCi('exec true\npnpm exec playwright test e2e/a.spec.ts')],
    ['subshell function body', makeMockedCi('f() (\n  pnpm exec playwright test e2e/a.spec.ts\n)\necho ok')],
    ['and-or chain || true', makeMockedCi('pnpm exec playwright test e2e/a.spec.ts && echo ok || true')],
    ['custom step shell: echo {0}', makeMockedCi('pnpm exec playwright test e2e/a.spec.ts', '        shell: echo {0}\n')],
    ['custom job defaults.run.shell: bash {0}', makeMockedCi('pnpm exec playwright test e2e/a.spec.ts', '', '    defaults:\n      run:\n        shell: bash {0}\n')],
  ];

  for (const [label, yaml] of cases) {
    const specs = parseMockedWorkflowSpecs(yaml);
    assert.equal(specs.size, 0, `expected 0 credited specs for shell bypass (${label}), got: ${[...specs].join(', ')}`);
  }
});

test('P287-R4-2: strict Playwright CLI flag allowlist rejects -V, combined -xh/-uh, -gNONE, --shard, --test-list, --config, --repeat-each, --last-failed, and --browser spoofing', () => {
  const cases = [
    ['-V version flag', 'pnpm exec playwright test e2e/a.spec.ts -V'],
    ['combined -xh', 'pnpm exec playwright test e2e/a.spec.ts -xh'],
    ['combined -uh', 'pnpm exec playwright test e2e/a.spec.ts -uh'],
    ['attached -gNONE', 'pnpm exec playwright test e2e/a.spec.ts -gNONE'],
    ['--shard=2/2', 'pnpm exec playwright test e2e/a.spec.ts --shard=2/2'],
    ['--test-list', 'pnpm exec playwright test e2e/a.spec.ts --test-list empty.txt'],
    ['--config /dev/null', 'pnpm exec playwright test e2e/a.spec.ts --config /dev/null'],
    ['--repeat-each=0', 'pnpm exec playwright test e2e/a.spec.ts --repeat-each=0'],
    ['--last-failed', 'pnpm exec playwright test e2e/a.spec.ts --last-failed'],
    ['--browser e2e/a.spec.ts spoof', 'pnpm exec playwright test --browser e2e/a.spec.ts e2e/b.spec.ts'],
  ];

  for (const [label, run] of cases) {
    const specs = parseMockedWorkflowSpecs(makeMockedCi(run));
    assert.equal(specs.size, 0, `expected 0 credited specs for CLI flag bypass (${label}), got: ${[...specs].join(', ')}`);
  }
});

test('P287-R4-3: concurrency.group requires exact standalone ${{ github.event_name }} interpolation token', () => {
  const cases = [
    ['string literal inside ${{ }}', "group: ${{ 'github.event_name' }}"],
    ['constant || github.event_name', "group: ${{ 'static' || github.event_name }}"],
    ['boolean comparison', "group: ${{ github.event_name == 'never' }}"],
    ['format constant', "group: ${{ format('static', github.event_name) }}"],
  ];

  for (const [label, replacement] of cases) {
    const yaml = VALID_LIVE.replace(
      'group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}',
      replacement,
    );
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected concurrency violation for: ${label}`);
  }
});

test('P287-R4-4: strategy.matrix.exclude cannot silently empty e2e-mocked or e2e-live journeys', () => {
  const mockedExcluded = makeMockedCi(
    'pnpm exec playwright test e2e/a.spec.ts',
    '',
    '    strategy:\n      matrix:\n        shard: [1]\n        exclude:\n          - shard: 1\n',
  );
  assert.equal(parseMockedWorkflowSpecs(mockedExcluded).size, 0, 'strategy.matrix.exclude must fail closed on e2e-mocked');

  const liveExcluded = VALID_LIVE.replace(
    '  journeys:\n',
    '  journeys:\n    strategy:\n      matrix:\n        variant: [ai-disabled]\n        exclude:\n          - variant: ai-disabled\n',
  );
  assert.ok(validateE2eLiveWorkflow(liveExcluded).length > 0, 'strategy.matrix.exclude must fail closed on e2e-live journeys');
});
