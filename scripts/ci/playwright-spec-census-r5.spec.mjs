import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseLiveWorkflowSpecs,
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
      - run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop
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

test('P287-R5-1: rejects GitHub Actions ${{ }} template injection inside comments and single quotes in Playwright steps', () => {
  const commentInjection = makeMockedCi(
    '# ${{ env.BYPASS }}\ncd apps/web && pnpm exec playwright test e2e/a.spec.ts --project=chromium',
  );
  assert.equal(parseMockedWorkflowSpecs(commentInjection).size, 0, '${{ in comment must fail closed');

  const quoteInjection = makeMockedCi(
    "cd '${{ env.BYPASS }}' && pnpm exec playwright test e2e/a.spec.ts --project=chromium",
  );
  assert.equal(parseMockedWorkflowSpecs(quoteInjection).size, 0, '${{ in single quotes must fail closed');
});

test('P287-R5-2: top-level ${{ }} lexer rejects nested "${{ github.event_name }}" inside outer string literals', () => {
  const nestedCases = [
    ["constant || nested token", "group: ${{ 'static' || '${{ github.event_name }}' }}"],
    ["format with nested token", "group: ${{ format('static', '${{ github.event_name }}') }}"],
    ["unclosed ${{ expression", "group: ${{ github.workflow }-${{ github.event_name }}"],
  ];
  for (const [label, repl] of nestedCases) {
    const yaml = VALID_LIVE.replace(
      'group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}',
      repl,
    );
    const violations = validateE2eLiveWorkflow(yaml);
    assert.ok(violations.length > 0, `expected concurrency violation for: ${label}`);
  }
});

test('P287-R5-3: rejects unmatched pnpm --filter, multiple filters, and path-prefixed /tmp/playwright binary', () => {
  const cases = [
    ['nonexistent pnpm filter', 'pnpm --filter nonexistent-pkg exec playwright test e2e/a.spec.ts --project=chromium'],
    ['duplicate pnpm filters', 'pnpm --filter web --filter !web exec playwright test e2e/a.spec.ts --project=chromium'],
    ['arbitrary /tmp/playwright binary', '/tmp/playwright test e2e/a.spec.ts --project=chromium'],
  ];
  for (const [label, run] of cases) {
    assert.equal(parseMockedWorkflowSpecs(makeMockedCi(run)).size, 0, `expected 0 specs for: ${label}`);
  }
});

test('P287-R5-4: enforces --project=phone + --project=desktop on e2e-live journeys and rejects --project=chromium bypass', () => {
  const chromiumLive = `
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
      - id: all
        run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts e2e/journeys/harness-self-check.spec.ts e2e/journeys/ --project=chromium
  journeys-ai-on:
    if: \${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}
    environment: e2e-ai-on
    runs-on: ubuntu-latest
    steps:
      - run: cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts --project=phone --project=desktop
`;
  assert.ok(
    validateE2eLiveWorkflow(chromiumLive).length > 0,
    'e2e-live journeys using --project=chromium must fail validation',
  );
  const credited = parseLiveWorkflowSpecs(chromiumLive, ['release0-live.spec.ts', 'journeys/a-start.spec.ts']);
  assert.equal(credited.size, 0, 'e2e-live journeys using --project=chromium must credit 0 specs');

  // e2e-mocked must reject non-chromium projects
  const phoneMocked = makeMockedCi('cd apps/web && pnpm exec playwright test e2e/a.spec.ts --project=phone');
  assert.equal(parseMockedWorkflowSpecs(phoneMocked).size, 0, 'e2e-mocked with --project=phone must credit 0 specs');
});

test('P287-R5-5: rejects inline VAR=val prefixes (E2E_LIVE=1, NODE_OPTIONS) and E2E_LIVE=1 in e2e-mocked env', () => {
  const inlineEnv = makeMockedCi('cd apps/web && E2E_LIVE=1 pnpm exec playwright test e2e/a.spec.ts --project=chromium');
  assert.equal(parseMockedWorkflowSpecs(inlineEnv).size, 0, 'inline E2E_LIVE=1 must credit 0 specs');

  const nodeOpts = makeMockedCi('cd apps/web && NODE_OPTIONS=--require=/tmp/x pnpm exec playwright test e2e/a.spec.ts --project=chromium');
  assert.equal(parseMockedWorkflowSpecs(nodeOpts).size, 0, 'inline NODE_OPTIONS must credit 0 specs');

  const jobEnvLive = makeMockedCi(
    'cd apps/web && pnpm exec playwright test e2e/a.spec.ts --project=chromium',
    '',
    '    env:\n      E2E_LIVE: "1"\n',
  );
  assert.equal(parseMockedWorkflowSpecs(jobEnvLive).size, 0, 'job-level env E2E_LIVE=1 on e2e-mocked must credit 0 specs');

  const stepEnvLive = makeMockedCi(
    'cd apps/web && pnpm exec playwright test e2e/a.spec.ts --project=chromium',
    '        env:\n          E2E_LIVE: "1"\n',
  );
  assert.equal(parseMockedWorkflowSpecs(stepEnvLive).size, 0, 'step-level env E2E_LIVE=1 on e2e-mocked must credit 0 specs');
});
