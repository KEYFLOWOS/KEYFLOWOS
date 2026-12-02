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
import { routesOfFile, routeCovers, censusErrors, censusViolations, measureCensus } from '../journey-census.mjs';
import { PLAN_PATH } from '../lib.mjs';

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
      row('b-catalog.spec.ts', 'B1 one', { journey: 'B', track: 'launch', state_on_main: 'red', owners: [], surfaces: ['/book/<param>'] }),
      row('b-catalog.spec.ts', 'B2 two', { journey: 'B', track: 'launch', state_on_main: 'red', owners: ['CATALOG-1'], launch_covered: true }),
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
  const green = { rows: [{ ...census.rows[0], state_on_main: 'green' }] };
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
  const errors = censusErrors({ census, sources: sources(), plan: readJson(PLAN_PATH), routeMap: readJson(ROUTE_MAP_PATH) });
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
