// JOURNEY-STEP-CENSUS (RND-D-V1-JOURNEYS guard G1, closes FU-L-029).
// JSC-01..09 pin the census script on fixtures; JSC-10 is the guard itself: the committed census must agree with
// the journey specs, the plan and the file-to-route map (rules 1 to 4, rules 2 to 4 as ratchets); JSC-11 pins the
// per-step report the journeys step now writes and uploads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CENSUS_PATH,
  ROUTE_MAP_PATH,
  JOURNEYS_DIR,
  parseStepId,
  journeyOf,
  scanJourneySource,
  resultsFromPlaywrightJson,
  resultsFromListLog,
  recordRun,
  syncCensus,
} from '../journey-census-lib.mjs';
import { routesOfFile, routeCovers, censusErrors, censusViolations, measureCensus, rulingIdsFrom } from '../journey-census.mjs';
import { PLAN_PATH, BUILD_MAP_PATH } from '../lib.mjs';
import { playwrightReportProblems, listLogProblems, runProblems, stateFromResults, REQUIRED_VARIANTS } from '../journey-census-lib.mjs';
import { LEDGERS, measure } from '../../os/ledger-sizes.mjs';
import { compare } from '../../ci/gate-ledger-monotonic.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const FIX = join(HERE, 'fixtures', 'journey-census');
const fixture = (f) => readFileSync(join(FIX, f), 'utf8');

const ROUTE_MAP = {
  app_router: { root: 'apps/web/src/app', non_route_dirs: ['components', '__tests__', 'hooks', 'lib'] },
  entries: [{ files: 'apps/web/next.config.ts', routes: ['*'], why: 'headers() for every route' }],
};

test('JSC-01: step ids and journey letters', () => {
  assert.equal(parseStepId('A1 Start free'), 'A1');
  assert.equal(parseStepId('E8a the customer says'), 'E8a');
  assert.equal(parseStepId('C-WA1 a pasted message'), 'C-WA1');
  assert.equal(parseStepId('AK-01: a real Escape'), 'AK-01');
  assert.equal(parseStepId('H4b the receipt'), 'H4b');
  assert.equal(parseStepId('a fresh owner opens Today'), null);
  assert.equal(parseStepId('BUG-037 is not a step'), null);
  assert.equal(journeyOf('cd-whatsapp-capture.spec.ts', 'D-WA1'), 'D');
  assert.equal(journeyOf('accountant-box-keys.spec.ts', 'AK-01'), 'H');
  assert.equal(journeyOf('sweep-public-booking-methods.spec.ts', null), 'F');
  assert.equal(journeyOf('smoke.spec.ts', null), null);
});

test('JSC-02: the source scan finds each test, its line, tags, templated title and goto() surfaces', () => {
  const tests = scanJourneySource('b-catalog.spec.ts', fixture('sample-journey.spec.ts.txt'));
  assert.equal(tests.length, 4);
  const [b1, b2, e8, plain] = tests;
  assert.deepEqual(
    { title: b1.title, line: b1.line, tags: b1.tags, surfaces: b1.surfaces },
    { title: 'B1 Sales > Products > New creates a product', line: 8, tags: [], surfaces: ['/app/commerce/products', '/book/<param>'] },
  );
  assert.deepEqual(b2.tags, ['@staging']);
  assert.deepEqual(b2.surfaces, [], 'an API request is not a surface');
  assert.equal(e8.title, null);
  assert.equal(e8.title_prefix, 'E8');
  assert.deepEqual(e8.surfaces, ['/app/crm/contacts/<param>/overview']);
  assert.deepEqual(plain.tags, ['@ai-on', '@scheduler']);
  assert.equal(plain.line, 23);
});

test('JSC-03: per-step results from a Playwright JSON report; a flaky test counts as failed', () => {
  const rs = resultsFromPlaywrightJson(JSON.parse(fixture('playwright-report.json')), 'ai-disabled');
  assert.deepEqual(
    rs.map((r) => `${r.file}|${r.title}|${r.project}|${r.outcome}`),
    [
      'b-catalog.spec.ts|B1 Sales > Products > New creates a product|phone|failed',
      'b-catalog.spec.ts|B1 Sales > Products > New creates a product|desktop|passed',
      'b-catalog.spec.ts|B2 a staging-only leg|phone|skipped',
      'b-catalog.spec.ts|B2 a staging-only leg|desktop|skipped',
      'b-catalog.spec.ts|B3 flaky once|phone|failed',
    ],
  );
  assert.ok(rs.every((r) => r.variant === 'ai-disabled'));
  assert.throws(() => resultsFromPlaywrightJson({ suites: [{ specs: [{ title: 'x', tests: [{ status: 'odd' }] }] }] }, 'v'), /unknown Playwright test status/);
});

test('JSC-04: per-step results from the list reporter lines of a job log; the failure summary is not a result', () => {
  const rs = resultsFromListLog(fixture('list-log.txt'), 'key-disabled');
  assert.deepEqual(
    rs.map((r) => `${r.file}|${r.title}|${r.project}|${r.outcome}`),
    [
      "a-start-business.spec.ts|A1 'Start free' on /pricing carries the plan|phone|passed",
      'a-start-business.spec.ts|A4 the answer is saved|phone|passed',
      'a-start-business.spec.ts|A2 sign-up against staging|phone|skipped',
      'b-catalog.spec.ts|B2 Schedule > Services > New creates a service|desktop|failed',
      'sweep-public-booking-methods.spec.ts|a TTD business: Cash only|desktop|passed',
    ],
  );
  // In a GitHub job log only the journeys step counts: Release 0 and the harness self-check run in steps of their own.
  const log = [
    '2026-12-02T20:18:36Z ##[group]Run cd apps/web && pnpm exec playwright test e2e/release0-live.spec.ts --project=phone',
    '2026-12-02T20:19:00Z   ✘    1 [phone] › e2e/release0-live.spec.ts:80:5 › Release 0 › the journey (50s)',
    '2026-12-02T20:19:37Z ##[group]Run cd apps/web && pnpm exec playwright test e2e/journeys/harness-self-check.spec.ts --project=phone',
    '2026-12-02T20:19:40Z   ✓    1 [phone] › e2e/journeys/harness-self-check.spec.ts:70:3 › journey harness self-check › is raised (1s)',
    '2026-12-02T20:19:51Z ##[group]Run cd apps/web && pnpm exec playwright test e2e/journeys/ --grep-invert @harness --project=phone --project=desktop',
    '2026-12-02T20:20:00Z   ✓    1 [phone] › e2e/journeys/a-start-business.spec.ts:166:7 › journey A: start the business › A1 x (2.5s)',
    '2026-12-02T20:47:10Z ##[group]Run {',
  ].join('\n');
  assert.deepEqual(resultsFromListLog(log, 'v').map((r) => r.title), ['A1 x']);
});

const row = (file, title, extra = {}) => ({ id: parseStepId(title), file, title, tags: [], owners: [], proposed_owners: [], surfaces: [], state_on_main: 'unrecorded', launch_covered: false, ...extra });

test('JSC-05: recording a run: red anywhere is red, green where it ran, tagged or not-run otherwise', () => {
  const census = {
    rows: [
      row('b.spec.ts', 'B1 x'),
      row('b.spec.ts', 'B2 y'),
      row('b.spec.ts', 'B3 z', { tags: ['@staging'] }),
      row('b.spec.ts', 'B4 w'),
      row('b.spec.ts', 'B5 v'),
    ],
  };
  const results = [
    { file: 'b.spec.ts', title: 'B1 x', project: 'phone', variant: 'ai-disabled', outcome: 'passed' },
    { file: 'b.spec.ts', title: 'B1 x', project: 'phone', variant: 'key-disabled', outcome: 'failed' },
    { file: 'b.spec.ts', title: 'B2 y', project: 'phone', variant: 'ai-disabled', outcome: 'passed' },
    { file: 'b.spec.ts', title: 'B2 y', project: 'desktop', variant: 'key-disabled', outcome: 'skipped' },
    { file: 'b.spec.ts', title: 'B3 z', project: 'phone', variant: 'ai-disabled', outcome: 'skipped' },
    { file: 'b.spec.ts', title: 'B4 w', project: 'phone', variant: 'ai-disabled', outcome: 'skipped' },
    { file: 'b.spec.ts', title: 'Z9 nobody', project: 'phone', variant: 'ai-disabled', outcome: 'failed' },
  ];
  const { census: out, unmatched } = recordRun(census, results, { run_id: '1', sha: 'abc1234', jobs: { 'ai-disabled': '11', 'key-disabled': '22' }, source: 'test' });
  const st = Object.fromEntries(out.rows.map((r) => [r.id, r.state_on_main]));
  assert.deepEqual(st, { B1: 'red', B2: 'green', B3: 'tagged', B4: 'not-run', B5: 'not-run' });
  assert.deepEqual(out.rows[0].state_jobs, ['22'], 'the job that showed it red');
  assert.deepEqual(out.rows[0].results, { 'ai-disabled': { phone: 'passed' }, 'key-disabled': { phone: 'failed' } });
  assert.deepEqual(out.rows[1].state_jobs, ['11']);
  assert.deepEqual(out.recorded_run, { run_id: '1', sha: 'abc1234', jobs: { 'ai-disabled': '11', 'key-disabled': '22' }, source: 'test' });
  assert.deepEqual(unmatched.map((u) => u.title), ['Z9 nobody']);
  assert.equal(census.rows[0].state_on_main, 'unrecorded', 'the input census is not mutated');
});

test('JSC-06: sync adds a row for a new test, refreshes lines and surfaces, and keeps owners and states', () => {
  const scanned = scanJourneySource('b-catalog.spec.ts', fixture('sample-journey.spec.ts.txt'));
  const census = {
    rows: [
      row('b-catalog.spec.ts', 'B1 Sales > Products > New creates a product', { line: 1, owners: ['CATALOG-1'], state_on_main: 'red', surfaces_extra: ['/app/store'] }),
      row('b-catalog.spec.ts', 'E8a the customer says paid; Confirm', { template: true, line: 1, owners: ['CLAIM-LOOP'] }),
      row('b-catalog.spec.ts', 'B9 a test that went away', { line: 99 }),
    ],
  };
  const out = syncCensus(census, scanned);
  const b1 = out.rows.find((r) => r.id === 'B1');
  assert.equal(b1.line, 8);
  assert.deepEqual(b1.owners, ['CATALOG-1']);
  assert.equal(b1.state_on_main, 'red');
  assert.deepEqual(b1.surfaces, ['/app/commerce/products', '/app/store', '/book/<param>']);
  assert.equal(b1.journey, 'B');
  assert.equal(b1.track, 'launch');
  assert.equal(out.rows.find((r) => r.id === 'E8a').line, 18, 'a template row follows its source');
  assert.equal(out.rows.find((r) => r.id === 'B9').line, 99, 'a row whose test is gone is kept for the spec to report');
  const added = out.rows.find((r) => r.id === 'B2');
  assert.deepEqual({ owners: added.owners, state: added.state_on_main, tags: added.tags }, { owners: [], state: 'unrecorded', tags: ['@staging'] });
  assert.ok(out.rows.some((r) => r.title === 'a test with no step id' && r.id === null));
  // With the plan's tracks, sync also refreshes launch_covered.
  const withTracks = syncCensus(census, scanned, new Map([['CATALOG-1', 'launch'], ['CLAIM-LOOP', 'follow-on']]));
  assert.equal(withTracks.rows.find((r) => r.id === 'B1').launch_covered, true);
  assert.equal(withTracks.rows.find((r) => r.id === 'E8a').launch_covered, false);
});

test('JSC-07: the written file-to-route mapping (rule 3)', () => {
  assert.deepEqual(routesOfFile('apps/web/src/app/book/[slug]/page.tsx', ROUTE_MAP), ['/book/<param>']);
  assert.deepEqual(routesOfFile('apps/web/src/app/book/[slug]/components/cart-drawer.tsx', ROUTE_MAP), ['/book/<param>']);
  assert.deepEqual(routesOfFile('apps/web/src/app/(marketing)/pricing/page.tsx', ROUTE_MAP), ['/pricing']);
  assert.deepEqual(routesOfFile('apps/web/src/app/app/store/', ROUTE_MAP), ['/app/store']);
  assert.deepEqual(routesOfFile('apps/web/src/app/app/store/**', ROUTE_MAP), ['/app/store']);
  assert.deepEqual(routesOfFile('apps/web/next.config.ts', ROUTE_MAP), ['*']);
  assert.deepEqual(routesOfFile('apps/web/src/app/book/[slug]/__tests__/x.test.tsx', ROUTE_MAP), [], 'a test file serves no route');
  assert.deepEqual(routesOfFile('apps/server/src/modules/x.ts', ROUTE_MAP), []);
  assert.equal(routeCovers('/book/<param>', '/book/<param>'), true);
  assert.equal(routeCovers('/book/<param>', '/book/<param>/product/<param>'), true, 'a layout above the step');
  assert.equal(routeCovers('/app/store', '/app'), false, 'a deeper route does not drive its parent');
  assert.equal(routeCovers('/app/store', '/app/storefront'), false);
  assert.equal(routeCovers('*', '/app'), true);
  assert.equal(routeCovers('/', '/app/commerce'), true, 'the root layout is under every step');
});

const planOf = (packets) => ({ packets: packets.map((p) => ({ files: [], definition_of_done: '', ...p })) });
const FAILED = { 'ai-disabled': { phone: 'failed' } };
const SRC = [{ file: 'b-catalog.spec.ts', text: 'test("B1 one", async () => { await page.goto("/book/${s}"); });\ntest("B2 two", async () => {});\n' }];

test('JSC-08: rule 1 and owner errors', () => {
  const plan = planOf([{ id: 'CATALOG-1', track: 'launch', definition_of_done: 'GREEN: journey B2 at both widths' }, { id: 'X', track: 'launch' }]);
  const census = {
    rows: [
      row('b-catalog.spec.ts', 'B1 one', { owners: ['NOT-IN-PLAN'], proposed_owners: ['X'] }),
      row('b-catalog.spec.ts', 'B7 gone'),
    ],
    known_violations: { rule2: [], rule3: [], rule4: [] },
  };
  const errors = censusErrors({ census, sources: SRC, plan, routeMap: ROUTE_MAP });
  assert.deepEqual(errors, [
    'B1 (b-catalog.spec.ts): owner NOT-IN-PLAN is not a plan packet (list it in proposed_owners until the plan admits it)',
    'B1 (b-catalog.spec.ts): proposed owner X is a plan packet now: move it to owners',
    'rule 1: b-catalog.spec.ts:2 "B2 two" has no census row (run: node scripts/agent-memory/journey-census.mjs sync)',
    'rule 1: the row B7 (b-catalog.spec.ts) names a test that does not exist: "B7 gone"',
    "CATALOG-1's definition of done names journey B2, which has no census row",
  ]);
  const stale = { ...census, rows: [{ ...census.rows[0], owners: ['X'], proposed_owners: [] }] };
  assert.ok(
    censusErrors({ census: stale, sources: SRC, plan, routeMap: ROUTE_MAP }).includes('B1 (b-catalog.spec.ts): launch_covered should be true (run: node scripts/agent-memory/journey-census.mjs sync)'),
  );
});

test('JSC-09: rules 2, 3 and 4 are ratchets against known_violations', () => {
  const plan = planOf([
    { id: 'CATALOG-1', track: 'launch' },
    { id: 'STORE-POLISH', track: 'follow-on', files: ['apps/web/src/app/book/[slug]/page.tsx', 'apps/web/src/app/book/[slug]/__tests__/a.test.tsx'] },
    { id: 'LATER', track: 'follow-on', files: ['apps/web/src/app/app/orders/page.tsx'] },
    { id: 'NO-TRACK' },
  ]);
  const census = {
    rows: [
      row('b-catalog.spec.ts', 'B1 one', { journey: 'B', track: 'launch', state_on_main: 'red', results: FAILED, owners: [], surfaces: ['/book/<param>'] }),
      row('b-catalog.spec.ts', 'B2 two', { journey: 'B', track: 'launch', state_on_main: 'red', results: FAILED, owners: ['CATALOG-1'], launch_covered: true }),
    ],
  };
  const v = censusViolations({ census, plan, routeMap: ROUTE_MAP });
  assert.deepEqual(v, { rule2: ['B1 @ b-catalog.spec.ts'], rule3: ['STORE-POLISH -> apps/web/src/app/book/[slug]/page.tsx'], rule4: ['NO-TRACK'] });
  const ratchet = (known) => censusErrors({ census: { ...census, known_violations: known }, sources: SRC, plan, routeMap: ROUTE_MAP });
  assert.deepEqual(ratchet({ rule2: [], rule3: [], rule4: [] }), [
    'rule 2: new violation: B1 @ b-catalog.spec.ts',
    'rule 3: new violation: STORE-POLISH -> apps/web/src/app/book/[slug]/page.tsx',
    'rule 4: new violation: NO-TRACK',
  ]);
  assert.deepEqual(ratchet({ ...v, rule4: ['NO-TRACK', 'GONE'] }), ['rule 4: GONE is listed in known_violations but no longer happens: remove it']);
  // A ruling on the row clears rule 2; a ruling for the packet clears rule 3.
  const ruled = { ...census, rows: [{ ...census.rows[0], ruling: 'D-263' }, census.rows[1]], rulings: { rule3: [{ packet: 'STORE-POLISH', ruling: 'D-999' }] } };
  assert.deepEqual(censusViolations({ census: ruled, plan, routeMap: ROUTE_MAP }), { rule2: [], rule3: [], rule4: ['NO-TRACK'] });
  // A green launch step without an owner is no rule 2 violation.
  const green = { rows: [{ ...census.rows[0], state_on_main: 'green', results: { 'ai-disabled': { phone: 'passed' } } }] };
  assert.deepEqual(censusViolations({ census: green, plan, routeMap: ROUTE_MAP }).rule2, []);
});

// The guard on the committed files (D-392 (3): runs in CI with the other agent-memory specs).
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const sources = () =>
  readdirSync(join(ROOT, JOURNEYS_DIR))
    .filter((f) => f.endsWith('.spec.ts'))
    .sort()
    .map((file) => ({ file, text: readFileSync(join(ROOT, JOURNEYS_DIR, file), 'utf8') }));

test('JSC-10: the committed census agrees with the journey specs, the plan and the route map', () => {
  const census = readJson(CENSUS_PATH);
  const rulingIds = rulingIdsFrom(readFileSync(join(ROOT, BUILD_MAP_PATH), 'utf8'));
  const errors = censusErrors({ census, sources: sources(), plan: readJson(PLAN_PATH), routeMap: readJson(ROUTE_MAP_PATH), rulingIds });
  assert.deepEqual(errors, [], `run node scripts/agent-memory/journey-census.mjs check\n${errors.join('\n')}`);
  assert.ok(census.recorded_run?.run_id && /^[0-9a-f]{7,40}$/.test(census.recorded_run.sha), 'the census names the run it records');
  const m = measureCensus({ census, plan: readJson(PLAN_PATH), routeMap: readJson(ROUTE_MAP_PATH) });
  assert.equal(m.rows, census.rows.length);
});

test('JSC-11: the journeys step writes a JSON per-step report and uploads it on its own, pass or fail', () => {
  const config = readFileSync(join(ROOT, 'apps/web/playwright.config.ts'), 'utf8');
  assert.match(config, /\["json", \{ outputFile: JSON_REPORT \}\]/, 'playwright.config.ts adds the json reporter when E2E_JSON_REPORT is set');
  assert.match(config, /const JSON_REPORT = process\.env\.E2E_JSON_REPORT/);
  const wf = readFileSync(join(ROOT, '.github/workflows/e2e-live.yml'), 'utf8');
  const steps = wf.split(/\n(?=\s+- name: )/);
  const journeySteps = steps.filter((s) => /playwright test e2e\/journeys\/ --grep-invert @harness/.test(s));
  assert.equal(journeySteps.length, 2, 'the journeys step of the journeys job and of the ai-on job');
  for (const s of journeySteps) assert.match(s, /E2E_JSON_REPORT: test-results\/journeys-report\.json/);
  const uploads = steps.filter((s) => /actions\/upload-artifact/.test(s) && /apps\/web\/test-results\/journeys-report\.json/.test(s));
  assert.equal(uploads.length, 2);
  for (const u of uploads) {
    assert.match(u, /if: always\(\)/);
    assert.match(u, /name: journeys-report-/);
  }
});

// ---- Gate review F2: an incomplete run never clears red.

test('JSC-12: a step recorded red stays red until a run shows it passing; an all-skipped run clears nothing', () => {
  const census = {
    recorded_run: { run_id: '1', sha: 'a'.repeat(40), jobs: {} },
    rows: [
      row('b.spec.ts', 'B1 x', { state_on_main: 'red', results: FAILED, state_jobs: ['11'], state_run: '1', owners: ['CATALOG-1'] }),
      row('b.spec.ts', 'B2 y', { state_on_main: 'red', results: FAILED, state_jobs: ['11'], state_run: '1' }),
      row('b.spec.ts', 'B3 z', { state_on_main: 'green', results: { 'ai-disabled': { phone: 'passed' } }, state_run: '1' }),
    ],
  };
  const skipped = census.rows.flatMap((r) =>
    REQUIRED_VARIANTS.flatMap((variant) => ['phone', 'desktop'].map((project) => ({ file: r.file, title: r.title, project, variant, outcome: 'skipped' }))),
  );
  const run2 = { run_id: '2', sha: 'b'.repeat(40), jobs: { 'ai-disabled': '21', 'key-disabled': '22' } };
  const { census: after } = recordRun(census, skipped, run2);
  assert.deepEqual(after.rows.map((r) => r.state_on_main), ['red', 'red', 'not-run'], 'all-skipped: both reds stay red');
  assert.deepEqual(after.rows[0].results, FAILED, 'with the results that showed it');
  assert.equal(after.rows[0].state_run, '1', 'and the run that showed it');
  // A run that omits the step entirely (no result at all) clears nothing either.
  assert.equal(recordRun(census, [], run2).census.rows[1].state_on_main, 'red');
  // A pass clears it.
  const passed = [{ file: 'b.spec.ts', title: 'B1 x', project: 'phone', variant: 'key-disabled', outcome: 'passed' }];
  const cleared = recordRun(census, passed, run2).census.rows[0];
  assert.equal(cleared.state_on_main, 'green');
  assert.equal(cleared.state_run, '2');
  // On the committed census: an all-skipped run keeps every red row red (the review's reproduction: 37 -> 0).
  const real = readJson(CENSUS_PATH);
  const allSkipped = real.rows.flatMap((r) => REQUIRED_VARIANTS.map((variant) => ({ file: r.file, title: r.title, project: 'phone', variant, outcome: 'skipped' })));
  const reds = (c) => c.rows.filter((r) => r.state_on_main === 'red').length;
  assert.equal(reds(recordRun(real, allSkipped, run2).census), reds(real));
});

test('JSC-13: record refuses report errors, counts that disagree, a missing variant and a sha not on main', () => {
  const report = JSON.parse(fixture('playwright-report.json'));
  const rs = resultsFromPlaywrightJson(report, 'ai-disabled');
  assert.deepEqual(playwrightReportProblems({ ...report, stats: { expected: 1, unexpected: 1, flaky: 1, skipped: 2 } }, rs, 'ai-disabled'), []);
  assert.deepEqual(playwrightReportProblems({ ...report, errors: [{ message: 'Error: Timed out waiting 180000ms from config.webServer.\nmore' }], stats: { expected: 1, unexpected: 1, flaky: 1, skipped: 2 } }, rs, 'v'), [
    'v: the report has 1 top-level error(s): Error: Timed out waiting 180000ms from config.webServer.',
  ]);
  assert.deepEqual(playwrightReportProblems({ ...report, stats: { expected: 5, unexpected: 1, flaky: 1, skipped: 2 } }, rs, 'v'), ["v: 1 passed result(s) read, but the report's stats say 5"]);
  assert.deepEqual(playwrightReportProblems(report, rs, 'v'), ['v: the report has no stats to check the results against']);
  assert.deepEqual(playwrightReportProblems({ suites: [], stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 0 } }, [], 'v'), ['v: the report holds no test results']);

  const group = '2026-12-02T20:19:51Z ##[group]Run cd apps/web && pnpm exec playwright test e2e/journeys/ --grep-invert @harness';
  const line = '2026-12-02T20:20:00Z   ✘    1 [phone] › e2e/journeys/b.spec.ts:1:1 › j › B1 x (2s)';
  const ok = [group, line, '2026-12-02T20:47:10Z ##[notice]  1 failed', '2026-12-02T20:47:10Z   1 failed'].join('\n');
  assert.deepEqual(listLogProblems(ok, resultsFromListLog(ok, 'v'), 'v'), []);
  const cut = [group, line].join('\n');
  assert.deepEqual(listLogProblems(cut, resultsFromListLog(cut, 'v'), 'v'), ['v: no Playwright summary for the journeys step (the run did not finish)']);
  const interrupted = [group, line, '2026-12-02T20:47:10Z   1 failed', '2026-12-02T20:47:10Z   40 did not run'].join('\n');
  assert.deepEqual(listLogProblems(interrupted, resultsFromListLog(interrupted, 'v'), 'v'), ['v: 40 test(s) did not run']);
  const off = [group, line, '2026-12-02T20:47:10Z   2 failed'].join('\n');
  assert.deepEqual(listLogProblems(off, resultsFromListLog(off, 'v'), 'v'), ['v: 1 failed result(s) read, but the summary says 2']);

  const sha = 'f'.repeat(40);
  assert.deepEqual(runProblems({ variants: ['ai-disabled', 'key-disabled'], sha, shaOnMain: true }), []);
  assert.deepEqual(runProblems({ variants: ['ai-disabled'], sha, shaOnMain: true }), ['the run has no key-disabled report: record both ai-disabled and key-disabled']);
  assert.deepEqual(runProblems({ variants: ['ai-disabled', 'key-disabled'], sha: 'f73417', shaOnMain: true }), ['--sha must be the run\'s full 40-character commit sha, got "f73417"']);
  assert.deepEqual(runProblems({ variants: ['ai-disabled', 'key-disabled'], sha: undefined, shaOnMain: false }), ['--sha must be the run\'s full 40-character commit sha, got ""']);
  assert.deepEqual(runProblems({ variants: ['ai-disabled', 'key-disabled'], sha, shaOnMain: false }), [`${sha} is not on main: only a run on main is recorded`]);
});

// ---- Gate review F3: a hand edit of state_on_main fails the check.

test('JSC-14: each row\'s state must be the one its stored results give', () => {
  assert.equal(stateFromResults(FAILED, []), 'red');
  assert.equal(stateFromResults({ a: { phone: 'skipped' }, b: { desktop: 'passed' } }, []), 'green');
  assert.equal(stateFromResults({}, ['@staging']), 'tagged');
  assert.equal(stateFromResults({}, []), 'not-run');
  const plan = planOf([{ id: 'CATALOG-1', track: 'launch' }]);
  const base = { known_violations: { rule2: [], rule3: [], rule4: [] }, rows: [row('b-catalog.spec.ts', 'B1 one'), row('b-catalog.spec.ts', 'B2 two')] };
  assert.deepEqual(censusErrors({ census: base, sources: SRC, plan, routeMap: ROUTE_MAP }), [], 'unrecorded with no results is fine');
  const flipped = { ...base, rows: [{ ...base.rows[0], state_on_main: 'green', results: FAILED }, base.rows[1]] };
  assert.deepEqual(censusErrors({ census: flipped, sources: SRC, plan, routeMap: ROUTE_MAP }), ['B1 (b-catalog.spec.ts): state_on_main is "green" but its recorded results give "red"']);
  // The committed census: flipping a recorded row's state_on_main is caught
  // (red->green while any red row exists; green->not-run once the census reaches 0 red rows).
  const real = readJson(CENSUS_PATH);
  const redIdx = real.rows.findIndex((r) => r.state_on_main === 'red');
  const i = redIdx !== -1 ? redIdx : real.rows.findIndex((r) => r.state_on_main === 'green');
  assert.notEqual(i, -1, 'committed census must have at least one red or green row');
  const expectedState = real.rows[i].state_on_main;
  const fakeState = expectedState === 'red' ? 'green' : 'not-run';
  const hand = { ...real, rows: real.rows.map((r, k) => (k === i ? { ...r, state_on_main: fakeState } : r)) };
  const errs = censusErrors({ census: hand, sources: sources(), plan: readJson(PLAN_PATH), routeMap: readJson(ROUTE_MAP_PATH) });
  assert.equal(errs.length, 1);
  assert.match(errs[0], new RegExp(`state_on_main is "${fakeState}" but its recorded results give "${expectedState}"`));
});

// ---- Gate review F1: the known-violation lists and rule 3 rulings only shrink, and rulings are real.

test('JSC-15: rulings are checked for form and against BUILD-MAP-001.md', () => {
  const ids = rulingIdsFrom(readFileSync(join(ROOT, BUILD_MAP_PATH), 'utf8'));
  assert.ok(ids.has('D-263'), 'D-263 is a ruling');
  assert.ok(ids.size > 100);
  const plan = planOf([{ id: 'CATALOG-1', track: 'launch' }, { id: 'STORE', track: 'follow-on' }]);
  const base = { known_violations: { rule2: [], rule3: [], rule4: [] }, rows: [row('b-catalog.spec.ts', 'B1 one'), row('b-catalog.spec.ts', 'B2 two')] };
  const withRulings = (rule3, rowRuling) => ({ ...base, rulings: { rule3 }, rows: [{ ...base.rows[0], ...(rowRuling ? { ruling: rowRuling } : {}) }, base.rows[1]] });
  const errs = (c) => censusErrors({ census: c, sources: SRC, plan, routeMap: ROUTE_MAP, rulingIds: ids });
  assert.deepEqual(errs(withRulings([{ packet: 'STORE', ruling: 'D-263' }])), []);
  assert.deepEqual(errs(withRulings([{ packet: 'STORE', ruling: 'D-263', why: 'track' }], 'D-263')), []);
  assert.deepEqual(errs(withRulings([{ packet: 'STORE' }])), ['rulings.rule3: {"packet":"STORE"} must be { "packet": "<plan id>", "ruling": "D-nnn" } (optional "why")']);
  assert.deepEqual(errs(withRulings([{ packet: 'STORE', ruling: 'OQ-JRN-01' }])), ['rulings.rule3: {"packet":"STORE","ruling":"OQ-JRN-01"} must be { "packet": "<plan id>", "ruling": "D-nnn" } (optional "why")']);
  assert.deepEqual(errs(withRulings([{ packet: 'GHOST', ruling: 'D-263' }])), ['rulings.rule3: GHOST is not a plan packet']);
  assert.deepEqual(errs(withRulings([{ packet: 'STORE', ruling: 'D-99999' }])), ['rulings.rule3: D-99999 (for STORE) is not a ruling in BUILD-MAP-001.md']);
  assert.deepEqual(errs(withRulings([], 'D-99999')), ['B1 (b-catalog.spec.ts): ruling D-99999 is not a ruling in BUILD-MAP-001.md']);
  assert.deepEqual(errs({ ...base, rulings: { rule3: {} } }), ['rulings.rule3 must be an array']);
});

test('JSC-16: known_violations.rule2/3/4 and rulings.rule3 are shrink-only ledgers that gate-ledger-monotonic enforces', () => {
  const mine = LEDGERS.filter((l) => l.file === CENSUS_PATH);
  assert.deepEqual(
    mine.map((l) => `${l.name} ${l.property} ${l.kind} ${l.direction}`),
    [
      'journeys.census_known_rule2 known_violations.rule2 json-array shrink',
      'journeys.census_known_rule3 known_violations.rule3 json-array shrink',
      'journeys.census_known_rule4 known_violations.rule4 json-array shrink',
      'journeys.census_rulings_rule3 rulings.rule3 json-array shrink',
    ],
  );
  const real = readFileSync(join(ROOT, CENSUS_PATH), 'utf8');
  const readerWith = (censusText) => (rel) => {
    if (rel === CENSUS_PATH) return censusText;
    try {
      return readFileSync(join(ROOT, rel), 'utf8');
    } catch {
      return null;
    }
  };
  const base = measure(readerWith(real));
  const c = JSON.parse(real);
  const value = (m, name) => m.results.find((r) => r.name === name)?.value;
  assert.equal(value(base, 'journeys.census_known_rule4'), c.known_violations.rule4.length);
  assert.equal(value(base, 'journeys.census_rulings_rule3'), c.rulings.rule3.length);
  // The reviewer's reproduction: a new untracked packet admitted by appending it to the list, and a new ruling.
  const grown = { ...c, known_violations: { ...c.known_violations, rule4: [...c.known_violations.rule4, 'NEW-UNTRACKED'] }, rulings: { rule3: [...c.rulings.rule3, { packet: 'X', ruling: 'D-263' }] } };
  const report = compare(base, measure(readerWith(JSON.stringify(grown))));
  assert.deepEqual(report.violations.map((v) => v.name).sort(), ['journeys.census_known_rule4', 'journeys.census_rulings_rule3']);
  // Removing one is an improvement; deleting the list at head fails closed.
  const shrunk = { ...c, known_violations: { ...c.known_violations, rule4: c.known_violations.rule4.slice(1) } };
  const better = compare(base, measure(readerWith(JSON.stringify(shrunk))));
  assert.deepEqual(better.violations, []);
  assert.ok(better.entries.some((e) => e.name === 'journeys.census_known_rule4' && e.status === 'improved'));
  const { known_violations: _gone, ...dropped } = c;
  const head = measure(readerWith(JSON.stringify(dropped)));
  assert.ok(head.errors.some((e) => e.startsWith('journeys.census_known_rule2: JSON property not found')));
});
